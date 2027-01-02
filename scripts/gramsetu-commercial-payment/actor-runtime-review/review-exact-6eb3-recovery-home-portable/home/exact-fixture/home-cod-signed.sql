-- Separate TEST-only scoped cash lane: no canonical or generic payment grant.
BEGIN;
DO $$BEGIN IF current_database()!~'^gramsetu_stock_test_[a-f0-9]{12}$' OR gramsetu_actor_private.reviewed_actor_wiring() OR gramsetu_ops_private.reviewed_wiring() THEN RAISE EXCEPTION 'closed disposable only';END IF;END$$;
CREATE ROLE gs_test_cod_buyer NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE ROLE gs_test_cod_seller NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE ROLE gs_test_cod_courier NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE ROLE gs_test_cod_depot NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE ROLE gs_test_cod_finance NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE SCHEMA gramsetu_home_cod_private;
CREATE SCHEMA gramsetu_home_cod_runtime;
REVOKE ALL ON SCHEMA gramsetu_home_cod_private,gramsetu_home_cod_runtime FROM PUBLIC,anonymous,authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA gramsetu_home_cod_private REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA gramsetu_home_cod_runtime REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
CREATE TABLE gramsetu_home_cod_private.profile(id uuid PRIMARY KEY,body jsonb NOT NULL,key bytea NOT NULL CHECK(octet_length(key)=32),rk bytea NOT NULL CHECK(octet_length(rk)=32),ak bytea NOT NULL CHECK(octet_length(ak)=32),rm text NOT NULL,am text NOT NULL,CHECK(key<>rk AND key<>ak AND rk<>ak));
CREATE TABLE gramsetu_home_cod_private.revocation(profile_id uuid PRIMARY KEY REFERENCES gramsetu_home_cod_private.profile(id));
CREATE TABLE gramsetu_home_cod_private.used_nonce(profile_id uuid NOT NULL REFERENCES gramsetu_home_cod_private.profile(id),nonce uuid NOT NULL,PRIMARY KEY(profile_id,nonce));
DO $$DECLARE n text;BEGIN FOREACH n IN ARRAY ARRAY['profile','revocation','used_nonce'] LOOP EXECUTE format('ALTER TABLE gramsetu_home_cod_private.%I ENABLE ROW LEVEL SECURITY',n);EXECUTE format('REVOKE ALL ON gramsetu_home_cod_private.%I FROM PUBLIC,anonymous,authenticated,gs_test_cod_buyer,gs_test_cod_seller,gs_test_cod_courier,gs_test_cod_depot,gs_test_cod_finance',n);EXECUTE format('CREATE TRIGGER immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON gramsetu_home_cod_private.%I FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite()',n);END LOOP;END$$;
CREATE FUNCTION gramsetu_home_cod_private.revoke_lock() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$BEGIN PERFORM 1 FROM gramsetu_home_cod_private.profile WHERE id=NEW.profile_id FOR UPDATE;RETURN NEW;END$$;
CREATE TRIGGER lock_revoke BEFORE INSERT ON gramsetu_home_cod_private.revocation FOR EACH ROW EXECUTE FUNCTION gramsetu_home_cod_private.revoke_lock();
CREATE FUNCTION gramsetu_home_cod_private.binding(p_id uuid) RETURNS gramsetu_home_cod_private.profile LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE p gramsetu_home_cod_private.profile;b jsonb;msg text;act uuid;rv uuid;ap uuid;cid uuid;ord uuid;pkt uuid;op text;n bigint:=floor(extract(epoch FROM clock_timestamp()));
BEGIN
 IF session_user NOT IN('gs_test_cod_buyer','gs_test_cod_seller','gs_test_cod_courier','gs_test_cod_depot','gs_test_cod_finance') OR current_database()!~'^gramsetu_stock_test_[a-f0-9]{12}$' THEN RAISE EXCEPTION 'COD lane denied' USING ERRCODE='42501';END IF;
 SELECT * INTO p FROM gramsetu_home_cod_private.profile WHERE id=p_id FOR SHARE;b:=p.body;
 IF p.id IS NULL OR jsonb_typeof(b) IS DISTINCT FROM 'object' OR (SELECT count(*) FROM jsonb_object_keys(b))<>22 OR NOT b ?& ARRAY['id','actor','session','role','operation','order','packet','cash','amount','quantity','proofSha','source','archive','runtime','manifest','origin','db','reviewer','approver','expiry','keySha','contract']
 OR b->>'id' IS DISTINCT FROM p.id::text OR coalesce(b->>'session','')!~'^[0-9a-f]{64}$' OR b->>'db' IS DISTINCT FROM current_database() OR b->>'origin' IS DISTINCT FROM 'https://gramsetu-home-fixture.invalid' OR b->>'source' IS DISTINCT FROM '6eb3f10a0b12686c86c6b6815a8db04aa4592bb6' OR b->>'archive' IS DISTINCT FROM '9a1c7e816183effc46d3e89799bc287f1c0e46365551389aa4019227196cb429' OR b->>'runtime' IS DISTINCT FROM 'ed714cd5df678a1f998fe0e87f595a5138d57ea2b55764b41429dc12b27130af' OR b->>'manifest' IS DISTINCT FROM '3f1982a4f1bd8d652c9b31ccb6a005649af92ba8a8a036db9372575626ba0f58' OR b->>'keySha' IS DISTINCT FROM encode(sha256(p.key),'hex') OR b->>'expiry' IS NULL OR (b->>'expiry')::bigint<=n OR (b->>'expiry')::bigint>n+1800 OR EXISTS(SELECT 1 FROM gramsetu_home_cod_private.revocation WHERE profile_id=p.id)
 OR NOT coalesce((session_user='gs_test_cod_buyer' AND b->>'role'='BUYER' AND b->>'operation' IN('INTENT','RECEIPT')) OR (session_user='gs_test_cod_seller' AND b->>'role'='SELLER' AND b->>'operation' IN('PACK','OFFER')) OR (session_user='gs_test_cod_courier' AND b->>'role'='COURIER' AND b->>'operation' IN('CUSTODY','COLLECT_HANDOVER')) OR (session_user='gs_test_cod_depot' AND b->>'role'='DEPOT' AND b->>'operation' IN('DEPOSIT','COUNT')) OR (session_user='gs_test_cod_finance' AND b->>'role'='FINANCE' AND b->>'operation'='FINANCE'),false)
 THEN RAISE EXCEPTION 'COD profile denied' USING ERRCODE='42501';END IF;
 act:=(b->>'actor')::uuid;rv:=(b->>'reviewer')::uuid;ap:=(b->>'approver')::uuid;cid:=(b->>'cash')::uuid;ord:=(b->>'order')::uuid;pkt:=(b->>'packet')::uuid;op:=b->>'operation';
 IF act IS NULL OR rv IS NULL OR ap IS NULL OR act IN(rv,ap) OR rv=ap OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=rv AND platform_role='SUPER_ADMIN' AND revoked_at IS NULL FOR SHARE) OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=ap AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL FOR SHARE)
 OR NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_home_checkout_orders h JOIN marketplace.city_commercial_cash_channel_reviews c ON c.id=cid AND c.home_contract_id=h.contract_id AND c.home_scope_id=h.home_scope_id AND c.home_route_id=h.route_id AND c.home_slot_id=h.slot_id WHERE h.order_id=ord AND h.mode='test' AND h.quantity=1 AND h.amount_minor=3200 AND h.contract_id::text=b->>'contract' AND c.mode='test' AND c.channel='HOME_COD' AND c.pincode='456001' AND c.build_sha=b->>'source' AND c.tech_reviewer_id=rv AND c.ops_approver_id=ap FOR SHARE OF h,c)
 THEN RAISE EXCEPTION 'COD exact scope denied' USING ERRCODE='42501';END IF;
 IF NOT coalesce(
 (b->>'role'='BUYER' AND EXISTS(SELECT 1 FROM marketplace.city_commercial_home_checkout_orders h JOIN marketplace.customer_profiles cp ON cp.id=h.customer_profile_id WHERE h.order_id=ord AND cp.user_id=act FOR SHARE OF h,cp))
 OR (b->>'role'='SELLER' AND EXISTS(SELECT 1 FROM marketplace.city_commercial_cash_channel_reviews c JOIN marketplace.city_commercial_home_release_reviews r ON r.id=c.home_review_id JOIN marketplace.city_commercial_home_dispatch_authorizations d ON d.id=r.dispatch_authorization_id JOIN marketplace.organisation_members m ON m.id=d.seller_member_id WHERE c.id=cid AND m.user_id=act AND m.membership_status='ACTIVE' AND d.enabled AND d.revoked_at IS NULL AND d.valid_until>clock_timestamp() FOR SHARE OF c,r,d,m))
 OR (b->>'role'='COURIER' AND EXISTS(SELECT 1 FROM marketplace.city_commercial_cash_channel_reviews c JOIN marketplace.organisation_members m ON m.id=c.collector_member_id WHERE c.id=cid AND m.user_id=act AND m.membership_status='ACTIVE' FOR SHARE OF c,m))
 OR (b->>'role'='DEPOT' AND EXISTS(SELECT 1 FROM marketplace.city_commercial_cash_channel_reviews c JOIN marketplace.organisation_members m ON m.id=c.cash_receiver_member_id WHERE c.id=cid AND m.user_id=act AND m.membership_status='ACTIVE' FOR SHARE OF c,m))
 OR (b->>'role'='FINANCE' AND EXISTS(SELECT 1 FROM marketplace.city_commercial_cash_channel_reviews c JOIN marketplace.platform_roles r ON r.user_id=c.finance_reviewer_id AND r.platform_role='FINANCE' WHERE c.id=cid AND c.finance_reviewer_id=act AND r.revoked_at IS NULL FOR SHARE OF c,r)),false)
 THEN RAISE EXCEPTION 'COD exact current role denied' USING ERRCODE='42501';END IF;
 IF op<>'RECEIPT' AND (marketplace.assess_city_commercial_cash_channel_foundation(cid,b->>'source')->>'release_status' IS DISTINCT FROM 'HOME_COD_REVIEWED_RUNTIME_NOT_AUTHORIZED') THEN RAISE EXCEPTION 'COD current review denied' USING ERRCODE='42501';END IF;
 IF op='INTENT' THEN
 IF NOT EXISTS(SELECT 1 FROM marketplace.home_cod_test_intent_packets k WHERE k.id=pkt AND k.order_id=ord AND k.cash_review_id=cid AND k.buyer_id=act AND k.expected_minor=(b->>'amount')::bigint AND k.expires_at>clock_timestamp() FOR SHARE) THEN RAISE EXCEPTION 'COD intent denied' USING ERRCODE='42501';END IF;
 ELSIF op='RECEIPT' THEN
 IF NOT EXISTS(SELECT 1 FROM marketplace.home_cod_test_customer_receipts r JOIN marketplace.home_cod_test_intent_reviews i ON i.order_id=r.order_id WHERE r.order_id=ord AND r.buyer_id=act AND i.cash_review_id=cid FOR SHARE OF r,i) THEN RAISE EXCEPTION 'COD receipt denied' USING ERRCODE='42501';END IF;
 ELSE
 IF NOT EXISTS(SELECT 1 FROM marketplace.home_cod_test_action_packets k JOIN marketplace.home_cod_test_intent_reviews i ON i.order_id=k.order_id WHERE k.id=pkt AND k.order_id=ord AND k.actor_id=act AND k.operation=op AND i.cash_review_id=cid AND k.amount_minor IS NOT DISTINCT FROM (b->>'amount')::bigint AND k.quantity IS NOT DISTINCT FROM (b->>'quantity')::integer AND k.expires_at>clock_timestamp() AND NOT EXISTS(SELECT 1 FROM marketplace.home_cod_test_action_revocations WHERE packet_id=k.id) FOR SHARE OF k,i) THEN RAISE EXCEPTION 'COD action packet denied' USING ERRCODE='42501';END IF;
 END IF;
 msg:='GS-TEST-HOME-COD-PROFILE-v1|'||gramsetu_actor_private.canonical_arg(b);
 IF encode(gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),p.rk,'sha256'),'hex') IS DISTINCT FROM p.rm OR encode(gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),p.ak,'sha256'),'hex') IS DISTINCT FROM p.am THEN RAISE EXCEPTION 'COD independent review denied' USING ERRCODE='42501';END IF;
 RETURN p;
END$$;
CREATE FUNCTION gramsetu_home_cod_runtime.challenge(p_profile uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE p gramsetu_home_cod_private.profile:=gramsetu_home_cod_private.binding(p_profile);BEGIN RETURN (p.body-ARRAY['proofSha','keySha','reviewer','approver'])||jsonb_build_object('xid',pg_current_xact_id()::text,'pid',pg_backend_pid());END$$;
CREATE FUNCTION gramsetu_home_cod_runtime.execute(p_profile uuid,p_actor uuid,p_session text,p_op text,p_args jsonb,p_nonce uuid,p_expiry bigint,p_mac text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE p gramsetu_home_cod_private.profile:=gramsetu_home_cod_private.binding(p_profile);b jsonb:=p.body;n bigint:=floor(extract(epoch FROM clock_timestamp()));h text;msg text;prev text;v jsonb;ord uuid:=(b->>'order')::uuid;pkt uuid:=(b->>'packet')::uuid;req uuid;op text:=b->>'operation';status text;
BEGIN
 IF p_actor::text IS DISTINCT FROM b->>'actor' OR p_session IS DISTINCT FROM b->>'session' OR p_nonce IS NULL OR p_expiry IS NULL OR p_expiry<=n OR p_expiry>least(n+20,(b->>'expiry')::bigint) OR coalesce(p_mac,'')!~'^[a-f0-9]{64}$' OR jsonb_typeof(p_args) IS DISTINCT FROM 'object' OR octet_length(gramsetu_actor_private.canonical_arg(p_args))>4096 THEN RAISE EXCEPTION 'COD proof denied' USING ERRCODE='42501';END IF;
 h:=encode(sha256(convert_to(gramsetu_actor_private.canonical_arg(p_args),'UTF8')),'hex');msg:=concat_ws('|','GS-TEST-HOME-COD-CALL-v1',p.id,b->>'actor',b->>'session',b->>'source',b->>'archive',b->>'runtime',b->>'manifest',b->>'origin',b->>'db',pg_current_xact_id()::text,pg_backend_pid(),p_op,h,p_nonce,p_expiry);
 IF gramsetu_actor_crypto.digest(gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),p.key,'sha256'),'sha256') IS DISTINCT FROM gramsetu_actor_crypto.digest(decode(p_mac,'hex'),'sha256') THEN RAISE EXCEPTION 'COD MAC denied' USING ERRCODE='42501';END IF;
 INSERT INTO gramsetu_home_cod_private.used_nonce VALUES(p.id,p_nonce) ON CONFLICT DO NOTHING;IF NOT FOUND THEN RAISE EXCEPTION 'COD nonce consumed' USING ERRCODE='42501';END IF;
 prev:=current_setting('request.jwt.claim.sub',true);PERFORM set_config('request.jwt.claim.sub',p_actor::text,true);
 IF p_op='READ' THEN
  IF p_args IS DISTINCT FROM '{}'::jsonb THEN RAISE EXCEPTION 'COD read shape denied' USING ERRCODE='42501';END IF;
  IF op='RECEIPT' THEN v:=marketplace.read_home_cod_test_receipt(ord);
  ELSE
   SELECT order_status INTO status FROM marketplace.orders WHERE id=ord;
   v:=jsonb_build_object('test_only',true,'role',b->>'role','operation',op,'order',ord,'amount_minor',b->'amount','quantity',b->'quantity','order_status',status,'pincode','456001','cash_enabled',false,'collected_minor',CASE WHEN op='FINANCE' THEN (SELECT amount_minor FROM marketplace.home_cod_test_action_events WHERE order_id=ord AND operation='COLLECT_HANDOVER') END,'deposited_minor',CASE WHEN op='FINANCE' THEN (SELECT amount_minor FROM marketplace.home_cod_test_action_events WHERE order_id=ord AND operation='DEPOSIT') END,'counted_minor',CASE WHEN op='FINANCE' THEN (SELECT amount_minor FROM marketplace.home_cod_test_action_events WHERE order_id=ord AND operation='COUNT') END);
  END IF;
 ELSIF p_op='APPLY' AND op<>'RECEIPT' THEN
  IF p_args->'confirmed' IS DISTINCT FROM 'true'::jsonb OR p_args->'amount' IS DISTINCT FROM b->'amount' OR p_args->'quantity' IS DISTINCT FROM b->'quantity' OR NOT p_args ?& ARRAY['request','confirmed','amount','quantity','proof'] OR (SELECT count(*) FROM jsonb_object_keys(p_args))<>5 THEN RAISE EXCEPTION 'COD reviewed args denied' USING ERRCODE='42501';END IF;
  req:=(p_args->>'request')::uuid;IF req IS NULL THEN RAISE EXCEPTION 'COD request denied' USING ERRCODE='42501';END IF;
  IF op='COLLECT_HANDOVER' THEN IF coalesce(p_args->>'proof','')!~'^[0-9a-f]{64}$' OR encode(sha256(convert_to(p_args->>'proof','UTF8')),'hex') IS DISTINCT FROM b->>'proofSha' THEN RAISE EXCEPTION 'COD proof scope denied' USING ERRCODE='42501';END IF;
  ELSIF p_args->'proof' IS DISTINCT FROM 'null'::jsonb THEN RAISE EXCEPTION 'COD unexpected proof' USING ERRCODE='42501';END IF;
  IF op='INTENT' THEN v:=marketplace.review_home_cod_test_intent(pkt,req,(b->>'amount')::bigint,b->>'source',true);
  ELSE v:=marketplace.apply_home_cod_test_action(pkt,req,b->>'source',p_args->>'proof',true);END IF;
 ELSE RAISE EXCEPTION 'COD typed operation denied' USING ERRCODE='42501';END IF;
 PERFORM set_config('request.jwt.claim.sub',coalesce(prev,''),true);RETURN v;
END$$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA gramsetu_home_cod_private,gramsetu_home_cod_runtime FROM PUBLIC,anonymous,authenticated;
GRANT USAGE ON SCHEMA gramsetu_home_cod_runtime TO gs_test_cod_buyer,gs_test_cod_seller,gs_test_cod_courier,gs_test_cod_depot,gs_test_cod_finance;
GRANT EXECUTE ON FUNCTION gramsetu_home_cod_runtime.challenge(uuid),gramsetu_home_cod_runtime.execute(uuid,uuid,text,text,jsonb,uuid,bigint,text) TO gs_test_cod_buyer,gs_test_cod_seller,gs_test_cod_courier,gs_test_cod_depot,gs_test_cod_finance;
COMMIT;
