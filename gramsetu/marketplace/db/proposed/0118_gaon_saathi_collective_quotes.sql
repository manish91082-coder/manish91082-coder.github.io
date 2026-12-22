-- Isolated Gaon Saathi pilot. Written terms and individual consent only.
BEGIN;

CREATE TABLE marketplace.gaon_collective_quotes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  draft_a uuid NOT NULL REFERENCES marketplace.gaon_saathi_assisted_drafts(id),
  draft_b uuid NOT NULL REFERENCES marketplace.gaon_saathi_assisted_drafts(id),
  revision integer NOT NULL CHECK (revision > 0),
  supplier uuid NOT NULL REFERENCES marketplace.seller_profiles(organisation_id),
  written_reference text NOT NULL CHECK (length(btrim(written_reference)) BETWEEN 1 AND 120),
  total_a integer NOT NULL CHECK (total_a > 0),
  total_b integer NOT NULL CHECK (total_b > 0),
  pickup_a timestamptz NOT NULL,
  pickup_b timestamptz NOT NULL,
  valid_until timestamptz NOT NULL,
  UNIQUE (draft_a,draft_b,revision),
  CHECK (draft_a < draft_b),
  CHECK (isfinite(valid_until) AND isfinite(pickup_a) AND isfinite(pickup_b)
    AND valid_until <= least(pickup_a,pickup_b))
);

CREATE INDEX gaon_collective_quotes_by_second_draft ON marketplace.gaon_collective_quotes (draft_b);

CREATE TABLE marketplace.gaon_collective_acceptances (
  quote_id uuid NOT NULL REFERENCES marketplace.gaon_collective_quotes(id),
  draft_id uuid NOT NULL REFERENCES marketplace.gaon_saathi_assisted_drafts(id),
  accepted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (quote_id,draft_id)
);

ALTER TABLE marketplace.gaon_collective_quotes ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.gaon_collective_acceptances ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.gaon_collective_quotes, marketplace.gaon_collective_acceptances FROM PUBLIC, anonymous, authenticated;

CREATE TRIGGER gaon_collective_quotes_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.gaon_collective_quotes
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();
CREATE TRIGGER gaon_collective_acceptances_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.gaon_collective_acceptances
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();

-- A consented supplies draft belongs to an active, assigned centre.
CREATE FUNCTION marketplace.gaon_collective_eligible(p_draft marketplace.gaon_saathi_assisted_drafts)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,marketplace,pg_temp AS $$
  SELECT p_draft.request_kind = 'supplies' AND EXISTS (
    SELECT 1 FROM marketplace.consent_records consent
    JOIN marketplace.eligible_gaon_saathi_request_sites(
      p_draft.lgd_district_code,p_draft.request_kind,p_draft.item_code,p_draft.operator_user_id
    ) site ON site.approval_id=p_draft.approval_id AND site.site_location_id=p_draft.prepared_site_id
      AND site.policy_version=p_draft.site_policy_version
    WHERE consent.id=p_draft.consent_record_id AND consent.user_id=p_draft.customer_user_id
      AND consent.purpose='GAON_SAATHI_DRAFT_REVIEW' AND consent.consent_state='GRANTED'
  );
$$;

CREATE FUNCTION marketplace.gaon_collective_supplier_verified(p_supplier uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,marketplace,pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM marketplace.seller_profiles seller
    JOIN marketplace.organisations org ON org.id=seller.organisation_id
    WHERE seller.organisation_id=p_supplier AND seller.verification_status='VERIFIED'
      AND org.organisation_status IN ('VERIFIED','ACTIVE'));
$$;

CREATE FUNCTION marketplace.list_gaon_collective_centre_inputs()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
  WITH drafts AS (
    SELECT draft.id,draft.item_code,draft.quantity,site.location_name AS pickup_site
    FROM marketplace.gaon_saathi_assisted_drafts draft
    JOIN marketplace.inventory_locations site ON site.id=draft.prepared_site_id
    WHERE draft.operator_user_id=auth.uid() AND marketplace.gaon_collective_eligible(draft)
    ORDER BY draft.prepared_at DESC,draft.id LIMIT 50
  )
  SELECT jsonb_build_object(
    'drafts',COALESCE((SELECT jsonb_agg(to_jsonb(drafts)) FROM drafts),'[]'::jsonb),
    'suppliers',COALESCE((SELECT jsonb_agg(to_jsonb(suppliers)) FROM (
      SELECT org.id,org.legal_name FROM marketplace.organisations org
      WHERE EXISTS (SELECT 1 FROM drafts) AND marketplace.gaon_collective_supplier_verified(org.id)
      ORDER BY org.legal_name,org.id LIMIT 100
    ) suppliers),'[]'::jsonb),
    'quotes',COALESCE((SELECT jsonb_agg(to_jsonb(latest)) FROM (
      SELECT DISTINCT ON (quote.draft_a,quote.draft_b) quote.id,quote.draft_a,quote.draft_b,quote.revision
      FROM marketplace.gaon_collective_quotes quote
      JOIN drafts a ON a.id=quote.draft_a JOIN drafts b ON b.id=quote.draft_b
      ORDER BY quote.draft_a,quote.draft_b,quote.revision DESC
    ) latest),'[]'::jsonb)
  );
$$;

CREATE FUNCTION marketplace.write_gaon_collective_quote(
  p_draft_a uuid,p_draft_b uuid,p_previous_quote uuid,p_supplier uuid,p_written_reference text,
  p_total_a integer,p_total_b integer,p_pickup_a timestamptz,p_pickup_b timestamptz,p_valid_until timestamptz
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE
  a marketplace.gaon_saathi_assisted_drafts;
  b marketplace.gaon_saathi_assisted_drafts;
  previous marketplace.gaon_collective_quotes;
  saved uuid;
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' OR auth.uid() IS NULL THEN
    RAISE EXCEPTION 'gaon_collective_unavailable' USING ERRCODE='42501';
  END IF;
  IF p_draft_a IS NULL OR p_draft_b IS NULL OR p_draft_a >= p_draft_b THEN
    RAISE EXCEPTION 'gaon_collective_invalid_pair' USING ERRCODE='22023';
  END IF;
  SELECT * INTO a FROM marketplace.gaon_saathi_assisted_drafts WHERE id=p_draft_a FOR UPDATE;
  SELECT * INTO b FROM marketplace.gaon_saathi_assisted_drafts WHERE id=p_draft_b FOR UPDATE;
  IF a.operator_user_id IS DISTINCT FROM auth.uid() OR b.operator_user_id IS DISTINCT FROM auth.uid()
     OR a.customer_user_id=b.customer_user_id OR a.approval_id IS DISTINCT FROM b.approval_id
     OR NOT marketplace.gaon_collective_eligible(a) OR NOT marketplace.gaon_collective_eligible(b)
     OR NOT marketplace.gaon_collective_supplier_verified(p_supplier) THEN
    RAISE EXCEPTION 'gaon_collective_unavailable' USING ERRCODE='42501';
  END IF;
  PERFORM marketplace.lock_eligible_gaon_saathi_draft_policy(a,auth.uid());
  PERFORM marketplace.lock_eligible_gaon_saathi_draft_policy(b,auth.uid());
  IF EXISTS (SELECT 1 FROM marketplace.gaon_collective_quotes quote
    WHERE (quote.draft_a IN (a.id,b.id) OR quote.draft_b IN (a.id,b.id))
      AND (quote.draft_a,quote.draft_b) IS DISTINCT FROM (a.id,b.id)) THEN
    RAISE EXCEPTION 'gaon_collective_draft_already_grouped' USING ERRCODE='22023';
  END IF;
  SELECT * INTO previous FROM marketplace.gaon_collective_quotes
    WHERE draft_a=a.id AND draft_b=b.id ORDER BY revision DESC LIMIT 1;
  IF previous.id IS DISTINCT FROM p_previous_quote THEN
    RAISE EXCEPTION 'gaon_collective_terms_changed' USING ERRCODE='22023';
  END IF;
  IF p_valid_until IS NULL OR p_valid_until <= clock_timestamp() THEN
    RAISE EXCEPTION 'gaon_collective_expired' USING ERRCODE='22023';
  END IF;
  INSERT INTO marketplace.gaon_collective_quotes
    (draft_a,draft_b,revision,supplier,written_reference,total_a,total_b,pickup_a,pickup_b,valid_until)
  VALUES (a.id,b.id,coalesce(previous.revision,0)+1,p_supplier,btrim(p_written_reference),p_total_a,p_total_b,
    p_pickup_a,p_pickup_b,p_valid_until) RETURNING id INTO saved;
  RETURN saved;
END;
$$;

CREATE FUNCTION marketplace.list_my_gaon_collective_quotes()
RETURNS TABLE (quote_id uuid,draft_id uuid,item_code text,quantity integer,total_minor integer,
  pickup_at timestamptz,valid_until timestamptz,revision integer,status text,pickup_site text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
  SELECT quote.id,draft.id,draft.item_code,draft.quantity,
    CASE WHEN draft.id=quote.draft_a THEN quote.total_a ELSE quote.total_b END,
    CASE WHEN draft.id=quote.draft_a THEN quote.pickup_a ELSE quote.pickup_b END,
    quote.valid_until,quote.revision,
    CASE WHEN quote.valid_until<=statement_timestamp() THEN 'EXPIRED'
         WHEN NOT marketplace.gaon_collective_eligible(draft)
           OR NOT marketplace.gaon_collective_supplier_verified(quote.supplier) THEN 'UNAVAILABLE'
         WHEN accepted.quote_id IS NOT NULL THEN 'ACCEPTED' ELSE 'OFFERED' END,
    site.location_name
  FROM marketplace.gaon_saathi_assisted_drafts draft
  JOIN marketplace.inventory_locations site ON site.id=draft.prepared_site_id
  JOIN LATERAL (
    SELECT latest.* FROM marketplace.gaon_collective_quotes latest
    WHERE draft.id IN (latest.draft_a,latest.draft_b)
      AND NOT EXISTS (SELECT 1 FROM marketplace.gaon_collective_quotes newer
        WHERE newer.draft_a=latest.draft_a AND newer.draft_b=latest.draft_b AND newer.revision>latest.revision)
    ORDER BY latest.valid_until DESC, latest.id
  ) quote ON true
  LEFT JOIN marketplace.gaon_collective_acceptances accepted ON accepted.quote_id=quote.id AND accepted.draft_id=draft.id
  WHERE draft.customer_user_id=auth.uid()
  ORDER BY quote.valid_until DESC,quote.id LIMIT 50;
$$;

CREATE FUNCTION marketplace.accept_my_gaon_collective_quote(
  p_quote_id uuid,p_draft_id uuid,p_total_minor integer,p_pickup_at timestamptz,p_valid_until timestamptz
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE
  q marketplace.gaon_collective_quotes;
  current_terms record;
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' OR auth.uid() IS NULL THEN
    RAISE EXCEPTION 'gaon_collective_unavailable' USING ERRCODE='42501';
  END IF;
  SELECT * INTO q FROM marketplace.gaon_collective_quotes WHERE id=p_quote_id;
  IF NOT EXISTS (SELECT 1 FROM marketplace.gaon_saathi_assisted_drafts draft
    WHERE id=p_draft_id AND customer_user_id=auth.uid() AND id IN (q.draft_a,q.draft_b)) THEN
    RAISE EXCEPTION 'gaon_collective_unavailable' USING ERRCODE='42501';
  END IF;
  PERFORM 1 FROM marketplace.gaon_saathi_assisted_drafts WHERE id IN (q.draft_a,q.draft_b) ORDER BY id FOR UPDATE;
  SELECT * INTO current_terms FROM marketplace.list_my_gaon_collective_quotes()
    WHERE quote_id=p_quote_id AND draft_id=p_draft_id;
  IF NOT FOUND OR current_terms.status NOT IN ('OFFERED','ACCEPTED')
     OR q.valid_until<=clock_timestamp()
     OR (p_total_minor,p_pickup_at,p_valid_until)
       IS DISTINCT FROM (current_terms.total_minor,current_terms.pickup_at,current_terms.valid_until) THEN
    RAISE EXCEPTION 'gaon_collective_terms_changed' USING ERRCODE='22023';
  END IF;
  INSERT INTO marketplace.gaon_collective_acceptances (quote_id,draft_id) VALUES (p_quote_id,p_draft_id)
    ON CONFLICT DO NOTHING;
  RETURN p_quote_id;
END;
$$;

REVOKE ALL ON FUNCTION marketplace.gaon_collective_eligible(marketplace.gaon_saathi_assisted_drafts),
 marketplace.gaon_collective_supplier_verified(uuid), marketplace.list_gaon_collective_centre_inputs(),
 marketplace.write_gaon_collective_quote(uuid,uuid,uuid,uuid,text,integer,integer,timestamptz,timestamptz,timestamptz),
 marketplace.list_my_gaon_collective_quotes(),
 marketplace.accept_my_gaon_collective_quote(uuid,uuid,integer,timestamptz,timestamptz) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.list_gaon_collective_centre_inputs(),
 marketplace.write_gaon_collective_quote(uuid,uuid,uuid,uuid,text,integer,integer,timestamptz,timestamptz,timestamptz),
 marketplace.list_my_gaon_collective_quotes(),
 marketplace.accept_my_gaon_collective_quote(uuid,uuid,integer,timestamptz,timestamptz) TO authenticated;
COMMIT;
