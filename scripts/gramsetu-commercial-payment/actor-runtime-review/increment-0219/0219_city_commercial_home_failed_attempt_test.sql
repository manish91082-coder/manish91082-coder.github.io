-- 0219 controlled TEST-only failed delivery and supervised physical return.
-- No fee, cash, refund, payment, expiry release, restock, delivery, or live
-- authorization. Original canonical order/hold remain under review.
BEGIN;
CREATE TABLE marketplace.city_commercial_home_recovery_packets(
 id uuid PRIMARY KEY,
 order_id uuid NOT NULL REFERENCES marketplace.city_commercial_home_checkout_orders(order_id),
 assignment_id uuid NOT NULL REFERENCES marketplace.partner_assignments(id),
 operation text NOT NULL CHECK(operation IN('FAILED_ATTEMPT','RETURN_OFFER','RETURN_RECEIVED')),
 actor_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 independent_reviewer_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 reason text CHECK(reason IN('BUYER_UNAVAILABLE','PROOF_UNAVAILABLE','PROOF_EXPIRED','UNSAFE_LOCATION','NETWORK_UNAVAILABLE','PACKAGE_DISCREPANCY')),
 return_location_id uuid REFERENCES marketplace.inventory_locations(id),
 receiver_member_id uuid REFERENCES marketplace.organisation_members(id),
 quantity integer NOT NULL CHECK(quantity BETWEEN 1 AND 100),
 seal_sha256 text NOT NULL CHECK(seal_sha256~'^[0-9a-f]{64}$'),
 private_evidence_reference uuid NOT NULL UNIQUE,
 evidence_sha256 text NOT NULL CHECK(evidence_sha256~'^[0-9a-f]{64}$'),
 observed_at timestamptz NOT NULL, reviewed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 expires_at timestamptz NOT NULL,
 CHECK(actor_id<>independent_reviewer_id AND isfinite(observed_at) AND isfinite(reviewed_at) AND isfinite(expires_at)
 AND observed_at<=reviewed_at AND expires_at>reviewed_at AND expires_at<=reviewed_at+interval '30 minutes'),
 CHECK((operation='FAILED_ATTEMPT' AND reason IS NOT NULL AND return_location_id IS NULL AND receiver_member_id IS NULL)
 OR (operation='RETURN_OFFER' AND reason IS NULL AND return_location_id IS NOT NULL AND receiver_member_id IS NOT NULL)
 OR (operation='RETURN_RECEIVED' AND reason IS NULL AND return_location_id IS NOT NULL AND receiver_member_id IS NOT NULL)));
CREATE TABLE marketplace.city_commercial_home_recovery_packet_revocations(
 packet_id uuid PRIMARY KEY REFERENCES marketplace.city_commercial_home_recovery_packets(id),
 reason_sha256 text NOT NULL CHECK(reason_sha256~'^[0-9a-f]{64}$'),
 revoked_at timestamptz NOT NULL DEFAULT clock_timestamp());
CREATE TABLE marketplace.city_commercial_home_recovery_events(
 packet_id uuid PRIMARY KEY REFERENCES marketplace.city_commercial_home_recovery_packets(id),
 order_id uuid NOT NULL REFERENCES marketplace.city_commercial_home_checkout_orders(order_id),
 operation text NOT NULL CHECK(operation IN('FAILED_ATTEMPT','RETURN_OFFER','RETURN_RECEIVED')),
 request_id uuid NOT NULL UNIQUE,
 actor_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 applied_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(order_id,operation));
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['city_commercial_home_recovery_packets','city_commercial_home_recovery_packet_revocations','city_commercial_home_recovery_events'] LOOP
 EXECUTE format('ALTER TABLE marketplace.%I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('ALTER TABLE marketplace.%I FORCE ROW LEVEL SECURITY',t);
 EXECUTE format('REVOKE ALL ON marketplace.%I FROM PUBLIC,anonymous,authenticated',t);
 EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.%I FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite()',t||'_history',t);
 END LOOP;
END $$;
CREATE FUNCTION marketplace.lock_home_recovery_packet_revocation() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
BEGIN PERFORM 1 FROM marketplace.city_commercial_home_recovery_packets WHERE id=NEW.packet_id FOR UPDATE; RETURN NEW; END $$;
CREATE TRIGGER home_recovery_packet_revoke_lock BEFORE INSERT ON marketplace.city_commercial_home_recovery_packet_revocations FOR EACH ROW EXECUTE FUNCTION marketplace.lock_home_recovery_packet_revocation();
CREATE FUNCTION marketplace.apply_my_city_commercial_home_recovery_packet(p_packet uuid,p_request uuid,p_confirmed boolean)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=marketplace.current_auth_user_id(); p marketplace.city_commercial_home_recovery_packets;
 h marketplace.city_commercial_home_checkout_orders; o marketplace.orders; custody marketplace.city_commercial_home_courier_receipts;
 pack marketplace.city_commercial_home_pack_evidence; authz marketplace.city_commercial_home_dispatch_authorizations;
 co marketplace.city_commercial_delivery_admissions; prior marketplace.city_commercial_home_recovery_events; failed marketplace.city_commercial_home_recovery_events;
 offer marketplace.city_commercial_home_recovery_packets; member marketplace.organisation_members; loc uuid; loc_org uuid; partner uuid; buyer uuid;
BEGIN
 IF actor IS NULL OR p_packet IS NULL OR p_request IS NULL OR p_confirmed IS DISTINCT FROM true OR NOT marketplace.commercial_payment_mode_matches_database('test') THEN RAISE EXCEPTION 'home_recovery_test_only' USING ERRCODE='42501'; END IF;
 SELECT * INTO p FROM marketplace.city_commercial_home_recovery_packets WHERE id=p_packet;
 IF NOT FOUND OR p.actor_id<>actor THEN RAISE EXCEPTION 'home_recovery_actor_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO o FROM marketplace.orders WHERE id=p.order_id FOR UPDATE;
 SELECT * INTO p FROM marketplace.city_commercial_home_recovery_packets WHERE id=p_packet FOR UPDATE;
 SELECT * INTO h FROM marketplace.city_commercial_home_checkout_orders WHERE order_id=p.order_id FOR SHARE;
 SELECT * INTO custody FROM marketplace.city_commercial_home_courier_receipts WHERE order_id=h.order_id AND assignment_id=p.assignment_id FOR SHARE;
 SELECT * INTO pack FROM marketplace.city_commercial_home_pack_evidence WHERE order_id=h.order_id FOR SHARE;
 SELECT * INTO authz FROM marketplace.city_commercial_home_dispatch_authorizations WHERE id=pack.authorization_id FOR SHARE;
 SELECT * INTO co FROM marketplace.city_commercial_delivery_admissions WHERE id=authz.courier_admission_id AND actor_user_id=custody.actor_user_id AND partner_profile_id=h.delivery_partner_id FOR SHARE;
 SELECT user_id INTO buyer FROM marketplace.customer_profiles WHERE id=h.customer_profile_id FOR SHARE;
 SELECT l.id,l.organisation_id,a.pickup_partner_id INTO loc,loc_org,partner FROM marketplace.inventory_lots lot JOIN marketplace.inventory_locations l ON l.id=lot.inventory_location_id
 JOIN marketplace.city_commercial_offer_scopes s ON s.id=h.source_offer_scope_id JOIN marketplace.partner_pickup_site_approvals a ON a.id=s.pickup_approval_id AND a.pickup_location_id=l.id WHERE lot.id=h.lot_id FOR SHARE OF lot,l,s,a;
 IF h.order_id IS NULL OR h.mode<>'test' OR o.id IS NULL OR custody.assignment_id IS NULL OR pack.order_id IS NULL OR authz.id IS NULL OR co.id IS NULL OR buyer IS NULL OR loc IS NULL
 OR actor=p.independent_reviewer_id OR buyer IN(actor,p.independent_reviewer_id)
 OR p.quantity<>h.quantity OR p.quantity<>custody.quantity OR p.seal_sha256<>custody.seal_sha256 OR p.seal_sha256<>pack.seal_sha256
 OR p.observed_at<custody.received_at THEN RAISE EXCEPTION 'home_recovery_exact_custody_required' USING ERRCODE='42501'; END IF;
 -- Reporting/recovery preserves physical custody even after route or proof
 -- expiry. No live admission is inferred. Require current exact actor role,
 -- not current booking permission, so an expired booking can still report.
 IF NOT marketplace.lock_city_commercial_delivery_admission_current(co.id) THEN RAISE EXCEPTION 'home_recovery_courier_review_required' USING ERRCODE='42501'; END IF;
 IF p.operation IN('FAILED_ATTEMPT','RETURN_OFFER') AND actor<>co.actor_user_id THEN RAISE EXCEPTION 'home_recovery_actor_required' USING ERRCODE='42501'; END IF;
 IF p.operation IN('RETURN_OFFER','RETURN_RECEIVED') THEN
 SELECT * INTO member FROM marketplace.organisation_members WHERE id=p.receiver_member_id AND organisation_id=loc_org AND membership_status='ACTIVE' AND member_role IN('OWNER','ADMIN','PARTNER_OPERATOR','INVENTORY_OPERATOR') FOR SHARE;
 IF member.id IS NULL OR p.return_location_id<>loc OR member.user_id IN(buyer,co.actor_user_id,pack.actor_user_id,p.independent_reviewer_id)
 OR (p.operation='RETURN_RECEIVED' AND actor<>member.user_id) OR NOT marketplace.lock_city_commercial_franchise_current(partner,loc)
 THEN RAISE EXCEPTION 'home_recovery_independent_return_receiver_required' USING ERRCODE='42501'; END IF;
 END IF;
 SELECT * INTO prior FROM marketplace.city_commercial_home_recovery_events WHERE order_id=h.order_id AND operation=p.operation;
 IF FOUND THEN
 IF (prior.packet_id,prior.request_id,prior.actor_id) IS DISTINCT FROM(p_packet,p_request,actor) THEN RAISE EXCEPTION 'home_recovery_conflicting_replay' USING ERRCODE='22023'; END IF;
 RETURN jsonb_build_object('order_id',h.order_id,'operation',p.operation,'test_only',true,'replayed',true,'stock_held',true,'fee_created',false,'delivery_completed',false,'cash_posted',false);
 END IF;
 IF p.reviewed_at>clock_timestamp() OR p.expires_at<=clock_timestamp() OR EXISTS(SELECT 1 FROM marketplace.city_commercial_home_recovery_packet_revocations WHERE packet_id=p.id)
 OR o.order_status<>'PACKED' OR EXISTS(SELECT 1 FROM marketplace.city_commercial_home_handovers WHERE order_id=h.order_id)
 OR NOT EXISTS(SELECT 1 FROM marketplace.partner_assignments WHERE id=custody.assignment_id AND order_id=h.order_id AND partner_profile_id=h.delivery_partner_id AND assignment_type='DELIVERY' AND assignment_status='IN_PROGRESS')
 OR NOT EXISTS(SELECT 1 FROM marketplace.stock_reservations WHERE id=h.stock_reservation_id AND released_at IS NULL AND consumed_at IS NULL)
 THEN RAISE EXCEPTION 'home_recovery_current_packet_required' USING ERRCODE='55000'; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=p.independent_reviewer_id AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL AND granted_at<=p.reviewed_at FOR SHARE;
 IF NOT FOUND OR EXISTS(SELECT 1 FROM marketplace.organisation_members WHERE user_id=p.independent_reviewer_id AND organisation_id IN(h.seller_org_id,co.organisation_id,loc_org) AND membership_status='ACTIVE')
 THEN RAISE EXCEPTION 'home_recovery_independent_review_required' USING ERRCODE='42501'; END IF;
 IF p.operation='FAILED_ATTEMPT' AND p.reason='PROOF_EXPIRED' AND h.eligible_until>p.observed_at AND EXISTS(SELECT 1 FROM marketplace.fulfilment_slot_capacity WHERE id=h.slot_id AND closes_at>p.observed_at) THEN
 RAISE EXCEPTION 'home_recovery_proof_not_expired' USING ERRCODE='55000'; END IF;
 IF p.operation IN('RETURN_OFFER','RETURN_RECEIVED') THEN
 SELECT * INTO failed FROM marketplace.city_commercial_home_recovery_events WHERE order_id=h.order_id AND operation='FAILED_ATTEMPT' FOR SHARE;
 IF NOT FOUND OR p.observed_at<failed.applied_at THEN RAISE EXCEPTION 'home_recovery_failure_predecessor_required' USING ERRCODE='55000'; END IF;
 IF p.operation='RETURN_RECEIVED' THEN
 SELECT q.* INTO offer FROM marketplace.city_commercial_home_recovery_events ev JOIN marketplace.city_commercial_home_recovery_packets q ON q.id=ev.packet_id WHERE ev.order_id=h.order_id AND ev.operation='RETURN_OFFER' AND ev.applied_at<=p.observed_at FOR SHARE OF ev,q;
 IF NOT FOUND OR (offer.return_location_id,offer.receiver_member_id,offer.quantity,offer.seal_sha256) IS DISTINCT FROM(p.return_location_id,p.receiver_member_id,p.quantity,p.seal_sha256)
 OR EXISTS(SELECT 1 FROM marketplace.city_commercial_home_recovery_packet_revocations WHERE packet_id=offer.id)
 THEN RAISE EXCEPTION 'home_recovery_return_offer_required' USING ERRCODE='55000'; END IF;
 END IF;
 END IF;
 INSERT INTO marketplace.city_commercial_home_recovery_events(packet_id,order_id,operation,request_id,actor_id) VALUES(p.id,h.order_id,p.operation,p_request,actor);
 INSERT INTO marketplace.order_events(order_id,previous_status,next_status,actor_user_id,event_note) VALUES(h.order_id,'PACKED','PACKED',actor,'COMMERCIAL_HOME_TEST_'||p.operation);
 RETURN jsonb_build_object('order_id',h.order_id,'operation',p.operation,'test_only',true,'replayed',false,'stock_held',true,'fee_created',false,'delivery_completed',false,'cash_posted',false);
END $$;
-- Failure makes successful handover unavailable, including raw direct RPC;
-- no expiry or retry silently reactivates it. Physical return does not restock.
CREATE FUNCTION marketplace.guard_city_commercial_home_failed_handover() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
BEGIN
 PERFORM 1 FROM marketplace.orders WHERE id=NEW.order_id FOR UPDATE;
 IF EXISTS(SELECT 1 FROM marketplace.city_commercial_home_recovery_events WHERE order_id=NEW.order_id AND operation='FAILED_ATTEMPT') THEN RAISE EXCEPTION 'home_failed_attempt_recovery_required' USING ERRCODE='55000'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER home_failed_attempt_handover_guard BEFORE INSERT ON marketplace.city_commercial_home_handovers FOR EACH ROW EXECUTE FUNCTION marketplace.guard_city_commercial_home_failed_handover();
-- Minimal dashboard status for owner, assigned courier, exact return receiver
-- and independent Ops. No address, evidence digest, payment details or raw proof.
CREATE FUNCTION marketplace.read_my_city_commercial_home_recovery(p_order uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=marketplace.current_auth_user_id(); h marketplace.city_commercial_home_checkout_orders; phase text;
BEGIN
 IF actor IS NULL OR NOT marketplace.commercial_payment_mode_matches_database('test') THEN RETURN NULL; END IF;
 SELECT * INTO h FROM marketplace.city_commercial_home_checkout_orders WHERE order_id=p_order AND mode='test' FOR SHARE;
 IF NOT FOUND OR NOT (EXISTS(SELECT 1 FROM marketplace.customer_profiles WHERE id=h.customer_profile_id AND user_id=actor)
 OR EXISTS(SELECT 1 FROM marketplace.city_commercial_home_courier_receipts WHERE order_id=p_order AND actor_user_id=actor)
 OR EXISTS(SELECT 1 FROM marketplace.city_commercial_home_recovery_packets q JOIN marketplace.organisation_members m ON m.id=q.receiver_member_id WHERE q.order_id=p_order AND m.user_id=actor AND m.membership_status='ACTIVE' AND (EXISTS(SELECT 1 FROM marketplace.city_commercial_home_recovery_events ev WHERE ev.packet_id=q.id) OR (q.expires_at>clock_timestamp() AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_home_recovery_packet_revocations v WHERE v.packet_id=q.id))))
 OR EXISTS(SELECT 1 FROM marketplace.city_commercial_home_recovery_packets q JOIN marketplace.platform_roles r ON r.user_id=q.independent_reviewer_id WHERE q.order_id=p_order AND q.independent_reviewer_id=actor AND r.platform_role='OPERATIONS_ADMIN' AND r.revoked_at IS NULL)) THEN RETURN NULL; END IF;
 SELECT CASE WHEN EXISTS(SELECT 1 FROM marketplace.city_commercial_home_recovery_events WHERE order_id=p_order AND operation='RETURN_RECEIVED') THEN 'RETURNED_TO_SOURCE_HELD'
 WHEN EXISTS(SELECT 1 FROM marketplace.city_commercial_home_recovery_events WHERE order_id=p_order AND operation='RETURN_OFFER') THEN 'RETURN_OFFERED_HELD'
 WHEN EXISTS(SELECT 1 FROM marketplace.city_commercial_home_recovery_events WHERE order_id=p_order AND operation='FAILED_ATTEMPT') THEN 'FAILED_HELD' ELSE NULL END INTO phase;
 IF phase IS NULL THEN RETURN NULL; END IF;
 RETURN jsonb_build_object('order_id',p_order,'status',phase,'test_only',true,'stock_held',true,'fee_created',false,'delivery_completed',false,'cash_posted',false,'manual_ops_review_required',true);
END $$;
REVOKE ALL ON FUNCTION marketplace.lock_home_recovery_packet_revocation(),marketplace.apply_my_city_commercial_home_recovery_packet(uuid,uuid,boolean),marketplace.read_my_city_commercial_home_recovery(uuid),marketplace.guard_city_commercial_home_failed_handover() FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.apply_my_city_commercial_home_recovery_packet(uuid,uuid,boolean),marketplace.read_my_city_commercial_home_recovery(uuid) TO authenticated;
CREATE OR REPLACE FUNCTION marketplace.read_my_city_commercial_home_destination(p_order uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=marketplace.current_auth_user_id(); h marketplace.city_commercial_home_checkout_orders; pack marketplace.city_commercial_home_pack_evidence; receipt marketplace.city_commercial_home_courier_receipts; result jsonb;
BEGIN
 PERFORM 1 FROM marketplace.orders WHERE id=p_order AND order_status='PACKED' FOR UPDATE;
 IF NOT FOUND OR EXISTS(SELECT 1 FROM marketplace.city_commercial_home_recovery_events WHERE order_id=p_order AND operation='FAILED_ATTEMPT') THEN RETURN NULL; END IF;
 SELECT * INTO h FROM marketplace.city_commercial_home_checkout_orders WHERE order_id=p_order FOR SHARE;
 SELECT * INTO pack FROM marketplace.city_commercial_home_pack_evidence WHERE order_id=p_order FOR SHARE;
 SELECT * INTO receipt FROM marketplace.city_commercial_home_courier_receipts WHERE order_id=p_order AND actor_user_id=actor FOR SHARE;
 IF NOT FOUND OR NOT marketplace.lock_city_commercial_home_dispatch_authorization(p_order,pack.authorization_id,'COURIER') OR NOT marketplace.commercial_payment_ready_for_fulfilment(p_order) OR NOT EXISTS(SELECT 1 FROM marketplace.partner_assignments WHERE id=receipt.assignment_id AND order_id=p_order AND partner_profile_id=h.delivery_partner_id AND assignment_type='DELIVERY' AND assignment_status='IN_PROGRESS') THEN RETURN NULL; END IF;
 SELECT jsonb_build_object('order_id',p_order,'assignment_id',receipt.assignment_id,'address_review_id',r.id,'district',a.district,'pincode',a.pincode,'private_address_access_required',true,'test_only',true) INTO result FROM marketplace.city_commercial_home_address_reviews r JOIN marketplace.customer_addresses a ON a.id=r.address_id AND a.customer_profile_id=h.customer_profile_id WHERE r.id=h.address_review_id AND r.revoked_at IS NULL AND r.expires_at>clock_timestamp() AND marketplace.city_commercial_home_address_digest(a.id)=r.address_snapshot_sha256 FOR SHARE OF r,a;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION marketplace.read_my_city_commercial_home_destination(uuid) FROM PUBLIC,anonymous;
COMMIT;
