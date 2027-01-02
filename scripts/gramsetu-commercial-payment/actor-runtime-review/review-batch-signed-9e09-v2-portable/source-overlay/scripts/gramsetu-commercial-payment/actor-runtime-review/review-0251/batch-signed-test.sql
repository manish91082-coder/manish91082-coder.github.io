-- Independently scoped, detached TEST batch buyer and seller ACCEPT/read.
BEGIN;
DO $$BEGIN IF current_database()!~'^gramsetu_stock_test_[a-f0-9]{12}$' OR gramsetu_actor_private.reviewed_actor_wiring() OR gramsetu_ops_private.reviewed_wiring() THEN RAISE EXCEPTION 'closed disposable only';END IF;END$$;
CREATE ROLE gs_test_batch_buyer NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE ROLE gs_test_batch_seller NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE SCHEMA gramsetu_batch_test_private;
CREATE SCHEMA gramsetu_batch_test_runtime;
REVOKE ALL ON SCHEMA gramsetu_batch_test_private,gramsetu_batch_test_runtime FROM PUBLIC,anonymous,authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA gramsetu_batch_test_private REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA gramsetu_batch_test_runtime REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
CREATE TABLE gramsetu_batch_test_private.profile(id uuid PRIMARY KEY,body jsonb NOT NULL,key bytea NOT NULL CHECK(octet_length(key)=32),rk bytea NOT NULL CHECK(octet_length(rk)=32),ak bytea NOT NULL CHECK(octet_length(ak)=32),rm text NOT NULL,am text NOT NULL,CHECK(key<>rk AND key<>ak AND rk<>ak));
CREATE TABLE gramsetu_batch_test_private.revocation(profile_id uuid PRIMARY KEY REFERENCES gramsetu_batch_test_private.profile(id));
CREATE TABLE gramsetu_batch_test_private.used_nonce(profile_id uuid NOT NULL REFERENCES gramsetu_batch_test_private.profile(id),nonce uuid NOT NULL,PRIMARY KEY(profile_id,nonce));
DO $$DECLARE n text;BEGIN FOREACH n IN ARRAY ARRAY['profile','revocation','used_nonce'] LOOP EXECUTE format('ALTER TABLE gramsetu_batch_test_private.%I ENABLE ROW LEVEL SECURITY',n);EXECUTE format('REVOKE ALL ON gramsetu_batch_test_private.%I FROM PUBLIC,anonymous,authenticated,gs_test_batch_buyer,gs_test_batch_seller',n);EXECUTE format('CREATE TRIGGER immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON gramsetu_batch_test_private.%I FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite()',n);END LOOP;END$$;
CREATE FUNCTION gramsetu_batch_test_private.revoke_lock() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$BEGIN PERFORM 1 FROM gramsetu_batch_test_private.profile WHERE id=NEW.profile_id FOR UPDATE;RETURN NEW;END$$;
CREATE TRIGGER lock_revoke BEFORE INSERT ON gramsetu_batch_test_private.revocation FOR EACH ROW EXECUTE FUNCTION gramsetu_batch_test_private.revoke_lock();
CREATE FUNCTION gramsetu_batch_test_private.binding(p_id uuid) RETURNS gramsetu_batch_test_private.profile LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE p gramsetu_batch_test_private.profile;b jsonb;msg text;act uuid;rv uuid;ap uuid;n bigint:=floor(extract(epoch FROM clock_timestamp()));
BEGIN
 IF session_user NOT IN('gs_test_batch_buyer','gs_test_batch_seller') OR current_database()!~'^gramsetu_stock_test_[a-f0-9]{12}$' THEN RAISE EXCEPTION 'BATCH lane denied' USING ERRCODE='42501';END IF;
 SELECT * INTO p FROM gramsetu_batch_test_private.profile WHERE id=p_id FOR SHARE;b:=p.body;
 IF p.id IS NULL OR jsonb_typeof(b) IS DISTINCT FROM 'object' OR (SELECT count(*) FROM jsonb_object_keys(b))<>20 OR NOT b ?& ARRAY['id','actor','session','role','operation','batchRequest','scopeA','slotA','scopeB','slotB','order','source','archive','runtime','manifest','origin','db','reviewer','approver','expiry'] OR b->>'id' IS DISTINCT FROM p.id::text OR coalesce(b->>'session','')!~'^[a-f0-9]{64}$' OR b->>'source' IS DISTINCT FROM '9e09d43b3932da65853ca69e2947e06b1b4fbe9f' OR b->>'archive' IS DISTINCT FROM 'aec49d5a82cf121977018ef67bcb91f29ee28e0b8da317354bb2093a3771f828' OR b->>'runtime' IS DISTINCT FROM '4db04b4ab6f9a008a99607920653cda37a809bf52befa388ee7ca7f0e5b8b1a0' OR b->>'manifest' IS DISTINCT FROM '6743530f3c999cf3956688d695e3c15f8cbefc1f9f83777f4b3d75066d002c99' OR b->>'origin' IS DISTINCT FROM 'https://gs-batch-review.invalid' OR b->>'db' IS DISTINCT FROM current_database() OR b->>'expiry' IS NULL OR (b->>'expiry')::bigint<=n OR (b->>'expiry')::bigint>n+900 OR EXISTS(SELECT 1 FROM gramsetu_batch_test_private.revocation WHERE profile_id=p.id)
 OR NOT coalesce((session_user='gs_test_batch_buyer' AND b->>'role'='BUYER' AND b->>'operation' IN('SUBMIT','STATUS')) OR (session_user='gs_test_batch_seller' AND b->>'role'='SELLER' AND b->>'operation' IN('ACCEPT','DECLINE_READ')),false) THEN RAISE EXCEPTION 'BATCH scope denied' USING ERRCODE='42501';END IF;
 act:=(b->>'actor')::uuid;rv:=(b->>'reviewer')::uuid;ap:=(b->>'approver')::uuid;
 IF act IS NULL OR rv IS NULL OR ap IS NULL OR act IN(rv,ap) OR rv=ap
 OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=rv AND platform_role='VERIFIER' AND revoked_at IS NULL FOR SHARE)
 OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=ap AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL FOR SHARE)
 OR NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_offer_scopes a JOIN marketplace.seller_listings al ON al.id=a.listing_id JOIN marketplace.city_commercial_offer_scopes z ON z.id=(b->>'scopeB')::uuid JOIN marketplace.seller_listings zl ON zl.id=z.listing_id WHERE a.id=(b->>'scopeA')::uuid AND a.mode='test' AND z.mode='test' AND a.pincode='456001' AND z.pincode='456001' AND al.organisation_id<>zl.organisation_id AND a.merchant_scope_id<>z.merchant_scope_id FOR SHARE OF a,z,al,zl)
 THEN RAISE EXCEPTION 'BATCH exact reviewers/scope denied' USING ERRCODE='42501';END IF;
 IF b->>'operation'<>'SUBMIT' AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_pickup_batches ba JOIN marketplace.city_commercial_pickup_batch_orders a ON a.batch_id=ba.id JOIN marketplace.city_commercial_pickup_batch_orders z ON z.batch_id=ba.id WHERE ba.request_id=(b->>'batchRequest')::uuid AND ba.mode='test' AND ba.order_count=2 AND a.offer_scope_id=(b->>'scopeA')::uuid AND a.pickup_slot_id=(b->>'slotA')::uuid AND z.offer_scope_id=(b->>'scopeB')::uuid AND z.pickup_slot_id=(b->>'slotB')::uuid AND a.order_id<>z.order_id AND a.seller_organisation_id<>z.seller_organisation_id AND a.merchant_scope_id<>z.merchant_scope_id AND (b->>'role'<>'BUYER' OR ba.buyer_user_id=act) FOR SHARE OF ba,a,z)
 THEN RAISE EXCEPTION 'BATCH exact existing scope/slot denied' USING ERRCODE='42501';END IF;
 IF b->>'role'='SELLER' AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_pickup_batch_orders bo JOIN marketplace.city_commercial_pickup_batches ba ON ba.id=bo.batch_id JOIN marketplace.organisation_members m ON m.organisation_id=bo.seller_organisation_id WHERE bo.order_id=(b->>'order')::uuid AND ba.request_id=(b->>'batchRequest')::uuid AND bo.offer_scope_id IN((b->>'scopeA')::uuid,(b->>'scopeB')::uuid) AND m.user_id=act AND m.membership_status='ACTIVE' AND m.member_role IN('OWNER','ADMIN','SELLER_OPERATOR') FOR SHARE OF bo,ba,m) THEN RAISE EXCEPTION 'BATCH seller current order denied' USING ERRCODE='42501';END IF;
 msg:='GS-TEST-PICKUP-BATCH-PROFILE-v1|'||gramsetu_actor_private.canonical_arg(b)||'|'||encode(sha256(p.key),'hex');
 IF encode(gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),p.rk,'sha256'),'hex') IS DISTINCT FROM p.rm OR encode(gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),p.ak,'sha256'),'hex') IS DISTINCT FROM p.am THEN RAISE EXCEPTION 'BATCH independent review denied' USING ERRCODE='42501';END IF;
 RETURN p;
END$$;
CREATE FUNCTION gramsetu_batch_test_runtime.challenge(p_profile uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$DECLARE p gramsetu_batch_test_private.profile:=gramsetu_batch_test_private.binding(p_profile);BEGIN RETURN (p.body-ARRAY['reviewer','approver'])||jsonb_build_object('xid',pg_current_xact_id()::text,'pid',pg_backend_pid());END$$;
CREATE FUNCTION gramsetu_batch_test_runtime.execute(p_profile uuid,p_actor uuid,p_session text,p_op text,p_args jsonb,p_nonce uuid,p_expiry bigint,p_mac text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE p gramsetu_batch_test_private.profile:=gramsetu_batch_test_private.binding(p_profile);b jsonb:=p.body;n bigint:=floor(extract(epoch FROM clock_timestamp()));h text;msg text;prev text;v jsonb;receipt jsonb;rows jsonb;ord uuid:=(b->>'order')::uuid;batchreq uuid:=(b->>'batchRequest')::uuid;sa uuid:=(b->>'scopeA')::uuid;sb uuid:=(b->>'scopeB')::uuid;slota uuid:=(b->>'slotA')::uuid;slotb uuid:=(b->>'slotB')::uuid;
BEGIN
 IF p_actor::text IS DISTINCT FROM b->>'actor' OR p_session IS DISTINCT FROM b->>'session' OR p_nonce IS NULL OR p_expiry IS NULL OR p_expiry<=n OR p_expiry>least(n+20,(b->>'expiry')::bigint) OR coalesce(p_mac,'')!~'^[0-9a-f]{64}$' OR jsonb_typeof(p_args) IS DISTINCT FROM 'object' OR octet_length(gramsetu_actor_private.canonical_arg(p_args))>16384 THEN RAISE EXCEPTION 'BATCH actor proof denied' USING ERRCODE='42501';END IF;
 h:=encode(sha256(convert_to(gramsetu_actor_private.canonical_arg(p_args),'UTF8')),'hex');msg:=concat_ws('|','GS-TEST-PICKUP-BATCH-CALL-v1',p.id,b->>'actor',b->>'session',b->>'source',b->>'archive',b->>'runtime',b->>'manifest',b->>'origin',b->>'db',pg_current_xact_id()::text,pg_backend_pid(),p_op,h,p_nonce,p_expiry);
 IF gramsetu_actor_crypto.digest(gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),p.key,'sha256'),'sha256') IS DISTINCT FROM gramsetu_actor_crypto.digest(decode(p_mac,'hex'),'sha256') THEN RAISE EXCEPTION 'BATCH MAC denied' USING ERRCODE='42501';END IF;
 INSERT INTO gramsetu_batch_test_private.used_nonce VALUES(p.id,p_nonce) ON CONFLICT DO NOTHING;IF NOT FOUND THEN RAISE EXCEPTION 'BATCH nonce consumed' USING ERRCODE='42501';END IF;
 prev:=current_setting('request.jwt.claim.sub',true);PERFORM set_config('request.jwt.claim.sub',p_actor::text,true);
 IF b->>'role'='BUYER' THEN
  IF NOT EXISTS(SELECT 1 FROM marketplace.customer_profiles cp WHERE cp.user_id=p_actor AND marketplace.lock_city_commercial_buyer_current(cp.id)) THEN RAISE EXCEPTION 'BATCH buyer current denied' USING ERRCODE='42501';END IF;
  IF p_op='QUOTE' AND b->>'operation'='SUBMIT' AND p_args='{}'::jsonb THEN
   v:=jsonb_build_array(marketplace.read_my_city_commercial_pickup_quote(sa,slota,1),marketplace.read_my_city_commercial_pickup_quote(sb,slotb,1));
  ELSIF p_op='SUBMIT' AND b->>'operation'='SUBMIT' THEN
   IF NOT p_args ?& ARRAY['batchRequest','entries','confirmed'] OR (SELECT count(*) FROM jsonb_object_keys(p_args))<>3 OR p_args->>'batchRequest' IS DISTINCT FROM batchreq::text OR p_args->'confirmed' IS DISTINCT FROM 'true'::jsonb OR jsonb_typeof(p_args->'entries') IS DISTINCT FROM 'array' OR jsonb_array_length(p_args->'entries')<>2
   OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(p_args->'entries') x WHERE x->>'offer_scope_id'=sa::text AND x->>'pickup_slot_id'=slota::text AND x->'quantity'='1'::jsonb)
   OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(p_args->'entries') x WHERE x->>'offer_scope_id'=sb::text AND x->>'pickup_slot_id'=slotb::text AND x->'quantity'='1'::jsonb)
   THEN RAISE EXCEPTION 'BATCH exact entries denied' USING ERRCODE='42501';END IF;
   v:=marketplace.submit_my_city_commercial_pickup_batch(batchreq,p_args->'entries',true);
  ELSIF p_op='READ' AND p_args='{}'::jsonb THEN
   IF NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_pickup_batches ba JOIN marketplace.city_commercial_pickup_batch_orders a ON a.batch_id=ba.id JOIN marketplace.city_commercial_pickup_batch_orders z ON z.batch_id=ba.id WHERE ba.request_id=batchreq AND ba.buyer_user_id=p_actor AND ba.mode='test' AND ba.order_count=2 AND a.offer_scope_id=sa AND a.pickup_slot_id=slota AND z.offer_scope_id=sb AND z.pickup_slot_id=slotb AND a.order_id<>z.order_id FOR SHARE OF ba,a,z) THEN RAISE EXCEPTION 'BATCH exact receipt scope denied' USING ERRCODE='42501';END IF;
   receipt:=marketplace.read_my_city_commercial_pickup_batch(batchreq);
   IF receipt IS NULL OR receipt->>'batch_request_id' IS DISTINCT FROM batchreq::text OR receipt->>'mode' IS DISTINCT FROM 'test' OR jsonb_array_length(receipt->'orders')<>2 THEN RAISE EXCEPTION 'BATCH owner read denied' USING ERRCODE='42501';END IF;
   SELECT coalesce(jsonb_agg(x),'[]') INTO rows FROM jsonb_array_elements(marketplace.list_my_city_commercial_orders(20)) x WHERE EXISTS(SELECT 1 FROM jsonb_array_elements(receipt->'orders') r WHERE r->>'order_id'=x->>'order_id');
   IF jsonb_array_length(rows)<>2 THEN RAISE EXCEPTION 'BATCH complete status required' USING ERRCODE='42501';END IF;
   v:=jsonb_build_object('receipt',receipt,'orders',rows);
  ELSE RAISE EXCEPTION 'BATCH buyer route denied' USING ERRCODE='42501';END IF;
 ELSE
  IF NOT marketplace.lock_city_commercial_seller_current((SELECT seller_organisation_id FROM marketplace.city_commercial_checkout_orders WHERE order_id=ord)) THEN RAISE EXCEPTION 'BATCH current seller denied' USING ERRCODE='42501';END IF;
  IF p_op='READ' AND p_args='{}'::jsonb THEN
   SELECT jsonb_build_object('order',o.id,'status',o.order_status,'amount_minor',c.amount_minor,'quantity',c.quantity,'mode',c.mode) INTO v FROM marketplace.orders o JOIN marketplace.city_commercial_checkout_orders c ON c.order_id=o.id WHERE o.id=ord;
  ELSIF p_op='ACCEPT' AND b->>'operation'='ACCEPT' AND p_args ?& ARRAY['request','confirmed'] AND (SELECT count(*) FROM jsonb_object_keys(p_args))=2 AND p_args->'confirmed'='true'::jsonb THEN
   v:=to_jsonb(marketplace.accept_city_commercial_pickup_order(ord,(p_args->>'request')::uuid,true));
  ELSE RAISE EXCEPTION 'BATCH seller route denied' USING ERRCODE='42501';END IF;
 END IF;
 PERFORM set_config('request.jwt.claim.sub',coalesce(prev,''),true);RETURN v;
END$$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA gramsetu_batch_test_private,gramsetu_batch_test_runtime FROM PUBLIC,anonymous,authenticated;
GRANT USAGE ON SCHEMA gramsetu_batch_test_runtime TO gs_test_batch_buyer,gs_test_batch_seller;
GRANT EXECUTE ON FUNCTION gramsetu_batch_test_runtime.challenge(uuid),gramsetu_batch_test_runtime.execute(uuid,uuid,text,text,jsonb,uuid,bigint,text) TO gs_test_batch_buyer,gs_test_batch_seller;
COMMIT;
