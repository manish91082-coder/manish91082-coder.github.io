-- Detached TEST-only review. Existing functions/grants unchanged.
BEGIN;
DO $guard$ BEGIN
 IF current_database()!~'^gramsetu_stock_test_[a-f0-9]{12}$' OR EXISTS(SELECT 1 FROM gramsetu_test_private.profiles) OR gramsetu_actor_private.reviewed_actor_wiring() OR gramsetu_ops_private.reviewed_wiring() OR gramsetu_actor_private.live_core_cutover_enabled() OR EXISTS(SELECT 1 FROM marketplace.city_commercial_live_launch_releases WHERE mode='live') THEN RAISE EXCEPTION 'pickup offer closed TEST predecessor required';END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('gramsetu_test_private.profile_current(text)') AND encode(sha256(convert_to(pg_get_functiondef(oid),'UTF8')),'hex')='47ef3f5947341122e349473c32037b651240a2cb6f477360ffee7383c14620e3' AND pg_get_userbyid(proowner)='postgres') THEN RAISE EXCEPTION 'pickup offer profile predecessor drift';END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('marketplace.list_city_commercial_pickup_offers(text,integer)') AND encode(sha256(convert_to(pg_get_functiondef(oid),'UTF8')),'hex')='e28b19e247f785fd36fd32492e5a4b2369697eb5d814375824e9b3bb985c311e' AND proacl::text='{postgres=X/postgres,anonymous=X/postgres,authenticated=X/postgres}' AND pg_get_userbyid(proowner)='postgres') THEN RAISE EXCEPTION 'pickup offer canonical predecessor drift';END IF;
END $guard$;
CREATE ROLE gs_test_pickup_offer_read NOLOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS;
CREATE SCHEMA gramsetu_pickup_offer_private;
CREATE SCHEMA gramsetu_pickup_offer_runtime;
REVOKE ALL ON SCHEMA gramsetu_pickup_offer_private,gramsetu_pickup_offer_runtime FROM PUBLIC,anonymous,authenticated;
DO $clone$ DECLARE d text;c text;BEGIN
 d:=pg_get_functiondef('gramsetu_test_private.profile_current(text)'::regprocedure);
 c:=replace(d,'gramsetu_test_private.profile_current(p_lane text)','gramsetu_pickup_offer_private.profile_current(p_lane text)');
 IF c=d OR c!~'p_lane NOT IN\(' THEN RAISE EXCEPTION 'pickup offer profile clone mismatch';END IF;
 c:=regexp_replace(c,'p_lane NOT IN\([^)]*\)','p_lane NOT IN(''gs_test_pickup_offer_read'')');
 IF c!~'p_lane NOT IN\(''gs_test_pickup_offer_read''\)' THEN RAISE EXCEPTION 'pickup offer lane mismatch';END IF;EXECUTE c;
END $clone$;
CREATE TABLE gramsetu_pickup_offer_private.keys(profile_id uuid PRIMARY KEY REFERENCES gramsetu_test_private.profiles(id),key_material bytea NOT NULL CHECK(octet_length(key_material)=32));
CREATE TABLE gramsetu_pickup_offer_private.admissions(
 profile_id uuid PRIMARY KEY REFERENCES gramsetu_test_private.profiles(id),scope_id uuid NOT NULL REFERENCES marketplace.city_commercial_offer_scopes(id),pincode text NOT NULL CHECK(pincode~'^[1-9][0-9]{5}$'),expires_epoch bigint NOT NULL,
 reviewer_mac text NOT NULL CHECK(reviewer_mac~'^[a-f0-9]{64}$'),approver_mac text NOT NULL CHECK(approver_mac~'^[a-f0-9]{64}$'));
CREATE TABLE gramsetu_pickup_offer_private.revocations(profile_id uuid PRIMARY KEY REFERENCES gramsetu_pickup_offer_private.admissions(profile_id),revoked_at timestamptz NOT NULL DEFAULT clock_timestamp());
DO $tables$ DECLARE n text;BEGIN FOREACH n IN ARRAY ARRAY['keys','admissions','revocations'] LOOP
 EXECUTE format('ALTER TABLE gramsetu_pickup_offer_private.%I ENABLE ROW LEVEL SECURITY',n);
 EXECUTE format('REVOKE ALL ON gramsetu_pickup_offer_private.%I FROM PUBLIC,anonymous,authenticated,gs_test_pickup_offer_read',n);
 EXECUTE format('CREATE TRIGGER pickup_offer_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON gramsetu_pickup_offer_private.%I FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite()',n);
 END LOOP;END $tables$;
CREATE FUNCTION gramsetu_pickup_offer_private.lock_revoke() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$BEGIN
 PERFORM 1 FROM gramsetu_pickup_offer_private.admissions WHERE profile_id=NEW.profile_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'pickup offer revocation admission missing';END IF;RETURN NEW;
END $$;
CREATE TRIGGER lock_pickup_offer_revoke BEFORE INSERT ON gramsetu_pickup_offer_private.revocations FOR EACH ROW EXECUTE FUNCTION gramsetu_pickup_offer_private.lock_revoke();
CREATE FUNCTION gramsetu_pickup_offer_private.binding() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE m jsonb;k bytea;BEGIN
 IF session_user<>'gs_test_pickup_offer_read' OR gramsetu_payment_buyer_private.reviewed_wiring() OR gramsetu_refund_read_private.reviewed_wiring() OR gramsetu_refund_discovery_private.reviewed_wiring() THEN RAISE EXCEPTION 'pickup offer isolated TEST lane required' USING ERRCODE='42501';END IF;
 m:=gramsetu_pickup_offer_private.profile_current(session_user);
 SELECT key_material INTO STRICT k FROM gramsetu_pickup_offer_private.keys WHERE profile_id=(m->>'profile_id')::uuid FOR SHARE;
 IF encode(sha256(k),'hex') IS DISTINCT FROM m->'lanes'->session_user->>'key_sha256' OR m->'lanes'->session_user->'actors' IS DISTINCT FROM '[]'::jsonb THEN RAISE EXCEPTION 'pickup offer exact nonactor key pin denied' USING ERRCODE='42501';END IF;RETURN m;
END $$;
CREATE FUNCTION gramsetu_pickup_offer_runtime.challenge() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE m jsonb:=gramsetu_pickup_offer_private.binding();l jsonb:=m->'lanes'->session_user;
BEGIN RETURN jsonb_build_object('profile_sha256',m->>'profile_sha256','profile_id',m->>'profile_id','project',m->>'project','branch',m->>'branch','database',m->>'database','deployment_id',m->>'deployment_id','lane',session_user,'key_id',l->>'key_id','transport_review_sha256',l->>'transport_review_sha256','role_review_sha256',l->>'role_review_sha256','allowlist_sha256',l->>'allowlist_sha256','xid',pg_current_xact_id()::text,'pid',pg_backend_pid());END $$;
CREATE FUNCTION gramsetu_pickup_offer_runtime.read_offer(p_scope uuid,p_pin text,p_limit integer,p_expiry bigint,p_mac text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE m jsonb:=gramsetu_pickup_offer_private.binding();l jsonb:=m->'lanes'->session_user;k bytea;now_s bigint:=floor(extract(epoch FROM clock_timestamp()));msg text;expected bytea;b gramsetu_pickup_offer_private.admissions;pr gramsetu_test_private.profiles;rv bytea;ap bytea;q jsonb;result jsonb;rows jsonb;
BEGIN
 IF coalesce(p_mac,'')!~'^[a-f0-9]{64}$' OR p_scope::text IS DISTINCT FROM m->>'offer_scope_id' OR coalesce(p_pin,'')!~'^[1-9][0-9]{5}$' OR p_limit IS DISTINCT FROM 12 OR p_expiry IS NULL OR p_expiry<=now_s OR p_expiry>now_s+20 THEN RAISE EXCEPTION 'pickup offer exact scope/proof denied' USING ERRCODE='42501';END IF;
 SELECT key_material INTO STRICT k FROM gramsetu_pickup_offer_private.keys WHERE profile_id=(m->>'profile_id')::uuid FOR SHARE;
 msg:='GS-TEST-PICKUP-OFFER-v1|'||(m->>'profile_sha256')||'|'||(m->>'deployment_id')||'|'||(m->>'project')||'|'||(m->>'branch')||'|'||(m->>'database')||'|'||session_user||'|'||(l->>'key_id')||'|'||(l->>'transport_review_sha256')||'|'||(l->>'role_review_sha256')||'|'||(l->>'allowlist_sha256')||'|'||pg_current_xact_id()::text||'|'||pg_backend_pid()::text||'|'||p_scope::text||'|'||p_pin||'|'||p_limit::text||'|'||p_expiry::text;
 expected:=gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),k,'sha256');
 IF gramsetu_actor_crypto.digest(expected,'sha256')<>gramsetu_actor_crypto.digest(decode(p_mac,'hex'),'sha256') THEN RAISE EXCEPTION 'pickup offer proof denied' USING ERRCODE='42501';END IF;
 SELECT * INTO b FROM gramsetu_pickup_offer_private.admissions WHERE profile_id=(m->>'profile_id')::uuid FOR SHARE;
 IF b.profile_id IS NULL OR b.scope_id IS DISTINCT FROM p_scope OR b.pincode IS DISTINCT FROM p_pin OR b.expires_epoch<=now_s OR b.expires_epoch>(m->>'valid_until')::bigint OR EXISTS(SELECT 1 FROM gramsetu_pickup_offer_private.revocations r WHERE r.profile_id=b.profile_id) THEN RAISE EXCEPTION 'pickup offer current admission denied' USING ERRCODE='42501';END IF;
 SELECT * INTO STRICT pr FROM gramsetu_test_private.profiles WHERE id=b.profile_id FOR SHARE;
 SELECT key_material INTO STRICT rv FROM gramsetu_test_private.authority_keys WHERE id=pr.reviewer_key_id FOR SHARE;
 SELECT key_material INTO STRICT ap FROM gramsetu_test_private.authority_keys WHERE id=pr.approver_key_id FOR SHARE;
 msg:='GS-TEST-PICKUP-OFFER-ADMISSION-v1|'||(m->>'profile_sha256')||'|'||session_user||'|'||p_scope::text||'|'||p_pin||'|12|'||b.expires_epoch::text;
 IF encode(gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),rv,'sha256'),'hex') IS DISTINCT FROM b.reviewer_mac OR encode(gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),ap,'sha256'),'hex') IS DISTINCT FROM b.approver_mac THEN RAISE EXCEPTION 'pickup offer dual admission denied' USING ERRCODE='42501';END IF;
 PERFORM 1 FROM marketplace.city_commercial_offer_scopes s JOIN marketplace.commercial_merchant_seller_scopes ms ON ms.id=s.merchant_scope_id JOIN marketplace.commercial_merchant_accounts ma ON ma.id=ms.merchant_account_id WHERE s.id=p_scope AND s.mode='test' AND s.pincode=p_pin AND ma.mode='test' AND ma.id::text=m->>'merchant_account_id' AND ma.provider_account_id=m->>'provider_account_id';
 IF NOT FOUND THEN RAISE EXCEPTION 'pickup offer scope merchant denied' USING ERRCODE='42501';END IF;
 q:=marketplace.city_commercial_pickup_quote(p_scope,(m->>'pickup_slot_id')::uuid,1);
 IF q IS NULL OR q->>'mode' IS DISTINCT FROM 'test' OR q->>'quantity' IS DISTINCT FROM '1' THEN RETURN '[]'::jsonb;END IF;
 rows:=marketplace.list_city_commercial_pickup_offers(p_pin,12);
 IF jsonb_typeof(rows) IS DISTINCT FROM 'array' OR jsonb_array_length(rows)>12 THEN RAISE EXCEPTION 'pickup offer projection invalid' USING ERRCODE='42501';END IF;
 SELECT coalesce(jsonb_agg(s),'[]'::jsonb) INTO result FROM jsonb_array_elements(rows) s WHERE s->>'mode'='test' AND s->>'id'=p_scope::text AND s->>'revision'=q->>'revision' AND s->>'unit_price_minor'=q->>'unit_price_minor' AND s->>'pickup_fee_minor'=q->>'pickup_fee_minor' AND s->>'tax_per_unit_minor'=q->>'tax_minor' AND s->>'max_quantity'='1';
 IF jsonb_array_length(result)>1 THEN RAISE EXCEPTION 'pickup offer duplicate projection' USING ERRCODE='42501';END IF;
 RETURN result;
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA gramsetu_pickup_offer_private,gramsetu_pickup_offer_runtime FROM PUBLIC,anonymous,authenticated,gs_test_pickup_offer_read;
GRANT USAGE ON SCHEMA gramsetu_pickup_offer_runtime TO gs_test_pickup_offer_read;
GRANT EXECUTE ON FUNCTION gramsetu_pickup_offer_runtime.challenge(),gramsetu_pickup_offer_runtime.read_offer(uuid,text,integer,bigint,text) TO gs_test_pickup_offer_read;
COMMIT;
