-- Detached read-only franchise receipt TEST lane, default closed.
BEGIN;
DO $$ BEGIN
 IF current_database()!~'^gramsetu_stock_test_[a-f0-9]{12}$' OR EXISTS(SELECT 1 FROM gramsetu_test_private.profiles)
 OR gramsetu_actor_private.reviewed_actor_wiring() OR gramsetu_ops_private.reviewed_wiring() OR gramsetu_actor_private.live_core_cutover_enabled() THEN RAISE EXCEPTION 'closed TEST baseline required';END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('gramsetu_test_private.profile_current(text)') AND encode(sha256(convert_to(pg_get_functiondef(oid),'UTF8')),'hex')='47ef3f5947341122e349473c32037b651240a2cb6f477360ffee7383c14620e3' AND pg_get_userbyid(proowner)='postgres') THEN RAISE EXCEPTION 'profile predecessor drift';END IF;
END $$;
CREATE ROLE gs_test_franchise_receipt NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE SCHEMA gramsetu_franchise_receipt_test;
CREATE SCHEMA gramsetu_franchise_receipt_runtime;
REVOKE ALL ON SCHEMA gramsetu_franchise_receipt_test,gramsetu_franchise_receipt_runtime FROM PUBLIC,anonymous,authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA gramsetu_franchise_receipt_test REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA gramsetu_franchise_receipt_runtime REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
DO $$ DECLARE d text;c text;BEGIN
 d:=pg_get_functiondef('gramsetu_test_private.profile_current(text)'::regprocedure);
 c:=replace(d,'gramsetu_test_private.profile_current(p_lane text)','gramsetu_franchise_receipt_test.profile_current(p_lane text)');
 IF c=d OR c!~'p_lane NOT IN\(' THEN RAISE EXCEPTION 'profile clone mismatch';END IF;
 c:=regexp_replace(c,'p_lane NOT IN\([^)]*\)','p_lane NOT IN(''gs_test_franchise_receipt'')');
 IF c!~'p_lane NOT IN\(''gs_test_franchise_receipt''\)' THEN RAISE EXCEPTION 'lane mismatch';END IF;EXECUTE c;
END $$;
CREATE TABLE gramsetu_franchise_receipt_test.admission(
 profile_id uuid PRIMARY KEY REFERENCES gramsetu_test_private.profiles(id),order_id uuid NOT NULL REFERENCES marketplace.orders(id),owner_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 key_material bytea NOT NULL CHECK(octet_length(key_material)=32),expires_epoch bigint NOT NULL,reviewer_mac text NOT NULL CHECK(reviewer_mac~'^[0-9a-f]{64}$'),approver_mac text NOT NULL CHECK(approver_mac~'^[0-9a-f]{64}$'));
CREATE TABLE gramsetu_franchise_receipt_test.revocations(profile_id uuid PRIMARY KEY REFERENCES gramsetu_franchise_receipt_test.admission(profile_id));
CREATE TABLE gramsetu_franchise_receipt_test.used_transactions(profile_id uuid NOT NULL REFERENCES gramsetu_test_private.profiles(id), xid text NOT NULL,pid integer NOT NULL,PRIMARY KEY(profile_id,xid,pid));
DO $$ DECLARE n text;BEGIN FOREACH n IN ARRAY ARRAY['admission','revocations','used_transactions'] LOOP
 EXECUTE format('ALTER TABLE gramsetu_franchise_receipt_test.%I ENABLE ROW LEVEL SECURITY',n);
 EXECUTE format('REVOKE ALL ON gramsetu_franchise_receipt_test.%I FROM PUBLIC,anonymous,authenticated,gs_test_franchise_receipt',n);
 EXECUTE format('CREATE TRIGGER immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON gramsetu_franchise_receipt_test.%I FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite()',n);
 END LOOP;END $$;
CREATE FUNCTION gramsetu_franchise_receipt_test.lock_revoke() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$BEGIN PERFORM 1 FROM gramsetu_franchise_receipt_test.admission WHERE profile_id=NEW.profile_id FOR UPDATE;RETURN NEW;END $$;
CREATE TRIGGER lock_revoke BEFORE INSERT ON gramsetu_franchise_receipt_test.revocations FOR EACH ROW EXECUTE FUNCTION gramsetu_franchise_receipt_test.lock_revoke();
CREATE FUNCTION gramsetu_franchise_receipt_test.binding() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE m jsonb;b gramsetu_franchise_receipt_test.admission;p gramsetu_test_private.profiles;rv bytea;ap bytea;msg text;
BEGIN
 IF session_user<>'gs_test_franchise_receipt' THEN RAISE EXCEPTION 'receipt lane denied' USING ERRCODE='42501'; END IF;
 m:=gramsetu_franchise_receipt_test.profile_current(session_user);
 SELECT * INTO b FROM gramsetu_franchise_receipt_test.admission WHERE profile_id=(m->>'profile_id')::uuid FOR SHARE;
 IF b.profile_id IS NULL OR b.expires_epoch<=floor(extract(epoch FROM clock_timestamp())) OR b.expires_epoch>(m->>'valid_until')::bigint OR encode(sha256(b.key_material),'hex') IS DISTINCT FROM m->'lanes'->session_user->>'key_sha256' OR EXISTS(SELECT 1 FROM gramsetu_franchise_receipt_test.revocations WHERE profile_id=b.profile_id) THEN RAISE EXCEPTION 'receipt admission denied' USING ERRCODE='42501';END IF;
 SELECT * INTO STRICT p FROM gramsetu_test_private.profiles WHERE id=b.profile_id FOR SHARE;
 SELECT key_material INTO STRICT rv FROM gramsetu_test_private.authority_keys WHERE id=p.reviewer_key_id FOR SHARE;
 SELECT key_material INTO STRICT ap FROM gramsetu_test_private.authority_keys WHERE id=p.approver_key_id FOR SHARE;
 msg:='GS-TEST-FRANCHISE-RECEIPT-ADMISSION-v1|'||(m->>'profile_sha256')||'|'||session_user||'|'||b.order_id::text||'|'||b.owner_id::text||'|'||b.expires_epoch::text;
 IF b.key_material IN(rv,ap) OR encode(gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),rv,'sha256'),'hex') IS DISTINCT FROM b.reviewer_mac OR encode(gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),ap,'sha256'),'hex') IS DISTINCT FROM b.approver_mac THEN RAISE EXCEPTION 'receipt independent admission denied' USING ERRCODE='42501';END IF;
 -- Bind actual committed retail order, buyer, immutable receipt, converted
 -- lot and exact franchise merchant account; old source seller offer fails.
 IF NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_checkout_orders c
 JOIN marketplace.customer_profiles u ON u.id=c.customer_profile_id
 JOIN marketplace.city_commercial_retail_order_responsibilities rr ON rr.order_id=c.order_id
 JOIN marketplace.commercial_merchant_seller_scopes ms ON ms.id=rr.merchant_scope_id
 JOIN marketplace.commercial_merchant_accounts ma ON ma.id=ms.merchant_account_id
 JOIN marketplace.city_commercial_customer_receipts r ON r.order_id=c.order_id
 WHERE c.order_id=b.order_id AND c.offer_scope_id::text=m->>'offer_scope_id' AND c.pickup_slot_id::text=m->>'pickup_slot_id' AND u.user_id=b.owner_id AND ma.id::text=m->>'merchant_account_id' AND ma.provider_account_id=m->>'provider_account_id' AND ma.mode='test')
 THEN RAISE EXCEPTION 'receipt exact franchise order scope denied' USING ERRCODE='42501';END IF;
 RETURN m||jsonb_build_object('order_id',b.order_id,'owner_id',b.owner_id);
END $$;
CREATE FUNCTION gramsetu_franchise_receipt_runtime.challenge() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE m jsonb:=gramsetu_franchise_receipt_test.binding();l jsonb:=m->'lanes'->session_user;
BEGIN RETURN jsonb_build_object('profile_sha256',m->>'profile_sha256','deployment_id',m->>'deployment_id','project',m->>'project','branch',m->>'branch','database',m->>'database','lane',session_user,'key_id',l->>'key_id','transport_review_sha256',l->>'transport_review_sha256','role_review_sha256',l->>'role_review_sha256','allowlist_sha256',l->>'allowlist_sha256','xid',pg_current_xact_id()::text,'pid',pg_backend_pid(),'order_id',m->>'order_id','owner_id',m->>'owner_id');END $$;
CREATE FUNCTION gramsetu_franchise_receipt_runtime.execute(p_actor uuid,p_session_sha text,p_order uuid,p_operation text,p_args jsonb,p_expiry bigint,p_mac text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE m jsonb:=gramsetu_franchise_receipt_test.binding();l jsonb:=m->'lanes'->session_user;k bytea;now_s bigint:=floor(extract(epoch FROM clock_timestamp()));msg text;h text;prev text;out jsonb;
BEGIN
 IF p_actor IS NULL OR p_actor::text IS DISTINCT FROM m->>'owner_id' OR p_order::text IS DISTINCT FROM m->>'order_id' OR NOT gramsetu_test_private.synthetic_actor_current(p_actor) OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements_text(l->'actors') a WHERE a=p_actor::text)
 OR coalesce(p_session_sha,'')!~'^[a-f0-9]{64}$' OR coalesce(p_mac,'')!~'^[a-f0-9]{64}$' OR p_expiry IS NULL OR p_expiry<=now_s OR p_expiry>now_s+20 OR p_args IS DISTINCT FROM '{}'::jsonb OR coalesce(p_operation,'') NOT IN('LIST','READ') THEN RAISE EXCEPTION 'receipt exact owner proof denied' USING ERRCODE='42501';END IF;
 h:=encode(sha256(convert_to(gramsetu_actor_private.canonical_arg(p_args),'UTF8')),'hex');
 SELECT key_material INTO STRICT k FROM gramsetu_franchise_receipt_test.admission WHERE profile_id=(m->>'profile_id')::uuid FOR SHARE;
 msg:='GS-TEST-FRANCHISE-RECEIPT-v1|'||(m->>'profile_sha256')||'|'||(m->>'deployment_id')||'|'||(m->>'project')||'|'||(m->>'branch')||'|'||(m->>'database')||'|'||session_user||'|'||(l->>'key_id')||'|'||(l->>'transport_review_sha256')||'|'||(l->>'role_review_sha256')||'|'||(l->>'allowlist_sha256')||'|'||pg_current_xact_id()::text||'|'||pg_backend_pid()::text||'|'||p_actor::text||'|'||p_session_sha||'|'||p_order::text||'|'||p_operation||'|'||h||'|'||p_expiry::text;
 IF gramsetu_actor_crypto.digest(gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),k,'sha256'),'sha256')<>gramsetu_actor_crypto.digest(decode(p_mac,'hex'),'sha256') THEN RAISE EXCEPTION 'receipt MAC denied' USING ERRCODE='42501';END IF;
 INSERT INTO gramsetu_franchise_receipt_test.used_transactions VALUES((m->>'profile_id')::uuid,pg_current_xact_id()::text,pg_backend_pid()) ON CONFLICT DO NOTHING;IF NOT FOUND THEN RAISE EXCEPTION 'receipt transaction already consumed' USING ERRCODE='42501';END IF;
 prev:=current_setting('request.jwt.claim.sub',true);PERFORM set_config('request.jwt.claim.sub',p_actor::text,true);
 IF p_operation='READ' THEN out:=marketplace.read_my_city_commercial_customer_receipt(p_order);
 ELSE SELECT coalesce(jsonb_agg(x),'[]'::jsonb) INTO out FROM jsonb_array_elements(marketplace.list_my_city_commercial_customer_receipt_orders(20)) x WHERE x->>'orderId'=p_order::text;END IF;
 PERFORM set_config('request.jwt.claim.sub',coalesce(prev,''),true);RETURN out;
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA gramsetu_franchise_receipt_test,gramsetu_franchise_receipt_runtime FROM PUBLIC,anonymous,authenticated,gs_test_franchise_receipt;
GRANT USAGE ON SCHEMA gramsetu_franchise_receipt_runtime TO gs_test_franchise_receipt;
GRANT EXECUTE ON FUNCTION gramsetu_franchise_receipt_runtime.challenge(),gramsetu_franchise_receipt_runtime.execute(uuid,text,uuid,text,jsonb,bigint,text) TO gs_test_franchise_receipt;
COMMIT;
