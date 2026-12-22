-- Written, versioned repair terms for consented assisted requests. No booking or payment.
BEGIN;

CREATE TABLE marketplace.gaon_saathi_repair_quotes (
  id uuid PRIMARY KEY,
  request_id uuid NOT NULL REFERENCES marketplace.gaon_saathi_assisted_drafts(id),
  operator_user_id uuid NOT NULL REFERENCES neon_auth."user"(id),
  revision integer NOT NULL CHECK (revision>0),
  total_minor integer NOT NULL CHECK (total_minor>=0),
  inspection_minor integer NOT NULL CHECK (inspection_minor>=0 AND inspection_minor<=total_minor),
  service_on date NOT NULL CHECK (isfinite(service_on)),
  valid_through date NOT NULL CHECK (isfinite(valid_through) AND valid_through<=service_on),
  work_details text NOT NULL CHECK (length(btrim(work_details)) BETWEEN 1 AND 240),
  revision_reason text NOT NULL CHECK (length(revision_reason)<=240),
  previous_accepted_total_minor integer,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (request_id,revision)
);

CREATE TABLE marketplace.gaon_saathi_repair_quote_acceptances (
  quote_id uuid PRIMARY KEY REFERENCES marketplace.gaon_saathi_repair_quotes(id),
  buyer_user_id uuid NOT NULL REFERENCES neon_auth."user"(id),
  accepted_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

ALTER TABLE marketplace.gaon_saathi_repair_quotes ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.gaon_saathi_repair_quote_acceptances ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.gaon_saathi_repair_quotes,marketplace.gaon_saathi_repair_quote_acceptances
  FROM PUBLIC,anonymous,authenticated;

CREATE TRIGGER gaon_saathi_repair_quotes_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.gaon_saathi_repair_quotes
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();
CREATE TRIGGER gaon_saathi_repair_quote_acceptances_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.gaon_saathi_repair_quote_acceptances
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();

CREATE FUNCTION marketplace.require_gaon_saathi_repair_context(
  p_request marketplace.gaon_saathi_assisted_drafts
) RETURNS void
LANGUAGE plpgsql SET search_path=pg_catalog,marketplace
AS $$
BEGIN
  PERFORM 1 FROM marketplace.consent_records consent
   WHERE consent.id=p_request.consent_record_id AND consent.user_id=p_request.customer_user_id
     AND consent.purpose='GAON_SAATHI_DRAFT_REVIEW' AND consent.consent_state='GRANTED'
   FOR SHARE;
  IF NOT FOUND OR p_request.prepared_site_id IS NULL THEN
    RAISE EXCEPTION 'gaon_saathi_repair_consent_required' USING ERRCODE='55000';
  END IF;
  IF marketplace.lock_eligible_gaon_saathi_draft_policy(p_request,p_request.operator_user_id)
     IS DISTINCT FROM p_request.site_policy_version THEN
    RAISE EXCEPTION 'gaon_saathi_draft_policy_changed' USING ERRCODE='55000';
  END IF;
END;
$$;

CREATE FUNCTION marketplace.offer_gaon_saathi_repair_quote(
  p_request_id uuid,p_quote_id uuid,p_total_minor integer,p_inspection_minor integer,
  p_service_on date,p_valid_through date,p_work_details text,p_revision_reason text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
DECLARE
  v_request marketplace.gaon_saathi_assisted_drafts;
  v_existing marketplace.gaon_saathi_repair_quotes;
  v_previous_total integer;
  v_revision integer;
  v_actor uuid := auth.uid();
  v_work text := btrim(p_work_details);
  v_reason text := btrim(COALESCE(p_revision_reason,''));
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'gaon_saathi_sandbox_only' USING ERRCODE='42501';
  END IF;
  SELECT * INTO v_request FROM marketplace.gaon_saathi_assisted_drafts
   WHERE id=p_request_id AND request_kind='quote' AND operator_user_id=v_actor FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'gaon_saathi_repair_unavailable' USING ERRCODE='42501';
  END IF;
  IF p_quote_id IS NULL OR p_total_minor IS NULL OR p_total_minor<0
     OR p_inspection_minor IS NULL OR p_inspection_minor NOT BETWEEN 0 AND p_total_minor
     OR v_work IS NULL OR v_work !~ '[^[:space:]]' OR length(v_work)>240 OR length(v_reason)>240
     OR p_service_on IS NULL OR p_valid_through IS NULL OR NOT isfinite(p_service_on)
     OR NOT isfinite(p_valid_through) OR p_service_on<p_valid_through THEN
    RAISE EXCEPTION 'gaon_saathi_repair_invalid_terms' USING ERRCODE='22023';
  END IF;
  PERFORM marketplace.require_gaon_saathi_repair_context(v_request);
  SELECT * INTO v_existing FROM marketplace.gaon_saathi_repair_quotes WHERE id=p_quote_id;
  IF FOUND THEN
    IF (v_existing.request_id,v_existing.operator_user_id) IS DISTINCT FROM (p_request_id,v_actor) THEN
      RAISE EXCEPTION 'gaon_saathi_repair_unavailable' USING ERRCODE='42501';
    END IF;
    IF (v_existing.total_minor,v_existing.inspection_minor,v_existing.service_on,v_existing.valid_through,
        v_existing.work_details,v_existing.revision_reason)
       IS DISTINCT FROM (p_total_minor,p_inspection_minor,p_service_on,p_valid_through,v_work,v_reason) THEN
      RAISE EXCEPTION 'gaon_saathi_repair_conflicting_quote' USING ERRCODE='22023';
    END IF;
    RETURN v_existing.id;
  END IF;
  IF p_valid_through<(clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::date THEN
    RAISE EXCEPTION 'gaon_saathi_repair_invalid_terms' USING ERRCODE='22023';
  END IF;

  SELECT COALESCE(max(revision),0)+1 INTO v_revision
    FROM marketplace.gaon_saathi_repair_quotes WHERE request_id=p_request_id;
  IF v_revision>1 AND v_reason !~ '[^[:space:]]' THEN
    RAISE EXCEPTION 'gaon_saathi_repair_revision_reason_required' USING ERRCODE='22023';
  END IF;
  SELECT quote.total_minor INTO v_previous_total FROM marketplace.gaon_saathi_repair_quotes quote
    JOIN marketplace.gaon_saathi_repair_quote_acceptances accepted ON accepted.quote_id=quote.id
   WHERE quote.request_id=p_request_id ORDER BY quote.revision DESC LIMIT 1;
  INSERT INTO marketplace.gaon_saathi_repair_quotes
    (id,request_id,operator_user_id,revision,total_minor,inspection_minor,service_on,valid_through,
     work_details,revision_reason,previous_accepted_total_minor)
  VALUES (p_quote_id,p_request_id,v_actor,v_revision,p_total_minor,p_inspection_minor,
    p_service_on,p_valid_through,v_work,v_reason,v_previous_total);
  RETURN p_quote_id;
END;
$$;

CREATE FUNCTION marketplace.accept_my_gaon_saathi_repair_quote(
  p_request_id uuid,p_quote_id uuid,p_reviewed_total_minor integer,p_confirmed boolean
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
DECLARE
  v_request marketplace.gaon_saathi_assisted_drafts;
  v_quote marketplace.gaon_saathi_repair_quotes;
  v_buyer uuid := auth.uid();
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'gaon_saathi_sandbox_only' USING ERRCODE='42501';
  END IF;
  SELECT * INTO v_request FROM marketplace.gaon_saathi_assisted_drafts
   WHERE id=p_request_id AND request_kind='quote' AND customer_user_id=v_buyer FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'gaon_saathi_repair_unavailable' USING ERRCODE='42501';
  END IF;
  SELECT * INTO v_quote FROM marketplace.gaon_saathi_repair_quotes WHERE request_id=p_request_id AND id=p_quote_id;
  IF NOT FOUND OR p_confirmed IS DISTINCT FROM true OR p_reviewed_total_minor IS DISTINCT FROM v_quote.total_minor THEN
    RAISE EXCEPTION 'gaon_saathi_repair_confirmation_required' USING ERRCODE='22023';
  END IF;
  IF EXISTS (SELECT 1 FROM marketplace.gaon_saathi_repair_quote_acceptances WHERE quote_id=p_quote_id) THEN
    RETURN p_quote_id;
  END IF;

  PERFORM marketplace.require_gaon_saathi_repair_context(v_request);
  IF v_quote.valid_through<(clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::date OR EXISTS (
    SELECT 1 FROM marketplace.gaon_saathi_repair_quotes newer
     WHERE newer.request_id=p_request_id AND newer.revision>v_quote.revision
  ) THEN
    RAISE EXCEPTION 'gaon_saathi_repair_quote_changed' USING ERRCODE='55000';
  END IF;
  INSERT INTO marketplace.gaon_saathi_repair_quote_acceptances (quote_id,buyer_user_id)
  VALUES (p_quote_id,v_buyer);
  RETURN p_quote_id;
END;
$$;

CREATE FUNCTION marketplace.read_my_gaon_saathi_repair_quote(p_request_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
DECLARE
  v_request marketplace.gaon_saathi_assisted_drafts;
  v_actor uuid := auth.uid();
  v_buyer boolean;
  v_active boolean;
  v_latest jsonb;
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'gaon_saathi_sandbox_only' USING ERRCODE='42501';
  END IF;
  SELECT * INTO v_request FROM marketplace.gaon_saathi_assisted_drafts
   WHERE id=p_request_id AND request_kind='quote' AND (customer_user_id=v_actor OR operator_user_id=v_actor);
  IF NOT FOUND THEN
    RAISE EXCEPTION 'gaon_saathi_repair_unavailable' USING ERRCODE='42501';
  END IF;
  v_buyer := v_request.customer_user_id=v_actor;
  v_active := EXISTS (
    SELECT 1 FROM marketplace.consent_records consent
     WHERE consent.id=v_request.consent_record_id AND consent.user_id=v_request.customer_user_id
       AND consent.purpose='GAON_SAATHI_DRAFT_REVIEW' AND consent.consent_state='GRANTED'
  ) AND EXISTS (
    SELECT 1 FROM marketplace.eligible_gaon_saathi_request_sites(
      v_request.lgd_district_code,v_request.request_kind,v_request.item_code,v_request.operator_user_id
    ) scope WHERE scope.approval_id=v_request.approval_id AND scope.policy_version=v_request.site_policy_version
      AND scope.site_location_id=v_request.prepared_site_id
  );
  IF NOT v_buyer AND NOT v_active THEN
    RAISE EXCEPTION 'gaon_saathi_repair_unavailable' USING ERRCODE='42501';
  END IF;

  SELECT jsonb_build_object('id',quote.id,'revision',quote.revision,'total_minor',quote.total_minor,
           'inspection_minor',quote.inspection_minor,'service_on',quote.service_on,'valid_through',quote.valid_through,
           'work_details',quote.work_details,'revision_reason',quote.revision_reason,
           'previous_quoted_total_minor',prior.total_minor,'previous_accepted_total_minor',quote.previous_accepted_total_minor,
           'accepted',accepted.quote_id IS NOT NULL,
           'can_accept',v_buyer AND v_active AND accepted.quote_id IS NULL
             AND quote.valid_through>=(statement_timestamp() AT TIME ZONE 'Asia/Kolkata')::date)
    INTO v_latest
    FROM marketplace.gaon_saathi_repair_quotes quote
    LEFT JOIN marketplace.gaon_saathi_repair_quote_acceptances accepted ON accepted.quote_id=quote.id
    LEFT JOIN marketplace.gaon_saathi_repair_quotes prior ON prior.request_id=quote.request_id
      AND prior.revision=quote.revision-1
   WHERE quote.request_id=p_request_id ORDER BY quote.revision DESC LIMIT 1;
  RETURN jsonb_build_object('can_offer',NOT v_buyer AND v_active,'quote',v_latest);
END;
$$;

REVOKE ALL ON FUNCTION marketplace.require_gaon_saathi_repair_context(marketplace.gaon_saathi_assisted_drafts),
  marketplace.offer_gaon_saathi_repair_quote(uuid,uuid,integer,integer,date,date,text,text),
  marketplace.accept_my_gaon_saathi_repair_quote(uuid,uuid,integer,boolean),
  marketplace.read_my_gaon_saathi_repair_quote(uuid) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.offer_gaon_saathi_repair_quote(uuid,uuid,integer,integer,date,date,text,text),
  marketplace.accept_my_gaon_saathi_repair_quote(uuid,uuid,integer,boolean),
  marketplace.read_my_gaon_saathi_repair_quote(uuid) TO authenticated;

COMMIT;
