-- 0235 signed TEST buyer-owned reviewed address summary: no HOME booking, confirmation or mutation.
BEGIN;
DO $pin$ DECLARE r record; BEGIN
 IF EXISTS(SELECT 1 FROM gramsetu_test_private.profiles) OR gramsetu_actor_private.reviewed_actor_wiring() OR gramsetu_ops_private.reviewed_wiring() OR gramsetu_actor_private.live_core_cutover_enabled() THEN RAISE EXCEPTION '0235 closed baseline required';END IF;
 FOR r IN SELECT * FROM(VALUES
 ('gramsetu_test_private.profile_current(text)','5c5d6d84bbddfaeb55457976ed32fd59329e4d1eeabc5adad1fabfb07a18ea75','{postgres=X/postgres,gs_ops_proof_owner=X/postgres,gs_live_actor_proof_owner=X/postgres,gs_live_actor_wrapper_owner=X/postgres,gs_test_ops_grant_issuer_owner=X/postgres}'),
 ('marketplace.list_my_city_commercial_home_address_reviews()','6e591f3ec71df63de3b166def8d8b87e271a889375377c3542bcadf2e71afa8d','{postgres=X/postgres,authenticated=X/postgres}'),
 ('marketplace.city_commercial_home_address_digest(uuid)','d7a6b35a3521d3b64534fcfd120f222e2140d0ad3c58a42165ca71b63332a5eb','{postgres=X/postgres}')
 )x(sig,h,acl_) LOOP
 IF NOT EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid=to_regprocedure(r.sig) AND encode(sha256(convert_to(pg_get_functiondef(p.oid),'UTF8')),'hex')=r.h AND p.proacl::text IS NOT DISTINCT FROM r.acl_ AND pg_get_userbyid(p.proowner)='postgres') THEN RAISE EXCEPTION '0235 source drift %',r.sig;END IF;
 END LOOP;
END $pin$;
CREATE ROLE gs_test_saved_address_read NOLOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS;
CREATE SCHEMA gramsetu_address_read_private;
CREATE SCHEMA gramsetu_address_read_runtime;
REVOKE ALL ON SCHEMA gramsetu_address_read_private,gramsetu_address_read_runtime FROM PUBLIC,anonymous,authenticated;
CREATE TABLE gramsetu_address_read_private.keys(profile_id uuid PRIMARY KEY REFERENCES gramsetu_test_private.profiles(id),key_material bytea NOT NULL CHECK(octet_length(key_material)=32));
ALTER TABLE gramsetu_address_read_private.keys ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON gramsetu_address_read_private.keys FROM PUBLIC,anonymous,authenticated,gs_test_saved_address_read;
CREATE TRIGGER address_read_key_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON gramsetu_address_read_private.keys FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();
CREATE OR REPLACE FUNCTION gramsetu_test_private.profile_current(p_lane text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE p gramsetu_test_private.profiles; t gramsetu_test_private.authority_keys; a gramsetu_test_private.authority_keys;
 m jsonb; lane jsonb; now_s bigint:=floor(extract(epoch FROM clock_timestamp())); h text; msg text;
BEGIN
 IF p_lane IS NULL OR p_lane NOT IN('gs_live_customer_rpc','gs_live_seller_rpc','gs_ops_applicant_rpc','gs_ops_verifier_rpc','gs_ops_activator_rpc','gs_ops_catalogue_seller_rpc','gs_ops_catalogue_producer_rpc','gs_ops_catalogue_verifier_rpc','gs_ops_catalogue_publish_rpc','gs_ops_source_receive_rpc','gs_ops_source_inspect_rpc','gs_ops_custody_dispatch_rpc','gs_ops_custody_receive_rpc','gs_ops_aftercare_buyer_rpc','gs_ops_aftercare_seller_rpc','gs_ops_aftercare_counter_rpc','gs_ops_aftercare_support_rpc','gs_ops_aftercare_assign_rpc','gs_ops_packet_issuer','gs_payment_buyer_preflight','gs_refund_status_read','gs_refund_status_discovery','gs_public_collection_rpc','gs_test_commercial_statement_read','gs_test_ops_grant_issuer','gs_test_commercial_offer_preview','gs_test_saved_address_read') OR current_database()!~'^gramsetu_stock_test_[a-f0-9]{12}$' OR current_setting('transaction_isolation',true) IS DISTINCT FROM 'read committed'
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

CREATE FUNCTION gramsetu_address_read_private.binding() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE m jsonb;k bytea;
BEGIN
 IF session_user<>'gs_test_saved_address_read' THEN RAISE EXCEPTION '0235 isolated lane required' USING ERRCODE='42501';END IF;
 m:=gramsetu_test_private.profile_current(session_user);
 SELECT key_material INTO k FROM gramsetu_address_read_private.keys WHERE profile_id=(m->>'profile_id')::uuid FOR SHARE;
 IF k IS NULL OR encode(sha256(k),'hex') IS DISTINCT FROM m->'lanes'->session_user->>'key_sha256' OR m->'lanes'->session_user->>'allowlist_sha256' IS DISTINCT FROM '424ae7f48436918ac3ace0f4c02968d503b40748588580f3832e09a9940bf236' THEN RAISE EXCEPTION '0235 proof pin denied' USING ERRCODE='42501';END IF;RETURN m;
END $$;
CREATE FUNCTION gramsetu_address_read_runtime.challenge() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE m jsonb:=gramsetu_address_read_private.binding();l jsonb:=m->'lanes'->session_user;
BEGIN RETURN jsonb_build_object('test_profile_sha256',m->>'profile_sha256','lane',session_user,'key_id',l->>'key_id','transport_review_sha256',l->>'transport_review_sha256','role_review_sha256',l->>'role_review_sha256','allowlist_sha256',l->>'allowlist_sha256','xid',pg_current_xact_id()::text,'pid',pg_backend_pid());END $$;
CREATE FUNCTION gramsetu_address_read_runtime.list_reviews(p_actor uuid,p_session text,p_offset integer,p_expiry bigint,p_mac text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE m jsonb:=gramsetu_address_read_private.binding();l jsonb:=m->'lanes'->session_user;k bytea;now_s bigint:=floor(extract(epoch FROM clock_timestamp()));msg text;expected bytea;buyer uuid;v record;rows_ jsonb:='[]'::jsonb; count_ integer:=0;next_ integer:=NULL;
BEGIN
 IF p_actor IS NULL OR coalesce(p_session,'')!~'^[a-f0-9]{64}$' OR coalesce(p_mac,'')!~'^[a-f0-9]{64}$' OR p_offset IS NULL OR p_offset NOT BETWEEN 0 AND 1000 OR p_offset%20<>0 OR p_expiry IS NULL OR p_expiry<=now_s OR p_expiry>now_s+20 THEN RAISE EXCEPTION '0235 proof denied' USING ERRCODE='42501';END IF;
 SELECT key_material INTO STRICT k FROM gramsetu_address_read_private.keys WHERE profile_id=(m->>'profile_id')::uuid FOR SHARE;
 msg:='GS-TEST-SAVED-ADDRESS-v1|'||(m->>'profile_sha256')||'|'||session_user||'|'||(l->>'key_id')||'|'||(l->>'transport_review_sha256')||'|'||(l->>'role_review_sha256')||'|'||(l->>'allowlist_sha256')||'|'||pg_current_xact_id()::text||'|'||pg_backend_pid()::text||'|'||p_session||'|'||p_actor::text||'|'||p_offset::text||'|'||p_expiry::text;
 expected:=gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),k,'sha256');
 IF gramsetu_actor_crypto.digest(expected,'sha256')<>gramsetu_actor_crypto.digest(decode(p_mac,'hex'),'sha256') OR gramsetu_test_private.actor_allowed(session_user,p_actor) IS DISTINCT FROM true THEN RAISE EXCEPTION '0235 actor proof denied' USING ERRCODE='42501';END IF;
 SELECT c.id INTO buyer FROM marketplace.customer_profiles c WHERE c.user_id=p_actor FOR SHARE;
 IF buyer IS NULL THEN RAISE EXCEPTION '0235 buyer required' USING ERRCODE='42501';END IF;
 -- Exact canonical owner join, status semantics and source digest retained. No current_auth substitution, no mutation.
 FOR v IN SELECT r.id,r.address_id,a.district,a.pincode,r.reviewed_at,r.expires_at,r.revoked_at,r.reviewer_id,r.address_snapshot_sha256,
  c.review_id IS NOT NULL AS confirmed
 FROM marketplace.city_commercial_home_address_reviews r
 JOIN marketplace.customer_addresses a ON a.id=r.address_id AND a.customer_profile_id=buyer
 LEFT JOIN marketplace.city_commercial_home_address_confirmations c ON c.review_id=r.id AND c.actor_user_id=p_actor
 WHERE r.customer_profile_id=buyer AND a.state='Madhya Pradesh' AND a.pincode~'^[1-9][0-9]{5}$' AND length(btrim(a.district)) BETWEEN 1 AND 100
 ORDER BY r.reviewed_at DESC,r.id OFFSET p_offset LIMIT 21 FOR SHARE OF r,a
 LOOP
  count_:=count_+1;IF count_>20 THEN IF p_offset<1000 THEN next_:=p_offset+20;END IF;EXIT;END IF;
  rows_:=rows_||jsonb_build_array(jsonb_build_object('label','GS-ADR-'||upper(substr(encode(gramsetu_actor_crypto.hmac(convert_to('GS-TEST-ADDRESS-LABEL-v1|'||(m->>'profile_sha256')||'|'||p_actor::text||'|'||v.id::text,'UTF8'),k,'sha256'),'hex'),1,12)),
  'district',v.district,'pincode',v.pincode,'confirmed',v.confirmed,'reviewCurrent',coalesce(v.revoked_at IS NULL AND v.reviewed_at<=clock_timestamp() AND v.expires_at>clock_timestamp() AND v.reviewer_id<>p_actor AND marketplace.city_commercial_home_address_digest(v.address_id)=v.address_snapshot_sha256 AND EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=v.reviewer_id AND platform_role='VERIFIER' AND revoked_at IS NULL),false)));
 END LOOP;
 RETURN jsonb_build_object('authorized',true,'userId',p_actor,'sessionSha256',p_session,'offset',p_offset,'result',jsonb_build_object('testOnly',true,'rows',rows_,'nextOffset',next_,'homeBookingEnabled',false));
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA gramsetu_address_read_private,gramsetu_address_read_runtime FROM PUBLIC,anonymous,authenticated,gs_test_saved_address_read;
GRANT USAGE ON SCHEMA gramsetu_address_read_runtime TO gs_test_saved_address_read;
GRANT EXECUTE ON FUNCTION gramsetu_address_read_runtime.challenge(),gramsetu_address_read_runtime.list_reviews(uuid,text,integer,bigint,text) TO gs_test_saved_address_read;
COMMIT;
