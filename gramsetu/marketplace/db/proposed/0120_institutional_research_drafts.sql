-- Keep synthetic institutional research separate from buyer RFQs and invitations.
BEGIN;
DO $$
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'institutional_research_requires_disposable_database' USING ERRCODE='42501';
  END IF;
END;
$$;

CREATE TABLE marketplace.institutional_research_drafts (
  created_by uuid NOT NULL REFERENCES neon_auth."user"(id),
  id uuid NOT NULL,
  source_url text NOT NULL CHECK (length(source_url)<=240 AND source_url ~ '^https://institutions[.]example(/[a-z0-9-]+)+$'),
  observed_on date NOT NULL,
  reason text NOT NULL CHECK (reason IN ('PROCUREMENT_NOTICE','SECTOR_PROGRAMME','PUBLISHED_SUPPLY_NEED')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (created_by,id)
);
ALTER TABLE marketplace.institutional_research_drafts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.institutional_research_drafts FROM PUBLIC,anonymous,authenticated;

CREATE FUNCTION marketplace.require_institutional_research_operator()
RETURNS uuid LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE
  v_actor uuid := auth.uid();
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'institutional_research_requires_disposable_database' USING ERRCODE='42501';
  END IF;
  PERFORM 1 FROM marketplace.platform_roles
    WHERE user_id=v_actor AND revoked_at IS NULL AND platform_role IN ('OPERATIONS_ADMIN','SUPER_ADMIN')
    FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'institutional_research_operator_required' USING ERRCODE='42501';
  END IF;
  RETURN v_actor;
END;
$$;

CREATE FUNCTION marketplace.save_my_institutional_research_draft(
  p_id uuid,p_source_url text,p_observed_on date,p_reason text
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE
  v_actor uuid := marketplace.require_institutional_research_operator();
  v_saved marketplace.institutional_research_drafts;
BEGIN
  IF p_id IS NULL OR p_source_url IS NULL OR length(p_source_url)>240 OR
     p_source_url !~ '^https://institutions[.]example(/[a-z0-9-]+)+$' OR
     p_observed_on IS NULL OR NOT isfinite(p_observed_on) OR
     p_observed_on>(statement_timestamp() AT TIME ZONE 'Asia/Kolkata')::date OR
     p_reason IS NULL OR p_reason NOT IN ('PROCUREMENT_NOTICE','SECTOR_PROGRAMME','PUBLISHED_SUPPLY_NEED') THEN
    RAISE EXCEPTION 'institutional_research_invalid_draft' USING ERRCODE='22023';
  END IF;
  INSERT INTO marketplace.institutional_research_drafts(created_by,id,source_url,observed_on,reason)
    VALUES (v_actor,p_id,p_source_url,p_observed_on,p_reason)
    ON CONFLICT (created_by,id) DO NOTHING;
  SELECT * INTO STRICT v_saved FROM marketplace.institutional_research_drafts
    WHERE created_by=v_actor AND id=p_id;
  IF (v_saved.source_url,v_saved.observed_on,v_saved.reason) IS DISTINCT FROM (p_source_url,p_observed_on,p_reason) THEN
    RAISE EXCEPTION 'institutional_research_conflicting_retry' USING ERRCODE='22023';
  END IF;
  RETURN v_saved.id;
END;
$$;

CREATE FUNCTION marketplace.list_my_institutional_research_drafts()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE
  v_actor uuid := marketplace.require_institutional_research_operator();
BEGIN
  RETURN (
    SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'source_url',source_url,'observed_on',observed_on,
      'reason',reason,'status','DRAFT') ORDER BY created_at DESC,id DESC),'[]'::jsonb)
    FROM (SELECT id,source_url,observed_on,reason,created_at FROM marketplace.institutional_research_drafts
          WHERE created_by=v_actor ORDER BY created_at DESC,id DESC LIMIT 10) recent
  );
END;
$$;

REVOKE ALL ON FUNCTION marketplace.require_institutional_research_operator(),
  marketplace.save_my_institutional_research_draft(uuid,text,date,text),
  marketplace.list_my_institutional_research_drafts() FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.save_my_institutional_research_draft(uuid,text,date,text),
  marketplace.list_my_institutional_research_drafts() TO authenticated;
COMMIT;
