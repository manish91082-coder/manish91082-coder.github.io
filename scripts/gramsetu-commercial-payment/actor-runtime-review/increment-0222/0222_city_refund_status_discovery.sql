-- Detached 0222 actor/session-bound refund discovery, no financial mutation.
BEGIN;
DO $source$ DECLARE v record; BEGIN
 IF to_regnamespace('gramsetu_refund_discovery_private') IS NOT NULL OR to_regnamespace('gramsetu_refund_discovery_runtime') IS NOT NULL THEN RAISE EXCEPTION '0222 source mismatch'; END IF;
 FOR v IN SELECT * FROM (VALUES
('gramsetu_refund_read_private.project_status(gramsetu_refund_read_private.binding,uuid,uuid,uuid,text)','52604c0d1a3d2935f7c8f0b13c9c1e0c740b382675fce651c80ccae330dd4a09'),
('gramsetu_refund_read_private.current_binding()','976d0543ee0f3bae0ee6bd7ed344734178a8144fd42f6c1a5138d52536d456e0'),
('gramsetu_refund_read_private.reviewed_wiring()','f963e24b79b9066f3cbe6cf5063e0a462b77dd0a9d0102e58d426e8e0e6eb715'),
('marketplace.commercial_payment_mode_matches_database(text)','00e1a6c4c38f60605ce88ff2a62511057a117ec2cdba668e959b918b85e0003b'),
('gramsetu_actor_private.effective_allowlist_sha(text)','907c52b8fd942f662ab69a00ea7cca64f08835f5fc3e1687bc28f5bdc18d6cb9')
 ) AS x(sig,h) LOOP
 IF to_regprocedure(v.sig) IS NULL OR encode(sha256(convert_to(pg_get_functiondef(to_regprocedure(v.sig)),'UTF8')),'hex') IS DISTINCT FROM v.h THEN RAISE EXCEPTION '0222 canonical source drift %',v.sig; END IF;
 END LOOP;
END $source$;
CREATE ROLE gs_refund_status_discovery NOLOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
CREATE SCHEMA gramsetu_refund_discovery_private;
CREATE SCHEMA gramsetu_refund_discovery_runtime;
REVOKE ALL ON SCHEMA gramsetu_refund_discovery_private,gramsetu_refund_discovery_runtime FROM PUBLIC,anonymous,authenticated;
CREATE TABLE gramsetu_refund_discovery_private.binding(
 lane text PRIMARY KEY CHECK(lane='gs_refund_status_discovery'),
 project_id text NOT NULL CHECK(project_id~'^[a-z0-9-]{5,100}$'),
 branch_id text NOT NULL CHECK(branch_id~'^br-[a-z0-9-]{6,100}$'),
 database_name text NOT NULL CHECK(database_name~'^[a-zA-Z0-9_-]{3,63}$'),
 deployment_id text NOT NULL CHECK(deployment_id~'^(dpl_[A-Za-z0-9]+|cfw_[a-f0-9-]{36})$'),
 source_sha text NOT NULL CHECK(source_sha~'^[a-f0-9]{40}$'),
 hostname text NOT NULL CHECK(hostname~'^[a-z0-9]([a-z0-9.-]{0,250}[a-z0-9])?$' AND hostname LIKE '%.%' AND hostname NOT LIKE '%..%'),
 backend_binding_sha256 text NOT NULL CHECK(backend_binding_sha256~'^[a-f0-9]{64}$'),
 mode text NOT NULL CHECK(mode IN('live','test')),
 release_id uuid REFERENCES marketplace.city_commercial_live_launch_releases(id),
 test_offer_scope_id uuid REFERENCES marketplace.city_commercial_offer_scopes(id),
 provider_account_id text NOT NULL CHECK(provider_account_id~'^acc_[A-Za-z0-9]{1,100}$'),
 merchant_account_id uuid NOT NULL REFERENCES marketplace.commercial_merchant_accounts(id),
 key_id text NOT NULL UNIQUE CHECK(key_id~'^[A-Za-z0-9_-]{8,64}$'),
 key_material bytea NOT NULL CHECK(octet_length(key_material)=32),
 transport_review_sha256 text NOT NULL CHECK(transport_review_sha256~'^[a-f0-9]{64}$'),
 role_review_sha256 text NOT NULL CHECK(role_review_sha256~'^[a-f0-9]{64}$'),
 allowlist_sha256 text NOT NULL CHECK(allowlist_sha256='6b64fdcdd158707a3d3e066e1ecdb6deb74662b99e360135acef303cf558bbf3'),
 reviewer_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 approver_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 valid_from timestamptz NOT NULL CHECK(isfinite(valid_from)),valid_until timestamptz NOT NULL CHECK(isfinite(valid_until)),
 revoked_at timestamptz,
 CHECK(valid_until>valid_from AND reviewer_id<>approver_id AND (revoked_at IS NULL OR revoked_at>=valid_from)),
 CHECK((mode='test' AND database_name~'^gramsetu_stock_test_[a-f0-9]{12}$' AND release_id IS NULL AND test_offer_scope_id IS NOT NULL)
 OR (mode='live' AND database_name!~*'test|synthetic|qa|sandbox|disposable' AND release_id IS NOT NULL AND test_offer_scope_id IS NULL))
);
ALTER TABLE gramsetu_refund_discovery_private.binding ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON gramsetu_refund_discovery_private.binding FROM PUBLIC,anonymous,authenticated,gs_refund_status_discovery;
CREATE FUNCTION gramsetu_refund_discovery_private.reviewed_wiring() RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$ SELECT false $$;
-- Runtime lane has no underlying table/sequence permissions or additional callable
-- functions; additionally checked by the native TLS connector before every use.
CREATE FUNCTION gramsetu_refund_discovery_private.current_binding() RETURNS gramsetu_refund_discovery_private.binding
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE b gramsetu_refund_discovery_private.binding; r marketplace.city_commercial_live_launch_releases;
BEGIN
 IF NOT gramsetu_refund_discovery_private.reviewed_wiring() OR session_user<>'gs_refund_status_discovery' THEN RAISE EXCEPTION '0222 closed' USING ERRCODE='42501'; END IF;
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
 RETURN b;
END $$;
CREATE FUNCTION gramsetu_refund_discovery_runtime.challenge() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE b gramsetu_refund_discovery_private.binding:=gramsetu_refund_discovery_private.current_binding();
BEGIN RETURN jsonb_build_object('project',b.project_id,'branch',b.branch_id,'database',b.database_name,'deploymentId',b.deployment_id,'sourceSha',b.source_sha,'hostname',b.hostname,'backendBindingSha256',b.backend_binding_sha256,'releaseId',b.release_id,'testOfferScopeId',b.test_offer_scope_id,'mode',b.mode,'accountId',b.provider_account_id,'merchantId',b.merchant_account_id,'keyId',b.key_id,'lane',b.lane,'transportReviewSha256',b.transport_review_sha256,'roleReviewSha256',b.role_review_sha256,'allowlistSha256',b.allowlist_sha256,'xid',pg_current_xact_id()::text,'pid',pg_backend_pid()); END $$;


-- A separate discovery lane never borrows the 0217 role or proof key. The
-- original reviewed binding must still be independently current and match every
-- release/merchant/source/site component before invoking its safe projection.
CREATE FUNCTION gramsetu_refund_discovery_private.original_binding(b gramsetu_refund_discovery_private.binding)
RETURNS gramsetu_refund_read_private.binding LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE o gramsetu_refund_read_private.binding;
BEGIN
 SELECT * INTO o FROM gramsetu_refund_read_private.binding WHERE lane='gs_refund_status_read' FOR SHARE;
 IF NOT FOUND OR gramsetu_refund_read_private.reviewed_wiring() IS DISTINCT FROM true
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
 RETURN o;
END $$;
-- No raw IDs are visible to runtime callers. A keyed handle is specific to the
-- signed session, actor, role, source/release and exact canonical refund/order.
CREATE FUNCTION gramsetu_refund_discovery_private.page(b gramsetu_refund_discovery_private.binding,p_actor uuid,p_session text,p_role text,p_offset integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE o gramsetu_refund_read_private.binding:=gramsetu_refund_discovery_private.original_binding(b); rec record; status jsonb; result jsonb:='[]'::jsonb; h text; label text; count_seen integer:=0;
BEGIN
 IF p_actor IS NULL OR p_role NOT IN('OWNER','FINANCE_STATUS') OR p_offset NOT BETWEEN 0 AND 1000
 OR NOT EXISTS(SELECT 1 FROM neon_auth."user" u WHERE u.id=p_actor AND to_jsonb(u)->'emailVerified'='true'::jsonb AND coalesce(to_jsonb(u)->'banned','false'::jsonb) IS DISTINCT FROM 'true'::jsonb AND coalesce(to_jsonb(u)->'isAnonymous','false'::jsonb) IS DISTINCT FROM 'true'::jsonb)
 THEN RAISE EXCEPTION '0222 scope denied' USING ERRCODE='42501'; END IF;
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
  h:=encode(gramsetu_actor_crypto.hmac(convert_to('GS-REFUND-HANDLE-v1|'||b.source_sha||'|'||b.deployment_id||'|'||b.backend_binding_sha256||'|'||coalesce(b.release_id::text,'-')||'|'||coalesce(b.test_offer_scope_id::text,'-')||'|'||b.merchant_account_id::text||'|'||p_actor::text||'|'||p_session||'|'||p_role||'|'||rec.order_id::text||'|'||rec.refund_id::text,'UTF8'),b.key_material,'sha256'),'hex');
  -- Existing canonical order_number embeds customer/request UUIDs. Never emit it.
  label:='GS-REF-'||upper(substr(encode(gramsetu_actor_crypto.hmac(convert_to('GS-REFUND-ORDER-LABEL-v1|'||b.source_sha||'|'||p_actor::text||'|'||p_session||'|'||p_role||'|'||rec.order_id::text,'UTF8'),b.key_material,'sha256'),'hex'),1,12));
  result:=result||jsonb_build_array((status-'orderId'-'refundId')||jsonb_build_object('handle',h,'orderLabel',label));
 END LOOP;
 RETURN jsonb_build_object('rows',result,'nextOffset',CASE WHEN count_seen=21 AND p_offset+20<=1000 THEN p_offset+20 ELSE NULL END);
END $$;
CREATE FUNCTION gramsetu_refund_discovery_private.proof(b gramsetu_refund_discovery_private.binding,p_actor uuid,p_session text,p_role text,p_offset integer,p_handle text,p_action text,p_expiry bigint,p_mac text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE now_sec bigint:=floor(extract(epoch FROM clock_timestamp())); msg text; expected bytea;
BEGIN
 IF p_actor IS NULL OR coalesce(p_session,'')!~'^[a-f0-9]{64}$' OR coalesce(p_mac,'')!~'^[a-f0-9]{64}$' OR p_role IS NULL OR p_role NOT IN('OWNER','FINANCE_STATUS')
 OR p_offset IS NULL OR p_offset NOT BETWEEN 0 AND 1000 OR p_offset%20<>0 OR p_action NOT IN('LIST','READ') OR p_action='LIST' AND p_handle IS NOT NULL OR p_action='READ' AND coalesce(p_handle,'')!~'^[a-f0-9]{64}$'
 OR p_expiry IS NULL OR p_expiry<=now_sec OR p_expiry>now_sec+20 THEN RAISE EXCEPTION '0222 proof denied' USING ERRCODE='42501'; END IF;
 msg:='GS-REFUND-DISCOVERY-v1|'||b.deployment_id||'|'||b.project_id||'|'||b.branch_id||'|'||b.database_name||'|'||b.source_sha||'|'||b.hostname||'|'||b.backend_binding_sha256||'|'||coalesce(b.release_id::text,'-')||'|'||coalesce(b.test_offer_scope_id::text,'-')||'|'||b.mode||'|'||b.provider_account_id||'|'||b.merchant_account_id::text||'|'||b.lane||'|'||b.key_id||'|'||b.transport_review_sha256||'|'||b.role_review_sha256||'|'||b.allowlist_sha256||'|'||pg_current_xact_id()::text||'|'||pg_backend_pid()::text||'|'||p_session||'|'||p_actor::text||'|'||p_role||'|'||p_action||'|'||p_offset::text||'|'||coalesce(p_handle,'-')||'|'||p_expiry::text;
 expected:=gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),b.key_material,'sha256');
 IF gramsetu_actor_crypto.digest(expected,'sha256')<>gramsetu_actor_crypto.digest(decode(p_mac,'hex'),'sha256') THEN RAISE EXCEPTION '0222 scope denied' USING ERRCODE='42501'; END IF;
END $$;
CREATE FUNCTION gramsetu_refund_discovery_runtime.list_status(p_actor uuid,p_session text,p_role text,p_offset integer,p_expiry bigint,p_mac text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE b gramsetu_refund_discovery_private.binding:=gramsetu_refund_discovery_private.current_binding(); v jsonb;
BEGIN
 PERFORM gramsetu_refund_discovery_private.proof(b,p_actor,p_session,p_role,p_offset,NULL,'LIST',p_expiry,p_mac);
 v:=gramsetu_refund_discovery_private.page(b,p_actor,p_session,p_role,p_offset);
 RETURN jsonb_build_object('authorized',true,'userId',p_actor,'sessionSha256',p_session,'role',p_role,'action','LIST','offset',p_offset,'result',v);
END $$;
CREATE FUNCTION gramsetu_refund_discovery_runtime.read_status(p_actor uuid,p_session text,p_role text,p_offset integer,p_handle text,p_expiry bigint,p_mac text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE b gramsetu_refund_discovery_private.binding:=gramsetu_refund_discovery_private.current_binding(); v jsonb; row_value jsonb;
BEGIN
 PERFORM gramsetu_refund_discovery_private.proof(b,p_actor,p_session,p_role,p_offset,p_handle,'READ',p_expiry,p_mac);
 v:=gramsetu_refund_discovery_private.page(b,p_actor,p_session,p_role,p_offset);
 SELECT x INTO row_value FROM jsonb_array_elements(v->'rows') x WHERE x->>'handle'=p_handle;
 IF row_value IS NULL THEN RAISE EXCEPTION '0222 scope denied' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object('authorized',true,'userId',p_actor,'sessionSha256',p_session,'role',p_role,'action','READ','offset',p_offset,'result',row_value);
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA gramsetu_refund_discovery_private,gramsetu_refund_discovery_runtime FROM PUBLIC,anonymous,authenticated,gs_refund_status_discovery;
GRANT USAGE ON SCHEMA gramsetu_refund_discovery_runtime TO gs_refund_status_discovery;
GRANT EXECUTE ON FUNCTION gramsetu_refund_discovery_runtime.challenge(),gramsetu_refund_discovery_runtime.list_status(uuid,text,text,integer,bigint,text),gramsetu_refund_discovery_runtime.read_status(uuid,text,text,integer,text,bigint,text) TO gs_refund_status_discovery;
COMMIT;
