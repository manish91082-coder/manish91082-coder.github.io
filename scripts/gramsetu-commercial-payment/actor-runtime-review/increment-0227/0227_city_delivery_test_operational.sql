-- Detached 0227 signed TEST-only delivery enrollment, never live activation.
BEGIN;
DO $guard$ BEGIN
 IF gramsetu_ops_private.reviewed_wiring() OR gramsetu_actor_private.reviewed_actor_wiring() OR EXISTS(SELECT 1 FROM gramsetu_test_private.profiles) OR EXISTS(SELECT 1 FROM gramsetu_ops_private.lane_binding) OR EXISTS(SELECT 1 FROM gramsetu_ops_private.operation_grants) THEN RAISE EXCEPTION '0227 requires empty closed baseline'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid='gramsetu_ops_private.current_grant(uuid)'::regprocedure AND encode(sha256(convert_to(pg_get_functiondef(oid),'UTF8')),'hex')='72013c423cb6fd0d85b945101e3db7b08b900eb3083d381fcda5c700da31428c' AND pg_get_userbyid(proowner)='gs_ops_proof_owner' AND proacl::text='{gs_ops_proof_owner=X/gs_ops_proof_owner}') THEN RAISE EXCEPTION '0227 exact function pin mismatch'; END IF;
END $guard$;
CREATE OR REPLACE FUNCTION gramsetu_ops_private.current_grant(p_id uuid)
 RETURNS gramsetu_ops_private.operation_grants
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE b gramsetu_ops_private.lane_binding:=gramsetu_ops_private.current_lane(); g gramsetu_ops_private.operation_grants;
BEGIN
 SELECT * INTO STRICT g FROM gramsetu_ops_private.operation_grants WHERE id=p_id AND lane=b.lane FOR SHARE;
 IF g.revoked_at IS NOT NULL OR g.valid_from>clock_timestamp() OR g.valid_until<=clock_timestamp() OR g.valid_until>b.valid_until
 OR g.scope_sha256 IS DISTINCT FROM gramsetu_ops_private.grant_scope_sha(g) OR NOT gramsetu_ops_private.staff_lane_current(g.actor_user_id,g.lane)
 OR NOT gramsetu_ops_private.independent_reviewers_current(g.independent_reviewer_id,g.independent_approver_id,g.valid_from)
 OR NOT EXISTS(SELECT 1 FROM (VALUES
('gs_ops_applicant_rpc','read_city_commercial_enrollment_policy','application_policy_role'),
('gs_ops_applicant_rpc','submit_city_commercial_enrollment','enrollment_policy'),
('gs_ops_applicant_rpc','read_my_city_commercial_enrollments','self_list'),
('gs_ops_applicant_rpc','read_my_city_commercial_actor_activations','self_list'),
('gs_ops_applicant_rpc','list_my_city_commercial_membership_documents','self_list'),
('gs_ops_applicant_rpc','activate_my_city_commercial_buyer','enrollment'),
('gs_ops_applicant_rpc','issue_my_city_commercial_membership_document','enrollment_document_policy'),
('gs_ops_applicant_rpc','read_my_city_commercial_membership_document','document'),
('gs_ops_verifier_rpc','review_registration','intake'),
('gs_ops_verifier_rpc','list_my_city_commercial_enrollment_review_work','assigned_list'),
('gs_ops_activator_rpc','list_my_city_commercial_enrollment_review_work','assigned_list'),
('gs_ops_verifier_rpc','act_my_city_commercial_enrollment_review','assignment'),
('gs_ops_activator_rpc','act_my_city_commercial_enrollment_review','assignment'),
('gs_ops_catalogue_seller_rpc','read_city_commercial_catalogue_policy','catalogue_policy'),
('gs_ops_catalogue_producer_rpc','read_city_commercial_catalogue_policy','catalogue_policy'),
('gs_ops_catalogue_seller_rpc','list_my_city_commercial_catalogue_work','self_list'),
('gs_ops_catalogue_producer_rpc','list_my_city_commercial_catalogue_work','self_list'),
('gs_ops_catalogue_verifier_rpc','list_my_city_commercial_catalogue_work','self_list'),
('gs_ops_catalogue_publish_rpc','list_my_city_commercial_catalogue_work','self_list'),
('gs_ops_catalogue_seller_rpc','read_my_city_commercial_catalogue_context','self_list'),
('gs_ops_catalogue_producer_rpc','read_my_city_commercial_catalogue_context','self_list'),
('gs_ops_catalogue_seller_rpc','read_my_city_commercial_catalogue_permissions','catalogue_draft'),
('gs_ops_catalogue_producer_rpc','read_my_city_commercial_catalogue_permissions','catalogue_draft'),
('gs_ops_catalogue_verifier_rpc','read_my_city_commercial_catalogue_permissions','catalogue_draft'),
('gs_ops_catalogue_publish_rpc','read_my_city_commercial_catalogue_permissions','catalogue_draft'),
('gs_ops_catalogue_verifier_rpc','read_city_commercial_catalogue_review_evidence','catalogue_draft'),
('gs_ops_catalogue_seller_rpc','submit_city_commercial_catalogue_draft','catalogue_draft'),
('gs_ops_catalogue_producer_rpc','confirm_city_commercial_catalogue_producer','catalogue_draft'),
('gs_ops_catalogue_verifier_rpc','review_city_commercial_catalogue','catalogue_draft'),
('gs_ops_catalogue_publish_rpc','publish_city_commercial_catalogue','catalogue_draft'),
('gs_ops_source_receive_rpc','receive_city_commercial_source_inventory','inbound_receipt'),
('gs_ops_source_inspect_rpc','inspect_city_commercial_source_inventory','inbound_receipt'),
('gs_ops_custody_dispatch_rpc','dispatch_city_inventory_custody','custody_transfer'),
('gs_ops_custody_receive_rpc','receive_city_inventory_custody','custody_transfer'),
('gs_ops_custody_dispatch_rpc','list_city_inventory_custody_work','self_list'),
('gs_ops_custody_receive_rpc','list_city_inventory_custody_work','self_list'),
('gs_ops_catalogue_seller_rpc','list_my_city_commercial_stock_dashboard','self_list'),
('gs_ops_source_receive_rpc','list_my_city_commercial_stock_dashboard','self_list'),
('gs_ops_custody_dispatch_rpc','list_my_city_commercial_stock_dashboard','self_list'),
('gs_ops_custody_receive_rpc','list_my_city_commercial_stock_dashboard','self_list'),
('gs_ops_source_receive_rpc','list_my_reviewed_packet_actions','self_list'),
('gs_ops_source_receive_rpc','resolve_my_reviewed_packet_action','reviewed_packet_action'),
('gs_ops_source_inspect_rpc','list_my_reviewed_packet_actions','self_list'),
('gs_ops_source_inspect_rpc','resolve_my_reviewed_packet_action','reviewed_packet_action'),
('gs_ops_custody_dispatch_rpc','list_my_reviewed_packet_actions','self_list'),
('gs_ops_custody_dispatch_rpc','resolve_my_reviewed_packet_action','reviewed_packet_action'),
('gs_ops_custody_receive_rpc','list_my_reviewed_packet_actions','self_list'),
('gs_ops_custody_receive_rpc','resolve_my_reviewed_packet_action','reviewed_packet_action'),
('gs_ops_aftercare_buyer_rpc','list_my_city_commercial_customer_receipt_orders','self_list'),
('gs_ops_aftercare_buyer_rpc','read_my_city_commercial_customer_receipt','aftercare_order'),
('gs_ops_aftercare_buyer_rpc','list_my_city_commercial_support','self_list'),
('gs_ops_aftercare_support_rpc','list_my_city_commercial_support','self_list'),
('gs_ops_aftercare_assign_rpc','list_my_city_commercial_support','self_list'),
('gs_ops_aftercare_buyer_rpc','read_my_city_commercial_support_case','aftercare_ticket'),
('gs_ops_aftercare_support_rpc','read_my_city_commercial_support_case','aftercare_ticket'),
('gs_ops_aftercare_buyer_rpc','open_my_city_commercial_support','aftercare_order'),
('gs_ops_aftercare_buyer_rpc','act_my_city_commercial_support','aftercare_ticket'),
('gs_ops_aftercare_support_rpc','act_my_city_commercial_support','aftercare_ticket'),
('gs_ops_aftercare_assign_rpc','act_my_city_commercial_support','aftercare_ticket'),
('gs_ops_aftercare_assign_rpc','list_city_commercial_support_assignees','aftercare_ticket'),
('gs_ops_aftercare_buyer_rpc','list_my_city_commercial_return_work','self_list'),
('gs_ops_aftercare_seller_rpc','list_my_city_commercial_return_work','self_list'),
('gs_ops_aftercare_counter_rpc','list_my_city_commercial_return_work','self_list'),
('gs_ops_aftercare_buyer_rpc','request_my_city_commercial_return','aftercare_order'),
('gs_ops_aftercare_buyer_rpc','read_my_city_commercial_return','aftercare_return'),
('gs_ops_aftercare_seller_rpc','approve_city_commercial_return','aftercare_return'),
('gs_ops_aftercare_counter_rpc','receive_city_commercial_return','aftercare_return'),
('gs_ops_aftercare_seller_rpc','list_my_city_commercial_operations_work','self_list'),
('gs_ops_aftercare_counter_rpc','list_my_city_commercial_operations_work','self_list'),
('gs_ops_aftercare_seller_rpc','pack_city_commercial_pickup','aftercare_order'),
('gs_ops_aftercare_counter_rpc','handover_city_commercial_pickup','aftercare_order')
 ) AS v(lane,op,kind) WHERE (v.lane,v.op,v.kind)=(g.lane,g.operation,g.resource_kind))
 AND NOT (current_database()~'^gramsetu_stock_test_[a-f0-9]{12}$' AND g.application_role='DELIVERY' AND g.approved_args_sha256 IS NOT NULL AND (
 (g.lane,g.operation,g.resource_kind) IN (('gs_ops_applicant_rpc','submit_city_commercial_delivery_enrollment','enrollment_policy'),('gs_ops_applicant_rpc','read_my_city_commercial_delivery_status','self_list'),('gs_ops_activator_rpc','approve_my_city_commercial_delivery_assignment','assignment'))))
 THEN RAISE EXCEPTION '0209 grant denied' USING ERRCODE='42501'; END IF;
 IF current_database()~'^gramsetu_stock_test_[a-f0-9]{12}$' THEN IF NOT gramsetu_test_private.actor_allowed(g.lane,g.actor_user_id) THEN RAISE EXCEPTION '0225 TEST actor scope denied' USING ERRCODE='42501';END IF;END IF;
 RETURN g;
END $function$
;
CREATE FUNCTION gramsetu_ops_runtime.submit_city_commercial_delivery_enrollment(p_policy_id uuid,p_terms_sha256 text,p_privacy_sha256 text,p_payload jsonb,p_consent jsonb,p_request_id uuid,p_confirmed boolean) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE a uuid:=gramsetu_ops_private.verify_bound('submit_city_commercial_delivery_enrollment','enrollment_policy',p_policy_id,jsonb_build_object('p_policy_id',p_policy_id,'p_terms_sha256',p_terms_sha256,'p_privacy_sha256',p_privacy_sha256,'p_payload',p_payload,'p_consent',p_consent,'p_request_id',p_request_id,'p_confirmed',p_confirmed));s jsonb:=gramsetu_ops_private.bound_scope();
BEGIN IF current_database()!~'^gramsetu_stock_test_[a-f0-9]{12}$' OR session_user<>'gs_ops_applicant_rpc' OR marketplace.current_auth_user_id() IS DISTINCT FROM a OR s->>'application_role' IS DISTINCT FROM 'DELIVERY' OR s->>'policy_id' IS DISTINCT FROM p_policy_id::text OR p_confirmed IS DISTINCT FROM true THEN RAISE EXCEPTION '0227 application denied' USING ERRCODE='42501';END IF;
 RETURN marketplace.submit_city_commercial_delivery_enrollment(p_policy_id,p_terms_sha256,p_privacy_sha256,p_payload,p_consent,p_request_id,p_confirmed); END $fn$;
CREATE FUNCTION gramsetu_ops_runtime.read_my_city_commercial_delivery_status() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE a uuid:=gramsetu_ops_private.verify_bound('read_my_city_commercial_delivery_status','self_list',NULL::uuid,'{}'::jsonb);s jsonb:=gramsetu_ops_private.bound_scope();
BEGIN IF current_database()!~'^gramsetu_stock_test_[a-f0-9]{12}$' OR session_user<>'gs_ops_applicant_rpc' OR marketplace.current_auth_user_id() IS DISTINCT FROM a OR s->>'application_role' IS DISTINCT FROM 'DELIVERY' THEN RAISE EXCEPTION '0227 own status denied' USING ERRCODE='42501';END IF;
 RETURN marketplace.read_my_city_commercial_delivery_status();END $fn$;
-- Private assignment-specific helper; canonical 0165 checks exact transport/site/evidence plus independent verifier and Ops.
CREATE FUNCTION gramsetu_ops_private.approve_delivery_assignment(p_assignment uuid,p_actor uuid,p_request_id uuid,p_confirmed boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE a marketplace.city_commercial_enrollment_review_assignments;e marketplace.city_commercial_enrollments;
BEGIN IF current_database()!~'^gramsetu_stock_test_[a-f0-9]{12}$' OR session_user<>'gs_ops_activator_rpc' OR p_actor IS DISTINCT FROM marketplace.current_auth_user_id() OR p_confirmed IS DISTINCT FROM true OR NOT marketplace.lock_city_commercial_enrollment_review_assignment(p_assignment,p_actor) THEN RAISE EXCEPTION '0227 assignment denied' USING ERRCODE='42501';END IF;
 SELECT * INTO STRICT a FROM marketplace.city_commercial_enrollment_review_assignments WHERE id=p_assignment FOR SHARE;
 SELECT * INTO STRICT e FROM marketplace.city_commercial_enrollments WHERE id=a.enrollment_id FOR SHARE;
 IF a.operations_id IS DISTINCT FROM p_actor OR e.role<>'DELIVERY' OR NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_role_attestations t JOIN marketplace.city_commercial_evidence_manifests m ON m.id=a.evidence_manifest_id WHERE t.enrollment_id=e.id AND t.verifier_id=a.reviewer_id AND t.private_evidence_manifest_sha256=m.manifest_sha256) OR NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_pending_role_bindings b WHERE b.enrollment_id=e.id AND b.approved_by=a.operations_id) THEN RAISE EXCEPTION '0227 independent assignment denied' USING ERRCODE='42501';END IF;
 RETURN marketplace.approve_city_commercial_delivery_admission(e.id,p_request_id,p_confirmed);END $fn$;
CREATE FUNCTION gramsetu_ops_runtime.approve_my_city_commercial_delivery_assignment(p_assignment uuid,p_request_id uuid,p_confirmed boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE a uuid:=gramsetu_ops_private.verify_bound('approve_my_city_commercial_delivery_assignment','assignment',p_assignment,jsonb_build_object('p_assignment',p_assignment,'p_request_id',p_request_id,'p_confirmed',p_confirmed));s jsonb:=gramsetu_ops_private.bound_scope();
BEGIN IF current_database()!~'^gramsetu_stock_test_[a-f0-9]{12}$' OR session_user<>'gs_ops_activator_rpc' OR marketplace.current_auth_user_id() IS DISTINCT FROM a OR s->>'application_role' IS DISTINCT FROM 'DELIVERY' OR p_confirmed IS DISTINCT FROM true THEN RAISE EXCEPTION '0227 activation denied' USING ERRCODE='42501';END IF;
 RETURN gramsetu_ops_private.approve_delivery_assignment(p_assignment,a,p_request_id,p_confirmed);END $fn$;
REVOKE ALL ON FUNCTION gramsetu_ops_private.approve_delivery_assignment(uuid,uuid,uuid,boolean) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION gramsetu_ops_private.approve_delivery_assignment(uuid,uuid,uuid,boolean) TO gs_ops_wrapper_owner;
REVOKE ALL ON FUNCTION gramsetu_ops_runtime.submit_city_commercial_delivery_enrollment(uuid,text,text,jsonb,jsonb,uuid,boolean) FROM PUBLIC,anonymous,authenticated;
ALTER FUNCTION gramsetu_ops_runtime.submit_city_commercial_delivery_enrollment(uuid,text,text,jsonb,jsonb,uuid,boolean) OWNER TO gs_ops_wrapper_owner;
GRANT EXECUTE ON FUNCTION gramsetu_ops_runtime.submit_city_commercial_delivery_enrollment(uuid,text,text,jsonb,jsonb,uuid,boolean) TO gs_ops_applicant_rpc;
REVOKE ALL ON FUNCTION gramsetu_ops_runtime.read_my_city_commercial_delivery_status() FROM PUBLIC,anonymous,authenticated;
ALTER FUNCTION gramsetu_ops_runtime.read_my_city_commercial_delivery_status() OWNER TO gs_ops_wrapper_owner;
GRANT EXECUTE ON FUNCTION gramsetu_ops_runtime.read_my_city_commercial_delivery_status() TO gs_ops_applicant_rpc;
REVOKE ALL ON FUNCTION gramsetu_ops_runtime.approve_my_city_commercial_delivery_assignment(uuid,uuid,boolean) FROM PUBLIC,anonymous,authenticated;
ALTER FUNCTION gramsetu_ops_runtime.approve_my_city_commercial_delivery_assignment(uuid,uuid,boolean) OWNER TO gs_ops_wrapper_owner;
GRANT EXECUTE ON FUNCTION gramsetu_ops_runtime.approve_my_city_commercial_delivery_assignment(uuid,uuid,boolean) TO gs_ops_activator_rpc;
GRANT EXECUTE ON FUNCTION marketplace.submit_city_commercial_delivery_enrollment(uuid,text,text,jsonb,jsonb,uuid,boolean),marketplace.read_my_city_commercial_delivery_status() TO gs_ops_wrapper_owner;
COMMIT;
