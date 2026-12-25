-- Isolated TEST review only, additive lane. Never deploy to hosted/real database.
BEGIN;
DO $guard$ DECLARE r record;d text;clone text;BEGIN
 IF current_database()!~'^gramsetu_stock_test_[a-f0-9]{12}$' OR EXISTS(SELECT 1 FROM gramsetu_test_private.profiles) OR gramsetu_actor_private.reviewed_actor_wiring() OR gramsetu_ops_private.reviewed_wiring() OR gramsetu_actor_private.live_core_cutover_enabled() OR EXISTS(SELECT 1 FROM marketplace.city_commercial_live_launch_releases WHERE mode='live') THEN RAISE EXCEPTION 'slot TEST isolated closed predecessor required';END IF;
 FOR r IN SELECT * FROM(VALUES
 ('gramsetu_test_private.profile_current(text)','47ef3f5947341122e349473c32037b651240a2cb6f477360ffee7383c14620e3','{postgres=X/postgres,gs_ops_proof_owner=X/postgres,gs_live_actor_proof_owner=X/postgres,gs_live_actor_wrapper_owner=X/postgres,gs_test_ops_grant_issuer_owner=X/postgres}'),
 ('marketplace.list_my_city_commercial_pickup_slots(uuid)','cdef4376a149e9f9ebbbe379c6cee402f6b2cbf3074944c09103ca4a4caf3fa1','{postgres=X/postgres,authenticated=X/postgres}'),
 ('marketplace.city_commercial_pickup_quote(uuid,uuid,integer)','530ed0a8379f31bfaa2c72f5724dfa3b348924fc1e8ccd78ee1ea974706d59da','{postgres=X/postgres}'),
 ('auth.uid()','86b7eade042741dcdc62a6fbdb675c16c6d5d55b92dc896fb763a80cafc147e0',NULL)
 )v(sig,sha,acl) LOOP
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure(r.sig) AND encode(sha256(convert_to(pg_get_functiondef(oid),'UTF8')),'hex')=r.sha AND proacl::text IS NOT DISTINCT FROM r.acl AND pg_get_userbyid(proowner)='postgres') THEN RAISE EXCEPTION 'slot predecessor drift %',r.sig;END IF;
 END LOOP;
END $guard$;
CREATE ROLE gs_test_commercial_slot_reader NOLOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS;
CREATE SCHEMA gramsetu_slot_reader_private;
CREATE SCHEMA gramsetu_slot_reader_runtime;
REVOKE ALL ON SCHEMA gramsetu_slot_reader_private,gramsetu_slot_reader_runtime FROM PUBLIC,anonymous,authenticated;
-- Clone independently pinned existing TEST profile verifier into *new private*
-- schema. Change only its name and exact lane predicate; original unchanged.
DO $clone$ DECLARE d text; c text;BEGIN
 d:=pg_get_functiondef('gramsetu_test_private.profile_current(text)'::regprocedure);
 c:=replace(d,'gramsetu_test_private.profile_current(p_lane text)','gramsetu_slot_reader_private.profile_current(p_lane text)');
 IF c=d OR c!~'p_lane NOT IN\(' THEN RAISE EXCEPTION 'slot profile clone mismatch';END IF;
 c:=regexp_replace(c,'p_lane NOT IN\([^)]*\)','p_lane IS DISTINCT FROM ''gs_test_commercial_slot_reader''');
 IF c~'p_lane NOT IN\(' OR c!~'p_lane IS DISTINCT FROM ''gs_test_commercial_slot_reader''' THEN RAISE EXCEPTION 'slot profile lane clone mismatch';END IF;
 EXECUTE c;
END $clone$;
CREATE TABLE gramsetu_slot_reader_private.keys(profile_id uuid PRIMARY KEY REFERENCES gramsetu_test_private.profiles(id),key_material bytea NOT NULL CHECK(octet_length(key_material)=32));
CREATE TABLE gramsetu_slot_reader_private.admissions(
 profile_id uuid NOT NULL REFERENCES gramsetu_test_private.profiles(id),actor_id uuid NOT NULL REFERENCES neon_auth."user"(id),session_sha text NOT NULL CHECK(session_sha~'^[a-f0-9]{64}$'),
 scope_id uuid NOT NULL REFERENCES marketplace.city_commercial_offer_scopes(id),pincode text NOT NULL CHECK(pincode~'^[1-9][0-9]{5}$'),slot_id uuid NOT NULL REFERENCES marketplace.assisted_pickup_slots(id),
 expires_epoch bigint NOT NULL,reviewer_mac text NOT NULL CHECK(reviewer_mac~'^[a-f0-9]{64}$'),approver_mac text NOT NULL CHECK(approver_mac~'^[a-f0-9]{64}$'),PRIMARY KEY(profile_id,actor_id,session_sha));
CREATE TABLE gramsetu_slot_reader_private.revocations(profile_id uuid NOT NULL,actor_id uuid NOT NULL,session_sha text NOT NULL,revoked_at timestamptz NOT NULL DEFAULT clock_timestamp(),PRIMARY KEY(profile_id,actor_id,session_sha),FOREIGN KEY(profile_id,actor_id,session_sha) REFERENCES gramsetu_slot_reader_private.admissions(profile_id,actor_id,session_sha));
DO $tables$ DECLARE n text;BEGIN FOREACH n IN ARRAY ARRAY['keys','admissions','revocations'] LOOP
 EXECUTE format('ALTER TABLE gramsetu_slot_reader_private.%I ENABLE ROW LEVEL SECURITY',n);
 EXECUTE format('REVOKE ALL ON gramsetu_slot_reader_private.%I FROM PUBLIC,anonymous,authenticated,gs_test_commercial_slot_reader',n);
 EXECUTE format('CREATE TRIGGER slot_reader_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON gramsetu_slot_reader_private.%I FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite()',n);
 END LOOP;END $tables$;
CREATE FUNCTION gramsetu_slot_reader_private.lock_revoke() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$BEGIN
 PERFORM 1 FROM gramsetu_slot_reader_private.admissions WHERE profile_id=NEW.profile_id AND actor_id=NEW.actor_id AND session_sha=NEW.session_sha FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'slot revocation admission missing';END IF;RETURN NEW;
END $$;
CREATE TRIGGER lock_slot_revoke BEFORE INSERT ON gramsetu_slot_reader_private.revocations FOR EACH ROW EXECUTE FUNCTION gramsetu_slot_reader_private.lock_revoke();
CREATE FUNCTION gramsetu_slot_reader_private.binding() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE m jsonb;k bytea;
BEGIN
 IF session_user<>'gs_test_commercial_slot_reader' OR gramsetu_payment_buyer_private.reviewed_wiring() OR gramsetu_refund_read_private.reviewed_wiring() OR gramsetu_refund_discovery_private.reviewed_wiring() THEN RAISE EXCEPTION 'slot isolated TEST lane required' USING ERRCODE='42501';END IF;
 m:=gramsetu_slot_reader_private.profile_current(session_user);
 SELECT key_material INTO STRICT k FROM gramsetu_slot_reader_private.keys WHERE profile_id=(m->>'profile_id')::uuid FOR SHARE;
 IF encode(sha256(k),'hex') IS DISTINCT FROM m->'lanes'->session_user->>'key_sha256' OR m->'lanes'->session_user->>'allowlist_sha256' IS DISTINCT FROM 'c1bcf7f7cbacf889295a0cde996a89452392e68df75cbe1b6c83a4dd96a908bd' THEN RAISE EXCEPTION 'slot exact key pin denied' USING ERRCODE='42501';END IF;
 RETURN m;
END $$;
CREATE FUNCTION gramsetu_slot_reader_runtime.challenge() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE m jsonb:=gramsetu_slot_reader_private.binding();l jsonb:=m->'lanes'->session_user;
BEGIN RETURN jsonb_build_object('test_profile_sha256',m->>'profile_sha256','lane',session_user,'key_id',l->>'key_id','transport_review_sha256',l->>'transport_review_sha256','role_review_sha256',l->>'role_review_sha256','allowlist_sha256',l->>'allowlist_sha256','xid',pg_current_xact_id()::text,'pid',pg_backend_pid());END $$;
CREATE FUNCTION gramsetu_slot_reader_runtime.list_slots(p_actor uuid,p_session text,p_scope uuid,p_pin text,p_slot uuid,p_expiry bigint,p_mac text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE m jsonb:=gramsetu_slot_reader_private.binding();l jsonb:=m->'lanes'->session_user;k bytea;now_s bigint:=floor(extract(epoch FROM clock_timestamp()));msg text;expected bytea;
 b gramsetu_slot_reader_private.admissions;pr gramsetu_test_private.profiles;rv bytea;ap bytea;buyer uuid; q jsonb;slots jsonb;result jsonb;prior_claim text;
BEGIN
 IF p_actor IS NULL OR coalesce(p_session,'')!~'^[a-f0-9]{64}$' OR coalesce(p_mac,'')!~'^[a-f0-9]{64}$' OR p_scope::text IS DISTINCT FROM m->>'offer_scope_id' OR p_slot::text IS DISTINCT FROM m->>'pickup_slot_id' OR coalesce(p_pin,'')!~'^[1-9][0-9]{5}$' OR p_expiry IS NULL OR p_expiry<=now_s OR p_expiry>now_s+20 THEN RAISE EXCEPTION 'slot scope/proof denied' USING ERRCODE='42501';END IF;
 SELECT key_material INTO STRICT k FROM gramsetu_slot_reader_private.keys WHERE profile_id=(m->>'profile_id')::uuid FOR SHARE;
 msg:='GS-TEST-SLOT-READER-v1|'||(m->>'profile_sha256')||'|'||session_user||'|'||(l->>'key_id')||'|'||(l->>'transport_review_sha256')||'|'||(l->>'role_review_sha256')||'|'||(l->>'allowlist_sha256')||'|'||pg_current_xact_id()::text||'|'||pg_backend_pid()::text||'|'||p_session||'|'||p_actor::text||'|'||p_scope::text||'|'||p_pin||'|'||p_slot::text||'|'||p_expiry::text;
 expected:=gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),k,'sha256');
 IF gramsetu_actor_crypto.digest(expected,'sha256')<>gramsetu_actor_crypto.digest(decode(p_mac,'hex'),'sha256') THEN RAISE EXCEPTION 'slot MAC denied' USING ERRCODE='42501';END IF;
 IF NOT(l->'actors' @> jsonb_build_array(p_actor::text)) OR gramsetu_test_private.synthetic_actor_current(p_actor) IS DISTINCT FROM true THEN RAISE EXCEPTION 'slot synthetic profile actor denied' USING ERRCODE='42501';END IF;
 SELECT * INTO b FROM gramsetu_slot_reader_private.admissions WHERE profile_id=(m->>'profile_id')::uuid AND actor_id=p_actor AND session_sha=p_session FOR SHARE;
 IF b.profile_id IS NULL OR b.scope_id IS DISTINCT FROM p_scope OR b.pincode IS DISTINCT FROM p_pin OR b.slot_id IS DISTINCT FROM p_slot OR b.expires_epoch<=now_s OR b.expires_epoch>(m->>'valid_until')::bigint OR EXISTS(SELECT 1 FROM gramsetu_slot_reader_private.revocations r WHERE (r.profile_id,r.actor_id,r.session_sha)=(b.profile_id,b.actor_id,b.session_sha)) THEN RAISE EXCEPTION 'slot current session admission denied' USING ERRCODE='42501';END IF;
 SELECT * INTO STRICT pr FROM gramsetu_test_private.profiles WHERE id=b.profile_id FOR SHARE;
 SELECT key_material INTO STRICT rv FROM gramsetu_test_private.authority_keys WHERE id=pr.reviewer_key_id FOR SHARE;
 SELECT key_material INTO STRICT ap FROM gramsetu_test_private.authority_keys WHERE id=pr.approver_key_id FOR SHARE;
 msg:='GS-TEST-SLOT-ADMISSION-v1|'||(m->>'profile_sha256')||'|'||p_actor::text||'|'||p_session||'|'||p_scope::text||'|'||p_pin||'|'||p_slot::text||'|'||b.expires_epoch::text;
 IF encode(gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),rv,'sha256'),'hex') IS DISTINCT FROM b.reviewer_mac OR encode(gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),ap,'sha256'),'hex') IS DISTINCT FROM b.approver_mac THEN RAISE EXCEPTION 'slot admission dual MAC denied' USING ERRCODE='42501';END IF;
 SELECT id INTO buyer FROM marketplace.customer_profiles WHERE user_id=p_actor FOR SHARE;
 IF buyer IS NULL OR marketplace.lock_city_commercial_buyer_current(buyer) IS DISTINCT FROM true THEN RAISE EXCEPTION 'slot current buyer denied' USING ERRCODE='42501';END IF;
 IF NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_offer_scopes s JOIN marketplace.commercial_merchant_seller_scopes ms ON ms.id=s.merchant_scope_id JOIN marketplace.commercial_merchant_accounts ma ON ma.id=ms.merchant_account_id WHERE s.id=p_scope AND s.mode='test' AND s.pincode=p_pin AND ma.mode='test' AND ma.id::text=m->>'merchant_account_id' AND ma.provider_account_id=m->>'provider_account_id') THEN RAISE EXCEPTION 'slot exact service PIN/merchant denied' USING ERRCODE='42501';END IF;
 q:=marketplace.city_commercial_pickup_quote(p_scope,p_slot,1);
 IF q IS NULL OR q->>'mode' IS DISTINCT FROM 'test' OR q->>'quantity' IS DISTINCT FROM '1' THEN RETURN '[]'::jsonb;END IF;
 IF EXISTS(SELECT 1 FROM marketplace.organisation_members om WHERE om.user_id=p_actor AND om.organisation_id=(q->>'seller_id')::uuid AND om.membership_status='ACTIVE') THEN RAISE EXCEPTION 'slot buyer/seller separation' USING ERRCODE='42501';END IF;
 -- Exact synthetic auth.uid bootstrap pinned above; set only after all signed
 -- authorization, restore even on failure. This is not hosted auth support.
 prior_claim:=current_setting('request.jwt.claim.sub',true);
 BEGIN
  PERFORM set_config('request.jwt.claim.sub',p_actor::text,true);
  IF auth.uid() IS DISTINCT FROM p_actor THEN RAISE EXCEPTION 'slot fixture canonical actor mismatch' USING ERRCODE='42501';END IF;
  slots:=marketplace.list_my_city_commercial_pickup_slots(p_scope);
 EXCEPTION WHEN OTHERS THEN PERFORM set_config('request.jwt.claim.sub',coalesce(prior_claim,''),true);RAISE;
 END;
 PERFORM set_config('request.jwt.claim.sub',coalesce(prior_claim,''),true);
 IF jsonb_typeof(slots) IS DISTINCT FROM 'array' OR jsonb_array_length(slots)>5 THEN RAISE EXCEPTION 'slot exact projection invalid' USING ERRCODE='42501';END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('slot_id',s->>'slot_id','opens_at',s->>'opens_at','closes_at',s->>'closes_at')),'[]'::jsonb) INTO result FROM jsonb_array_elements(slots) s WHERE s->>'slot_id'=p_slot::text;
 IF jsonb_array_length(result)>1 OR (jsonb_array_length(result)=1 AND (result->0->>'opens_at' IS NULL OR result->0->>'closes_at' IS NULL)) THEN RAISE EXCEPTION 'slot exact profile projection invalid' USING ERRCODE='42501';END IF;
 RETURN result;
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA gramsetu_slot_reader_private,gramsetu_slot_reader_runtime FROM PUBLIC,anonymous,authenticated,gs_test_commercial_slot_reader;
GRANT USAGE ON SCHEMA gramsetu_slot_reader_runtime TO gs_test_commercial_slot_reader;
GRANT EXECUTE ON FUNCTION gramsetu_slot_reader_runtime.challenge(),gramsetu_slot_reader_runtime.list_slots(uuid,text,uuid,text,uuid,bigint,text) TO gs_test_commercial_slot_reader;
COMMIT;
