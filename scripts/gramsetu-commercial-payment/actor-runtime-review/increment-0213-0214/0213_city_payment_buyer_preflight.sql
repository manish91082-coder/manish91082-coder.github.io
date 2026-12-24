-- REVIEW ONLY 0213. Separate payment principal preflight; no provider operation,
-- money mutation, service grant, login, release, key or default activation.
-- Exact reviewed dependencies, 0205 crypto helper and 0212 closure unchanged.
BEGIN;
DO $source$ DECLARE v record; BEGIN
 IF to_regnamespace('gramsetu_payment_buyer_private') IS NOT NULL OR to_regnamespace('gramsetu_payment_buyer_runtime') IS NOT NULL THEN RAISE EXCEPTION '0213 source mismatch'; END IF;
 FOR v IN SELECT * FROM (VALUES
('marketplace.commercial_gateway_authorize(text,text,text)','70d5f74003864b836001ae36053912129abfe8bc98955f015ed8188e53a59872'),
('marketplace.commercial_order_is_current(uuid,boolean)','c4d111b093f80e5f084cb5ca969108cdebfc7d1f0d11885b978fb09dbdae173f'),
('marketplace.commercial_payment_mode_matches_database(text)','00e1a6c4c38f60605ce88ff2a62511057a117ec2cdba668e959b918b85e0003b'),
('marketplace.lock_commercial_merchant_scope_current(uuid,uuid,text,boolean)','2e1f2b1c37098c1562d5d0ea60797bb5f8b4f31891de29e051587c5f49f8dd81'),
('marketplace.city_commercial_live_launch_order_current(uuid)','dc9d714a767b1cac2622300adaf1e13f4200be0ad1d8b401202919f05b8c390f'),
('marketplace.read_city_commercial_launch_receipt_template(uuid,text)','408764511d2c79c1cddafab51fb17369a3de68af73069eeea632b4228a82e49e'),
('marketplace.lock_city_commercial_buyer_current(uuid)','4cfbbd52b3f2c33e0934d6052bebc3cf65f135c16b996df99e5369a92f87084f'),
('gramsetu_actor_private.effective_allowlist_sha(text)','907c52b8fd942f662ab69a00ea7cca64f08835f5fc3e1687bc28f5bdc18d6cb9'),
('marketplace.commercial_gateway_find_buyer_intent(uuid,uuid,text,text)','aa37a53e2e217759bce7666cf6e800f08e8c03d3286ead2121afd4e2b3683f76')
 ) AS x(sig,h) LOOP
 IF to_regprocedure(v.sig) IS NULL OR encode(sha256(convert_to(pg_get_functiondef(to_regprocedure(v.sig)),'UTF8')),'hex') IS DISTINCT FROM v.h THEN RAISE EXCEPTION '0213 canonical source drift %',v.sig; END IF;
 END LOOP;
END $source$;
CREATE ROLE gs_payment_buyer_preflight NOLOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
CREATE SCHEMA gramsetu_payment_buyer_private;
CREATE SCHEMA gramsetu_payment_buyer_runtime;
REVOKE ALL ON SCHEMA gramsetu_payment_buyer_private,gramsetu_payment_buyer_runtime FROM PUBLIC,anonymous,authenticated;
CREATE TABLE gramsetu_payment_buyer_private.binding(
 lane text PRIMARY KEY CHECK(lane='gs_payment_buyer_preflight'),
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
 allowlist_sha256 text NOT NULL CHECK(allowlist_sha256='950a532962ad0769d65557cf2992dde8b8605aa5f06f23372401659a825b1cd6'),
 reviewer_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 approver_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 valid_from timestamptz NOT NULL CHECK(isfinite(valid_from)),valid_until timestamptz NOT NULL CHECK(isfinite(valid_until)),
 revoked_at timestamptz,
 CHECK(valid_until>valid_from AND reviewer_id<>approver_id AND (revoked_at IS NULL OR revoked_at>=valid_from)),
 CHECK((mode='test' AND database_name~'^gramsetu_stock_test_[a-f0-9]{12}$' AND release_id IS NULL AND test_offer_scope_id IS NOT NULL)
 OR (mode='live' AND database_name!~*'test|synthetic|qa|sandbox|disposable' AND release_id IS NOT NULL AND test_offer_scope_id IS NULL))
);
ALTER TABLE gramsetu_payment_buyer_private.binding ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON gramsetu_payment_buyer_private.binding FROM PUBLIC,anonymous,authenticated,gs_payment_buyer_preflight;
CREATE FUNCTION gramsetu_payment_buyer_private.reviewed_wiring() RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$ SELECT false $$;
-- Runtime lane has no underlying table/sequence permissions or additional callable
-- functions; additionally checked by the native TLS connector before every use.
CREATE FUNCTION gramsetu_payment_buyer_private.current_binding() RETURNS gramsetu_payment_buyer_private.binding
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE b gramsetu_payment_buyer_private.binding; r marketplace.city_commercial_live_launch_releases;
BEGIN
 IF NOT gramsetu_payment_buyer_private.reviewed_wiring() OR session_user<>'gs_payment_buyer_preflight' THEN RAISE EXCEPTION '0213 closed' USING ERRCODE='42501'; END IF;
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
 RETURN b;
END $$;
CREATE FUNCTION gramsetu_payment_buyer_runtime.challenge() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE b gramsetu_payment_buyer_private.binding:=gramsetu_payment_buyer_private.current_binding();
BEGIN RETURN jsonb_build_object('project',b.project_id,'branch',b.branch_id,'database',b.database_name,'deploymentId',b.deployment_id,'sourceSha',b.source_sha,'hostname',b.hostname,'backendBindingSha256',b.backend_binding_sha256,'releaseId',b.release_id,'testOfferScopeId',b.test_offer_scope_id,'mode',b.mode,'accountId',b.provider_account_id,'merchantId',b.merchant_account_id,'keyId',b.key_id,'lane',b.lane,'transportReviewSha256',b.transport_review_sha256,'roleReviewSha256',b.role_review_sha256,'allowlistSha256',b.allowlist_sha256,'xid',pg_current_xact_id()::text,'pid',pg_backend_pid()); END $$;
-- Exact canonical owner & operation preflight, never reserve/claim/charge/refund.
-- Independent financial worker still runs canonical 0144/0193/0199 gates.
CREATE FUNCTION gramsetu_payment_buyer_private.order_allowed(b gramsetu_payment_buyer_private.binding,p_actor uuid,p_order uuid,p_operation text)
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
 IF b.mode='test' THEN IF c.offer_scope_id IS DISTINCT FROM b.test_offer_scope_id THEN RETURN false; END IF;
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
CREATE FUNCTION gramsetu_payment_buyer_runtime.authorize(p_actor uuid,p_session_sha text,p_order uuid,p_operation text,p_mode text,p_account text,p_expiry bigint,p_mac text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE b gramsetu_payment_buyer_private.binding:=gramsetu_payment_buyer_private.current_binding(); now_sec bigint:=floor(extract(epoch FROM clock_timestamp())); msg text; expected bytea;
BEGIN
 IF p_actor IS NULL OR p_order IS NULL OR coalesce(p_session_sha,'')!~'^[a-f0-9]{64}$' OR coalesce(p_mac,'')!~'^[a-f0-9]{64}$'
 OR p_operation IS NULL OR p_operation NOT IN('START','VERIFY','STATUS') OR p_mode IS DISTINCT FROM b.mode OR p_account IS DISTINCT FROM b.provider_account_id
 OR p_expiry IS NULL OR p_expiry<=now_sec OR p_expiry>now_sec+20 THEN RAISE EXCEPTION '0213 proof denied' USING ERRCODE='42501'; END IF;
 msg:='GS-PAYMENT-BUYER-v1|'||b.deployment_id||'|'||b.project_id||'|'||b.branch_id||'|'||b.database_name||'|'||b.source_sha||'|'||b.hostname||'|'||b.backend_binding_sha256||'|'||coalesce(b.release_id::text,'-')||'|'||coalesce(b.test_offer_scope_id::text,'-')||'|'||b.mode||'|'||b.provider_account_id||'|'||b.merchant_account_id::text||'|'||b.lane||'|'||b.key_id||'|'||b.transport_review_sha256||'|'||b.role_review_sha256||'|'||b.allowlist_sha256||'|'||pg_current_xact_id()::text||'|'||pg_backend_pid()::text||'|'||p_session_sha||'|'||p_actor::text||'|'||p_order::text||'|'||p_operation||'|'||p_expiry::text;
 expected:=gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),b.key_material,'sha256');
 IF gramsetu_actor_crypto.digest(expected,'sha256')<>gramsetu_actor_crypto.digest(decode(p_mac,'hex'),'sha256') OR gramsetu_payment_buyer_private.order_allowed(b,p_actor,p_order,p_operation) IS DISTINCT FROM true
 THEN RAISE EXCEPTION '0213 scope denied' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object('authorized',true,'provider','RAZORPAY','mode',b.mode,'accountId',b.provider_account_id,'userId',p_actor,'sessionSha256',p_session_sha,'orderId',p_order,'operation',p_operation);
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA gramsetu_payment_buyer_private,gramsetu_payment_buyer_runtime FROM PUBLIC,anonymous,authenticated,gs_payment_buyer_preflight;
GRANT USAGE ON SCHEMA gramsetu_payment_buyer_runtime TO gs_payment_buyer_preflight;
GRANT EXECUTE ON FUNCTION gramsetu_payment_buyer_runtime.challenge(),gramsetu_payment_buyer_runtime.authorize(uuid,text,uuid,text,text,text,bigint,text) TO gs_payment_buyer_preflight;
COMMIT;
