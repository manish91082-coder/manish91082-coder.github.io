-- 0246 detached independent signed TEST seller DECLINE; no existing role/profile/ACL changes.
BEGIN;
DO $pin$ DECLARE r record; BEGIN
 IF current_database()!~'^gramsetu_stock_test_[a-f0-9]{12}$' OR gramsetu_actor_private.reviewed_actor_wiring() OR gramsetu_ops_private.reviewed_wiring() OR gramsetu_actor_private.live_core_cutover_enabled() OR EXISTS(SELECT 1 FROM marketplace.city_commercial_live_launch_releases WHERE mode='live') OR EXISTS(SELECT 1 FROM gramsetu_test_private.profiles) THEN RAISE EXCEPTION '0246 isolated closed baseline required';END IF;
 FOR r IN SELECT * FROM (VALUES
('marketplace.accept_city_commercial_pickup_order(uuid,uuid,boolean)','09eecafe3f72a74cc1840e753b33556e7e94a715ea4c71776b4bec0bda4cf021','{postgres=X/postgres,authenticated=X/postgres,gs_live_actor_wrapper_owner=X/postgres}','postgres'),
('marketplace.restore_unconsumed_stock_hold(uuid,text,uuid)','4e5a53b69a6a1c63cbb78bf2916372fa9ad405a876b0b0d8ec9a3de3b7d3c1ed','{postgres=X/postgres}','postgres'),
('marketplace.lock_city_commercial_seller_current(uuid)','965df853325637bac38d7d2a15e8f267e1a791230b77feeaabfa62e333b31d27','{postgres=X/postgres}','postgres'),
('gramsetu_test_private.synthetic_actor_current(uuid)','459f9ac2d10aee5af10f78019971dc65ffb51112d5a5db572e3fcbcf984d0b86','{postgres=X/postgres}','postgres'),
('gramsetu_test_private.profile_current(text)','47ef3f5947341122e349473c32037b651240a2cb6f477360ffee7383c14620e3','{postgres=X/postgres,gs_ops_proof_owner=X/postgres,gs_live_actor_proof_owner=X/postgres,gs_live_actor_wrapper_owner=X/postgres,gs_test_ops_grant_issuer_owner=X/postgres}','postgres'),
('marketplace.request_my_city_commercial_cancel(uuid,uuid,text,boolean)','bc57ec1b7b1d0a8a92288472cacde4811edb025565869c09d974cfc1369f57ef','{postgres=X/postgres,authenticated=X/postgres,gs_live_actor_wrapper_owner=X/postgres}','postgres'),
('marketplace.city_commercial_order_payment_eligible(uuid)','b0e038a3cbb670c159c635ef434d72bd9d233e10dc3d60cc746ff74428208572','{postgres=X/postgres}','postgres')
 ) v(sig,sha,acl,owner) LOOP
 IF NOT EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid=to_regprocedure(r.sig) AND encode(sha256(convert_to(pg_get_functiondef(p.oid),'UTF8')),'hex')=r.sha AND p.proacl::text IS NOT DISTINCT FROM r.acl AND pg_get_userbyid(p.proowner)=r.owner) THEN RAISE EXCEPTION '0246 prior source/ACL mismatch %',r.sig;END IF;
 END LOOP;
END $pin$;
CREATE ROLE gs_test_seller_decline NOLOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS;
CREATE SCHEMA gramsetu_decline_private;
CREATE SCHEMA gramsetu_decline_runtime;
REVOKE ALL ON SCHEMA gramsetu_decline_private,gramsetu_decline_runtime FROM PUBLIC,anonymous,authenticated;
CREATE TABLE gramsetu_decline_private.grants(
 id uuid PRIMARY KEY, order_id uuid NOT NULL UNIQUE REFERENCES marketplace.city_commercial_checkout_orders(order_id),
 actor_id uuid NOT NULL REFERENCES neon_auth."user"(id), member_id uuid NOT NULL REFERENCES marketplace.organisation_members(id),
 seller_id uuid NOT NULL REFERENCES marketplace.organisations(id), scope_id uuid NOT NULL REFERENCES marketplace.city_commercial_offer_scopes(id),
 hold_id uuid NOT NULL REFERENCES marketplace.stock_reservations(id), slot_id uuid NOT NULL REFERENCES marketplace.assisted_pickup_slots(id),
 proof_key bytea NOT NULL CHECK(octet_length(proof_key)=32), review_sha text NOT NULL CHECK(review_sha~'^[a-f0-9]{64}$'),
 valid_from bigint NOT NULL, valid_until bigint NOT NULL CHECK(valid_until>valid_from AND valid_until-valid_from<=86400),
 reviewer_key_id uuid NOT NULL REFERENCES gramsetu_test_private.authority_keys(id),
 approver_key_id uuid NOT NULL REFERENCES gramsetu_test_private.authority_keys(id),
 reviewer_mac text NOT NULL CHECK(reviewer_mac~'^[a-f0-9]{64}$'), approver_mac text NOT NULL CHECK(approver_mac~'^[a-f0-9]{64}$'),
 CHECK(reviewer_key_id<>approver_key_id)
);
CREATE TABLE gramsetu_decline_private.revocations(grant_id uuid PRIMARY KEY REFERENCES gramsetu_decline_private.grants(id),revoked_at timestamptz NOT NULL DEFAULT clock_timestamp());
CREATE TABLE gramsetu_decline_private.decisions(
 order_id uuid PRIMARY KEY REFERENCES marketplace.city_commercial_checkout_orders(order_id),
 grant_id uuid NOT NULL UNIQUE REFERENCES gramsetu_decline_private.grants(id), actor_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 request_id uuid NOT NULL, reason text NOT NULL CHECK(reason='SELLER_DECLINED'), session_sha text NOT NULL CHECK(session_sha~'^[a-f0-9]{64}$'),
 hold_id uuid NOT NULL UNIQUE REFERENCES marketplace.stock_reservations(id), slot_id uuid NOT NULL REFERENCES marketplace.assisted_pickup_slots(id),
 quantity integer NOT NULL CHECK(quantity BETWEEN 1 AND 100), decided_at timestamptz NOT NULL DEFAULT clock_timestamp(), UNIQUE(actor_id,request_id)
);
ALTER TABLE gramsetu_decline_private.grants ENABLE ROW LEVEL SECURITY;ALTER TABLE gramsetu_decline_private.grants FORCE ROW LEVEL SECURITY;
ALTER TABLE gramsetu_decline_private.revocations ENABLE ROW LEVEL SECURITY;ALTER TABLE gramsetu_decline_private.revocations FORCE ROW LEVEL SECURITY;
ALTER TABLE gramsetu_decline_private.decisions ENABLE ROW LEVEL SECURITY;ALTER TABLE gramsetu_decline_private.decisions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA gramsetu_decline_private FROM PUBLIC,anonymous,authenticated;
CREATE FUNCTION gramsetu_decline_private.immutable() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$BEGIN RAISE EXCEPTION '0246 immutable seller decline history' USING ERRCODE='42501';END $$;
CREATE TRIGGER immutable_decline_grants BEFORE UPDATE OR DELETE OR TRUNCATE ON gramsetu_decline_private.grants FOR EACH STATEMENT EXECUTE FUNCTION gramsetu_decline_private.immutable();
CREATE TRIGGER immutable_decline_revocations BEFORE UPDATE OR DELETE OR TRUNCATE ON gramsetu_decline_private.revocations FOR EACH STATEMENT EXECUTE FUNCTION gramsetu_decline_private.immutable();
CREATE TRIGGER immutable_decline_decisions BEFORE UPDATE OR DELETE OR TRUNCATE ON gramsetu_decline_private.decisions FOR EACH STATEMENT EXECUTE FUNCTION gramsetu_decline_private.immutable();
CREATE FUNCTION gramsetu_decline_private.lock_revocation() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$BEGIN PERFORM 1 FROM gramsetu_decline_private.grants WHERE id=NEW.grant_id FOR UPDATE;IF NOT FOUND THEN RAISE EXCEPTION '0246 missing grant' USING ERRCODE='42501';END IF;RETURN NEW;END $$;
CREATE TRIGGER lock_decline_revocations BEFORE INSERT ON gramsetu_decline_private.revocations FOR EACH ROW EXECUTE FUNCTION gramsetu_decline_private.lock_revocation();

-- Exact stored independent dual-authority proof. This is not an existing signed-profile lane;
-- no entry in prior profiles/caps is added, all LIVE gates must remain closed.
CREATE FUNCTION gramsetu_decline_private.binding(p_grant uuid) RETURNS gramsetu_decline_private.grants LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE g gramsetu_decline_private.grants;r gramsetu_test_private.authority_keys;a gramsetu_test_private.authority_keys;c marketplace.city_commercial_checkout_orders;buyer uuid;msg text;now_s bigint:=floor(extract(epoch FROM clock_timestamp()));
BEGIN
 IF session_user<>'gs_test_seller_decline' OR p_grant IS NULL OR current_database()!~'^gramsetu_stock_test_[a-f0-9]{12}$' OR current_setting('transaction_isolation',true) IS DISTINCT FROM 'read committed'
 OR gramsetu_actor_private.reviewed_actor_wiring() OR gramsetu_ops_private.reviewed_wiring() OR gramsetu_actor_private.live_core_cutover_enabled() OR EXISTS(SELECT 1 FROM marketplace.city_commercial_live_launch_releases WHERE mode='live') THEN RAISE EXCEPTION '0246 isolated TEST lane denied' USING ERRCODE='42501';END IF;
 SELECT * INTO g FROM gramsetu_decline_private.grants WHERE id=p_grant FOR SHARE;
 IF NOT FOUND OR g.valid_from>now_s OR g.valid_until<=now_s OR EXISTS(SELECT 1 FROM gramsetu_decline_private.revocations WHERE grant_id=g.id) THEN RAISE EXCEPTION '0246 current grant denied' USING ERRCODE='42501';END IF;
 SELECT * INTO r FROM gramsetu_test_private.authority_keys WHERE id=g.reviewer_key_id FOR SHARE;
 SELECT * INTO a FROM gramsetu_test_private.authority_keys WHERE id=g.approver_key_id FOR SHARE;
 IF r.id IS NULL OR a.id IS NULL OR r.authority_role<>'VERIFIER' OR a.authority_role<>'OPERATIONS_ADMIN' OR r.authority_user_id IN(a.authority_user_id,g.actor_id) OR a.authority_user_id=g.actor_id
 OR r.key_material IN(a.key_material,g.proof_key) OR a.key_material=g.proof_key OR greatest(r.valid_from,a.valid_from)>to_timestamp(g.valid_from) OR least(r.valid_until,a.valid_until)<to_timestamp(g.valid_until)
 OR gramsetu_test_private.synthetic_actor_current(r.authority_user_id) IS DISTINCT FROM true OR gramsetu_test_private.synthetic_actor_current(a.authority_user_id) IS DISTINCT FROM true OR gramsetu_test_private.synthetic_actor_current(g.actor_id) IS DISTINCT FROM true THEN RAISE EXCEPTION '0246 independent authority denied' USING ERRCODE='42501';END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=r.authority_user_id AND platform_role='VERIFIER' AND revoked_at IS NULL AND granted_at<=to_timestamp(g.valid_from) FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION '0246 reviewer revoked' USING ERRCODE='42501';END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=a.authority_user_id AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL AND granted_at<=to_timestamp(g.valid_from) FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION '0246 approver revoked' USING ERRCODE='42501';END IF;
 SELECT * INTO c FROM marketplace.city_commercial_checkout_orders WHERE order_id=g.order_id AND seller_organisation_id=g.seller_id AND offer_scope_id=g.scope_id AND stock_reservation_id=g.hold_id AND pickup_slot_id=g.slot_id AND mode='test' FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION '0246 exact checkout scope denied' USING ERRCODE='42501';END IF;
 SELECT user_id INTO buyer FROM marketplace.customer_profiles WHERE id=c.customer_profile_id FOR SHARE;
 IF buyer IS NULL OR buyer IN(g.actor_id,r.authority_user_id,a.authority_user_id) OR gramsetu_test_private.synthetic_actor_current(buyer) IS DISTINCT FROM true THEN RAISE EXCEPTION '0246 independent buyer denied' USING ERRCODE='42501';END IF;
 PERFORM 1 FROM neon_auth."user" WHERE id IN(buyer,g.actor_id,r.authority_user_id,a.authority_user_id) ORDER BY id FOR SHARE;
 IF gramsetu_test_private.synthetic_actor_current(buyer) IS DISTINCT FROM true OR gramsetu_test_private.synthetic_actor_current(g.actor_id) IS DISTINCT FROM true OR gramsetu_test_private.synthetic_actor_current(r.authority_user_id) IS DISTINCT FROM true OR gramsetu_test_private.synthetic_actor_current(a.authority_user_id) IS DISTINCT FROM true THEN RAISE EXCEPTION '0246 current synthetic authority denied' USING ERRCODE='42501';END IF;
 IF EXISTS(SELECT 1 FROM marketplace.city_commercial_offer_scopes s JOIN marketplace.city_commercial_origin_supply_links u ON u.id=s.origin_supply_link_id JOIN marketplace.organisation_members m ON m.id=s.counter_member_id JOIN marketplace.organisation_members x ON x.organisation_id IN(g.seller_id,u.producer_organisation_id,m.organisation_id) WHERE s.id=g.scope_id AND x.user_id IN(r.authority_user_id,a.authority_user_id) AND x.membership_status='ACTIVE') THEN RAISE EXCEPTION '0246 related reviewer denied' USING ERRCODE='42501';END IF;
 PERFORM 1 FROM marketplace.organisation_members WHERE id=g.member_id AND organisation_id=g.seller_id AND user_id=g.actor_id AND membership_status='ACTIVE' AND member_role IN('OWNER','ADMIN','SELLER_OPERATOR') FOR SHARE;
 IF NOT FOUND OR NOT marketplace.lock_city_commercial_seller_current(g.seller_id) THEN RAISE EXCEPTION '0246 seller scope denied' USING ERRCODE='42501';END IF;
 msg:='GS-TEST-SELLER-DECLINE-GRANT-v1|'||current_database()||'|'||g.id::text||'|'||g.order_id::text||'|'||g.actor_id::text||'|'||g.member_id::text||'|'||g.seller_id::text||'|'||g.scope_id::text||'|'||g.hold_id::text||'|'||g.slot_id::text||'|'||encode(sha256(g.proof_key),'hex')||'|'||g.review_sha||'|'||g.valid_from::text||'|'||g.valid_until::text||'|'||g.reviewer_key_id::text||'|'||g.approver_key_id::text;
 IF encode(gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),r.key_material,'sha256'),'hex') IS DISTINCT FROM g.reviewer_mac OR encode(gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),a.key_material,'sha256'),'hex') IS DISTINCT FROM g.approver_mac THEN RAISE EXCEPTION '0246 signed grant denied' USING ERRCODE='42501';END IF;
 RETURN g;
END $fn$;
CREATE FUNCTION gramsetu_decline_runtime.challenge(p_grant uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE g gramsetu_decline_private.grants:=gramsetu_decline_private.binding(p_grant);
BEGIN RETURN jsonb_build_object('grant',g.id,'review_sha',g.review_sha,'key_sha',encode(sha256(g.proof_key),'hex'),'xid',pg_current_xact_id()::text,'pid',pg_backend_pid());END $fn$;
CREATE FUNCTION gramsetu_decline_runtime.decline(p_grant uuid,p_actor uuid,p_order uuid,p_request uuid,p_reason text,p_session text,p_expiry bigint,p_mac text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE g gramsetu_decline_private.grants:=gramsetu_decline_private.binding(p_grant);c marketplace.city_commercial_checkout_orders;o marketplace.orders;h marketplace.stock_reservations;l marketplace.order_lines;prior gramsetu_decline_private.decisions;vslot uuid;assignment uuid;msg text;expected bytea;now_s bigint:=floor(extract(epoch FROM clock_timestamp()));
BEGIN
 IF p_actor IS DISTINCT FROM g.actor_id OR p_order IS DISTINCT FROM g.order_id OR p_request IS NULL OR p_reason IS DISTINCT FROM 'SELLER_DECLINED' OR coalesce(p_session,'')!~'^[a-f0-9]{64}$' OR coalesce(p_mac,'')!~'^[a-f0-9]{64}$' OR p_expiry IS NULL OR p_expiry<=now_s OR p_expiry>now_s+20 THEN RAISE EXCEPTION '0246 exact proof denied' USING ERRCODE='42501';END IF;
 msg:='GS-TEST-SELLER-DECLINE-v1|'||current_database()||'|'||session_user||'|'||g.id::text||'|'||g.review_sha||'|'||encode(sha256(g.proof_key),'hex')||'|'||pg_current_xact_id()::text||'|'||pg_backend_pid()::text||'|'||p_actor::text||'|'||p_order::text||'|'||p_request::text||'|'||p_reason||'|'||p_session||'|'||p_expiry::text;
 expected:=gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),g.proof_key,'sha256');IF gramsetu_actor_crypto.digest(expected,'sha256')<>gramsetu_actor_crypto.digest(decode(p_mac,'hex'),'sha256') THEN RAISE EXCEPTION '0246 actor proof denied' USING ERRCODE='42501';END IF;
 SELECT * INTO o FROM marketplace.orders WHERE id=p_order AND seller_organisation_id=g.seller_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION '0246 order scope denied' USING ERRCODE='42501';END IF;
 SELECT * INTO STRICT c FROM marketplace.city_commercial_checkout_orders WHERE order_id=p_order FOR SHARE;
 SELECT * INTO prior FROM gramsetu_decline_private.decisions WHERE order_id=p_order;
 IF FOUND THEN
  IF prior.grant_id<>g.id OR prior.actor_id<>p_actor OR prior.request_id<>p_request OR prior.reason<>p_reason OR prior.session_sha<>p_session OR o.order_status<>'SELLER_REJECTED' THEN RAISE EXCEPTION '0246 decline replay conflict' USING ERRCODE='22023';END IF;
  PERFORM gramsetu_decline_private.binding(p_grant);
  IF floor(extract(epoch FROM clock_timestamp()))>=least(p_expiry,g.valid_until) THEN RAISE EXCEPTION '0246 elapsed authority' USING ERRCODE='42501';END IF;
  RETURN jsonb_build_object('status','SELLER_REJECTED','orderId',p_order,'releasedQuantity',prior.quantity);
 END IF;
 IF o.order_status<>'ORDER_CREATED' OR c.eligible_until<=clock_timestamp() OR EXISTS(SELECT 1 FROM marketplace.city_commercial_seller_acceptances WHERE order_id=p_order) OR EXISTS(SELECT 1 FROM marketplace.payments WHERE order_id=p_order) OR EXISTS(SELECT 1 FROM marketplace.commercial_payment_intents WHERE order_id=p_order) OR EXISTS(SELECT 1 FROM marketplace.city_commercial_pickup_pack_evidence WHERE order_id=p_order) OR EXISTS(SELECT 1 FROM marketplace.city_commercial_cancellation_requests WHERE order_id=p_order) OR EXISTS(SELECT 1 FROM marketplace.assisted_pickup_handovers WHERE stock_reservation_id=g.hold_id) THEN RAISE EXCEPTION '0246 pending unpaid decline only' USING ERRCODE='55000';END IF;
 SELECT * INTO STRICT l FROM marketplace.order_lines WHERE order_id=p_order FOR UPDATE;
 SELECT * INTO STRICT h FROM marketplace.stock_reservations WHERE id=g.hold_id AND order_line_id=l.id FOR UPDATE;
 SELECT slot_id INTO STRICT vslot FROM marketplace.assisted_pickup_slot_holds WHERE stock_reservation_id=h.id FOR SHARE;
 SELECT pickup_assignment_id INTO STRICT assignment FROM marketplace.assisted_pickup_plans WHERE stock_reservation_id=h.id AND pickup_location_id=c.pickup_location_id AND customer_profile_id=c.customer_profile_id FOR SHARE;
 IF h.quantity<>c.quantity OR vslot<>g.slot_id OR h.released_at IS NOT NULL OR h.consumed_at IS NOT NULL OR h.held_until<=clock_timestamp() THEN RAISE EXCEPTION '0246 exact current hold denied' USING ERRCODE='55000';END IF;
 PERFORM 1 FROM marketplace.partner_assignments WHERE id=assignment AND order_id=p_order AND assignment_status IN('ACCEPTED','ASSIGNED') FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION '0246 pickup assignment changed' USING ERRCODE='55000';END IF;
 IF floor(extract(epoch FROM clock_timestamp()))>=least(p_expiry,g.valid_until) THEN RAISE EXCEPTION '0246 elapsed authority' USING ERRCODE='42501';END IF;
 INSERT INTO gramsetu_decline_private.decisions(order_id,grant_id,actor_id,request_id,reason,session_sha,hold_id,slot_id,quantity) VALUES(p_order,g.id,p_actor,p_request,p_reason,p_session,h.id,vslot,h.quantity);
 UPDATE marketplace.orders SET order_status='SELLER_REJECTED',updated_at=clock_timestamp() WHERE id=p_order AND order_status='ORDER_CREATED';
 IF NOT FOUND THEN RAISE EXCEPTION '0246 order changed' USING ERRCODE='55000';END IF;
 PERFORM marketplace.restore_unconsumed_stock_hold(h.id,'ORDER_TERMINATED',p_actor);
 UPDATE marketplace.partner_assignments SET assignment_status='CANCELLED' WHERE id=assignment AND order_id=p_order AND assignment_status IN('ACCEPTED','ASSIGNED');
 IF NOT FOUND THEN RAISE EXCEPTION '0246 assignment changed' USING ERRCODE='55000';END IF;
 INSERT INTO marketplace.order_events(order_id,previous_status,next_status,actor_user_id,event_note) VALUES(p_order,'ORDER_CREATED','SELLER_REJECTED',p_actor,'CITY_COMMERCIAL_SELLER_DECLINED');
 PERFORM gramsetu_decline_private.binding(p_grant);
 IF floor(extract(epoch FROM clock_timestamp()))>=least(p_expiry,g.valid_until) THEN RAISE EXCEPTION '0246 elapsed authority' USING ERRCODE='42501';END IF;
 RETURN jsonb_build_object('status','SELLER_REJECTED','orderId',p_order,'releasedQuantity',h.quantity);
END $fn$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA gramsetu_decline_private,gramsetu_decline_runtime FROM PUBLIC,anonymous,authenticated;
GRANT USAGE ON SCHEMA gramsetu_decline_runtime TO gs_test_seller_decline;
GRANT EXECUTE ON FUNCTION gramsetu_decline_runtime.challenge(uuid),gramsetu_decline_runtime.decline(uuid,uuid,uuid,uuid,text,text,bigint,text) TO gs_test_seller_decline;
COMMIT;
