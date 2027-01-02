-- Review only. Apply after exact detached 0258 on disposable database.
BEGIN;
DO $guard$ BEGIN
 IF current_database()!~'^gramsetu_stock_test_[a-f0-9]{12}$' OR EXISTS(SELECT 1 FROM gramsetu_test_private.profiles) OR gramsetu_actor_private.reviewed_actor_wiring() OR gramsetu_ops_private.reviewed_wiring() OR gramsetu_actor_private.live_core_cutover_enabled() OR EXISTS(SELECT 1 FROM marketplace.city_commercial_live_launch_releases WHERE mode='live') OR NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid='gramsetu_test_private.profile_current(text)'::regprocedure AND encode(sha256(convert_to(pg_get_functiondef(oid),'UTF8')),'hex')='47ef3f5947341122e349473c32037b651240a2cb6f477360ffee7383c14620e3') THEN RAISE EXCEPTION '0258-ui closed TEST predecessor required';END IF;
END $guard$;
CREATE ROLE gs_test_city_slot_replacement NOLOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS;
CREATE SCHEMA gramsetu_city_slot_review_runtime;
REVOKE ALL ON SCHEMA gramsetu_city_slot_review_runtime FROM PUBLIC,anonymous,authenticated;
DO $patch$ DECLARE d text;c text;BEGIN
 d:=pg_get_functiondef('gramsetu_test_private.profile_current(text)'::regprocedure);
 c:=replace(d,'gramsetu_test_private.profile_current(p_lane text)','gramsetu_city_slot_review_private.profile_current(p_lane text)');
 c:=regexp_replace(c,'p_lane NOT IN\([^)]*\)','p_lane NOT IN(''gs_test_city_slot_replacement'')');
 IF c=d OR c!~'p_lane NOT IN\(''gs_test_city_slot_replacement''\)' THEN RAISE EXCEPTION '0258-ui profile clone mismatch';END IF;EXECUTE c;
 -- Private exact function stays ungranted to new role. Its invoker is the
 -- reviewed SECURITY DEFINER wrapper only, after signed checks below.
 d:=pg_get_functiondef('gramsetu_city_slot_review_private.replace_reviewed(uuid,uuid,uuid,jsonb,boolean)'::regprocedure);
 c:=replace(d,'session_user<>''postgres''','session_user NOT IN(''postgres'',''gs_test_city_slot_replacement'')');
 IF c=d OR (length(d)-length(replace(d,'session_user<>''postgres''','')))/length('session_user<>''postgres''')<>1 THEN RAISE EXCEPTION '0258-ui private invocation mismatch';END IF;
 EXECUTE c;
END $patch$;
CREATE TABLE gramsetu_city_slot_review_private.signed_key(profile_id uuid PRIMARY KEY REFERENCES gramsetu_test_private.profiles(id),key_material bytea NOT NULL CHECK(octet_length(key_material)=32));
CREATE TABLE gramsetu_city_slot_review_private.signed_packets(
 packet_id uuid PRIMARY KEY REFERENCES gramsetu_city_slot_review_private.packets(packet_id),
 profile_id uuid NOT NULL REFERENCES gramsetu_test_private.profiles(id),actor_id uuid NOT NULL REFERENCES neon_auth."user"(id),session_sha text NOT NULL CHECK(session_sha~'^[a-f0-9]{64}$'),
 order_id uuid NOT NULL REFERENCES marketplace.city_commercial_checkout_orders(order_id),
 terms_text text NOT NULL CHECK(octet_length(terms_text) BETWEEN 1 AND 4096),
 expires_epoch bigint NOT NULL, reviewer_mac text NOT NULL CHECK(reviewer_mac~'^[a-f0-9]{64}$'),approver_mac text NOT NULL CHECK(approver_mac~'^[a-f0-9]{64}$'),
 UNIQUE(profile_id,actor_id,session_sha,order_id)
);
CREATE TABLE gramsetu_city_slot_review_private.signed_revocations(packet_id uuid PRIMARY KEY REFERENCES gramsetu_city_slot_review_private.signed_packets(packet_id),revoked_at timestamptz NOT NULL DEFAULT clock_timestamp());
DO $t$ DECLARE n text;BEGIN FOREACH n IN ARRAY ARRAY['signed_key','signed_packets','signed_revocations'] LOOP
 EXECUTE format('ALTER TABLE gramsetu_city_slot_review_private.%I ENABLE ROW LEVEL SECURITY',n);
 EXECUTE format('REVOKE ALL ON gramsetu_city_slot_review_private.%I FROM PUBLIC,anonymous,authenticated,gs_test_city_slot_replacement',n);
 EXECUTE format('CREATE TRIGGER immutable_signed_slot BEFORE UPDATE OR DELETE OR TRUNCATE ON gramsetu_city_slot_review_private.%I FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_checkout_rewrite()',n);
 END LOOP;END $t$;
CREATE FUNCTION gramsetu_city_slot_review_private.lock_signed_packet_order() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$BEGIN
 PERFORM 1 FROM marketplace.orders WHERE id=NEW.order_id FOR UPDATE;IF NOT FOUND THEN RAISE EXCEPTION '0258-ui signed packet order absent';END IF;RETURN NEW;
END $$;
CREATE TRIGGER lock_signed_slot_packet_order BEFORE INSERT ON gramsetu_city_slot_review_private.signed_packets FOR EACH ROW EXECUTE FUNCTION gramsetu_city_slot_review_private.lock_signed_packet_order();
CREATE FUNCTION gramsetu_city_slot_review_private.lock_signed_revoke() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$BEGIN
 PERFORM 1 FROM gramsetu_city_slot_review_private.signed_packets WHERE packet_id=NEW.packet_id FOR UPDATE;IF NOT FOUND THEN RAISE EXCEPTION '0258-ui packet absent';END IF;RETURN NEW;
END $$;
CREATE TRIGGER lock_signed_slot_revoke BEFORE INSERT ON gramsetu_city_slot_review_private.signed_revocations FOR EACH ROW EXECUTE FUNCTION gramsetu_city_slot_review_private.lock_signed_revoke();
CREATE FUNCTION gramsetu_city_slot_review_private.binding() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE m jsonb;k bytea;BEGIN
 IF session_user<>'gs_test_city_slot_replacement' THEN RAISE EXCEPTION '0258-ui exact lane denied' USING ERRCODE='42501';END IF;
 m:=gramsetu_city_slot_review_private.profile_current(session_user);
 SELECT key_material INTO STRICT k FROM gramsetu_city_slot_review_private.signed_key WHERE profile_id=(m->>'profile_id')::uuid FOR SHARE;
 IF encode(sha256(k),'hex') IS DISTINCT FROM m->'lanes'->session_user->>'key_sha256' THEN RAISE EXCEPTION '0258-ui key pin denied' USING ERRCODE='42501';END IF;RETURN m;
END $$;
CREATE FUNCTION gramsetu_city_slot_review_runtime.challenge() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE m jsonb:=gramsetu_city_slot_review_private.binding();l jsonb:=m->'lanes'->session_user;
BEGIN RETURN jsonb_build_object('profile_sha256',m->>'profile_sha256','profile_id',m->>'profile_id','project',m->>'project','branch',m->>'branch','database',m->>'database','deployment_id',m->>'deployment_id','lane',session_user,'key_id',l->>'key_id','transport_review_sha256',l->>'transport_review_sha256','role_review_sha256',l->>'role_review_sha256','allowlist_sha256',l->>'allowlist_sha256','xid',pg_current_xact_id()::text,'pid',pg_backend_pid());END $$;
CREATE FUNCTION gramsetu_city_slot_review_runtime.call_scoped(p_actor uuid,p_session text,p_op text,p_order uuid,p_packet uuid,p_request uuid,p_quote jsonb,p_confirmed boolean,p_expiry bigint,p_mac text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE m jsonb:=gramsetu_city_slot_review_private.binding();l jsonb:=m->'lanes'->session_user;k bytea;now_s bigint:=floor(extract(epoch FROM clock_timestamp()));msg text;expected bytea;g gramsetu_city_slot_review_private.signed_packets;a gramsetu_city_slot_review_private.packets;pr gramsetu_test_private.profiles;rv bytea;ap bytea;changed gramsetu_city_slot_review_private.changes;c marketplace.city_commercial_checkout_orders;o marketplace.orders;args_sha text;q_sha text;slot_id uuid;
BEGIN
 IF p_actor IS NULL OR p_order IS NULL OR coalesce(p_session,'')!~'^[a-f0-9]{64}$' OR coalesce(p_mac,'')!~'^[a-f0-9]{64}$' OR p_expiry IS NULL OR p_expiry<=now_s OR p_expiry>now_s+20 OR NOT coalesce((p_op='READ' AND p_packet IS NULL AND p_request IS NULL AND p_quote IS NULL AND p_confirmed=false) OR (p_op='APPLY' AND p_packet IS NOT NULL AND p_request IS NOT NULL AND jsonb_typeof(p_quote)='object' AND p_confirmed=true),false) THEN RAISE EXCEPTION '0258-ui exact args denied' USING ERRCODE='42501';END IF;
 SELECT key_material INTO STRICT k FROM gramsetu_city_slot_review_private.signed_key WHERE profile_id=(m->>'profile_id')::uuid FOR SHARE;
 args_sha:=encode(sha256(convert_to(gramsetu_actor_private.canonical_arg(jsonb_build_object('order',p_order,'packet',p_packet,'request',p_request,'quote',p_quote,'confirmed',p_confirmed)),'UTF8')),'hex');
 msg:='GS-TEST-SLOT-REPLACE-v1|'||(m->>'profile_sha256')||'|'||(m->>'deployment_id')||'|'||(m->>'project')||'|'||(m->>'branch')||'|'||(m->>'database')||'|'||session_user||'|'||(l->>'key_id')||'|'||(l->>'transport_review_sha256')||'|'||(l->>'role_review_sha256')||'|'||(l->>'allowlist_sha256')||'|'||pg_current_xact_id()::text||'|'||pg_backend_pid()::text||'|'||p_session||'|'||p_actor::text||'|'||p_op||'|'||args_sha||'|'||p_expiry::text;
 expected:=gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),k,'sha256');
 IF gramsetu_actor_crypto.digest(expected,'sha256')<>gramsetu_actor_crypto.digest(decode(p_mac,'hex'),'sha256') OR NOT(l->'actors' @> jsonb_build_array(p_actor::text)) OR gramsetu_test_private.synthetic_actor_current(p_actor) IS DISTINCT FROM true THEN RAISE EXCEPTION '0258-ui actor proof denied' USING ERRCODE='42501';END IF;
 SELECT * INTO g FROM gramsetu_city_slot_review_private.signed_packets WHERE (profile_id,actor_id,session_sha,order_id)=((m->>'profile_id')::uuid,p_actor,p_session,p_order) FOR SHARE;
 IF NOT FOUND THEN
  -- Unrelated original accepted booking may retain its original payment
  -- affordance only after exact current owner + old signed slot + no prior
  -- review packet or replacement journal and canonical payment eligibility.
  -- A prior packet with another session, revoked/expired packet, changed
  -- booking, wrong actor or wrong scope never reaches this branch.
  IF p_op='READ' AND NOT EXISTS(SELECT 1 FROM gramsetu_city_slot_review_private.signed_packets WHERE order_id=p_order) AND NOT EXISTS(SELECT 1 FROM gramsetu_city_slot_review_private.changes WHERE order_id=p_order) THEN
   SELECT x.* INTO o FROM marketplace.orders x JOIN marketplace.customer_profiles b ON b.id=x.customer_profile_id AND b.user_id=p_actor WHERE x.id=p_order FOR UPDATE OF x;
   IF NOT FOUND THEN RAISE EXCEPTION '0258-ui unrelated owner denied' USING ERRCODE='42501';END IF;
   SELECT * INTO STRICT c FROM marketplace.city_commercial_checkout_orders WHERE order_id=p_order FOR UPDATE;
   IF c.mode='test' AND c.offer_scope_id::text=m->>'offer_scope_id' AND c.pickup_slot_id::text=m->>'pickup_slot_id' AND c.quantity=1 AND EXISTS(SELECT 1 FROM marketplace.commercial_merchant_seller_scopes ms JOIN marketplace.commercial_merchant_accounts ma ON ma.id=ms.merchant_account_id WHERE ms.id=c.merchant_scope_id AND ma.mode='test' AND ma.id::text=m->>'merchant_account_id' AND ma.provider_account_id=m->>'provider_account_id') AND NOT EXISTS(SELECT 1 FROM gramsetu_city_slot_review_private.signed_packets WHERE order_id=p_order) AND NOT EXISTS(SELECT 1 FROM gramsetu_city_slot_review_private.changes WHERE order_id=p_order) AND marketplace.city_commercial_order_payment_eligible(p_order) IS TRUE THEN
    RETURN jsonb_build_object('status','NOT_APPLICABLE','orderId',p_order,'paymentAllowed',true);
   END IF;
  END IF;
  RAISE EXCEPTION '0258-ui exact current packet denied' USING ERRCODE='42501';
 END IF;
 IF g.expires_epoch<=now_s OR g.expires_epoch>(m->>'valid_until')::bigint OR EXISTS(SELECT 1 FROM gramsetu_city_slot_review_private.signed_revocations WHERE packet_id=g.packet_id) THEN RAISE EXCEPTION '0258-ui exact current packet denied' USING ERRCODE='42501';END IF;
 SELECT * INTO STRICT a FROM gramsetu_city_slot_review_private.packets WHERE packet_id=g.packet_id FOR SHARE;
 IF a.profile_id<>g.profile_id OR a.actor_id<>g.actor_id OR a.order_id<>g.order_id OR a.old_slot_id::text IS DISTINCT FROM m->>'pickup_slot_id' OR a.valid_until<=clock_timestamp() OR encode(sha256(convert_to(g.terms_text,'UTF8')),'hex') IS DISTINCT FROM a.terms_sha256 THEN RAISE EXCEPTION '0258-ui packet mismatch' USING ERRCODE='42501';END IF;
 q_sha:=encode(sha256(convert_to(gramsetu_actor_private.canonical_arg(a.quote),'UTF8')),'hex');
 SELECT * INTO STRICT pr FROM gramsetu_test_private.profiles WHERE id=g.profile_id FOR SHARE;
 SELECT key_material INTO STRICT rv FROM gramsetu_test_private.authority_keys WHERE id=pr.reviewer_key_id FOR SHARE;SELECT key_material INTO STRICT ap FROM gramsetu_test_private.authority_keys WHERE id=pr.approver_key_id FOR SHARE;
 msg:='GS-TEST-SLOT-REPLACE-ADMISSION-v1|'||(m->>'profile_sha256')||'|'||p_actor::text||'|'||p_session||'|'||p_order::text||'|'||a.packet_id::text||'|'||a.request_id::text||'|'||a.old_slot_id::text||'|'||a.new_slot_id::text||'|'||q_sha||'|'||a.terms_sha256||'|'||g.expires_epoch::text;
 IF encode(gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),rv,'sha256'),'hex') IS DISTINCT FROM g.reviewer_mac OR encode(gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),ap,'sha256'),'hex') IS DISTINCT FROM g.approver_mac THEN RAISE EXCEPTION '0258-ui independent slot admission denied' USING ERRCODE='42501';END IF;
 SELECT x.* INTO o FROM marketplace.orders x JOIN marketplace.customer_profiles b ON b.id=x.customer_profile_id AND b.user_id=p_actor WHERE x.id=p_order FOR UPDATE OF x;
 IF NOT FOUND THEN RAISE EXCEPTION '0258-ui owner denied' USING ERRCODE='42501';END IF;
 SELECT * INTO STRICT c FROM marketplace.city_commercial_checkout_orders WHERE order_id=p_order FOR UPDATE;
 IF c.mode<>'test' OR c.offer_scope_id::text IS DISTINCT FROM m->>'offer_scope_id' OR c.quantity<>1 OR NOT EXISTS(SELECT 1 FROM marketplace.commercial_merchant_seller_scopes ms JOIN marketplace.commercial_merchant_accounts ma ON ma.id=ms.merchant_account_id WHERE ms.id=c.merchant_scope_id AND ma.mode='test' AND ma.id::text=m->>'merchant_account_id' AND ma.provider_account_id=m->>'provider_account_id') THEN RAISE EXCEPTION '0258-ui scope denied' USING ERRCODE='42501';END IF;
 SELECT * INTO changed FROM gramsetu_city_slot_review_private.changes WHERE order_id=p_order AND packet_id=a.packet_id;
 IF p_op='APPLY' THEN
  IF p_packet<>a.packet_id OR p_request<>a.request_id OR p_quote IS DISTINCT FROM a.quote THEN RAISE EXCEPTION '0258-ui exact confirmed quote denied' USING ERRCODE='42501';END IF;
  slot_id:=gramsetu_city_slot_review_private.replace_reviewed(p_packet,p_actor,p_request,p_quote,p_confirmed);
  RETURN jsonb_build_object('status','PROFILE_REVIEW_REQUIRED','orderId',p_order,'slotId',slot_id,'paymentAllowed',false);
 END IF;
 IF changed.order_id IS NOT NULL THEN RETURN jsonb_build_object('status','PROFILE_REVIEW_REQUIRED','orderId',p_order,'slotId',changed.new_slot_id,'paymentAllowed',false);END IF;
 IF o.order_status<>'SELLER_ACCEPTED' OR c.pickup_slot_id<>a.old_slot_id OR EXISTS(SELECT 1 FROM marketplace.payments WHERE order_id=p_order) OR EXISTS(SELECT 1 FROM marketplace.commercial_payment_intents WHERE order_id=p_order) OR marketplace.city_commercial_checkout_is_current(p_order) IS DISTINCT FROM true THEN RETURN jsonb_build_object('status','BLOCKED','orderId',p_order,'paymentAllowed',false);END IF;
 IF NOT EXISTS(SELECT 1 FROM marketplace.assisted_pickup_slots n JOIN marketplace.stock_reservations h ON h.id=c.stock_reservation_id JOIN marketplace.assisted_pickup_plans pl ON pl.stock_reservation_id=h.id WHERE n.id=a.new_slot_id AND n.pickup_location_id=c.pickup_location_id AND n.slot_status='OPEN' AND marketplace.pickup_public_remaining(n)>0 AND GREATEST(n.opens_at,clock_timestamp())<n.closes_at AND n.closes_at>clock_timestamp()+interval '1 minute' AND n.closes_at<=LEAST(c.eligible_until,h.held_until,pl.proof_expires_at) AND a.quote=(c.reviewed_quote||jsonb_build_object('pickup_slot_id',n.id,'opens_at',n.opens_at AT TIME ZONE 'UTC','closes_at',n.closes_at AT TIME ZONE 'UTC'))) THEN RETURN jsonb_build_object('status','UNAVAILABLE','orderId',p_order,'paymentAllowed',true);END IF;
 RETURN jsonb_build_object('status','AVAILABLE','orderId',p_order,'packetId',a.packet_id,'requestId',a.request_id,'quote',a.quote,'terms',g.terms_text,'paymentAllowed',true);
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA gramsetu_city_slot_review_private,gramsetu_city_slot_review_runtime FROM PUBLIC,anonymous,authenticated,gs_test_city_slot_replacement;
GRANT USAGE ON SCHEMA gramsetu_city_slot_review_runtime TO gs_test_city_slot_replacement;
GRANT EXECUTE ON FUNCTION gramsetu_city_slot_review_runtime.challenge(),gramsetu_city_slot_review_runtime.call_scoped(uuid,text,text,uuid,uuid,uuid,jsonb,boolean,bigint,text) TO gs_test_city_slot_replacement;
COMMIT;
