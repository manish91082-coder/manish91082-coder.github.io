-- Proposed real-capable City enrollment prerequisites. Not applied by this
-- migration to any hosted/production database. No policy is enabled or seeded;
-- trusted authorized release process must provision reviewed artifact metadata.
-- No client policy enabling, raw document upload, stock, payments or live grants.
BEGIN;
CREATE FUNCTION marketplace.reject_city_commercial_history_rewrite()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
BEGIN RAISE EXCEPTION 'city_commercial_history_append_only' USING ERRCODE='55000'; END $$;
CREATE TABLE marketplace.city_commercial_enrollment_policies (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 role text NOT NULL CHECK(role IN ('BUYER','PRODUCER','SELLER','FRANCHISE','DISTRIBUTOR')),
 terms_version text NOT NULL CHECK(terms_version ~ '^[A-Za-z0-9._/-]{1,100}$' AND terms_version !~ '^P0-'),
 terms_sha256 text NOT NULL CHECK(terms_sha256 ~ '^[0-9a-f]{64}$'),
 privacy_version text NOT NULL CHECK(privacy_version ~ '^[A-Za-z0-9._/-]{1,100}$'),
 privacy_sha256 text NOT NULL CHECK(privacy_sha256 ~ '^[0-9a-f]{64}$'),
 business_approval_sha256 text NOT NULL CHECK(business_approval_sha256 ~ '^[0-9a-f]{64}$'),
 effective_at timestamptz NOT NULL,
 enabled boolean NOT NULL DEFAULT false,
 revoked_at timestamptz,
 CHECK(terms_sha256<>privacy_sha256 AND terms_sha256<>business_approval_sha256 AND privacy_sha256<>business_approval_sha256),
 CHECK(revoked_at IS NULL OR NOT enabled),
 UNIQUE(role,terms_version,privacy_version)
);
CREATE UNIQUE INDEX city_commercial_enrollment_one_enabled_policy
 ON marketplace.city_commercial_enrollment_policies(role) WHERE enabled AND revoked_at IS NULL;
CREATE FUNCTION marketplace.guard_city_commercial_policy_metadata()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
BEGIN
 IF (NEW.id,NEW.role,NEW.terms_version,NEW.terms_sha256,NEW.privacy_version,NEW.privacy_sha256,NEW.business_approval_sha256,NEW.effective_at)
  IS DISTINCT FROM (OLD.id,OLD.role,OLD.terms_version,OLD.terms_sha256,OLD.privacy_version,OLD.privacy_sha256,OLD.business_approval_sha256,OLD.effective_at)
  OR (OLD.revoked_at IS NOT NULL AND (NEW.revoked_at IS DISTINCT FROM OLD.revoked_at OR NEW.enabled)) THEN
  RAISE EXCEPTION 'city_commercial_policy_metadata_immutable' USING ERRCODE='55000';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_city_commercial_policy_metadata BEFORE UPDATE ON marketplace.city_commercial_enrollment_policies
 FOR EACH ROW EXECUTE FUNCTION marketplace.guard_city_commercial_policy_metadata();
CREATE TRIGGER city_commercial_policy_no_delete BEFORE DELETE OR TRUNCATE ON marketplace.city_commercial_enrollment_policies
 FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();

CREATE TABLE marketplace.city_commercial_enrollments (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 applicant_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 role text NOT NULL CHECK(role IN ('BUYER','PRODUCER','SELLER','FRANCHISE','DISTRIBUTOR')),
 policy_id uuid NOT NULL REFERENCES marketplace.city_commercial_enrollment_policies(id),
 intake_id uuid UNIQUE REFERENCES marketplace.registration_intakes(id),
 request_id uuid NOT NULL,
 payload_sha256 text NOT NULL CHECK(payload_sha256 ~ '^[0-9a-f]{64}$'),
 accepted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK((role='BUYER')=(intake_id IS NULL)),
 UNIQUE(applicant_id,request_id)
);
CREATE UNIQUE INDEX city_commercial_one_buyer_acceptance_per_policy
 ON marketplace.city_commercial_enrollments(applicant_id,policy_id) WHERE role='BUYER';
-- Trusted private evidence service only: opaque storage reference and manifest
-- hash, not a public URL, KYC document, identity number or account credential.
CREATE TABLE marketplace.city_commercial_evidence_manifests (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 enrollment_id uuid NOT NULL REFERENCES marketplace.city_commercial_enrollments(id),
 manifest_sha256 text NOT NULL CHECK(manifest_sha256 ~ '^[0-9a-f]{64}$'),
 private_storage_reference uuid NOT NULL UNIQUE,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 expires_at timestamptz NOT NULL,
 revoked_at timestamptz,
 CHECK(expires_at>recorded_at),
 UNIQUE(enrollment_id,manifest_sha256)
);
CREATE FUNCTION marketplace.guard_city_commercial_evidence_manifest()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
BEGIN
 IF (NEW.id,NEW.enrollment_id,NEW.manifest_sha256,NEW.private_storage_reference,NEW.recorded_at,NEW.expires_at)
 IS DISTINCT FROM (OLD.id,OLD.enrollment_id,OLD.manifest_sha256,OLD.private_storage_reference,OLD.recorded_at,OLD.expires_at)
 OR (OLD.revoked_at IS NOT NULL AND NEW.revoked_at IS DISTINCT FROM OLD.revoked_at) THEN
 RAISE EXCEPTION 'city_commercial_evidence_manifest_immutable' USING ERRCODE='55000'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_city_commercial_evidence_manifest BEFORE UPDATE ON marketplace.city_commercial_evidence_manifests
 FOR EACH ROW EXECUTE FUNCTION marketplace.guard_city_commercial_evidence_manifest();
CREATE TRIGGER city_commercial_evidence_manifest_no_delete BEFORE DELETE OR TRUNCATE ON marketplace.city_commercial_evidence_manifests
 FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();

CREATE TABLE marketplace.city_commercial_role_attestations (
 enrollment_id uuid PRIMARY KEY REFERENCES marketplace.city_commercial_enrollments(id),
 verifier_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 review_event_id uuid NOT NULL UNIQUE REFERENCES marketplace.registration_review_events(id),
 private_evidence_manifest_sha256 text NOT NULL CHECK(private_evidence_manifest_sha256 ~ '^[0-9a-f]{64}$'),
 FOREIGN KEY(enrollment_id,private_evidence_manifest_sha256) REFERENCES marketplace.city_commercial_evidence_manifests(enrollment_id,manifest_sha256),
 request_id uuid NOT NULL,
 attested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(verifier_id,request_id)
);
CREATE TABLE marketplace.city_commercial_pending_role_bindings (
 enrollment_id uuid PRIMARY KEY REFERENCES marketplace.city_commercial_role_attestations(enrollment_id),
 organisation_id uuid NOT NULL UNIQUE REFERENCES marketplace.organisations(id),
 requested_role text NOT NULL CHECK(requested_role IN ('PRODUCER','SELLER','FRANCHISE','DISTRIBUTOR')),
 approved_by uuid NOT NULL REFERENCES neon_auth."user"(id),
 request_id uuid NOT NULL,
 bound_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(approved_by,request_id)
);
ALTER TABLE marketplace.city_commercial_enrollment_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_commercial_enrollment_policies FORCE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_commercial_enrollments ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_commercial_enrollments FORCE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_commercial_evidence_manifests ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_commercial_evidence_manifests FORCE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_commercial_role_attestations ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_commercial_role_attestations FORCE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_commercial_pending_role_bindings ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_commercial_pending_role_bindings FORCE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.city_commercial_enrollment_policies,marketplace.city_commercial_enrollments,
 marketplace.city_commercial_evidence_manifests,marketplace.city_commercial_role_attestations,marketplace.city_commercial_pending_role_bindings FROM PUBLIC,anonymous,authenticated;
CREATE TRIGGER city_commercial_enrollment_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.city_commercial_enrollments
 FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();
CREATE TRIGGER city_commercial_attestation_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.city_commercial_role_attestations
 FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();
CREATE TRIGGER city_commercial_binding_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.city_commercial_pending_role_bindings
 FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();

-- Current reviewed artifact metadata only. No business or private records.
CREATE FUNCTION marketplace.read_city_commercial_enrollment_policy(p_role text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
 SELECT jsonb_build_object('policy_id',id,'role',role,'terms_version',terms_version,'terms_sha256',terms_sha256,
 'privacy_version',privacy_version,'privacy_sha256',privacy_sha256)
 FROM marketplace.city_commercial_enrollment_policies WHERE role=p_role AND enabled AND revoked_at IS NULL
 AND effective_at<=statement_timestamp()
$$;

-- Accept only exact approved terms/notice and validated consent snapshot. New
-- business intake is created atomically with acceptance; prior/synthetic intake
-- records cannot be retrofitted into commercial enrollment. Buyer has no intake
-- or live customer profile here; identity enrollment precedes commerce access.
CREATE FUNCTION marketplace.submit_city_commercial_enrollment(
 p_role text,p_policy_id uuid,p_terms_sha256 text,p_privacy_sha256 text,
 p_payload jsonb,p_consent jsonb,p_request_id uuid,p_confirmed boolean
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=auth.uid(); policy marketplace.city_commercial_enrollment_policies;
 prior marketplace.city_commercial_enrollments; intake uuid; enrollment uuid; app_type text;
 digest text; item record; organisation_type text;
BEGIN
 IF actor IS NULL THEN RAISE EXCEPTION 'city_commercial_auth_required' USING ERRCODE='28000'; END IF;
 IF p_role IS NULL OR p_role NOT IN ('BUYER','PRODUCER','SELLER','FRANCHISE','DISTRIBUTOR') OR p_request_id IS NULL
 OR p_confirmed IS DISTINCT FROM true OR p_policy_id IS NULL THEN RAISE EXCEPTION 'city_commercial_confirmation_required' USING ERRCODE='22023'; END IF;
 SELECT * INTO policy FROM marketplace.city_commercial_enrollment_policies WHERE id=p_policy_id AND role=p_role
 AND enabled AND revoked_at IS NULL AND effective_at<=clock_timestamp() FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_commercial_enrollment_closed' USING ERRCODE='55000'; END IF;
 IF (p_terms_sha256,p_privacy_sha256) IS DISTINCT FROM (policy.terms_sha256,policy.privacy_sha256)
 OR p_consent IS NULL OR jsonb_typeof(p_consent) IS DISTINCT FROM 'object'
 OR p_consent IS DISTINCT FROM jsonb_build_object('privacy_notice_version',policy.privacy_version,'application_processing',true,
  'accuracy_declaration',true,'approval_boundary_acknowledged',true) THEN
 RAISE EXCEPTION 'city_commercial_terms_or_consent_mismatch' USING ERRCODE='42501'; END IF;
 digest:=encode(sha256(convert_to(jsonb_build_object('payload',p_payload,'consent',p_consent)::text,'UTF8')),'hex');
 PERFORM 1 FROM neon_auth."user" WHERE id=actor FOR UPDATE;
 SELECT * INTO prior FROM marketplace.city_commercial_enrollments WHERE applicant_id=actor AND request_id=p_request_id;
 IF FOUND THEN
  IF (prior.role,prior.policy_id,prior.payload_sha256) IS DISTINCT FROM (p_role,p_policy_id,digest) THEN
   RAISE EXCEPTION 'city_commercial_enrollment_conflicting_replay' USING ERRCODE='22023';
  END IF;
  RETURN prior.id;
 END IF;
 IF EXISTS(SELECT 1 FROM marketplace.registration_intakes WHERE applicant_user_id=actor AND idempotency_key=p_request_id) THEN
  RAISE EXCEPTION 'city_commercial_prior_intake_not_eligible' USING ERRCODE='22023';
 END IF;
 IF p_role='BUYER' THEN
  IF p_payload IS NOT NULL THEN RAISE EXCEPTION 'city_commercial_buyer_payload_not_required' USING ERRCODE='22023'; END IF;
  IF EXISTS(SELECT 1 FROM marketplace.city_commercial_enrollments WHERE applicant_id=actor AND role='BUYER' AND policy_id=p_policy_id) THEN
   RAISE EXCEPTION 'city_commercial_buyer_already_enrolled' USING ERRCODE='22023'; END IF;
 ELSE
  -- Existing intake RPC accepts only this exact approved notice version; if
  -- owner approves a revised notice, this schema contract must be revised first.
  IF policy.privacy_version<>'GRAMSETU-REGISTRATION-PRIVACY-1.0' THEN
   RAISE EXCEPTION 'city_commercial_registration_notice_version_unavailable' USING ERRCODE='55000'; END IF;
  IF jsonb_typeof(p_payload) IS DISTINCT FROM 'object' OR octet_length(p_payload::text)>32768 THEN
   RAISE EXCEPTION 'city_commercial_application_payload_invalid' USING ERRCODE='22023';
  END IF;
  IF EXISTS(SELECT 1 FROM jsonb_each(CASE WHEN jsonb_typeof(p_payload->'consent')='object' THEN p_payload->'consent' ELSE '{}'::jsonb END) v
    WHERE v.key IN ('contact_followup_optional','public_profile_optional') AND v.value IS DISTINCT FROM 'false'::jsonb)
  OR EXISTS(SELECT 1 FROM jsonb_each(CASE WHEN jsonb_typeof(p_payload->'evidence')='object' THEN p_payload->'evidence' ELSE '{}'::jsonb END) v
    WHERE v.key IN ('pending_notes','compliance_questions') AND v.value IS DISTINCT FROM 'null'::jsonb) THEN
   RAISE EXCEPTION 'city_commercial_separate_optional_consent_or_private_evidence_required' USING ERRCODE='42501';
  END IF;
  -- Reject arbitrary nested objects or raw document-like structured data in
  -- allowed intake groups. Separate private evidence service stores documents;
  -- this endpoint accepts only bounded scalar/flat string-list form values.
  FOR item IN SELECT g.key AS group_name,v.key,v.value FROM jsonb_each(p_payload) g
   CROSS JOIN LATERAL jsonb_each(CASE WHEN jsonb_typeof(g.value)='object' THEN g.value ELSE '{}'::jsonb END) v
  LOOP
   IF jsonb_typeof(item.value) NOT IN ('string','number','boolean','null','array')
     OR (CASE WHEN jsonb_typeof(item.value)='array' THEN
      (jsonb_array_length(item.value)>80 OR EXISTS(SELECT 1 FROM jsonb_array_elements(item.value) x WHERE jsonb_typeof(x)<>'string' OR length(x#>>'{}')>200)) ELSE false END)
     OR (jsonb_typeof(item.value)='string' AND length(item.value#>>'{}')>1000) THEN
    RAISE EXCEPTION 'city_commercial_structured_evidence_not_allowed' USING ERRCODE='22023';
   END IF;
  END LOOP;
  app_type:=CASE p_role WHEN 'DISTRIBUTOR' THEN 'PARTNER' ELSE p_role END;
  organisation_type:=p_payload#>>'{organisation,organisation_type}';
  IF p_payload->>'application_type' IS DISTINCT FROM app_type
  OR EXISTS(SELECT 1 FROM jsonb_each(p_payload) v WHERE v.key NOT IN ('organisation','applicant','operating_site','profile','evidence','consent') AND jsonb_typeof(v.value) NOT IN ('string','null'))
  OR jsonb_typeof(p_payload#>'{organisation,organisation_type}') IS DISTINCT FROM 'string'
  OR jsonb_typeof(p_payload#>'{organisation,public_name}') IS DISTINCT FROM 'string'
  OR jsonb_typeof(p_payload#>'{applicant,representative_name}') IS DISTINCT FROM 'string'
  OR jsonb_typeof(p_payload#>'{operating_site,district}') IS DISTINCT FROM 'string'
  OR jsonb_typeof(p_payload#>'{operating_site,pincode}') IS DISTINCT FROM 'string'
  OR jsonb_typeof(p_payload#>'{operating_site,state}') IS DISTINCT FROM 'string'
  OR (p_role='PRODUCER' AND (organisation_type IS NULL OR organisation_type NOT IN ('PRODUCER','SHG','FPO','MANUFACTURER')))
  OR (p_role='SELLER' AND (organisation_type IS NULL OR organisation_type NOT IN ('SELLER','MANUFACTURER','FPO','SHG')))
  OR (p_role='FRANCHISE' AND organisation_type IS DISTINCT FROM 'FRANCHISE_OPERATOR')
  OR (p_role='DISTRIBUTOR' AND (organisation_type IS DISTINCT FROM 'LOCAL_PARTNER' OR p_payload#>>'{profile,partner_type}' IS DISTINCT FROM 'DISTRIBUTOR'))
  OR (p_payload#>>'{operating_site,state}') IS DISTINCT FROM 'Madhya Pradesh'
  OR (p_payload#>>'{operating_site,pincode}') IS NULL OR (p_payload#>>'{operating_site,pincode}') !~ '^[1-9][0-9]{5}$'
  OR length(btrim(coalesce(p_payload#>>'{organisation,public_name}',''))) NOT BETWEEN 2 AND 160
  THEN RAISE EXCEPTION 'city_commercial_role_or_site_mismatch' USING ERRCODE='22023'; END IF;
  intake:=marketplace.submit_registration(app_type,'gramsetu-registration/1.2',p_payload,p_consent,p_request_id);
 END IF;
 INSERT INTO marketplace.city_commercial_enrollments(applicant_id,role,policy_id,intake_id,request_id,payload_sha256)
 VALUES(actor,p_role,p_policy_id,intake,p_request_id,digest) RETURNING id INTO enrollment;
 INSERT INTO marketplace.audit_events(actor_user_id,action,target_type,target_id,request_id,event_metadata)
 VALUES(actor,'CITY_COMMERCIAL_ENROLLMENT_ACCEPTED','city_commercial_enrollment',enrollment,p_request_id::text,
 jsonb_build_object('role',p_role,'policy_id',policy.id,'terms_version',policy.terms_version,'privacy_version',policy.privacy_version));
 RETURN enrollment;
END $$;

CREATE FUNCTION marketplace.read_my_city_commercial_enrollments()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object('enrollment_id',e.id,'role',e.role,'policy_id',e.policy_id,'intake_id',e.intake_id,
 'accepted_at',e.accepted_at,'policy_current',p.enabled AND p.revoked_at IS NULL AND p.effective_at<=statement_timestamp(),
 'intake_status',i.application_status,'review_attested',a.enrollment_id IS NOT NULL,
 'private_evidence_current',coalesce(manifest.revoked_at IS NULL AND manifest.expires_at>statement_timestamp() AND manifest.id IS NOT NULL,false),'organisation_id',b.organisation_id,
 'organisation_status',o.organisation_status,'membership_status',m.membership_status,'commercial_activation',false)
 ORDER BY e.accepted_at,e.id),'[]'::jsonb)
 FROM marketplace.city_commercial_enrollments e JOIN marketplace.city_commercial_enrollment_policies p ON p.id=e.policy_id
 LEFT JOIN marketplace.registration_intakes i ON i.id=e.intake_id
 LEFT JOIN marketplace.city_commercial_role_attestations a ON a.enrollment_id=e.id
 LEFT JOIN marketplace.city_commercial_evidence_manifests manifest ON manifest.enrollment_id=e.id AND manifest.manifest_sha256=a.private_evidence_manifest_sha256
 LEFT JOIN marketplace.city_commercial_pending_role_bindings b ON b.enrollment_id=e.id
 LEFT JOIN marketplace.organisations o ON o.id=b.organisation_id
 LEFT JOIN marketplace.organisation_members m ON m.organisation_id=b.organisation_id AND m.user_id=e.applicant_id
 WHERE e.applicant_id=auth.uid()
$$;

-- Human verifier attests only an exact reviewed protected application; no raw
-- KYC bytes/identifier or arbitrary reviewer-supplied role are accepted.
CREATE FUNCTION marketplace.attest_city_commercial_business_role(p_enrollment_id uuid,p_manifest_sha256 text,p_request_id uuid,p_confirmed boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=auth.uid();e marketplace.city_commercial_enrollments; i marketplace.registration_intakes;
 prior marketplace.city_commercial_role_attestations; decision uuid;reviewer uuid;
BEGIN
 IF actor IS NULL OR NOT marketplace.has_platform_role('VERIFIER') THEN RAISE EXCEPTION 'city_commercial_verifier_required' USING ERRCODE='42501'; END IF;
 IF p_confirmed IS DISTINCT FROM true OR p_request_id IS NULL OR p_manifest_sha256 IS NULL OR p_manifest_sha256 !~ '^[0-9a-f]{64}$' THEN
  RAISE EXCEPTION 'city_commercial_evidence_confirmation_required' USING ERRCODE='22023'; END IF;
 SELECT * INTO e FROM marketplace.city_commercial_enrollments WHERE id=p_enrollment_id FOR UPDATE;
 IF NOT FOUND OR e.applicant_id=actor OR e.role='BUYER' THEN RAISE EXCEPTION 'city_commercial_business_enrollment_unavailable' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=actor AND platform_role='VERIFIER' AND revoked_at IS NULL FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_commercial_verifier_required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM marketplace.city_commercial_enrollment_policies WHERE id=e.policy_id AND enabled AND revoked_at IS NULL AND effective_at<=clock_timestamp() FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_commercial_enrollment_closed' USING ERRCODE='55000'; END IF;
 SELECT * INTO STRICT i FROM marketplace.registration_intakes WHERE id=e.intake_id FOR SHARE;
 IF i.applicant_user_id<>e.applicant_id OR i.application_status<>'APPROVED_IN_PRINCIPLE' THEN
  RAISE EXCEPTION 'city_commercial_current_intake_review_required' USING ERRCODE='55000'; END IF;
 SELECT id,actor_user_id INTO decision,reviewer FROM marketplace.registration_review_events
 WHERE registration_intake_id=i.id AND event_type='APPROVED_IN_PRINCIPLE' AND decision_code='PRELIMINARY_REVIEW_PASSED'
 ORDER BY created_at DESC,id DESC LIMIT 1;
 IF decision IS NULL OR reviewer<>actor THEN RAISE EXCEPTION 'city_commercial_exact_review_actor_required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM marketplace.city_commercial_evidence_manifests WHERE enrollment_id=e.id AND manifest_sha256=p_manifest_sha256
 AND revoked_at IS NULL AND expires_at>clock_timestamp() FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_commercial_current_private_evidence_required' USING ERRCODE='55000'; END IF;
 SELECT * INTO prior FROM marketplace.city_commercial_role_attestations WHERE enrollment_id=e.id;
 IF FOUND THEN
  IF (prior.verifier_id,prior.review_event_id,prior.private_evidence_manifest_sha256,prior.request_id) IS DISTINCT FROM (actor,decision,p_manifest_sha256,p_request_id) THEN
   RAISE EXCEPTION 'city_commercial_attestation_conflict' USING ERRCODE='22023'; END IF;
  RETURN e.id;
 END IF;
 IF i.organisation_id IS NOT NULL THEN RAISE EXCEPTION 'city_commercial_current_intake_review_required' USING ERRCODE='55000'; END IF;
 INSERT INTO marketplace.city_commercial_role_attestations(enrollment_id,verifier_id,review_event_id,private_evidence_manifest_sha256,request_id)
 VALUES(e.id,actor,decision,p_manifest_sha256,p_request_id);
 RETURN e.id;
END $$;

-- Even after reviewed evidence, this binds only a pending canonical entity.
-- No active site, seller/partner profile, inventory grant, provider account,
-- territory allocation or commercial capability is inferred. DISTRIBUTOR is
-- represented honestly by requested_role; generic LOCAL_PARTNER not FULFILMENT.
CREATE FUNCTION marketplace.bind_city_commercial_pending_role(p_enrollment_id uuid,p_request_id uuid,p_confirmed boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=auth.uid(); e marketplace.city_commercial_enrollments; i marketplace.registration_intakes;
 a marketplace.city_commercial_role_attestations; prior marketplace.city_commercial_pending_role_bindings;
 decision uuid; org uuid; kind text;
BEGIN
 IF actor IS NULL OR NOT marketplace.has_platform_role('OPERATIONS_ADMIN') THEN RAISE EXCEPTION 'city_commercial_operations_required' USING ERRCODE='42501'; END IF;
 IF p_confirmed IS DISTINCT FROM true OR p_request_id IS NULL THEN RAISE EXCEPTION 'city_commercial_binding_confirmation_required' USING ERRCODE='22023'; END IF;
 SELECT * INTO e FROM marketplace.city_commercial_enrollments WHERE id=p_enrollment_id FOR UPDATE;
 IF NOT FOUND OR e.applicant_id=actor OR e.role='BUYER' THEN RAISE EXCEPTION 'city_commercial_business_enrollment_unavailable' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=actor AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_commercial_operations_required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM marketplace.city_commercial_enrollment_policies WHERE id=e.policy_id AND enabled AND revoked_at IS NULL AND effective_at<=clock_timestamp() FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_commercial_enrollment_closed' USING ERRCODE='55000'; END IF;
 SELECT * INTO STRICT i FROM marketplace.registration_intakes WHERE id=e.intake_id FOR UPDATE;
 IF i.applicant_user_id<>e.applicant_id OR i.application_status<>'APPROVED_IN_PRINCIPLE' THEN RAISE EXCEPTION 'city_commercial_current_intake_review_required' USING ERRCODE='55000'; END IF;
 SELECT * INTO a FROM marketplace.city_commercial_role_attestations WHERE enrollment_id=e.id;
 IF NOT FOUND OR a.verifier_id IN (actor,e.applicant_id) THEN RAISE EXCEPTION 'city_commercial_independent_attestation_required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=a.verifier_id AND platform_role='VERIFIER' AND revoked_at IS NULL FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_commercial_independent_attestation_required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM marketplace.city_commercial_evidence_manifests WHERE enrollment_id=e.id AND manifest_sha256=a.private_evidence_manifest_sha256
 AND revoked_at IS NULL AND expires_at>clock_timestamp() FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_commercial_current_private_evidence_required' USING ERRCODE='55000'; END IF;
 SELECT id INTO decision FROM marketplace.registration_review_events WHERE registration_intake_id=i.id AND event_type='APPROVED_IN_PRINCIPLE'
 AND decision_code='PRELIMINARY_REVIEW_PASSED' ORDER BY created_at DESC,id DESC LIMIT 1;
 IF decision IS DISTINCT FROM a.review_event_id THEN RAISE EXCEPTION 'city_commercial_current_attestation_required' USING ERRCODE='55000'; END IF;
 SELECT * INTO prior FROM marketplace.city_commercial_pending_role_bindings WHERE enrollment_id=e.id;
 IF FOUND THEN
  IF (prior.approved_by,prior.request_id,prior.requested_role,prior.organisation_id) IS DISTINCT FROM (actor,p_request_id,e.role,i.organisation_id) THEN
   RAISE EXCEPTION 'city_commercial_binding_conflict' USING ERRCODE='22023'; END IF;
  RETURN prior.organisation_id;
 END IF;
 IF i.organisation_id IS NOT NULL THEN RAISE EXCEPTION 'city_commercial_binding_conflict' USING ERRCODE='22023'; END IF;
 kind:=CASE e.role WHEN 'DISTRIBUTOR' THEN 'LOCAL_PARTNER' WHEN 'FRANCHISE' THEN 'FRANCHISE_OPERATOR'
 WHEN 'SELLER' THEN 'SELLER' ELSE i.intake_payload#>>'{organisation,organisation_type}' END;
 INSERT INTO marketplace.organisations(organisation_type,public_name,organisation_status,created_by)
 VALUES(kind,btrim(i.intake_payload#>>'{organisation,public_name}'),'UNDER_REVIEW',e.applicant_id) RETURNING id INTO org;
 INSERT INTO marketplace.organisation_members(organisation_id,user_id,member_role,membership_status)
 VALUES(org,e.applicant_id,CASE WHEN e.role IN ('DISTRIBUTOR','FRANCHISE') THEN 'PARTNER_OPERATOR' ELSE 'OWNER' END,'INVITED');
 INSERT INTO marketplace.city_commercial_pending_role_bindings(enrollment_id,organisation_id,requested_role,approved_by,request_id)
 VALUES(e.id,org,e.role,actor,p_request_id);
 UPDATE marketplace.registration_intakes SET organisation_id=org,updated_at=clock_timestamp() WHERE id=i.id;
 INSERT INTO marketplace.audit_events(actor_user_id,organisation_id,action,target_type,target_id,request_id,event_metadata)
 VALUES(actor,org,'CITY_COMMERCIAL_ROLE_PENDING','city_commercial_enrollment',e.id,p_request_id::text,
 jsonb_build_object('role',e.role,'commercial_activation',false,'review_event_id',decision));
 RETURN org;
END $$;

CREATE FUNCTION marketplace.suspend_rejected_city_commercial_pending_role()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE org uuid;
BEGIN
 IF NEW.application_status NOT IN ('REJECTED','WITHDRAWN','NEEDS_INFORMATION') OR NEW.application_status=OLD.application_status THEN RETURN NEW; END IF;
 SELECT b.organisation_id INTO org FROM marketplace.city_commercial_enrollments e
 JOIN marketplace.city_commercial_pending_role_bindings b ON b.enrollment_id=e.id
 WHERE e.intake_id=NEW.id AND e.applicant_id=NEW.applicant_user_id AND b.organisation_id=NEW.organisation_id;
 IF org IS NULL THEN RETURN NEW; END IF;
 UPDATE marketplace.organisations SET organisation_status='SUSPENDED',updated_at=clock_timestamp() WHERE id=org;
 UPDATE marketplace.organisation_members SET membership_status='SUSPENDED' WHERE organisation_id=org AND user_id=NEW.applicant_user_id
 AND membership_status IN ('INVITED','ACTIVE');
 RETURN NEW;
END $$;
CREATE TRIGGER suspend_rejected_city_commercial_pending_role AFTER UPDATE OF application_status ON marketplace.registration_intakes
 FOR EACH ROW EXECUTE FUNCTION marketplace.suspend_rejected_city_commercial_pending_role();

REVOKE ALL ON FUNCTION marketplace.reject_city_commercial_history_rewrite(),marketplace.guard_city_commercial_policy_metadata(),marketplace.guard_city_commercial_evidence_manifest(),marketplace.read_city_commercial_enrollment_policy(text),
 marketplace.submit_city_commercial_enrollment(text,uuid,text,text,jsonb,jsonb,uuid,boolean),marketplace.read_my_city_commercial_enrollments(),
 marketplace.attest_city_commercial_business_role(uuid,text,uuid,boolean),marketplace.bind_city_commercial_pending_role(uuid,uuid,boolean),
 marketplace.suspend_rejected_city_commercial_pending_role() FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.read_city_commercial_enrollment_policy(text),marketplace.submit_city_commercial_enrollment(text,uuid,text,text,jsonb,jsonb,uuid,boolean),
 marketplace.read_my_city_commercial_enrollments(),marketplace.attest_city_commercial_business_role(uuid,text,uuid,boolean),
 marketplace.bind_city_commercial_pending_role(uuid,uuid,boolean) TO authenticated;
COMMIT;
