-- REVIEW ONLY 0209: additive pre-launch operational registry and typed wrappers, permanently closed.
-- Separate from active sales release; no grant issuer, no actor wiring, no key or actual records.
-- Pinned actual fresh 0207 651309c40e2958c639611acfb5ed5817623b31f0fea902d6d8fa5db1464790c6 and 0208 aef9d4f703fca828d0160b5f1d2b806f25914cf28e8447d53a10663f653b73fb; no enrollment or activation.
BEGIN;
DO $source_guard$ DECLARE v record; BEGIN
 IF to_regnamespace('gramsetu_ops_runtime') IS NOT NULL OR to_regnamespace('gramsetu_ops_private') IS NOT NULL OR to_regprocedure('gramsetu_actor_private.canonical_arg(jsonb,integer)') IS NULL THEN RAISE EXCEPTION '0209 prerequisite/source mismatch'; END IF;
 FOR v IN SELECT * FROM (VALUES ('marketplace.read_city_commercial_enrollment_policy(text)','2b0656ea9c74e50e55f55f62cb4a30560d71ac6a651dcc9377815e4674a8a5cd'),
('marketplace.submit_city_commercial_enrollment(text,uuid,text,text,jsonb,jsonb,uuid,boolean)','c9589dfd7de731823f99c76400b7253069c3965554e15b90e2711859185af46e'),
('marketplace.read_my_city_commercial_enrollments()','450c088f1a49b800e99dbea7c9414e21dbd685593eda36edd20c4df2f5622f5e'),
('marketplace.read_my_city_commercial_actor_activations()','40d22d35811e454f43509a194bbeca6b468233f541cf7635952193ea06b502cb'),
('marketplace.list_my_city_commercial_membership_documents()','68e5281475b30194e632387d1310cef78e732d57f20e934e2b2e451ed7b3f961'),
('marketplace.activate_my_city_commercial_buyer(uuid,uuid,boolean)','703249790ac0f8f9b91638ffba63b0c97b8fcfa12a336fad515ae1c40cf26076'),
('marketplace.issue_my_city_commercial_membership_document(uuid,uuid,uuid,boolean)','a5a9c277dd2080870bb859ae277bf4ec8bb6737aa041c1854ed05f7687c013ff'),
('marketplace.read_my_city_commercial_membership_document(uuid)','6e1505ad46185b8ed27f27b500122c00f9c276e708f308ea6569a2990466e409'),
('marketplace.review_registration(uuid,text,text,uuid,jsonb)','154911adcfaff479b4610f9ec7f79fd91461618aec72a361de15dcd17986168e'),
('marketplace.attest_city_commercial_business_role(uuid,text,uuid,boolean)','57d7c9edf7c0dfd021270885b6b1a1307baeeb79f7b694c5553e1c61304b1de9'),
('marketplace.list_my_city_commercial_enrollment_review_work(integer)','18607f2df75496b4c63b34de2b174905883a569ea301a7f4a9ab71db1537b2c3'),
('marketplace.act_my_city_commercial_enrollment_review(uuid,uuid,text,boolean)','6ba37a50ec451f24eb8d58beb110a722d5db94cb2619b3ceeab91d522ec5dfa9'),
('marketplace.bind_city_commercial_pending_role(uuid,uuid,boolean)','16fdced8b2e578c3c95db903cf2488b41c29000d3fc160371185980f834c6cc2'),
('marketplace.activate_city_commercial_business_role(uuid,uuid,boolean)','cf0b7814283c7d52ede17631f9f08f8107325764df97e7671134007d2fc41031')) AS x(sig,h) LOOP
 IF to_regprocedure(v.sig) IS NULL OR encode(sha256(convert_to(pg_get_functiondef(to_regprocedure(v.sig)),'UTF8')),'hex') IS DISTINCT FROM v.h THEN RAISE EXCEPTION '0209 canonical source drift %',v.sig; END IF;
 END LOOP;
END $source_guard$;
CREATE ROLE gs_ops_applicant_rpc NOLOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
CREATE ROLE gs_ops_verifier_rpc NOLOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
CREATE ROLE gs_ops_activator_rpc NOLOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
CREATE ROLE gs_ops_proof_owner NOLOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
CREATE ROLE gs_ops_wrapper_owner NOLOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;

CREATE SCHEMA gramsetu_ops_runtime;
CREATE SCHEMA gramsetu_ops_private;
REVOKE ALL ON SCHEMA gramsetu_ops_runtime,gramsetu_ops_private FROM PUBLIC,anonymous,authenticated;
CREATE TABLE gramsetu_ops_private.lane_binding(
 lane text PRIMARY KEY CHECK(lane IN('gs_ops_applicant_rpc','gs_ops_verifier_rpc','gs_ops_activator_rpc')),
 project_id text NOT NULL CHECK(project_id~'^[a-z0-9-]{5,100}$'),
 branch_id text NOT NULL CHECK(branch_id~'^br-[a-z0-9-]{6,100}$'),
 database_name text NOT NULL CHECK(database_name~'^[a-z][a-z0-9_-]{2,62}$' AND database_name!~*'test|synthetic|qa|sandbox|disposable'),
 deployment_id text NOT NULL CHECK(deployment_id~'^(dpl_[A-Za-z0-9]+|cfw_[a-f0-9-]{36})$'),
 key_id text NOT NULL UNIQUE CHECK(key_id~'^[A-Za-z0-9_-]{8,64}$'),
 key_material bytea NOT NULL CHECK(octet_length(key_material)=32),
 transport_review_sha256 text NOT NULL CHECK(transport_review_sha256~'^[a-f0-9]{64}$'),
 role_review_sha256 text NOT NULL CHECK(role_review_sha256~'^[a-f0-9]{64}$'),
 allowlist_sha256 text NOT NULL CHECK(allowlist_sha256~'^[a-f0-9]{64}$'),
 valid_from timestamptz NOT NULL CHECK(isfinite(valid_from)),valid_until timestamptz NOT NULL CHECK(isfinite(valid_until)),
 revoked_at timestamptz,CHECK(valid_until>valid_from),CHECK(revoked_at IS NULL OR revoked_at>=valid_from)
);
-- One principal, one operation and one scope per reviewed grant. No grant issuer here.
CREATE TABLE gramsetu_ops_private.operation_grants(
 id uuid PRIMARY KEY,lane text NOT NULL REFERENCES gramsetu_ops_private.lane_binding(lane),
 actor_user_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 operation text NOT NULL CHECK(operation~'^[a-z_]{1,100}$'),
 resource_kind text NOT NULL CHECK(resource_kind IN('application_policy_role','enrollment_policy','self_list','enrollment','enrollment_document_policy','document','intake','assigned_list','assignment')),
 resource_id uuid,aux_id uuid,application_role text CHECK(application_role IN('BUYER','PRODUCER','SELLER','FRANCHISE','DISTRIBUTOR','DELIVERY')),
 policy_id uuid,approved_args_sha256 text CHECK(approved_args_sha256~'^[a-f0-9]{64}$'),
 scope_sha256 text NOT NULL CHECK(scope_sha256~'^[a-f0-9]{64}$'),
 review_evidence_sha256 text NOT NULL CHECK(review_evidence_sha256~'^[a-f0-9]{64}$'),
 independent_reviewer_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 independent_approver_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 valid_from timestamptz NOT NULL CHECK(isfinite(valid_from)),valid_until timestamptz NOT NULL CHECK(isfinite(valid_until)),
 revoked_at timestamptz,CHECK(valid_until>valid_from),CHECK(revoked_at IS NULL OR revoked_at>=valid_from),
 CHECK(independent_reviewer_id<>independent_approver_id AND actor_user_id<>independent_reviewer_id AND actor_user_id<>independent_approver_id),
 CHECK((resource_kind IN('self_list','assigned_list','application_policy_role'))=(resource_id IS NULL)),
 CHECK(operation IN('read_city_commercial_enrollment_policy','read_my_city_commercial_enrollments','read_my_city_commercial_actor_activations','list_my_city_commercial_membership_documents','read_my_city_commercial_membership_document','list_my_city_commercial_enrollment_review_work') OR approved_args_sha256 IS NOT NULL)
);
REVOKE ALL ON gramsetu_ops_private.lane_binding,gramsetu_ops_private.operation_grants FROM PUBLIC,anonymous,authenticated;
CREATE FUNCTION gramsetu_ops_private.reviewed_wiring() RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $fn$ SELECT false $fn$;
-- Distinct current operational actor (not an active shopping release).
-- Actual managed verification/issuer still required before any positive row.
CREATE FUNCTION gramsetu_ops_private.staff_lane_current(p_actor uuid,p_lane text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,marketplace,pg_temp AS $fn$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM neon_auth."user" u WHERE u.id=p_actor AND to_jsonb(u)->'emailVerified'='true'::jsonb) THEN RETURN false; END IF;
 IF p_lane='gs_ops_applicant_rpc' THEN RETURN true; END IF;
 RETURN EXISTS(SELECT 1 FROM marketplace.platform_roles r WHERE r.user_id=p_actor AND r.platform_role=CASE p_lane WHEN 'gs_ops_verifier_rpc' THEN 'VERIFIER' WHEN 'gs_ops_activator_rpc' THEN 'OPERATIONS_ADMIN' ELSE '' END AND r.revoked_at IS NULL);
END $fn$;
CREATE FUNCTION gramsetu_ops_private.independent_reviewers_current(p_reviewer uuid,p_approver uuid,p_since timestamptz) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,marketplace,pg_temp AS $fn$
BEGIN RETURN p_reviewer<>p_approver
 AND gramsetu_ops_private.staff_lane_current(p_reviewer,'gs_ops_verifier_rpc')
 AND gramsetu_ops_private.staff_lane_current(p_approver,'gs_ops_activator_rpc')
 AND EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=p_reviewer AND platform_role='VERIFIER' AND granted_at<=p_since AND revoked_at IS NULL)
 AND EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=p_approver AND platform_role='OPERATIONS_ADMIN' AND granted_at<=p_since AND revoked_at IS NULL);
END $fn$;
CREATE FUNCTION gramsetu_ops_private.effective_allowlist_sha(p_lane text) RETURNS text LANGUAGE sql SECURITY DEFINER STABLE SET search_path=pg_catalog,pg_temp AS $fn$
 SELECT encode(sha256(convert_to('['||coalesce(string_agg(to_jsonb(s.sig)::text,',' ORDER BY s.sig COLLATE "C"),'')||']','UTF8')),'hex')
 FROM (SELECT pr.oid::regprocedure::text sig FROM pg_proc pr JOIN pg_namespace ns ON ns.oid=pr.pronamespace
 WHERE ns.nspname NOT IN ('pg_catalog','information_schema','pg_toast') AND ns.nspname !~ '^pg_(toast_)?temp_[0-9]+$'
 AND has_schema_privilege(p_lane,ns.oid,'USAGE') AND has_function_privilege(p_lane,pr.oid,'EXECUTE')) s
$fn$;
CREATE FUNCTION gramsetu_ops_private.grant_scope_sha(g gramsetu_ops_private.operation_grants) RETURNS text LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $fn$
 SELECT encode(sha256(convert_to(gramsetu_actor_private.canonical_arg(jsonb_build_object(
 'grant_id',g.id,'lane',g.lane,'actor_user_id',g.actor_user_id,'operation',g.operation,'resource_kind',g.resource_kind,'resource_id',g.resource_id,
 'aux_id',g.aux_id,'application_role',g.application_role,'policy_id',g.policy_id,'approved_args_sha256',g.approved_args_sha256,'review_evidence_sha256',g.review_evidence_sha256,
 'independent_reviewer_id',g.independent_reviewer_id,'independent_approver_id',g.independent_approver_id,'valid_from_us',floor(extract(epoch FROM g.valid_from)*1000000)::bigint,'valid_until_us',floor(extract(epoch FROM g.valid_until)*1000000)::bigint)),'UTF8')),'hex')
$fn$;
CREATE FUNCTION gramsetu_ops_private.grant_immutable() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $fn$
BEGIN
 IF TG_OP<>'UPDATE' OR (to_jsonb(OLD)-'revoked_at') IS DISTINCT FROM (to_jsonb(NEW)-'revoked_at')
 OR OLD.revoked_at IS NOT NULL THEN RAISE EXCEPTION '0209 grant history immutable' USING ERRCODE='55000'; END IF;
 RETURN NEW;
END $fn$;
CREATE TRIGGER ops_grant_history BEFORE UPDATE OR DELETE ON gramsetu_ops_private.operation_grants FOR EACH ROW EXECUTE FUNCTION gramsetu_ops_private.grant_immutable();
CREATE TRIGGER ops_grant_no_truncate BEFORE TRUNCATE ON gramsetu_ops_private.operation_grants FOR EACH STATEMENT EXECUTE FUNCTION gramsetu_ops_private.grant_immutable();
CREATE FUNCTION gramsetu_ops_private.current_lane() RETURNS gramsetu_ops_private.lane_binding LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE b gramsetu_ops_private.lane_binding;
BEGIN
 IF NOT gramsetu_ops_private.reviewed_wiring() OR session_user NOT IN('gs_ops_applicant_rpc','gs_ops_verifier_rpc','gs_ops_activator_rpc')
 OR current_database()~*'test|synthetic|qa|sandbox|disposable' THEN RAISE EXCEPTION '0209 wiring closed' USING ERRCODE='42501'; END IF;
 SELECT * INTO STRICT b FROM gramsetu_ops_private.lane_binding WHERE lane=session_user FOR SHARE;
 IF b.database_name<>current_database() OR b.revoked_at IS NOT NULL OR b.valid_from>clock_timestamp() OR b.valid_until<=clock_timestamp()
 OR b.allowlist_sha256 IS DISTINCT FROM gramsetu_ops_private.effective_allowlist_sha(b.lane)
 THEN RAISE EXCEPTION '0209 lane/key denied' USING ERRCODE='42501'; END IF;
 RETURN b;
END $fn$;
CREATE FUNCTION gramsetu_ops_private.current_grant(p_id uuid) RETURNS gramsetu_ops_private.operation_grants LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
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
('gs_ops_verifier_rpc','attest_city_commercial_business_role','enrollment'),
('gs_ops_verifier_rpc','list_my_city_commercial_enrollment_review_work','assigned_list'),
('gs_ops_activator_rpc','list_my_city_commercial_enrollment_review_work','assigned_list'),
('gs_ops_verifier_rpc','act_my_city_commercial_enrollment_review','assignment'),
('gs_ops_activator_rpc','act_my_city_commercial_enrollment_review','assignment'),
('gs_ops_activator_rpc','bind_city_commercial_pending_role','enrollment'),
('gs_ops_activator_rpc','activate_city_commercial_business_role','enrollment')
 ) AS v(lane,op,kind) WHERE (v.lane,v.op,v.kind)=(g.lane,g.operation,g.resource_kind))
 THEN RAISE EXCEPTION '0209 grant denied' USING ERRCODE='42501'; END IF;
 RETURN g;
END $fn$;
CREATE FUNCTION gramsetu_ops_runtime.challenge(p_grant uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE b gramsetu_ops_private.lane_binding:=gramsetu_ops_private.current_lane(); g gramsetu_ops_private.operation_grants:=gramsetu_ops_private.current_grant(p_grant);
BEGIN
 RETURN jsonb_build_object('project',b.project_id,'branch',b.branch_id,'database',b.database_name,'deployment_id',b.deployment_id,'grant_id',g.id,'lane',b.lane,'key_id',b.key_id,
 'transport_review_sha256',b.transport_review_sha256,'role_review_sha256',b.role_review_sha256,'allowlist_sha256',b.allowlist_sha256,'scope_sha256',g.scope_sha256,'xid',pg_current_xact_id()::text,'pid',pg_backend_pid());
END $fn$;
CREATE FUNCTION gramsetu_ops_private.verify_bound(p_route text DEFAULT NULL,p_kind text DEFAULT NULL,p_resource uuid DEFAULT NULL,p_args jsonb DEFAULT NULL) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE b gramsetu_ops_private.lane_binding:=gramsetu_ops_private.current_lane(); g gramsetu_ops_private.operation_grants;
  grant_id text;actor text;sid text;route text;kind text;resource text;arg_hash text;expiry text;proof text;msg text;expected bytea;now_sec bigint;
BEGIN
 grant_id:=current_setting('gramsetu.ops_grant',true);actor:=current_setting('gramsetu.ops_actor',true);sid:=current_setting('gramsetu.ops_session_sha',true);route:=current_setting('gramsetu.ops_route',true);
 kind:=current_setting('gramsetu.ops_kind',true);resource:=current_setting('gramsetu.ops_resource',true);arg_hash:=current_setting('gramsetu.ops_args_sha',true);expiry:=current_setting('gramsetu.ops_expiry',true);proof:=current_setting('gramsetu.ops_proof',true);
 IF grant_id IS NULL OR grant_id!~'^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' OR actor IS NULL OR actor!~'^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
 OR sid IS NULL OR sid!~'^[a-f0-9]{64}$' OR arg_hash IS NULL OR arg_hash!~'^[a-f0-9]{64}$' OR expiry IS NULL OR expiry!~'^[0-9]{10}$'
 OR proof IS NULL OR proof!~'^[a-f0-9]{64}$' THEN RAISE EXCEPTION '0209 proof required' USING ERRCODE='42501'; END IF;
 g:=gramsetu_ops_private.current_grant(grant_id::uuid);
 IF actor IS DISTINCT FROM g.actor_user_id::text OR route IS DISTINCT FROM g.operation OR kind IS DISTINCT FROM g.resource_kind OR resource IS DISTINCT FROM coalesce(g.resource_id::text,'-')
 OR (g.approved_args_sha256 IS NOT NULL AND arg_hash IS DISTINCT FROM g.approved_args_sha256)
 THEN RAISE EXCEPTION '0209 actor/operation/scope denied' USING ERRCODE='42501'; END IF;
 now_sec:=floor(extract(epoch FROM clock_timestamp()));IF expiry::bigint<=now_sec OR expiry::bigint>now_sec+20 THEN RAISE EXCEPTION '0209 proof expiry' USING ERRCODE='42501';END IF;
 msg:='GS-OPS-ACTOR-v1|'||b.deployment_id||'|'||b.project_id||'|'||b.branch_id||'|'||b.database_name||'|'||g.id::text||'|'||b.lane||'|'||b.key_id||'|'||b.transport_review_sha256||'|'||b.role_review_sha256||'|'||b.allowlist_sha256||'|'||g.scope_sha256||'|'||pg_current_xact_id()::text||'|'||pg_backend_pid()::text||'|'||sid||'|'||actor||'|'||route||'|'||kind||'|'||resource||'|'||arg_hash||'|'||expiry;
 expected:=gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),b.key_material,'sha256');
 IF gramsetu_actor_crypto.digest(expected,'sha256')<>gramsetu_actor_crypto.digest(decode(proof,'hex'),'sha256') THEN RAISE EXCEPTION '0209 MAC denied' USING ERRCODE='42501';END IF;
 IF p_route IS NOT NULL AND (jsonb_typeof(p_args) IS DISTINCT FROM 'object' OR octet_length(gramsetu_actor_private.canonical_arg(p_args))>16384 OR route IS DISTINCT FROM p_route OR kind IS DISTINCT FROM p_kind OR resource IS DISTINCT FROM coalesce(p_resource::text,'-')
 OR arg_hash IS DISTINCT FROM encode(sha256(convert_to(gramsetu_actor_private.canonical_arg(p_args),'UTF8')),'hex'))
 THEN RAISE EXCEPTION '0209 route/args denied' USING ERRCODE='42501';END IF;
 RETURN actor::uuid;
END $fn$;
CREATE FUNCTION gramsetu_ops_runtime.bind_actor(p_grant uuid,p_actor uuid,p_sid text,p_route text,p_kind text,p_resource uuid,p_args_sha text,p_expiry bigint,p_proof text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
BEGIN
 IF NOT gramsetu_ops_private.reviewed_wiring() OR coalesce(current_setting('gramsetu.ops_proof',true),'')<>'' THEN RAISE EXCEPTION '0209 bind closed' USING ERRCODE='42501';END IF;
 PERFORM set_config('gramsetu.ops_grant',p_grant::text,true),set_config('gramsetu.ops_actor',p_actor::text,true),set_config('gramsetu.ops_session_sha',p_sid,true),set_config('gramsetu.ops_route',p_route,true),set_config('gramsetu.ops_kind',p_kind,true),set_config('gramsetu.ops_resource',coalesce(p_resource::text,'-'),true),set_config('gramsetu.ops_args_sha',p_args_sha,true),set_config('gramsetu.ops_expiry',p_expiry::text,true),set_config('gramsetu.ops_proof',p_proof,true);
 RETURN gramsetu_ops_private.verify_bound();
END $fn$;
CREATE FUNCTION gramsetu_ops_runtime.confirm_actor() RETURNS uuid LANGUAGE sql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$ SELECT gramsetu_ops_private.verify_bound() $fn$;
-- Only minimal fields needed by typed wrapper, never key material.
CREATE FUNCTION gramsetu_ops_private.bound_scope() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE g gramsetu_ops_private.operation_grants;
BEGIN PERFORM gramsetu_ops_private.verify_bound();g:=gramsetu_ops_private.current_grant(current_setting('gramsetu.ops_grant',true)::uuid);
 RETURN jsonb_build_object('application_role',g.application_role,'policy_id',g.policy_id,'aux_id',g.aux_id);END $fn$;
CREATE FUNCTION gramsetu_ops_runtime.read_city_commercial_enrollment_policy(p_role text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE v_actor uuid:=gramsetu_ops_private.verify_bound('read_city_commercial_enrollment_policy','application_policy_role',NULL::uuid,jsonb_build_object('p_role',p_role));v_scope jsonb:=gramsetu_ops_private.bound_scope();v_result jsonb;
BEGIN
 IF marketplace.current_auth_user_id() IS DISTINCT FROM v_actor THEN RAISE EXCEPTION '0209 canonical actor wiring not reviewed' USING ERRCODE='42501';END IF;
 IF p_role IS DISTINCT FROM v_scope->>'application_role' OR v_scope->>'policy_id' IS NULL THEN RAISE EXCEPTION '0209 policy scope denied' USING ERRCODE='42501';END IF;
 v_result:=marketplace.read_city_commercial_enrollment_policy(p_role);
 IF v_result->>'policy_id' IS DISTINCT FROM v_scope->>'policy_id' THEN RAISE EXCEPTION '0209 policy changed' USING ERRCODE='42501';END IF;
 RETURN v_result;
END $fn$;

CREATE FUNCTION gramsetu_ops_runtime.submit_city_commercial_enrollment(p_role text,p_policy_id uuid,p_terms_sha256 text,p_privacy_sha256 text,p_payload jsonb,p_consent jsonb,p_request_id uuid,p_confirmed boolean) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE v_actor uuid:=gramsetu_ops_private.verify_bound('submit_city_commercial_enrollment','enrollment_policy',p_policy_id,jsonb_build_object('p_role',p_role,'p_policy_id',p_policy_id,'p_terms_sha256',p_terms_sha256,'p_privacy_sha256',p_privacy_sha256,'p_payload',p_payload,'p_consent',p_consent,'p_request_id',p_request_id,'p_confirmed',p_confirmed));v_scope jsonb:=gramsetu_ops_private.bound_scope();v_result jsonb;
BEGIN
 IF marketplace.current_auth_user_id() IS DISTINCT FROM v_actor THEN RAISE EXCEPTION '0209 canonical actor wiring not reviewed' USING ERRCODE='42501';END IF;
 IF p_role IS DISTINCT FROM v_scope->>'application_role' OR p_policy_id::text IS DISTINCT FROM v_scope->>'policy_id'
 OR p_role NOT IN('BUYER','PRODUCER','SELLER','FRANCHISE','DISTRIBUTOR') OR p_confirmed IS DISTINCT FROM true
 THEN RAISE EXCEPTION '0209 application policy denied' USING ERRCODE='42501';END IF;
 RETURN marketplace.submit_city_commercial_enrollment(p_role,p_policy_id,p_terms_sha256,p_privacy_sha256,p_payload,p_consent,p_request_id,p_confirmed);
END $fn$;

CREATE FUNCTION gramsetu_ops_runtime.read_my_city_commercial_enrollments() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE v_actor uuid:=gramsetu_ops_private.verify_bound('read_my_city_commercial_enrollments','self_list',NULL::uuid,jsonb_build_object());v_scope jsonb:=gramsetu_ops_private.bound_scope();v_result jsonb;
BEGIN
 IF marketplace.current_auth_user_id() IS DISTINCT FROM v_actor THEN RAISE EXCEPTION '0209 canonical actor wiring not reviewed' USING ERRCODE='42501';END IF;
 
 RETURN marketplace.read_my_city_commercial_enrollments();
END $fn$;

CREATE FUNCTION gramsetu_ops_runtime.read_my_city_commercial_actor_activations() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE v_actor uuid:=gramsetu_ops_private.verify_bound('read_my_city_commercial_actor_activations','self_list',NULL::uuid,jsonb_build_object());v_scope jsonb:=gramsetu_ops_private.bound_scope();v_result jsonb;
BEGIN
 IF marketplace.current_auth_user_id() IS DISTINCT FROM v_actor THEN RAISE EXCEPTION '0209 canonical actor wiring not reviewed' USING ERRCODE='42501';END IF;
 
 RETURN marketplace.read_my_city_commercial_actor_activations();
END $fn$;

CREATE FUNCTION gramsetu_ops_runtime.list_my_city_commercial_membership_documents() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE v_actor uuid:=gramsetu_ops_private.verify_bound('list_my_city_commercial_membership_documents','self_list',NULL::uuid,jsonb_build_object());v_scope jsonb:=gramsetu_ops_private.bound_scope();v_result jsonb;
BEGIN
 IF marketplace.current_auth_user_id() IS DISTINCT FROM v_actor THEN RAISE EXCEPTION '0209 canonical actor wiring not reviewed' USING ERRCODE='42501';END IF;
 
 RETURN marketplace.list_my_city_commercial_membership_documents();
END $fn$;

CREATE FUNCTION gramsetu_ops_runtime.activate_my_city_commercial_buyer(p_enrollment_id uuid,p_request_id uuid,p_confirmed boolean) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE v_actor uuid:=gramsetu_ops_private.verify_bound('activate_my_city_commercial_buyer','enrollment',p_enrollment_id,jsonb_build_object('p_enrollment_id',p_enrollment_id,'p_request_id',p_request_id,'p_confirmed',p_confirmed));v_scope jsonb:=gramsetu_ops_private.bound_scope();v_result jsonb;
BEGIN
 IF marketplace.current_auth_user_id() IS DISTINCT FROM v_actor THEN RAISE EXCEPTION '0209 canonical actor wiring not reviewed' USING ERRCODE='42501';END IF;
 IF v_scope->>'application_role' IS DISTINCT FROM 'BUYER' OR p_confirmed IS DISTINCT FROM true THEN RAISE EXCEPTION '0209 buyer activation denied' USING ERRCODE='42501';END IF;
 RETURN marketplace.activate_my_city_commercial_buyer(p_enrollment_id,p_request_id,p_confirmed);
END $fn$;

CREATE FUNCTION gramsetu_ops_runtime.issue_my_city_commercial_membership_document(p_enrollment_id uuid,p_document_policy_id uuid,p_request_id uuid,p_confirmed boolean) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE v_actor uuid:=gramsetu_ops_private.verify_bound('issue_my_city_commercial_membership_document','enrollment_document_policy',p_enrollment_id,jsonb_build_object('p_enrollment_id',p_enrollment_id,'p_document_policy_id',p_document_policy_id,'p_request_id',p_request_id,'p_confirmed',p_confirmed));v_scope jsonb:=gramsetu_ops_private.bound_scope();v_result jsonb;
BEGIN
 IF marketplace.current_auth_user_id() IS DISTINCT FROM v_actor THEN RAISE EXCEPTION '0209 canonical actor wiring not reviewed' USING ERRCODE='42501';END IF;
 IF p_document_policy_id::text IS DISTINCT FROM v_scope->>'aux_id' OR p_confirmed IS DISTINCT FROM true THEN RAISE EXCEPTION '0209 document scope denied' USING ERRCODE='42501';END IF;
 RETURN marketplace.issue_my_city_commercial_membership_document(p_enrollment_id,p_document_policy_id,p_request_id,p_confirmed);
END $fn$;

CREATE FUNCTION gramsetu_ops_runtime.read_my_city_commercial_membership_document(p_document_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE v_actor uuid:=gramsetu_ops_private.verify_bound('read_my_city_commercial_membership_document','document',p_document_id,jsonb_build_object('p_document_id',p_document_id));v_scope jsonb:=gramsetu_ops_private.bound_scope();v_result jsonb;
BEGIN
 IF marketplace.current_auth_user_id() IS DISTINCT FROM v_actor THEN RAISE EXCEPTION '0209 canonical actor wiring not reviewed' USING ERRCODE='42501';END IF;
 
 RETURN marketplace.read_my_city_commercial_membership_document(p_document_id);
END $fn$;

CREATE FUNCTION gramsetu_ops_runtime.review_registration(p_registration_intake_id uuid,p_event_type text,p_decision_code text,p_idempotency_key uuid,p_event_payload jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE v_actor uuid:=gramsetu_ops_private.verify_bound('review_registration','intake',p_registration_intake_id,jsonb_build_object('p_registration_intake_id',p_registration_intake_id,'p_event_type',p_event_type,'p_decision_code',p_decision_code,'p_idempotency_key',p_idempotency_key,'p_event_payload',p_event_payload));v_scope jsonb:=gramsetu_ops_private.bound_scope();v_result jsonb;
BEGIN
 IF marketplace.current_auth_user_id() IS DISTINCT FROM v_actor THEN RAISE EXCEPTION '0209 canonical actor wiring not reviewed' USING ERRCODE='42501';END IF;
 
 RETURN marketplace.review_registration(p_registration_intake_id,p_event_type,p_decision_code,p_idempotency_key,p_event_payload);
END $fn$;

CREATE FUNCTION gramsetu_ops_runtime.attest_city_commercial_business_role(p_enrollment_id uuid,p_manifest_sha256 text,p_request_id uuid,p_confirmed boolean) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE v_actor uuid:=gramsetu_ops_private.verify_bound('attest_city_commercial_business_role','enrollment',p_enrollment_id,jsonb_build_object('p_enrollment_id',p_enrollment_id,'p_manifest_sha256',p_manifest_sha256,'p_request_id',p_request_id,'p_confirmed',p_confirmed));v_scope jsonb:=gramsetu_ops_private.bound_scope();v_result jsonb;
BEGIN
 IF marketplace.current_auth_user_id() IS DISTINCT FROM v_actor THEN RAISE EXCEPTION '0209 canonical actor wiring not reviewed' USING ERRCODE='42501';END IF;
 IF p_confirmed IS DISTINCT FROM true THEN RAISE EXCEPTION '0209 confirmation denied' USING ERRCODE='42501';END IF;
 RETURN marketplace.attest_city_commercial_business_role(p_enrollment_id,p_manifest_sha256,p_request_id,p_confirmed);
END $fn$;

CREATE FUNCTION gramsetu_ops_runtime.list_my_city_commercial_enrollment_review_work(p_limit integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE v_actor uuid:=gramsetu_ops_private.verify_bound('list_my_city_commercial_enrollment_review_work','assigned_list',NULL::uuid,jsonb_build_object('p_limit',p_limit));v_scope jsonb:=gramsetu_ops_private.bound_scope();v_result jsonb;
BEGIN
 IF marketplace.current_auth_user_id() IS DISTINCT FROM v_actor THEN RAISE EXCEPTION '0209 canonical actor wiring not reviewed' USING ERRCODE='42501';END IF;
 IF p_limit NOT BETWEEN 1 AND 30 THEN RAISE EXCEPTION '0209 list limit denied' USING ERRCODE='42501';END IF;
 RETURN marketplace.list_my_city_commercial_enrollment_review_work(p_limit);
END $fn$;

CREATE FUNCTION gramsetu_ops_runtime.act_my_city_commercial_enrollment_review(p_assignment uuid,p_request_id uuid,p_action text,p_confirmed boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE v_actor uuid:=gramsetu_ops_private.verify_bound('act_my_city_commercial_enrollment_review','assignment',p_assignment,jsonb_build_object('p_assignment',p_assignment,'p_request_id',p_request_id,'p_action',p_action,'p_confirmed',p_confirmed));v_scope jsonb:=gramsetu_ops_private.bound_scope();v_result jsonb;
BEGIN
 IF marketplace.current_auth_user_id() IS DISTINCT FROM v_actor THEN RAISE EXCEPTION '0209 canonical actor wiring not reviewed' USING ERRCODE='42501';END IF;
 IF p_confirmed IS DISTINCT FROM true OR NOT coalesce((session_user='gs_ops_verifier_rpc' AND p_action='ATTEST') OR (session_user='gs_ops_activator_rpc' AND p_action IN('BIND_PENDING','ACTIVATE')),false) THEN RAISE EXCEPTION '0209 assignment lane action denied' USING ERRCODE='42501';END IF;
 RETURN marketplace.act_my_city_commercial_enrollment_review(p_assignment,p_request_id,p_action,p_confirmed);
END $fn$;

CREATE FUNCTION gramsetu_ops_runtime.bind_city_commercial_pending_role(p_enrollment_id uuid,p_request_id uuid,p_confirmed boolean) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE v_actor uuid:=gramsetu_ops_private.verify_bound('bind_city_commercial_pending_role','enrollment',p_enrollment_id,jsonb_build_object('p_enrollment_id',p_enrollment_id,'p_request_id',p_request_id,'p_confirmed',p_confirmed));v_scope jsonb:=gramsetu_ops_private.bound_scope();v_result jsonb;
BEGIN
 IF marketplace.current_auth_user_id() IS DISTINCT FROM v_actor THEN RAISE EXCEPTION '0209 canonical actor wiring not reviewed' USING ERRCODE='42501';END IF;
 IF p_confirmed IS DISTINCT FROM true THEN RAISE EXCEPTION '0209 confirmation denied' USING ERRCODE='42501';END IF;
 RETURN marketplace.bind_city_commercial_pending_role(p_enrollment_id,p_request_id,p_confirmed);
END $fn$;

CREATE FUNCTION gramsetu_ops_runtime.activate_city_commercial_business_role(p_enrollment_id uuid,p_request_id uuid,p_confirmed boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE v_actor uuid:=gramsetu_ops_private.verify_bound('activate_city_commercial_business_role','enrollment',p_enrollment_id,jsonb_build_object('p_enrollment_id',p_enrollment_id,'p_request_id',p_request_id,'p_confirmed',p_confirmed));v_scope jsonb:=gramsetu_ops_private.bound_scope();v_result jsonb;
BEGIN
 IF marketplace.current_auth_user_id() IS DISTINCT FROM v_actor THEN RAISE EXCEPTION '0209 canonical actor wiring not reviewed' USING ERRCODE='42501';END IF;
 IF p_confirmed IS DISTINCT FROM true THEN RAISE EXCEPTION '0209 confirmation denied' USING ERRCODE='42501';END IF;
 RETURN marketplace.activate_city_commercial_business_role(p_enrollment_id,p_request_id,p_confirmed);
END $fn$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA gramsetu_ops_runtime,gramsetu_ops_private FROM PUBLIC,anonymous,authenticated;
GRANT USAGE,CREATE ON SCHEMA gramsetu_ops_runtime,gramsetu_ops_private TO gs_ops_proof_owner;
GRANT USAGE ON SCHEMA gramsetu_actor_private,gramsetu_actor_crypto TO gs_ops_proof_owner;
GRANT EXECUTE ON FUNCTION gramsetu_actor_private.canonical_arg(jsonb,integer) TO gs_ops_proof_owner;
GRANT USAGE,CREATE ON SCHEMA gramsetu_ops_runtime TO gs_ops_wrapper_owner;
GRANT USAGE ON SCHEMA gramsetu_ops_private,marketplace TO gs_ops_wrapper_owner;
ALTER TABLE gramsetu_ops_private.lane_binding OWNER TO gs_ops_proof_owner;
ALTER TABLE gramsetu_ops_private.operation_grants OWNER TO gs_ops_proof_owner;
GRANT EXECUTE ON FUNCTION gramsetu_ops_private.reviewed_wiring(),gramsetu_ops_private.staff_lane_current(uuid,text),gramsetu_ops_private.independent_reviewers_current(uuid,uuid,timestamptz) TO gs_ops_proof_owner;
GRANT EXECUTE ON FUNCTION gramsetu_ops_private.verify_bound(text,text,uuid,jsonb),gramsetu_ops_private.bound_scope() TO gs_ops_wrapper_owner;
GRANT EXECUTE ON FUNCTION marketplace.current_auth_user_id(),marketplace.read_city_commercial_enrollment_policy(text),marketplace.submit_city_commercial_enrollment(text,uuid,text,text,jsonb,jsonb,uuid,boolean),marketplace.read_my_city_commercial_enrollments(),marketplace.read_my_city_commercial_actor_activations(),marketplace.list_my_city_commercial_membership_documents(),marketplace.activate_my_city_commercial_buyer(uuid,uuid,boolean),marketplace.issue_my_city_commercial_membership_document(uuid,uuid,uuid,boolean),marketplace.read_my_city_commercial_membership_document(uuid),marketplace.review_registration(uuid,text,text,uuid,jsonb),marketplace.attest_city_commercial_business_role(uuid,text,uuid,boolean),marketplace.list_my_city_commercial_enrollment_review_work(integer),marketplace.act_my_city_commercial_enrollment_review(uuid,uuid,text,boolean),marketplace.bind_city_commercial_pending_role(uuid,uuid,boolean),marketplace.activate_city_commercial_business_role(uuid,uuid,boolean) TO gs_ops_wrapper_owner;
ALTER FUNCTION gramsetu_ops_private.current_lane() OWNER TO gs_ops_proof_owner;
ALTER FUNCTION gramsetu_ops_private.current_grant(uuid) OWNER TO gs_ops_proof_owner;
ALTER FUNCTION gramsetu_ops_private.verify_bound(text,text,uuid,jsonb) OWNER TO gs_ops_proof_owner;
ALTER FUNCTION gramsetu_ops_private.grant_scope_sha(gramsetu_ops_private.operation_grants) OWNER TO gs_ops_proof_owner;
ALTER FUNCTION gramsetu_ops_private.effective_allowlist_sha(text) OWNER TO gs_ops_proof_owner;
ALTER FUNCTION gramsetu_ops_private.bound_scope() OWNER TO gs_ops_proof_owner;
ALTER FUNCTION gramsetu_ops_runtime.challenge(uuid) OWNER TO gs_ops_proof_owner;
ALTER FUNCTION gramsetu_ops_runtime.bind_actor(uuid,uuid,text,text,text,uuid,text,bigint,text) OWNER TO gs_ops_proof_owner;
ALTER FUNCTION gramsetu_ops_runtime.confirm_actor() OWNER TO gs_ops_proof_owner;
ALTER FUNCTION gramsetu_ops_runtime.read_city_commercial_enrollment_policy(text) OWNER TO gs_ops_wrapper_owner;
ALTER FUNCTION gramsetu_ops_runtime.submit_city_commercial_enrollment(text,uuid,text,text,jsonb,jsonb,uuid,boolean) OWNER TO gs_ops_wrapper_owner;
ALTER FUNCTION gramsetu_ops_runtime.read_my_city_commercial_enrollments() OWNER TO gs_ops_wrapper_owner;
ALTER FUNCTION gramsetu_ops_runtime.read_my_city_commercial_actor_activations() OWNER TO gs_ops_wrapper_owner;
ALTER FUNCTION gramsetu_ops_runtime.list_my_city_commercial_membership_documents() OWNER TO gs_ops_wrapper_owner;
ALTER FUNCTION gramsetu_ops_runtime.activate_my_city_commercial_buyer(uuid,uuid,boolean) OWNER TO gs_ops_wrapper_owner;
ALTER FUNCTION gramsetu_ops_runtime.issue_my_city_commercial_membership_document(uuid,uuid,uuid,boolean) OWNER TO gs_ops_wrapper_owner;
ALTER FUNCTION gramsetu_ops_runtime.read_my_city_commercial_membership_document(uuid) OWNER TO gs_ops_wrapper_owner;
ALTER FUNCTION gramsetu_ops_runtime.review_registration(uuid,text,text,uuid,jsonb) OWNER TO gs_ops_wrapper_owner;
ALTER FUNCTION gramsetu_ops_runtime.attest_city_commercial_business_role(uuid,text,uuid,boolean) OWNER TO gs_ops_wrapper_owner;
ALTER FUNCTION gramsetu_ops_runtime.list_my_city_commercial_enrollment_review_work(integer) OWNER TO gs_ops_wrapper_owner;
ALTER FUNCTION gramsetu_ops_runtime.act_my_city_commercial_enrollment_review(uuid,uuid,text,boolean) OWNER TO gs_ops_wrapper_owner;
ALTER FUNCTION gramsetu_ops_runtime.bind_city_commercial_pending_role(uuid,uuid,boolean) OWNER TO gs_ops_wrapper_owner;
ALTER FUNCTION gramsetu_ops_runtime.activate_city_commercial_business_role(uuid,uuid,boolean) OWNER TO gs_ops_wrapper_owner;

REVOKE CREATE ON SCHEMA gramsetu_ops_runtime,gramsetu_ops_private FROM gs_ops_proof_owner;
REVOKE CREATE ON SCHEMA gramsetu_ops_runtime FROM gs_ops_wrapper_owner;
GRANT USAGE ON SCHEMA gramsetu_ops_runtime TO gs_ops_applicant_rpc,gs_ops_verifier_rpc,gs_ops_activator_rpc;
GRANT EXECUTE ON FUNCTION gramsetu_ops_runtime.challenge(uuid),gramsetu_ops_runtime.bind_actor(uuid,uuid,text,text,text,uuid,text,bigint,text),gramsetu_ops_runtime.confirm_actor() TO gs_ops_applicant_rpc,gs_ops_verifier_rpc,gs_ops_activator_rpc;
GRANT EXECUTE ON FUNCTION gramsetu_ops_runtime.read_city_commercial_enrollment_policy(text),gramsetu_ops_runtime.submit_city_commercial_enrollment(text,uuid,text,text,jsonb,jsonb,uuid,boolean),gramsetu_ops_runtime.read_my_city_commercial_enrollments(),gramsetu_ops_runtime.read_my_city_commercial_actor_activations(),gramsetu_ops_runtime.list_my_city_commercial_membership_documents(),gramsetu_ops_runtime.activate_my_city_commercial_buyer(uuid,uuid,boolean),gramsetu_ops_runtime.issue_my_city_commercial_membership_document(uuid,uuid,uuid,boolean),gramsetu_ops_runtime.read_my_city_commercial_membership_document(uuid) TO gs_ops_applicant_rpc;
GRANT EXECUTE ON FUNCTION gramsetu_ops_runtime.review_registration(uuid,text,text,uuid,jsonb),gramsetu_ops_runtime.attest_city_commercial_business_role(uuid,text,uuid,boolean),gramsetu_ops_runtime.list_my_city_commercial_enrollment_review_work(integer),gramsetu_ops_runtime.act_my_city_commercial_enrollment_review(uuid,uuid,text,boolean) TO gs_ops_verifier_rpc;
GRANT EXECUTE ON FUNCTION gramsetu_ops_runtime.list_my_city_commercial_enrollment_review_work(integer),gramsetu_ops_runtime.act_my_city_commercial_enrollment_review(uuid,uuid,text,boolean),gramsetu_ops_runtime.bind_city_commercial_pending_role(uuid,uuid,boolean),gramsetu_ops_runtime.activate_city_commercial_business_role(uuid,uuid,boolean) TO gs_ops_activator_rpc;

DO $closed_acl$ DECLARE v_role text; BEGIN
 FOREACH v_role IN ARRAY ARRAY['gs_ops_applicant_rpc','gs_ops_verifier_rpc','gs_ops_activator_rpc'] LOOP
 IF has_database_privilege(v_role,current_database(),'CREATE') OR has_schema_privilege(v_role,'marketplace','USAGE') OR has_schema_privilege(v_role,'gramsetu_ops_private','USAGE')
 OR has_schema_privilege(v_role,'gramsetu_actor_runtime','USAGE') OR has_schema_privilege(v_role,'gramsetu_actor_private','USAGE')
 OR EXISTS(SELECT 1 FROM pg_namespace n WHERE n.nspname !~ '^pg_(toast_)?temp_[0-9]+$' AND has_schema_privilege(v_role,n.oid,'CREATE'))
 OR EXISTS(SELECT 1 FROM pg_class rel JOIN pg_namespace ns ON ns.oid=rel.relnamespace WHERE ns.nspname NOT IN('pg_catalog','information_schema','pg_toast') AND ns.nspname!~'^pg_(toast_)?temp_[0-9]+$'
 AND ((rel.relkind IN('r','p','v','m','f') AND (has_table_privilege(v_role,rel.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') OR has_any_column_privilege(v_role,rel.oid,'SELECT,INSERT,UPDATE,REFERENCES'))) OR (CASE WHEN rel.relkind='S' THEN has_sequence_privilege(v_role,rel.oid,'SELECT,UPDATE,USAGE') ELSE false END)))
 OR EXISTS(SELECT 1 FROM pg_roles r WHERE r.rolname=v_role AND (r.rolcanlogin OR r.rolinherit OR r.rolsuper OR r.rolbypassrls OR r.rolcreatedb OR r.rolcreaterole OR r.rolreplication))
 OR EXISTS(SELECT 1 FROM pg_auth_members m JOIN pg_roles r ON r.oid=m.member WHERE r.rolname=v_role)
 THEN RAISE EXCEPTION '0209 unexpected role privilege %',v_role; END IF;
 END LOOP;
 IF gramsetu_ops_private.reviewed_wiring() OR EXISTS(SELECT 1 FROM gramsetu_ops_private.lane_binding) OR EXISTS(SELECT 1 FROM gramsetu_ops_private.operation_grants)
 THEN RAISE EXCEPTION '0209 must remain closed'; END IF;
END $closed_acl$;
COMMIT;
