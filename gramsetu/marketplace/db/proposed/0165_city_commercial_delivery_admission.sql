-- Commercial delivery admission and reviewed local coverage only, default empty.
-- No ACTIVE home service area/profile, order, assignment, route, vehicle or money.
BEGIN;
-- Reuse 0143 policy/enrollment/attestation/binding and 0146 identity/site proofs.
-- General actor activation retains its existing role check and cannot provision
-- DELIVERY; dedicated admission below has a narrower verified transport contract.
ALTER TABLE marketplace.city_commercial_enrollment_policies DROP CONSTRAINT city_commercial_enrollment_policies_role_check;
ALTER TABLE marketplace.city_commercial_enrollment_policies ADD CONSTRAINT city_commercial_enrollment_policies_role_check CHECK(role IN ('BUYER','PRODUCER','SELLER','FRANCHISE','DISTRIBUTOR','DELIVERY'));
ALTER TABLE marketplace.city_commercial_enrollments DROP CONSTRAINT city_commercial_enrollments_role_check;
ALTER TABLE marketplace.city_commercial_enrollments ADD CONSTRAINT city_commercial_enrollments_role_check CHECK(role IN ('BUYER','PRODUCER','SELLER','FRANCHISE','DISTRIBUTOR','DELIVERY'));
ALTER TABLE marketplace.city_commercial_pending_role_bindings DROP CONSTRAINT city_commercial_pending_role_bindings_requested_role_check;
ALTER TABLE marketplace.city_commercial_pending_role_bindings ADD CONSTRAINT city_commercial_pending_role_bindings_requested_role_check CHECK(requested_role IN ('PRODUCER','SELLER','FRANCHISE','DISTRIBUTOR','DELIVERY'));

CREATE FUNCTION marketplace.submit_city_commercial_delivery_enrollment(
 p_policy_id uuid,p_terms_sha256 text,p_privacy_sha256 text,p_payload jsonb,p_consent jsonb,p_request_id uuid,p_confirmed boolean
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=marketplace.current_auth_user_id(); policy marketplace.city_commercial_enrollment_policies;
 prior marketplace.city_commercial_enrollments; intake uuid; enrollment uuid; digest text; item record;
BEGIN
 IF actor IS NULL THEN RAISE EXCEPTION 'city_commercial_auth_required' USING ERRCODE='28000'; END IF;
 IF p_confirmed IS DISTINCT FROM true OR p_request_id IS NULL OR p_policy_id IS NULL THEN RAISE EXCEPTION 'delivery_confirmation_required' USING ERRCODE='22023'; END IF;
 SELECT * INTO policy FROM marketplace.city_commercial_enrollment_policies WHERE id=p_policy_id AND role='DELIVERY'
  AND enabled AND revoked_at IS NULL AND effective_at<=clock_timestamp() FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'delivery_enrollment_closed' USING ERRCODE='55000'; END IF;
 IF (p_terms_sha256,p_privacy_sha256) IS DISTINCT FROM (policy.terms_sha256,policy.privacy_sha256)
  OR policy.privacy_version<>'GRAMSETU-REGISTRATION-PRIVACY-1.0'
  OR p_consent IS DISTINCT FROM jsonb_build_object('privacy_notice_version',policy.privacy_version,'application_processing',true,'accuracy_declaration',true,'approval_boundary_acknowledged',true)
 THEN RAISE EXCEPTION 'delivery_terms_or_consent_mismatch' USING ERRCODE='42501'; END IF;
 IF jsonb_typeof(p_payload) IS DISTINCT FROM 'object' OR octet_length(p_payload::text)>32768
  OR EXISTS(SELECT 1 FROM jsonb_each(p_payload) v WHERE v.key NOT IN ('organisation','applicant','operating_site','profile','evidence','consent') AND jsonb_typeof(v.value) NOT IN ('string','null'))
  OR jsonb_typeof(p_payload#>'{organisation,organisation_type}') IS DISTINCT FROM 'string'
  OR jsonb_typeof(p_payload#>'{organisation,public_name}') IS DISTINCT FROM 'string'
  OR jsonb_typeof(p_payload#>'{applicant,representative_name}') IS DISTINCT FROM 'string'
  OR jsonb_typeof(p_payload#>'{operating_site,district}') IS DISTINCT FROM 'string'
  OR jsonb_typeof(p_payload#>'{operating_site,pincode}') IS DISTINCT FROM 'string'
  OR jsonb_typeof(p_payload#>'{operating_site,state}') IS DISTINCT FROM 'string'
  OR p_payload->>'application_type' IS DISTINCT FROM 'DELIVERY'
  OR p_payload#>>'{organisation,organisation_type}' IS DISTINCT FROM 'LOCAL_PARTNER'
  OR p_payload#>>'{profile,partner_type}' IS DISTINCT FROM 'DELIVERY'
  OR p_payload#>>'{operating_site,state}' IS DISTINCT FROM 'Madhya Pradesh'
  OR p_payload#>>'{operating_site,pincode}' IS NULL OR p_payload#>>'{operating_site,pincode}' !~ '^[1-9][0-9]{5}$'
  OR length(btrim(coalesce(p_payload#>>'{organisation,public_name}',''))) NOT BETWEEN 2 AND 160
  OR length(btrim(coalesce(p_payload#>>'{operating_site,site_name}',''))) NOT BETWEEN 2 AND 160
 THEN RAISE EXCEPTION 'delivery_role_or_site_mismatch' USING ERRCODE='22023'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_each(CASE WHEN jsonb_typeof(p_payload->'consent')='object' THEN p_payload->'consent' ELSE '{}'::jsonb END) v
  WHERE v.key IN ('contact_followup_optional','public_profile_optional') AND v.value IS DISTINCT FROM 'false'::jsonb)
 OR EXISTS(SELECT 1 FROM jsonb_each(CASE WHEN jsonb_typeof(p_payload->'evidence')='object' THEN p_payload->'evidence' ELSE '{}'::jsonb END) v
  WHERE v.key IN ('pending_notes','compliance_questions') AND v.value IS DISTINCT FROM 'null'::jsonb)
 THEN RAISE EXCEPTION 'delivery_private_evidence_required' USING ERRCODE='42501'; END IF;
 FOR item IN SELECT g.key AS group_name,v.key,v.value FROM jsonb_each(p_payload) g
  CROSS JOIN LATERAL jsonb_each(CASE WHEN jsonb_typeof(g.value)='object' THEN g.value ELSE '{}'::jsonb END) v
 LOOP
  IF jsonb_typeof(item.value) NOT IN ('string','number','boolean','null','array')
  OR (CASE WHEN jsonb_typeof(item.value)='array' THEN jsonb_array_length(item.value)>80 OR EXISTS(SELECT 1 FROM jsonb_array_elements(item.value) x WHERE jsonb_typeof(x)<>'string' OR length(x#>>'{}')>200) ELSE false END)
  OR (jsonb_typeof(item.value)='string' AND length(item.value#>>'{}')>1000)
  THEN RAISE EXCEPTION 'delivery_structured_evidence_not_allowed' USING ERRCODE='22023'; END IF;
 END LOOP;
 digest:=encode(sha256(convert_to(jsonb_build_object('payload',p_payload,'consent',p_consent)::text,'UTF8')),'hex');
 PERFORM 1 FROM neon_auth."user" WHERE id=actor FOR UPDATE;
 SELECT * INTO prior FROM marketplace.city_commercial_enrollments WHERE applicant_id=actor AND request_id=p_request_id;
 IF FOUND THEN
  IF (prior.role,prior.policy_id,prior.payload_sha256) IS DISTINCT FROM ('DELIVERY'::text,p_policy_id,digest) THEN RAISE EXCEPTION 'delivery_enrollment_conflicting_replay' USING ERRCODE='22023'; END IF;
  RETURN prior.id;
 END IF;
 IF EXISTS(SELECT 1 FROM marketplace.registration_intakes WHERE applicant_user_id=actor AND idempotency_key=p_request_id)
 OR EXISTS(SELECT 1 FROM marketplace.city_commercial_enrollments e WHERE e.applicant_id=actor AND e.role='DELIVERY'
   AND EXISTS(SELECT 1 FROM marketplace.registration_intakes i WHERE i.id=e.intake_id AND i.application_status NOT IN ('REJECTED','WITHDRAWN')))
 THEN RAISE EXCEPTION 'delivery_prior_intake_exists' USING ERRCODE='22023'; END IF;
 intake:=marketplace.submit_registration('DELIVERY','gramsetu-registration/1.2',p_payload,p_consent,p_request_id);
 INSERT INTO marketplace.city_commercial_enrollments(applicant_id,role,policy_id,intake_id,request_id,payload_sha256)
 VALUES(actor,'DELIVERY',p_policy_id,intake,p_request_id,digest) RETURNING id INTO enrollment;
 INSERT INTO marketplace.audit_events(actor_user_id,action,target_type,target_id,request_id,event_metadata)
 VALUES(actor,'CITY_COMMERCIAL_DELIVERY_ENROLLMENT_ACCEPTED','city_commercial_enrollment',enrollment,p_request_id::text,jsonb_build_object('role','DELIVERY','policy_id',policy.id,'home_delivery_active',false));
 RETURN enrollment;
END $$;

-- Trusted private transport evidence; no applicant-created vehicle, licence
-- number, document bytes, bank details or assignment. Review must explicitly
-- attest the applicable legal/safety document checks for the transport mode.
CREATE TABLE marketplace.city_commercial_delivery_transport_reviews(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 enrollment_id uuid NOT NULL UNIQUE REFERENCES marketplace.city_commercial_pending_role_bindings(enrollment_id),
 evidence_manifest_id uuid NOT NULL REFERENCES marketplace.city_commercial_evidence_manifests(id),
 verifier_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 transport_mode text NOT NULL CHECK(transport_mode IN ('WALK','BICYCLE','MOTOR_TWO_WHEELER','MOTOR_FOUR_WHEELER')),
 safety_training_evidence_sha256 text NOT NULL CHECK(safety_training_evidence_sha256~'^[0-9a-f]{64}$'),
 applicable_document_review_sha256 text NOT NULL CHECK(applicable_document_review_sha256~'^[0-9a-f]{64}$'),
 motor_document_evidence_sha256 text CHECK(motor_document_evidence_sha256 IS NULL OR motor_document_evidence_sha256~'^[0-9a-f]{64}$'),
 private_transport_reference uuid NOT NULL UNIQUE,
 max_load_grams integer NOT NULL CHECK(max_load_grams BETWEEN 1 AND 1000000),
 max_daily_deliveries integer NOT NULL CHECK(max_daily_deliveries BETWEEN 1 AND 500),
 max_route_km integer NOT NULL CHECK(max_route_km BETWEEN 1 AND 100),
 verified_at timestamptz NOT NULL CHECK(isfinite(verified_at)),
 expires_at timestamptz NOT NULL CHECK(isfinite(expires_at)),
 revoked_at timestamptz,
 CHECK(expires_at>verified_at),
 CHECK((transport_mode IN ('MOTOR_TWO_WHEELER','MOTOR_FOUR_WHEELER'))=(motor_document_evidence_sha256 IS NOT NULL)),
 CHECK(safety_training_evidence_sha256<>applicable_document_review_sha256)
);
CREATE TABLE marketplace.city_commercial_delivery_admissions(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 enrollment_id uuid NOT NULL UNIQUE REFERENCES marketplace.city_commercial_enrollments(id),
 actor_user_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 organisation_id uuid NOT NULL UNIQUE REFERENCES marketplace.organisations(id),
 inventory_location_id uuid NOT NULL UNIQUE REFERENCES marketplace.inventory_locations(id),
 partner_profile_id uuid NOT NULL UNIQUE REFERENCES marketplace.partner_profiles(id),
 identity_proof_id uuid NOT NULL REFERENCES marketplace.city_commercial_identity_proofs(id),
 site_review_id uuid NOT NULL UNIQUE REFERENCES marketplace.city_commercial_activation_site_reviews(id),
 transport_review_id uuid NOT NULL UNIQUE REFERENCES marketplace.city_commercial_delivery_transport_reviews(id),
 approved_by uuid NOT NULL REFERENCES neon_auth."user"(id),
 request_id uuid NOT NULL,
 approved_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(approved_by,request_id)
);
CREATE TABLE marketplace.city_commercial_delivery_coverage_reviews(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 admission_id uuid NOT NULL REFERENCES marketplace.city_commercial_delivery_admissions(id),
 verifier_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 state text NOT NULL CHECK(state='Madhya Pradesh'),
 district text NOT NULL CHECK(length(btrim(district)) BETWEEN 2 AND 100),
 pincode text NOT NULL CHECK(pincode~'^[1-9][0-9]{5}$'),
 daily_capacity integer NOT NULL CHECK(daily_capacity BETWEEN 1 AND 500),
 max_route_km integer NOT NULL CHECK(max_route_km BETWEEN 1 AND 100),
 handling_class text NOT NULL CHECK(handling_class='AMBIENT'),
 coverage_evidence_sha256 text NOT NULL CHECK(coverage_evidence_sha256~'^[0-9a-f]{64}$'),
 private_coverage_reference uuid NOT NULL UNIQUE,
 verified_at timestamptz NOT NULL CHECK(isfinite(verified_at)),
 expires_at timestamptz NOT NULL CHECK(isfinite(expires_at)),
 revoked_at timestamptz,
 CHECK(expires_at>verified_at)
);
CREATE UNIQUE INDEX delivery_one_current_review_per_pin ON marketplace.city_commercial_delivery_coverage_reviews(admission_id,pincode) WHERE revoked_at IS NULL;
CREATE TABLE marketplace.city_commercial_delivery_coverage_approvals(
 review_id uuid PRIMARY KEY REFERENCES marketplace.city_commercial_delivery_coverage_reviews(id),
 service_area_id uuid NOT NULL UNIQUE REFERENCES marketplace.service_areas(id),
 approved_by uuid NOT NULL REFERENCES neon_auth."user"(id),
 request_id uuid NOT NULL,
 approved_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(approved_by,request_id)
);
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['city_commercial_delivery_transport_reviews','city_commercial_delivery_admissions','city_commercial_delivery_coverage_reviews','city_commercial_delivery_coverage_approvals'] LOOP
  EXECUTE format('ALTER TABLE marketplace.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON marketplace.%I FROM PUBLIC,anonymous,authenticated',t);
 END LOOP;
 FOREACH t IN ARRAY ARRAY['city_commercial_delivery_transport_reviews','city_commercial_delivery_coverage_reviews'] LOOP
  EXECUTE format('CREATE TRIGGER delivery_evidence_immutable BEFORE UPDATE ON marketplace.%I FOR EACH ROW EXECUTE FUNCTION marketplace.guard_city_commercial_activation_proof()',t);
  EXECUTE format('CREATE TRIGGER delivery_evidence_no_delete BEFORE DELETE OR TRUNCATE ON marketplace.%I FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite()',t);
 END LOOP;
 FOREACH t IN ARRAY ARRAY['city_commercial_delivery_admissions','city_commercial_delivery_coverage_approvals'] LOOP
  EXECUTE format('CREATE TRIGGER delivery_approval_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.%I FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite()',t);
 END LOOP;
END $$;

-- Protect exact newly admitted commercial records even from an accidental
-- generic status update; a later home checkout/route release must explicitly
-- replace these gates after evidence. Legacy unrelated profiles are untouched.
CREATE FUNCTION marketplace.guard_city_commercial_delivery_pending()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
BEGIN
 IF TG_TABLE_NAME='service_areas' THEN
  IF NEW.service_status='ACTIVE' AND EXISTS(SELECT 1 FROM marketplace.city_commercial_delivery_coverage_approvals approval WHERE approval.service_area_id=NEW.id) THEN
   RAISE EXCEPTION 'delivery_home_route_release_required' USING ERRCODE='55000'; END IF;
 ELSIF TG_TABLE_NAME='partner_profiles' THEN
  IF NEW.capability_status='ACTIVE' AND EXISTS(SELECT 1 FROM marketplace.city_commercial_delivery_admissions d WHERE d.partner_profile_id=NEW.id) THEN
   RAISE EXCEPTION 'delivery_home_route_release_required' USING ERRCODE='55000'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER commercial_delivery_area_pending_guard BEFORE UPDATE OF service_status ON marketplace.service_areas
 FOR EACH ROW EXECUTE FUNCTION marketplace.guard_city_commercial_delivery_pending();
CREATE TRIGGER commercial_delivery_profile_pending_guard BEFORE UPDATE OF capability_status ON marketplace.partner_profiles
 FOR EACH ROW EXECUTE FUNCTION marketplace.guard_city_commercial_delivery_pending();
-- Current admission is reviewed capability only. Profile remains VERIFIED,
-- not ACTIVE; future home-route release requires an additional approved gate.
CREATE FUNCTION marketplace.city_commercial_delivery_admission_is_current(p_admission uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
 SELECT EXISTS(
  SELECT 1 FROM marketplace.city_commercial_delivery_admissions d
  JOIN marketplace.city_commercial_enrollments e ON e.id=d.enrollment_id AND e.role='DELIVERY' AND e.applicant_id=d.actor_user_id
  JOIN marketplace.city_commercial_enrollment_policies p ON p.id=e.policy_id AND p.role='DELIVERY'
  JOIN marketplace.city_commercial_pending_role_bindings b ON b.enrollment_id=e.id AND b.organisation_id=d.organisation_id AND b.requested_role='DELIVERY'
  JOIN marketplace.city_commercial_role_attestations a ON a.enrollment_id=e.id
  JOIN marketplace.registration_intakes i ON i.id=e.intake_id AND i.applicant_user_id=e.applicant_id AND i.organisation_id=d.organisation_id AND i.application_type='DELIVERY'
  JOIN marketplace.city_commercial_evidence_manifests manifest ON manifest.enrollment_id=e.id AND manifest.manifest_sha256=a.private_evidence_manifest_sha256
  JOIN marketplace.city_commercial_identity_proofs ident ON ident.id=d.identity_proof_id AND ident.enrollment_id=e.id AND ident.verified_user_id=e.applicant_id
  JOIN marketplace.city_commercial_activation_site_reviews site ON site.id=d.site_review_id AND site.enrollment_id=e.id AND site.evidence_manifest_id=manifest.id AND site.verifier_id=a.verifier_id
  JOIN marketplace.city_commercial_delivery_transport_reviews vehicle ON vehicle.id=d.transport_review_id AND vehicle.enrollment_id=e.id AND vehicle.evidence_manifest_id=manifest.id AND vehicle.verifier_id=a.verifier_id
  JOIN marketplace.organisations org ON org.id=d.organisation_id AND org.organisation_type='LOCAL_PARTNER'
  JOIN marketplace.organisation_members m ON m.organisation_id=org.id AND m.user_id=e.applicant_id AND m.member_role='PARTNER_OPERATOR'
  JOIN marketplace.inventory_locations loc ON loc.id=d.inventory_location_id AND loc.organisation_id=d.organisation_id
  JOIN marketplace.partner_profiles partner ON partner.id=d.partner_profile_id AND partner.organisation_id=d.organisation_id AND partner.partner_type='DELIVERY'
  WHERE d.id=p_admission AND p.enabled AND p.revoked_at IS NULL AND p.effective_at<=statement_timestamp()
  AND i.application_status='APPROVED_IN_PRINCIPLE' AND a.review_event_id=(SELECT r.id FROM marketplace.registration_review_events r WHERE r.registration_intake_id=i.id
   AND r.event_type='APPROVED_IN_PRINCIPLE' AND r.decision_code='PRELIMINARY_REVIEW_PASSED' ORDER BY r.created_at DESC,r.id DESC LIMIT 1)
  AND manifest.revoked_at IS NULL AND manifest.expires_at>statement_timestamp()
  AND ident.revoked_at IS NULL AND ident.verified_at<=statement_timestamp() AND ident.expires_at>statement_timestamp()
  AND site.revoked_at IS NULL AND site.verified_at<=statement_timestamp() AND site.expires_at>statement_timestamp()
  AND vehicle.revoked_at IS NULL AND vehicle.verified_at<=statement_timestamp() AND vehicle.expires_at>statement_timestamp()
  AND org.organisation_status IN ('VERIFIED','ACTIVE') AND m.membership_status='ACTIVE' AND loc.location_status='ACTIVE'
  AND (loc.location_name,loc.district,loc.village,loc.pincode) IS NOT DISTINCT FROM (site.site_name,site.district,site.village,site.pincode)
  AND partner.capability_status='VERIFIED'
  AND NOT EXISTS(SELECT 1 FROM marketplace.seller_profiles seller WHERE seller.organisation_id=d.organisation_id)
  AND NOT EXISTS(SELECT 1 FROM marketplace.partner_profiles other WHERE other.organisation_id=d.organisation_id AND other.id<>d.partner_profile_id)
  AND a.verifier_id NOT IN (d.approved_by,b.approved_by,d.actor_user_id)
  AND EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=a.verifier_id AND platform_role='VERIFIER' AND revoked_at IS NULL)
  AND EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=b.approved_by AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL)
  AND EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=d.approved_by AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL))
$$;

CREATE FUNCTION marketplace.lock_city_commercial_delivery_admission_current(p_admission uuid) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
BEGIN
 PERFORM 1 FROM marketplace.city_commercial_delivery_admissions d
 JOIN marketplace.city_commercial_enrollments e ON e.id=d.enrollment_id
 JOIN marketplace.city_commercial_enrollment_policies p ON p.id=e.policy_id
 JOIN marketplace.city_commercial_pending_role_bindings b ON b.enrollment_id=e.id
 JOIN marketplace.city_commercial_role_attestations a ON a.enrollment_id=e.id
 JOIN marketplace.registration_intakes i ON i.id=e.intake_id
 JOIN marketplace.registration_review_events decision ON decision.id=a.review_event_id
 JOIN marketplace.city_commercial_evidence_manifests manifest ON manifest.enrollment_id=e.id AND manifest.manifest_sha256=a.private_evidence_manifest_sha256
 JOIN marketplace.city_commercial_identity_proofs ident ON ident.id=d.identity_proof_id
 JOIN marketplace.city_commercial_activation_site_reviews site ON site.id=d.site_review_id
 JOIN marketplace.city_commercial_delivery_transport_reviews vehicle ON vehicle.id=d.transport_review_id
 JOIN marketplace.organisations org ON org.id=d.organisation_id
 JOIN marketplace.organisation_members m ON m.organisation_id=org.id AND m.user_id=e.applicant_id
 JOIN marketplace.inventory_locations loc ON loc.id=d.inventory_location_id
 JOIN marketplace.partner_profiles partner ON partner.id=d.partner_profile_id
 JOIN marketplace.platform_roles verifier ON verifier.user_id=a.verifier_id AND verifier.platform_role='VERIFIER'
 JOIN marketplace.platform_roles binding_ops ON binding_ops.user_id=b.approved_by AND binding_ops.platform_role='OPERATIONS_ADMIN'
 JOIN marketplace.platform_roles ops ON ops.user_id=d.approved_by AND ops.platform_role='OPERATIONS_ADMIN'
 WHERE d.id=p_admission
 FOR SHARE OF d,e,p,b,a,i,decision,manifest,ident,site,vehicle,org,m,loc,partner,verifier,binding_ops,ops;
 RETURN FOUND AND marketplace.city_commercial_delivery_admission_is_current(p_admission);
END $$;

CREATE FUNCTION marketplace.approve_city_commercial_delivery_admission(p_enrollment_id uuid,p_request_id uuid,p_confirmed boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=marketplace.current_auth_user_id(); e marketplace.city_commercial_enrollments; b marketplace.city_commercial_pending_role_bindings;
 a marketplace.city_commercial_role_attestations; i marketplace.registration_intakes; site marketplace.city_commercial_activation_site_reviews;
 vehicle marketplace.city_commercial_delivery_transport_reviews; prior marketplace.city_commercial_delivery_admissions; proof uuid; manifest uuid; location uuid; partner uuid; admission uuid; decision uuid;
BEGIN
 IF actor IS NULL OR NOT marketplace.has_platform_role('OPERATIONS_ADMIN') THEN RAISE EXCEPTION 'delivery_operations_required' USING ERRCODE='42501'; END IF;
 IF p_request_id IS NULL OR p_confirmed IS DISTINCT FROM true THEN RAISE EXCEPTION 'delivery_confirmation_required' USING ERRCODE='22023'; END IF;
 SELECT * INTO e FROM marketplace.city_commercial_enrollments WHERE id=p_enrollment_id AND role='DELIVERY' FOR UPDATE;
 IF NOT FOUND OR e.applicant_id=actor THEN RAISE EXCEPTION 'delivery_enrollment_unavailable' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=actor AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'delivery_operations_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO prior FROM marketplace.city_commercial_delivery_admissions WHERE enrollment_id=e.id;
 IF FOUND THEN
  IF prior.approved_by<>actor OR prior.request_id<>p_request_id THEN RAISE EXCEPTION 'delivery_admission_conflict' USING ERRCODE='22023'; END IF;
  IF NOT marketplace.lock_city_commercial_delivery_admission_current(prior.id) THEN RAISE EXCEPTION 'delivery_admission_not_current' USING ERRCODE='55000'; END IF;
  RETURN jsonb_build_object('admission_id',prior.id,'partner_profile_id',prior.partner_profile_id,'inventory_location_id',prior.inventory_location_id,'home_delivery_active',false);
 END IF;
 PERFORM 1 FROM marketplace.city_commercial_enrollment_policies WHERE id=e.policy_id AND role='DELIVERY' AND enabled AND revoked_at IS NULL AND effective_at<=clock_timestamp() FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'delivery_enrollment_closed' USING ERRCODE='55000'; END IF;
 SELECT * INTO b FROM marketplace.city_commercial_pending_role_bindings WHERE enrollment_id=e.id AND requested_role='DELIVERY' FOR SHARE;
 SELECT * INTO a FROM marketplace.city_commercial_role_attestations WHERE enrollment_id=e.id FOR SHARE;
 IF b.organisation_id IS NULL OR a.enrollment_id IS NULL OR a.verifier_id IN (actor,b.approved_by,e.applicant_id) THEN RAISE EXCEPTION 'delivery_independent_review_required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=a.verifier_id AND platform_role='VERIFIER' AND revoked_at IS NULL FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'delivery_independent_review_required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=b.approved_by AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'delivery_independent_review_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO i FROM marketplace.registration_intakes WHERE id=e.intake_id AND applicant_user_id=e.applicant_id AND organisation_id=b.organisation_id
 AND application_type='DELIVERY' AND application_status='APPROVED_IN_PRINCIPLE' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'delivery_current_intake_review_required' USING ERRCODE='55000'; END IF;
 SELECT id INTO decision FROM marketplace.registration_review_events WHERE registration_intake_id=i.id AND event_type='APPROVED_IN_PRINCIPLE'
 AND decision_code='PRELIMINARY_REVIEW_PASSED' ORDER BY created_at DESC,id DESC LIMIT 1;
 IF decision IS DISTINCT FROM a.review_event_id THEN RAISE EXCEPTION 'delivery_current_intake_review_required' USING ERRCODE='55000'; END IF;
 SELECT id INTO manifest FROM marketplace.city_commercial_evidence_manifests WHERE enrollment_id=e.id AND manifest_sha256=a.private_evidence_manifest_sha256 AND revoked_at IS NULL AND expires_at>clock_timestamp() FOR SHARE;
 SELECT id INTO proof FROM marketplace.city_commercial_identity_proofs WHERE enrollment_id=e.id AND verified_user_id=e.applicant_id AND revoked_at IS NULL AND verified_at<=clock_timestamp() AND expires_at>clock_timestamp() ORDER BY verified_at DESC,id LIMIT 1 FOR SHARE;
 SELECT * INTO site FROM marketplace.city_commercial_activation_site_reviews WHERE enrollment_id=e.id AND evidence_manifest_id=manifest AND verifier_id=a.verifier_id AND revoked_at IS NULL AND verified_at<=clock_timestamp() AND expires_at>clock_timestamp() FOR SHARE;
 SELECT * INTO vehicle FROM marketplace.city_commercial_delivery_transport_reviews WHERE enrollment_id=e.id AND evidence_manifest_id=manifest AND verifier_id=a.verifier_id AND revoked_at IS NULL AND verified_at<=clock_timestamp() AND expires_at>clock_timestamp() FOR SHARE;
 IF manifest IS NULL OR proof IS NULL OR site.id IS NULL OR vehicle.id IS NULL THEN RAISE EXCEPTION 'delivery_current_private_transport_identity_site_evidence_required' USING ERRCODE='55000'; END IF;
 IF (site.site_name,site.state,site.district,site.village,site.pincode) IS DISTINCT FROM
 (btrim(i.intake_payload#>>'{operating_site,site_name}'),i.intake_payload#>>'{operating_site,state}',btrim(i.intake_payload#>>'{operating_site,district}'),nullif(btrim(i.intake_payload#>>'{operating_site,village}'),''),i.intake_payload#>>'{operating_site,pincode}') THEN RAISE EXCEPTION 'delivery_exact_site_review_required' USING ERRCODE='55000'; END IF;
 PERFORM 1 FROM marketplace.organisations WHERE id=b.organisation_id AND organisation_type='LOCAL_PARTNER' AND organisation_status='UNDER_REVIEW' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'delivery_pending_org_mismatch' USING ERRCODE='55000'; END IF;
 PERFORM 1 FROM marketplace.organisation_members WHERE organisation_id=b.organisation_id AND user_id=e.applicant_id AND member_role='OWNER' AND membership_status='INVITED' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'delivery_pending_member_mismatch' USING ERRCODE='55000'; END IF;
 IF EXISTS(SELECT 1 FROM marketplace.seller_profiles WHERE organisation_id=b.organisation_id) OR EXISTS(SELECT 1 FROM marketplace.producer_profiles WHERE organisation_id=b.organisation_id)
 OR EXISTS(SELECT 1 FROM marketplace.partner_profiles WHERE organisation_id=b.organisation_id) OR EXISTS(SELECT 1 FROM marketplace.inventory_locations WHERE organisation_id=b.organisation_id)
 OR EXISTS(SELECT 1 FROM marketplace.service_areas WHERE organisation_id=b.organisation_id) THEN RAISE EXCEPTION 'delivery_pending_org_already_operational' USING ERRCODE='55000'; END IF;
 INSERT INTO marketplace.partner_profiles(organisation_id,partner_type,capability_status) VALUES(b.organisation_id,'DELIVERY','VERIFIED') RETURNING id INTO partner;
 INSERT INTO marketplace.inventory_locations(organisation_id,location_name,village,district,pincode,location_status)
 VALUES(b.organisation_id,site.site_name,site.village,site.district,site.pincode,'ACTIVE') RETURNING id INTO location;
 UPDATE marketplace.organisations SET organisation_status='VERIFIED',updated_at=clock_timestamp() WHERE id=b.organisation_id;
 UPDATE marketplace.organisation_members SET member_role='PARTNER_OPERATOR',membership_status='ACTIVE' WHERE organisation_id=b.organisation_id AND user_id=e.applicant_id AND membership_status='INVITED';
 INSERT INTO marketplace.city_commercial_delivery_admissions(enrollment_id,actor_user_id,organisation_id,inventory_location_id,partner_profile_id,identity_proof_id,site_review_id,transport_review_id,approved_by,request_id)
 VALUES(e.id,e.applicant_id,b.organisation_id,location,partner,proof,site.id,vehicle.id,actor,p_request_id) RETURNING id INTO admission;
 IF NOT marketplace.city_commercial_delivery_admission_is_current(admission) THEN RAISE EXCEPTION 'delivery_admission_not_current' USING ERRCODE='55000'; END IF;
 RETURN jsonb_build_object('admission_id',admission,'partner_profile_id',partner,'inventory_location_id',location,'home_delivery_active',false);
END $$;

CREATE FUNCTION marketplace.city_commercial_delivery_coverage_is_reviewed(p_service_area uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
 SELECT EXISTS(SELECT 1 FROM marketplace.city_commercial_delivery_coverage_approvals approval
 JOIN marketplace.city_commercial_delivery_coverage_reviews review ON review.id=approval.review_id
 JOIN marketplace.city_commercial_delivery_admissions d ON d.id=review.admission_id
 JOIN marketplace.city_commercial_delivery_transport_reviews vehicle ON vehicle.id=d.transport_review_id
 JOIN marketplace.inventory_locations loc ON loc.id=d.inventory_location_id
 JOIN marketplace.service_areas area ON area.id=approval.service_area_id AND area.partner_profile_id=d.partner_profile_id AND area.organisation_id=d.organisation_id
 WHERE area.id=p_service_area AND area.service_status='PENDING'
 AND (area.state,area.district,area.pincode,area.daily_capacity) IS NOT DISTINCT FROM (review.state,review.district,review.pincode,review.daily_capacity)
 AND review.district=loc.district AND review.revoked_at IS NULL AND review.verified_at<=statement_timestamp() AND review.expires_at>statement_timestamp()
 AND review.daily_capacity<=vehicle.max_daily_deliveries AND review.max_route_km<=vehicle.max_route_km
 AND (SELECT coalesce(sum(other.daily_capacity),0) FROM marketplace.city_commercial_delivery_coverage_reviews other JOIN marketplace.city_commercial_delivery_coverage_approvals approved ON approved.review_id=other.id WHERE other.admission_id=d.id AND other.revoked_at IS NULL AND other.expires_at>statement_timestamp())<=vehicle.max_daily_deliveries
 AND review.verifier_id NOT IN (approval.approved_by,d.actor_user_id)
 AND EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=review.verifier_id AND platform_role='VERIFIER' AND revoked_at IS NULL)
 AND EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=approval.approved_by AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL)
 AND marketplace.city_commercial_delivery_admission_is_current(d.id))
$$;
CREATE FUNCTION marketplace.approve_city_commercial_delivery_coverage(p_review_id uuid,p_request_id uuid,p_confirmed boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=marketplace.current_auth_user_id(); review marketplace.city_commercial_delivery_coverage_reviews;
 admission marketplace.city_commercial_delivery_admissions; vehicle marketplace.city_commercial_delivery_transport_reviews;
 prior marketplace.city_commercial_delivery_coverage_approvals; area uuid; base_district text; allocated_capacity integer;
BEGIN
 IF actor IS NULL OR NOT marketplace.has_platform_role('OPERATIONS_ADMIN') THEN RAISE EXCEPTION 'delivery_operations_required' USING ERRCODE='42501'; END IF;
 IF p_request_id IS NULL OR p_confirmed IS DISTINCT FROM true THEN RAISE EXCEPTION 'delivery_coverage_confirmation_required' USING ERRCODE='22023'; END IF;
 SELECT * INTO review FROM marketplace.city_commercial_delivery_coverage_reviews WHERE id=p_review_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'delivery_coverage_review_unavailable' USING ERRCODE='42501'; END IF;
 SELECT * INTO admission FROM marketplace.city_commercial_delivery_admissions WHERE id=review.admission_id FOR UPDATE;
 IF actor IN (review.verifier_id,admission.actor_user_id) THEN RAISE EXCEPTION 'delivery_independent_coverage_review_required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=actor AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'delivery_operations_required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=review.verifier_id AND platform_role='VERIFIER' AND revoked_at IS NULL FOR SHARE;
 IF NOT FOUND OR NOT marketplace.lock_city_commercial_delivery_admission_current(admission.id) THEN RAISE EXCEPTION 'delivery_coverage_review_not_current' USING ERRCODE='55000'; END IF;
 SELECT * INTO prior FROM marketplace.city_commercial_delivery_coverage_approvals WHERE review_id=review.id;
 IF FOUND THEN
  IF prior.approved_by<>actor OR prior.request_id<>p_request_id THEN RAISE EXCEPTION 'delivery_coverage_approval_conflict' USING ERRCODE='22023'; END IF;
  IF NOT marketplace.city_commercial_delivery_coverage_is_reviewed(prior.service_area_id) THEN RAISE EXCEPTION 'delivery_coverage_review_not_current' USING ERRCODE='55000'; END IF;
  RETURN jsonb_build_object('service_area_id',prior.service_area_id,'status','REVIEWED_PENDING_ROUTE','home_delivery_active',false);
 END IF;
 SELECT * INTO vehicle FROM marketplace.city_commercial_delivery_transport_reviews WHERE id=admission.transport_review_id FOR SHARE;
 SELECT district INTO base_district FROM marketplace.inventory_locations WHERE id=admission.inventory_location_id FOR SHARE;
 SELECT coalesce(sum(other.daily_capacity),0) INTO allocated_capacity FROM marketplace.city_commercial_delivery_coverage_reviews other
 JOIN marketplace.city_commercial_delivery_coverage_approvals approved ON approved.review_id=other.id
 WHERE other.admission_id=admission.id AND other.revoked_at IS NULL AND other.expires_at>clock_timestamp();
 IF review.revoked_at IS NOT NULL OR review.verified_at>clock_timestamp() OR review.expires_at<=clock_timestamp()
  OR review.daily_capacity+allocated_capacity>vehicle.max_daily_deliveries OR review.max_route_km>vehicle.max_route_km OR review.district<>base_district
 THEN RAISE EXCEPTION 'delivery_coverage_capacity_or_evidence_mismatch' USING ERRCODE='55000'; END IF;
 INSERT INTO marketplace.service_areas(organisation_id,partner_profile_id,state,district,pincode,service_status,daily_capacity)
 VALUES(admission.organisation_id,admission.partner_profile_id,review.state,review.district,review.pincode,'PENDING',review.daily_capacity) RETURNING id INTO area;
 INSERT INTO marketplace.city_commercial_delivery_coverage_approvals(review_id,service_area_id,approved_by,request_id) VALUES(review.id,area,actor,p_request_id);
 IF NOT marketplace.city_commercial_delivery_coverage_is_reviewed(area) THEN RAISE EXCEPTION 'delivery_coverage_review_not_current' USING ERRCODE='55000'; END IF;
 RETURN jsonb_build_object('service_area_id',area,'status','REVIEWED_PENDING_ROUTE','home_delivery_active',false);
END $$;

CREATE FUNCTION marketplace.read_my_city_commercial_delivery_status() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object(
  'enrollment_id',e.id,'intake_status',i.application_status,
  'admission_id',d.id,'admission_current',coalesce(marketplace.city_commercial_delivery_admission_is_current(d.id),false),
  'transport_mode',vehicle.transport_mode,'max_daily_deliveries',vehicle.max_daily_deliveries,'max_load_grams',vehicle.max_load_grams,
  'home_delivery_active',false,'coverage',coalesce((SELECT jsonb_agg(jsonb_build_object('district',review.district,'pincode',review.pincode,
   'daily_capacity',review.daily_capacity,'status',CASE WHEN marketplace.city_commercial_delivery_coverage_is_reviewed(approval.service_area_id) THEN 'REVIEWED_PENDING_ROUTE' ELSE 'REVIEW_REQUIRED' END))
   FROM marketplace.city_commercial_delivery_coverage_reviews review JOIN marketplace.city_commercial_delivery_coverage_approvals approval ON approval.review_id=review.id WHERE review.admission_id=d.id),'[]'::jsonb)
 ) ORDER BY e.accepted_at,e.id),'[]'::jsonb)
 FROM marketplace.city_commercial_enrollments e JOIN marketplace.registration_intakes i ON i.id=e.intake_id
 LEFT JOIN marketplace.city_commercial_delivery_admissions d ON d.enrollment_id=e.id
 LEFT JOIN marketplace.city_commercial_delivery_transport_reviews vehicle ON vehicle.id=d.transport_review_id
 WHERE e.role='DELIVERY' AND e.applicant_id=marketplace.current_auth_user_id()
$$;
REVOKE ALL ON FUNCTION marketplace.submit_city_commercial_delivery_enrollment(uuid,text,text,jsonb,jsonb,uuid,boolean),
 marketplace.guard_city_commercial_delivery_pending(),marketplace.city_commercial_delivery_admission_is_current(uuid),marketplace.lock_city_commercial_delivery_admission_current(uuid),
 marketplace.approve_city_commercial_delivery_admission(uuid,uuid,boolean),marketplace.city_commercial_delivery_coverage_is_reviewed(uuid),
 marketplace.approve_city_commercial_delivery_coverage(uuid,uuid,boolean),marketplace.read_my_city_commercial_delivery_status() FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.submit_city_commercial_delivery_enrollment(uuid,text,text,jsonb,jsonb,uuid,boolean),
 marketplace.approve_city_commercial_delivery_admission(uuid,uuid,boolean),marketplace.approve_city_commercial_delivery_coverage(uuid,uuid,boolean),
 marketplace.read_my_city_commercial_delivery_status() TO authenticated;
COMMIT;
