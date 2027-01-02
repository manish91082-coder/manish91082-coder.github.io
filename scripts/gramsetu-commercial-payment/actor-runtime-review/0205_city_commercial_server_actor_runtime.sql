-- REVIEW ONLY 0205: production server actor boundary, permanently closed in this revision.
-- No actor identity rewrite, no registry row/key/session, no host/role activation.
-- Existing canonical Auth/RLS and LIVE release controls remain unchanged.
-- Exact source 8d0 sibling dependencies must be re-reviewed if fingerprints differ.
BEGIN;
DO $source_guard$
DECLARE v_entry record;
BEGIN
 IF to_regprocedure('marketplace.city_commercial_live_launch_metadata_current(uuid)') IS NULL
 OR to_regprocedure('marketplace.current_auth_user_id()') IS NULL
 OR to_regnamespace('gramsetu_actor_private') IS NOT NULL OR to_regnamespace('gramsetu_actor_runtime') IS NOT NULL
 THEN RAISE EXCEPTION '0205 source/prerequisite mismatch'; END IF;
 FOR v_entry IN SELECT * FROM (VALUES ('marketplace.list_my_city_commercial_orders(integer)','325ac960464179e0895124c7cc95a80907ddf02a55e35c449d50f9ce7d794345'),
('marketplace.read_my_city_commercial_cancel(uuid)','47825b838d0337a069c80b75845a2fd9d3a9debfa16d5dad4b68be000341ea5c'),
('marketplace.read_my_city_commercial_pickup_quote(uuid,uuid,integer)','be042209b1ab049f0f33d2bea034acba1de77c7ee442f0914bf9ca05b7e8972c'),
('marketplace.request_my_city_commercial_cancel(uuid,uuid,text,boolean)','7dc753c92bddb0e0694e4b82dc2114237cd311914ad708f924dd498c53d936c6'),
('marketplace.submit_my_city_commercial_pickup(uuid,uuid,uuid,integer,jsonb,text,boolean)','f4d70e86462b54792758805ea71863ee5adb124af049a1ebde2a385614757ee0'),
('marketplace.accept_city_commercial_pickup_order(uuid,uuid,boolean)','8d021a50a83af041160de6edd28aee757f3fd4304df8656090e18c33fa33681e')) AS p(signature,definition_sha) LOOP
 IF to_regprocedure(v_entry.signature) IS NULL OR encode(sha256(convert_to(pg_get_functiondef(to_regprocedure(v_entry.signature)),'UTF8')),'hex') IS DISTINCT FROM v_entry.definition_sha
 THEN RAISE EXCEPTION '0205 canonical source drift %',v_entry.signature; END IF;
 END LOOP;
END $source_guard$;
CREATE ROLE gs_live_customer_rpc NOLOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
CREATE ROLE gs_live_seller_rpc NOLOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
CREATE ROLE gs_live_actor_proof_owner NOLOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
CREATE ROLE gs_live_actor_wrapper_owner NOLOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
CREATE SCHEMA gramsetu_actor_private;
CREATE SCHEMA gramsetu_actor_runtime;
CREATE SCHEMA gramsetu_actor_crypto;
REVOKE ALL ON SCHEMA gramsetu_actor_private,gramsetu_actor_runtime,gramsetu_actor_crypto FROM PUBLIC,anonymous,authenticated;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA gramsetu_actor_crypto;
DO $crypto_guard$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_extension e JOIN pg_namespace n ON n.oid=e.extnamespace WHERE e.extname='pgcrypto' AND n.nspname='gramsetu_actor_crypto')
 THEN RAISE EXCEPTION '0205 requires separately reviewed isolated pgcrypto schema'; END IF;
END $crypto_guard$;
-- Empty registry. No credentials in SQL. Future independently reviewed migration
-- must wire canonical actor identity and activation; this file cannot enable.
CREATE TABLE gramsetu_actor_private.binding (
 lane text PRIMARY KEY CHECK(lane IN ('gs_live_customer_rpc','gs_live_seller_rpc')),
 project_id text NOT NULL CHECK(project_id~'^[a-z0-9-]{5,100}$'),
 branch_id text NOT NULL CHECK(branch_id~'^br-[a-z0-9-]{6,100}$'),
 database_name text NOT NULL CHECK(database_name~'^[a-z][a-z0-9_-]{2,62}$' AND database_name!~*'test|synthetic|qa|sandbox|disposable'),
 deployment_id text NOT NULL CHECK(deployment_id~'^(dpl_[A-Za-z0-9]+|cfw_[a-f0-9-]{36})$'),
 release_id uuid NOT NULL REFERENCES marketplace.city_commercial_live_launch_releases(id),
 key_id text NOT NULL UNIQUE CHECK(key_id~'^[A-Za-z0-9_-]{8,64}$'),
 key_material bytea NOT NULL CHECK(octet_length(key_material)=32),
 transport_review_sha256 text NOT NULL CHECK(transport_review_sha256~'^[a-f0-9]{64}$'),
 role_review_sha256 text NOT NULL CHECK(role_review_sha256~'^[a-f0-9]{64}$'),
 allowlist_sha256 text NOT NULL CHECK(allowlist_sha256~'^[a-f0-9]{64}$'),
 valid_from timestamptz NOT NULL CHECK(isfinite(valid_from)),valid_until timestamptz NOT NULL CHECK(isfinite(valid_until)),
 revoked_at timestamptz,CHECK(valid_until>valid_from),CHECK(revoked_at IS NULL OR revoked_at>=valid_from)
);
REVOKE ALL ON gramsetu_actor_private.binding FROM PUBLIC,anonymous,authenticated;
-- Deliberately immutable false in this phase. Key injection does NOT activate.
CREATE FUNCTION gramsetu_actor_private.reviewed_actor_wiring() RETURNS boolean
 LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $fn$ SELECT false $fn$;
-- These narrow existing-owner functions do not return release internals.
CREATE FUNCTION gramsetu_actor_private.release_current(p_release uuid,p_project text,p_branch text,p_db text,p_deployment text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,marketplace,pg_temp AS $fn$
BEGIN
 RETURN EXISTS(SELECT 1 FROM marketplace.city_commercial_live_launch_releases r WHERE r.id=p_release AND r.neon_project_id=p_project AND r.neon_branch_id=p_branch
 AND r.database_name=p_db AND r.deployment_id=p_deployment AND r.mode='live' AND r.service='PICKUP' AND r.payment_method='ONLINE')
 AND marketplace.city_commercial_live_launch_metadata_current(p_release);
END $fn$;
CREATE FUNCTION gramsetu_actor_private.resource_current(p_release uuid,p_kind text,p_resource uuid,p_new boolean) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,marketplace,pg_temp AS $fn$
BEGIN
 IF p_new IS NULL THEN RETURN false; END IF;
 IF p_kind='scoped_list' THEN RETURN p_resource IS NULL; END IF;
 IF p_kind='offer' THEN RETURN p_resource IS NOT NULL AND EXISTS(SELECT 1 FROM marketplace.city_commercial_live_launch_offer_scopes s WHERE s.release_id=p_release AND s.offer_scope_id=p_resource) AND marketplace.city_commercial_live_launch_scope_current(p_resource,p_new,NULL,NULL); END IF;
 IF p_kind='order' THEN RETURN p_resource IS NOT NULL AND EXISTS(SELECT 1 FROM marketplace.city_commercial_live_launch_orders o WHERE o.release_id=p_release AND o.order_id=p_resource) AND marketplace.city_commercial_live_launch_order_current(p_resource); END IF;
 RETURN false;
END $fn$;
-- Post-submit confirmation MUST NOT re-apply new-order quota; canonical
-- insertion atomically consumes it. Verify returned order belongs to exact
-- release+offer+buyer and existing canonical order eligibility instead.
CREATE FUNCTION gramsetu_actor_private.submitted_order_current(p_release uuid,p_order uuid,p_scope uuid,p_actor uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,marketplace,pg_temp AS $fn$
BEGIN
 RETURN EXISTS(SELECT 1 FROM marketplace.city_commercial_live_launch_orders lo
 JOIN marketplace.city_commercial_checkout_orders c ON c.order_id=lo.order_id AND c.offer_scope_id=lo.offer_scope_id AND c.mode='live'
 JOIN marketplace.orders o ON o.id=c.order_id AND o.customer_profile_id=c.customer_profile_id
 JOIN marketplace.customer_profiles b ON b.id=o.customer_profile_id AND b.user_id=p_actor
 WHERE lo.release_id=p_release AND lo.order_id=p_order AND lo.offer_scope_id=p_scope)
 AND marketplace.city_commercial_live_launch_order_current(p_order);
END $fn$;
-- The canonical customer list may include historical releases; filter by the
-- bound exact live release within DB, before any response reaches runtime.
CREATE FUNCTION gramsetu_actor_private.filter_order_list(p_release uuid,p_actor uuid,p_rows jsonb,p_limit integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,marketplace,pg_temp AS $fn$
DECLARE v_out jsonb;
BEGIN
 IF jsonb_typeof(p_rows) IS DISTINCT FROM 'array' OR p_limit NOT BETWEEN 1 AND 50 OR jsonb_array_length(p_rows)>p_limit
 THEN RAISE EXCEPTION '0205 list result denied' USING ERRCODE='42501'; END IF;
 SELECT coalesce(jsonb_agg(e.value ORDER BY e.ord),'[]'::jsonb) INTO v_out
 FROM jsonb_array_elements(p_rows) WITH ORDINALITY e(value,ord)
 JOIN marketplace.city_commercial_live_launch_orders lo ON lo.release_id=p_release AND lo.order_id::text=e.value->>'order_id'
 JOIN marketplace.orders o ON o.id=lo.order_id JOIN marketplace.customer_profiles b ON b.id=o.customer_profile_id AND b.user_id=p_actor
 WHERE e.value->>'mode'='live';
 RETURN v_out;
END $fn$;
-- Effective exact lane ACL fingerprint checked against registry/host signed pin.
-- Do not hide unexpected application schemas behind broad pg_% wildcard.
CREATE FUNCTION gramsetu_actor_private.effective_allowlist_sha(p_lane text) RETURNS text
LANGUAGE sql SECURITY DEFINER STABLE SET search_path=pg_catalog,pg_temp AS $fn$
 SELECT encode(sha256(convert_to('['||coalesce(string_agg(to_jsonb(s.sig)::text,',' ORDER BY s.sig COLLATE "C"),'')||']','UTF8')),'hex')
 FROM (SELECT pr.oid::regprocedure::text AS sig FROM pg_proc pr JOIN pg_namespace ns ON ns.oid=pr.pronamespace
 WHERE ns.nspname NOT IN ('pg_catalog','information_schema','pg_toast') AND ns.nspname !~ '^pg_(toast_)?temp_[0-9]+$'
 AND has_schema_privilege(p_lane,ns.oid,'USAGE') AND has_function_privilege(p_lane,pr.oid,'EXECUTE')) s
$fn$;
CREATE FUNCTION gramsetu_actor_private.current_binding() RETURNS gramsetu_actor_private.binding
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE v_binding gramsetu_actor_private.binding;
BEGIN
 IF NOT gramsetu_actor_private.reviewed_actor_wiring() OR session_user NOT IN ('gs_live_customer_rpc','gs_live_seller_rpc')
 OR current_database()~*'test|synthetic|qa|sandbox|disposable' THEN RAISE EXCEPTION '0205 actor wiring closed' USING ERRCODE='42501'; END IF;
 SELECT * INTO STRICT v_binding FROM gramsetu_actor_private.binding WHERE lane=session_user FOR SHARE;
 IF v_binding.database_name<>current_database() OR v_binding.revoked_at IS NOT NULL OR v_binding.valid_from>clock_timestamp()
 OR v_binding.valid_until<=clock_timestamp() OR v_binding.allowlist_sha256 IS DISTINCT FROM gramsetu_actor_private.effective_allowlist_sha(v_binding.lane) OR NOT gramsetu_actor_private.release_current(v_binding.release_id,v_binding.project_id,v_binding.branch_id,v_binding.database_name,v_binding.deployment_id)
 THEN RAISE EXCEPTION '0205 release/key denied' USING ERRCODE='42501'; END IF;
 RETURN v_binding;
END $fn$;
CREATE FUNCTION gramsetu_actor_runtime.challenge() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE b gramsetu_actor_private.binding:=gramsetu_actor_private.current_binding();
BEGIN RETURN jsonb_build_object('project',b.project_id,'branch',b.branch_id,'database',b.database_name,'deployment_id',b.deployment_id,'release_id',b.release_id,'key_id',b.key_id,'lane',b.lane,'transport_review_sha256',b.transport_review_sha256,'role_review_sha256',b.role_review_sha256,'allowlist_sha256',b.allowlist_sha256,'xid',pg_current_xact_id()::text,'pid',pg_backend_pid());END $fn$;
CREATE FUNCTION gramsetu_actor_private.canonical_arg(v jsonb,d integer DEFAULT 0) RETURNS text
LANGUAGE plpgsql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE typ text:=jsonb_typeof(v); out text; kv record; n numeric;
BEGIN
 IF v IS NULL OR d>8 OR octet_length(v::text)>16384 THEN RAISE EXCEPTION 'argument denied' USING ERRCODE='42501'; END IF;
 IF typ='string' AND octet_length(v #>> '{}')>8192 THEN RAISE EXCEPTION 'string denied' USING ERRCODE='42501'; END IF; IF typ IN ('boolean','null','string') THEN RETURN v::text; END IF;
 IF typ='number' THEN n:=(v::text)::numeric;IF n<>trunc(n) OR n<-9007199254740991 OR n>9007199254740991 THEN RAISE EXCEPTION 'number denied' USING ERRCODE='42501';END IF;RETURN trunc(n)::text;END IF;
 IF typ='array' THEN
  IF jsonb_array_length(v)>100 THEN RAISE EXCEPTION 'array denied' USING ERRCODE='42501';END IF;
  SELECT '['||coalesce(string_agg(gramsetu_actor_private.canonical_arg(e.value,d+1),',' ORDER BY e.ord),'')||']' INTO out FROM jsonb_array_elements(v) WITH ORDINALITY e(value,ord);RETURN out;
 END IF;
 IF typ='object' THEN
  IF (SELECT count(*) FROM jsonb_object_keys(v))>80 THEN RAISE EXCEPTION 'object denied' USING ERRCODE='42501';END IF;
  out:='{';
  FOR kv IN SELECT e.key,e.value FROM jsonb_each(v) e ORDER BY e.key COLLATE "C" LOOP
   IF kv.key!~'^[A-Za-z_][A-Za-z0-9_]{0,79}$' OR kv.key IN ('__proto__','constructor','prototype') THEN RAISE EXCEPTION 'key denied' USING ERRCODE='42501';END IF;
   IF out<>'{' THEN out:=out||',';END IF;
   out:=out||to_jsonb(kv.key)::text||':'||gramsetu_actor_private.canonical_arg(kv.value,d+1);
  END LOOP;RETURN out||'}';
 END IF;
 RAISE EXCEPTION 'argument denied' USING ERRCODE='42501';
END $fn$;
CREATE FUNCTION gramsetu_actor_private.verify_bound(p_route text DEFAULT NULL,p_kind text DEFAULT NULL,p_resource uuid DEFAULT NULL,p_args jsonb DEFAULT NULL) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE b gramsetu_actor_private.binding:=gramsetu_actor_private.current_binding(); actor text; sid text; route text; kind text; resource text; arg_hash text; expiry text; proof text; expected bytea; msg text; now_sec bigint;
BEGIN
 actor:=current_setting('gramsetu.live_actor',true);sid:=current_setting('gramsetu.live_session_sha',true);route:=current_setting('gramsetu.live_route',true);
 kind:=current_setting('gramsetu.live_resource_kind',true);resource:=current_setting('gramsetu.live_resource',true);arg_hash:=current_setting('gramsetu.live_args_sha',true);
 expiry:=current_setting('gramsetu.live_expiry',true);proof:=current_setting('gramsetu.live_proof',true);
 IF actor IS NULL OR actor!~'^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' OR sid IS NULL OR sid!~'^[a-f0-9]{64}$'
 OR route IS NULL OR NOT ((b.lane='gs_live_customer_rpc' AND ((route='list_my_city_commercial_orders' AND kind='scoped_list' AND resource='-')
 OR (route IN('read_my_city_commercial_pickup_quote','submit_my_city_commercial_pickup') AND kind='offer')
 OR (route IN('read_my_city_commercial_cancel','request_my_city_commercial_cancel') AND kind='order')))
 OR (b.lane='gs_live_seller_rpc' AND route='accept_city_commercial_pickup_order' AND kind='order'))
 OR kind IS NULL OR resource IS NULL OR (kind<>'scoped_list' AND resource!~'^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$')
 OR arg_hash IS NULL OR arg_hash!~'^[a-f0-9]{64}$' OR expiry IS NULL OR expiry!~'^[0-9]{10}$' OR proof IS NULL OR proof!~'^[a-f0-9]{64}$'
 THEN RAISE EXCEPTION '0205 proof required' USING ERRCODE='42501'; END IF;
 now_sec:=floor(extract(epoch FROM clock_timestamp()));IF expiry::bigint<=now_sec OR expiry::bigint>now_sec+20 THEN RAISE EXCEPTION '0205 proof expiry' USING ERRCODE='42501';END IF;
 msg:='GS-LIVE-ACTOR-v2|'||b.deployment_id||'|'||b.project_id||'|'||b.branch_id||'|'||b.database_name||'|'||b.release_id::text||'|'||b.lane||'|'||b.key_id||'|'||b.transport_review_sha256||'|'||b.role_review_sha256||'|'||b.allowlist_sha256||'|'||pg_current_xact_id()::text||'|'||pg_backend_pid()::text||'|'||sid||'|'||actor||'|'||route||'|'||kind||'|'||resource||'|'||arg_hash||'|'||expiry;
 expected:=gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),b.key_material,'sha256');
 IF gramsetu_actor_crypto.digest(expected,'sha256')<>gramsetu_actor_crypto.digest(decode(proof,'hex'),'sha256') THEN RAISE EXCEPTION '0205 MAC denied' USING ERRCODE='42501';END IF;
 IF p_route IS NOT NULL AND (jsonb_typeof(p_args) IS DISTINCT FROM 'object' OR octet_length(gramsetu_actor_private.canonical_arg(p_args))>16384 OR route IS DISTINCT FROM p_route OR kind IS DISTINCT FROM p_kind OR resource IS DISTINCT FROM coalesce(p_resource::text,'-')
    OR arg_hash IS DISTINCT FROM encode(sha256(convert_to(gramsetu_actor_private.canonical_arg(p_args),'UTF8')),'hex'))
 THEN RAISE EXCEPTION '0205 route/args denied' USING ERRCODE='42501';END IF;
 IF NOT gramsetu_actor_private.resource_current(b.release_id,kind,nullif(resource,'-')::uuid,p_route IS NOT NULL AND kind='offer') THEN RAISE EXCEPTION '0205 resource outside release' USING ERRCODE='42501'; END IF;
 RETURN actor::uuid;
END $fn$;
CREATE FUNCTION gramsetu_actor_runtime.bind_actor(p_actor uuid,p_sid text,p_route text,p_kind text,p_resource uuid,p_args_sha text,p_expiry bigint,p_proof text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
BEGIN
 IF NOT gramsetu_actor_private.reviewed_actor_wiring() OR coalesce(current_setting('gramsetu.live_proof',true),'')<>'' THEN RAISE EXCEPTION '0205 bind closed' USING ERRCODE='42501';END IF;
 PERFORM set_config('gramsetu.live_actor',p_actor::text,true),set_config('gramsetu.live_session_sha',p_sid,true),set_config('gramsetu.live_route',p_route,true),set_config('gramsetu.live_resource_kind',p_kind,true),set_config('gramsetu.live_resource',coalesce(p_resource::text,'-'),true),set_config('gramsetu.live_args_sha',p_args_sha,true),set_config('gramsetu.live_expiry',p_expiry::text,true),set_config('gramsetu.live_proof',p_proof,true);
 RETURN gramsetu_actor_private.verify_bound();
END $fn$;
CREATE FUNCTION gramsetu_actor_runtime.confirm_actor() RETURNS uuid LANGUAGE sql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$ SELECT gramsetu_actor_private.verify_bound() $fn$;
CREATE FUNCTION gramsetu_actor_private.bound_release() RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
BEGIN PERFORM gramsetu_actor_private.verify_bound(); RETURN (gramsetu_actor_private.current_binding()).release_id; END $fn$;
CREATE FUNCTION gramsetu_actor_runtime.list_my_city_commercial_orders(p_limit integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE v_actor uuid:=gramsetu_actor_private.verify_bound('list_my_city_commercial_orders','scoped_list',NULL::uuid,jsonb_build_object('p_limit',p_limit));
BEGIN
 -- Even if future registry/closure were misconfigured, unchanged canonical
 -- identity must agree with provider-verified actor before a business call.
 IF marketplace.current_auth_user_id() IS DISTINCT FROM v_actor THEN RAISE EXCEPTION '0205 canonical actor wiring not reviewed' USING ERRCODE='42501'; END IF;
 IF p_limit NOT BETWEEN 1 AND 50 THEN RAISE EXCEPTION '0205 limit denied' USING ERRCODE='42501';END IF;
 RETURN gramsetu_actor_private.filter_order_list(gramsetu_actor_private.bound_release(),v_actor,marketplace.list_my_city_commercial_orders(p_limit),p_limit);
END $fn$;
CREATE FUNCTION gramsetu_actor_runtime.read_my_city_commercial_pickup_quote(p_scope uuid,p_slot uuid,p_quantity integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE v_actor uuid:=gramsetu_actor_private.verify_bound('read_my_city_commercial_pickup_quote','offer',p_scope,jsonb_build_object('p_scope',p_scope,'p_slot',p_slot,'p_quantity',p_quantity));
BEGIN
 -- Even if future registry/closure were misconfigured, unchanged canonical
 -- identity must agree with provider-verified actor before a business call.
 IF marketplace.current_auth_user_id() IS DISTINCT FROM v_actor THEN RAISE EXCEPTION '0205 canonical actor wiring not reviewed' USING ERRCODE='42501'; END IF;
 IF p_quantity NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION '0205 quantity denied' USING ERRCODE='42501';END IF;
 RETURN marketplace.read_my_city_commercial_pickup_quote(p_scope,p_slot,p_quantity);
END $fn$;
CREATE FUNCTION gramsetu_actor_runtime.submit_my_city_commercial_pickup(p_request_id uuid,p_scope uuid,p_slot uuid,p_quantity integer,p_reviewed_quote jsonb,p_proof_sha256 text,p_confirmed boolean) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE v_actor uuid:=gramsetu_actor_private.verify_bound('submit_my_city_commercial_pickup','offer',p_scope,jsonb_build_object('p_request_id',p_request_id,'p_scope',p_scope,'p_slot',p_slot,'p_quantity',p_quantity,'p_reviewed_quote',p_reviewed_quote,'p_proof_sha256',p_proof_sha256,'p_confirmed',p_confirmed)); v_order uuid;
BEGIN
 -- Even if future registry/closure were misconfigured, unchanged canonical
 -- identity must agree with provider-verified actor before a business call.
 IF marketplace.current_auth_user_id() IS DISTINCT FROM v_actor THEN RAISE EXCEPTION '0205 canonical actor wiring not reviewed' USING ERRCODE='42501'; END IF;
 IF p_confirmed IS DISTINCT FROM true OR p_quantity NOT BETWEEN 1 AND 100 OR p_reviewed_quote->>'mode' IS DISTINCT FROM 'live' THEN RAISE EXCEPTION '0205 live quote required' USING ERRCODE='42501';END IF;
 v_order:=marketplace.submit_my_city_commercial_pickup(p_request_id,p_scope,p_slot,p_quantity,p_reviewed_quote,p_proof_sha256,p_confirmed);
 IF NOT gramsetu_actor_private.submitted_order_current(gramsetu_actor_private.bound_release(),v_order,p_scope,v_actor) THEN RAISE EXCEPTION '0205 submitted order scope denied' USING ERRCODE='42501';END IF;
 RETURN v_order;
END $fn$;
CREATE FUNCTION gramsetu_actor_runtime.accept_city_commercial_pickup_order(p_order_id uuid,p_request_id uuid,p_confirmed boolean) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE v_actor uuid:=gramsetu_actor_private.verify_bound('accept_city_commercial_pickup_order','order',p_order_id,jsonb_build_object('p_order_id',p_order_id,'p_request_id',p_request_id,'p_confirmed',p_confirmed));
BEGIN
 -- Even if future registry/closure were misconfigured, unchanged canonical
 -- identity must agree with provider-verified actor before a business call.
 IF marketplace.current_auth_user_id() IS DISTINCT FROM v_actor THEN RAISE EXCEPTION '0205 canonical actor wiring not reviewed' USING ERRCODE='42501'; END IF;
 IF p_confirmed IS DISTINCT FROM true THEN RAISE EXCEPTION '0205 confirmation required' USING ERRCODE='42501';END IF;
 RETURN marketplace.accept_city_commercial_pickup_order(p_order_id,p_request_id,p_confirmed);
END $fn$;
CREATE FUNCTION gramsetu_actor_runtime.read_my_city_commercial_cancel(p_order uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE v_actor uuid:=gramsetu_actor_private.verify_bound('read_my_city_commercial_cancel','order',p_order,jsonb_build_object('p_order',p_order));
BEGIN
 -- Even if future registry/closure were misconfigured, unchanged canonical
 -- identity must agree with provider-verified actor before a business call.
 IF marketplace.current_auth_user_id() IS DISTINCT FROM v_actor THEN RAISE EXCEPTION '0205 canonical actor wiring not reviewed' USING ERRCODE='42501'; END IF;
 
 RETURN marketplace.read_my_city_commercial_cancel(p_order);
END $fn$;
CREATE FUNCTION gramsetu_actor_runtime.request_my_city_commercial_cancel(p_order uuid,p_request uuid,p_reason text,p_confirmed boolean) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE v_actor uuid:=gramsetu_actor_private.verify_bound('request_my_city_commercial_cancel','order',p_order,jsonb_build_object('p_order',p_order,'p_request',p_request,'p_reason',p_reason,'p_confirmed',p_confirmed));
BEGIN
 -- Even if future registry/closure were misconfigured, unchanged canonical
 -- identity must agree with provider-verified actor before a business call.
 IF marketplace.current_auth_user_id() IS DISTINCT FROM v_actor THEN RAISE EXCEPTION '0205 canonical actor wiring not reviewed' USING ERRCODE='42501'; END IF;
 IF p_confirmed IS DISTINCT FROM true OR p_reason NOT IN ('CHANGED_MIND','DUPLICATE_ORDER','OTHER') THEN RAISE EXCEPTION '0205 confirmation required' USING ERRCODE='42501';END IF;
 RETURN marketplace.request_my_city_commercial_cancel(p_order,p_request,p_reason,p_confirmed);
END $fn$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA gramsetu_actor_private,gramsetu_actor_runtime FROM PUBLIC,anonymous,authenticated;
-- Migration operator must be authorized to assign distinct NOLOGIN owners;
-- if provider forbids owner transfer, entire transaction fails, no owner bypass.
GRANT USAGE,CREATE ON SCHEMA gramsetu_actor_private,gramsetu_actor_runtime TO gs_live_actor_proof_owner;
GRANT USAGE ON SCHEMA gramsetu_actor_crypto TO gs_live_actor_proof_owner;
GRANT USAGE,CREATE ON SCHEMA gramsetu_actor_runtime TO gs_live_actor_wrapper_owner;
GRANT USAGE ON SCHEMA gramsetu_actor_private,marketplace TO gs_live_actor_wrapper_owner;
ALTER TABLE gramsetu_actor_private.binding OWNER TO gs_live_actor_proof_owner;
GRANT EXECUTE ON FUNCTION gramsetu_actor_private.reviewed_actor_wiring(),gramsetu_actor_private.release_current(uuid,text,text,text,text),gramsetu_actor_private.resource_current(uuid,text,uuid,boolean) TO gs_live_actor_proof_owner;
GRANT EXECUTE ON FUNCTION gramsetu_actor_private.verify_bound(text,text,uuid,jsonb),gramsetu_actor_private.bound_release(),gramsetu_actor_private.filter_order_list(uuid,uuid,jsonb,integer),gramsetu_actor_private.submitted_order_current(uuid,uuid,uuid,uuid) TO gs_live_actor_wrapper_owner;
GRANT EXECUTE ON FUNCTION marketplace.current_auth_user_id(),marketplace.list_my_city_commercial_orders(integer),marketplace.read_my_city_commercial_cancel(uuid),marketplace.read_my_city_commercial_pickup_quote(uuid,uuid,integer),marketplace.request_my_city_commercial_cancel(uuid,uuid,text,boolean),marketplace.submit_my_city_commercial_pickup(uuid,uuid,uuid,integer,jsonb,text,boolean),marketplace.accept_city_commercial_pickup_order(uuid,uuid,boolean) TO gs_live_actor_wrapper_owner;
ALTER FUNCTION gramsetu_actor_private.effective_allowlist_sha(text) OWNER TO gs_live_actor_proof_owner;
ALTER FUNCTION gramsetu_actor_private.canonical_arg(jsonb,integer) OWNER TO gs_live_actor_proof_owner;
ALTER FUNCTION gramsetu_actor_private.current_binding() OWNER TO gs_live_actor_proof_owner;
ALTER FUNCTION gramsetu_actor_private.verify_bound(text,text,uuid,jsonb) OWNER TO gs_live_actor_proof_owner;
ALTER FUNCTION gramsetu_actor_private.bound_release() OWNER TO gs_live_actor_proof_owner;
ALTER FUNCTION gramsetu_actor_runtime.challenge() OWNER TO gs_live_actor_proof_owner;
ALTER FUNCTION gramsetu_actor_runtime.bind_actor(uuid,text,text,text,uuid,text,bigint,text) OWNER TO gs_live_actor_proof_owner;
ALTER FUNCTION gramsetu_actor_runtime.confirm_actor() OWNER TO gs_live_actor_proof_owner;
ALTER FUNCTION gramsetu_actor_runtime.list_my_city_commercial_orders(integer) OWNER TO gs_live_actor_wrapper_owner;
ALTER FUNCTION gramsetu_actor_runtime.read_my_city_commercial_cancel(uuid) OWNER TO gs_live_actor_wrapper_owner;
ALTER FUNCTION gramsetu_actor_runtime.read_my_city_commercial_pickup_quote(uuid,uuid,integer) OWNER TO gs_live_actor_wrapper_owner;
ALTER FUNCTION gramsetu_actor_runtime.request_my_city_commercial_cancel(uuid,uuid,text,boolean) OWNER TO gs_live_actor_wrapper_owner;
ALTER FUNCTION gramsetu_actor_runtime.submit_my_city_commercial_pickup(uuid,uuid,uuid,integer,jsonb,text,boolean) OWNER TO gs_live_actor_wrapper_owner;
ALTER FUNCTION gramsetu_actor_runtime.accept_city_commercial_pickup_order(uuid,uuid,boolean) OWNER TO gs_live_actor_wrapper_owner;

REVOKE CREATE ON SCHEMA gramsetu_actor_private,gramsetu_actor_runtime FROM gs_live_actor_proof_owner;
REVOKE CREATE ON SCHEMA gramsetu_actor_runtime FROM gs_live_actor_wrapper_owner;
GRANT USAGE ON SCHEMA gramsetu_actor_runtime TO gs_live_customer_rpc,gs_live_seller_rpc;
GRANT EXECUTE ON FUNCTION gramsetu_actor_runtime.challenge(),gramsetu_actor_runtime.bind_actor(uuid,text,text,text,uuid,text,bigint,text),gramsetu_actor_runtime.confirm_actor() TO gs_live_customer_rpc,gs_live_seller_rpc;
GRANT EXECUTE ON FUNCTION gramsetu_actor_runtime.list_my_city_commercial_orders(integer),gramsetu_actor_runtime.read_my_city_commercial_cancel(uuid),gramsetu_actor_runtime.read_my_city_commercial_pickup_quote(uuid,uuid,integer),gramsetu_actor_runtime.request_my_city_commercial_cancel(uuid,uuid,text,boolean),gramsetu_actor_runtime.submit_my_city_commercial_pickup(uuid,uuid,uuid,integer,jsonb,text,boolean) TO gs_live_customer_rpc;
GRANT EXECUTE ON FUNCTION gramsetu_actor_runtime.accept_city_commercial_pickup_order(uuid,uuid,boolean) TO gs_live_seller_rpc;
-- Counter lane absent in this minimal tranche; independently reviewed later.
-- Runtime roles receive no DB table/sequence/schema CREATE or underlying RPC.
DO $acl$
DECLARE v_role text;
BEGIN
 FOREACH v_role IN ARRAY ARRAY['gs_live_customer_rpc','gs_live_seller_rpc'] LOOP
 IF has_database_privilege(v_role,current_database(),'CREATE') OR has_schema_privilege(v_role,'marketplace','USAGE')
 OR has_schema_privilege(v_role,'gramsetu_actor_private','USAGE')
 OR EXISTS(SELECT 1 FROM pg_namespace ns WHERE ns.nspname !~ '^pg_(toast_)?temp_[0-9]+$' AND has_schema_privilege(v_role,ns.oid,'CREATE'))
 OR EXISTS(SELECT 1 FROM pg_class rel JOIN pg_namespace ns ON ns.oid=rel.relnamespace WHERE (ns.nspname NOT IN ('pg_catalog','information_schema','pg_toast') AND ns.nspname !~ '^pg_(toast_)?temp_[0-9]+$')
  AND ((rel.relkind IN ('r','p','v','m','f') AND (has_table_privilege(v_role,rel.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') OR has_any_column_privilege(v_role,rel.oid,'SELECT,INSERT,UPDATE,REFERENCES')))
  OR (CASE WHEN rel.relkind='S' THEN has_sequence_privilege(v_role,rel.oid,'SELECT,UPDATE,USAGE') ELSE false END)))
 OR EXISTS(SELECT 1 FROM pg_roles r WHERE r.rolname=v_role AND (r.rolcanlogin OR r.rolinherit OR r.rolsuper OR r.rolbypassrls OR r.rolcreatedb OR r.rolcreaterole OR r.rolreplication))
 OR EXISTS(SELECT 1 FROM pg_auth_members m JOIN pg_roles r ON r.oid=m.member WHERE r.rolname=v_role)
 THEN RAISE EXCEPTION '0205 unexpected runtime privilege %',v_role; END IF;
 END LOOP;
 IF gramsetu_actor_private.reviewed_actor_wiring() OR EXISTS(SELECT 1 FROM gramsetu_actor_private.binding)
 THEN RAISE EXCEPTION '0205 must remain default closed'; END IF;
END $acl$;
COMMIT;
