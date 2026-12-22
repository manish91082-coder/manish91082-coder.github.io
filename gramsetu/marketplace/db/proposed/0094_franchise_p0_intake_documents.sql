-- Reuse the registration intake for synthetic role applications and document evidence.
BEGIN;

DO $$
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'franchise_sandbox_only' USING ERRCODE='42501';
  END IF;
END;
$$;

CREATE TABLE marketplace.franchise_p0_intake_documents (
  applicant_id uuid NOT NULL REFERENCES neon_auth."user"(id),
  role text NOT NULL CHECK (role IN ('SELLER','FRANCHISE','DISTRIBUTOR')),
  intake_id uuid NOT NULL UNIQUE REFERENCES marketplace.registration_intakes(id),
  PRIMARY KEY (applicant_id,role)
);
CREATE TABLE marketplace.franchise_p0_seller_agreements (
  intake_id uuid PRIMARY KEY REFERENCES marketplace.franchise_p0_intake_documents(intake_id),
  version text NOT NULL CHECK (version='P0-SELLER-1'),
  accepted_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE marketplace.franchise_p0_intake_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.franchise_p0_seller_agreements ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.franchise_p0_intake_documents,marketplace.franchise_p0_seller_agreements
  FROM PUBLIC,anonymous,authenticated;
CREATE TRIGGER franchise_p0_intake_documents_append_only BEFORE UPDATE OR DELETE OR TRUNCATE
ON marketplace.franchise_p0_intake_documents FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();
CREATE TRIGGER franchise_p0_seller_agreements_append_only BEFORE UPDATE OR DELETE OR TRUNCATE
ON marketplace.franchise_p0_seller_agreements FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();

CREATE FUNCTION marketplace.read_my_franchise_p0_intake(p_role text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
  SELECT jsonb_build_object('owner_id',p0.applicant_id,'role',p0.role,'intake_id',p0.intake_id,
    'status',intake.application_status,'version',intake.form_schema_version,'submitted_at',intake.submitted_at,
    'agreement_version',agreement.version,'agreement_accepted_at',agreement.accepted_at)
  FROM marketplace.franchise_p0_intake_documents p0
  JOIN marketplace.registration_intakes intake ON intake.id=p0.intake_id AND intake.applicant_user_id=p0.applicant_id
  LEFT JOIN marketplace.franchise_p0_seller_agreements agreement ON agreement.intake_id=intake.id
  WHERE current_database() ~ '^gramsetu_stock_test_[0-9a-f]{12}$' AND p0.applicant_id=auth.uid() AND p0.role=p_role;
$$;

CREATE FUNCTION marketplace.submit_my_franchise_p0_intake(p_role text,p_request_id uuid,p_confirmed boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_type text;
  v_version text := 'gramsetu-registration/1.2';
  v_consent jsonb := '{"notice_version":"GRAMSETU-REGISTRATION-PRIVACY-1.0","application_processing":true,"accuracy_declaration":true,"approval_boundary_acknowledged":true}';
  v_payload jsonb;
  v_intake uuid;
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' OR v_actor IS NULL THEN
    RAISE EXCEPTION 'franchise_sandbox_only' USING ERRCODE='42501';
  END IF;
  IF p_role IS NULL OR p_role NOT IN ('SELLER','FRANCHISE','DISTRIBUTOR') OR p_request_id IS NULL
    OR p_confirmed IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'franchise_p0_intake_confirmation_required' USING ERRCODE='22023';
  END IF;
  PERFORM 1 FROM neon_auth."user" WHERE id=v_actor FOR UPDATE;
  IF EXISTS (SELECT 1 FROM marketplace.franchise_p0_intake_documents WHERE applicant_id=v_actor AND role=p_role) THEN
    RETURN marketplace.read_my_franchise_p0_intake(p_role);
  END IF;
  IF EXISTS (SELECT 1 FROM marketplace.registration_intakes WHERE applicant_user_id=v_actor AND idempotency_key=p_request_id) THEN
    RAISE EXCEPTION 'franchise_p0_intake_request_reused' USING ERRCODE='22023';
  END IF;
  v_type := CASE p_role WHEN 'DISTRIBUTOR' THEN 'PARTNER' ELSE p_role END;
  v_payload := jsonb_build_object('schema_version',v_version,'application_type',v_type,'client_state','SUBMITTED',
    'organisation',jsonb_build_object('public_name','काल्पनिक परीक्षण संस्था'),
    'applicant',jsonb_build_object('representative_name','काल्पनिक परीक्षण आवेदक'),
    'operating_site',jsonb_build_object('state','Madhya Pradesh','district','Ujjain'),
    'profile',CASE p_role WHEN 'DISTRIBUTOR' THEN '{"partner_type":"DISTRIBUTOR"}'::jsonb ELSE '{}'::jsonb END,
    'evidence',jsonb_build_object('upload_status','NOT_ENABLED_PRIVATE_EVIDENCE_REQUIRED'),
    'consent',v_consent);
  v_intake := marketplace.submit_registration(v_type,v_version,v_payload,
    (v_consent-'notice_version') || jsonb_build_object('privacy_notice_version',v_consent->>'notice_version'),p_request_id);
  INSERT INTO marketplace.franchise_p0_intake_documents(applicant_id,role,intake_id) VALUES (v_actor,p_role,v_intake);
  RETURN marketplace.read_my_franchise_p0_intake(p_role);
END;
$$;

CREATE FUNCTION marketplace.accept_my_franchise_p0_seller_agreement(p_intake_id uuid,p_version text,p_confirmed boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' OR auth.uid() IS NULL THEN
    RAISE EXCEPTION 'franchise_sandbox_only' USING ERRCODE='42501';
  END IF;
  IF p_version IS DISTINCT FROM 'P0-SELLER-1' OR p_confirmed IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'franchise_p0_terms_required' USING ERRCODE='22023';
  END IF;
  PERFORM 1 FROM marketplace.franchise_p0_intake_documents
  WHERE intake_id=p_intake_id AND applicant_id=auth.uid() AND role='SELLER' FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'franchise_p0_intake_unavailable' USING ERRCODE='42501'; END IF;
  INSERT INTO marketplace.franchise_p0_seller_agreements(intake_id,version)
  VALUES (p_intake_id,p_version) ON CONFLICT (intake_id) DO NOTHING;
  RETURN marketplace.read_my_franchise_p0_intake('SELLER');
END;
$$;

REVOKE ALL ON FUNCTION marketplace.read_my_franchise_p0_intake(text),
  marketplace.submit_my_franchise_p0_intake(text,uuid,boolean),
  marketplace.accept_my_franchise_p0_seller_agreement(uuid,text,boolean) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.read_my_franchise_p0_intake(text),
  marketplace.submit_my_franchise_p0_intake(text,uuid,boolean),
  marketplace.accept_my_franchise_p0_seller_agreement(uuid,text,boolean) TO authenticated;

COMMIT;
