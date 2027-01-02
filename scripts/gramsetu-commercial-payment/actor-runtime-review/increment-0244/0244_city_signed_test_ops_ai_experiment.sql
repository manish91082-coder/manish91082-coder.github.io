-- 0244: signed TEST independently assigned offline synthetic model experiment metadata.
-- Never reads generic audit_events/order_events, raw metadata, or global rows.
BEGIN;
DO $pin$ BEGIN
 IF EXISTS(SELECT 1 FROM gramsetu_test_private.profiles) OR gramsetu_actor_private.reviewed_actor_wiring() OR gramsetu_ops_private.reviewed_wiring() OR gramsetu_actor_private.live_core_cutover_enabled() THEN RAISE EXCEPTION '0244 closed baseline required';END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid='gramsetu_test_private.profile_current(text)'::regprocedure AND encode(sha256(convert_to(pg_get_functiondef(p.oid),'UTF8')),'hex')='be67bf71519ade61e2170ff169155abeff27588e87be1c9a335f93c32db2aece' AND p.proacl::text='{postgres=X/postgres,gs_ops_proof_owner=X/postgres,gs_live_actor_proof_owner=X/postgres,gs_live_actor_wrapper_owner=X/postgres,gs_test_ops_grant_issuer_owner=X/postgres}' AND pg_get_userbyid(p.proowner)='postgres') THEN RAISE EXCEPTION '0244 exact 0243 preceding profile drift';END IF;
END $pin$;
CREATE ROLE gs_test_ops_ai_read NOLOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS;
CREATE SCHEMA gramsetu_ops_ai_private; CREATE SCHEMA gramsetu_ops_ai_runtime;
REVOKE ALL ON SCHEMA gramsetu_ops_ai_private,gramsetu_ops_ai_runtime FROM PUBLIC,anonymous,authenticated;
CREATE TABLE gramsetu_ops_ai_private.keys(profile_id uuid PRIMARY KEY REFERENCES gramsetu_test_private.profiles(id),key_material bytea NOT NULL CHECK(octet_length(key_material)=32));
CREATE TABLE gramsetu_ops_ai_private.artifacts(artifact_sha256 text PRIMARY KEY CHECK(artifact_sha256='b6c224df7b1401798b5a63f6cfe876a96c6918c8fe8fcecf5aef14b7aaafed30'),artifact_bytes bytea NOT NULL CHECK(octet_length(artifact_bytes) BETWEEN 1 AND 8192),CHECK(encode(sha256(artifact_bytes),'hex')=artifact_sha256));
CREATE TABLE gramsetu_ops_ai_private.assignments(
 id uuid PRIMARY KEY,profile_id uuid NOT NULL REFERENCES gramsetu_test_private.profiles(id),actor_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 order_id uuid NOT NULL REFERENCES marketplace.city_commercial_checkout_orders(order_id),
 offer_scope_id uuid NOT NULL REFERENCES marketplace.city_commercial_offer_scopes(id),pickup_slot_id uuid NOT NULL REFERENCES marketplace.assisted_pickup_slots(id),merchant_id uuid NOT NULL REFERENCES marketplace.commercial_merchant_accounts(id),
 reviewer_id uuid NOT NULL REFERENCES neon_auth."user"(id),approver_id uuid NOT NULL REFERENCES neon_auth."user"(id),evidence_sha256 text NOT NULL CHECK(evidence_sha256~'^[a-f0-9]{64}$'),
 artifact_sha256 text NOT NULL REFERENCES gramsetu_ops_ai_private.artifacts(artifact_sha256),
 valid_from timestamptz NOT NULL CHECK(isfinite(valid_from)),valid_until timestamptz NOT NULL CHECK(isfinite(valid_until)),
 CHECK(valid_until>valid_from AND valid_until<=valid_from+interval '1 day'),
 CHECK(actor_id<>reviewer_id AND actor_id<>approver_id AND reviewer_id<>approver_id),UNIQUE(profile_id,actor_id));
CREATE TABLE gramsetu_ops_ai_private.revocations(assignment_id uuid PRIMARY KEY REFERENCES gramsetu_ops_ai_private.assignments(id),revoked_at timestamptz NOT NULL DEFAULT clock_timestamp());
DO $$ DECLARE n text;BEGIN FOREACH n IN ARRAY ARRAY['keys','artifacts','assignments','revocations'] LOOP
 EXECUTE format('ALTER TABLE gramsetu_ops_ai_private.%I ENABLE ROW LEVEL SECURITY',n);
 EXECUTE format('REVOKE ALL ON gramsetu_ops_ai_private.%I FROM PUBLIC,anonymous,authenticated,gs_test_ops_ai_read',n);
 EXECUTE format('CREATE TRIGGER ops_ai_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON gramsetu_ops_ai_private.%I FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_checkout_rewrite()',n);
 END LOOP;END $$;
CREATE FUNCTION gramsetu_ops_ai_private.lock_revocation() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
BEGIN PERFORM 1 FROM gramsetu_ops_ai_private.assignments WHERE id=NEW.assignment_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION '0244 missing assignment';END IF;RETURN NEW;END $$;
CREATE TRIGGER ops_ai_revocation_lock BEFORE INSERT ON gramsetu_ops_ai_private.revocations FOR EACH ROW EXECUTE FUNCTION gramsetu_ops_ai_private.lock_revocation();
CREATE OR REPLACE FUNCTION gramsetu_test_private.profile_current(p_lane text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE p gramsetu_test_private.profiles; t gramsetu_test_private.authority_keys; a gramsetu_test_private.authority_keys;
 m jsonb; lane jsonb; now_s bigint:=floor(extract(epoch FROM clock_timestamp())); h text; msg text;
BEGIN
 IF p_lane IS NULL OR p_lane NOT IN('gs_live_customer_rpc','gs_live_seller_rpc','gs_ops_applicant_rpc','gs_ops_verifier_rpc','gs_ops_activator_rpc','gs_ops_catalogue_seller_rpc','gs_ops_catalogue_producer_rpc','gs_ops_catalogue_verifier_rpc','gs_ops_catalogue_publish_rpc','gs_ops_source_receive_rpc','gs_ops_source_inspect_rpc','gs_ops_custody_dispatch_rpc','gs_ops_custody_receive_rpc','gs_ops_aftercare_buyer_rpc','gs_ops_aftercare_seller_rpc','gs_ops_aftercare_counter_rpc','gs_ops_aftercare_support_rpc','gs_ops_aftercare_assign_rpc','gs_ops_packet_issuer','gs_payment_buyer_preflight','gs_refund_status_read','gs_refund_status_discovery','gs_public_collection_rpc','gs_test_commercial_statement_read','gs_test_ops_grant_issuer','gs_test_commercial_offer_preview','gs_test_saved_address_read','gs_test_commercial_ops_health','gs_test_wishlist','gs_test_commercial_ops_work_read','gs_test_media_review','gs_test_ops_audit_read','gs_test_training_assessment','gs_test_ops_system_read','gs_test_ops_ai_read') OR current_database()!~'^gramsetu_stock_test_[a-f0-9]{12}$' OR current_setting('transaction_isolation',true) IS DISTINCT FROM 'read committed'
 OR gramsetu_actor_private.reviewed_actor_wiring() OR gramsetu_ops_private.reviewed_wiring() OR gramsetu_actor_private.live_core_cutover_enabled()
 OR EXISTS(SELECT 1 FROM marketplace.city_commercial_live_launch_releases WHERE mode='live') THEN RAISE EXCEPTION '0225 isolated TEST profile only' USING ERRCODE='42501';END IF;
 SELECT * INTO STRICT p FROM gramsetu_test_private.profiles
 WHERE manifest->>'database'=current_database() AND NOT EXISTS(SELECT 1 FROM gramsetu_test_private.profile_revocations v WHERE v.profile_id=id) FOR SHARE;
 IF EXISTS(SELECT 1 FROM gramsetu_test_private.profile_revocations v WHERE v.profile_id=p.id) THEN RAISE EXCEPTION '0225 profile revoked' USING ERRCODE='42501';END IF;
 m:=p.manifest;
 IF jsonb_typeof(m) IS DISTINCT FROM 'object' OR (SELECT count(*) FROM jsonb_object_keys(m))<>22
 OR EXISTS(SELECT 1 FROM jsonb_each(m) x WHERE x.value='null'::jsonb)
 OR NOT (m ?& ARRAY['mode','profile_id','project','branch','database','hostname','origin','auth_base','auth_issuer','auth_audience','source_sha','archive_sha256','deployment_id','backend_binding_sha256','offer_scope_id','pickup_slot_id','max_quantity','merchant_account_id','provider_account_id','valid_from','valid_until','lanes']) THEN RAISE EXCEPTION '0225 profile shape' USING ERRCODE='42501';END IF;
 -- Exact field count above is 22 fields (including lanes).
 IF m->>'mode' IS DISTINCT FROM 'test' OR m->>'profile_id' IS DISTINCT FROM p.id::text OR m->>'project'!~'^[a-z0-9-]{5,100}$' OR m->>'branch'!~'^br-[a-z0-9-]{6,100}$'
 OR m->>'hostname'!~'^ep-[a-z0-9-]+\.(c-[0-9]+\.)?[a-z0-9-]+\.aws\.neon\.tech$' OR m->>'hostname' LIKE '%-pooler%'
 OR m->>'origin'!~'^https://[a-zA-Z0-9.-]+$' OR m->>'source_sha'!~'^[a-f0-9]{40}$' OR m->>'archive_sha256'!~'^[a-f0-9]{64}$' OR m->>'backend_binding_sha256'!~'^[a-f0-9]{64}$'
 OR m->>'deployment_id'!~'^(dpl_[A-Za-z0-9]+|cfw_[a-f0-9]{36})$' OR m->>'offer_scope_id'!~'^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
 OR m->>'pickup_slot_id'!~'^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' OR m->>'merchant_account_id'!~'^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
 OR m->>'provider_account_id'!~'^acc_[A-Za-z0-9]{3,100}$' OR m->>'max_quantity' IS DISTINCT FROM '1'
 OR m->>'auth_issuer' IS DISTINCT FROM 'https://'||regexp_replace(m->>'hostname','^(ep-[a-z0-9-]+)\.','\1.neonauth.')
 OR m->>'auth_audience' IS DISTINCT FROM m->>'auth_issuer' OR m->>'auth_base' IS DISTINCT FROM (m->>'auth_issuer')||'/'||current_database()||'/auth'
 OR m->>'valid_from'!~'^[0-9]{10}$' OR m->>'valid_until'!~'^[0-9]{10}$'
 OR (m->>'valid_from')::bigint>now_s OR (m->>'valid_until')::bigint<=now_s OR (m->>'valid_until')::bigint-(m->>'valid_from')::bigint>86400
 OR jsonb_typeof(m->'lanes') IS DISTINCT FROM 'object' THEN RAISE EXCEPTION '0225 profile pin/expiry mismatch' USING ERRCODE='42501';END IF;
 h:=encode(sha256(convert_to(gramsetu_actor_private.canonical_arg(m),'UTF8')),'hex');
 IF h IS DISTINCT FROM p.manifest_sha256 THEN RAISE EXCEPTION '0225 manifest hash mismatch' USING ERRCODE='42501';END IF;
 SELECT * INTO STRICT t FROM gramsetu_test_private.authority_keys WHERE id=p.reviewer_key_id FOR SHARE;
 SELECT * INTO STRICT a FROM gramsetu_test_private.authority_keys WHERE id=p.approver_key_id FOR SHARE;
 IF t.authority_role<>'VERIFIER' OR a.authority_role<>'OPERATIONS_ADMIN' OR t.authority_user_id=a.authority_user_id OR t.key_material=a.key_material
 OR t.valid_from>to_timestamp((m->>'valid_from')::bigint) OR a.valid_from>to_timestamp((m->>'valid_from')::bigint)
 OR least(t.valid_until,a.valid_until)<to_timestamp((m->>'valid_until')::bigint)
 OR NOT gramsetu_test_private.synthetic_actor_current(t.authority_user_id) OR NOT gramsetu_test_private.synthetic_actor_current(a.authority_user_id)
 OR NOT gramsetu_ops_private.independent_reviewers_current(t.authority_user_id,a.authority_user_id,to_timestamp((m->>'valid_from')::bigint))
 THEN RAISE EXCEPTION '0225 independent authority denied' USING ERRCODE='42501';END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=t.authority_user_id AND platform_role='VERIFIER' AND revoked_at IS NULL AND granted_at<=to_timestamp((m->>'valid_from')::bigint) FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION '0225 reviewer role revoked' USING ERRCODE='42501';END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=a.authority_user_id AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL AND granted_at<=to_timestamp((m->>'valid_from')::bigint) FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION '0225 approver role revoked' USING ERRCODE='42501';END IF;
 msg:='GS-TEST-PROFILE-v1|'||h||'|'||t.id::text||'|'||a.id::text;
 IF encode(gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),t.key_material,'sha256'),'hex') IS DISTINCT FROM p.reviewer_mac
 OR encode(gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),a.key_material,'sha256'),'hex') IS DISTINCT FROM p.approver_mac THEN RAISE EXCEPTION '0225 signed profile denied' USING ERRCODE='42501';END IF;
 IF (SELECT count(*) FROM jsonb_each(m->'lanes')) NOT BETWEEN 1 AND 30
 OR (SELECT count(DISTINCT x.value->>'key_id') FROM jsonb_each(m->'lanes') x)<>(SELECT count(*) FROM jsonb_each(m->'lanes'))
 OR (SELECT count(DISTINCT x.value->>'key_sha256') FROM jsonb_each(m->'lanes') x)<>(SELECT count(*) FROM jsonb_each(m->'lanes'))
 THEN RAISE EXCEPTION '0225 duplicate/missing lane key pin denied' USING ERRCODE='42501';END IF;
 lane:=m->'lanes'->p_lane;
 IF jsonb_typeof(lane) IS DISTINCT FROM 'object' OR NOT (lane ?& ARRAY['key_id','transport_review_sha256','role_review_sha256','allowlist_sha256','key_sha256','actors'])
 OR EXISTS(SELECT 1 FROM jsonb_each(lane) x WHERE x.value='null'::jsonb)
 OR (SELECT count(*) FROM jsonb_object_keys(lane))<>6 OR lane->>'key_id'!~'^[A-Za-z0-9_-]{8,64}$'
 OR lane->>'transport_review_sha256'!~'^[a-f0-9]{64}$' OR lane->>'role_review_sha256'!~'^[a-f0-9]{64}$'
 OR lane->>'allowlist_sha256' IS DISTINCT FROM gramsetu_actor_private.effective_allowlist_sha(p_lane)
 OR lane->>'key_sha256'!~'^[a-f0-9]{64}$'
 OR EXISTS(SELECT 1 FROM pg_auth_members WHERE member=(SELECT oid FROM pg_roles WHERE rolname=p_lane))
 OR NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname=p_lane AND NOT(rolsuper OR rolbypassrls OR rolcreatedb OR rolcreaterole OR rolreplication OR rolinherit))
 OR has_database_privilege(p_lane,current_database(),'CREATE')
 OR EXISTS(SELECT 1 FROM pg_namespace n WHERE n.nspname NOT IN('pg_catalog','pg_toast','information_schema') AND n.nspname!~'^pg_(toast_)?temp_[0-9]+$' AND has_schema_privilege(p_lane,n.oid,'CREATE'))
 OR EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname NOT IN('pg_catalog','pg_toast','information_schema') AND n.nspname!~'^pg_(toast_)?temp_[0-9]+$' AND CASE WHEN c.relkind IN('r','p','v','m','f') THEN has_table_privilege(p_lane,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') OR has_any_column_privilege(p_lane,c.oid,'SELECT,INSERT,UPDATE,REFERENCES') WHEN c.relkind='S' THEN has_sequence_privilege(p_lane,c.oid,'USAGE,SELECT,UPDATE') ELSE false END)
 OR jsonb_typeof(lane->'actors') IS DISTINCT FROM 'array' OR jsonb_array_length(lane->'actors')>20
 THEN RAISE EXCEPTION '0225 exact lane pin denied' USING ERRCODE='42501';END IF;
 RETURN m||jsonb_build_object('profile_sha256',h);
END $function$;
-- Exact local database closed channel guards must still be active. Not a hosted or global health probe.
CREATE FUNCTION gramsetu_ops_ai_private.closed_foundation_current() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT marketplace.commercial_payment_mode_matches_database('test') IS TRUE
 AND marketplace.commercial_payment_mode_matches_database('live') IS FALSE
 AND gramsetu_actor_private.reviewed_actor_wiring() IS FALSE
 AND gramsetu_ops_private.reviewed_wiring() IS FALSE
 AND gramsetu_actor_private.live_core_cutover_enabled() IS FALSE
 AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_live_launch_releases WHERE mode='live')
 AND NOT EXISTS(SELECT 1 FROM (VALUES
 ('marketplace.city_commercial_home_checkout_orders'::regclass,'home_online_live_checkout_closed','marketplace.guard_home_online_live_checkout_closed()'::regprocedure,'ea84cd5a27b186b57746a9f9f55a41f65a6b2af3eeff68a26d38a3b38ebbbdba'),
 ('marketplace.city_commercial_center_cash_orders'::regclass,'center_cash_live_append_closed','marketplace.guard_cash_center_live_append_closed()'::regprocedure,'7c075c1be0ec10b33fa9576ac7c68076bc2eddce0ff43c63d407089ecd36bbee')
 ) AS expected(rel,tname,fn,sha) WHERE NOT EXISTS(SELECT 1 FROM pg_trigger t WHERE t.tgrelid=expected.rel AND t.tgname=expected.tname
 AND t.tgfoid=expected.fn AND encode(sha256(convert_to(pg_get_functiondef(t.tgfoid),'UTF8')),'hex')=expected.sha AND t.tgtype=7 AND t.tgenabled IN('O','A') AND NOT t.tgisinternal));
$$;
CREATE FUNCTION gramsetu_ops_ai_private.binding() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE m jsonb;k bytea;
BEGIN
 IF session_user<>'gs_test_ops_ai_read' OR gramsetu_ops_ai_private.closed_foundation_current() IS DISTINCT FROM true THEN RAISE EXCEPTION '0244 lane/source denied' USING ERRCODE='42501';END IF;
 m:=gramsetu_test_private.profile_current(session_user);
 SELECT key_material INTO STRICT k FROM gramsetu_ops_ai_private.keys WHERE profile_id=(m->>'profile_id')::uuid FOR SHARE;
 IF k IS NULL OR encode(sha256(k),'hex') IS DISTINCT FROM m->'lanes'->session_user->>'key_sha256' OR m->'lanes'->session_user->>'allowlist_sha256' IS DISTINCT FROM 'c72f9826bb9a69a3aabe4a5f0a44aa734155cc3780b7646dcdb99e3172fa9472' THEN RAISE EXCEPTION '0244 key pin denied' USING ERRCODE='42501';END IF;
 RETURN m;
END $$;
CREATE FUNCTION gramsetu_ops_ai_runtime.challenge() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE m jsonb:=gramsetu_ops_ai_private.binding();l jsonb:=m->'lanes'->session_user;
BEGIN RETURN jsonb_build_object('test_profile_sha256',m->>'profile_sha256','deployment_id',m->>'deployment_id','project',m->>'project','branch',m->>'branch','database',m->>'database','lane',session_user,'key_id',l->>'key_id','transport_review_sha256',l->>'transport_review_sha256','role_review_sha256',l->>'role_review_sha256','allowlist_sha256',l->>'allowlist_sha256','xid',pg_current_xact_id()::text,'pid',pg_backend_pid());END $$;
CREATE FUNCTION gramsetu_ops_ai_runtime.read_experiment(p_actor uuid,p_session text,p_expiry bigint,p_mac text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp SET TimeZone='UTC' AS $$
DECLARE m jsonb:=gramsetu_ops_ai_private.binding();l jsonb:=m->'lanes'->session_user;k bytea;now_s bigint:=floor(extract(epoch FROM clock_timestamp()));msg text;expected bytea;
 a gramsetu_ops_ai_private.assignments; observed timestamptz:=clock_timestamp();result jsonb;
 offer_ uuid:=(m->>'offer_scope_id')::uuid;slot_ uuid:=(m->>'pickup_slot_id')::uuid;merchant_ uuid:=(m->>'merchant_account_id')::uuid;
 c record;artifact jsonb;
BEGIN
 IF p_actor IS NULL OR coalesce(p_session,'')!~'^[a-f0-9]{64}$' OR coalesce(p_mac,'')!~'^[a-f0-9]{64}$' OR p_expiry IS NULL OR p_expiry<=now_s OR p_expiry>now_s+20 THEN RAISE EXCEPTION '0244 proof denied' USING ERRCODE='42501';END IF;
 SELECT key_material INTO STRICT k FROM gramsetu_ops_ai_private.keys WHERE profile_id=(m->>'profile_id')::uuid FOR SHARE;
 msg:='GS-OPS-AI-EXPERIMENT-TEST-v1|'||(m->>'profile_sha256')||'|'||(m->>'deployment_id')||'|'||(m->>'project')||'|'||(m->>'branch')||'|'||(m->>'database')||'|'||session_user||'|'||(l->>'key_id')||'|'||(l->>'transport_review_sha256')||'|'||(l->>'role_review_sha256')||'|'||(l->>'allowlist_sha256')||'|'||pg_current_xact_id()::text||'|'||pg_backend_pid()::text||'|'||p_session||'|'||p_actor::text||'|'||p_expiry::text;
 expected:=gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),k,'sha256');
 IF gramsetu_actor_crypto.digest(expected,'sha256')<>gramsetu_actor_crypto.digest(decode(p_mac,'hex'),'sha256') OR gramsetu_test_private.actor_allowed(session_user,p_actor) IS DISTINCT FROM true THEN RAISE EXCEPTION '0244 actor proof denied' USING ERRCODE='42501';END IF;
 SELECT * INTO a FROM gramsetu_ops_ai_private.assignments WHERE profile_id=(m->>'profile_id')::uuid AND actor_id=p_actor AND offer_scope_id=offer_ AND pickup_slot_id=slot_ AND merchant_id=merchant_ AND valid_from<=observed AND valid_until>observed FOR SHARE;
 IF NOT FOUND OR EXISTS(SELECT 1 FROM gramsetu_ops_ai_private.revocations WHERE assignment_id=a.id) OR gramsetu_test_private.synthetic_actor_current(a.reviewer_id) IS DISTINCT FROM true OR gramsetu_test_private.synthetic_actor_current(a.approver_id) IS DISTINCT FROM true THEN RAISE EXCEPTION '0244 assigned scope denied' USING ERRCODE='42501';END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=p_actor AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL AND granted_at<=a.valid_from FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION '0244 operator role denied' USING ERRCODE='42501';END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=a.reviewer_id AND platform_role='VERIFIER' AND revoked_at IS NULL AND granted_at<=a.valid_from FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION '0244 reviewer role denied' USING ERRCODE='42501';END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=a.approver_id AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL AND granted_at<=a.valid_from FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION '0244 approver role denied' USING ERRCODE='42501';END IF;
 -- Historical audit is distinct from new-sale admission. Exact immutable order
 -- scope/slot/account must match profile and assignment even if sales closed.
 SELECT checkout.order_id,checkout.stock_reservation_id,checkout.pickup_slot_id,buyer.user_id buyer_user,
  checkout.seller_organisation_id seller_org,supply.producer_organisation_id producer_org,loc.organisation_id pickup_org
 INTO c FROM marketplace.city_commercial_checkout_orders checkout
 JOIN marketplace.orders o ON o.id=checkout.order_id AND o.customer_profile_id=checkout.customer_profile_id AND o.seller_organisation_id=checkout.seller_organisation_id
 JOIN marketplace.customer_profiles buyer ON buyer.id=checkout.customer_profile_id
 JOIN marketplace.city_commercial_offer_scopes scope ON scope.id=checkout.offer_scope_id AND scope.mode='test' AND scope.listing_id=checkout.listing_id AND scope.pickup_approval_id=checkout.pickup_approval_id AND scope.route_id=checkout.route_id AND scope.merchant_scope_id=checkout.merchant_scope_id
 JOIN marketplace.city_commercial_origin_supply_links supply ON supply.id=scope.origin_supply_link_id
 JOIN marketplace.partner_pickup_site_approvals pickup ON pickup.id=checkout.pickup_approval_id AND pickup.pickup_location_id=checkout.pickup_location_id AND pickup.pickup_partner_id=checkout.pickup_partner_id AND pickup.seller_organisation_id=checkout.seller_organisation_id
 JOIN marketplace.inventory_locations loc ON loc.id=checkout.pickup_location_id
 JOIN marketplace.assisted_pickup_slots slot ON slot.id=checkout.pickup_slot_id AND slot.pickup_location_id=loc.id
 JOIN marketplace.commercial_merchant_seller_scopes ms ON ms.id=checkout.merchant_scope_id AND ms.seller_organisation_id=checkout.seller_organisation_id
 JOIN marketplace.commercial_merchant_accounts ma ON ma.id=ms.merchant_account_id AND ma.mode='test'
 WHERE checkout.order_id=a.order_id AND checkout.mode='test' AND checkout.quantity=1 AND checkout.offer_scope_id=offer_ AND checkout.pickup_slot_id=slot_ AND ma.id=merchant_ AND ma.provider_account_id=m->>'provider_account_id'
 AND buyer.user_id NOT IN(p_actor,a.reviewer_id,a.approver_id)
 AND gramsetu_test_private.synthetic_actor_current(buyer.user_id)
 AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_home_checkout_orders hx WHERE hx.order_id=checkout.order_id);
 IF NOT FOUND OR EXISTS(SELECT 1 FROM marketplace.organisation_members member WHERE member.organisation_id IN(c.seller_org,c.producer_org,c.pickup_org) AND member.membership_status='ACTIVE' AND member.user_id IN(p_actor,a.reviewer_id,a.approver_id)) THEN RAISE EXCEPTION '0244 exact independent order denied' USING ERRCODE='42501';END IF;
 -- Read independently reviewed immutable pinned artifact only. Actual catalogue gate
 -- is checked for assignment; toy training uses no real product/choice data.
 IF marketplace.city_commercial_offer_scope_is_current(offer_,true) IS DISTINCT FROM true THEN RAISE EXCEPTION '0244 current signed catalogue gate required' USING ERRCODE='42501';END IF;
 SELECT convert_from(artifact_bytes,'UTF8')::jsonb INTO STRICT artifact FROM gramsetu_ops_ai_private.artifacts WHERE artifact_sha256=a.artifact_sha256 AND artifact_sha256='b6c224df7b1401798b5a63f6cfe876a96c6918c8fe8fcecf5aef14b7aaafed30' AND encode(sha256(artifact_bytes),'hex')=artifact_sha256 FOR SHARE;
 result:=jsonb_build_object('testOnly',true,'scope','SIGNED_ASSIGNED_OFFLINE_EXPERIMENT_ONLY','readOnly',true,'artifactSha256',a.artifact_sha256,'version',artifact->>'version',
 'trainingPairs',(artifact->>'trainingPairs')::integer,'evaluationPairs',(artifact->>'evaluationPairs')::integer,'modelCorrect',(artifact->>'modelCorrect')::integer,'baselineCorrect',(artifact->>'baselineCorrect')::integer,
 'syntheticOnly',true,'realUserData',false,'externalModel',false,'productionModel',false,'autoDeploy',false,'trainingControl',false,'suggestionsOnly',true,'autoCartOrOrder',false,'realWorldAccuracy','NOT_MEASURED');
 IF floor(extract(epoch FROM clock_timestamp()))>=p_expiry OR clock_timestamp()>=a.valid_until
 OR (gramsetu_test_private.profile_current(session_user)->>'profile_sha256') IS DISTINCT FROM m->>'profile_sha256'
 OR gramsetu_ops_ai_private.closed_foundation_current() IS DISTINCT FROM true
 OR marketplace.city_commercial_offer_scope_is_current(offer_,true) IS DISTINCT FROM true
 OR EXISTS(SELECT 1 FROM marketplace.organisation_members member WHERE member.organisation_id IN(c.seller_org,c.producer_org,c.pickup_org) AND member.membership_status='ACTIVE' AND member.user_id IN(p_actor,a.reviewer_id,a.approver_id))
 THEN RAISE EXCEPTION '0244 elapsed authority' USING ERRCODE='42501';END IF;
 -- Internal actor/session echo is for the reviewed host verifier only; host
 -- MUST strip it. Public result has no actor, identifier, payload or amount.
 IF clock_timestamp()>=to_timestamp((m->>'valid_until')::bigint) OR clock_timestamp()>=a.valid_until OR floor(extract(epoch FROM clock_timestamp()))>=p_expiry THEN RAISE EXCEPTION '0244 final expiry' USING ERRCODE='42501';END IF;
 RETURN jsonb_build_object('authorized',true,'userId',p_actor,'sessionSha256',p_session,'result',result);
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA gramsetu_ops_ai_private,gramsetu_ops_ai_runtime FROM PUBLIC,anonymous,authenticated,gs_test_ops_ai_read;
GRANT USAGE ON SCHEMA gramsetu_ops_ai_runtime TO gs_test_ops_ai_read;
GRANT EXECUTE ON FUNCTION gramsetu_ops_ai_runtime.challenge(),gramsetu_ops_ai_runtime.read_experiment(uuid,text,bigint,text) TO gs_test_ops_ai_read;
COMMIT;
