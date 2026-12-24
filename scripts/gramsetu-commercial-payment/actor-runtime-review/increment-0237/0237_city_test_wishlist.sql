-- 0237 exact signed TEST buyer wishlist, one verified anchor reference only. No commercial operations.
BEGIN;
DO $pin$ DECLARE r record; BEGIN
 IF EXISTS(SELECT 1 FROM gramsetu_test_private.profiles) OR gramsetu_actor_private.reviewed_actor_wiring() OR gramsetu_ops_private.reviewed_wiring() OR gramsetu_actor_private.live_core_cutover_enabled() THEN RAISE EXCEPTION '0237 closed baseline required';END IF;
 FOR r IN SELECT * FROM(VALUES
 ('gramsetu_test_private.profile_current(text)','c1f83578d72dd469392057c7a7fdc14acca8eccccd667faa50709b597db5d385','{postgres=X/postgres,gs_ops_proof_owner=X/postgres,gs_live_actor_proof_owner=X/postgres,gs_live_actor_wrapper_owner=X/postgres,gs_test_ops_grant_issuer_owner=X/postgres}'),
 ('marketplace.city_commercial_offer_scope_is_current(uuid,boolean)','757d4e5598b870358e9d0ee2525caccd42ff6c02d35dd1177dc422a410c23cd3','{postgres=X/postgres}')
 )x(sig,h,acl_) LOOP
 IF NOT EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid=to_regprocedure(r.sig) AND encode(sha256(convert_to(pg_get_functiondef(p.oid),'UTF8')),'hex')=r.h AND p.proacl::text IS NOT DISTINCT FROM r.acl_ AND pg_get_userbyid(p.proowner)='postgres') THEN RAISE EXCEPTION '0237 source drift %',r.sig;END IF;
 END LOOP;
END $pin$;
CREATE ROLE gs_test_wishlist NOLOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS;
CREATE SCHEMA gramsetu_wishlist_private;CREATE SCHEMA gramsetu_wishlist_runtime;
REVOKE ALL ON SCHEMA gramsetu_wishlist_private,gramsetu_wishlist_runtime FROM PUBLIC,anonymous,authenticated;
CREATE TABLE gramsetu_wishlist_private.keys(profile_id uuid PRIMARY KEY REFERENCES gramsetu_test_private.profiles(id),key_material bytea NOT NULL CHECK(octet_length(key_material)=32));
CREATE TABLE gramsetu_wishlist_private.saved(profile_id uuid NOT NULL REFERENCES gramsetu_test_private.profiles(id),actor_id uuid NOT NULL REFERENCES neon_auth."user"(id),scope_id uuid NOT NULL REFERENCES marketplace.city_commercial_offer_scopes(id),sku_id uuid NOT NULL REFERENCES marketplace.product_skus(id),product_name text NOT NULL CHECK(length(btrim(product_name)) BETWEEN 1 AND 150),saved_at timestamptz NOT NULL DEFAULT clock_timestamp(),PRIMARY KEY(profile_id,actor_id,scope_id));
CREATE TABLE gramsetu_wishlist_private.requests(profile_id uuid NOT NULL REFERENCES gramsetu_test_private.profiles(id),actor_id uuid NOT NULL REFERENCES neon_auth."user"(id),request_id uuid NOT NULL,action text NOT NULL CHECK(action IN('ADD','REMOVE')),handle_sha256 text NOT NULL CHECK(handle_sha256~'^[a-f0-9]{64}$'),recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),PRIMARY KEY(profile_id,actor_id,request_id));
DO $$DECLARE n text;BEGIN FOREACH n IN ARRAY ARRAY['keys','saved','requests'] LOOP EXECUTE format('ALTER TABLE gramsetu_wishlist_private.%I ENABLE ROW LEVEL SECURITY',n);EXECUTE format('REVOKE ALL ON gramsetu_wishlist_private.%I FROM PUBLIC,anonymous,authenticated,gs_test_wishlist',n);END LOOP;END $$;
CREATE TRIGGER wishlist_key_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON gramsetu_wishlist_private.keys FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();
CREATE TRIGGER wishlist_request_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON gramsetu_wishlist_private.requests FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();
CREATE OR REPLACE FUNCTION gramsetu_test_private.profile_current(p_lane text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE p gramsetu_test_private.profiles; t gramsetu_test_private.authority_keys; a gramsetu_test_private.authority_keys;
 m jsonb; lane jsonb; now_s bigint:=floor(extract(epoch FROM clock_timestamp())); h text; msg text;
BEGIN
 IF p_lane IS NULL OR p_lane NOT IN('gs_live_customer_rpc','gs_live_seller_rpc','gs_ops_applicant_rpc','gs_ops_verifier_rpc','gs_ops_activator_rpc','gs_ops_catalogue_seller_rpc','gs_ops_catalogue_producer_rpc','gs_ops_catalogue_verifier_rpc','gs_ops_catalogue_publish_rpc','gs_ops_source_receive_rpc','gs_ops_source_inspect_rpc','gs_ops_custody_dispatch_rpc','gs_ops_custody_receive_rpc','gs_ops_aftercare_buyer_rpc','gs_ops_aftercare_seller_rpc','gs_ops_aftercare_counter_rpc','gs_ops_aftercare_support_rpc','gs_ops_aftercare_assign_rpc','gs_ops_packet_issuer','gs_payment_buyer_preflight','gs_refund_status_read','gs_refund_status_discovery','gs_public_collection_rpc','gs_test_commercial_statement_read','gs_test_ops_grant_issuer','gs_test_commercial_offer_preview','gs_test_saved_address_read','gs_test_commercial_ops_health','gs_test_wishlist') OR current_database()!~'^gramsetu_stock_test_[a-f0-9]{12}$' OR current_setting('transaction_isolation',true) IS DISTINCT FROM 'read committed'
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

CREATE FUNCTION gramsetu_wishlist_private.binding() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE m jsonb;k bytea;BEGIN IF session_user<>'gs_test_wishlist' THEN RAISE EXCEPTION '0237 lane denied' USING ERRCODE='42501';END IF;
 m:=gramsetu_test_private.profile_current(session_user);SELECT key_material INTO k FROM gramsetu_wishlist_private.keys WHERE profile_id=(m->>'profile_id')::uuid FOR SHARE;
 IF k IS NULL OR encode(sha256(k),'hex') IS DISTINCT FROM m->'lanes'->session_user->>'key_sha256' OR m->'lanes'->session_user->>'allowlist_sha256' IS DISTINCT FROM 'bf1c010cc34c1b22de9be70382b66835ccd6eb0ee7bbaff5a0fa7cbe406da0bc' THEN RAISE EXCEPTION '0237 key denied' USING ERRCODE='42501';END IF;RETURN m;END $$;
CREATE FUNCTION gramsetu_wishlist_runtime.challenge() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE m jsonb:=gramsetu_wishlist_private.binding();l jsonb:=m->'lanes'->session_user;BEGIN RETURN jsonb_build_object('test_profile_sha256',m->>'profile_sha256','lane',session_user,'key_id',l->>'key_id','transport_review_sha256',l->>'transport_review_sha256','role_review_sha256',l->>'role_review_sha256','allowlist_sha256',l->>'allowlist_sha256','xid',pg_current_xact_id()::text,'pid',pg_backend_pid());END $$;
-- Current verified reference eligibility, not new-sale, inventory, quote, delivery or price approval.
CREATE FUNCTION gramsetu_wishlist_private.reference(m jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE v record;s uuid:=(m->>'offer_scope_id')::uuid;BEGIN
 IF marketplace.city_commercial_offer_scope_is_current(s,false) IS DISTINCT FROM true THEN RETURN NULL;END IF;
 SELECT sku.id,sku.product_name INTO v FROM marketplace.city_commercial_offer_scopes sc
 JOIN marketplace.seller_listings l ON l.id=sc.listing_id JOIN marketplace.product_skus sku ON sku.id=l.product_sku_id
 JOIN marketplace.commercial_merchant_seller_scopes ms ON ms.id=sc.merchant_scope_id JOIN marketplace.commercial_merchant_accounts ma ON ma.id=ms.merchant_account_id
 JOIN marketplace.partner_pickup_site_approvals pa ON pa.id=sc.pickup_approval_id JOIN marketplace.assisted_pickup_slots slot ON slot.pickup_location_id=pa.pickup_location_id
 WHERE sc.id=s AND sc.mode='test' AND sku.product_status='ACTIVE' AND l.listing_status='PUBLISHED' AND ma.mode='test' AND ma.id::text=m->>'merchant_account_id' AND ma.provider_account_id=m->>'provider_account_id' AND slot.id::text=m->>'pickup_slot_id' AND length(btrim(sku.product_name)) BETWEEN 1 AND 150 FOR SHARE OF sc,l,sku,ms,ma,pa,slot;
 IF NOT FOUND THEN RETURN NULL;END IF;RETURN jsonb_build_object('sku',v.id,'name',v.product_name);END $$;
CREATE FUNCTION gramsetu_wishlist_runtime.act(p_actor uuid,p_session text,p_action text,p_handle text,p_request uuid,p_expiry bigint,p_mac text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE m jsonb:=gramsetu_wishlist_private.binding();l jsonb:=m->'lanes'->session_user;k bytea;now_s bigint:=floor(extract(epoch FROM clock_timestamp()));msg text;expected bytea;buyer uuid;pid uuid:=(m->>'profile_id')::uuid;scope_id_ uuid:=(m->>'offer_scope_id')::uuid;ref jsonb;h text;saved_ gramsetu_wishlist_private.saved;old gramsetu_wishlist_private.requests;candidate jsonb:=NULL;rows_ jsonb:='[]'::jsonb;current_ boolean;request_hash text;
BEGIN
 IF p_actor IS NULL OR coalesce(p_session,'')!~'^[a-f0-9]{64}$' OR coalesce(p_mac,'')!~'^[a-f0-9]{64}$' OR p_action IS NULL OR p_action NOT IN('LIST','ADD','REMOVE') OR (p_action='LIST' AND (p_handle IS NOT NULL OR p_request IS NOT NULL)) OR (p_action<>'LIST' AND (coalesce(p_handle,'')!~'^[a-f0-9]{64}$' OR p_request IS NULL)) OR p_expiry IS NULL OR p_expiry<=now_s OR p_expiry>now_s+20 THEN RAISE EXCEPTION '0237 proof denied' USING ERRCODE='42501';END IF;
 SELECT key_material INTO STRICT k FROM gramsetu_wishlist_private.keys WHERE profile_id=pid FOR SHARE;
 msg:='GS-TEST-WISHLIST-v1|'||(m->>'profile_sha256')||'|'||session_user||'|'||(l->>'key_id')||'|'||(l->>'transport_review_sha256')||'|'||(l->>'role_review_sha256')||'|'||(l->>'allowlist_sha256')||'|'||pg_current_xact_id()::text||'|'||pg_backend_pid()::text||'|'||p_session||'|'||p_actor::text||'|'||p_action||'|'||coalesce(p_handle,'-')||'|'||coalesce(p_request::text,'-')||'|'||p_expiry::text;
 expected:=gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),k,'sha256');IF gramsetu_actor_crypto.digest(expected,'sha256')<>gramsetu_actor_crypto.digest(decode(p_mac,'hex'),'sha256') OR gramsetu_test_private.actor_allowed(session_user,p_actor) IS DISTINCT FROM true THEN RAISE EXCEPTION '0237 actor proof denied' USING ERRCODE='42501';END IF;
 -- Actor-owned profile row serializes writes; read shares. No caller-selected SKU or profile.
 IF p_action='LIST' THEN SELECT id INTO buyer FROM marketplace.customer_profiles WHERE user_id=p_actor FOR SHARE;ELSE SELECT id INTO buyer FROM marketplace.customer_profiles WHERE user_id=p_actor FOR UPDATE;END IF;
 IF buyer IS NULL THEN RAISE EXCEPTION '0237 buyer required' USING ERRCODE='42501';END IF;
 h:=encode(gramsetu_actor_crypto.hmac(convert_to('GS-TEST-WISHLIST-HANDLE-v1|'||(m->>'profile_sha256')||'|'||p_actor::text||'|'||scope_id_::text,'UTF8'),k,'sha256'),'hex');
 SELECT * INTO saved_ FROM gramsetu_wishlist_private.saved WHERE profile_id=pid AND actor_id=p_actor AND scope_id=scope_id_ FOR SHARE;
 ref:=gramsetu_wishlist_private.reference(m);
 IF p_action<>'LIST' THEN
  IF p_handle IS DISTINCT FROM h THEN RAISE EXCEPTION '0237 handle denied' USING ERRCODE='42501';END IF;
  request_hash:=encode(sha256(convert_to(h,'UTF8')),'hex');
  SELECT * INTO old FROM gramsetu_wishlist_private.requests WHERE profile_id=pid AND actor_id=p_actor AND request_id=p_request FOR SHARE;
  IF FOUND THEN IF (old.action,old.handle_sha256) IS DISTINCT FROM(p_action,request_hash) THEN RAISE EXCEPTION '0237 request conflict' USING ERRCODE='22023';END IF;
  ELSE
   -- A saved withdrawn item may be removed. A new add needs current verified reference.
   IF p_action='ADD' THEN
    IF ref IS NULL OR saved_.sku_id IS NOT NULL AND saved_.sku_id::text IS DISTINCT FROM ref->>'sku' THEN RAISE EXCEPTION '0237 current reference required' USING ERRCODE='42501';END IF;
    INSERT INTO gramsetu_wishlist_private.saved(profile_id,actor_id,scope_id,sku_id,product_name) VALUES(pid,p_actor,scope_id_,(ref->>'sku')::uuid,ref->>'name') ON CONFLICT DO NOTHING;
   ELSE DELETE FROM gramsetu_wishlist_private.saved WHERE profile_id=pid AND actor_id=p_actor AND scope_id=scope_id_;
   END IF;
   INSERT INTO gramsetu_wishlist_private.requests(profile_id,actor_id,request_id,action,handle_sha256) VALUES(pid,p_actor,p_request,p_action,request_hash);
  END IF;
  SELECT * INTO saved_ FROM gramsetu_wishlist_private.saved WHERE profile_id=pid AND actor_id=p_actor AND scope_id=scope_id_ FOR SHARE;
 END IF;
 current_:=ref IS NOT NULL AND (saved_.sku_id IS NULL OR saved_.sku_id::text=ref->>'sku');
 IF current_ THEN candidate:=jsonb_build_object('handle',h,'productName',ref->>'name','saved',saved_.sku_id IS NOT NULL,'reviewCurrent',true);END IF;
 IF saved_.sku_id IS NOT NULL THEN rows_:=jsonb_build_array(jsonb_build_object('handle',h,'productName',CASE WHEN current_ THEN ref->>'name' ELSE saved_.product_name END,'saved',true,'reviewCurrent',current_));END IF;
 IF p_expiry<=floor(extract(epoch FROM clock_timestamp())) OR (m->>'valid_until')::bigint<=floor(extract(epoch FROM clock_timestamp())) THEN RAISE EXCEPTION '0237 expired before result' USING ERRCODE='42501';END IF;
 RETURN jsonb_build_object('authorized',true,'userId',p_actor,'sessionSha256',p_session,'action',p_action,'requestId',p_request,'result',jsonb_build_object('testOnly',true,'candidate',candidate,'rows',rows_,'checkoutAllowed',false));
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA gramsetu_wishlist_private,gramsetu_wishlist_runtime FROM PUBLIC,anonymous,authenticated,gs_test_wishlist;
GRANT USAGE ON SCHEMA gramsetu_wishlist_runtime TO gs_test_wishlist;
GRANT EXECUTE ON FUNCTION gramsetu_wishlist_runtime.challenge(),gramsetu_wishlist_runtime.act(uuid,text,text,text,uuid,bigint,text) TO gs_test_wishlist;
COMMIT;
