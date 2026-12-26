-- 0231 narrow TEST return grant issuance review only, no profile or grant rows.
BEGIN;
DO $pin$ BEGIN
 IF encode(sha256(convert_to(pg_get_functiondef('gramsetu_test_private.profile_current(text)'::regprocedure),'UTF8')),'hex')<>'6d74bb7936453985f42d959067fe2afc46a32cdf309c7012b8a7b7bf21bda636'
 OR (SELECT proacl::text FROM pg_proc WHERE oid='gramsetu_test_private.profile_current(text)'::regprocedure) IS DISTINCT FROM '{postgres=X/postgres,gs_ops_proof_owner=X/postgres,gs_live_actor_proof_owner=X/postgres,gs_live_actor_wrapper_owner=X/postgres}'
 OR EXISTS(SELECT 1 FROM gramsetu_test_private.profiles) OR gramsetu_actor_private.reviewed_actor_wiring() OR gramsetu_ops_private.reviewed_wiring()
 OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN('gs_test_ops_grant_issuer','gs_test_ops_grant_issuer_owner')) THEN RAISE EXCEPTION '0231 exact prerequisite denied';END IF;
END $pin$;
CREATE OR REPLACE FUNCTION gramsetu_test_private.profile_current(p_lane text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE p gramsetu_test_private.profiles; t gramsetu_test_private.authority_keys; a gramsetu_test_private.authority_keys;
 m jsonb; lane jsonb; now_s bigint:=floor(extract(epoch FROM clock_timestamp())); h text; msg text;
BEGIN
 IF p_lane IS NULL OR p_lane NOT IN('gs_live_customer_rpc','gs_live_seller_rpc','gs_ops_applicant_rpc','gs_ops_verifier_rpc','gs_ops_activator_rpc','gs_ops_catalogue_seller_rpc','gs_ops_catalogue_producer_rpc','gs_ops_catalogue_verifier_rpc','gs_ops_catalogue_publish_rpc','gs_ops_source_receive_rpc','gs_ops_source_inspect_rpc','gs_ops_custody_dispatch_rpc','gs_ops_custody_receive_rpc','gs_ops_aftercare_buyer_rpc','gs_ops_aftercare_seller_rpc','gs_ops_aftercare_counter_rpc','gs_ops_aftercare_support_rpc','gs_ops_aftercare_assign_rpc','gs_ops_packet_issuer','gs_payment_buyer_preflight','gs_refund_status_read','gs_refund_status_discovery','gs_public_collection_rpc','gs_test_commercial_statement_read','gs_test_ops_grant_issuer') OR current_database()!~'^gramsetu_stock_test_[a-f0-9]{12}$' OR current_setting('transaction_isolation',true) IS DISTINCT FROM 'read committed'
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
CREATE ROLE gs_test_ops_grant_issuer NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION;
CREATE ROLE gs_test_ops_grant_issuer_owner NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION;
CREATE SCHEMA gramsetu_return_issue_private;
CREATE SCHEMA gramsetu_return_issue_runtime;
REVOKE ALL ON SCHEMA gramsetu_return_issue_private,gramsetu_return_issue_runtime FROM PUBLIC,anonymous,authenticated;
CREATE TABLE gramsetu_return_issue_private.keys(profile_id uuid PRIMARY KEY REFERENCES gramsetu_test_private.profiles(id),key_material bytea NOT NULL CHECK(octet_length(key_material)=32));
CREATE TABLE gramsetu_return_issue_private.packets(
 id uuid PRIMARY KEY,profile_id uuid NOT NULL REFERENCES gramsetu_test_private.profiles(id),grant_id uuid UNIQUE NOT NULL,
 actor_id uuid NOT NULL REFERENCES neon_auth."user"(id),order_id uuid NOT NULL REFERENCES marketplace.orders(id),return_id uuid UNIQUE NOT NULL,
 offer_scope_id uuid NOT NULL REFERENCES marketplace.city_commercial_offer_scopes(id),
 args_sha256 text NOT NULL CHECK(args_sha256~'^[a-f0-9]{64}$'),review_evidence_sha256 text NOT NULL CHECK(review_evidence_sha256~'^[a-f0-9]{64}$'),
 valid_from timestamptz NOT NULL CHECK(isfinite(valid_from)),valid_until timestamptz NOT NULL CHECK(isfinite(valid_until) AND valid_until>valid_from),
 reviewer_key_id uuid NOT NULL REFERENCES gramsetu_test_private.authority_keys(id),approver_key_id uuid NOT NULL REFERENCES gramsetu_test_private.authority_keys(id),
 reviewer_mac text NOT NULL CHECK(reviewer_mac~'^[a-f0-9]{64}$'),approver_mac text NOT NULL CHECK(approver_mac~'^[a-f0-9]{64}$'),
 CHECK(reviewer_key_id<>approver_key_id),UNIQUE(profile_id,order_id)
);
CREATE TABLE gramsetu_return_issue_private.receipts(packet_id uuid PRIMARY KEY REFERENCES gramsetu_return_issue_private.packets(id),grant_id uuid UNIQUE NOT NULL REFERENCES gramsetu_ops_private.operation_grants(id),session_sha text NOT NULL CHECK(session_sha~'^[a-f0-9]{64}$'),issued_at timestamptz NOT NULL DEFAULT clock_timestamp());
CREATE TABLE gramsetu_return_issue_private.revocations(packet_id uuid PRIMARY KEY REFERENCES gramsetu_return_issue_private.packets(id),revoked_at timestamptz NOT NULL DEFAULT clock_timestamp());
ALTER TABLE gramsetu_return_issue_private.keys OWNER TO gs_test_ops_grant_issuer_owner;
ALTER TABLE gramsetu_return_issue_private.packets OWNER TO gs_test_ops_grant_issuer_owner;
ALTER TABLE gramsetu_return_issue_private.receipts OWNER TO gs_test_ops_grant_issuer_owner;
ALTER TABLE gramsetu_return_issue_private.revocations OWNER TO gs_test_ops_grant_issuer_owner;
REVOKE ALL ON ALL TABLES IN SCHEMA gramsetu_return_issue_private FROM PUBLIC,anonymous,authenticated,gs_test_ops_grant_issuer;
CREATE TRIGGER return_issue_keys_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON gramsetu_return_issue_private.keys FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();
CREATE TRIGGER return_issue_packet_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON gramsetu_return_issue_private.packets FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();
CREATE TRIGGER return_issue_receipt_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON gramsetu_return_issue_private.receipts FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();
CREATE TRIGGER return_issue_revocation_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON gramsetu_return_issue_private.revocations FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();
GRANT USAGE ON SCHEMA gramsetu_return_issue_private,gramsetu_return_issue_runtime,gramsetu_test_private,gramsetu_ops_private,gramsetu_actor_private,gramsetu_actor_crypto,marketplace TO gs_test_ops_grant_issuer_owner;
GRANT SELECT ON gramsetu_test_private.profiles,gramsetu_test_private.authority_keys TO gs_test_ops_grant_issuer_owner;
GRANT SELECT ON gramsetu_ops_private.lane_binding,gramsetu_ops_private.operation_grants TO gs_test_ops_grant_issuer_owner;
GRANT INSERT ON gramsetu_ops_private.operation_grants TO gs_test_ops_grant_issuer_owner;
GRANT UPDATE(revoked_at) ON gramsetu_ops_private.operation_grants TO gs_test_ops_grant_issuer_owner;
-- RLS-protected canonical owner query isolated in one boolean-only private helper; no runtime raw SELECT grants.
CREATE FUNCTION gramsetu_return_issue_private.owner_delivered_scope(p_actor uuid,p_order uuid,p_offer uuid) RETURNS boolean LANGUAGE sql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
 SELECT session_user='gs_test_ops_grant_issuer' AND current_database()~'^gramsetu_stock_test_[a-f0-9]{12}$' AND EXISTS(SELECT 1 FROM marketplace.city_commercial_checkout_orders c JOIN marketplace.orders o ON o.id=c.order_id JOIN marketplace.customer_profiles cp ON cp.id=o.customer_profile_id WHERE c.order_id=p_order AND c.offer_scope_id=p_offer AND c.mode='test' AND cp.user_id=p_actor AND o.order_status='DELIVERED')
$fn$;
REVOKE ALL ON FUNCTION gramsetu_return_issue_private.owner_delivered_scope(uuid,uuid,uuid) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION gramsetu_return_issue_private.owner_delivered_scope(uuid,uuid,uuid) TO gs_test_ops_grant_issuer_owner;
GRANT EXECUTE ON FUNCTION gramsetu_test_private.profile_current(text),gramsetu_test_private.actor_allowed(text,uuid),gramsetu_test_private.offer_matches(uuid),gramsetu_test_private.assert_binding(text,text,text,text,text,text,text,text,text,text,timestamptz),gramsetu_ops_private.independent_reviewers_current(uuid,uuid,timestamptz),gramsetu_ops_private.staff_lane_current(uuid,text),gramsetu_ops_private.grant_scope_sha(gramsetu_ops_private.operation_grants),gramsetu_actor_private.canonical_arg(jsonb,integer),gramsetu_actor_crypto.hmac(bytea,bytea,text) TO gs_test_ops_grant_issuer_owner;
CREATE FUNCTION gramsetu_return_issue_private.revoke_grant() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE p gramsetu_return_issue_private.packets; r gramsetu_return_issue_private.receipts;
BEGIN
 SELECT * INTO STRICT p FROM gramsetu_return_issue_private.packets WHERE id=NEW.packet_id FOR UPDATE;
 IF NEW.revoked_at<p.valid_from OR NEW.revoked_at>clock_timestamp() THEN RAISE EXCEPTION '0231 revocation time denied' USING ERRCODE='42501';END IF;
 SELECT * INTO r FROM gramsetu_return_issue_private.receipts WHERE packet_id=p.id;
 IF FOUND THEN
  UPDATE gramsetu_ops_private.operation_grants SET revoked_at=NEW.revoked_at WHERE id=r.grant_id AND id=p.grant_id AND lane='gs_ops_aftercare_buyer_rpc' AND actor_user_id=p.actor_id AND revoked_at IS NULL;
 END IF;
 RETURN NEW;
END $fn$;
ALTER FUNCTION gramsetu_return_issue_private.revoke_grant() OWNER TO gs_test_ops_grant_issuer_owner;
REVOKE ALL ON FUNCTION gramsetu_return_issue_private.revoke_grant() FROM PUBLIC,anonymous,authenticated;
CREATE TRIGGER return_issue_revoke BEFORE INSERT ON gramsetu_return_issue_private.revocations FOR EACH ROW EXECUTE FUNCTION gramsetu_return_issue_private.revoke_grant();
CREATE FUNCTION gramsetu_return_issue_private.current_profile() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
BEGIN
 IF session_user<>'gs_test_ops_grant_issuer' OR current_database()!~'^gramsetu_stock_test_[a-f0-9]{12}$' OR current_setting('transaction_isolation')<>'read committed' THEN RAISE EXCEPTION '0231 issuer scope denied' USING ERRCODE='42501';END IF;
 RETURN gramsetu_test_private.profile_current(session_user);
END $fn$;
ALTER FUNCTION gramsetu_return_issue_private.current_profile() OWNER TO gs_test_ops_grant_issuer_owner;
REVOKE ALL ON FUNCTION gramsetu_return_issue_private.current_profile() FROM PUBLIC,anonymous,authenticated;
CREATE FUNCTION gramsetu_return_issue_runtime.challenge() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE m jsonb:=gramsetu_return_issue_private.current_profile(); l jsonb;
BEGIN
 l:=m->'lanes'->session_user;
 RETURN jsonb_build_object('profile_sha256',m->>'profile_sha256','profile_id',m->>'profile_id','deployment_id',m->>'deployment_id','project',m->>'project','branch',m->>'branch','database',m->>'database','lane',session_user,'key_id',l->>'key_id','allowlist_sha256',l->>'allowlist_sha256','xid',pg_current_xact_id()::text,'pid',pg_backend_pid());
END $fn$;
ALTER FUNCTION gramsetu_return_issue_runtime.challenge() OWNER TO gs_test_ops_grant_issuer_owner;
REVOKE ALL ON FUNCTION gramsetu_return_issue_runtime.challenge() FROM PUBLIC,anonymous,authenticated;
CREATE FUNCTION gramsetu_return_issue_runtime.issue_return(p_packet uuid,p_actor uuid,p_session_sha text,p_nonce uuid,p_args_sha text,p_expiry bigint,p_mac text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE m jsonb:=gramsetu_return_issue_private.current_profile();l jsonb; k bytea; p gramsetu_return_issue_private.packets;r gramsetu_return_issue_private.receipts;
 pr gramsetu_test_private.profiles;t gramsetu_test_private.authority_keys;a gramsetu_test_private.authority_keys;g gramsetu_ops_private.operation_grants;b gramsetu_ops_private.lane_binding;
 packet_hash text; msg text; args_sha text;now_s bigint:=floor(extract(epoch FROM clock_timestamp()));
BEGIN
 l:=m->'lanes'->session_user;
 SELECT key_material INTO STRICT k FROM gramsetu_return_issue_private.keys WHERE profile_id=(m->>'profile_id')::uuid;
 IF encode(sha256(k),'hex') IS DISTINCT FROM l->>'key_sha256' OR p_actor IS NULL OR p_packet IS NULL OR p_nonce IS NULL OR p_session_sha IS NULL OR p_session_sha!~'^[a-f0-9]{64}$'
 OR p_args_sha IS NULL OR p_args_sha!~'^[a-f0-9]{64}$' OR p_mac IS NULL OR p_mac!~'^[a-f0-9]{64}$' OR p_expiry IS NULL OR p_expiry<=now_s OR p_expiry>now_s+20
 OR NOT gramsetu_test_private.actor_allowed(session_user,p_actor) OR NOT gramsetu_test_private.actor_allowed('gs_ops_aftercare_buyer_rpc',p_actor)
 THEN RAISE EXCEPTION '0231 issuer proof denied' USING ERRCODE='42501';END IF;
 msg:='GS-TEST-RETURN-ISSUER-v1|'||(m->>'profile_sha256')||'|'||(m->>'profile_id')||'|'||(m->>'deployment_id')||'|'||(m->>'project')||'|'||(m->>'branch')||'|'||(m->>'database')||'|'||session_user||'|'||(l->>'key_id')||'|'||(l->>'allowlist_sha256')||'|'||pg_current_xact_id()::text||'|'||pg_backend_pid()::text||'|'||p_session_sha||'|'||p_actor::text||'|'||p_packet::text||'|'||p_nonce::text||'|'||p_args_sha||'|'||p_expiry::text;
 IF encode(gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),k,'sha256'),'hex') IS DISTINCT FROM p_mac THEN RAISE EXCEPTION '0231 issuer proof denied' USING ERRCODE='42501';END IF;
 -- Serialize one packet/one grant, then recheck revocation under READ COMMITTED.
 SELECT * INTO STRICT p FROM gramsetu_return_issue_private.packets WHERE id=p_packet FOR UPDATE;
 IF p.profile_id::text IS DISTINCT FROM m->>'profile_id' OR p.actor_id<>p_actor OR p.return_id<>p_nonce OR p.args_sha256<>p_args_sha OR p.offer_scope_id::text IS DISTINCT FROM m->>'offer_scope_id'
 OR p.valid_from>clock_timestamp() OR p.valid_until<=clock_timestamp() OR p.valid_until>to_timestamp((m->>'valid_until')::bigint)
 OR EXISTS(SELECT 1 FROM gramsetu_return_issue_private.revocations WHERE packet_id=p.id)
 OR NOT gramsetu_test_private.offer_matches(p.offer_scope_id) OR NOT gramsetu_ops_private.staff_lane_current(p_actor,'gs_ops_aftercare_buyer_rpc')
 OR gramsetu_return_issue_private.owner_delivered_scope(p.actor_id,p.order_id,p.offer_scope_id) IS DISTINCT FROM true
 THEN RAISE EXCEPTION '0231 packet scope denied' USING ERRCODE='42501';END IF;
 args_sha:=encode(sha256(convert_to(gramsetu_actor_private.canonical_arg(jsonb_build_object('p_order_id',p.order_id,'p_return_id',p.return_id,'p_quantity',1,'p_reason_code','WRONG_ITEM','p_note',NULL,'p_confirmed',true)),'UTF8')),'hex');
 IF args_sha IS DISTINCT FROM p.args_sha256 THEN RAISE EXCEPTION '0231 exact typed return args denied' USING ERRCODE='42501';END IF;
 SELECT * INTO STRICT pr FROM gramsetu_test_private.profiles WHERE id=p.profile_id;
 SELECT * INTO STRICT t FROM gramsetu_test_private.authority_keys WHERE id=p.reviewer_key_id;
 SELECT * INTO STRICT a FROM gramsetu_test_private.authority_keys WHERE id=p.approver_key_id;
 IF pr.reviewer_key_id<>t.id OR pr.approver_key_id<>a.id OR t.authority_role<>'VERIFIER' OR a.authority_role<>'OPERATIONS_ADMIN' OR t.authority_user_id=p_actor OR a.authority_user_id=p_actor OR t.authority_user_id=a.authority_user_id OR t.key_material=a.key_material OR k=t.key_material OR k=a.key_material OR t.valid_from>p.valid_from OR a.valid_from>p.valid_from OR least(t.valid_until,a.valid_until)<p.valid_until OR NOT gramsetu_ops_private.independent_reviewers_current(t.authority_user_id,a.authority_user_id,p.valid_from) THEN RAISE EXCEPTION '0231 independent approvers denied' USING ERRCODE='42501';END IF;
 packet_hash:=encode(sha256(convert_to(gramsetu_actor_private.canonical_arg(jsonb_build_object('packet',p.id,'profile',p.profile_id,'grant',p.grant_id,'actor',p.actor_id,'order',p.order_id,'return',p.return_id,'offer',p.offer_scope_id,'args_sha',p.args_sha256,'review_evidence_sha',p.review_evidence_sha256,'valid_from_us',floor(extract(epoch FROM p.valid_from)*1000000)::bigint,'valid_until_us',floor(extract(epoch FROM p.valid_until)*1000000)::bigint)),'UTF8')),'hex');
 msg:='GS-TEST-RETURN-PACKET-v1|'||(m->>'profile_sha256')||'|'||packet_hash||'|'||t.id::text||'|'||a.id::text;
 IF encode(gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),t.key_material,'sha256'),'hex') IS DISTINCT FROM p.reviewer_mac OR encode(gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),a.key_material,'sha256'),'hex') IS DISTINCT FROM p.approver_mac THEN RAISE EXCEPTION '0231 independent packet signatures denied' USING ERRCODE='42501';END IF;
 SELECT * INTO STRICT b FROM gramsetu_ops_private.lane_binding WHERE lane='gs_ops_aftercare_buyer_rpc';
 IF b.revoked_at IS NOT NULL OR b.valid_until<p.valid_until OR b.valid_from>p.valid_from OR b.project_id IS DISTINCT FROM m->>'project' OR b.branch_id IS DISTINCT FROM m->>'branch' OR b.database_name IS DISTINCT FROM m->>'database' OR b.deployment_id IS DISTINCT FROM m->>'deployment_id' THEN RAISE EXCEPTION '0231 grant binding denied' USING ERRCODE='42501';END IF;
 PERFORM gramsetu_test_private.assert_binding(b.lane,b.project_id,b.branch_id,b.database_name,b.deployment_id,b.key_id,b.transport_review_sha256,b.role_review_sha256,b.allowlist_sha256,encode(sha256(b.key_material),'hex'),b.valid_until);
 SELECT * INTO r FROM gramsetu_return_issue_private.receipts WHERE packet_id=p.id;
 IF FOUND THEN
  SELECT * INTO STRICT g FROM gramsetu_ops_private.operation_grants WHERE id=r.grant_id AND id=p.grant_id;
  IF r.session_sha<>p_session_sha OR g.revoked_at IS NOT NULL OR g.valid_until<=clock_timestamp() OR g.actor_user_id<>p_actor OR g.approved_args_sha256<>p_args_sha OR g.scope_sha256<>gramsetu_ops_private.grant_scope_sha(g) THEN RAISE EXCEPTION '0231 replay denied' USING ERRCODE='42501';END IF;
  RETURN jsonb_build_object('status','ALREADY_ISSUED','grantId',g.id,'scopeSha256',g.scope_sha256,'requestId',p.return_id);
 END IF;
 g.id:=p.grant_id;g.lane:='gs_ops_aftercare_buyer_rpc';g.actor_user_id:=p_actor;g.operation:='request_my_city_commercial_return';g.resource_kind:='aftercare_order';g.resource_id:=p.order_id;g.policy_id:=p.offer_scope_id;g.approved_args_sha256:=args_sha;g.review_evidence_sha256:=p.review_evidence_sha256;g.independent_reviewer_id:=t.authority_user_id;g.independent_approver_id:=a.authority_user_id;g.valid_from:=p.valid_from;g.valid_until:=p.valid_until;g.scope_sha256:=gramsetu_ops_private.grant_scope_sha(g);
 INSERT INTO gramsetu_ops_private.operation_grants SELECT (g).*;
 INSERT INTO gramsetu_return_issue_private.receipts(packet_id,grant_id,session_sha) VALUES(p.id,g.id,p_session_sha);
 RETURN jsonb_build_object('status','ISSUED','grantId',g.id,'scopeSha256',g.scope_sha256,'requestId',p.return_id);
END $fn$;
ALTER FUNCTION gramsetu_return_issue_runtime.issue_return(uuid,uuid,text,uuid,text,bigint,text) OWNER TO gs_test_ops_grant_issuer_owner;
REVOKE ALL ON FUNCTION gramsetu_return_issue_runtime.issue_return(uuid,uuid,text,uuid,text,bigint,text) FROM PUBLIC,anonymous,authenticated;
GRANT USAGE ON SCHEMA gramsetu_return_issue_runtime TO gs_test_ops_grant_issuer;
GRANT EXECUTE ON FUNCTION gramsetu_return_issue_runtime.challenge(),gramsetu_return_issue_runtime.issue_return(uuid,uuid,text,uuid,text,bigint,text) TO gs_test_ops_grant_issuer;
COMMIT;
