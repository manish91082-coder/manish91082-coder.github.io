-- REVIEW ONLY, additive role-scoped TEST signed read projections. No deployed role.
BEGIN;
DO $guard$ DECLARE r record;BEGIN
 IF current_database()!~'^gramsetu_stock_test_[a-f0-9]{12}$' OR EXISTS(SELECT 1 FROM gramsetu_test_private.profiles) OR gramsetu_actor_private.reviewed_actor_wiring() OR gramsetu_ops_private.reviewed_wiring() OR gramsetu_actor_private.live_core_cutover_enabled() OR EXISTS(SELECT 1 FROM marketplace.city_commercial_live_launch_releases WHERE mode='live') THEN RAISE EXCEPTION '0257 closed TEST predecessor required';END IF;
 FOR r IN SELECT * FROM(VALUES
 ('gramsetu_test_private.profile_current(text)','47ef3f5947341122e349473c32037b651240a2cb6f477360ffee7383c14620e3','{postgres=X/postgres,gs_ops_proof_owner=X/postgres,gs_live_actor_proof_owner=X/postgres,gs_live_actor_wrapper_owner=X/postgres,gs_test_ops_grant_issuer_owner=X/postgres}'),
 ('marketplace.list_my_city_commercial_pickup_acceptance_work(integer)','cfc62e8a259689bb5da4ee37268beb560a25a6d63349fedf12e6ecb005337485','{postgres=X/postgres,authenticated=X/postgres}'),
 ('marketplace.list_my_city_commercial_pickup_slots(uuid)','cdef4376a149e9f9ebbbe379c6cee402f6b2cbf3074944c09103ca4a4caf3fa1','{postgres=X/postgres,authenticated=X/postgres}')
 )v(sig,sha,acl) LOOP
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure(r.sig) AND encode(sha256(convert_to(pg_get_functiondef(oid),'UTF8')),'hex')=r.sha AND proacl::text IS NOT DISTINCT FROM r.acl AND pg_get_userbyid(proowner)='postgres') THEN RAISE EXCEPTION '0257 predecessor drift %',r.sig;END IF;
 END LOOP;
END $guard$;
CREATE ROLE gs_test_pickup_slot_read NOLOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS;
CREATE ROLE gs_test_pickup_accept_read NOLOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS;
CREATE SCHEMA gramsetu_pickup_read_private;
CREATE SCHEMA gramsetu_pickup_read_runtime;
REVOKE ALL ON SCHEMA gramsetu_pickup_read_private,gramsetu_pickup_read_runtime FROM PUBLIC,anonymous,authenticated;
-- Clone exactly pinned SQL definitions into private schema only. Explicit
-- actor originates exclusively from verified dual session+operation admission.
-- No auth.uid override, set_config, claim injection or canonical role grant.
DO $clone$ DECLARE d text;c text;BEGIN
 d:=pg_get_functiondef('gramsetu_test_private.profile_current(text)'::regprocedure);
 c:=replace(d,'gramsetu_test_private.profile_current(p_lane text)','gramsetu_pickup_read_private.profile_current(p_lane text)');
 IF c=d OR c!~'p_lane NOT IN\(' THEN RAISE EXCEPTION '0257 profile clone mismatch';END IF;
 c:=regexp_replace(c,'p_lane NOT IN\([^)]*\)','p_lane NOT IN(''gs_test_pickup_slot_read'',''gs_test_pickup_accept_read'')');
 IF c!~'p_lane NOT IN\(''gs_test_pickup_slot_read'',''gs_test_pickup_accept_read''\)' THEN RAISE EXCEPTION '0257 profile lane mismatch';END IF;
 EXECUTE c;
 d:=pg_get_functiondef('marketplace.list_my_city_commercial_pickup_slots(uuid)'::regprocedure);
 c:=replace(d,'marketplace.list_my_city_commercial_pickup_slots(p_scope uuid)','gramsetu_pickup_read_private.slots_projection(p_actor uuid,p_scope uuid)');
 IF c=d OR position('user_id=auth.uid()' IN c)=0 THEN RAISE EXCEPTION '0257 slot clone mismatch';END IF;
 c:=replace(c,'user_id=auth.uid()','user_id=p_actor');IF c~'auth\.uid' THEN RAISE EXCEPTION '0257 slot claim mismatch';END IF;EXECUTE c;
 d:=pg_get_functiondef('marketplace.list_my_city_commercial_pickup_acceptance_work(integer)'::regprocedure);
 c:=replace(d,'marketplace.list_my_city_commercial_pickup_acceptance_work(p_limit integer DEFAULT 20)','gramsetu_pickup_read_private.accept_projection(actor uuid,p_scope uuid,p_slot uuid,p_limit integer)');
 IF c=d OR position('actor uuid:=marketplace.current_auth_user_id();' IN c)=0 OR position('WHERE o.order_status=''ORDER_CREATED''' IN c)=0 THEN RAISE EXCEPTION '0257 accept clone mismatch';END IF;
 c:=replace(c,'actor uuid:=marketplace.current_auth_user_id();','');
 c:=replace(c,'WHERE o.order_status=''ORDER_CREATED''','WHERE checkout.offer_scope_id=p_scope AND checkout.pickup_slot_id=p_slot AND o.order_status=''ORDER_CREATED''');
 IF c~'current_auth_user_id' THEN RAISE EXCEPTION '0257 accept claim mismatch';END IF;EXECUTE c;
END $clone$;
CREATE TABLE gramsetu_pickup_read_private.keys(profile_id uuid REFERENCES gramsetu_test_private.profiles(id),lane text CHECK(lane IN('gs_test_pickup_slot_read','gs_test_pickup_accept_read')),key_material bytea NOT NULL CHECK(octet_length(key_material)=32),PRIMARY KEY(profile_id,lane));
CREATE TABLE gramsetu_pickup_read_private.admissions(
 profile_id uuid NOT NULL REFERENCES gramsetu_test_private.profiles(id),lane text NOT NULL CHECK(lane IN('gs_test_pickup_slot_read','gs_test_pickup_accept_read')),actor_id uuid NOT NULL REFERENCES neon_auth."user"(id),session_sha text NOT NULL CHECK(session_sha~'^[a-f0-9]{64}$'),
 scope_id uuid NOT NULL REFERENCES marketplace.city_commercial_offer_scopes(id),pincode text NOT NULL CHECK(pincode~'^[1-9][0-9]{5}$'),slot_id uuid NOT NULL REFERENCES marketplace.assisted_pickup_slots(id),expires_epoch bigint NOT NULL,
 reviewer_mac text NOT NULL CHECK(reviewer_mac~'^[a-f0-9]{64}$'),approver_mac text NOT NULL CHECK(approver_mac~'^[a-f0-9]{64}$'),PRIMARY KEY(profile_id,lane,actor_id,session_sha));
CREATE TABLE gramsetu_pickup_read_private.revocations(profile_id uuid NOT NULL,lane text NOT NULL,actor_id uuid NOT NULL,session_sha text NOT NULL,revoked_at timestamptz NOT NULL DEFAULT clock_timestamp(),PRIMARY KEY(profile_id,lane,actor_id,session_sha),FOREIGN KEY(profile_id,lane,actor_id,session_sha) REFERENCES gramsetu_pickup_read_private.admissions(profile_id,lane,actor_id,session_sha));
DO $tables$ DECLARE n text;BEGIN FOREACH n IN ARRAY ARRAY['keys','admissions','revocations'] LOOP
 EXECUTE format('ALTER TABLE gramsetu_pickup_read_private.%I ENABLE ROW LEVEL SECURITY',n);
 EXECUTE format('REVOKE ALL ON gramsetu_pickup_read_private.%I FROM PUBLIC,anonymous,authenticated,gs_test_pickup_slot_read,gs_test_pickup_accept_read',n);
 EXECUTE format('CREATE TRIGGER pickup_read_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON gramsetu_pickup_read_private.%I FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite()',n);
 END LOOP;END $tables$;
CREATE FUNCTION gramsetu_pickup_read_private.lock_revoke() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$BEGIN
 PERFORM 1 FROM gramsetu_pickup_read_private.admissions WHERE (profile_id,lane,actor_id,session_sha)=(NEW.profile_id,NEW.lane,NEW.actor_id,NEW.session_sha) FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION '0257 revocation admission missing';END IF;RETURN NEW;
END $$;
CREATE TRIGGER lock_pickup_read_revoke BEFORE INSERT ON gramsetu_pickup_read_private.revocations FOR EACH ROW EXECUTE FUNCTION gramsetu_pickup_read_private.lock_revoke();
CREATE FUNCTION gramsetu_pickup_read_private.binding() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE m jsonb;k bytea;BEGIN
 IF session_user NOT IN('gs_test_pickup_slot_read','gs_test_pickup_accept_read') OR gramsetu_payment_buyer_private.reviewed_wiring() OR gramsetu_refund_read_private.reviewed_wiring() OR gramsetu_refund_discovery_private.reviewed_wiring() THEN RAISE EXCEPTION '0257 isolated read lane required' USING ERRCODE='42501';END IF;
 m:=gramsetu_pickup_read_private.profile_current(session_user);
 SELECT key_material INTO STRICT k FROM gramsetu_pickup_read_private.keys WHERE profile_id=(m->>'profile_id')::uuid AND lane=session_user FOR SHARE;
 IF encode(sha256(k),'hex') IS DISTINCT FROM m->'lanes'->session_user->>'key_sha256' THEN RAISE EXCEPTION '0257 exact key pin denied' USING ERRCODE='42501';END IF;RETURN m;
END $$;
CREATE FUNCTION gramsetu_pickup_read_runtime.challenge() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE m jsonb:=gramsetu_pickup_read_private.binding();l jsonb:=m->'lanes'->session_user;
BEGIN RETURN jsonb_build_object('profile_sha256',m->>'profile_sha256','profile_id',m->>'profile_id','project',m->>'project','branch',m->>'branch','database',m->>'database','deployment_id',m->>'deployment_id','lane',session_user,'key_id',l->>'key_id','transport_review_sha256',l->>'transport_review_sha256','role_review_sha256',l->>'role_review_sha256','allowlist_sha256',l->>'allowlist_sha256','xid',pg_current_xact_id()::text,'pid',pg_backend_pid());END $$;
CREATE FUNCTION gramsetu_pickup_read_runtime.read_scoped(p_actor uuid,p_session text,p_op text,p_scope uuid,p_pin text,p_slot uuid,p_limit integer,p_expiry bigint,p_mac text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE m jsonb:=gramsetu_pickup_read_private.binding();l jsonb:=m->'lanes'->session_user;k bytea;now_s bigint:=floor(extract(epoch FROM clock_timestamp()));msg text;expected bytea;b gramsetu_pickup_read_private.admissions;pr gramsetu_test_private.profiles;rv bytea;ap bytea;buyer uuid;q jsonb;slots jsonb;result jsonb;seller uuid;
BEGIN
 IF p_actor IS NULL OR coalesce(p_session,'')!~'^[a-f0-9]{64}$' OR coalesce(p_mac,'')!~'^[a-f0-9]{64}$' OR p_scope::text IS DISTINCT FROM m->>'offer_scope_id' OR p_slot::text IS DISTINCT FROM m->>'pickup_slot_id' OR coalesce(p_pin,'')!~'^[1-9][0-9]{5}$' OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 20 OR p_expiry IS NULL OR p_expiry<=now_s OR p_expiry>now_s+20 OR NOT coalesce((session_user='gs_test_pickup_slot_read' AND p_op='SLOTS' AND p_limit=1) OR (session_user='gs_test_pickup_accept_read' AND p_op='ACCEPT'),false) THEN RAISE EXCEPTION '0257 exact scope/proof denied' USING ERRCODE='42501';END IF;
 SELECT key_material INTO STRICT k FROM gramsetu_pickup_read_private.keys WHERE profile_id=(m->>'profile_id')::uuid AND lane=session_user FOR SHARE;
 msg:='GS-TEST-PICKUP-READ-v1|'||(m->>'profile_sha256')||'|'||(m->>'deployment_id')||'|'||(m->>'project')||'|'||(m->>'branch')||'|'||(m->>'database')||'|'||session_user||'|'||(l->>'key_id')||'|'||(l->>'transport_review_sha256')||'|'||(l->>'role_review_sha256')||'|'||(l->>'allowlist_sha256')||'|'||pg_current_xact_id()::text||'|'||pg_backend_pid()::text||'|'||p_session||'|'||p_actor::text||'|'||p_op||'|'||p_scope::text||'|'||p_pin||'|'||p_slot::text||'|'||p_limit::text||'|'||p_expiry::text;
 expected:=gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),k,'sha256');
 IF gramsetu_actor_crypto.digest(expected,'sha256')<>gramsetu_actor_crypto.digest(decode(p_mac,'hex'),'sha256') OR NOT(l->'actors' @> jsonb_build_array(p_actor::text)) OR gramsetu_test_private.synthetic_actor_current(p_actor) IS DISTINCT FROM true THEN RAISE EXCEPTION '0257 exact actor proof denied' USING ERRCODE='42501';END IF;
 SELECT * INTO b FROM gramsetu_pickup_read_private.admissions WHERE (profile_id,lane,actor_id,session_sha)=((m->>'profile_id')::uuid,session_user,p_actor,p_session) FOR SHARE;
 IF b.profile_id IS NULL OR b.scope_id IS DISTINCT FROM p_scope OR b.pincode IS DISTINCT FROM p_pin OR b.slot_id IS DISTINCT FROM p_slot OR b.expires_epoch<=now_s OR b.expires_epoch>(m->>'valid_until')::bigint OR EXISTS(SELECT 1 FROM gramsetu_pickup_read_private.revocations r WHERE (r.profile_id,r.lane,r.actor_id,r.session_sha)=(b.profile_id,b.lane,b.actor_id,b.session_sha)) THEN RAISE EXCEPTION '0257 current admission denied' USING ERRCODE='42501';END IF;
 SELECT * INTO STRICT pr FROM gramsetu_test_private.profiles WHERE id=b.profile_id FOR SHARE;
 SELECT key_material INTO STRICT rv FROM gramsetu_test_private.authority_keys WHERE id=pr.reviewer_key_id FOR SHARE;SELECT key_material INTO STRICT ap FROM gramsetu_test_private.authority_keys WHERE id=pr.approver_key_id FOR SHARE;
 msg:='GS-TEST-PICKUP-READ-ADMISSION-v1|'||(m->>'profile_sha256')||'|'||session_user||'|'||p_actor::text||'|'||p_session||'|'||p_scope::text||'|'||p_pin||'|'||p_slot::text||'|'||b.expires_epoch::text;
 IF encode(gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),rv,'sha256'),'hex') IS DISTINCT FROM b.reviewer_mac OR encode(gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),ap,'sha256'),'hex') IS DISTINCT FROM b.approver_mac THEN RAISE EXCEPTION '0257 dual admission denied' USING ERRCODE='42501';END IF;
 SELECT ms.seller_organisation_id INTO seller FROM marketplace.city_commercial_offer_scopes s JOIN marketplace.commercial_merchant_seller_scopes ms ON ms.id=s.merchant_scope_id JOIN marketplace.commercial_merchant_accounts ma ON ma.id=ms.merchant_account_id WHERE s.id=p_scope AND s.mode='test' AND s.pincode=p_pin AND ma.mode='test' AND ma.id::text=m->>'merchant_account_id' AND ma.provider_account_id=m->>'provider_account_id';
 IF seller IS NULL THEN RAISE EXCEPTION '0257 scope merchant denied' USING ERRCODE='42501';END IF;
 IF p_op='SLOTS' THEN
  SELECT id INTO buyer FROM marketplace.customer_profiles WHERE user_id=p_actor FOR SHARE;
  IF buyer IS NULL OR marketplace.lock_city_commercial_buyer_current(buyer) IS DISTINCT FROM true OR EXISTS(SELECT 1 FROM marketplace.organisation_members om WHERE om.user_id=p_actor AND om.organisation_id=seller AND om.membership_status='ACTIVE') THEN RAISE EXCEPTION '0257 current buyer denied' USING ERRCODE='42501';END IF;
  q:=marketplace.city_commercial_pickup_quote(p_scope,p_slot,1);IF q IS NULL OR q->>'mode' IS DISTINCT FROM 'test' OR q->>'quantity' IS DISTINCT FROM '1' THEN RETURN '[]'::jsonb;END IF;
  slots:=gramsetu_pickup_read_private.slots_projection(p_actor,p_scope);
  IF jsonb_typeof(slots) IS DISTINCT FROM 'array' OR jsonb_array_length(slots)>5 THEN RAISE EXCEPTION '0257 slot projection invalid' USING ERRCODE='42501';END IF;
  SELECT coalesce(jsonb_agg(s),'[]'::jsonb) INTO result FROM jsonb_array_elements(slots) s WHERE s->>'slot_id'=p_slot::text;RETURN result;
 END IF;
 IF marketplace.city_commercial_seller_is_current(seller) IS DISTINCT FROM true THEN RAISE EXCEPTION '0257 current seller denied' USING ERRCODE='42501';END IF;
 PERFORM 1 FROM marketplace.organisation_members WHERE organisation_id=seller AND user_id=p_actor AND membership_status='ACTIVE' AND member_role IN('OWNER','ADMIN','SELLER_OPERATOR');
 IF NOT FOUND THEN RAISE EXCEPTION '0257 current seller member denied' USING ERRCODE='42501';END IF;
 result:=gramsetu_pickup_read_private.accept_projection(p_actor,p_scope,p_slot,p_limit);
 -- Preserve canonical order-first lock order; final current membership check
 -- also covers empty projection. No seller lock is taken before its order.
 IF marketplace.lock_city_commercial_seller_current(seller) IS DISTINCT FROM true THEN RAISE EXCEPTION '0257 seller changed' USING ERRCODE='42501';END IF;
 PERFORM 1 FROM marketplace.organisation_members WHERE organisation_id=seller AND user_id=p_actor AND membership_status='ACTIVE' AND member_role IN('OWNER','ADMIN','SELLER_OPERATOR') FOR SHARE;IF NOT FOUND THEN RAISE EXCEPTION '0257 seller member changed' USING ERRCODE='42501';END IF;
 IF jsonb_typeof(result) IS DISTINCT FROM 'array' OR jsonb_array_length(result)>p_limit THEN RAISE EXCEPTION '0257 accept projection invalid' USING ERRCODE='42501';END IF;
 RETURN jsonb_build_object('actor_id',p_actor,'mode','test','operation','ACCEPT','rows',result);
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA gramsetu_pickup_read_private,gramsetu_pickup_read_runtime FROM PUBLIC,anonymous,authenticated,gs_test_pickup_slot_read,gs_test_pickup_accept_read;
GRANT USAGE ON SCHEMA gramsetu_pickup_read_runtime TO gs_test_pickup_slot_read,gs_test_pickup_accept_read;
GRANT EXECUTE ON FUNCTION gramsetu_pickup_read_runtime.challenge(),gramsetu_pickup_read_runtime.read_scoped(uuid,text,text,uuid,text,uuid,integer,bigint,text) TO gs_test_pickup_slot_read,gs_test_pickup_accept_read;
COMMIT;
