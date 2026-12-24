-- 0230: detached signed TEST assigned staff worklist. Does not activate any capability.
BEGIN;
DO $guard$ BEGIN
 IF gramsetu_ops_private.reviewed_wiring() OR gramsetu_actor_private.reviewed_actor_wiring() OR EXISTS(SELECT 1 FROM gramsetu_test_private.profiles) OR EXISTS(SELECT 1 FROM gramsetu_ops_private.lane_binding) OR EXISTS(SELECT 1 FROM gramsetu_ops_private.operation_grants) THEN RAISE EXCEPTION '0230 requires closed empty baseline';END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid='gramsetu_ops_runtime.list_my_city_commercial_enrollment_review_work(integer)'::regprocedure AND encode(sha256(convert_to(pg_get_functiondef(oid),'UTF8')),'hex')='123cabe4ff07d5f28a3843b24fed19a5677ed86960b7304defe8984f843a29f6' AND pg_get_userbyid(proowner)='gs_ops_wrapper_owner' AND proacl::text IS NOT DISTINCT FROM '{gs_ops_wrapper_owner=X/gs_ops_wrapper_owner,gs_ops_verifier_rpc=X/gs_ops_wrapper_owner,gs_ops_activator_rpc=X/gs_ops_wrapper_owner}') THEN RAISE EXCEPTION '0230 exact source/ACL mismatch'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid='gramsetu_ops_private.approve_delivery_assignment(uuid,uuid,uuid,boolean)'::regprocedure AND encode(sha256(convert_to(pg_get_functiondef(oid),'UTF8')),'hex')='4ab76e1b62ef50d80f4135f0c1727da9c579b3c2ca70a5169e62bfe789c8fd96' AND pg_get_userbyid(proowner)='postgres' AND proacl::text IS NOT DISTINCT FROM '{postgres=X/postgres,gs_ops_wrapper_owner=X/postgres}') THEN RAISE EXCEPTION '0230 exact source/ACL mismatch'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid='marketplace.list_my_city_commercial_enrollment_review_work(integer)'::regprocedure AND encode(sha256(convert_to(pg_get_functiondef(oid),'UTF8')),'hex')='7e6262dc02ae7636b44587a4063b2bf3064a907eb87e8ebda3c715da55c45ba1' AND pg_get_userbyid(proowner)='postgres' AND proacl::text IS NOT DISTINCT FROM '{postgres=X/postgres,authenticated=X/postgres,gs_ops_wrapper_owner=X/postgres}') THEN RAISE EXCEPTION '0230 exact source/ACL mismatch'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid='marketplace.city_commercial_delivery_admission_is_current(uuid)'::regprocedure AND encode(sha256(convert_to(pg_get_functiondef(oid),'UTF8')),'hex')='aa434095e09016ac9e43363556f87b5d4ae350dc7425f3c59aee8f2348411288' AND pg_get_userbyid(proowner)='postgres' AND proacl::text IS NOT DISTINCT FROM '{postgres=X/postgres}') THEN RAISE EXCEPTION '0230 exact source/ACL mismatch'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid='marketplace.lock_city_commercial_delivery_admission_current(uuid)'::regprocedure AND encode(sha256(convert_to(pg_get_functiondef(oid),'UTF8')),'hex')='aeef45b33c097e97ab3a3ef4d1744ede3dde3a5e1ac22c8287c3db3968b3902f' AND pg_get_userbyid(proowner)='postgres' AND proacl::text IS NOT DISTINCT FROM '{postgres=X/postgres}') THEN RAISE EXCEPTION '0230 exact source/ACL mismatch'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid='marketplace.lock_city_commercial_enrollment_review_assignment(uuid,uuid)'::regprocedure AND encode(sha256(convert_to(pg_get_functiondef(oid),'UTF8')),'hex')='d2af79a5ae0960fd116d391107463d0e23f11dd82b6ecc6f9154857f4ac4ad94' AND pg_get_userbyid(proowner)='postgres' AND proacl::text IS NOT DISTINCT FROM '{postgres=X/postgres}') THEN RAISE EXCEPTION '0230 exact source/ACL mismatch'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid='marketplace.approve_city_commercial_delivery_admission(uuid,uuid,boolean)'::regprocedure AND encode(sha256(convert_to(pg_get_functiondef(oid),'UTF8')),'hex')='2f0b0d9afef207ec4ac5dc44d64b936b1aab15141dc508b280017699208b0662' AND pg_get_userbyid(proowner)='postgres' AND proacl::text IS NOT DISTINCT FROM '{postgres=X/postgres,authenticated=X/postgres}') THEN RAISE EXCEPTION '0230 exact source/ACL mismatch'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid='gramsetu_ops_private.current_grant(uuid)'::regprocedure AND encode(sha256(convert_to(pg_get_functiondef(oid),'UTF8')),'hex')='81468bf0a68f1bda0eeabea51728ce5b9f89b861b825df7e7b5079d928207dfa' AND pg_get_userbyid(proowner)='gs_ops_proof_owner' AND proacl::text IS NOT DISTINCT FROM '{gs_ops_proof_owner=X/gs_ops_proof_owner}') THEN RAISE EXCEPTION '0230 exact source/ACL mismatch'; END IF;
END $guard$;
CREATE FUNCTION gramsetu_ops_private.project_delivery_review_work(p_actor uuid,p_rows jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE r jsonb; result jsonb:='[]'::jsonb; a marketplace.city_commercial_enrollment_review_assignments; e marketplace.city_commercial_enrollments;
 d marketplace.city_commercial_delivery_admissions; transport_ready boolean; admission_current boolean; admission_recorded boolean; can_approve boolean;
BEGIN
 IF current_database()!~'^gramsetu_stock_test_[a-f0-9]{12}$' OR session_user NOT IN('gs_ops_verifier_rpc','gs_ops_activator_rpc')
 OR p_actor IS NULL OR marketplace.current_auth_user_id() IS DISTINCT FROM p_actor OR jsonb_typeof(p_rows) IS DISTINCT FROM 'array' OR jsonb_array_length(p_rows)>30 THEN RAISE EXCEPTION '0230 assigned projection denied' USING ERRCODE='42501';END IF;
 FOR r IN SELECT x FROM jsonb_array_elements(p_rows) x LOOP
  IF r->>'role' IS DISTINCT FROM 'DELIVERY' THEN result:=result||jsonb_build_array(r);CONTINUE;END IF;
  -- Canonical assigned workload already bounded; recheck exact row and actor prior to additional read.
  IF NOT marketplace.lock_city_commercial_enrollment_review_assignment((r->>'assignment_id')::uuid,p_actor) THEN CONTINUE;END IF;
  SELECT * INTO STRICT a FROM marketplace.city_commercial_enrollment_review_assignments WHERE id=(r->>'assignment_id')::uuid FOR SHARE;
  SELECT * INTO STRICT e FROM marketplace.city_commercial_enrollments WHERE id=a.enrollment_id FOR SHARE;
  IF e.id::text IS DISTINCT FROM r->>'enrollment_id' OR e.role<>'DELIVERY' OR e.applicant_id=p_actor OR
   NOT ((session_user='gs_ops_verifier_rpc' AND a.reviewer_id=p_actor) OR (session_user='gs_ops_activator_rpc' AND a.operations_id=p_actor)) THEN CONTINUE;END IF;
  SELECT * INTO d FROM marketplace.city_commercial_delivery_admissions WHERE enrollment_id=e.id FOR SHARE;
  admission_recorded:=FOUND; admission_current:=false;
  IF admission_recorded THEN admission_current:=marketplace.lock_city_commercial_delivery_admission_current(d.id);END IF;
  -- Read only readiness for exact assigned evidence; private hashes/IDs are never projected.
  PERFORM 1 FROM marketplace.city_commercial_delivery_transport_reviews v WHERE v.enrollment_id=e.id AND v.evidence_manifest_id=a.evidence_manifest_id
    AND v.verifier_id=a.reviewer_id AND v.revoked_at IS NULL AND v.verified_at<=clock_timestamp() AND v.expires_at>clock_timestamp() FOR SHARE;
  transport_ready:=FOUND;
  can_approve:=false;
  IF session_user='gs_ops_activator_rpc' AND a.operations_id=p_actor AND NOT admission_recorded AND transport_ready THEN
   -- Match canonical 0165 admission prerequisites conservatively; only the mutation can authorize.
   PERFORM 1 FROM marketplace.city_commercial_pending_role_bindings b
    JOIN marketplace.city_commercial_role_attestations t ON t.enrollment_id=b.enrollment_id
    JOIN marketplace.city_commercial_evidence_manifests m ON m.id=a.evidence_manifest_id AND m.enrollment_id=b.enrollment_id AND m.manifest_sha256=t.private_evidence_manifest_sha256
    JOIN marketplace.registration_intakes i ON i.id=e.intake_id AND i.applicant_user_id=e.applicant_id AND i.organisation_id=b.organisation_id AND i.application_type='DELIVERY' AND i.application_status='APPROVED_IN_PRINCIPLE'
    JOIN marketplace.city_commercial_identity_proofs p ON p.enrollment_id=e.id AND p.verified_user_id=e.applicant_id AND p.revoked_at IS NULL AND p.verified_at<=clock_timestamp() AND p.expires_at>clock_timestamp()
    JOIN marketplace.city_commercial_activation_site_reviews s ON s.enrollment_id=e.id AND s.evidence_manifest_id=m.id AND s.verifier_id=a.reviewer_id AND s.revoked_at IS NULL AND s.verified_at<=clock_timestamp() AND s.expires_at>clock_timestamp()
    JOIN marketplace.organisations o ON o.id=b.organisation_id AND o.organisation_type='LOCAL_PARTNER' AND o.organisation_status='UNDER_REVIEW'
    JOIN marketplace.organisation_members mem ON mem.organisation_id=o.id AND mem.user_id=e.applicant_id AND mem.member_role='OWNER' AND mem.membership_status='INVITED'
   WHERE b.enrollment_id=e.id AND b.requested_role='DELIVERY' AND b.approved_by=a.operations_id AND t.verifier_id=a.reviewer_id AND m.revoked_at IS NULL AND m.expires_at>clock_timestamp()
    AND t.review_event_id=(SELECT id FROM marketplace.registration_review_events WHERE registration_intake_id=i.id AND event_type='APPROVED_IN_PRINCIPLE' AND decision_code='PRELIMINARY_REVIEW_PASSED' ORDER BY created_at DESC,id DESC LIMIT 1)
    AND (s.site_name,s.state,s.district,s.village,s.pincode) IS NOT DISTINCT FROM (btrim(i.intake_payload#>>'{operating_site,site_name}'),i.intake_payload#>>'{operating_site,state}',btrim(i.intake_payload#>>'{operating_site,district}'),nullif(btrim(i.intake_payload#>>'{operating_site,village}'),''),i.intake_payload#>>'{operating_site,pincode}')
    AND NOT EXISTS(SELECT 1 FROM marketplace.seller_profiles z WHERE z.organisation_id=o.id)
    AND NOT EXISTS(SELECT 1 FROM marketplace.producer_profiles z WHERE z.organisation_id=o.id)
    AND NOT EXISTS(SELECT 1 FROM marketplace.partner_profiles z WHERE z.organisation_id=o.id)
    AND NOT EXISTS(SELECT 1 FROM marketplace.inventory_locations z WHERE z.organisation_id=o.id)
    AND NOT EXISTS(SELECT 1 FROM marketplace.service_areas z WHERE z.organisation_id=o.id)
   FOR SHARE OF b,t,m,i,p,s,o,mem;
   can_approve:=FOUND;
  END IF;
  result:=result||jsonb_build_array(r||jsonb_build_object('admission_recorded',admission_recorded,'admission_current',admission_current,'transport_ready',transport_ready,'can_approve_delivery',can_approve,'activation_recorded',admission_recorded,'capability_current',admission_current,'can_activate',false,'home_delivery_active',false));
 END LOOP;
 RETURN result;
END $fn$;
REVOKE ALL ON FUNCTION gramsetu_ops_private.project_delivery_review_work(uuid,jsonb) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION gramsetu_ops_private.project_delivery_review_work(uuid,jsonb) TO gs_ops_wrapper_owner;
CREATE OR REPLACE FUNCTION gramsetu_ops_runtime.list_my_city_commercial_enrollment_review_work(p_limit integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE v_actor uuid:=gramsetu_ops_private.verify_bound('list_my_city_commercial_enrollment_review_work','assigned_list',NULL::uuid,jsonb_build_object('p_limit',p_limit));v_scope jsonb:=gramsetu_ops_private.bound_scope();v_result jsonb;
BEGIN
 IF marketplace.current_auth_user_id() IS DISTINCT FROM v_actor THEN RAISE EXCEPTION '0209 canonical actor wiring not reviewed' USING ERRCODE='42501';END IF;
 IF p_limit NOT BETWEEN 1 AND 30 THEN RAISE EXCEPTION '0209 list limit denied' USING ERRCODE='42501';END IF;
 v_result:=marketplace.list_my_city_commercial_enrollment_review_work(p_limit);
 IF current_database()~'^gramsetu_stock_test_[a-f0-9]{12}$' THEN RETURN gramsetu_ops_private.project_delivery_review_work(v_actor,v_result);END IF;
 RETURN v_result;
END $function$
;
COMMIT;
