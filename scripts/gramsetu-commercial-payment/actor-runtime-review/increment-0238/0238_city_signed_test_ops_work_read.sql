-- 0238 signed TEST scope read-only Ops orders/logistics, distinct dedicated lane.
BEGIN;
DO $pin$ BEGIN
 IF EXISTS(SELECT 1 FROM gramsetu_test_private.profiles) OR gramsetu_actor_private.reviewed_actor_wiring() OR gramsetu_ops_private.reviewed_wiring() OR gramsetu_actor_private.live_core_cutover_enabled() THEN RAISE EXCEPTION '0238 closed baseline required';END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid='gramsetu_test_private.profile_current(text)'::regprocedure AND encode(sha256(convert_to(pg_get_functiondef(p.oid),'UTF8')),'hex')='37946a544004eeb60feac346f5f866e903e0ee0e3e23bad739606228c7f6a4c1' AND p.proacl::text='{postgres=X/postgres,gs_ops_proof_owner=X/postgres,gs_live_actor_proof_owner=X/postgres,gs_live_actor_wrapper_owner=X/postgres,gs_test_ops_grant_issuer_owner=X/postgres}' AND pg_get_userbyid(p.proowner)='postgres') THEN RAISE EXCEPTION '0238 exact profile drift';END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid='gramsetu_ops_health_runtime.read_health(uuid,text,text,text,integer,bigint,text)'::regprocedure AND encode(sha256(convert_to(pg_get_functiondef(p.oid),'UTF8')),'hex')='ec305517ce8ae81c9f7e9300674aa389bc89ab0e847866b89d1298373e205f4a' AND p.proacl::text='{postgres=X/postgres,gs_test_commercial_ops_health=X/postgres}' AND pg_get_userbyid(p.proowner)='postgres') THEN RAISE EXCEPTION '0238 0236 scope source drift';END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='gs_test_commercial_ops_health' AND NOT rolcanlogin) THEN RAISE EXCEPTION '0238 closed scope prerequisite';END IF;
END $pin$;
CREATE ROLE gs_test_commercial_ops_work_read NOLOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS;
CREATE SCHEMA gramsetu_ops_work_private;
CREATE SCHEMA gramsetu_ops_work_runtime;
REVOKE ALL ON SCHEMA gramsetu_ops_work_private,gramsetu_ops_work_runtime FROM PUBLIC,anonymous,authenticated;
CREATE TABLE gramsetu_ops_work_private.keys(profile_id uuid PRIMARY KEY REFERENCES gramsetu_test_private.profiles(id),key_material bytea NOT NULL CHECK(octet_length(key_material)=32));
ALTER TABLE gramsetu_ops_work_private.keys ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON gramsetu_ops_work_private.keys FROM PUBLIC,anonymous,authenticated,gs_test_commercial_ops_work_read;
CREATE TRIGGER ops_work_key_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON gramsetu_ops_work_private.keys FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();
CREATE OR REPLACE FUNCTION gramsetu_test_private.profile_current(p_lane text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE p gramsetu_test_private.profiles; t gramsetu_test_private.authority_keys; a gramsetu_test_private.authority_keys;
 m jsonb; lane jsonb; now_s bigint:=floor(extract(epoch FROM clock_timestamp())); h text; msg text;
BEGIN
 IF p_lane IS NULL OR p_lane NOT IN('gs_live_customer_rpc','gs_live_seller_rpc','gs_ops_applicant_rpc','gs_ops_verifier_rpc','gs_ops_activator_rpc','gs_ops_catalogue_seller_rpc','gs_ops_catalogue_producer_rpc','gs_ops_catalogue_verifier_rpc','gs_ops_catalogue_publish_rpc','gs_ops_source_receive_rpc','gs_ops_source_inspect_rpc','gs_ops_custody_dispatch_rpc','gs_ops_custody_receive_rpc','gs_ops_aftercare_buyer_rpc','gs_ops_aftercare_seller_rpc','gs_ops_aftercare_counter_rpc','gs_ops_aftercare_support_rpc','gs_ops_aftercare_assign_rpc','gs_ops_packet_issuer','gs_payment_buyer_preflight','gs_refund_status_read','gs_refund_status_discovery','gs_public_collection_rpc','gs_test_commercial_statement_read','gs_test_ops_grant_issuer','gs_test_commercial_offer_preview','gs_test_saved_address_read','gs_test_commercial_ops_health','gs_test_wishlist','gs_test_commercial_ops_work_read') OR current_database()!~'^gramsetu_stock_test_[a-f0-9]{12}$' OR current_setting('transaction_isolation',true) IS DISTINCT FROM 'read committed'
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
CREATE FUNCTION gramsetu_ops_work_private.binding() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE m jsonb;k bytea;
BEGIN
 IF session_user<>'gs_test_commercial_ops_work_read' THEN RAISE EXCEPTION '0238 lane denied' USING ERRCODE='42501';END IF;
 m:=gramsetu_test_private.profile_current(session_user);
 SELECT key_material INTO STRICT k FROM gramsetu_ops_work_private.keys WHERE profile_id=(m->>'profile_id')::uuid FOR SHARE;
 IF k IS NULL OR encode(sha256(k),'hex') IS DISTINCT FROM m->'lanes'->session_user->>'key_sha256' OR m->'lanes'->session_user->>'allowlist_sha256' IS DISTINCT FROM 'd1d56ddb9697b4c2326adf3edff3a68797a669b40f54947e8368056f836e46b3' THEN RAISE EXCEPTION '0238 key pin denied' USING ERRCODE='42501';END IF;
 RETURN m;
END $$;
CREATE FUNCTION gramsetu_ops_work_runtime.challenge() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE m jsonb:=gramsetu_ops_work_private.binding();l jsonb:=m->'lanes'->session_user;
BEGIN RETURN jsonb_build_object('test_profile_sha256',m->>'profile_sha256','deployment_id',m->>'deployment_id','project',m->>'project','branch',m->>'branch','database',m->>'database','lane',session_user,'key_id',l->>'key_id','transport_review_sha256',l->>'transport_review_sha256','role_review_sha256',l->>'role_review_sha256','allowlist_sha256',l->>'allowlist_sha256','xid',pg_current_xact_id()::text,'pid',pg_backend_pid());END $$;
CREATE FUNCTION gramsetu_ops_work_private.project(p_actor uuid,p_session text,p_action text,p_limit integer,p_expiry bigint,p_mac text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp SET TimeZone='UTC' AS $$
DECLARE m jsonb:=gramsetu_ops_work_private.binding();l jsonb:=m->'lanes'->session_user;k bytea;now_s bigint:=floor(extract(epoch FROM clock_timestamp()));msg text;expected bytea;
 assignment_row gramsetu_ops_health_private.assignments; observed timestamptz:=clock_timestamp(); result jsonb;
 offer uuid:=(m->>'offer_scope_id')::uuid;slot uuid:=(m->>'pickup_slot_id')::uuid;merchant uuid:=(m->>'merchant_account_id')::uuid;u uuid:=p_actor;
BEGIN
 IF p_actor IS NULL OR coalesce(p_session,'')!~'^[a-f0-9]{64}$' OR coalesce(p_mac,'')!~'^[a-f0-9]{64}$' OR p_action IS NULL OR p_action NOT IN('ORDERS','LOGISTICS') OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 50 OR p_expiry IS NULL OR p_expiry<=now_s OR p_expiry>now_s+20 THEN RAISE EXCEPTION '0238 proof denied' USING ERRCODE='42501';END IF;
 SELECT key_material INTO STRICT k FROM gramsetu_ops_work_private.keys WHERE profile_id=(m->>'profile_id')::uuid FOR SHARE;
 msg:='GS-OPS-WORK-TEST-v1|'||(m->>'profile_sha256')||'|'||(m->>'deployment_id')||'|'||(m->>'project')||'|'||(m->>'branch')||'|'||(m->>'database')||'|'||session_user||'|'||(l->>'key_id')||'|'||(l->>'transport_review_sha256')||'|'||(l->>'role_review_sha256')||'|'||(l->>'allowlist_sha256')||'|'||pg_current_xact_id()::text||'|'||pg_backend_pid()::text||'|'||p_session||'|'||p_actor::text||'|'||p_action||'|'||p_limit::text||'|'||p_expiry::text;
 expected:=gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),k,'sha256');
 IF gramsetu_actor_crypto.digest(expected,'sha256')<>gramsetu_actor_crypto.digest(decode(p_mac,'hex'),'sha256') OR gramsetu_test_private.actor_allowed(session_user,p_actor) IS DISTINCT FROM true OR gramsetu_test_private.actor_allowed('gs_test_commercial_ops_health',p_actor) IS DISTINCT FROM true THEN RAISE EXCEPTION '0238 actor proof denied' USING ERRCODE='42501';END IF;
 SELECT * INTO assignment_row FROM gramsetu_ops_health_private.assignments WHERE profile_id=(m->>'profile_id')::uuid AND actor_id=p_actor AND offer_scope_id=offer AND pickup_slot_id=slot AND merchant_id=merchant AND valid_from<=observed AND valid_until>observed FOR SHARE;
 IF NOT FOUND OR EXISTS(SELECT 1 FROM gramsetu_ops_health_private.revocations WHERE assignment_id=assignment_row.id) OR gramsetu_test_private.synthetic_actor_current(assignment_row.reviewer_id) IS DISTINCT FROM true OR gramsetu_test_private.synthetic_actor_current(assignment_row.approver_id) IS DISTINCT FROM true THEN RAISE EXCEPTION '0238 assigned scope denied' USING ERRCODE='42501';END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=p_actor AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL AND granted_at<=assignment_row.valid_from FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION '0238 operator role denied' USING ERRCODE='42501';END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=assignment_row.reviewer_id AND platform_role='VERIFIER' AND revoked_at IS NULL AND granted_at<=assignment_row.valid_from FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION '0238 reviewer role denied' USING ERRCODE='42501';END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=assignment_row.approver_id AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL AND granted_at<=assignment_row.valid_from FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION '0238 approver role denied' USING ERRCODE='42501';END IF;
 -- Scope must have exact TEST offer, slot and merchant (not necessarily sales open; historical aftercare).
 IF NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_offer_scopes s JOIN marketplace.commercial_merchant_seller_scopes ms ON ms.id=s.merchant_scope_id JOIN marketplace.commercial_merchant_accounts ma ON ma.id=ms.merchant_account_id JOIN marketplace.partner_pickup_site_approvals pa ON pa.id=s.pickup_approval_id JOIN marketplace.assisted_pickup_slots ps ON ps.id=slot AND ps.pickup_location_id=pa.pickup_location_id WHERE s.id=offer AND s.mode='test' AND ma.id=merchant AND ma.mode='test' AND ma.provider_account_id=m->>'provider_account_id') THEN RAISE EXCEPTION '0238 exact TEST scope denied' USING ERRCODE='42501';END IF;
 -- Independent operator/reviewer/approver cannot serve this producer/seller/counter.
 IF EXISTS(SELECT 1 FROM marketplace.city_commercial_offer_scopes s JOIN marketplace.seller_listings li ON li.id=s.listing_id JOIN marketplace.city_commercial_origin_supply_links su ON su.id=s.origin_supply_link_id JOIN marketplace.organisation_members cm ON cm.id=s.counter_member_id JOIN marketplace.organisation_members member ON member.organisation_id IN(li.organisation_id,su.producer_organisation_id,cm.organisation_id) WHERE s.id=offer AND member.user_id IN(p_actor,assignment_row.reviewer_id,assignment_row.approver_id) AND member.membership_status='ACTIVE') THEN RAISE EXCEPTION '0238 operator not independent' USING ERRCODE='42501';END IF;
 -- No canonical operations-work call (it grants physical work semantics and raw refs). Actual read-only projection over exact current scope.
 WITH scoped AS MATERIALIZED(
 SELECT c.order_id,o.order_status,o.created_at,h.held_until,h.released_at,h.consumed_at,lot.lot_status,
 EXISTS(SELECT 1 FROM marketplace.city_commercial_seller_acceptances sa WHERE sa.order_id=c.order_id) AS accepted,
 EXISTS(SELECT 1 FROM marketplace.city_commercial_pickup_pack_evidence pe WHERE pe.order_id=c.order_id AND pe.stock_reservation_id=c.stock_reservation_id) AS packed,
 EXISTS(SELECT 1 FROM marketplace.assisted_pickup_handovers hh WHERE hh.stock_reservation_id=c.stock_reservation_id) AS handed
 FROM marketplace.city_commercial_checkout_orders c
 JOIN marketplace.orders o ON o.id=c.order_id AND o.customer_profile_id=c.customer_profile_id AND o.seller_organisation_id=c.seller_organisation_id
 JOIN marketplace.customer_profiles buyer ON buyer.id=c.customer_profile_id
 JOIN marketplace.inventory_locations loc ON loc.id=c.pickup_location_id
 JOIN marketplace.stock_reservations h ON h.id=c.stock_reservation_id
 JOIN marketplace.order_lines ol ON ol.id=h.order_line_id AND ol.order_id=c.order_id AND ol.seller_listing_id=c.listing_id
 JOIN marketplace.inventory_lots lot ON lot.id=h.inventory_lot_id AND lot.product_sku_id=ol.product_sku_id
 JOIN marketplace.city_commercial_offer_scopes os ON os.id=c.offer_scope_id AND os.mode='test' AND os.merchant_scope_id=c.merchant_scope_id AND os.listing_id=c.listing_id AND os.pickup_approval_id=c.pickup_approval_id
 JOIN marketplace.commercial_merchant_seller_scopes ms ON ms.id=c.merchant_scope_id AND ms.merchant_account_id=merchant AND ms.seller_organisation_id=c.seller_organisation_id
 WHERE c.mode='test' AND c.offer_scope_id=offer AND c.pickup_slot_id=slot AND c.quantity=1
 AND buyer.user_id NOT IN(p_actor,assignment_row.reviewer_id,assignment_row.approver_id)
 AND gramsetu_test_private.synthetic_actor_current(buyer.user_id)
 AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_home_checkout_orders hx WHERE hx.order_id=c.order_id)
 AND NOT EXISTS(SELECT 1 FROM marketplace.organisation_members member WHERE member.user_id IN(p_actor,assignment_row.reviewer_id,assignment_row.approver_id) AND member.membership_status='ACTIVE' AND member.organisation_id IN(c.seller_organisation_id,loc.organisation_id))
 ),page AS(SELECT * FROM scoped ORDER BY created_at DESC,order_id LIMIT p_limit),
 public_rows AS(
 SELECT created_at,order_id,
 jsonb_build_object('workRef','GS-OPS-'||upper(substr(encode(gramsetu_actor_crypto.hmac(convert_to('GS-OPS-WORK-LABEL-v1|'||(m->>'profile_sha256')||'|'||p_actor::text||'|'||p_session||'|'||order_id::text,'UTF8'),k,'sha256'),'hex'),1,24)),
 'orderState',order_status) ||
 CASE WHEN p_action='LOGISTICS' THEN jsonb_build_object('reservationState',CASE WHEN consumed_at IS NOT NULL THEN 'CONSUMED' WHEN released_at IS NOT NULL THEN 'RELEASED' WHEN held_until<=observed THEN 'EXPIRED' ELSE 'HELD' END,
 'lotState',lot_status,'sellerAccepted',accepted,'packedRecorded',packed,'handoverRecorded',handed) ELSE '{}'::jsonb END AS row FROM page
 )
 SELECT jsonb_build_object('testOnly',true,'scope','SIGNED_PICKUP_ONLY','readOnly',true,'asOf',to_char(observed,'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),'totalOrders',(SELECT count(*) FROM scoped),'truncated',(SELECT count(*) FROM scoped)>p_limit,'rows',coalesce((SELECT jsonb_agg(row ORDER BY created_at DESC,order_id) FROM public_rows),'[]'::jsonb)) INTO result;
 IF floor(extract(epoch FROM clock_timestamp()))>=p_expiry OR clock_timestamp()>=assignment_row.valid_until THEN RAISE EXCEPTION '0238 elapsed authority' USING ERRCODE='42501';END IF;
 RETURN jsonb_build_object('authorized',true,'userId',p_actor,'sessionSha256',p_session,'action',p_action,'result',result);
END $$;
CREATE FUNCTION gramsetu_ops_work_runtime.orders(p_actor uuid,p_session text,p_limit integer,p_expiry bigint,p_mac text) RETURNS jsonb LANGUAGE sql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $$
 SELECT gramsetu_ops_work_private.project(p_actor,p_session,'ORDERS',p_limit,p_expiry,p_mac)
$$;
CREATE FUNCTION gramsetu_ops_work_runtime.logistics(p_actor uuid,p_session text,p_limit integer,p_expiry bigint,p_mac text) RETURNS jsonb LANGUAGE sql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $$
 SELECT gramsetu_ops_work_private.project(p_actor,p_session,'LOGISTICS',p_limit,p_expiry,p_mac)
$$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA gramsetu_ops_work_private,gramsetu_ops_work_runtime FROM PUBLIC,anonymous,authenticated,gs_test_commercial_ops_work_read;
GRANT USAGE ON SCHEMA gramsetu_ops_work_runtime TO gs_test_commercial_ops_work_read;
GRANT EXECUTE ON FUNCTION gramsetu_ops_work_runtime.challenge(),gramsetu_ops_work_runtime.orders(uuid,text,integer,bigint,text),gramsetu_ops_work_runtime.logistics(uuid,text,integer,bigint,text) TO gs_test_commercial_ops_work_read;
COMMIT;
