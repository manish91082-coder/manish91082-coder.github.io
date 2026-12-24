-- 0226 detached signed TEST payment/status/discovery. No activation, credential,
-- provider worker grant, live release, privilege expansion or financial write.
BEGIN;
DO $pin$ DECLARE r record;BEGIN
 IF gramsetu_payment_buyer_private.reviewed_wiring() OR gramsetu_refund_read_private.reviewed_wiring() OR gramsetu_refund_discovery_private.reviewed_wiring()
 OR EXISTS(SELECT 1 FROM gramsetu_payment_buyer_private.binding) OR EXISTS(SELECT 1 FROM gramsetu_refund_read_private.binding) OR EXISTS(SELECT 1 FROM gramsetu_refund_discovery_private.binding)
 OR EXISTS(SELECT 1 FROM gramsetu_test_private.profiles) THEN RAISE EXCEPTION '0226 requires closed empty baseline'; END IF;
 FOR r IN SELECT * FROM(VALUES
('gramsetu_payment_buyer_private.current_binding()','c5245975b335afa5488f9fae7f54f11e04b063fda0387b22db5f5faede4753dd','{postgres=X/postgres}'),
('gramsetu_payment_buyer_private.order_allowed(gramsetu_payment_buyer_private.binding,uuid,uuid,text)','df1d3e9fb01f14c9217c3ac3efba98acf84b87e7917bfc11d10bafd215fb5523','{postgres=X/postgres}'),
('gramsetu_payment_buyer_private.reviewed_wiring()','fdd4bd746b1a3397fbd2d2ffcc19c00d230dd689373fe8a349450653cb345d82','{postgres=X/postgres}'),
('gramsetu_payment_buyer_runtime.authorize(uuid,text,uuid,text,text,text,bigint,text)','bda80a663f3e3136fee043b3ecf09a350c655e80087f9a8339ecd093dd9803ad','{postgres=X/postgres,gs_payment_buyer_preflight=X/postgres}'),
('gramsetu_payment_buyer_runtime.challenge()','6a5c2113cf8a9bb18e33e22fcf48e8dd847f88359dc6b86c2b2c6f6c369d8e3d','{postgres=X/postgres,gs_payment_buyer_preflight=X/postgres}'),
('gramsetu_refund_read_private.current_binding()','976d0543ee0f3bae0ee6bd7ed344734178a8144fd42f6c1a5138d52536d456e0','{postgres=X/postgres}'),
('gramsetu_refund_read_private.project_status(gramsetu_refund_read_private.binding,uuid,uuid,uuid,text)','52604c0d1a3d2935f7c8f0b13c9c1e0c740b382675fce651c80ccae330dd4a09','{postgres=X/postgres}'),
('gramsetu_refund_read_private.reviewed_wiring()','f963e24b79b9066f3cbe6cf5063e0a462b77dd0a9d0102e58d426e8e0e6eb715','{postgres=X/postgres}'),
('gramsetu_refund_read_runtime.challenge()','be03d0e4fcd5f2b38e1f20a530e7d2c29de42d0f60c79c2592617003d176c9c5','{postgres=X/postgres,gs_refund_status_read=X/postgres}'),
('gramsetu_refund_read_runtime.status(uuid,text,uuid,uuid,text,text,text,bigint,text)','cf2113b6410eccefb535abce21ebe9cb6a67c890bcec6213e2728641b502b3d9','{postgres=X/postgres,gs_refund_status_read=X/postgres}'),
('gramsetu_refund_discovery_private.current_binding()','c8d2560a21fce651359fb4cdfcc45bb37119d5d23e8f3259c73563d78ce9defb','{postgres=X/postgres}'),
('gramsetu_refund_discovery_private.original_binding(gramsetu_refund_discovery_private.binding)','7112eac0b11900e4dbea33a7ef0181eaf98ba042e6ea9b44fad3c63ce77e80c1','{postgres=X/postgres}'),
('gramsetu_refund_discovery_private.page(gramsetu_refund_discovery_private.binding,uuid,text,text,integer)','f65bfde5cea9921220636ea8b39cc5f0ae60cc952552f66a55ab068b877540f2','{postgres=X/postgres}'),
('gramsetu_refund_discovery_private.proof(gramsetu_refund_discovery_private.binding,uuid,text,text,integer,text,text,bigint,text)','84db321ebfd21a072aff24fe3660a8aefb3c463fc2171bc8bd184d28c6ba58ba','{postgres=X/postgres}'),
('gramsetu_refund_discovery_private.reviewed_wiring()','9d010aeeed4922992599cf5587f95e9ebb754172e9b45a5f3fc909568c0497b9','{postgres=X/postgres}'),
('gramsetu_refund_discovery_runtime.challenge()','c16c92070f5ba18afddf4cf721045352cbf1254d9af5aa51b83fb6b76557901a','{postgres=X/postgres,gs_refund_status_discovery=X/postgres}'),
('gramsetu_refund_discovery_runtime.list_status(uuid,text,text,integer,bigint,text)','568c2521468f4341e113b61c82c57207998c2977baf37aca57ea2b6e17842f31','{postgres=X/postgres,gs_refund_status_discovery=X/postgres}'),
('gramsetu_refund_discovery_runtime.read_status(uuid,text,text,integer,text,bigint,text)','159a6ac35288f7eff2a7a48cd31aeac9b22ad82621431f9e6e620f974b078927','{postgres=X/postgres,gs_refund_status_discovery=X/postgres}'),
('gramsetu_test_private.profile_current(text)','c50d6644cd4564ce9289912b062271da62ee3aac8f836a912cf85f71603354d2','{postgres=X/postgres,gs_ops_proof_owner=X/postgres,gs_live_actor_proof_owner=X/postgres,gs_live_actor_wrapper_owner=X/postgres}'),
('gramsetu_test_private.actor_allowed(text,uuid)','f28d56e46465fd11f618c2214904e59a45892d465bee9e666c3f7ad9e1fd35e2','{postgres=X/postgres,gs_ops_proof_owner=X/postgres,gs_live_actor_proof_owner=X/postgres}'),
('gramsetu_test_private.assert_binding(text,text,text,text,text,text,text,text,text,text,timestamp with time zone)','dd7bbb408cafc5231e65c54db3ad45c62dbee08f7855f10045b9b2803b03ec45','{postgres=X/postgres,gs_ops_proof_owner=X/postgres}'))x(sig,h,acl_) LOOP
 IF NOT EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid=to_regprocedure(r.sig) AND encode(sha256(convert_to(pg_get_functiondef(p.oid),'UTF8')),'hex')=r.h AND p.proacl::text IS NOT DISTINCT FROM r.acl_ AND pg_get_userbyid(p.proowner)='postgres') THEN RAISE EXCEPTION '0226 source drift %',r.sig;END IF;
 END LOOP;
END $pin$;
-- The 0225 signed profile is the sole TEST gate. Original app hostname means
-- HTTPS origin hostname; signed Neon backend hostname remains a separate pin.
CREATE FUNCTION gramsetu_test_private.assert_commercial_payment_binding(p_lane text,p_mode text,p_project text,p_branch text,p_database text,p_deployment text,p_source text,p_hostname text,p_backend text,p_release uuid,p_offer uuid,p_merchant uuid,p_account text,p_key text,p_transport text,p_role text,p_acl text,p_key_sha text,p_from timestamptz,p_until timestamptz,p_reviewer uuid,p_approver uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE m jsonb:=gramsetu_test_private.profile_current(p_lane); r uuid; a uuid;
BEGIN
 IF p_lane NOT IN('gs_payment_buyer_preflight','gs_refund_status_read','gs_refund_status_discovery') OR p_mode IS DISTINCT FROM 'test'
 OR p_release IS NOT NULL OR p_offer::text IS DISTINCT FROM m->>'offer_scope_id' OR p_merchant::text IS DISTINCT FROM m->>'merchant_account_id' OR p_account IS DISTINCT FROM m->>'provider_account_id'
 OR p_source IS DISTINCT FROM m->>'source_sha' OR 'https://'||p_hostname IS DISTINCT FROM m->>'origin' OR p_backend IS DISTINCT FROM m->>'backend_binding_sha256'
 OR p_from<to_timestamp((m->>'valid_from')::bigint) THEN RAISE EXCEPTION '0226 TEST commercial binding mismatch' USING ERRCODE='42501';END IF;
 PERFORM gramsetu_test_private.assert_binding(p_lane,p_project,p_branch,p_database,p_deployment,p_key,p_transport,p_role,p_acl,p_key_sha,p_until);
 SELECT t.authority_user_id,u.authority_user_id INTO r,a FROM gramsetu_test_private.profiles f JOIN gramsetu_test_private.authority_keys t ON t.id=f.reviewer_key_id JOIN gramsetu_test_private.authority_keys u ON u.id=f.approver_key_id WHERE f.id=(m->>'profile_id')::uuid FOR SHARE OF f,t,u;
 IF r IS DISTINCT FROM p_reviewer OR a IS DISTINCT FROM p_approver THEN RAISE EXCEPTION '0226 authority mismatch' USING ERRCODE='42501';END IF;
END $$;
CREATE FUNCTION gramsetu_test_private.payment_order_matches(p_lane text,p_order uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE m jsonb:=gramsetu_test_private.profile_current(p_lane);
BEGIN
 RETURN EXISTS(SELECT 1 FROM marketplace.city_commercial_checkout_orders c JOIN marketplace.commercial_merchant_seller_scopes ms ON ms.id=c.merchant_scope_id JOIN marketplace.commercial_merchant_accounts ma ON ma.id=ms.merchant_account_id
 WHERE c.order_id=p_order AND c.mode='test' AND c.offer_scope_id::text=m->>'offer_scope_id' AND c.pickup_slot_id::text=m->>'pickup_slot_id' AND c.quantity=1 AND ma.mode='test' AND ma.id::text=m->>'merchant_account_id' AND ma.provider_account_id=m->>'provider_account_id');
END $$;
REVOKE ALL ON FUNCTION gramsetu_test_private.assert_commercial_payment_binding(text,text,text,text,text,text,text,text,text,uuid,uuid,uuid,text,text,text,text,text,text,timestamptz,timestamptz,uuid,uuid),gramsetu_test_private.payment_order_matches(text,uuid) FROM PUBLIC,anonymous,authenticated;

CREATE OR REPLACE FUNCTION gramsetu_payment_buyer_private.current_binding() RETURNS gramsetu_payment_buyer_private.binding
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE b gramsetu_payment_buyer_private.binding; r marketplace.city_commercial_live_launch_releases;
BEGIN
 IF session_user<>'gs_payment_buyer_preflight' OR (CASE WHEN current_database()~'^gramsetu_stock_test_[a-f0-9]{12}$' THEN gramsetu_payment_buyer_private.reviewed_wiring() IS DISTINCT FROM false ELSE NOT gramsetu_payment_buyer_private.reviewed_wiring() END) THEN RAISE EXCEPTION '0226 lane closed' USING ERRCODE='42501';END IF;
 SELECT * INTO b FROM gramsetu_payment_buyer_private.binding WHERE lane=session_user FOR SHARE;
 IF NOT FOUND OR b.database_name<>current_database() OR b.revoked_at IS NOT NULL OR b.valid_from>clock_timestamp() OR b.valid_until<=clock_timestamp()
 OR marketplace.commercial_payment_mode_matches_database(b.mode) IS DISTINCT FROM true
 OR b.allowlist_sha256 IS DISTINCT FROM gramsetu_actor_private.effective_allowlist_sha(b.lane)
 OR EXISTS(SELECT 1 FROM pg_auth_members WHERE member=(SELECT oid FROM pg_roles WHERE rolname=b.lane))
 OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname=b.lane AND (rolsuper OR rolbypassrls OR rolcreatedb OR rolcreaterole OR rolreplication OR rolinherit))
 OR EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname NOT IN('pg_catalog','pg_toast','information_schema') AND n.nspname!~'^pg_(toast_)?temp_[0-9]+$'
 AND CASE WHEN c.relkind IN('r','p','v','m','f') THEN has_table_privilege(b.lane,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') OR has_any_column_privilege(b.lane,c.oid,'SELECT,INSERT,UPDATE,REFERENCES') WHEN c.relkind='S' THEN has_sequence_privilege(b.lane,c.oid,'USAGE,SELECT,UPDATE') ELSE false END)
 THEN RAISE EXCEPTION '0213 binding denied' USING ERRCODE='42501'; END IF;
 -- A live readback can remain after sales revocation; no new START is admitted
 -- by that historical identity. Binding itself and merchant proof are separate.
 IF b.mode='live' THEN
  SELECT * INTO r FROM marketplace.city_commercial_live_launch_releases WHERE id=b.release_id FOR SHARE;
  IF NOT FOUND OR r.database_name<>b.database_name OR r.neon_project_id<>b.project_id OR r.neon_branch_id<>b.branch_id OR r.deployment_id<>b.deployment_id
  OR r.source_sha<>b.source_sha OR r.hostname<>b.hostname OR r.backend_binding_sha256<>b.backend_binding_sha256
  OR r.provider_account_id<>b.provider_account_id OR r.merchant_account_id<>b.merchant_account_id
  OR r.technical_reviewer_id<>b.reviewer_id OR r.operations_approver_id<>b.approver_id
  OR r.activated_at IS NULL OR r.activated_at>clock_timestamp() THEN RAISE EXCEPTION '0213 release identity denied' USING ERRCODE='42501'; END IF;
 END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=b.reviewer_id AND platform_role=CASE b.mode WHEN 'live' THEN 'SUPER_ADMIN' ELSE 'VERIFIER' END AND revoked_at IS NULL AND granted_at<=b.valid_from FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION '0213 reviewer denied' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=b.approver_id AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL AND granted_at<=b.valid_from FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION '0213 approver denied' USING ERRCODE='42501'; END IF;
 IF current_database()~'^gramsetu_stock_test_[a-f0-9]{12}$' THEN PERFORM gramsetu_test_private.assert_commercial_payment_binding(b.lane,b.mode,b.project_id,b.branch_id,b.database_name,b.deployment_id,b.source_sha,b.hostname,b.backend_binding_sha256,b.release_id,b.test_offer_scope_id,b.merchant_account_id,b.provider_account_id,b.key_id,b.transport_review_sha256,b.role_review_sha256,b.allowlist_sha256,encode(sha256(b.key_material),'hex'),b.valid_from,b.valid_until,b.reviewer_id,b.approver_id); END IF;
 RETURN b;
END $$;
CREATE OR REPLACE FUNCTION gramsetu_payment_buyer_runtime.challenge() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE b gramsetu_payment_buyer_private.binding:=gramsetu_payment_buyer_private.current_binding();
BEGIN RETURN jsonb_build_object('project',b.project_id,'branch',b.branch_id,'database',b.database_name,'deploymentId',b.deployment_id,'sourceSha',b.source_sha,'hostname',b.hostname,'backendBindingSha256',b.backend_binding_sha256,'releaseId',b.release_id,'testOfferScopeId',b.test_offer_scope_id,'mode',b.mode,'accountId',b.provider_account_id,'merchantId',b.merchant_account_id,'keyId',b.key_id,'lane',b.lane,'transportReviewSha256',b.transport_review_sha256,'roleReviewSha256',b.role_review_sha256,'allowlistSha256',b.allowlist_sha256,'xid',pg_current_xact_id()::text,'pid',pg_backend_pid())||CASE WHEN current_database()~'^gramsetu_stock_test_[a-f0-9]{12}$' THEN jsonb_build_object('test_profile_sha256',gramsetu_test_private.profile_current(session_user)->>'profile_sha256') ELSE '{}'::jsonb END; END $$;
CREATE OR REPLACE FUNCTION gramsetu_refund_read_private.current_binding() RETURNS gramsetu_refund_read_private.binding
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE b gramsetu_refund_read_private.binding; r marketplace.city_commercial_live_launch_releases;
BEGIN
 IF session_user<>'gs_refund_status_read' OR (CASE WHEN current_database()~'^gramsetu_stock_test_[a-f0-9]{12}$' THEN gramsetu_refund_read_private.reviewed_wiring() IS DISTINCT FROM false ELSE NOT gramsetu_refund_read_private.reviewed_wiring() END) THEN RAISE EXCEPTION '0226 lane closed' USING ERRCODE='42501';END IF;
 SELECT * INTO b FROM gramsetu_refund_read_private.binding WHERE lane=session_user FOR SHARE;
 IF NOT FOUND OR b.database_name<>current_database() OR b.revoked_at IS NOT NULL OR b.valid_from>clock_timestamp() OR b.valid_until<=clock_timestamp()
 OR marketplace.commercial_payment_mode_matches_database(b.mode) IS DISTINCT FROM true
 OR b.allowlist_sha256 IS DISTINCT FROM gramsetu_actor_private.effective_allowlist_sha(b.lane)
 OR has_database_privilege(b.lane,current_database(),'CREATE') OR EXISTS(SELECT 1 FROM pg_namespace n WHERE n.nspname NOT IN('pg_catalog','pg_toast','information_schema') AND n.nspname!~'^pg_(toast_)?temp_[0-9]+$' AND has_schema_privilege(b.lane,n.oid,'CREATE'))
 OR EXISTS(SELECT 1 FROM pg_auth_members WHERE member=(SELECT oid FROM pg_roles WHERE rolname=b.lane))
 OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname=b.lane AND (rolsuper OR rolbypassrls OR rolcreatedb OR rolcreaterole OR rolreplication OR rolinherit))
 OR EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname NOT IN('pg_catalog','pg_toast','information_schema') AND n.nspname!~'^pg_(toast_)?temp_[0-9]+$'
 AND CASE WHEN c.relkind IN('r','p','v','m','f') THEN has_table_privilege(b.lane,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') OR has_any_column_privilege(b.lane,c.oid,'SELECT,INSERT,UPDATE,REFERENCES') WHEN c.relkind='S' THEN has_sequence_privilege(b.lane,c.oid,'USAGE,SELECT,UPDATE') ELSE false END)
 THEN RAISE EXCEPTION '0217 binding denied' USING ERRCODE='42501'; END IF;
 -- A live readback can remain after sales revocation; no new START is admitted
 -- by that historical identity. Binding itself and merchant proof are separate.
 IF b.mode='live' THEN
  SELECT * INTO r FROM marketplace.city_commercial_live_launch_releases WHERE id=b.release_id FOR SHARE;
  IF NOT FOUND OR r.database_name<>b.database_name OR r.neon_project_id<>b.project_id OR r.neon_branch_id<>b.branch_id OR r.deployment_id<>b.deployment_id
  OR r.source_sha<>b.source_sha OR r.hostname<>b.hostname OR r.backend_binding_sha256<>b.backend_binding_sha256
  OR r.provider_account_id<>b.provider_account_id OR r.merchant_account_id<>b.merchant_account_id
  OR r.technical_reviewer_id<>b.reviewer_id OR r.operations_approver_id<>b.approver_id
  OR r.activated_at IS NULL OR r.activated_at>clock_timestamp() THEN RAISE EXCEPTION '0217 release identity denied' USING ERRCODE='42501'; END IF;
 END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=b.reviewer_id AND platform_role=CASE b.mode WHEN 'live' THEN 'SUPER_ADMIN' ELSE 'VERIFIER' END AND revoked_at IS NULL AND granted_at<=b.valid_from FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION '0217 reviewer denied' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=b.approver_id AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL AND granted_at<=b.valid_from FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION '0217 approver denied' USING ERRCODE='42501'; END IF;
 IF current_database()~'^gramsetu_stock_test_[a-f0-9]{12}$' THEN PERFORM gramsetu_test_private.assert_commercial_payment_binding(b.lane,b.mode,b.project_id,b.branch_id,b.database_name,b.deployment_id,b.source_sha,b.hostname,b.backend_binding_sha256,b.release_id,b.test_offer_scope_id,b.merchant_account_id,b.provider_account_id,b.key_id,b.transport_review_sha256,b.role_review_sha256,b.allowlist_sha256,encode(sha256(b.key_material),'hex'),b.valid_from,b.valid_until,b.reviewer_id,b.approver_id); END IF;
 RETURN b;
END $$;
CREATE OR REPLACE FUNCTION gramsetu_refund_read_runtime.challenge() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE b gramsetu_refund_read_private.binding:=gramsetu_refund_read_private.current_binding();
BEGIN RETURN jsonb_build_object('project',b.project_id,'branch',b.branch_id,'database',b.database_name,'deploymentId',b.deployment_id,'sourceSha',b.source_sha,'hostname',b.hostname,'backendBindingSha256',b.backend_binding_sha256,'releaseId',b.release_id,'testOfferScopeId',b.test_offer_scope_id,'mode',b.mode,'accountId',b.provider_account_id,'merchantId',b.merchant_account_id,'keyId',b.key_id,'lane',b.lane,'transportReviewSha256',b.transport_review_sha256,'roleReviewSha256',b.role_review_sha256,'allowlistSha256',b.allowlist_sha256,'xid',pg_current_xact_id()::text,'pid',pg_backend_pid())||CASE WHEN current_database()~'^gramsetu_stock_test_[a-f0-9]{12}$' THEN jsonb_build_object('test_profile_sha256',gramsetu_test_private.profile_current(session_user)->>'profile_sha256') ELSE '{}'::jsonb END; END $$;
CREATE OR REPLACE FUNCTION gramsetu_refund_discovery_private.current_binding() RETURNS gramsetu_refund_discovery_private.binding
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE b gramsetu_refund_discovery_private.binding; r marketplace.city_commercial_live_launch_releases;
BEGIN
 IF session_user<>'gs_refund_status_discovery' OR (CASE WHEN current_database()~'^gramsetu_stock_test_[a-f0-9]{12}$' THEN gramsetu_refund_discovery_private.reviewed_wiring() IS DISTINCT FROM false ELSE NOT gramsetu_refund_discovery_private.reviewed_wiring() END) THEN RAISE EXCEPTION '0226 lane closed' USING ERRCODE='42501';END IF;
 SELECT * INTO b FROM gramsetu_refund_discovery_private.binding WHERE lane=session_user FOR SHARE;
 IF NOT FOUND OR b.database_name<>current_database() OR b.revoked_at IS NOT NULL OR b.valid_from>clock_timestamp() OR b.valid_until<=clock_timestamp()
 OR marketplace.commercial_payment_mode_matches_database(b.mode) IS DISTINCT FROM true
 OR b.allowlist_sha256 IS DISTINCT FROM gramsetu_actor_private.effective_allowlist_sha(b.lane)
 OR has_database_privilege(b.lane,current_database(),'CREATE') OR EXISTS(SELECT 1 FROM pg_namespace n WHERE n.nspname NOT IN('pg_catalog','pg_toast','information_schema') AND n.nspname!~'^pg_(toast_)?temp_[0-9]+$' AND has_schema_privilege(b.lane,n.oid,'CREATE'))
 OR EXISTS(SELECT 1 FROM pg_auth_members WHERE member=(SELECT oid FROM pg_roles WHERE rolname=b.lane))
 OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname=b.lane AND (rolsuper OR rolbypassrls OR rolcreatedb OR rolcreaterole OR rolreplication OR rolinherit))
 OR EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname NOT IN('pg_catalog','pg_toast','information_schema') AND n.nspname!~'^pg_(toast_)?temp_[0-9]+$'
 AND CASE WHEN c.relkind IN('r','p','v','m','f') THEN has_table_privilege(b.lane,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') OR has_any_column_privilege(b.lane,c.oid,'SELECT,INSERT,UPDATE,REFERENCES') WHEN c.relkind='S' THEN has_sequence_privilege(b.lane,c.oid,'USAGE,SELECT,UPDATE') ELSE false END)
 THEN RAISE EXCEPTION '0222 binding denied' USING ERRCODE='42501'; END IF;
 -- A live readback can remain after sales revocation; no new START is admitted
 -- by that historical identity. Binding itself and merchant proof are separate.
 IF b.mode='live' THEN
  SELECT * INTO r FROM marketplace.city_commercial_live_launch_releases WHERE id=b.release_id FOR SHARE;
  IF NOT FOUND OR r.database_name<>b.database_name OR r.neon_project_id<>b.project_id OR r.neon_branch_id<>b.branch_id OR r.deployment_id<>b.deployment_id
  OR r.source_sha<>b.source_sha OR r.hostname<>b.hostname OR r.backend_binding_sha256<>b.backend_binding_sha256
  OR r.provider_account_id<>b.provider_account_id OR r.merchant_account_id<>b.merchant_account_id
  OR r.technical_reviewer_id<>b.reviewer_id OR r.operations_approver_id<>b.approver_id
  OR r.activated_at IS NULL OR r.activated_at>clock_timestamp() THEN RAISE EXCEPTION '0222 release identity denied' USING ERRCODE='42501'; END IF;
 END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=b.reviewer_id AND platform_role=CASE b.mode WHEN 'live' THEN 'SUPER_ADMIN' ELSE 'VERIFIER' END AND revoked_at IS NULL AND granted_at<=b.valid_from FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION '0222 reviewer denied' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=b.approver_id AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL AND granted_at<=b.valid_from FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION '0222 approver denied' USING ERRCODE='42501'; END IF;
 IF current_database()~'^gramsetu_stock_test_[a-f0-9]{12}$' THEN PERFORM gramsetu_test_private.assert_commercial_payment_binding(b.lane,b.mode,b.project_id,b.branch_id,b.database_name,b.deployment_id,b.source_sha,b.hostname,b.backend_binding_sha256,b.release_id,b.test_offer_scope_id,b.merchant_account_id,b.provider_account_id,b.key_id,b.transport_review_sha256,b.role_review_sha256,b.allowlist_sha256,encode(sha256(b.key_material),'hex'),b.valid_from,b.valid_until,b.reviewer_id,b.approver_id); END IF;
 RETURN b;
END $$;
CREATE OR REPLACE FUNCTION gramsetu_refund_discovery_runtime.challenge() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE b gramsetu_refund_discovery_private.binding:=gramsetu_refund_discovery_private.current_binding();
BEGIN RETURN jsonb_build_object('project',b.project_id,'branch',b.branch_id,'database',b.database_name,'deploymentId',b.deployment_id,'sourceSha',b.source_sha,'hostname',b.hostname,'backendBindingSha256',b.backend_binding_sha256,'releaseId',b.release_id,'testOfferScopeId',b.test_offer_scope_id,'mode',b.mode,'accountId',b.provider_account_id,'merchantId',b.merchant_account_id,'keyId',b.key_id,'lane',b.lane,'transportReviewSha256',b.transport_review_sha256,'roleReviewSha256',b.role_review_sha256,'allowlistSha256',b.allowlist_sha256,'xid',pg_current_xact_id()::text,'pid',pg_backend_pid())||CASE WHEN current_database()~'^gramsetu_stock_test_[a-f0-9]{12}$' THEN jsonb_build_object('test_profile_sha256',gramsetu_test_private.profile_current(session_user)->>'profile_sha256') ELSE '{}'::jsonb END; END $$;
CREATE OR REPLACE FUNCTION gramsetu_payment_buyer_private.order_allowed(b gramsetu_payment_buyer_private.binding,p_actor uuid,p_order uuid,p_operation text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE o marketplace.orders; c marketplace.city_commercial_checkout_orders; a marketplace.commercial_merchant_accounts; m marketplace.commercial_merchant_seller_scopes;
 i marketplace.commercial_payment_intents; p marketplace.payments; l marketplace.city_commercial_live_launch_orders; r marketplace.city_commercial_live_launch_releases; gate jsonb;
BEGIN
 IF p_actor IS NULL OR p_actor IN(b.reviewer_id,b.approver_id) OR p_operation NOT IN('START','VERIFY','STATUS')
 OR NOT EXISTS(SELECT 1 FROM neon_auth."user" u WHERE u.id=p_actor AND to_jsonb(u)->'emailVerified'='true'::jsonb AND coalesce(to_jsonb(u)->'banned','false'::jsonb) IS DISTINCT FROM 'true'::jsonb AND coalesce(to_jsonb(u)->'isAnonymous','false'::jsonb) IS DISTINCT FROM 'true'::jsonb)
 THEN RETURN false; END IF;
 SELECT * INTO o FROM marketplace.orders WHERE id=p_order FOR SHARE;
 IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM marketplace.customer_profiles cp WHERE cp.id=o.customer_profile_id AND cp.user_id=p_actor) THEN RETURN false; END IF;
 SELECT * INTO c FROM marketplace.city_commercial_checkout_orders WHERE order_id=o.id FOR SHARE;
 IF NOT FOUND OR c.mode<>b.mode OR c.customer_profile_id<>o.customer_profile_id OR c.seller_organisation_id<>o.seller_organisation_id
 OR c.amount_minor<>o.grand_total*100 OR o.currency<>'INR' OR c.amount_minor<100 THEN RETURN false; END IF;
 SELECT * INTO m FROM marketplace.commercial_merchant_seller_scopes WHERE id=c.merchant_scope_id FOR SHARE;
 SELECT * INTO a FROM marketplace.commercial_merchant_accounts WHERE id=b.merchant_account_id FOR SHARE;
 IF m.id IS NULL OR a.id IS NULL OR m.seller_organisation_id<>o.seller_organisation_id OR m.merchant_account_id<>a.id OR a.mode<>b.mode OR a.provider<>'RAZORPAY' OR a.provider_account_id<>b.provider_account_id THEN RETURN false; END IF;
 IF b.mode='test' THEN IF c.offer_scope_id IS DISTINCT FROM b.test_offer_scope_id OR gramsetu_test_private.payment_order_matches(b.lane,o.id) IS DISTINCT FROM true OR gramsetu_test_private.actor_allowed(b.lane,p_actor) IS DISTINCT FROM true THEN RETURN false; END IF;
 ELSE
  SELECT * INTO l FROM marketplace.city_commercial_live_launch_orders WHERE order_id=o.id FOR SHARE;
  SELECT * INTO r FROM marketplace.city_commercial_live_launch_releases WHERE id=b.release_id FOR SHARE;
  IF l.order_id IS NULL OR r.id IS NULL OR l.release_id<>r.id OR (l.offer_scope_id,l.quantity,l.amount_minor) IS DISTINCT FROM (c.offer_scope_id,c.quantity,c.amount_minor)
  OR l.bound_at<r.activated_at OR l.bound_at>=r.valid_until OR l.bound_at>coalesce(r.revoked_at,'infinity'::timestamptz)
  OR NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_live_launch_offer_scopes s WHERE s.release_id=r.id AND s.offer_scope_id=c.offer_scope_id AND s.merchant_scope_id=m.id AND s.seller_organisation_id=o.seller_organisation_id AND s.pickup_approval_id=c.pickup_approval_id)
  THEN RETURN false; END IF;
 END IF;
 SELECT * INTO i FROM marketplace.commercial_payment_intents WHERE order_id=o.id FOR SHARE;
 IF FOUND THEN
  SELECT * INTO p FROM marketplace.payments WHERE id=i.payment_id FOR SHARE;
  IF p.id IS NULL OR i.buyer_user_id<>p_actor OR i.merchant_scope_id<>m.id OR i.merchant_account_id<>a.id
  OR p.order_id<>o.id OR p.payment_provider<>'RAZORPAY' OR p.amount*100<>c.amount_minor OR p.currency<>o.currency THEN RETURN false; END IF;
 END IF;
 IF p_operation='STATUS' THEN RETURN i.payment_id IS NOT NULL; END IF;
 gate:=marketplace.commercial_gateway_authorize(b.provider_account_id,b.mode,p_operation);
 IF gate->'allowed' IS DISTINCT FROM 'true'::jsonb OR gate->>'mode' IS DISTINCT FROM b.mode OR gate->>'provider' IS DISTINCT FROM 'RAZORPAY' OR gate->>'accountId' IS DISTINCT FROM b.provider_account_id THEN RETURN false; END IF;
 IF p_operation='VERIFY' THEN
  -- Bound authoritative callback may be recovered after sales stop. Unbound
  -- or ambiguous creation does not create a second provider order.
  RETURN i.payment_id IS NOT NULL AND coalesce(i.provider_order_id~'^order_[A-Za-z0-9]{1,100}$',false);
 END IF;
 IF marketplace.lock_city_commercial_buyer_current(c.customer_profile_id) IS DISTINCT FROM true
 OR marketplace.lock_commercial_merchant_scope_current(m.id,o.seller_organisation_id,b.mode,true) IS DISTINCT FROM true
 OR (b.mode='live' AND (marketplace.city_commercial_live_launch_order_current(o.id) IS DISTINCT FROM true OR marketplace.read_city_commercial_launch_receipt_template(c.offer_scope_id,'live') IS NULL)) THEN RETURN false; END IF;
 IF i.payment_id IS NULL THEN RETURN o.order_status='SELLER_ACCEPTED' AND marketplace.commercial_order_is_current(o.id,true) IS TRUE AND NOT EXISTS(SELECT 1 FROM marketplace.payments WHERE order_id=o.id); END IF;
 RETURN i.state='OPEN' AND o.order_status='PAYMENT_PENDING' AND p.payment_status='PENDING' AND coalesce(i.provider_order_id~'^order_[A-Za-z0-9]{1,100}$',false)
 AND i.provider_order_status='created' AND marketplace.commercial_order_is_current(o.id,false) IS TRUE
 AND NOT EXISTS(SELECT 1 FROM marketplace.commercial_capture_journal j WHERE j.payment_id=i.payment_id);
END $$;
CREATE OR REPLACE FUNCTION gramsetu_payment_buyer_runtime.authorize(p_actor uuid,p_session_sha text,p_order uuid,p_operation text,p_mode text,p_account text,p_expiry bigint,p_mac text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE b gramsetu_payment_buyer_private.binding:=gramsetu_payment_buyer_private.current_binding(); now_sec bigint:=floor(extract(epoch FROM clock_timestamp())); msg text; expected bytea;
BEGIN
 IF p_actor IS NULL OR p_order IS NULL OR coalesce(p_session_sha,'')!~'^[a-f0-9]{64}$' OR coalesce(p_mac,'')!~'^[a-f0-9]{64}$'
 OR p_operation IS NULL OR p_operation NOT IN('START','VERIFY','STATUS') OR p_mode IS DISTINCT FROM b.mode OR p_account IS DISTINCT FROM b.provider_account_id
 OR p_expiry IS NULL OR p_expiry<=now_sec OR p_expiry>now_sec+20 THEN RAISE EXCEPTION '0213 proof denied' USING ERRCODE='42501'; END IF;
 msg:=CASE WHEN current_database()~'^gramsetu_stock_test_[a-f0-9]{12}$' THEN 'GS-PAYMENT-TEST-BUYER-v1|'||(gramsetu_test_private.profile_current(session_user)->>'profile_sha256')||'|' ELSE 'GS-PAYMENT-BUYER-v1|' END||b.deployment_id||'|'||b.project_id||'|'||b.branch_id||'|'||b.database_name||'|'||b.source_sha||'|'||b.hostname||'|'||b.backend_binding_sha256||'|'||coalesce(b.release_id::text,'-')||'|'||coalesce(b.test_offer_scope_id::text,'-')||'|'||b.mode||'|'||b.provider_account_id||'|'||b.merchant_account_id::text||'|'||b.lane||'|'||b.key_id||'|'||b.transport_review_sha256||'|'||b.role_review_sha256||'|'||b.allowlist_sha256||'|'||pg_current_xact_id()::text||'|'||pg_backend_pid()::text||'|'||p_session_sha||'|'||p_actor::text||'|'||p_order::text||'|'||p_operation||'|'||p_expiry::text;
 expected:=gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),b.key_material,'sha256');
 IF gramsetu_actor_crypto.digest(expected,'sha256')<>gramsetu_actor_crypto.digest(decode(p_mac,'hex'),'sha256') OR gramsetu_payment_buyer_private.order_allowed(b,p_actor,p_order,p_operation) IS DISTINCT FROM true
 THEN RAISE EXCEPTION '0213 scope denied' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object('authorized',true,'provider','RAZORPAY','mode',b.mode,'accountId',b.provider_account_id,'userId',p_actor,'sessionSha256',p_session_sha,'orderId',p_order,'operation',p_operation);
END $$;
CREATE OR REPLACE FUNCTION gramsetu_refund_read_private.project_status(b gramsetu_refund_read_private.binding,p_actor uuid,p_order uuid,p_refund uuid,p_role text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE o marketplace.orders; c marketplace.city_commercial_checkout_orders; a marketplace.commercial_merchant_accounts; m marketplace.commercial_merchant_seller_scopes;
 i marketplace.commercial_payment_intents; p marketplace.payments; l marketplace.city_commercial_live_launch_orders; r marketplace.city_commercial_live_launch_releases; f marketplace.refunds; ri marketplace.city_commercial_refund_intents; j marketplace.commercial_capture_journal; w jsonb; refund_minor bigint; buyer uuid; staff gramsetu_refund_read_private.staff_scope;
BEGIN
 IF p_actor IS NULL OR p_role NOT IN('OWNER','FINANCE_STATUS')
 OR NOT EXISTS(SELECT 1 FROM neon_auth."user" u WHERE u.id=p_actor AND to_jsonb(u)->'emailVerified'='true'::jsonb AND coalesce(to_jsonb(u)->'banned','false'::jsonb) IS DISTINCT FROM 'true'::jsonb AND coalesce(to_jsonb(u)->'isAnonymous','false'::jsonb) IS DISTINCT FROM 'true'::jsonb)
 THEN RETURN NULL; END IF;
 SELECT * INTO o FROM marketplace.orders WHERE id=p_order FOR SHARE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT user_id INTO buyer FROM marketplace.customer_profiles WHERE id=o.customer_profile_id FOR SHARE;
 IF buyer IS NULL THEN RETURN NULL; END IF;
 SELECT * INTO c FROM marketplace.city_commercial_checkout_orders WHERE order_id=o.id FOR SHARE;
 SELECT * INTO m FROM marketplace.commercial_merchant_seller_scopes WHERE id=c.merchant_scope_id FOR SHARE;
 SELECT * INTO a FROM marketplace.commercial_merchant_accounts WHERE id=b.merchant_account_id FOR SHARE;
 IF c.order_id IS NULL OR m.id IS NULL OR a.id IS NULL OR c.mode<>b.mode OR c.customer_profile_id<>o.customer_profile_id OR c.seller_organisation_id<>o.seller_organisation_id
 OR c.amount_minor<>o.grand_total*100 OR o.currency<>'INR' OR m.seller_organisation_id<>o.seller_organisation_id OR m.merchant_account_id<>a.id OR a.mode<>b.mode OR a.provider<>'RAZORPAY' OR a.provider_account_id<>b.provider_account_id THEN RETURN NULL; END IF;
 IF b.mode='test' THEN IF c.offer_scope_id IS DISTINCT FROM b.test_offer_scope_id OR gramsetu_test_private.payment_order_matches(b.lane,o.id) IS DISTINCT FROM true OR gramsetu_test_private.actor_allowed(b.lane,p_actor) IS DISTINCT FROM true THEN RETURN NULL; END IF;
 ELSE
  SELECT * INTO l FROM marketplace.city_commercial_live_launch_orders WHERE order_id=o.id FOR SHARE;
  SELECT * INTO r FROM marketplace.city_commercial_live_launch_releases WHERE id=b.release_id FOR SHARE;
  IF l.order_id IS NULL OR r.id IS NULL OR l.release_id<>r.id OR (l.offer_scope_id,l.quantity,l.amount_minor) IS DISTINCT FROM (c.offer_scope_id,c.quantity,c.amount_minor)
  OR l.bound_at<r.activated_at OR l.bound_at>=r.valid_until OR l.bound_at>coalesce(r.revoked_at,'infinity'::timestamptz)
  OR NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_live_launch_offer_scopes s WHERE s.release_id=r.id AND s.offer_scope_id=c.offer_scope_id AND s.merchant_scope_id=m.id AND s.seller_organisation_id=o.seller_organisation_id AND s.pickup_approval_id=c.pickup_approval_id)
  THEN RETURN NULL; END IF;
 END IF;
 SELECT * INTO i FROM marketplace.commercial_payment_intents WHERE order_id=o.id FOR SHARE;
 SELECT * INTO p FROM marketplace.payments WHERE id=i.payment_id FOR SHARE;
 SELECT * INTO f FROM marketplace.refunds WHERE id=p_refund AND order_id=o.id AND payment_id=p.id FOR SHARE;
 SELECT * INTO ri FROM marketplace.city_commercial_refund_intents WHERE refund_id=f.id FOR SHARE;
 SELECT * INTO j FROM marketplace.commercial_capture_journal WHERE payment_event_id=ri.capture_event_id AND payment_id=p.id FOR SHARE;
 IF i.payment_id IS NULL OR p.id IS NULL OR f.id IS NULL OR ri.refund_id IS NULL OR j.payment_event_id IS NULL
 OR i.buyer_user_id<>buyer OR i.merchant_scope_id<>m.id OR i.merchant_account_id<>a.id OR ri.merchant_account_id<>a.id OR j.merchant_account_id<>a.id
 OR p.order_id<>o.id OR p.payment_provider<>'RAZORPAY' OR p.amount*100<>c.amount_minor OR p.currency<>o.currency OR j.amount_minor<>c.amount_minor OR j.currency<>o.currency
 OR j.credit_account<>'ORDER_FUNDS_PENDING_ALLOCATION' OR j.provider_payment_id IS DISTINCT FROM p.provider_payment_reference
 OR f.amount*100<>ri.amount_minor OR ri.prior_refunded_minor+ri.amount_minor>j.amount_minor
 OR (ri.return_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM marketplace.returns WHERE id=ri.return_id AND order_id=o.id AND customer_profile_id=o.customer_profile_id))
 OR (ri.return_id IS NULL AND ri.cancellation_order_id IS DISTINCT FROM o.id) THEN RETURN NULL; END IF;
 IF p_role='OWNER' THEN IF p_actor<>buyer THEN RETURN NULL; END IF;
 ELSE
  SELECT * INTO staff FROM gramsetu_refund_read_private.staff_scope WHERE user_id=p_actor AND refund_id=f.id FOR SHARE;
  IF staff.user_id IS NULL OR staff.merchant_account_id<>a.id OR staff.reviewer_id<>b.reviewer_id OR staff.approver_id<>b.approver_id
  OR staff.revoked_at IS NOT NULL OR staff.valid_from>clock_timestamp() OR staff.valid_until<=clock_timestamp()
  OR p_actor IN(buyer,b.reviewer_id,b.approver_id)
  OR EXISTS(SELECT 1 FROM marketplace.organisation_members om JOIN marketplace.inventory_locations loc ON loc.id=c.pickup_location_id WHERE om.user_id=p_actor AND om.membership_status='ACTIVE' AND om.organisation_id IN(o.seller_organisation_id,loc.organisation_id))
  THEN RETURN NULL; END IF;
  PERFORM 1 FROM marketplace.platform_roles WHERE user_id=p_actor AND platform_role='FINANCE' AND revoked_at IS NULL AND granted_at<=staff.valid_from FOR SHARE;
  IF NOT FOUND THEN RETURN NULL; END IF;
 END IF;
 w:=marketplace.commercial_refund_worker_view(f.id,b.provider_account_id,b.mode);
 IF w IS NULL OR w->>'orderId' IS DISTINCT FROM o.id::text OR w->>'refundId' IS DISTINCT FROM f.id::text OR w->>'state' NOT IN('APPROVED','WORKING','REVIEW','BOUND','REFUNDED') THEN RETURN NULL; END IF;
 SELECT coalesce(sum(amount_minor),0) INTO refund_minor FROM marketplace.commercial_refund_journal WHERE refund_id=f.id;
 IF (w->>'state'='REFUNDED' AND refund_minor<>ri.amount_minor) OR (w->>'state'<>'REFUNDED' AND refund_minor<>0) THEN RETURN NULL; END IF;
 RETURN jsonb_build_object('orderId',o.id,'refundId',f.id,'state',w->>'state','amountMinor',ri.amount_minor,'recordedRefundMinor',refund_minor,'currency','INR','kind',CASE WHEN ri.return_id IS NULL THEN 'CANCELLATION' ELSE 'RETURN' END,
 'canonicalRecorded',refund_minor=ri.amount_minor);
END $$;
CREATE OR REPLACE FUNCTION gramsetu_refund_read_runtime.status(p_actor uuid,p_session_sha text,p_order uuid,p_refund uuid,p_role text,p_mode text,p_account text,p_expiry bigint,p_mac text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE b gramsetu_refund_read_private.binding:=gramsetu_refund_read_private.current_binding(); now_sec bigint:=floor(extract(epoch FROM clock_timestamp())); msg text; expected bytea; result jsonb;
BEGIN
 IF p_actor IS NULL OR p_order IS NULL OR p_refund IS NULL OR coalesce(p_session_sha,'')!~'^[a-f0-9]{64}$' OR coalesce(p_mac,'')!~'^[a-f0-9]{64}$'
 OR p_role IS NULL OR p_role NOT IN('OWNER','FINANCE_STATUS') OR p_mode IS DISTINCT FROM b.mode OR p_account IS DISTINCT FROM b.provider_account_id
 OR p_expiry IS NULL OR p_expiry<=now_sec OR p_expiry>now_sec+20 THEN RAISE EXCEPTION '0217 proof denied' USING ERRCODE='42501'; END IF;
 msg:=CASE WHEN current_database()~'^gramsetu_stock_test_[a-f0-9]{12}$' THEN 'GS-REFUND-TEST-STATUS-v1|'||(gramsetu_test_private.profile_current(session_user)->>'profile_sha256')||'|' ELSE 'GS-REFUND-STATUS-v1|' END||b.deployment_id||'|'||b.project_id||'|'||b.branch_id||'|'||b.database_name||'|'||b.source_sha||'|'||b.hostname||'|'||b.backend_binding_sha256||'|'||coalesce(b.release_id::text,'-')||'|'||coalesce(b.test_offer_scope_id::text,'-')||'|'||b.mode||'|'||b.provider_account_id||'|'||b.merchant_account_id::text||'|'||b.lane||'|'||b.key_id||'|'||b.transport_review_sha256||'|'||b.role_review_sha256||'|'||b.allowlist_sha256||'|'||pg_current_xact_id()::text||'|'||pg_backend_pid()::text||'|'||p_session_sha||'|'||p_actor::text||'|'||p_order::text||'|'||p_refund::text||'|'||p_role||'|'||p_expiry::text;
 expected:=gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),b.key_material,'sha256');
 IF gramsetu_actor_crypto.digest(expected,'sha256')<>gramsetu_actor_crypto.digest(decode(p_mac,'hex'),'sha256') THEN RAISE EXCEPTION '0217 scope denied' USING ERRCODE='42501'; END IF;
 result:=gramsetu_refund_read_private.project_status(b,p_actor,p_order,p_refund,p_role);
 IF result IS NULL THEN RAISE EXCEPTION '0217 scope denied' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object('authorized',true,'provider','RAZORPAY','mode',b.mode,'accountId',b.provider_account_id,'userId',p_actor,'sessionSha256',p_session_sha,'orderId',p_order,'refundId',p_refund,'role',p_role,'status',result);
END $$;
CREATE OR REPLACE FUNCTION gramsetu_refund_discovery_private.original_binding(b gramsetu_refund_discovery_private.binding)
RETURNS gramsetu_refund_read_private.binding LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE o gramsetu_refund_read_private.binding;
BEGIN
 SELECT * INTO o FROM gramsetu_refund_read_private.binding WHERE lane='gs_refund_status_read' FOR SHARE;
 IF NOT FOUND OR (CASE WHEN current_database()~'^gramsetu_stock_test_[a-f0-9]{12}$' THEN gramsetu_refund_read_private.reviewed_wiring() IS DISTINCT FROM false ELSE gramsetu_refund_read_private.reviewed_wiring() IS DISTINCT FROM true END)
 OR o.revoked_at IS NOT NULL OR o.valid_from>clock_timestamp() OR o.valid_until<=clock_timestamp()
 OR (o.project_id,o.branch_id,o.database_name,o.deployment_id,o.source_sha,o.hostname,o.backend_binding_sha256,o.mode,o.release_id,o.test_offer_scope_id,o.provider_account_id,o.merchant_account_id,o.reviewer_id,o.approver_id)
 IS DISTINCT FROM (b.project_id,b.branch_id,b.database_name,b.deployment_id,b.source_sha,b.hostname,b.backend_binding_sha256,b.mode,b.release_id,b.test_offer_scope_id,b.provider_account_id,b.merchant_account_id,b.reviewer_id,b.approver_id)
 OR o.allowlist_sha256 IS DISTINCT FROM gramsetu_actor_private.effective_allowlist_sha(o.lane) OR o.key_id=b.key_id OR o.key_material=b.key_material
 OR has_database_privilege(o.lane,current_database(),'CREATE') OR EXISTS(SELECT 1 FROM pg_namespace n WHERE n.nspname NOT IN('pg_catalog','pg_toast','information_schema') AND n.nspname!~'^pg_(toast_)?temp_[0-9]+$' AND has_schema_privilege(o.lane,n.oid,'CREATE'))
 OR EXISTS(SELECT 1 FROM pg_auth_members WHERE member=(SELECT oid FROM pg_roles WHERE rolname=o.lane))
 OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname=o.lane AND (rolsuper OR rolbypassrls OR rolcreatedb OR rolcreaterole OR rolreplication OR rolinherit))
 OR EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname NOT IN('pg_catalog','pg_toast','information_schema') AND n.nspname!~'^pg_(toast_)?temp_[0-9]+$'
 AND CASE WHEN c.relkind IN('r','p','v','m','f') THEN has_table_privilege(o.lane,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') OR has_any_column_privilege(o.lane,c.oid,'SELECT,INSERT,UPDATE,REFERENCES') WHEN c.relkind='S' THEN has_sequence_privilege(o.lane,c.oid,'USAGE,SELECT,UPDATE') ELSE false END)
 THEN RAISE EXCEPTION '0222 original binding closed' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=o.reviewer_id AND platform_role=CASE o.mode WHEN 'live' THEN 'SUPER_ADMIN' ELSE 'VERIFIER' END AND revoked_at IS NULL AND granted_at<=o.valid_from FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION '0222 original review denied' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=o.approver_id AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL AND granted_at<=o.valid_from FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION '0222 original approval denied' USING ERRCODE='42501'; END IF;
 IF current_database()~'^gramsetu_stock_test_[a-f0-9]{12}$' THEN PERFORM gramsetu_test_private.assert_commercial_payment_binding(o.lane,o.mode,o.project_id,o.branch_id,o.database_name,o.deployment_id,o.source_sha,o.hostname,o.backend_binding_sha256,o.release_id,o.test_offer_scope_id,o.merchant_account_id,o.provider_account_id,o.key_id,o.transport_review_sha256,o.role_review_sha256,o.allowlist_sha256,encode(sha256(o.key_material),'hex'),o.valid_from,o.valid_until,o.reviewer_id,o.approver_id); END IF;
 RETURN o;
END $$;
CREATE OR REPLACE FUNCTION gramsetu_refund_discovery_private.page(b gramsetu_refund_discovery_private.binding,p_actor uuid,p_session text,p_role text,p_offset integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE o gramsetu_refund_read_private.binding:=gramsetu_refund_discovery_private.original_binding(b); rec record; status jsonb; result jsonb:='[]'::jsonb; h text; label text; count_seen integer:=0;
BEGIN
 IF p_actor IS NULL OR p_role NOT IN('OWNER','FINANCE_STATUS') OR p_offset NOT BETWEEN 0 AND 1000
 OR NOT EXISTS(SELECT 1 FROM neon_auth."user" u WHERE u.id=p_actor AND to_jsonb(u)->'emailVerified'='true'::jsonb AND coalesce(to_jsonb(u)->'banned','false'::jsonb) IS DISTINCT FROM 'true'::jsonb AND coalesce(to_jsonb(u)->'isAnonymous','false'::jsonb) IS DISTINCT FROM 'true'::jsonb)
 THEN RAISE EXCEPTION '0222 scope denied' USING ERRCODE='42501'; END IF;
 IF current_database()~'^gramsetu_stock_test_[a-f0-9]{12}$' THEN IF gramsetu_test_private.actor_allowed(b.lane,p_actor) IS DISTINCT FROM true OR gramsetu_test_private.actor_allowed(o.lane,p_actor) IS DISTINCT FROM true THEN RAISE EXCEPTION '0226 TEST actor denied' USING ERRCODE='42501'; END IF; END IF;
 IF p_role='FINANCE_STATUS' THEN
  PERFORM 1 FROM marketplace.platform_roles WHERE user_id=p_actor AND platform_role='FINANCE' AND revoked_at IS NULL FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION '0222 scope denied' USING ERRCODE='42501'; END IF;
 END IF;
 FOR rec IN SELECT f.id refund_id, f.order_id
 FROM marketplace.refunds f
 JOIN marketplace.city_commercial_refund_intents ri ON ri.refund_id=f.id AND ri.merchant_account_id=b.merchant_account_id
 JOIN marketplace.orders ord ON ord.id=f.order_id
 JOIN marketplace.city_commercial_checkout_orders c ON c.order_id=ord.id AND c.mode=b.mode
 JOIN marketplace.customer_profiles cp ON cp.id=ord.customer_profile_id
 LEFT JOIN marketplace.city_commercial_live_launch_orders lo ON lo.order_id=ord.id
 WHERE (b.mode='test' AND c.offer_scope_id=b.test_offer_scope_id OR b.mode='live' AND lo.release_id=b.release_id)
 AND (p_role='OWNER' AND cp.user_id=p_actor OR p_role='FINANCE_STATUS' AND EXISTS(SELECT 1 FROM gramsetu_refund_read_private.staff_scope s WHERE s.refund_id=f.id AND s.user_id=p_actor AND s.merchant_account_id=b.merchant_account_id AND s.reviewer_id=b.reviewer_id AND s.approver_id=b.approver_id AND s.revoked_at IS NULL AND s.valid_from<=clock_timestamp() AND s.valid_until>clock_timestamp()))
 ORDER BY f.created_at DESC,f.id
 OFFSET p_offset LIMIT 21
 LOOP
  count_seen:=count_seen+1; IF count_seen=21 THEN EXIT; END IF;
  status:=gramsetu_refund_read_private.project_status(o,p_actor,rec.order_id,rec.refund_id,p_role);
  IF status IS NULL THEN CONTINUE; END IF;
  h:=encode(gramsetu_actor_crypto.hmac(convert_to((CASE WHEN current_database()~'^gramsetu_stock_test_[a-f0-9]{12}$' THEN 'GS-REFUND-TEST-HANDLE-v1|'||(gramsetu_test_private.profile_current(b.lane)->>'profile_sha256')||'|' ELSE 'GS-REFUND-HANDLE-v1|' END)||b.source_sha||'|'||b.deployment_id||'|'||b.backend_binding_sha256||'|'||coalesce(b.release_id::text,'-')||'|'||coalesce(b.test_offer_scope_id::text,'-')||'|'||b.merchant_account_id::text||'|'||p_actor::text||'|'||p_session||'|'||p_role||'|'||rec.order_id::text||'|'||rec.refund_id::text,'UTF8'),b.key_material,'sha256'),'hex');
  -- Existing canonical order_number embeds customer/request UUIDs. Never emit it.
  label:='GS-REF-'||upper(substr(encode(gramsetu_actor_crypto.hmac(convert_to((CASE WHEN current_database()~'^gramsetu_stock_test_[a-f0-9]{12}$' THEN 'GS-REFUND-TEST-ORDER-LABEL-v1|'||(gramsetu_test_private.profile_current(b.lane)->>'profile_sha256')||'|' ELSE 'GS-REFUND-ORDER-LABEL-v1|' END)||b.source_sha||'|'||p_actor::text||'|'||p_session||'|'||p_role||'|'||rec.order_id::text,'UTF8'),b.key_material,'sha256'),'hex'),1,12));
  result:=result||jsonb_build_array((status-'orderId'-'refundId')||jsonb_build_object('handle',h,'orderLabel',label));
 END LOOP;
 RETURN jsonb_build_object('rows',result,'nextOffset',CASE WHEN count_seen=21 AND p_offset+20<=1000 THEN p_offset+20 ELSE NULL END);
END $$;
CREATE OR REPLACE FUNCTION gramsetu_refund_discovery_private.proof(b gramsetu_refund_discovery_private.binding,p_actor uuid,p_session text,p_role text,p_offset integer,p_handle text,p_action text,p_expiry bigint,p_mac text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE now_sec bigint:=floor(extract(epoch FROM clock_timestamp())); msg text; expected bytea;
BEGIN
 IF p_actor IS NULL OR coalesce(p_session,'')!~'^[a-f0-9]{64}$' OR coalesce(p_mac,'')!~'^[a-f0-9]{64}$' OR p_role IS NULL OR p_role NOT IN('OWNER','FINANCE_STATUS')
 OR p_offset IS NULL OR p_offset NOT BETWEEN 0 AND 1000 OR p_offset%20<>0 OR p_action NOT IN('LIST','READ') OR p_action='LIST' AND p_handle IS NOT NULL OR p_action='READ' AND coalesce(p_handle,'')!~'^[a-f0-9]{64}$'
 OR p_expiry IS NULL OR p_expiry<=now_sec OR p_expiry>now_sec+20 THEN RAISE EXCEPTION '0222 proof denied' USING ERRCODE='42501'; END IF;
 msg:=CASE WHEN current_database()~'^gramsetu_stock_test_[a-f0-9]{12}$' THEN 'GS-REFUND-TEST-DISCOVERY-v1|'||(gramsetu_test_private.profile_current(session_user)->>'profile_sha256')||'|' ELSE 'GS-REFUND-DISCOVERY-v1|' END||b.deployment_id||'|'||b.project_id||'|'||b.branch_id||'|'||b.database_name||'|'||b.source_sha||'|'||b.hostname||'|'||b.backend_binding_sha256||'|'||coalesce(b.release_id::text,'-')||'|'||coalesce(b.test_offer_scope_id::text,'-')||'|'||b.mode||'|'||b.provider_account_id||'|'||b.merchant_account_id::text||'|'||b.lane||'|'||b.key_id||'|'||b.transport_review_sha256||'|'||b.role_review_sha256||'|'||b.allowlist_sha256||'|'||pg_current_xact_id()::text||'|'||pg_backend_pid()::text||'|'||p_session||'|'||p_actor::text||'|'||p_role||'|'||p_action||'|'||p_offset::text||'|'||coalesce(p_handle,'-')||'|'||p_expiry::text;
 expected:=gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),b.key_material,'sha256');
 IF gramsetu_actor_crypto.digest(expected,'sha256')<>gramsetu_actor_crypto.digest(decode(p_mac,'hex'),'sha256') THEN RAISE EXCEPTION '0222 scope denied' USING ERRCODE='42501'; END IF;
END $$;
COMMIT;
