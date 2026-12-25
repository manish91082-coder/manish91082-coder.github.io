-- Detached HOME seller/courier TEST-only native stage capability.
BEGIN;
DO $$BEGIN IF current_database()!~'^gramsetu_stock_test_[a-f0-9]{12}$' OR gramsetu_actor_private.reviewed_actor_wiring() OR gramsetu_ops_private.reviewed_wiring() THEN RAISE EXCEPTION 'closed disposable only';END IF;END$$;
CREATE ROLE gs_test_home_seller NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE ROLE gs_test_home_courier NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE SCHEMA gramsetu_home_staff_private;
CREATE SCHEMA gramsetu_home_staff_runtime;
REVOKE ALL ON SCHEMA gramsetu_home_staff_private,gramsetu_home_staff_runtime FROM PUBLIC,anonymous,authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA gramsetu_home_staff_private REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA gramsetu_home_staff_runtime REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
CREATE TABLE gramsetu_home_staff_private.profile(
 id uuid PRIMARY KEY,body jsonb NOT NULL,transport_key bytea NOT NULL CHECK(octet_length(transport_key)=32),
 reviewer_key bytea NOT NULL CHECK(octet_length(reviewer_key)=32),approver_key bytea NOT NULL CHECK(octet_length(approver_key)=32),
 reviewer_mac text NOT NULL,approver_mac text NOT NULL,
 CHECK(transport_key<>reviewer_key AND transport_key<>approver_key AND reviewer_key<>approver_key));
CREATE TABLE gramsetu_home_staff_private.revocations(profile_id uuid PRIMARY KEY REFERENCES gramsetu_home_staff_private.profile(id));
CREATE TABLE gramsetu_home_staff_private.used_nonce(profile_id uuid NOT NULL REFERENCES gramsetu_home_staff_private.profile(id),nonce uuid NOT NULL,PRIMARY KEY(profile_id,nonce));
CREATE TABLE gramsetu_home_staff_private.mutation(profile_id uuid PRIMARY KEY REFERENCES gramsetu_home_staff_private.profile(id),request_id uuid NOT NULL,args_sha text NOT NULL,result jsonb NOT NULL);
DO $$DECLARE n text;BEGIN FOREACH n IN ARRAY ARRAY['profile','revocations','used_nonce','mutation'] LOOP
 EXECUTE format('ALTER TABLE gramsetu_home_staff_private.%I ENABLE ROW LEVEL SECURITY',n);
 EXECUTE format('REVOKE ALL ON gramsetu_home_staff_private.%I FROM PUBLIC,anonymous,authenticated,gs_test_home_seller,gs_test_home_courier',n);
 EXECUTE format('CREATE TRIGGER immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON gramsetu_home_staff_private.%I FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite()',n);
 END LOOP;END$$;
CREATE FUNCTION gramsetu_home_staff_private.lock_revoke() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$BEGIN PERFORM 1 FROM gramsetu_home_staff_private.profile WHERE id=NEW.profile_id FOR UPDATE;RETURN NEW;END$$;
CREATE TRIGGER lock_revoke BEFORE INSERT ON gramsetu_home_staff_private.revocations FOR EACH ROW EXECUTE FUNCTION gramsetu_home_staff_private.lock_revoke();
CREATE FUNCTION gramsetu_home_staff_private.binding(p_id uuid) RETURNS gramsetu_home_staff_private.profile LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE p gramsetu_home_staff_private.profile;b jsonb;msg text;n bigint:=floor(extract(epoch FROM clock_timestamp()));act uuid;rv uuid;ap uuid;ord uuid;
BEGIN
 IF session_user NOT IN('gs_test_home_seller','gs_test_home_courier') OR current_database()!~'^gramsetu_stock_test_[a-f0-9]{12}$' THEN RAISE EXCEPTION 'HOME staff lane denied' USING ERRCODE='42501';END IF;
 SELECT * INTO p FROM gramsetu_home_staff_private.profile WHERE id=p_id FOR SHARE;
 b:=p.body;
 IF p.id IS NULL OR jsonb_typeof(b) IS DISTINCT FROM 'object' OR (SELECT count(*) FROM jsonb_object_keys(b))<>25 OR NOT b ?& ARRAY['id','actor','session','role','action','order','scope','slot','contract','address','route','authorization','assignment','expected','proofSha','source','archive','runtime','manifest','origin','db','reviewer','approver','expiry','keySha']
 OR b->>'id' IS DISTINCT FROM p.id::text OR coalesce(b->>'session','')!~'^[a-f0-9]{64}$' OR b->>'db' IS DISTINCT FROM current_database() OR b->>'origin' IS DISTINCT FROM 'https://gramsetu-home-fixture.invalid' OR b->>'source' IS DISTINCT FROM '39decd8fe7eca5fa67db680830ea5000cacdbf33' OR b->>'archive' IS DISTINCT FROM '00d7e2c4cdea51c0929092ab1aa041f7694730d58126d3ab9a105626259bbc8d' OR b->>'runtime' IS DISTINCT FROM '691cc6d487a8e494cd96bf1b2c1dcd13d252f7e50dadda309114783fce8a4882' OR b->>'manifest' IS DISTINCT FROM '0c79a1bd3952e5c7e4dcb36d2ad59579e5bf21cd46d819c4f36dea94bb2269a1'
 OR b->>'keySha' IS DISTINCT FROM encode(sha256(p.transport_key),'hex') OR b->>'expiry' IS NULL OR (b->>'expiry')::bigint<=n OR (b->>'expiry')::bigint>n+1800 OR EXISTS(SELECT 1 FROM gramsetu_home_staff_private.revocations WHERE profile_id=p.id)
 OR jsonb_typeof(b->'expected') IS DISTINCT FROM 'object' OR (b->>'action'='HANDOVER' AND coalesce(b->>'proofSha','')!~'^[0-9a-f]{64}$') OR NOT coalesce((session_user='gs_test_home_seller' AND b->>'role'='SELLER' AND b->>'action' IN('ACCEPT','PACK','OFFER')) OR (session_user='gs_test_home_courier' AND b->>'role'='COURIER' AND b->>'action' IN('RECEIVE','HANDOVER')),false)
 THEN RAISE EXCEPTION 'HOME staff exact profile denied' USING ERRCODE='42501';END IF;
 act:=(b->>'actor')::uuid;rv:=(b->>'reviewer')::uuid;ap:=(b->>'approver')::uuid;ord:=(b->>'order')::uuid;
 IF act IS NULL OR rv IS NULL OR ap IS NULL OR act IN(rv,ap) OR rv=ap
 OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=rv AND platform_role='VERIFIER' AND revoked_at IS NULL FOR SHARE)
 OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=ap AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL FOR SHARE)
 OR NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_home_checkout_orders h JOIN marketplace.city_commercial_home_contracts c ON c.id=h.contract_id JOIN marketplace.customer_profiles cu ON cu.id=h.customer_profile_id WHERE h.order_id=ord AND h.mode='test' AND h.quantity=1 AND h.amount_minor=3200 AND h.contract_id::text=b->>'contract' AND h.home_scope_id::text=b->>'scope' AND h.slot_id::text=b->>'slot' AND h.address_review_id::text=b->>'address' AND h.route_id::text=b->>'route' AND c.checkout_enabled AND c.revoked_at IS NULL AND c.valid_until>clock_timestamp() AND cu.user_id<>act FOR SHARE OF h,c,cu)
 THEN RAISE EXCEPTION 'HOME staff order/contract denied' USING ERRCODE='42501';END IF;
 IF b->>'role'='SELLER' AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_home_checkout_orders h JOIN marketplace.organisation_members m ON m.organisation_id=h.seller_org_id WHERE h.order_id=ord AND m.user_id=act AND m.membership_status='ACTIVE' AND m.member_role IN('OWNER','ADMIN','SELLER_OPERATOR') FOR SHARE OF m)
 THEN RAISE EXCEPTION 'HOME seller membership denied' USING ERRCODE='42501';END IF;
 IF b->>'role'='COURIER' AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_home_pack_evidence pk JOIN marketplace.city_commercial_home_dispatch_authorizations ga ON ga.id=pk.authorization_id JOIN marketplace.city_commercial_delivery_admissions d ON d.id=ga.courier_admission_id JOIN marketplace.city_commercial_home_dispatch_offers o ON o.order_id=pk.order_id WHERE pk.order_id=ord AND pk.authorization_id::text=b->>'authorization' AND d.actor_user_id=act FOR SHARE OF pk,ga,d,o)
 THEN RAISE EXCEPTION 'HOME courier assignment scope denied' USING ERRCODE='42501';END IF;
 IF b->>'action'<>'ACCEPT' AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_home_dispatch_authorizations g WHERE g.id::text=b->>'authorization' AND g.contract_id::text=b->>'contract' AND g.enabled AND g.revoked_at IS NULL AND g.valid_until>clock_timestamp() AND g.approved_at<=clock_timestamp() FOR SHARE)
 THEN RAISE EXCEPTION 'HOME current dispatch authorization denied' USING ERRCODE='42501';END IF;
 IF b->>'action'='HANDOVER' AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_home_courier_receipts r WHERE r.order_id=ord AND r.actor_user_id=act AND r.assignment_id::text=b->>'assignment' FOR SHARE)
 THEN RAISE EXCEPTION 'HOME current courier assignment denied' USING ERRCODE='42501';END IF;
 msg:='GS-TEST-HOME-STAFF-PROFILE-v1|'||gramsetu_actor_private.canonical_arg(b);
 IF encode(gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),p.reviewer_key,'sha256'),'hex') IS DISTINCT FROM p.reviewer_mac OR encode(gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),p.approver_key,'sha256'),'hex') IS DISTINCT FROM p.approver_mac THEN RAISE EXCEPTION 'HOME staff independent admission denied' USING ERRCODE='42501';END IF;
 RETURN p;
END$$;
CREATE FUNCTION gramsetu_home_staff_runtime.challenge(p_profile uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE p gramsetu_home_staff_private.profile:=gramsetu_home_staff_private.binding(p_profile);BEGIN RETURN (p.body-ARRAY['expected','proofSha','keySha','reviewer','approver'])||jsonb_build_object('xid',pg_current_xact_id()::text,'pid',pg_backend_pid());END$$;
CREATE FUNCTION gramsetu_home_staff_runtime.execute(p_profile uuid,p_actor uuid,p_session text,p_op text,p_args jsonb,p_nonce uuid,p_expiry bigint,p_mac text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE p gramsetu_home_staff_private.profile:=gramsetu_home_staff_private.binding(p_profile);b jsonb:=p.body;n bigint:=floor(extract(epoch FROM clock_timestamp()));msg text;h text;prev text;v jsonb;ord uuid:=(b->>'order')::uuid;req uuid;mut gramsetu_home_staff_private.mutation;expected jsonb;actual jsonb;
BEGIN
 IF p_actor::text IS DISTINCT FROM b->>'actor' OR p_session IS DISTINCT FROM b->>'session' OR p_nonce IS NULL OR p_expiry IS NULL OR p_expiry<=n OR p_expiry>least(n+20,(b->>'expiry')::bigint) OR coalesce(p_mac,'')!~'^[a-f0-9]{64}$' OR jsonb_typeof(p_args) IS DISTINCT FROM 'object' OR octet_length(gramsetu_actor_private.canonical_arg(p_args))>16384 THEN RAISE EXCEPTION 'HOME staff actor/session proof denied' USING ERRCODE='42501';END IF;
 h:=encode(sha256(convert_to(gramsetu_actor_private.canonical_arg(p_args),'UTF8')),'hex');
 msg:=concat_ws('|','GS-TEST-HOME-STAFF-CALL-v1',p.id,b->>'actor',b->>'session',b->>'source',b->>'archive',b->>'runtime',b->>'manifest',b->>'origin',b->>'db',pg_current_xact_id()::text,pg_backend_pid(),p_op,h,p_nonce,p_expiry);
 IF gramsetu_actor_crypto.digest(gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),p.transport_key,'sha256'),'sha256') IS DISTINCT FROM gramsetu_actor_crypto.digest(decode(p_mac,'hex'),'sha256') THEN RAISE EXCEPTION 'HOME staff MAC denied' USING ERRCODE='42501';END IF;
 INSERT INTO gramsetu_home_staff_private.used_nonce VALUES(p.id,p_nonce) ON CONFLICT DO NOTHING;IF NOT FOUND THEN RAISE EXCEPTION 'HOME staff nonce consumed' USING ERRCODE='42501';END IF;
 prev:=current_setting('request.jwt.claim.sub',true);PERFORM set_config('request.jwt.claim.sub',p_actor::text,true);
 IF b->>'action'<>'ACCEPT' AND NOT marketplace.lock_city_commercial_home_dispatch_authorization(ord,(b->>'authorization')::uuid,CASE WHEN b->>'role'='SELLER' THEN 'PACK' ELSE 'COURIER' END) THEN RAISE EXCEPTION 'HOME current dispatch actor/authorization denied' USING ERRCODE='42501';END IF;
 IF b->>'action'='ACCEPT' AND NOT marketplace.lock_city_commercial_seller_current((SELECT seller_org_id FROM marketplace.city_commercial_home_checkout_orders WHERE order_id=ord)) THEN RAISE EXCEPTION 'HOME current seller revoked' USING ERRCODE='42501';END IF;

 IF p_op='WORK' THEN
  IF p_args IS DISTINCT FROM jsonb_build_object('p_role',b->>'role','p_limit',20) THEN RAISE EXCEPTION 'HOME staff work shape' USING ERRCODE='42501';END IF;
  v:=marketplace.list_my_city_commercial_home_work(b->>'role',20);v:=jsonb_set(v,'{rows}',coalesce((SELECT jsonb_agg(CASE WHEN x->>'action'=b->>'action' THEN x ELSE (x-'authorization_id')||'{"action":"NONE"}'::jsonb END) FROM jsonb_array_elements(v->'rows') x WHERE x->>'order_id'=ord::text),'[]'::jsonb));
 ELSIF p_op='DESTINATION' THEN
  IF b->>'action'<>'HANDOVER' OR p_args IS DISTINCT FROM jsonb_build_object('p_order',ord) THEN RAISE EXCEPTION 'HOME destination scope denied' USING ERRCODE='42501';END IF;
  v:=marketplace.read_my_city_commercial_home_destination(ord);
  IF v->>'assignment_id' IS DISTINCT FROM b->>'assignment' OR v->>'address_review_id' IS DISTINCT FROM b->>'address' OR v->>'pincode' IS DISTINCT FROM '456001' THEN RAISE EXCEPTION 'HOME destination result denied' USING ERRCODE='42501';END IF;
 ELSE
  IF p_op IS DISTINCT FROM b->>'action' OR p_args->>'p_order' IS DISTINCT FROM ord::text OR p_args->'p_confirmed' IS DISTINCT FROM 'true'::jsonb THEN RAISE EXCEPTION 'HOME exact action denied' USING ERRCODE='42501';END IF;
  req:=(p_args->>'p_request')::uuid;IF req IS NULL THEN RAISE EXCEPTION 'HOME request required' USING ERRCODE='42501';END IF;
  actual:=p_args-ARRAY['p_request','p_raw_proof'];expected:=(b->'expected')||jsonb_build_object('p_order',ord,'p_confirmed',true);
  IF actual IS DISTINCT FROM expected OR (p_op='HANDOVER' AND (coalesce(p_args->>'p_raw_proof','')!~'^[0-9a-f]{64}$' OR encode(sha256(convert_to(p_args->>'p_raw_proof','UTF8')),'hex') IS DISTINCT FROM b->>'proofSha')) OR (p_op<>'HANDOVER' AND p_args ? 'p_raw_proof') THEN RAISE EXCEPTION 'HOME reviewed action args denied' USING ERRCODE='42501';END IF;
  SELECT * INTO mut FROM gramsetu_home_staff_private.mutation WHERE profile_id=p.id;
  IF mut.profile_id IS NOT NULL THEN IF mut.request_id<>req OR mut.args_sha<>h THEN RAISE EXCEPTION 'HOME staff second action denied' USING ERRCODE='42501';END IF;v:=mut.result;
  ELSE
   CASE p_op
   WHEN 'ACCEPT' THEN v:=to_jsonb(marketplace.accept_city_commercial_home_order(ord,req,true));
   WHEN 'PACK' THEN v:=to_jsonb(marketplace.pack_city_commercial_home(ord,(b->>'authorization')::uuid,req,1,p_args->>'p_seal',p_args->>'p_evidence',true));
   WHEN 'OFFER' THEN v:=to_jsonb(marketplace.offer_city_commercial_home_dispatch(ord,req,p_args->>'p_evidence',true));
   WHEN 'RECEIVE' THEN v:=to_jsonb(marketplace.accept_city_commercial_home_custody(ord,req,1,p_args->>'p_seal',p_args->>'p_evidence',true));
   WHEN 'HANDOVER' THEN v:=to_jsonb(marketplace.handover_city_commercial_home(ord,req,p_args->>'p_raw_proof',(b->>'address')::uuid,p_args->>'p_evidence',true));
   ELSE RAISE EXCEPTION 'HOME staff route denied' USING ERRCODE='42501';END CASE;
   INSERT INTO gramsetu_home_staff_private.mutation VALUES(p.id,req,h,v);
  END IF;
 END IF;
 PERFORM set_config('request.jwt.claim.sub',coalesce(prev,''),true);RETURN v;
END$$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA gramsetu_home_staff_private,gramsetu_home_staff_runtime FROM PUBLIC,anonymous,authenticated;
GRANT USAGE ON SCHEMA gramsetu_home_staff_runtime TO gs_test_home_seller,gs_test_home_courier;
GRANT EXECUTE ON FUNCTION gramsetu_home_staff_runtime.challenge(uuid),gramsetu_home_staff_runtime.execute(uuid,uuid,text,text,jsonb,uuid,bigint,text) TO gs_test_home_seller,gs_test_home_courier;
COMMIT;
