-- 0225 REVIEW candidate, explicit signed TEST profile only. Exact prior closed 0223/24.
BEGIN;
DO $pin$ DECLARE r record;BEGIN
 IF gramsetu_actor_private.reviewed_actor_wiring() OR gramsetu_ops_private.reviewed_wiring() OR gramsetu_actor_private.live_core_cutover_enabled() OR EXISTS(SELECT 1 FROM gramsetu_actor_private.binding) OR EXISTS(SELECT 1 FROM gramsetu_ops_private.lane_binding) OR EXISTS(SELECT 1 FROM gramsetu_ops_private.operation_grants) THEN RAISE EXCEPTION '0225 requires closed empty baseline';END IF;
 FOR r IN SELECT * FROM(VALUES ('gramsetu_actor_private.current_binding()','772b71fc1e4f12074f6546405ed963f62a67735070c1fa868adc801a1839a35a','{gs_live_actor_proof_owner=X/gs_live_actor_proof_owner}','gs_live_actor_proof_owner'),
('gramsetu_actor_private.filter_order_list(uuid,uuid,jsonb,integer)','198b813aae9ad9d8aa3ab26c86f47c45c46c22dd790ceca0889a3bc7516bd22b','{postgres=X/postgres,gs_live_actor_wrapper_owner=X/postgres}','postgres'),
('gramsetu_actor_private.read_exact_submit_replay(uuid,uuid,uuid,uuid,uuid,integer,jsonb,text)','30e7fca50db5b8ea5167d0fb7cd40c27b06edfc801181bcb55471f78ddbb9cbe','{postgres=X/postgres,gs_live_actor_wrapper_owner=X/postgres}','postgres'),
('gramsetu_actor_private.resource_current(uuid,text,uuid,boolean)','e9ef1dba179327dd41a31e4ca51f4be3aacaf65676e0856080dde3ab2b2ee40e','{postgres=X/postgres,gs_live_actor_proof_owner=X/postgres,gs_live_actor_wrapper_owner=X/postgres}','postgres'),
('gramsetu_actor_private.submitted_order_current(uuid,uuid,uuid,uuid)','91ec3c8084c52c232a543950e0223881114e41af1a734987cbb2f15570f79055','{postgres=X/postgres,gs_live_actor_wrapper_owner=X/postgres}','postgres'),
('gramsetu_actor_private.verify_bound(text,text,uuid,jsonb)','0b1d35f73f3d813ec395ff53fc0136bfb8c0fdbdbb2fa7cba1a8e4e9198608a1','{gs_live_actor_proof_owner=X/gs_live_actor_proof_owner,gs_live_actor_wrapper_owner=X/gs_live_actor_proof_owner,postgres=X/gs_live_actor_proof_owner}','gs_live_actor_proof_owner'),
('gramsetu_actor_runtime.bind_actor(uuid,text,text,text,uuid,text,bigint,text)','e69398b7a5d8c7f4598c7c10df432b74db97c801dabd79b89dcb01cec95a72d9','{gs_live_actor_proof_owner=X/gs_live_actor_proof_owner,gs_live_customer_rpc=X/gs_live_actor_proof_owner,gs_live_seller_rpc=X/gs_live_actor_proof_owner}','gs_live_actor_proof_owner'),
('gramsetu_actor_runtime.challenge()','1be0a122f5297be1753d17d36dc20208e6ad192ff63b6bdf58d15e2d9f0019ad','{gs_live_actor_proof_owner=X/gs_live_actor_proof_owner,gs_live_customer_rpc=X/gs_live_actor_proof_owner,gs_live_seller_rpc=X/gs_live_actor_proof_owner}','gs_live_actor_proof_owner'),
('gramsetu_actor_runtime.read_my_city_commercial_pickup_quote(uuid,uuid,integer)','0cc07b546d49a5a50660ec1a557a97c67b672ab72a3f5a734417279dfbe7dd74','{gs_live_actor_wrapper_owner=X/gs_live_actor_wrapper_owner,gs_live_customer_rpc=X/gs_live_actor_wrapper_owner}','gs_live_actor_wrapper_owner'),
('gramsetu_actor_runtime.submit_my_city_commercial_pickup(uuid,uuid,uuid,integer,jsonb,text,boolean)','fd064d8867e25bdb4cc0c17779dd4c328fc525161d2ec473fbe9efe542a48a22','{gs_live_actor_wrapper_owner=X/gs_live_actor_wrapper_owner,gs_live_customer_rpc=X/gs_live_actor_wrapper_owner}','gs_live_actor_wrapper_owner'),
('gramsetu_ops_private.aftercare_test_scope(text,uuid)','135adf954f726b3ce900a64cab3e8e11a894a7d46ee47151d5ee6a44bbc27ed2','{postgres=X/postgres,gs_ops_aftercare_wrapper_owner=X/postgres}','postgres'),
('gramsetu_ops_private.current_grant(uuid)','afd028f515b65e1a186014b711b3fb573fb77ac8b8c3943b29a5bec05ddbdd1a','{gs_ops_proof_owner=X/gs_ops_proof_owner}','gs_ops_proof_owner'),
('gramsetu_ops_private.current_lane()','2daa7caeec0eb807b44de4c5f8d88ae01bfdcac1f0b16058a5a6da79fd1202ea','{gs_ops_proof_owner=X/gs_ops_proof_owner}','gs_ops_proof_owner'),
('gramsetu_ops_private.packet_action_data(uuid,uuid)','bfac0bd3d65b4940b6cd144e081b91d6b54416235a74f11774934c70001613d7','{postgres=X/postgres}','postgres'),
('gramsetu_ops_private.verify_bound(text,text,uuid,jsonb)','f8376caa29b9ce546b0bf8ec7033a28a6404bf19602d47d90361d015ede23394','{gs_ops_proof_owner=X/gs_ops_proof_owner,gs_ops_wrapper_owner=X/gs_ops_proof_owner,gs_ops_aftercare_wrapper_owner=X/gs_ops_proof_owner}','gs_ops_proof_owner'),
('gramsetu_ops_runtime.bind_actor(uuid,uuid,text,text,text,uuid,text,bigint,text)','7f868c8b9ee348cf1f02d7432a8b4a54b5044da0122529eb591eed908417c9d5','{gs_ops_proof_owner=X/gs_ops_proof_owner,gs_ops_applicant_rpc=X/gs_ops_proof_owner,gs_ops_verifier_rpc=X/gs_ops_proof_owner,gs_ops_activator_rpc=X/gs_ops_proof_owner,gs_ops_catalogue_seller_rpc=X/gs_ops_proof_owner,gs_ops_catalogue_producer_rpc=X/gs_ops_proof_owner,gs_ops_catalogue_verifier_rpc=X/gs_ops_proof_owner,gs_ops_catalogue_publish_rpc=X/gs_ops_proof_owner,gs_ops_source_receive_rpc=X/gs_ops_proof_owner,gs_ops_source_inspect_rpc=X/gs_ops_proof_owner,gs_ops_custody_dispatch_rpc=X/gs_ops_proof_owner,gs_ops_custody_receive_rpc=X/gs_ops_proof_owner,gs_ops_aftercare_buyer_rpc=X/gs_ops_proof_owner,gs_ops_aftercare_seller_rpc=X/gs_ops_proof_owner,gs_ops_aftercare_counter_rpc=X/gs_ops_proof_owner,gs_ops_aftercare_support_rpc=X/gs_ops_proof_owner,gs_ops_aftercare_assign_rpc=X/gs_ops_proof_owner}','gs_ops_proof_owner'),
('gramsetu_ops_runtime.challenge(uuid)','1417b07eee9c3f91bbdd19a0c49d25f05d86a36376fdef681859eb741b90065f','{gs_ops_proof_owner=X/gs_ops_proof_owner,gs_ops_applicant_rpc=X/gs_ops_proof_owner,gs_ops_verifier_rpc=X/gs_ops_proof_owner,gs_ops_activator_rpc=X/gs_ops_proof_owner,gs_ops_catalogue_seller_rpc=X/gs_ops_proof_owner,gs_ops_catalogue_producer_rpc=X/gs_ops_proof_owner,gs_ops_catalogue_verifier_rpc=X/gs_ops_proof_owner,gs_ops_catalogue_publish_rpc=X/gs_ops_proof_owner,gs_ops_source_receive_rpc=X/gs_ops_proof_owner,gs_ops_source_inspect_rpc=X/gs_ops_proof_owner,gs_ops_custody_dispatch_rpc=X/gs_ops_proof_owner,gs_ops_custody_receive_rpc=X/gs_ops_proof_owner,gs_ops_aftercare_buyer_rpc=X/gs_ops_proof_owner,gs_ops_aftercare_seller_rpc=X/gs_ops_proof_owner,gs_ops_aftercare_counter_rpc=X/gs_ops_proof_owner,gs_ops_aftercare_support_rpc=X/gs_ops_proof_owner,gs_ops_aftercare_assign_rpc=X/gs_ops_proof_owner}','gs_ops_proof_owner'))x(sig,h,acl_,owner_) LOOP
 IF to_regprocedure(r.sig) IS NULL OR NOT EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid=to_regprocedure(r.sig) AND encode(sha256(convert_to(pg_get_functiondef(p.oid),'UTF8')),'hex')=r.h AND p.proacl::text IS NOT DISTINCT FROM r.acl_ AND pg_get_userbyid(p.proowner)=r.owner_) THEN RAISE EXCEPTION '0225 source drift %',r.sig;END IF;
 END LOOP;
END $pin$;
-- 0225 REVIEW ONLY. Explicit signed isolated TEST profile; LIVE gates remain literal false.
-- No profile/key/credential/account or binding row created here; no LOGIN or deployment.
CREATE SCHEMA gramsetu_test_private;
REVOKE ALL ON SCHEMA gramsetu_test_private FROM PUBLIC,anonymous,authenticated;
CREATE TABLE gramsetu_test_private.authority_keys(
 id uuid PRIMARY KEY, authority_user_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 authority_role text NOT NULL CHECK(authority_role IN('VERIFIER','OPERATIONS_ADMIN')),
 key_material bytea NOT NULL CHECK(octet_length(key_material)=32),
 valid_from timestamptz NOT NULL, valid_until timestamptz NOT NULL CHECK(isfinite(valid_until)),
 CHECK(isfinite(valid_from) AND valid_until>valid_from)
);
CREATE TABLE gramsetu_test_private.profiles(
 id uuid PRIMARY KEY, manifest jsonb NOT NULL CHECK(jsonb_typeof(manifest)='object'),
 manifest_sha256 text NOT NULL CHECK(manifest_sha256~'^[a-f0-9]{64}$'),
 reviewer_key_id uuid NOT NULL REFERENCES gramsetu_test_private.authority_keys(id),
 approver_key_id uuid NOT NULL REFERENCES gramsetu_test_private.authority_keys(id),
 reviewer_mac text NOT NULL CHECK(reviewer_mac~'^[a-f0-9]{64}$'),
 approver_mac text NOT NULL CHECK(approver_mac~'^[a-f0-9]{64}$'),
 CHECK(reviewer_key_id<>approver_key_id), UNIQUE(manifest_sha256)
);
CREATE TABLE gramsetu_test_private.profile_revocations(
 profile_id uuid PRIMARY KEY REFERENCES gramsetu_test_private.profiles(id), revoked_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE gramsetu_test_private.core_keys(
 profile_id uuid NOT NULL REFERENCES gramsetu_test_private.profiles(id),
 lane text NOT NULL CHECK(lane IN('gs_live_customer_rpc','gs_live_seller_rpc')),
 key_material bytea NOT NULL CHECK(octet_length(key_material)=32),PRIMARY KEY(profile_id,lane)
);
REVOKE ALL ON ALL TABLES IN SCHEMA gramsetu_test_private FROM PUBLIC,anonymous,authenticated;
CREATE TRIGGER test_authority_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON gramsetu_test_private.authority_keys FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();
CREATE TRIGGER test_profile_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON gramsetu_test_private.profiles FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();
CREATE TRIGGER test_profile_revocation_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON gramsetu_test_private.profile_revocations FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();
CREATE TRIGGER test_core_key_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON gramsetu_test_private.core_keys FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();
CREATE FUNCTION gramsetu_test_private.lock_profile_revocation() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $fn$
BEGIN PERFORM 1 FROM gramsetu_test_private.profiles WHERE id=NEW.profile_id FOR UPDATE;RETURN NEW;END $fn$;
CREATE TRIGGER test_profile_revocation_lock BEFORE INSERT ON gramsetu_test_private.profile_revocations FOR EACH ROW EXECUTE FUNCTION gramsetu_test_private.lock_profile_revocation();
-- TEST actor cannot be an arbitrary account. Genuine managed session validation is on the exact host,
-- signed actor allowlist plus verified reserved-domain test user is an additional DB guard.
CREATE FUNCTION gramsetu_test_private.synthetic_actor_current(p_actor uuid) RETURNS boolean
LANGUAGE sql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
 SELECT EXISTS(SELECT 1 FROM neon_auth."user" u WHERE u.id=p_actor AND to_jsonb(u)->'emailVerified'='true'::jsonb
 AND (to_jsonb(u)->>'email')~*'^[a-z0-9_.+%-]+@([a-z0-9-]+\.)?example\.(invalid|test)$'
 AND coalesce(to_jsonb(u)->>'banned','false')='false' AND coalesce(to_jsonb(u)->>'isAnonymous','false')='false')
$fn$;
CREATE FUNCTION gramsetu_test_private.profile_current(p_lane text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE p gramsetu_test_private.profiles; t gramsetu_test_private.authority_keys; a gramsetu_test_private.authority_keys;
 m jsonb; lane jsonb; now_s bigint:=floor(extract(epoch FROM clock_timestamp())); h text; msg text;
BEGIN
 IF p_lane IS NULL OR p_lane NOT IN('gs_live_customer_rpc','gs_live_seller_rpc','gs_ops_applicant_rpc','gs_ops_verifier_rpc','gs_ops_activator_rpc','gs_ops_catalogue_seller_rpc','gs_ops_catalogue_producer_rpc','gs_ops_catalogue_verifier_rpc','gs_ops_catalogue_publish_rpc','gs_ops_source_receive_rpc','gs_ops_source_inspect_rpc','gs_ops_custody_dispatch_rpc','gs_ops_custody_receive_rpc','gs_ops_aftercare_buyer_rpc','gs_ops_aftercare_seller_rpc','gs_ops_aftercare_counter_rpc','gs_ops_aftercare_support_rpc','gs_ops_aftercare_assign_rpc','gs_ops_packet_issuer','gs_payment_buyer_preflight','gs_refund_status_read','gs_refund_status_discovery','gs_public_collection_rpc') OR current_database()!~'^gramsetu_stock_test_[a-f0-9]{12}$' OR current_setting('transaction_isolation',true) IS DISTINCT FROM 'read committed'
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
END $fn$;
CREATE FUNCTION gramsetu_test_private.actor_allowed(p_lane text,p_actor uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE m jsonb:=gramsetu_test_private.profile_current(p_lane);
BEGIN RETURN gramsetu_test_private.synthetic_actor_current(p_actor) AND EXISTS(SELECT 1 FROM jsonb_array_elements_text(m->'lanes'->p_lane->'actors') x WHERE x=p_actor::text);END $fn$;
CREATE FUNCTION gramsetu_test_private.assert_binding(p_lane text,p_project text,p_branch text,p_database text,p_deployment text,p_key text,p_transport text,p_role text,p_acl text,p_key_sha text,p_until timestamptz) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE m jsonb:=gramsetu_test_private.profile_current(p_lane);l jsonb:=m->'lanes'->p_lane;
BEGIN
 IF (p_project,p_branch,p_database,p_deployment,p_key,p_transport,p_role,p_acl) IS DISTINCT FROM
 (m->>'project',m->>'branch',m->>'database',m->>'deployment_id',l->>'key_id',l->>'transport_review_sha256',l->>'role_review_sha256',l->>'allowlist_sha256')
 OR p_key_sha IS DISTINCT FROM l->>'key_sha256' OR p_until>to_timestamp((m->>'valid_until')::bigint) THEN RAISE EXCEPTION '0225 exact binding mismatch' USING ERRCODE='42501';END IF;
END $fn$;
CREATE FUNCTION gramsetu_test_private.core_binding() RETURNS gramsetu_actor_private.binding
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE m jsonb:=gramsetu_test_private.profile_current(session_user);l jsonb:=m->'lanes'->session_user; k bytea; b gramsetu_actor_private.binding;
BEGIN
 IF session_user NOT IN('gs_live_customer_rpc','gs_live_seller_rpc') THEN RAISE EXCEPTION '0225 TEST core role denied' USING ERRCODE='42501';END IF;
 SELECT key_material INTO STRICT k FROM gramsetu_test_private.core_keys WHERE profile_id=(m->>'profile_id')::uuid AND lane=session_user FOR SHARE;
 IF encode(sha256(k),'hex') IS DISTINCT FROM l->>'key_sha256' THEN RAISE EXCEPTION '0225 TEST proof key fingerprint denied' USING ERRCODE='42501';END IF;
 b:=jsonb_populate_record(NULL::gramsetu_actor_private.binding,jsonb_build_object('lane',session_user,'project_id',m->>'project','branch_id',m->>'branch','database_name',m->>'database','deployment_id',m->>'deployment_id','release_id',m->>'profile_id','key_id',l->>'key_id','transport_review_sha256',l->>'transport_review_sha256','role_review_sha256',l->>'role_review_sha256','allowlist_sha256',l->>'allowlist_sha256','valid_from',to_timestamp((m->>'valid_from')::bigint),'valid_until',to_timestamp((m->>'valid_until')::bigint)));
 b.key_material:=k;RETURN b;
END $fn$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA gramsetu_test_private FROM PUBLIC,anonymous,authenticated;
GRANT USAGE ON SCHEMA gramsetu_test_private TO gs_ops_proof_owner,gs_live_actor_proof_owner,gs_live_actor_wrapper_owner;
GRANT EXECUTE ON FUNCTION gramsetu_test_private.profile_current(text),gramsetu_test_private.actor_allowed(text,uuid),gramsetu_test_private.assert_binding(text,text,text,text,text,text,text,text,text,text,timestamptz) TO gs_ops_proof_owner;
GRANT EXECUTE ON FUNCTION gramsetu_test_private.profile_current(text),gramsetu_test_private.actor_allowed(text,uuid),gramsetu_test_private.core_binding() TO gs_live_actor_proof_owner;
GRANT EXECUTE ON FUNCTION gramsetu_test_private.profile_current(text) TO gs_live_actor_wrapper_owner;
CREATE FUNCTION gramsetu_test_private.offer_matches(p_scope uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE m jsonb:=gramsetu_test_private.profile_current(session_user);
BEGIN
 RETURN p_scope::text=m->>'offer_scope_id' AND EXISTS(
 SELECT 1 FROM marketplace.city_commercial_offer_scopes s
 JOIN marketplace.commercial_merchant_seller_scopes ms ON ms.id=s.merchant_scope_id
 JOIN marketplace.commercial_merchant_accounts ma ON ma.id=ms.merchant_account_id
 WHERE s.id=p_scope AND s.mode='test' AND ma.mode='test' AND ma.id::text=m->>'merchant_account_id' AND ma.provider_account_id=m->>'provider_account_id');
END $fn$;
REVOKE ALL ON FUNCTION gramsetu_test_private.offer_matches(uuid) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION gramsetu_test_private.offer_matches(uuid) TO gs_live_actor_proof_owner,gs_live_actor_wrapper_owner;
ALTER TABLE gramsetu_ops_private.lane_binding DROP CONSTRAINT lane_binding_database_name_check, ADD CONSTRAINT lane_binding_database_name_check CHECK(database_name~'^[a-z][a-z0-9_-]{2,62}$' AND (database_name!~*'test|synthetic|qa|sandbox|disposable' OR (database_name~'^gramsetu_stock_test_[a-f0-9]{12}$' AND database_name=current_database())));
CREATE OR REPLACE FUNCTION gramsetu_ops_private.current_lane()
 RETURNS gramsetu_ops_private.lane_binding
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE b gramsetu_ops_private.lane_binding;
BEGIN
 IF current_database()~'^gramsetu_stock_test_[a-f0-9]{12}$' THEN PERFORM gramsetu_test_private.profile_current(session_user);
 ELSE
 IF NOT gramsetu_ops_private.reviewed_wiring() OR session_user NOT IN('gs_ops_applicant_rpc','gs_ops_verifier_rpc','gs_ops_activator_rpc','gs_ops_catalogue_seller_rpc','gs_ops_catalogue_producer_rpc','gs_ops_catalogue_verifier_rpc','gs_ops_catalogue_publish_rpc','gs_ops_source_receive_rpc','gs_ops_source_inspect_rpc','gs_ops_custody_dispatch_rpc','gs_ops_custody_receive_rpc','gs_ops_aftercare_buyer_rpc','gs_ops_aftercare_seller_rpc','gs_ops_aftercare_counter_rpc','gs_ops_aftercare_support_rpc','gs_ops_aftercare_assign_rpc')
 OR current_database()~*'test|synthetic|qa|sandbox|disposable' THEN RAISE EXCEPTION '0209 wiring closed' USING ERRCODE='42501'; END IF;
 END IF;
 SELECT * INTO STRICT b FROM gramsetu_ops_private.lane_binding WHERE lane=session_user FOR SHARE;
 IF b.database_name<>current_database() OR b.revoked_at IS NOT NULL OR b.valid_from>clock_timestamp() OR b.valid_until<=clock_timestamp()
 OR b.allowlist_sha256 IS DISTINCT FROM gramsetu_ops_private.effective_allowlist_sha(b.lane)
 THEN RAISE EXCEPTION '0209 lane/key denied' USING ERRCODE='42501'; END IF;
 IF current_database()~'^gramsetu_stock_test_[a-f0-9]{12}$' THEN PERFORM gramsetu_test_private.assert_binding(b.lane,b.project_id,b.branch_id,b.database_name,b.deployment_id,b.key_id,b.transport_review_sha256,b.role_review_sha256,b.allowlist_sha256,encode(sha256(b.key_material),'hex'),b.valid_until);END IF;
 RETURN b;
END $function$;
CREATE OR REPLACE FUNCTION gramsetu_ops_private.current_grant(p_id uuid)
 RETURNS gramsetu_ops_private.operation_grants
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE b gramsetu_ops_private.lane_binding:=gramsetu_ops_private.current_lane(); g gramsetu_ops_private.operation_grants;
BEGIN
 SELECT * INTO STRICT g FROM gramsetu_ops_private.operation_grants WHERE id=p_id AND lane=b.lane FOR SHARE;
 IF g.revoked_at IS NOT NULL OR g.valid_from>clock_timestamp() OR g.valid_until<=clock_timestamp() OR g.valid_until>b.valid_until
 OR g.scope_sha256 IS DISTINCT FROM gramsetu_ops_private.grant_scope_sha(g) OR NOT gramsetu_ops_private.staff_lane_current(g.actor_user_id,g.lane)
 OR NOT gramsetu_ops_private.independent_reviewers_current(g.independent_reviewer_id,g.independent_approver_id,g.valid_from)
 OR NOT EXISTS(SELECT 1 FROM (VALUES
('gs_ops_applicant_rpc','read_city_commercial_enrollment_policy','application_policy_role'),
('gs_ops_applicant_rpc','submit_city_commercial_enrollment','enrollment_policy'),
('gs_ops_applicant_rpc','read_my_city_commercial_enrollments','self_list'),
('gs_ops_applicant_rpc','read_my_city_commercial_actor_activations','self_list'),
('gs_ops_applicant_rpc','list_my_city_commercial_membership_documents','self_list'),
('gs_ops_applicant_rpc','activate_my_city_commercial_buyer','enrollment'),
('gs_ops_applicant_rpc','issue_my_city_commercial_membership_document','enrollment_document_policy'),
('gs_ops_applicant_rpc','read_my_city_commercial_membership_document','document'),
('gs_ops_verifier_rpc','review_registration','intake'),
('gs_ops_verifier_rpc','list_my_city_commercial_enrollment_review_work','assigned_list'),
('gs_ops_activator_rpc','list_my_city_commercial_enrollment_review_work','assigned_list'),
('gs_ops_verifier_rpc','act_my_city_commercial_enrollment_review','assignment'),
('gs_ops_activator_rpc','act_my_city_commercial_enrollment_review','assignment'),
('gs_ops_catalogue_seller_rpc','read_city_commercial_catalogue_policy','catalogue_policy'),
('gs_ops_catalogue_producer_rpc','read_city_commercial_catalogue_policy','catalogue_policy'),
('gs_ops_catalogue_seller_rpc','list_my_city_commercial_catalogue_work','self_list'),
('gs_ops_catalogue_producer_rpc','list_my_city_commercial_catalogue_work','self_list'),
('gs_ops_catalogue_verifier_rpc','list_my_city_commercial_catalogue_work','self_list'),
('gs_ops_catalogue_publish_rpc','list_my_city_commercial_catalogue_work','self_list'),
('gs_ops_catalogue_seller_rpc','read_my_city_commercial_catalogue_context','self_list'),
('gs_ops_catalogue_producer_rpc','read_my_city_commercial_catalogue_context','self_list'),
('gs_ops_catalogue_seller_rpc','read_my_city_commercial_catalogue_permissions','catalogue_draft'),
('gs_ops_catalogue_producer_rpc','read_my_city_commercial_catalogue_permissions','catalogue_draft'),
('gs_ops_catalogue_verifier_rpc','read_my_city_commercial_catalogue_permissions','catalogue_draft'),
('gs_ops_catalogue_publish_rpc','read_my_city_commercial_catalogue_permissions','catalogue_draft'),
('gs_ops_catalogue_verifier_rpc','read_city_commercial_catalogue_review_evidence','catalogue_draft'),
('gs_ops_catalogue_seller_rpc','submit_city_commercial_catalogue_draft','catalogue_draft'),
('gs_ops_catalogue_producer_rpc','confirm_city_commercial_catalogue_producer','catalogue_draft'),
('gs_ops_catalogue_verifier_rpc','review_city_commercial_catalogue','catalogue_draft'),
('gs_ops_catalogue_publish_rpc','publish_city_commercial_catalogue','catalogue_draft'),
('gs_ops_source_receive_rpc','receive_city_commercial_source_inventory','inbound_receipt'),
('gs_ops_source_inspect_rpc','inspect_city_commercial_source_inventory','inbound_receipt'),
('gs_ops_custody_dispatch_rpc','dispatch_city_inventory_custody','custody_transfer'),
('gs_ops_custody_receive_rpc','receive_city_inventory_custody','custody_transfer'),
('gs_ops_custody_dispatch_rpc','list_city_inventory_custody_work','self_list'),
('gs_ops_custody_receive_rpc','list_city_inventory_custody_work','self_list'),
('gs_ops_catalogue_seller_rpc','list_my_city_commercial_stock_dashboard','self_list'),
('gs_ops_source_receive_rpc','list_my_city_commercial_stock_dashboard','self_list'),
('gs_ops_custody_dispatch_rpc','list_my_city_commercial_stock_dashboard','self_list'),
('gs_ops_custody_receive_rpc','list_my_city_commercial_stock_dashboard','self_list'),
('gs_ops_source_receive_rpc','list_my_reviewed_packet_actions','self_list'),
('gs_ops_source_receive_rpc','resolve_my_reviewed_packet_action','reviewed_packet_action'),
('gs_ops_source_inspect_rpc','list_my_reviewed_packet_actions','self_list'),
('gs_ops_source_inspect_rpc','resolve_my_reviewed_packet_action','reviewed_packet_action'),
('gs_ops_custody_dispatch_rpc','list_my_reviewed_packet_actions','self_list'),
('gs_ops_custody_dispatch_rpc','resolve_my_reviewed_packet_action','reviewed_packet_action'),
('gs_ops_custody_receive_rpc','list_my_reviewed_packet_actions','self_list'),
('gs_ops_custody_receive_rpc','resolve_my_reviewed_packet_action','reviewed_packet_action'),
('gs_ops_aftercare_buyer_rpc','list_my_city_commercial_customer_receipt_orders','self_list'),
('gs_ops_aftercare_buyer_rpc','read_my_city_commercial_customer_receipt','aftercare_order'),
('gs_ops_aftercare_buyer_rpc','list_my_city_commercial_support','self_list'),
('gs_ops_aftercare_support_rpc','list_my_city_commercial_support','self_list'),
('gs_ops_aftercare_assign_rpc','list_my_city_commercial_support','self_list'),
('gs_ops_aftercare_buyer_rpc','read_my_city_commercial_support_case','aftercare_ticket'),
('gs_ops_aftercare_support_rpc','read_my_city_commercial_support_case','aftercare_ticket'),
('gs_ops_aftercare_buyer_rpc','open_my_city_commercial_support','aftercare_order'),
('gs_ops_aftercare_buyer_rpc','act_my_city_commercial_support','aftercare_ticket'),
('gs_ops_aftercare_support_rpc','act_my_city_commercial_support','aftercare_ticket'),
('gs_ops_aftercare_assign_rpc','act_my_city_commercial_support','aftercare_ticket'),
('gs_ops_aftercare_assign_rpc','list_city_commercial_support_assignees','aftercare_ticket'),
('gs_ops_aftercare_buyer_rpc','list_my_city_commercial_return_work','self_list'),
('gs_ops_aftercare_seller_rpc','list_my_city_commercial_return_work','self_list'),
('gs_ops_aftercare_counter_rpc','list_my_city_commercial_return_work','self_list'),
('gs_ops_aftercare_buyer_rpc','request_my_city_commercial_return','aftercare_order'),
('gs_ops_aftercare_buyer_rpc','read_my_city_commercial_return','aftercare_return'),
('gs_ops_aftercare_seller_rpc','approve_city_commercial_return','aftercare_return'),
('gs_ops_aftercare_counter_rpc','receive_city_commercial_return','aftercare_return'),
('gs_ops_aftercare_seller_rpc','list_my_city_commercial_operations_work','self_list'),
('gs_ops_aftercare_counter_rpc','list_my_city_commercial_operations_work','self_list'),
('gs_ops_aftercare_seller_rpc','pack_city_commercial_pickup','aftercare_order'),
('gs_ops_aftercare_counter_rpc','handover_city_commercial_pickup','aftercare_order')
 ) AS v(lane,op,kind) WHERE (v.lane,v.op,v.kind)=(g.lane,g.operation,g.resource_kind))
 THEN RAISE EXCEPTION '0209 grant denied' USING ERRCODE='42501'; END IF;
 IF current_database()~'^gramsetu_stock_test_[a-f0-9]{12}$' THEN IF NOT gramsetu_test_private.actor_allowed(g.lane,g.actor_user_id) THEN RAISE EXCEPTION '0225 TEST actor scope denied' USING ERRCODE='42501';END IF;END IF;
 RETURN g;
END $function$;
CREATE OR REPLACE FUNCTION gramsetu_ops_runtime.bind_actor(p_grant uuid, p_actor uuid, p_sid text, p_route text, p_kind text, p_resource uuid, p_args_sha text, p_expiry bigint, p_proof text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
BEGIN
 IF (NOT gramsetu_ops_private.reviewed_wiring() AND NOT (current_database()~'^gramsetu_stock_test_[a-f0-9]{12}$')) OR coalesce(current_setting('gramsetu.ops_proof',true),'')<>'' THEN RAISE EXCEPTION '0209 bind closed' USING ERRCODE='42501';END IF;
 PERFORM set_config('gramsetu.ops_grant',p_grant::text,true),set_config('gramsetu.ops_actor',p_actor::text,true),set_config('gramsetu.ops_session_sha',p_sid,true),set_config('gramsetu.ops_route',p_route,true),set_config('gramsetu.ops_kind',p_kind,true),set_config('gramsetu.ops_resource',coalesce(p_resource::text,'-'),true),set_config('gramsetu.ops_args_sha',p_args_sha,true),set_config('gramsetu.ops_expiry',p_expiry::text,true),set_config('gramsetu.ops_proof',p_proof,true);
 RETURN gramsetu_ops_private.verify_bound();
END $function$;
CREATE OR REPLACE FUNCTION gramsetu_ops_private.verify_bound(p_route text DEFAULT NULL::text, p_kind text DEFAULT NULL::text, p_resource uuid DEFAULT NULL::uuid, p_args jsonb DEFAULT NULL::jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE b gramsetu_ops_private.lane_binding:=gramsetu_ops_private.current_lane(); g gramsetu_ops_private.operation_grants;
  grant_id text;actor text;sid text;route text;kind text;resource text;arg_hash text;expiry text;proof text;msg text;expected bytea;now_sec bigint;
BEGIN
 grant_id:=current_setting('gramsetu.ops_grant',true);actor:=current_setting('gramsetu.ops_actor',true);sid:=current_setting('gramsetu.ops_session_sha',true);route:=current_setting('gramsetu.ops_route',true);
 kind:=current_setting('gramsetu.ops_kind',true);resource:=current_setting('gramsetu.ops_resource',true);arg_hash:=current_setting('gramsetu.ops_args_sha',true);expiry:=current_setting('gramsetu.ops_expiry',true);proof:=current_setting('gramsetu.ops_proof',true);
 IF grant_id IS NULL OR grant_id!~'^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' OR actor IS NULL OR actor!~'^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
 OR sid IS NULL OR sid!~'^[a-f0-9]{64}$' OR arg_hash IS NULL OR arg_hash!~'^[a-f0-9]{64}$' OR expiry IS NULL OR expiry!~'^[0-9]{10}$'
 OR proof IS NULL OR proof!~'^[a-f0-9]{64}$' THEN RAISE EXCEPTION '0209 proof required' USING ERRCODE='42501'; END IF;
 g:=gramsetu_ops_private.current_grant(grant_id::uuid);
 IF actor IS DISTINCT FROM g.actor_user_id::text OR route IS DISTINCT FROM g.operation OR kind IS DISTINCT FROM g.resource_kind OR resource IS DISTINCT FROM coalesce(g.resource_id::text,'-')
 OR (g.approved_args_sha256 IS NOT NULL AND arg_hash IS DISTINCT FROM g.approved_args_sha256)
 THEN RAISE EXCEPTION '0209 actor/operation/scope denied' USING ERRCODE='42501'; END IF;
 now_sec:=floor(extract(epoch FROM clock_timestamp()));IF expiry::bigint<=now_sec OR expiry::bigint>now_sec+20 THEN RAISE EXCEPTION '0209 proof expiry' USING ERRCODE='42501';END IF;
 msg:=CASE WHEN current_database()~'^gramsetu_stock_test_[a-f0-9]{12}$' THEN 'GS-OPS-TEST-ACTOR-v1|'||(gramsetu_test_private.profile_current(session_user)->>'profile_sha256')||'|' ELSE 'GS-OPS-ACTOR-v1|' END||b.deployment_id||'|'||b.project_id||'|'||b.branch_id||'|'||b.database_name||'|'||g.id::text||'|'||b.lane||'|'||b.key_id||'|'||b.transport_review_sha256||'|'||b.role_review_sha256||'|'||b.allowlist_sha256||'|'||g.scope_sha256||'|'||pg_current_xact_id()::text||'|'||pg_backend_pid()::text||'|'||sid||'|'||actor||'|'||route||'|'||kind||'|'||resource||'|'||arg_hash||'|'||expiry;
 expected:=gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),b.key_material,'sha256');
 IF gramsetu_actor_crypto.digest(expected,'sha256')<>gramsetu_actor_crypto.digest(decode(proof,'hex'),'sha256') THEN RAISE EXCEPTION '0209 MAC denied' USING ERRCODE='42501';END IF;
 IF p_route IS NOT NULL AND (jsonb_typeof(p_args) IS DISTINCT FROM 'object' OR octet_length(gramsetu_actor_private.canonical_arg(p_args))>16384 OR route IS DISTINCT FROM p_route OR kind IS DISTINCT FROM p_kind OR resource IS DISTINCT FROM coalesce(p_resource::text,'-')
 OR arg_hash IS DISTINCT FROM encode(sha256(convert_to(gramsetu_actor_private.canonical_arg(p_args),'UTF8')),'hex'))
 THEN RAISE EXCEPTION '0209 route/args denied' USING ERRCODE='42501';END IF;
 RETURN actor::uuid;
END $function$;
CREATE OR REPLACE FUNCTION gramsetu_ops_runtime.challenge(p_grant uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE b gramsetu_ops_private.lane_binding:=gramsetu_ops_private.current_lane(); g gramsetu_ops_private.operation_grants:=gramsetu_ops_private.current_grant(p_grant);
BEGIN
 RETURN jsonb_build_object('project',b.project_id,'branch',b.branch_id,'database',b.database_name,'deployment_id',b.deployment_id,'grant_id',g.id,'lane',b.lane,'key_id',b.key_id,
 'transport_review_sha256',b.transport_review_sha256,'role_review_sha256',b.role_review_sha256,'allowlist_sha256',b.allowlist_sha256,'scope_sha256',g.scope_sha256,'xid',pg_current_xact_id()::text,'pid',pg_backend_pid())||CASE WHEN current_database()~'^gramsetu_stock_test_[a-f0-9]{12}$' THEN jsonb_build_object('test_profile_sha256',gramsetu_test_private.profile_current(session_user)->>'profile_sha256') ELSE '{}'::jsonb END;
END $function$;
CREATE OR REPLACE FUNCTION gramsetu_ops_private.packet_action_data(p_grant uuid, p_source uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE g gramsetu_ops_private.operation_grants; b gramsetu_ops_private.lane_binding; q marketplace.city_commercial_inbound_packets; c gramsetu_ops_private.custody_packet_reviews;
 args jsonb; expires timestamptz; qty integer; accepted integer; loc uuid; title text; done boolean:=false; expected text;
BEGIN
 IF current_database()~'^gramsetu_stock_test_[a-f0-9]{12}$' THEN PERFORM gramsetu_test_private.profile_current(session_user); ELSIF NOT gramsetu_ops_private.reviewed_wiring() THEN RAISE EXCEPTION '0215 wiring closed' USING ERRCODE='42501';END IF;
 SELECT * INTO STRICT g FROM gramsetu_ops_private.operation_grants WHERE id=p_grant FOR SHARE;
 SELECT * INTO STRICT b FROM gramsetu_ops_private.lane_binding WHERE lane=g.lane FOR SHARE;
 IF g.revoked_at IS NOT NULL OR g.valid_from>clock_timestamp() OR g.valid_until<=clock_timestamp()
 OR b.database_name IS DISTINCT FROM current_database() OR b.revoked_at IS NOT NULL OR b.valid_from>clock_timestamp() OR b.valid_until<=clock_timestamp() OR g.valid_until>b.valid_until
 OR g.scope_sha256 IS DISTINCT FROM gramsetu_ops_private.grant_scope_sha(g) OR g.approved_args_sha256 IS NULL
 OR b.allowlist_sha256 IS DISTINCT FROM gramsetu_ops_private.effective_allowlist_sha(b.lane)
 OR NOT gramsetu_ops_private.staff_lane_current(g.actor_user_id,g.lane)
 OR NOT gramsetu_ops_private.independent_reviewers_current(g.independent_reviewer_id,g.independent_approver_id,g.valid_from)
 THEN RAISE EXCEPTION '0215 grant stale/denied' USING ERRCODE='42501';END IF;
 IF current_database()~'^gramsetu_stock_test_[a-f0-9]{12}$' THEN
 PERFORM gramsetu_test_private.assert_binding(b.lane,b.project_id,b.branch_id,b.database_name,b.deployment_id,b.key_id,b.transport_review_sha256,b.role_review_sha256,b.allowlist_sha256,encode(sha256(b.key_material),'hex'),b.valid_until);
 IF NOT gramsetu_test_private.actor_allowed(g.lane,g.actor_user_id) THEN RAISE EXCEPTION '0225 reviewed packet actor outside TEST profile' USING ERRCODE='42501';END IF;
 END IF;
 IF g.operation IN('receive_city_commercial_source_inventory','inspect_city_commercial_source_inventory') THEN
  SELECT * INTO STRICT q FROM marketplace.city_commercial_inbound_packets WHERE id=p_source FOR SHARE;
  IF q.actor_id<>g.actor_user_id OR q.approved_by<>g.independent_approver_id OR q.evidence_sha256<>g.review_evidence_sha256
  OR q.valid_until<=clock_timestamp() OR q.approved_at>clock_timestamp() OR NOT marketplace.commercial_payment_mode_matches_database(q.mode)
  OR EXISTS(SELECT 1 FROM marketplace.city_commercial_inbound_packet_revocations WHERE packet_id=q.id)
  OR g.resource_kind<>'inbound_receipt' OR g.resource_id IS DISTINCT FROM q.receipt_id THEN RAISE EXCEPTION '0215 inbound packet stale/denied' USING ERRCODE='42501';END IF;
  IF g.operation='receive_city_commercial_source_inventory' AND g.lane='gs_ops_source_receive_rpc' AND q.operation='RECEIVE' AND g.aux_id=q.listing_id AND g.policy_id=q.location_id THEN
   args:=jsonb_build_object('p_listing',q.listing_id,'p_location',q.location_id,'p_receipt',q.receipt_id,'p_shipment_ref',q.shipment_ref,'p_quantity',q.counted,'p_confirmed',true);
   done:=EXISTS(SELECT 1 FROM marketplace.city_commercial_inbound_receipts WHERE id=q.receipt_id);
  ELSIF g.operation='inspect_city_commercial_source_inventory' AND g.lane='gs_ops_source_inspect_rpc' AND q.operation='INSPECT' AND g.aux_id=q.id THEN
   IF NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_inbound_receipts WHERE id=q.receipt_id)
   OR EXISTS(SELECT 1 FROM marketplace.city_commercial_inbound_packet_revocations WHERE packet_id=q.receipt_id) THEN RAISE EXCEPTION '0215 source receipt stale' USING ERRCODE='42501';END IF;
   args:=jsonb_build_object('p_receipt',q.receipt_id,'p_inspection',q.id,'p_counted',q.counted,'p_accepted',q.accepted,'p_confirmed',true);
   done:=EXISTS(SELECT 1 FROM marketplace.city_commercial_inbound_inspections WHERE id=q.id);
  ELSE RAISE EXCEPTION '0215 inbound scope mismatch' USING ERRCODE='42501';END IF;
  qty:=q.counted;accepted:=q.accepted;loc:=q.location_id;expires:=least(q.valid_until,g.valid_until,b.valid_until);
 ELSE
  SELECT * INTO STRICT c FROM gramsetu_ops_private.custody_packet_reviews WHERE id=p_source FOR SHARE;
  IF c.operation<>g.operation OR c.actor_id<>g.actor_user_id OR c.evidence_sha256<>g.review_evidence_sha256
  OR (c.independent_reviewer_id,c.independent_approver_id) IS DISTINCT FROM (g.independent_reviewer_id,g.independent_approver_id)
  OR c.reviewed_at>clock_timestamp() OR c.valid_until<=clock_timestamp()
  OR NOT gramsetu_ops_private.independent_reviewers_current(c.independent_reviewer_id,c.independent_approver_id,c.reviewed_at)
  OR EXISTS(SELECT 1 FROM gramsetu_ops_private.custody_packet_revocations WHERE packet_id=c.id)
  OR g.resource_kind<>'custody_transfer' OR g.resource_id IS DISTINCT FROM c.transfer_id THEN RAISE EXCEPTION '0215 custody packet stale/denied' USING ERRCODE='42501';END IF;
  IF g.operation='dispatch_city_inventory_custody' AND g.lane='gs_ops_custody_dispatch_rpc' AND g.aux_id=c.route_id AND g.policy_id=c.source_lot_id THEN
   SELECT source_location_id INTO STRICT loc FROM marketplace.inventory_transfer_routes WHERE id=c.route_id;
   IF NOT EXISTS(SELECT 1 FROM marketplace.inventory_transfer_routes r JOIN marketplace.inventory_lots l ON l.id=c.source_lot_id AND l.inventory_location_id=r.source_location_id AND l.organisation_id=r.stock_owner_id AND l.product_sku_id=r.product_sku_id WHERE r.id=c.route_id AND r.authorisation_status='VERIFIED') THEN RAISE EXCEPTION '0215 dispatch route/lot denied' USING ERRCODE='42501';END IF;
   args:=jsonb_build_object('p_transfer_id',c.transfer_id,'p_route_id',c.route_id,'p_source_lot_id',c.source_lot_id,'p_quantity',c.quantity,'p_confirmed',true);
   done:=EXISTS(SELECT 1 FROM marketplace.inventory_transfer_dispatches WHERE transfer_id=c.transfer_id);
  ELSIF g.operation='receive_city_inventory_custody' AND g.lane='gs_ops_custody_receive_rpc' THEN
   SELECT r.destination_location_id INTO STRICT loc FROM marketplace.inventory_transfer_dispatches d JOIN marketplace.inventory_transfer_routes r ON r.id=d.route_id WHERE d.transfer_id=c.transfer_id AND d.route_id=c.route_id AND d.source_lot_id=c.source_lot_id AND d.dispatcher_id<>c.actor_id;
   args:=jsonb_build_object('p_transfer_id',c.transfer_id,'p_received_quantity',c.quantity,'p_received_intact',c.intact,'p_confirmed',true);
   done:=EXISTS(SELECT 1 FROM marketplace.inventory_transfer_receipts WHERE transfer_id=c.transfer_id) OR EXISTS(SELECT 1 FROM marketplace.inventory_transfer_discrepancies WHERE transfer_id=c.transfer_id);
  ELSE RAISE EXCEPTION '0215 custody scope mismatch' USING ERRCODE='42501';END IF;
  qty:=c.quantity;accepted:=NULL;expires:=least(c.valid_until,g.valid_until,b.valid_until);
 END IF;
 expected:=encode(sha256(convert_to(gramsetu_actor_private.canonical_arg(args),'UTF8')),'hex');
 IF expected IS DISTINCT FROM g.approved_args_sha256 THEN RAISE EXCEPTION '0215 exact args digest mismatch' USING ERRCODE='42501';END IF;
 SELECT left(location_name,120) INTO STRICT title FROM marketplace.inventory_locations WHERE id=loc;
 RETURN jsonb_build_object('actor',g.actor_user_id,'lane',g.lane,'operation',g.operation,'grant_id',g.id,'args',args,'planned_quantity',qty,'accepted_quantity',accepted,'site_label_hi',title,'expires_at',expires,'status',CASE WHEN done THEN 'ALREADY_APPLIED' ELSE 'PENDING' END);
END $function$;
CREATE OR REPLACE FUNCTION gramsetu_ops_private.aftercare_test_scope(p_kind text, p_resource uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE g gramsetu_ops_private.operation_grants;v_order uuid; v_offer uuid;
BEGIN
 IF (NOT gramsetu_ops_private.reviewed_aftercare_test_wiring() AND NOT (current_database()~'^gramsetu_stock_test_[a-f0-9]{12}$')) OR current_database()!~'^gramsetu_stock_test_[a-f0-9]{12}$' OR session_user NOT IN('gs_ops_aftercare_buyer_rpc','gs_ops_aftercare_seller_rpc','gs_ops_aftercare_counter_rpc','gs_ops_aftercare_support_rpc','gs_ops_aftercare_assign_rpc') THEN RAISE EXCEPTION '0223 TEST gate closed' USING ERRCODE='42501';END IF;
 PERFORM gramsetu_ops_private.verify_bound();g:=gramsetu_ops_private.current_grant(current_setting('gramsetu.ops_grant',true)::uuid);
 IF current_database()~'^gramsetu_stock_test_[a-f0-9]{12}$' THEN IF g.policy_id::text IS DISTINCT FROM gramsetu_test_private.profile_current(session_user)->>'offer_scope_id' THEN RAISE EXCEPTION '0225 TEST aftercare offer denied' USING ERRCODE='42501';END IF;END IF;
 IF g.policy_id IS NULL OR g.approved_args_sha256 IS NULL THEN RAISE EXCEPTION '0223 reviewed offer/args required' USING ERRCODE='42501';END IF;
 IF p_kind='gate' AND p_resource IS NULL THEN RETURN true; END IF;
 IF p_kind='aftercare_order' THEN v_order:=p_resource;
 ELSIF p_kind='aftercare_ticket' THEN SELECT order_id INTO v_order FROM marketplace.city_commercial_support_cases WHERE ticket_id=p_resource AND mode='test';
 ELSIF p_kind='aftercare_return' THEN SELECT order_id INTO v_order FROM marketplace.returns WHERE id=p_resource;
 ELSE RETURN false;END IF;
 SELECT offer_scope_id INTO v_offer FROM marketplace.city_commercial_checkout_orders WHERE order_id=v_order AND mode='test';
 RETURN coalesce(v_offer=g.policy_id,false);
END $function$;
CREATE OR REPLACE FUNCTION gramsetu_actor_private.current_binding()
 RETURNS gramsetu_actor_private.binding
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE v_binding gramsetu_actor_private.binding;
BEGIN
 IF current_database()~'^gramsetu_stock_test_[a-f0-9]{12}$' THEN RETURN gramsetu_test_private.core_binding();END IF;
 IF NOT gramsetu_actor_private.reviewed_actor_wiring() OR session_user NOT IN ('gs_live_customer_rpc','gs_live_seller_rpc')
 OR current_database()~*'test|synthetic|qa|sandbox|disposable' THEN RAISE EXCEPTION '0205 actor wiring closed' USING ERRCODE='42501'; END IF;
 SELECT * INTO STRICT v_binding FROM gramsetu_actor_private.binding WHERE lane=session_user FOR SHARE;
 IF v_binding.database_name<>current_database() OR v_binding.revoked_at IS NOT NULL OR v_binding.valid_from>clock_timestamp()
 OR v_binding.valid_until<=clock_timestamp() OR v_binding.allowlist_sha256 IS DISTINCT FROM gramsetu_actor_private.effective_allowlist_sha(v_binding.lane) OR NOT gramsetu_actor_private.release_current(v_binding.release_id,v_binding.project_id,v_binding.branch_id,v_binding.database_name,v_binding.deployment_id)
 THEN RAISE EXCEPTION '0205 release/key denied' USING ERRCODE='42501'; END IF;
 RETURN v_binding;
END $function$;
CREATE OR REPLACE FUNCTION gramsetu_actor_runtime.bind_actor(p_actor uuid, p_sid text, p_route text, p_kind text, p_resource uuid, p_args_sha text, p_expiry bigint, p_proof text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
BEGIN
 IF (NOT gramsetu_actor_private.reviewed_actor_wiring() AND NOT (current_database()~'^gramsetu_stock_test_[a-f0-9]{12}$')) OR coalesce(current_setting('gramsetu.live_proof',true),'')<>'' THEN RAISE EXCEPTION '0205 bind closed' USING ERRCODE='42501';END IF;
 PERFORM set_config('gramsetu.live_actor',p_actor::text,true),set_config('gramsetu.live_session_sha',p_sid,true),set_config('gramsetu.live_route',p_route,true),set_config('gramsetu.live_resource_kind',p_kind,true),set_config('gramsetu.live_resource',coalesce(p_resource::text,'-'),true),set_config('gramsetu.live_args_sha',p_args_sha,true),set_config('gramsetu.live_expiry',p_expiry::text,true),set_config('gramsetu.live_proof',p_proof,true);
 RETURN gramsetu_actor_private.verify_bound();
END $function$;
CREATE OR REPLACE FUNCTION gramsetu_actor_private.verify_bound(p_route text DEFAULT NULL::text, p_kind text DEFAULT NULL::text, p_resource uuid DEFAULT NULL::uuid, p_args jsonb DEFAULT NULL::jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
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
 msg:=CASE WHEN current_database()~'^gramsetu_stock_test_[a-f0-9]{12}$' THEN 'GS-TEST-CORE-ACTOR-v1|'||(gramsetu_test_private.profile_current(session_user)->>'profile_sha256')||'|' ELSE 'GS-LIVE-ACTOR-v2|' END||b.deployment_id||'|'||b.project_id||'|'||b.branch_id||'|'||b.database_name||'|'||b.release_id::text||'|'||b.lane||'|'||b.key_id||'|'||b.transport_review_sha256||'|'||b.role_review_sha256||'|'||b.allowlist_sha256||'|'||pg_current_xact_id()::text||'|'||pg_backend_pid()::text||'|'||sid||'|'||actor||'|'||route||'|'||kind||'|'||resource||'|'||arg_hash||'|'||expiry;
 expected:=gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),b.key_material,'sha256');
 IF gramsetu_actor_crypto.digest(expected,'sha256')<>gramsetu_actor_crypto.digest(decode(proof,'hex'),'sha256') THEN RAISE EXCEPTION '0205 MAC denied' USING ERRCODE='42501';END IF;
 IF p_route IS NOT NULL AND (jsonb_typeof(p_args) IS DISTINCT FROM 'object' OR octet_length(gramsetu_actor_private.canonical_arg(p_args))>16384 OR route IS DISTINCT FROM p_route OR kind IS DISTINCT FROM p_kind OR resource IS DISTINCT FROM coalesce(p_resource::text,'-')
    OR arg_hash IS DISTINCT FROM encode(sha256(convert_to(gramsetu_actor_private.canonical_arg(p_args),'UTF8')),'hex'))
 THEN RAISE EXCEPTION '0205 route/args denied' USING ERRCODE='42501';END IF;
 IF p_route IS NOT NULL AND NOT gramsetu_actor_private.resource_current(b.release_id,kind,nullif(resource,'-')::uuid,p_route='read_my_city_commercial_pickup_quote') THEN RAISE EXCEPTION '0205 resource outside release' USING ERRCODE='42501'; END IF;
 IF current_database()~'^gramsetu_stock_test_[a-f0-9]{12}$' THEN IF NOT gramsetu_test_private.actor_allowed(b.lane,actor::uuid) THEN RAISE EXCEPTION '0225 TEST core actor scope denied' USING ERRCODE='42501';END IF;END IF;
 RETURN actor::uuid;
END $function$;
CREATE OR REPLACE FUNCTION gramsetu_actor_runtime.challenge()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE b gramsetu_actor_private.binding:=gramsetu_actor_private.current_binding();
BEGIN RETURN jsonb_build_object('project',b.project_id,'branch',b.branch_id,'database',b.database_name,'deployment_id',b.deployment_id,'release_id',b.release_id,'key_id',b.key_id,'lane',b.lane,'transport_review_sha256',b.transport_review_sha256,'role_review_sha256',b.role_review_sha256,'allowlist_sha256',b.allowlist_sha256,'xid',pg_current_xact_id()::text,'pid',pg_backend_pid())||CASE WHEN current_database()~'^gramsetu_stock_test_[a-f0-9]{12}$' THEN jsonb_build_object('test_profile_sha256',gramsetu_test_private.profile_current(session_user)->>'profile_sha256') ELSE '{}'::jsonb END;END $function$;
CREATE OR REPLACE FUNCTION gramsetu_actor_private.resource_current(p_release uuid, p_kind text, p_resource uuid, p_new boolean)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'marketplace', 'pg_temp'
AS $function$
BEGIN
 IF current_database()~'^gramsetu_stock_test_[a-f0-9]{12}$' THEN
 IF p_release::text IS DISTINCT FROM gramsetu_test_private.profile_current(session_user)->>'profile_id' OR p_new IS NULL THEN RETURN false;END IF;
 IF p_kind='scoped_list' THEN RETURN p_resource IS NULL;END IF;
 IF p_kind='offer' THEN RETURN gramsetu_test_private.offer_matches(p_resource) AND marketplace.city_commercial_offer_scope_is_current(p_resource,p_new);END IF;
 IF p_kind='order' THEN RETURN EXISTS(SELECT 1 FROM marketplace.city_commercial_checkout_orders c WHERE c.order_id=p_resource AND c.mode='test' AND gramsetu_test_private.offer_matches(c.offer_scope_id));END IF;
 RETURN false;
 END IF;
 IF p_new IS NULL THEN RETURN false; END IF;
 IF p_kind='scoped_list' THEN RETURN p_resource IS NULL; END IF;
 IF p_kind='offer' THEN RETURN p_resource IS NOT NULL AND EXISTS(SELECT 1 FROM marketplace.city_commercial_live_launch_offer_scopes s WHERE s.release_id=p_release AND s.offer_scope_id=p_resource) AND marketplace.city_commercial_live_launch_scope_current(p_resource,p_new,NULL,NULL); END IF;
 IF p_kind='order' THEN RETURN p_resource IS NOT NULL AND EXISTS(SELECT 1 FROM marketplace.city_commercial_live_launch_orders o WHERE o.release_id=p_release AND o.order_id=p_resource) AND marketplace.city_commercial_live_launch_order_current(p_resource); END IF;
 RETURN false;
END $function$;
CREATE OR REPLACE FUNCTION gramsetu_actor_private.submitted_order_current(p_release uuid, p_order uuid, p_scope uuid, p_actor uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'marketplace', 'pg_temp'
AS $function$
BEGIN
 IF current_database()~'^gramsetu_stock_test_[a-f0-9]{12}$' THEN
 RETURN p_release::text=gramsetu_test_private.profile_current(session_user)->>'profile_id' AND gramsetu_test_private.offer_matches(p_scope)
 AND EXISTS(SELECT 1 FROM marketplace.city_commercial_checkout_orders c JOIN marketplace.customer_profiles b ON b.id=c.customer_profile_id WHERE c.order_id=p_order AND c.mode='test' AND c.offer_scope_id=p_scope AND b.user_id=p_actor)
 AND marketplace.city_commercial_checkout_is_current(p_order);END IF;
 RETURN EXISTS(SELECT 1 FROM marketplace.city_commercial_live_launch_orders lo
 JOIN marketplace.city_commercial_checkout_orders c ON c.order_id=lo.order_id AND c.offer_scope_id=lo.offer_scope_id AND c.mode='live'
 JOIN marketplace.orders o ON o.id=c.order_id AND o.customer_profile_id=c.customer_profile_id
 JOIN marketplace.customer_profiles b ON b.id=o.customer_profile_id AND b.user_id=p_actor
 WHERE lo.release_id=p_release AND lo.order_id=p_order AND lo.offer_scope_id=p_scope)
 AND marketplace.city_commercial_live_launch_order_current(p_order);
END $function$;
CREATE OR REPLACE FUNCTION gramsetu_actor_private.filter_order_list(p_release uuid, p_actor uuid, p_rows jsonb, p_limit integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'marketplace', 'pg_temp'
AS $function$
DECLARE v_out jsonb;
BEGIN
 IF jsonb_typeof(p_rows) IS DISTINCT FROM 'array' OR p_limit NOT BETWEEN 1 AND 50 OR jsonb_array_length(p_rows)>p_limit
 THEN RAISE EXCEPTION '0205 list result denied' USING ERRCODE='42501'; END IF;
 IF current_database()~'^gramsetu_stock_test_[a-f0-9]{12}$' THEN
 IF p_release::text IS DISTINCT FROM gramsetu_test_private.profile_current(session_user)->>'profile_id' THEN RAISE EXCEPTION '0225 TEST list scope mismatch' USING ERRCODE='42501';END IF;
 SELECT coalesce(jsonb_agg(e.value ORDER BY e.ord),'[]'::jsonb) INTO v_out FROM jsonb_array_elements(p_rows) WITH ORDINALITY e(value,ord)
 JOIN marketplace.city_commercial_checkout_orders c ON c.order_id::text=e.value->>'order_id' AND c.mode='test' AND gramsetu_test_private.offer_matches(c.offer_scope_id)
 JOIN marketplace.customer_profiles b ON b.id=c.customer_profile_id AND b.user_id=p_actor WHERE e.value->>'mode'='test';
 RETURN v_out;END IF;
 SELECT coalesce(jsonb_agg(e.value ORDER BY e.ord),'[]'::jsonb) INTO v_out
 FROM jsonb_array_elements(p_rows) WITH ORDINALITY e(value,ord)
 JOIN marketplace.city_commercial_live_launch_orders lo ON lo.release_id=p_release AND lo.order_id::text=e.value->>'order_id'
 JOIN marketplace.orders o ON o.id=lo.order_id JOIN marketplace.customer_profiles b ON b.id=o.customer_profile_id AND b.user_id=p_actor
 WHERE e.value->>'mode'='live';
 RETURN v_out;
END $function$;
CREATE OR REPLACE FUNCTION gramsetu_actor_private.read_exact_submit_replay(p_release uuid, p_actor uuid, p_request uuid, p_scope uuid, p_slot uuid, p_quantity integer, p_quote jsonb, p_proof text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'marketplace', 'pg_temp'
AS $function$
DECLARE v_saved marketplace.city_commercial_checkout_orders; v_customer uuid;
BEGIN
 IF p_request IS NULL OR p_actor IS NULL OR p_scope IS NULL OR p_slot IS NULL OR p_quantity IS NULL OR p_quote IS NULL OR p_proof IS NULL
 THEN RAISE EXCEPTION '0206 request invalid' USING ERRCODE='22023'; END IF;
 IF gramsetu_actor_private.verify_bound() IS DISTINCT FROM p_actor OR gramsetu_actor_private.bound_release() IS DISTINCT FROM p_release
 THEN RAISE EXCEPTION '0206 replay actor/release denied' USING ERRCODE='42501'; END IF;
 IF NOT pg_try_advisory_xact_lock(hashtextextended('gs-live-submit:'||p_actor::text||':'||p_request::text,0))
 THEN RAISE EXCEPTION '0206 request unresolved readback required' USING ERRCODE='55000'; END IF;
 SELECT id INTO v_customer FROM marketplace.customer_profiles WHERE user_id=p_actor;
 IF v_customer IS NULL THEN RAISE EXCEPTION '0206 buyer scope denied' USING ERRCODE='42501'; END IF;
 SELECT * INTO v_saved FROM marketplace.city_commercial_checkout_orders WHERE customer_profile_id=v_customer AND request_id=p_request FOR SHARE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 IF v_saved.mode IS DISTINCT FROM (CASE WHEN current_database()~'^gramsetu_stock_test_[a-f0-9]{12}$' THEN 'test' ELSE 'live' END) OR v_saved.offer_scope_id<>p_scope OR v_saved.pickup_slot_id<>p_slot OR v_saved.quantity<>p_quantity
 OR v_saved.reviewed_quote IS DISTINCT FROM p_quote
 OR (CASE WHEN current_database()~'^gramsetu_stock_test_[a-f0-9]{12}$' THEN p_release::text IS DISTINCT FROM gramsetu_test_private.profile_current(session_user)->>'profile_id' OR NOT gramsetu_test_private.offer_matches(p_scope) ELSE NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_live_launch_orders lo WHERE lo.release_id=p_release AND lo.order_id=v_saved.order_id AND lo.offer_scope_id=p_scope) END)
 OR NOT EXISTS(SELECT 1 FROM marketplace.assisted_pickup_plans pl WHERE pl.stock_reservation_id=v_saved.stock_reservation_id AND pl.customer_profile_id=v_customer AND pl.proof_sha256=p_proof)
 THEN RAISE EXCEPTION '0206 exact checkout conflicting replay' USING ERRCODE='22023'; END IF;
 RETURN v_saved.order_id;
END $function$;
CREATE OR REPLACE FUNCTION gramsetu_actor_runtime.submit_my_city_commercial_pickup(p_request_id uuid, p_scope uuid, p_slot uuid, p_quantity integer, p_reviewed_quote jsonb, p_proof_sha256 text, p_confirmed boolean)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE v_actor uuid:=gramsetu_actor_private.verify_bound('submit_my_city_commercial_pickup','offer',p_scope,jsonb_build_object('p_request_id',p_request_id,'p_scope',p_scope,'p_slot',p_slot,'p_quantity',p_quantity,'p_reviewed_quote',p_reviewed_quote,'p_proof_sha256',p_proof_sha256,'p_confirmed',p_confirmed)); v_order uuid;
BEGIN
 -- Even if future registry/closure were misconfigured, unchanged canonical
 -- identity must agree with provider-verified actor before a business call.
 IF marketplace.current_auth_user_id() IS DISTINCT FROM v_actor THEN RAISE EXCEPTION '0205 canonical actor wiring not reviewed' USING ERRCODE='42501'; END IF;
 IF p_confirmed IS DISTINCT FROM true OR p_quantity NOT BETWEEN 1 AND 100 OR p_reviewed_quote->>'mode' IS DISTINCT FROM (CASE WHEN current_database()~'^gramsetu_stock_test_[a-f0-9]{12}$' THEN 'test' ELSE 'live' END) THEN RAISE EXCEPTION '0205 live quote required' USING ERRCODE='42501';END IF;
 IF current_database()~'^gramsetu_stock_test_[a-f0-9]{12}$' THEN IF (p_slot::text IS DISTINCT FROM gramsetu_test_private.profile_current(session_user)->>'pickup_slot_id' OR p_quantity<>1) THEN RAISE EXCEPTION '0225 TEST slot/quantity outside profile' USING ERRCODE='42501';END IF;END IF;
 v_order:=gramsetu_actor_private.read_exact_submit_replay(gramsetu_actor_private.bound_release(),v_actor,p_request_id,p_scope,p_slot,p_quantity,p_reviewed_quote,p_proof_sha256);
 IF v_order IS NOT NULL THEN RETURN v_order; END IF;
 IF NOT gramsetu_actor_private.resource_current(gramsetu_actor_private.bound_release(),'offer',p_scope,true) THEN RAISE EXCEPTION '0206 new admission denied' USING ERRCODE='42501'; END IF;
 v_order:=marketplace.submit_my_city_commercial_pickup(p_request_id,p_scope,p_slot,p_quantity,p_reviewed_quote,p_proof_sha256,p_confirmed);
 IF NOT gramsetu_actor_private.submitted_order_current(gramsetu_actor_private.bound_release(),v_order,p_scope,v_actor) THEN RAISE EXCEPTION '0205 submitted order scope denied' USING ERRCODE='42501';END IF;
 RETURN v_order;
END $function$;
CREATE OR REPLACE FUNCTION gramsetu_actor_runtime.read_my_city_commercial_pickup_quote(p_scope uuid, p_slot uuid, p_quantity integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE v_actor uuid:=gramsetu_actor_private.verify_bound('read_my_city_commercial_pickup_quote','offer',p_scope,jsonb_build_object('p_scope',p_scope,'p_slot',p_slot,'p_quantity',p_quantity));
BEGIN
 -- Even if future registry/closure were misconfigured, unchanged canonical
 -- identity must agree with provider-verified actor before a business call.
 IF marketplace.current_auth_user_id() IS DISTINCT FROM v_actor THEN RAISE EXCEPTION '0205 canonical actor wiring not reviewed' USING ERRCODE='42501'; END IF;
 IF p_quantity NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION '0205 quantity denied' USING ERRCODE='42501';END IF;
 IF current_database()~'^gramsetu_stock_test_[a-f0-9]{12}$' THEN IF (p_slot::text IS DISTINCT FROM gramsetu_test_private.profile_current(session_user)->>'pickup_slot_id' OR p_quantity<>1) THEN RAISE EXCEPTION '0225 TEST quote slot/quantity denied' USING ERRCODE='42501';END IF;END IF;
 RETURN marketplace.read_my_city_commercial_pickup_quote(p_scope,p_slot,p_quantity);
END $function$;
DO $closed$ BEGIN
 IF EXISTS(SELECT 1 FROM gramsetu_test_private.profiles) OR EXISTS(SELECT 1 FROM gramsetu_test_private.authority_keys) OR EXISTS(SELECT 1 FROM gramsetu_test_private.core_keys) OR gramsetu_actor_private.reviewed_actor_wiring() OR gramsetu_ops_private.reviewed_wiring() THEN RAISE EXCEPTION '0225 closed invariant';END IF;
END $closed$;
COMMIT;
