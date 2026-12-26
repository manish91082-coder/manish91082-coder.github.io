-- Isolated TEST-only HOME buyer scope. No existing role/profile/canonical ACL changes.
BEGIN;
DO $$BEGIN IF current_database()!~'^gramsetu_stock_test_[a-f0-9]{12}$' OR gramsetu_actor_private.reviewed_actor_wiring() OR gramsetu_ops_private.reviewed_wiring() THEN RAISE EXCEPTION 'closed disposable database only';END IF;END$$;
CREATE ROLE gs_test_home_buyer NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE SCHEMA gramsetu_home_buyer_private;
CREATE SCHEMA gramsetu_home_buyer_runtime;
REVOKE ALL ON SCHEMA gramsetu_home_buyer_private,gramsetu_home_buyer_runtime FROM PUBLIC,anonymous,authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA gramsetu_home_buyer_private REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA gramsetu_home_buyer_runtime REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
CREATE TABLE gramsetu_home_buyer_private.profile(
 id uuid PRIMARY KEY,actor uuid NOT NULL,session_sha text NOT NULL CHECK(session_sha~'^[a-f0-9]{64}$'),
 scope_id uuid NOT NULL,slot_id uuid NOT NULL,contract_id uuid NOT NULL,address_id uuid NOT NULL,
 source_sha text NOT NULL CHECK(source_sha='39decd8fe7eca5fa67db680830ea5000cacdbf33'),
 archive_sha text NOT NULL CHECK(archive_sha='00d7e2c4cdea51c0929092ab1aa041f7694730d58126d3ab9a105626259bbc8d'),
 runtime_sha text NOT NULL CHECK(runtime_sha='691cc6d487a8e494cd96bf1b2c1dcd13d252f7e50dadda309114783fce8a4882'),manifest_sha text NOT NULL CHECK(manifest_sha='0c79a1bd3952e5c7e4dcb36d2ad59579e5bf21cd46d819c4f36dea94bb2269a1'),
 origin text NOT NULL CHECK(origin='https://gramsetu-home-fixture.invalid'),
 database_name text NOT NULL, review_actor uuid NOT NULL, approve_actor uuid NOT NULL,
 valid_until bigint NOT NULL,transport_key bytea NOT NULL CHECK(octet_length(transport_key)=32),
 reviewer_key bytea NOT NULL CHECK(octet_length(reviewer_key)=32),approver_key bytea NOT NULL CHECK(octet_length(approver_key)=32),
 reviewer_mac text NOT NULL,approver_mac text NOT NULL,
 CHECK(actor<>review_actor AND actor<>approve_actor AND review_actor<>approve_actor AND transport_key<>reviewer_key AND transport_key<>approver_key AND reviewer_key<>approver_key));
CREATE TABLE gramsetu_home_buyer_private.revocations(profile_id uuid PRIMARY KEY REFERENCES gramsetu_home_buyer_private.profile(id));
CREATE TABLE gramsetu_home_buyer_private.used_nonce(profile_id uuid NOT NULL REFERENCES gramsetu_home_buyer_private.profile(id),nonce uuid NOT NULL,PRIMARY KEY(profile_id,nonce));
CREATE TABLE gramsetu_home_buyer_private.created_order(profile_id uuid PRIMARY KEY REFERENCES gramsetu_home_buyer_private.profile(id),order_id uuid NOT NULL UNIQUE,request_id uuid NOT NULL,args_sha text NOT NULL);
DO $$DECLARE n text;BEGIN FOREACH n IN ARRAY ARRAY['profile','revocations','used_nonce','created_order'] LOOP
 EXECUTE format('ALTER TABLE gramsetu_home_buyer_private.%I ENABLE ROW LEVEL SECURITY',n);
 EXECUTE format('REVOKE ALL ON gramsetu_home_buyer_private.%I FROM PUBLIC,anonymous,authenticated,gs_test_home_buyer',n);
 EXECUTE format('CREATE TRIGGER immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON gramsetu_home_buyer_private.%I FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite()',n);
 END LOOP;END$$;
CREATE FUNCTION gramsetu_home_buyer_private.revoke_lock() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$BEGIN PERFORM 1 FROM gramsetu_home_buyer_private.profile WHERE id=NEW.profile_id FOR UPDATE;RETURN NEW;END$$;
CREATE TRIGGER lock_revoke BEFORE INSERT ON gramsetu_home_buyer_private.revocations FOR EACH ROW EXECUTE FUNCTION gramsetu_home_buyer_private.revoke_lock();
CREATE FUNCTION gramsetu_home_buyer_private.binding(p_id uuid) RETURNS gramsetu_home_buyer_private.profile LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE p gramsetu_home_buyer_private.profile;msg text;n bigint:=floor(extract(epoch FROM clock_timestamp()));BEGIN
 IF session_user<>'gs_test_home_buyer' OR current_database()!~'^gramsetu_stock_test_[a-f0-9]{12}$' THEN RAISE EXCEPTION 'HOME lane denied' USING ERRCODE='42501';END IF;
 SELECT * INTO p FROM gramsetu_home_buyer_private.profile WHERE id=p_id FOR SHARE;
 IF p.id IS NULL OR p.database_name<>current_database() OR p.valid_until<=n OR p.valid_until>n+1800 OR EXISTS(SELECT 1 FROM gramsetu_home_buyer_private.revocations WHERE profile_id=p.id) THEN RAISE EXCEPTION 'HOME profile denied' USING ERRCODE='42501';END IF;
 IF NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=p.review_actor AND platform_role='VERIFIER' AND revoked_at IS NULL FOR SHARE)
 OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=p.approve_actor AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL FOR SHARE)
 OR NOT EXISTS(SELECT 1 FROM marketplace.customer_profiles u JOIN marketplace.city_commercial_home_address_reviews a ON a.customer_profile_id=u.id WHERE u.user_id=p.actor AND a.id=p.address_id AND a.revoked_at IS NULL AND a.expires_at>clock_timestamp() FOR SHARE OF u,a)
 OR NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_home_contracts c JOIN marketplace.city_commercial_home_quote_scopes h ON h.id=c.home_scope_id JOIN marketplace.service_areas a ON a.id=h.delivery_service_area_id WHERE c.id=p.contract_id AND c.home_scope_id=p.scope_id AND c.slot_id=p.slot_id AND c.mode='test' AND c.checkout_enabled AND c.revoked_at IS NULL AND c.valid_until>clock_timestamp() AND a.pincode='456001' FOR SHARE OF c,h,a)
 THEN RAISE EXCEPTION 'HOME current exact scope denied' USING ERRCODE='42501';END IF;
 msg:=concat_ws('|','GS-TEST-HOME-BUYER-PROFILE-v1',p.id,p.actor,p.session_sha,p.scope_id,p.slot_id,p.contract_id,p.address_id,p.source_sha,p.archive_sha,p.runtime_sha,p.manifest_sha,p.origin,p.database_name,p.review_actor,p.approve_actor,p.valid_until,encode(sha256(p.transport_key),'hex'));
 IF encode(gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),p.reviewer_key,'sha256'),'hex') IS DISTINCT FROM p.reviewer_mac OR encode(gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),p.approver_key,'sha256'),'hex') IS DISTINCT FROM p.approver_mac THEN RAISE EXCEPTION 'HOME independent admission denied' USING ERRCODE='42501';END IF;
 RETURN p;
END$$;
CREATE FUNCTION gramsetu_home_buyer_runtime.challenge(p_profile uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE p gramsetu_home_buyer_private.profile:=gramsetu_home_buyer_private.binding(p_profile);BEGIN
 RETURN jsonb_build_object('profile',p.id,'actor',p.actor,'session',p.session_sha,'source',p.source_sha,'archive',p.archive_sha,'runtime',p.runtime_sha,'manifest',p.manifest_sha,'origin',p.origin,'database',p.database_name,'scope',p.scope_id,'slot',p.slot_id,'contract',p.contract_id,'address',p.address_id,'xid',pg_current_xact_id()::text,'pid',pg_backend_pid());
END$$;
CREATE FUNCTION gramsetu_home_buyer_runtime.execute(p_profile uuid,p_actor uuid,p_session text,p_op text,p_args jsonb,p_nonce uuid,p_expiry bigint,p_mac text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE p gramsetu_home_buyer_private.profile:=gramsetu_home_buyer_private.binding(p_profile);n bigint:=floor(extract(epoch FROM clock_timestamp()));h text;msg text;v jsonb;prev text;created gramsetu_home_buyer_private.created_order;oid uuid;
BEGIN
 IF p_actor IS DISTINCT FROM p.actor OR p_session IS DISTINCT FROM p.session_sha OR p_nonce IS NULL OR p_expiry IS NULL OR p_expiry<=n OR p_expiry>least(n+20,p.valid_until) OR coalesce(p_mac,'')!~'^[a-f0-9]{64}$' OR jsonb_typeof(p_args) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'HOME actor/session proof denied' USING ERRCODE='42501';END IF;
 IF octet_length(gramsetu_actor_private.canonical_arg(p_args))>16384 THEN RAISE EXCEPTION 'HOME argument budget denied' USING ERRCODE='42501';END IF;
 h:=encode(sha256(convert_to(gramsetu_actor_private.canonical_arg(p_args),'UTF8')),'hex');
 msg:=concat_ws('|','GS-TEST-HOME-BUYER-CALL-v1',p.id,p.actor,p.session_sha,p.source_sha,p.archive_sha,p.runtime_sha,p.manifest_sha,p.origin,p.database_name,pg_current_xact_id()::text,pg_backend_pid(),p_op,h,p_nonce,p_expiry);
 IF gramsetu_actor_crypto.digest(gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),p.transport_key,'sha256'),'sha256') IS DISTINCT FROM gramsetu_actor_crypto.digest(decode(p_mac,'hex'),'sha256') THEN RAISE EXCEPTION 'HOME MAC denied' USING ERRCODE='42501';END IF;
 INSERT INTO gramsetu_home_buyer_private.used_nonce VALUES(p.id,p_nonce) ON CONFLICT DO NOTHING;IF NOT FOUND THEN RAISE EXCEPTION 'HOME nonce consumed' USING ERRCODE='42501';END IF;
 prev:=current_setting('request.jwt.claim.sub',true);PERFORM set_config('request.jwt.claim.sub',p.actor::text,true);
 SELECT * INTO created FROM gramsetu_home_buyer_private.created_order WHERE profile_id=p.id;
 CASE p_op
 WHEN 'WORK' THEN
  IF p_args IS DISTINCT FROM '{"p_role":"BUYER","p_limit":20}'::jsonb THEN RAISE EXCEPTION 'HOME work shape' USING ERRCODE='42501';END IF;
  v:=marketplace.list_my_city_commercial_home_work('BUYER',20);
  v:=jsonb_set(v,'{rows}',coalesce((SELECT jsonb_agg(x) FROM jsonb_array_elements(v->'rows') x WHERE x->>'order_id'=created.order_id::text),'[]'::jsonb));
 WHEN 'ADDRESSES' THEN
  IF p_args IS DISTINCT FROM '{}'::jsonb THEN RAISE EXCEPTION 'HOME address shape' USING ERRCODE='42501';END IF;
  v:=marketplace.list_my_city_commercial_home_address_reviews();SELECT coalesce(jsonb_agg(x),'[]') INTO v FROM jsonb_array_elements(v) x WHERE x->>'review_id'=p.address_id::text AND x->>'pincode'='456001';
 WHEN 'OPTIONS' THEN
  IF p_args IS DISTINCT FROM '{"p_limit":20}'::jsonb THEN RAISE EXCEPTION 'HOME options shape' USING ERRCODE='42501';END IF;
  v:=marketplace.list_my_city_commercial_home_checkout_options(20);v:=jsonb_set(v,'{rows}',coalesce((SELECT jsonb_agg(x||'{"max_quantity":1}'::jsonb) FROM jsonb_array_elements(v->'rows') x WHERE x->>'contract_id'=p.contract_id::text AND x->>'scope_id'=p.scope_id::text AND x->>'slot_id'=p.slot_id::text AND x->>'pincode'='456001'),'[]'::jsonb));
 WHEN 'QUOTE' THEN
  IF p_args IS DISTINCT FROM jsonb_build_object('p_scope_id',p.scope_id,'p_slot_id',p.slot_id,'p_address_review_id',p.address_id,'p_quantity',1) THEN RAISE EXCEPTION 'HOME quote scope denied' USING ERRCODE='42501';END IF;
  v:=marketplace.read_my_city_commercial_home_quote(p.scope_id,p.slot_id,p.address_id,1);
 WHEN 'SUBMIT' THEN
  IF NOT (p_args ?& ARRAY['p_request','p_contract','p_address_review','p_quantity','p_quote','p_proof_sha256','p_confirmed']) OR (SELECT count(*) FROM jsonb_object_keys(p_args))<>7 OR p_args->>'p_contract' IS DISTINCT FROM p.contract_id::text OR p_args->>'p_address_review' IS DISTINCT FROM p.address_id::text OR p_args->'p_quantity' IS DISTINCT FROM '1'::jsonb OR p_args->'p_confirmed' IS DISTINCT FROM 'true'::jsonb OR p_args->'p_quote'->>'home_quote_scope_id' IS DISTINCT FROM p.scope_id::text OR p_args->'p_quote'->>'slot_id' IS DISTINCT FROM p.slot_id::text THEN RAISE EXCEPTION 'HOME checkout scope denied' USING ERRCODE='42501';END IF;
  IF created.profile_id IS NOT NULL AND (created.request_id::text IS DISTINCT FROM p_args->>'p_request' OR created.args_sha<>h) THEN RAISE EXCEPTION 'HOME one order scope denied' USING ERRCODE='42501';END IF;
  oid:=marketplace.submit_my_city_commercial_home_checkout((p_args->>'p_request')::uuid,p.contract_id,p.address_id,1,p_args->'p_quote',p_args->>'p_proof_sha256',true);
  IF created.profile_id IS NULL THEN INSERT INTO gramsetu_home_buyer_private.created_order VALUES(p.id,oid,(p_args->>'p_request')::uuid,h);ELSIF created.order_id<>oid THEN RAISE EXCEPTION 'HOME conflicting result' USING ERRCODE='42501';END IF;
  v:=to_jsonb(oid);
 ELSE RAISE EXCEPTION 'HOME route denied' USING ERRCODE='42501';END CASE;
 PERFORM set_config('request.jwt.claim.sub',coalesce(prev,''),true);RETURN v;
END$$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA gramsetu_home_buyer_private,gramsetu_home_buyer_runtime FROM PUBLIC,anonymous,authenticated;
GRANT USAGE ON SCHEMA gramsetu_home_buyer_runtime TO gs_test_home_buyer;
GRANT EXECUTE ON FUNCTION gramsetu_home_buyer_runtime.challenge(uuid),gramsetu_home_buyer_runtime.execute(uuid,uuid,text,text,jsonb,uuid,bigint,text) TO gs_test_home_buyer;
COMMIT;
