-- Default-empty independently assigned business enrollment review. No private
-- documents or raw identity/evidence references are returned to a client.
BEGIN;
CREATE TABLE marketplace.city_commercial_enrollment_review_assignments (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 enrollment_id uuid NOT NULL REFERENCES marketplace.city_commercial_enrollments(id),
 evidence_manifest_id uuid NOT NULL REFERENCES marketplace.city_commercial_evidence_manifests(id),
 reviewer_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 operations_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 private_review_evidence_sha256 text NOT NULL CHECK(private_review_evidence_sha256~'^[a-f0-9]{64}$'),
 assigned_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 expires_at timestamptz NOT NULL,
 revoked_at timestamptz,
 CHECK(reviewer_id<>operations_id AND isfinite(assigned_at) AND isfinite(expires_at) AND assigned_at<expires_at)
);
CREATE UNIQUE INDEX city_commercial_review_one_assignment ON marketplace.city_commercial_enrollment_review_assignments(enrollment_id) WHERE revoked_at IS NULL;
ALTER TABLE marketplace.city_commercial_enrollment_review_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_commercial_enrollment_review_assignments FORCE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.city_commercial_enrollment_review_assignments FROM PUBLIC,anonymous,authenticated;
CREATE TRIGGER city_enrollment_review_assignment_history BEFORE UPDATE ON marketplace.city_commercial_enrollment_review_assignments FOR EACH ROW EXECUTE FUNCTION marketplace.guard_city_commercial_activation_proof();
CREATE TRIGGER city_enrollment_review_assignment_no_delete BEFORE DELETE OR TRUNCATE ON marketplace.city_commercial_enrollment_review_assignments FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();
-- The assignment is a trusted external evidence-review record, not a mere
-- applicant upload receipt. Unassigned, expired and revoked staff cannot act.
CREATE FUNCTION marketplace.lock_city_commercial_enrollment_review_assignment(p_assignment uuid,p_actor uuid)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE a marketplace.city_commercial_enrollment_review_assignments;e marketplace.city_commercial_enrollments;
BEGIN
 SELECT * INTO a FROM marketplace.city_commercial_enrollment_review_assignments WHERE id=p_assignment AND revoked_at IS NULL AND assigned_at<=clock_timestamp() AND expires_at>clock_timestamp() FOR SHARE;
 IF NOT FOUND OR p_actor IS NULL OR p_actor NOT IN(a.reviewer_id,a.operations_id) THEN RETURN false; END IF;
 SELECT * INTO e FROM marketplace.city_commercial_enrollments WHERE id=a.enrollment_id AND role<>'BUYER' FOR SHARE;
 IF NOT FOUND OR e.applicant_id IN(a.reviewer_id,a.operations_id) THEN RETURN false; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=a.reviewer_id AND platform_role='VERIFIER' AND revoked_at IS NULL FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=a.operations_id AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM 1 FROM marketplace.city_commercial_enrollment_policies WHERE id=e.policy_id AND role=e.role AND enabled AND revoked_at IS NULL AND effective_at<=clock_timestamp() FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM 1 FROM marketplace.city_commercial_evidence_manifests WHERE id=a.evidence_manifest_id AND enrollment_id=e.id AND revoked_at IS NULL AND expires_at>clock_timestamp() FOR SHARE;
 RETURN FOUND;
END $$;
CREATE FUNCTION marketplace.list_my_city_commercial_enrollment_review_work(p_limit integer DEFAULT 30)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=auth.uid();row record;out jsonb:='[]'::jsonb;
BEGIN
 IF actor IS NULL OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 50 THEN RAISE EXCEPTION 'city_enrollment_review_work_denied' USING ERRCODE='42501'; END IF;
 FOR row IN SELECT a.id assignment_id,e.id enrollment_id,e.role,i.application_status,i.intake_payload#>>'{organisation,public_name}' organisation_display_name,
 i.intake_payload#>>'{operating_site,district}' district,i.intake_payload#>>'{operating_site,pincode}' pincode,
 a.reviewer_id=actor is_reviewer,a.operations_id=actor is_operations,
 coalesce(att.verifier_id=a.reviewer_id AND att.private_evidence_manifest_sha256=m.manifest_sha256,false) attested,
 b.enrollment_id IS NOT NULL pending_bound,
 coalesce(act.id IS NOT NULL AND marketplace.city_commercial_actor_activation_is_current(act.id),false) capability_current,
 act.id IS NOT NULL activation_recorded,
 EXISTS(SELECT 1 FROM marketplace.city_commercial_identity_proofs p WHERE p.enrollment_id=e.id AND p.verified_user_id=e.applicant_id AND p.revoked_at IS NULL AND p.verified_at<=clock_timestamp() AND p.expires_at>clock_timestamp()) identity_ready,
 EXISTS(SELECT 1 FROM marketplace.city_commercial_activation_site_reviews s WHERE s.enrollment_id=e.id AND s.evidence_manifest_id=m.id AND s.verifier_id=a.reviewer_id AND s.revoked_at IS NULL AND s.verified_at<=clock_timestamp() AND s.expires_at>clock_timestamp()
 AND (s.site_name,s.state,s.district,s.village,s.pincode) IS NOT DISTINCT FROM (btrim(i.intake_payload#>>'{operating_site,site_name}'),i.intake_payload#>>'{operating_site,state}',btrim(i.intake_payload#>>'{operating_site,district}'),nullif(btrim(i.intake_payload#>>'{operating_site,village}'),''),i.intake_payload#>>'{operating_site,pincode}')) site_ready
 FROM marketplace.city_commercial_enrollment_review_assignments a JOIN marketplace.city_commercial_enrollments e ON e.id=a.enrollment_id
 JOIN marketplace.registration_intakes i ON i.id=e.intake_id JOIN marketplace.city_commercial_evidence_manifests m ON m.id=a.evidence_manifest_id
 LEFT JOIN marketplace.city_commercial_role_attestations att ON att.enrollment_id=e.id
 LEFT JOIN marketplace.city_commercial_pending_role_bindings b ON b.enrollment_id=e.id
 LEFT JOIN marketplace.city_commercial_actor_activations act ON act.enrollment_id=e.id
 WHERE actor IN(a.reviewer_id,a.operations_id) AND a.revoked_at IS NULL ORDER BY a.assigned_at DESC,a.id LIMIT p_limit
 LOOP
  IF marketplace.lock_city_commercial_enrollment_review_assignment(row.assignment_id,actor) THEN
   out:=out||jsonb_build_array(to_jsonb(row)||jsonb_build_object('can_attest',row.is_reviewer AND NOT row.attested AND row.application_status IN('SUBMITTED','UNDER_REVIEW','APPROVED_IN_PRINCIPLE'),
   'can_bind',row.is_operations AND row.attested AND NOT row.pending_bound AND row.application_status='APPROVED_IN_PRINCIPLE',
   'can_activate',row.is_operations AND row.attested AND row.pending_bound AND NOT row.activation_recorded AND row.identity_ready AND row.site_ready AND row.application_status='APPROVED_IN_PRINCIPLE'));
  END IF;
 END LOOP;
 RETURN out;
END $$;
CREATE FUNCTION marketplace.act_my_city_commercial_enrollment_review(p_assignment uuid,p_request_id uuid,p_action text,p_confirmed boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=auth.uid();a marketplace.city_commercial_enrollment_review_assignments;e marketplace.city_commercial_enrollments;
 i marketplace.registration_intakes;m marketplace.city_commercial_evidence_manifests;old marketplace.city_commercial_role_attestations;
BEGIN
 IF p_request_id IS NULL OR p_confirmed IS DISTINCT FROM true OR p_action IS NULL OR p_action NOT IN('ATTEST','BIND_PENDING','ACTIVATE')
 THEN RAISE EXCEPTION 'city_enrollment_review_action_denied' USING ERRCODE='42501'; END IF;
 SELECT * INTO a FROM marketplace.city_commercial_enrollment_review_assignments WHERE id=p_assignment;
 SELECT * INTO e FROM marketplace.city_commercial_enrollments WHERE id=a.enrollment_id FOR UPDATE;
 IF NOT FOUND OR NOT marketplace.lock_city_commercial_enrollment_review_assignment(p_assignment,actor) THEN RAISE EXCEPTION 'city_enrollment_review_action_denied' USING ERRCODE='42501'; END IF;
 SELECT * INTO i FROM marketplace.registration_intakes WHERE id=e.intake_id FOR UPDATE;
 SELECT * INTO m FROM marketplace.city_commercial_evidence_manifests WHERE id=a.evidence_manifest_id;
 IF p_action='ATTEST' THEN
  IF actor<>a.reviewer_id THEN RAISE EXCEPTION 'city_enrollment_review_action_denied' USING ERRCODE='42501'; END IF;
  SELECT * INTO old FROM marketplace.city_commercial_role_attestations WHERE enrollment_id=e.id;
  IF NOT FOUND THEN
   IF i.application_status='SUBMITTED' THEN PERFORM marketplace.review_registration(i.id,'STARTED_REVIEW','REVIEW_STARTED',gen_random_uuid(),'{}'::jsonb); END IF;
   IF i.application_status IN('SUBMITTED','UNDER_REVIEW') THEN PERFORM marketplace.review_registration(i.id,'APPROVED_IN_PRINCIPLE','PRELIMINARY_REVIEW_PASSED',gen_random_uuid(),'{}'::jsonb); END IF;
  END IF;
  PERFORM marketplace.attest_city_commercial_business_role(e.id,m.manifest_sha256,p_request_id,true);
 ELSIF p_action='BIND_PENDING' THEN
  IF actor<>a.operations_id OR NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_role_attestations WHERE enrollment_id=e.id AND verifier_id=a.reviewer_id AND private_evidence_manifest_sha256=m.manifest_sha256) THEN RAISE EXCEPTION 'city_enrollment_review_action_denied' USING ERRCODE='42501'; END IF;
  PERFORM marketplace.bind_city_commercial_pending_role(e.id,p_request_id,true);
 ELSE
  IF actor<>a.operations_id OR NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_role_attestations WHERE enrollment_id=e.id AND verifier_id=a.reviewer_id AND private_evidence_manifest_sha256=m.manifest_sha256)
  OR NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_pending_role_bindings WHERE enrollment_id=e.id AND approved_by=a.operations_id) THEN RAISE EXCEPTION 'city_enrollment_review_action_denied' USING ERRCODE='42501'; END IF;
  PERFORM marketplace.activate_city_commercial_business_role(e.id,p_request_id,true);
 END IF;
 RETURN jsonb_build_object('assignment_id',a.id,'enrollment_id',e.id,'action',p_action,'status',CASE p_action WHEN 'ATTEST' THEN 'ATTESTED' WHEN 'BIND_PENDING' THEN 'PENDING_ROLE' ELSE 'VERIFIED_CAPABILITY' END,'sale_ready',false);
END $$;
REVOKE ALL ON FUNCTION marketplace.lock_city_commercial_enrollment_review_assignment(uuid,uuid),marketplace.list_my_city_commercial_enrollment_review_work(integer),marketplace.act_my_city_commercial_enrollment_review(uuid,uuid,text,boolean) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.list_my_city_commercial_enrollment_review_work(integer),marketplace.act_my_city_commercial_enrollment_review(uuid,uuid,text,boolean) TO authenticated;
-- Existing disposable regression callers retain their legacy staff functions.
-- On non-disposable databases, only the scoped wrapper is directly callable
-- by authenticated staff; its definer still invokes the exact canonical RPCs.
DO $$ BEGIN
 IF current_database()!~'^gramsetu_stock_test_[0-9a-f]{12}$' THEN
  REVOKE EXECUTE ON FUNCTION marketplace.attest_city_commercial_business_role(uuid,text,uuid,boolean),marketplace.bind_city_commercial_pending_role(uuid,uuid,boolean),marketplace.activate_city_commercial_business_role(uuid,uuid,boolean) FROM authenticated;
 END IF;
END $$;
COMMIT;
