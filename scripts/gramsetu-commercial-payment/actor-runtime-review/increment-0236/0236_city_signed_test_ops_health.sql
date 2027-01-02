-- 0236 signed TEST exact scoped operational health, count-only. No real/global records, mutations or raw references.
BEGIN;
DO $pin$ BEGIN
 IF EXISTS(SELECT 1 FROM gramsetu_test_private.profiles) OR gramsetu_actor_private.reviewed_actor_wiring() OR gramsetu_ops_private.reviewed_wiring() OR gramsetu_actor_private.live_core_cutover_enabled() THEN RAISE EXCEPTION '0236 closed baseline required';END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid='gramsetu_test_private.profile_current(text)'::regprocedure AND encode(sha256(convert_to(pg_get_functiondef(p.oid),'UTF8')),'hex')='dd4c8ee617bc3a2963e33d4ef525d762cd8655c651e5a4af74730b13a5d6521c' AND p.proacl::text='{postgres=X/postgres,gs_ops_proof_owner=X/postgres,gs_live_actor_proof_owner=X/postgres,gs_live_actor_wrapper_owner=X/postgres,gs_test_ops_grant_issuer_owner=X/postgres}' AND pg_get_userbyid(p.proowner)='postgres') THEN RAISE EXCEPTION '0236 exact preceding profile drift';END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid='marketplace.read_city_commercial_ops_health(text,text,integer)'::regprocedure AND encode(sha256(convert_to(pg_get_functiondef(p.oid),'UTF8')),'hex')='f3ad6ac4b5aceaf39ed48543fc3bd9b21dfb2170ca72ea008b054487feccdcb6' AND p.proacl::text='{postgres=X/postgres,authenticated=X/postgres}' AND pg_get_userbyid(p.proowner)='postgres') THEN RAISE EXCEPTION '0236 canonical health source drift';END IF;
END $pin$;
CREATE ROLE gs_test_commercial_ops_health NOLOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS;
CREATE SCHEMA gramsetu_ops_health_private;
CREATE SCHEMA gramsetu_ops_health_runtime;
REVOKE ALL ON SCHEMA gramsetu_ops_health_private,gramsetu_ops_health_runtime FROM PUBLIC,anonymous,authenticated;
CREATE TABLE gramsetu_ops_health_private.keys(profile_id uuid PRIMARY KEY REFERENCES gramsetu_test_private.profiles(id),key_material bytea NOT NULL CHECK(octet_length(key_material)=32));
CREATE TABLE gramsetu_ops_health_private.assignments(
 id uuid PRIMARY KEY,profile_id uuid NOT NULL REFERENCES gramsetu_test_private.profiles(id),actor_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 offer_scope_id uuid NOT NULL REFERENCES marketplace.city_commercial_offer_scopes(id),pickup_slot_id uuid NOT NULL REFERENCES marketplace.assisted_pickup_slots(id),merchant_id uuid NOT NULL REFERENCES marketplace.commercial_merchant_accounts(id),
 reviewer_id uuid NOT NULL REFERENCES neon_auth."user"(id),approver_id uuid NOT NULL REFERENCES neon_auth."user"(id),evidence_sha256 text NOT NULL CHECK(evidence_sha256~'^[a-f0-9]{64}$'),
 valid_from timestamptz NOT NULL CHECK(isfinite(valid_from)),valid_until timestamptz NOT NULL CHECK(isfinite(valid_until)),CHECK(valid_until>valid_from),
 CHECK(actor_id<>reviewer_id AND actor_id<>approver_id AND reviewer_id<>approver_id),UNIQUE(profile_id,actor_id));
CREATE TABLE gramsetu_ops_health_private.revocations(assignment_id uuid PRIMARY KEY REFERENCES gramsetu_ops_health_private.assignments(id),revoked_at timestamptz NOT NULL DEFAULT clock_timestamp());
DO $$ DECLARE n text;BEGIN FOREACH n IN ARRAY ARRAY['keys','assignments','revocations'] LOOP
 EXECUTE format('ALTER TABLE gramsetu_ops_health_private.%I ENABLE ROW LEVEL SECURITY',n);
 EXECUTE format('REVOKE ALL ON gramsetu_ops_health_private.%I FROM PUBLIC,anonymous,authenticated,gs_test_commercial_ops_health',n);
 EXECUTE format('CREATE TRIGGER ops_health_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON gramsetu_ops_health_private.%I FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite()',n);
 END LOOP;END $$;
CREATE FUNCTION gramsetu_ops_health_private.lock_revocation() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
BEGIN PERFORM 1 FROM gramsetu_ops_health_private.assignments WHERE id=NEW.assignment_id FOR UPDATE;IF NOT FOUND THEN RAISE EXCEPTION '0236 missing assignment';END IF;RETURN NEW;END $$;
CREATE TRIGGER ops_health_revocation_lock BEFORE INSERT ON gramsetu_ops_health_private.revocations FOR EACH ROW EXECUTE FUNCTION gramsetu_ops_health_private.lock_revocation();
CREATE OR REPLACE FUNCTION gramsetu_test_private.profile_current(p_lane text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE p gramsetu_test_private.profiles; t gramsetu_test_private.authority_keys; a gramsetu_test_private.authority_keys;
 m jsonb; lane jsonb; now_s bigint:=floor(extract(epoch FROM clock_timestamp())); h text; msg text;
BEGIN
 IF p_lane IS NULL OR p_lane NOT IN('gs_live_customer_rpc','gs_live_seller_rpc','gs_ops_applicant_rpc','gs_ops_verifier_rpc','gs_ops_activator_rpc','gs_ops_catalogue_seller_rpc','gs_ops_catalogue_producer_rpc','gs_ops_catalogue_verifier_rpc','gs_ops_catalogue_publish_rpc','gs_ops_source_receive_rpc','gs_ops_source_inspect_rpc','gs_ops_custody_dispatch_rpc','gs_ops_custody_receive_rpc','gs_ops_aftercare_buyer_rpc','gs_ops_aftercare_seller_rpc','gs_ops_aftercare_counter_rpc','gs_ops_aftercare_support_rpc','gs_ops_aftercare_assign_rpc','gs_ops_packet_issuer','gs_payment_buyer_preflight','gs_refund_status_read','gs_refund_status_discovery','gs_public_collection_rpc','gs_test_commercial_statement_read','gs_test_ops_grant_issuer','gs_test_commercial_offer_preview','gs_test_saved_address_read','gs_test_commercial_ops_health') OR current_database()!~'^gramsetu_stock_test_[a-f0-9]{12}$' OR current_setting('transaction_isolation',true) IS DISTINCT FROM 'read committed'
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
END $function$
;
CREATE FUNCTION gramsetu_ops_health_private.binding() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE m jsonb;k bytea;
BEGIN
 IF session_user<>'gs_test_commercial_ops_health' THEN RAISE EXCEPTION '0236 lane denied' USING ERRCODE='42501';END IF;
 m:=gramsetu_test_private.profile_current(session_user);
 SELECT key_material INTO STRICT k FROM gramsetu_ops_health_private.keys WHERE profile_id=(m->>'profile_id')::uuid FOR SHARE;
 IF k IS NULL OR encode(sha256(k),'hex') IS DISTINCT FROM m->'lanes'->session_user->>'key_sha256' OR m->'lanes'->session_user->>'allowlist_sha256' IS DISTINCT FROM 'b36a442a5848c254ffed2525574116b73bfd0c180d74b0420e32f06cb37e644a' THEN RAISE EXCEPTION '0236 key pin denied' USING ERRCODE='42501';END IF;
 RETURN m;
END $$;
CREATE FUNCTION gramsetu_ops_health_runtime.challenge() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE m jsonb:=gramsetu_ops_health_private.binding();l jsonb:=m->'lanes'->session_user;
BEGIN RETURN jsonb_build_object('test_profile_sha256',m->>'profile_sha256','deployment_id',m->>'deployment_id','project',m->>'project','branch',m->>'branch','database',m->>'database','lane',session_user,'key_id',l->>'key_id','transport_review_sha256',l->>'transport_review_sha256','role_review_sha256',l->>'role_review_sha256','allowlist_sha256',l->>'allowlist_sha256','xid',pg_current_xact_id()::text,'pid',pg_backend_pid());END $$;
CREATE FUNCTION gramsetu_ops_health_runtime.read_health(p_actor uuid,p_session text,p_mode text,p_role text,p_limit integer,p_expiry bigint,p_mac text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp SET TimeZone='UTC' AS $$
DECLARE m jsonb:=gramsetu_ops_health_private.binding();l jsonb:=m->'lanes'->session_user;k bytea;now_s bigint:=floor(extract(epoch FROM clock_timestamp()));msg text;expected bytea;
 assignment_row gramsetu_ops_health_private.assignments; policy marketplace.city_commercial_ops_health_policies; observed timestamptz:=clock_timestamp(); result jsonb;
 offer uuid:=(m->>'offer_scope_id')::uuid;slot uuid:=(m->>'pickup_slot_id')::uuid;merchant uuid:=(m->>'merchant_account_id')::uuid;u uuid:=p_actor;
BEGIN
 IF p_actor IS NULL OR coalesce(p_session,'')!~'^[a-f0-9]{64}$' OR coalesce(p_mac,'')!~'^[a-f0-9]{64}$' OR p_mode IS DISTINCT FROM 'test' OR p_role IS DISTINCT FROM 'OPERATIONS_ADMIN' OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 50 OR p_expiry IS NULL OR p_expiry<=now_s OR p_expiry>now_s+20 THEN RAISE EXCEPTION '0236 proof denied' USING ERRCODE='42501';END IF;
 SELECT key_material INTO STRICT k FROM gramsetu_ops_health_private.keys WHERE profile_id=(m->>'profile_id')::uuid FOR SHARE;
 msg:='GS-OPS-HEALTH-TEST-v1|'||(m->>'profile_sha256')||'|'||(m->>'deployment_id')||'|'||(m->>'project')||'|'||(m->>'branch')||'|'||(m->>'database')||'|'||session_user||'|'||(l->>'key_id')||'|'||(l->>'transport_review_sha256')||'|'||(l->>'role_review_sha256')||'|'||(l->>'allowlist_sha256')||'|'||pg_current_xact_id()::text||'|'||pg_backend_pid()::text||'|'||p_session||'|'||p_actor::text||'|'||p_mode||'|'||p_role||'|'||p_limit::text||'|'||p_expiry::text;
 expected:=gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),k,'sha256');
 IF gramsetu_actor_crypto.digest(expected,'sha256')<>gramsetu_actor_crypto.digest(decode(p_mac,'hex'),'sha256') OR gramsetu_test_private.actor_allowed(session_user,p_actor) IS DISTINCT FROM true THEN RAISE EXCEPTION '0236 actor proof denied' USING ERRCODE='42501';END IF;
 SELECT * INTO assignment_row FROM gramsetu_ops_health_private.assignments WHERE profile_id=(m->>'profile_id')::uuid AND actor_id=p_actor AND offer_scope_id=offer AND pickup_slot_id=slot AND merchant_id=merchant AND valid_from<=observed AND valid_until>observed FOR SHARE;
 IF NOT FOUND OR EXISTS(SELECT 1 FROM gramsetu_ops_health_private.revocations WHERE assignment_id=assignment_row.id) OR gramsetu_test_private.synthetic_actor_current(assignment_row.reviewer_id) IS DISTINCT FROM true OR gramsetu_test_private.synthetic_actor_current(assignment_row.approver_id) IS DISTINCT FROM true THEN RAISE EXCEPTION '0236 assigned scope denied' USING ERRCODE='42501';END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=p_actor AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL AND granted_at<=assignment_row.valid_from FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION '0236 operator role denied' USING ERRCODE='42501';END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=assignment_row.reviewer_id AND platform_role='VERIFIER' AND revoked_at IS NULL AND granted_at<=assignment_row.valid_from FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION '0236 reviewer role denied' USING ERRCODE='42501';END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=assignment_row.approver_id AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL AND granted_at<=assignment_row.valid_from FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION '0236 approver role denied' USING ERRCODE='42501';END IF;
 -- Scope must have exact TEST offer, slot and merchant (not necessarily sales open; historical aftercare).
 IF NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_offer_scopes s JOIN marketplace.commercial_merchant_seller_scopes ms ON ms.id=s.merchant_scope_id JOIN marketplace.commercial_merchant_accounts ma ON ma.id=ms.merchant_account_id JOIN marketplace.partner_pickup_site_approvals pa ON pa.id=s.pickup_approval_id JOIN marketplace.assisted_pickup_slots ps ON ps.id=slot AND ps.pickup_location_id=pa.pickup_location_id WHERE s.id=offer AND s.mode='test' AND ma.id=merchant AND ma.mode='test' AND ma.provider_account_id=m->>'provider_account_id') THEN RAISE EXCEPTION '0236 exact TEST scope denied' USING ERRCODE='42501';END IF;
 -- Independent operator/reviewer/approver cannot serve this producer/seller/counter.
 IF EXISTS(SELECT 1 FROM marketplace.city_commercial_offer_scopes s JOIN marketplace.seller_listings li ON li.id=s.listing_id JOIN marketplace.city_commercial_origin_supply_links su ON su.id=s.origin_supply_link_id JOIN marketplace.organisation_members cm ON cm.id=s.counter_member_id JOIN marketplace.organisation_members member ON member.organisation_id IN(li.organisation_id,su.producer_organisation_id,cm.organisation_id) WHERE s.id=offer AND member.user_id IN(p_actor,assignment_row.reviewer_id,assignment_row.approver_id) AND member.membership_status='ACTIVE') THEN RAISE EXCEPTION '0236 operator not independent' USING ERRCODE='42501';END IF;
 SELECT * INTO policy FROM marketplace.city_commercial_ops_health_policies WHERE mode='test' FOR SHARE;
 IF NOT FOUND OR NOT policy.enabled OR policy.revoked_at IS NOT NULL OR policy.reviewed_at>observed OR policy.valid_until<=observed OR p_actor IN(policy.verifier_id,policy.ops_id) OR gramsetu_test_private.synthetic_actor_current(policy.verifier_id) IS DISTINCT FROM true OR gramsetu_test_private.synthetic_actor_current(policy.ops_id) IS DISTINCT FROM true THEN RAISE EXCEPTION '0236 current health policy required' USING ERRCODE='42501';END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=policy.verifier_id AND platform_role='VERIFIER' AND revoked_at IS NULL AND granted_at<=policy.reviewed_at FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION '0236 policy reviewer denied' USING ERRCODE='42501';END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=policy.ops_id AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL AND granted_at<=policy.reviewed_at FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION '0236 policy approver denied' USING ERRCODE='42501';END IF;
 WITH scoped AS MATERIALIZED(
 SELECT c.order_id,c.customer_profile_id,c.seller_organisation_id AS seller,c.stock_reservation_id,c.eligible_until,loc.organisation_id AS related_org,'PICKUP'::text AS journey,o.order_status,o.created_at,o.updated_at,h.held_until,h.released_at,h.consumed_at,h.inventory_lot_id
 FROM marketplace.city_commercial_checkout_orders c
 JOIN marketplace.orders o ON o.id=c.order_id AND o.customer_profile_id=c.customer_profile_id AND o.seller_organisation_id=c.seller_organisation_id
 JOIN marketplace.customer_profiles buyer ON buyer.id=c.customer_profile_id
 JOIN marketplace.inventory_locations loc ON loc.id=c.pickup_location_id
 JOIN marketplace.stock_reservations h ON h.id=c.stock_reservation_id
 JOIN marketplace.city_commercial_offer_scopes os ON os.id=c.offer_scope_id AND os.mode='test' AND os.merchant_scope_id=c.merchant_scope_id AND os.listing_id=c.listing_id AND os.pickup_approval_id=c.pickup_approval_id
 JOIN marketplace.commercial_merchant_seller_scopes ms ON ms.id=c.merchant_scope_id AND ms.merchant_account_id=merchant AND ms.seller_organisation_id=c.seller_organisation_id
 WHERE c.mode='test' AND c.offer_scope_id=offer AND c.pickup_slot_id=slot AND c.quantity=1
 AND buyer.user_id NOT IN(p_actor,assignment_row.reviewer_id,assignment_row.approver_id)
 AND gramsetu_test_private.synthetic_actor_current(buyer.user_id)
 AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_home_checkout_orders hx WHERE hx.order_id=c.order_id)
 AND NOT EXISTS(SELECT 1 FROM marketplace.organisation_members member WHERE member.user_id IN(p_actor,assignment_row.reviewer_id,assignment_row.approver_id) AND member.membership_status='ACTIVE' AND member.organisation_id IN(c.seller_organisation_id,loc.organisation_id))
 ),signals AS (
 SELECT 'EXPIRED_STOCK_HOLD'::text AS code,1 AS priority,s.order_id AS reference_id,s.order_id,s.journey,s.held_until AS since_at,false AS finance_only
 FROM scoped s WHERE s.released_at IS NULL AND s.consumed_at IS NULL AND s.held_until<=observed
 UNION ALL
 SELECT 'SELLER_DECISION_OVERDUE',2,s.order_id,s.order_id,s.journey,s.updated_at,false FROM scoped s
 WHERE s.order_status='ORDER_CREATED' AND s.updated_at<=observed-make_interval(mins=>policy.order_wait_minutes)
 UNION ALL
 SELECT 'FULFILMENT_OVERDUE',2,s.order_id,s.order_id,s.journey,s.eligible_until,false FROM scoped s
 WHERE s.order_status IN('SELLER_ACCEPTED','PAYMENT_PENDING','CONFIRMED','PICKING','PACKED','PARTNER_ACCEPTED','DISPATCHED') AND s.eligible_until<=observed
 UNION ALL
 SELECT 'PROVIDER_INTENT_REVIEW',1,i.payment_id,s.order_id,s.journey,i.created_at,true FROM scoped s
 JOIN marketplace.commercial_payment_intents i ON i.order_id=s.order_id AND i.merchant_account_id=merchant JOIN marketplace.commercial_merchant_accounts a ON a.id=i.merchant_account_id AND a.mode='test' AND a.id=merchant
 JOIN marketplace.payments p ON p.id=i.payment_id AND p.order_id=s.order_id
 WHERE i.state='REVIEW'
 UNION ALL
 SELECT 'PROVIDER_CLAIM_OVERDUE',1,i.payment_id,s.order_id,s.journey,i.created_at,true FROM scoped s
 JOIN marketplace.commercial_payment_intents i ON i.order_id=s.order_id AND i.merchant_account_id=merchant JOIN marketplace.commercial_merchant_accounts a ON a.id=i.merchant_account_id AND a.mode='test' AND a.id=merchant
 WHERE i.state='CLAIMED' AND i.created_at<=observed-make_interval(mins=>policy.intent_wait_minutes)
 UNION ALL
 SELECT 'PROVIDER_PAYMENT_OPEN_OVERDUE',2,i.payment_id,s.order_id,s.journey,i.created_at,true FROM scoped s
 JOIN marketplace.commercial_payment_intents i ON i.order_id=s.order_id AND i.merchant_account_id=merchant JOIN marketplace.commercial_merchant_accounts a ON a.id=i.merchant_account_id AND a.mode='test' AND a.id=merchant
 JOIN marketplace.payments p ON p.id=i.payment_id AND p.order_id=s.order_id
 WHERE i.state='OPEN' AND p.payment_status IN('PENDING','AUTHORIZED') AND i.created_at<=observed-make_interval(mins=>policy.intent_wait_minutes)
 UNION ALL
 SELECT 'PROVIDER_CAPTURE_SUSPENSE',1,j.payment_event_id,s.order_id,s.journey,j.posted_at,true FROM scoped s
 JOIN marketplace.commercial_payment_intents i ON i.order_id=s.order_id AND i.merchant_account_id=merchant JOIN marketplace.commercial_capture_journal j ON j.payment_id=i.payment_id AND j.credit_account='PAYMENT_REVIEW_SUSPENSE'
 UNION ALL
 SELECT 'PROVIDER_BOUND_REVIEW_EVIDENCE',1,e.id,s.order_id,s.journey,e.received_at,true FROM scoped s JOIN marketplace.commercial_provider_evidence e ON e.order_id=s.order_id AND e.result='REVIEW'
 JOIN marketplace.commercial_merchant_accounts a ON a.id=e.merchant_account_id AND a.mode='test' AND a.id=merchant
 WHERE NOT EXISTS(SELECT 1 FROM marketplace.commercial_refund_bindings rb JOIN marketplace.commercial_refund_journal rj ON rj.refund_id=rb.refund_id AND rj.capture_event_id=rb.capture_event_id
 WHERE rb.merchant_account_id=e.merchant_account_id AND rb.provider_refund_id=e.evidence->>'providerRefundId' AND e.capture_disposition='DUPLICATE' AND e.refund_disposition='REVIEW' AND e.evidence->>'refundMinor'=rj.amount_minor::text)
 UNION ALL
 SELECT 'REFUND_PROVIDER_REVIEW',1,rf.id,s.order_id,s.journey,rf.created_at,true FROM scoped s JOIN marketplace.refunds rf ON rf.order_id=s.order_id JOIN marketplace.city_commercial_refund_intents ri ON ri.refund_id=rf.id AND ri.merchant_account_id=merchant
 WHERE ri.state='REVIEW'
 UNION ALL
 SELECT 'REFUND_OVERDUE',2,rf.id,s.order_id,s.journey,rf.created_at,true FROM scoped s JOIN marketplace.refunds rf ON rf.order_id=s.order_id WHERE rf.refund_status IN('REQUESTED','APPROVED','PROCESSING') AND rf.created_at<=observed-make_interval(mins=>policy.refund_wait_minutes)
 UNION ALL
 SELECT 'REFUND_JOURNAL_RETURN_NOT_CLOSED',2,rf.id,s.order_id,s.journey,rf.created_at,true FROM scoped s JOIN marketplace.refunds rf ON rf.order_id=s.order_id AND rf.refund_status='REFUNDED'
 JOIN marketplace.commercial_refund_journal j ON j.refund_id=rf.id JOIN marketplace.city_commercial_refund_intents i ON i.refund_id=rf.id AND i.merchant_account_id=merchant JOIN marketplace.returns r ON r.id=i.return_id WHERE r.return_status<>'CLOSED'
 UNION ALL
 SELECT 'CANCELLATION_AWAITING_REVIEW',1,c.order_id,s.order_id,s.journey,c.requested_at,true FROM scoped s JOIN marketplace.city_commercial_cancellation_requests c ON c.order_id=s.order_id WHERE NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_cancellation_completions WHERE order_id=c.order_id)
 UNION ALL
 SELECT 'CASH_DISCREPANCY',1,j.payment_event_id,s.order_id,s.journey,j.recorded_at,true FROM scoped s JOIN marketplace.city_commercial_center_cash_journal j ON j.order_id=s.order_id AND j.event_type='FINANCE_DISCREPANCY' WHERE p_mode='test'
 UNION ALL
 SELECT 'CASH_UNMATCHED_OVERDUE',1,c.payment_id,s.order_id,s.journey,c.selected_at,true FROM scoped s JOIN marketplace.city_commercial_center_cash_orders c ON c.order_id=s.order_id
 WHERE p_mode='test' AND c.selected_at<=observed-make_interval(mins=>policy.cash_wait_minutes) AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_center_cash_journal j WHERE j.order_id=c.order_id AND j.event_type IN('FINANCE_MATCHED','FINANCE_DISCREPANCY'))
 UNION ALL
 SELECT 'RETURN_OVERDUE',2,r.id,s.order_id,s.journey,r.created_at,false FROM scoped s JOIN marketplace.returns r ON r.order_id=s.order_id
 WHERE r.return_status NOT IN('REJECTED','CLOSED') AND r.created_at<=observed-make_interval(mins=>policy.aftercare_wait_minutes)
 UNION ALL
 SELECT 'RETURN_QUARANTINE_RETAINED',3,rr.quarantine_lot_id,s.order_id,s.journey,rr.received_at,false FROM scoped s JOIN marketplace.returns r ON r.order_id=s.order_id JOIN marketplace.return_receipts rr ON rr.return_id=r.id
 JOIN marketplace.inventory_lots l ON l.id=rr.quarantine_lot_id AND l.lot_status IN('QUARANTINE','RECALLED','EXPIRED')
 UNION ALL
 SELECT 'ORDER_SOURCE_STOCK_SAFETY_HOLD',1,l.id,s.order_id,s.journey,s.created_at,false FROM scoped s JOIN marketplace.inventory_lots l ON l.id=s.inventory_lot_id AND l.lot_status IN('QUARANTINE','RECALLED','EXPIRED')
 UNION ALL
 SELECT 'SETTLEMENT_INDEPENDENT_CONFIRMATION_OVERDUE',2,a.batch_id,s.order_id,s.journey,b.prepared_at,true FROM scoped s JOIN marketplace.city_commercial_settlement_allocations a ON a.order_id=s.order_id
 JOIN marketplace.city_commercial_settlement_batches b ON b.id=a.batch_id
 WHERE b.prepared_at<=observed-make_interval(mins=>policy.aftercare_wait_minutes) AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_settlement_confirmations ok WHERE ok.batch_id=b.id)
 UNION ALL
 SELECT 'DELIVERED_SETTLEMENT_REVIEW_OVERDUE',2,s.order_id,s.order_id,s.journey,s.updated_at,true FROM scoped s WHERE s.order_status='DELIVERED' AND s.updated_at<=observed-make_interval(mins=>policy.aftercare_wait_minutes)
 AND EXISTS(SELECT 1 FROM marketplace.payments p JOIN marketplace.commercial_capture_journal j ON j.payment_id=p.id AND j.credit_account='ORDER_FUNDS_PENDING_ALLOCATION' WHERE p.order_id=s.order_id AND p.payment_status='CAPTURED')
 AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_settlement_allocations WHERE order_id=s.order_id)
 UNION ALL
 SELECT 'ORDER_SUPPORT_OVERDUE',2,t.id,s.order_id,s.journey,t.created_at,false FROM scoped s JOIN marketplace.support_tickets t ON t.order_id=s.order_id
 WHERE t.ticket_status NOT IN('RESOLVED','CLOSED') AND t.created_at<=observed-make_interval(mins=>policy.aftercare_wait_minutes)
 ),visible AS MATERIALIZED(
 SELECT DISTINCT code,priority,reference_id,order_id,journey,since_at FROM signals
 ),grouped AS(SELECT code,min(priority) AS priority,count(*) AS n FROM visible GROUP BY code),
 page AS(SELECT * FROM grouped ORDER BY priority,code LIMIT p_limit)
 SELECT jsonb_build_object('testOnly',true,'scope','SIGNED_PICKUP_ONLY','readOnly',true,'asOf',to_char(observed,'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),'totalSignals',(SELECT count(*) FROM visible),'truncated',(SELECT count(*) FROM grouped)>p_limit,'counts',coalesce((SELECT jsonb_agg(jsonb_build_object('code',code,'priority',priority,'count',n) ORDER BY priority,code) FROM page),'[]'::jsonb)) INTO result;
 IF floor(extract(epoch FROM clock_timestamp()))>=p_expiry OR clock_timestamp()>=assignment_row.valid_until OR clock_timestamp()>=policy.valid_until THEN RAISE EXCEPTION '0236 elapsed authority' USING ERRCODE='42501';END IF;
 RETURN jsonb_build_object('authorized',true,'userId',p_actor,'sessionSha256',p_session,'result',result);
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA gramsetu_ops_health_private,gramsetu_ops_health_runtime FROM PUBLIC,anonymous,authenticated,gs_test_commercial_ops_health;
GRANT USAGE ON SCHEMA gramsetu_ops_health_runtime TO gs_test_commercial_ops_health;
GRANT EXECUTE ON FUNCTION gramsetu_ops_health_runtime.challenge(),gramsetu_ops_health_runtime.read_health(uuid,text,text,text,integer,bigint,text) TO gs_test_commercial_ops_health;
COMMIT;
