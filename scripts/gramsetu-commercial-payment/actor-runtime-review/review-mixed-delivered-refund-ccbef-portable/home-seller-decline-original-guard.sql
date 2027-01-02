-- Exact original 0180 function for isolated restore before removing test schema.
BEGIN;
DO $$ BEGIN IF current_database()!~'^gramsetu_stock_test_[a-f0-9]{12}$' OR gramsetu_actor_private.reviewed_actor_wiring() OR gramsetu_ops_private.reviewed_wiring() OR to_regclass('marketplace.home_cod_test_intent_reviews') IS NOT NULL THEN RAISE EXCEPTION 'home_decline_disposable_only' USING ERRCODE='42501';END IF;END$$;
CREATE OR REPLACE FUNCTION marketplace.guard_city_commercial_home_checkout_boundary() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE v_home marketplace.city_commercial_home_checkout_orders;
BEGIN
 IF TG_TABLE_NAME='orders' THEN
 IF EXISTS(SELECT 1 FROM marketplace.city_commercial_home_checkout_orders WHERE order_id=OLD.id) AND NEW.order_status IS DISTINCT FROM OLD.order_status AND NOT ((OLD.order_status,NEW.order_status)=('ORDER_CREATED','SELLER_ACCEPTED') OR (OLD.order_status,NEW.order_status)=('SELLER_ACCEPTED','PAYMENT_PENDING') OR (NEW.order_status='CANCELLED' AND EXISTS(SELECT 1 FROM marketplace.city_commercial_home_unpaid_cancellations WHERE order_id=OLD.id)) OR ((OLD.order_status,NEW.order_status)=('PAYMENT_PENDING','PACKED') AND EXISTS(SELECT 1 FROM marketplace.city_commercial_home_pack_evidence WHERE order_id=OLD.id)) OR ((OLD.order_status,NEW.order_status)=('PACKED','DELIVERED') AND EXISTS(SELECT 1 FROM marketplace.city_commercial_home_handovers WHERE order_id=OLD.id)) OR ((OLD.order_status,NEW.order_status)=('DELIVERED','RETURN_REQUESTED') AND EXISTS(SELECT 1 FROM marketplace.city_commercial_home_return_requests r WHERE r.order_id=OLD.id))) THEN RAISE EXCEPTION 'home_dispatch_release_required' USING ERRCODE='55000'; END IF;
 ELSIF TG_TABLE_NAME='stock_reservations' THEN
 IF EXISTS(SELECT 1 FROM marketplace.city_commercial_home_checkout_orders h WHERE h.stock_reservation_id=OLD.id AND ((OLD.consumed_at IS DISTINCT FROM NEW.consumed_at AND NOT (OLD.consumed_at IS NULL AND NEW.consumed_at IS NOT NULL AND EXISTS(SELECT 1 FROM marketplace.city_commercial_home_handovers WHERE order_id=h.order_id AND handed_over_at=NEW.consumed_at))) OR (OLD.released_at IS DISTINCT FROM NEW.released_at AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_home_unpaid_cancellations WHERE order_id=h.order_id)))) THEN RAISE EXCEPTION 'home_dispatch_release_required' USING ERRCODE='55000'; END IF;
 ELSIF TG_TABLE_NAME='fulfilment_slot_holds' THEN
 IF OLD.released_at IS DISTINCT FROM NEW.released_at AND EXISTS(SELECT 1 FROM marketplace.city_commercial_home_checkout_orders h WHERE h.stock_reservation_id=OLD.stock_reservation_id AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_home_unpaid_cancellations WHERE order_id=h.order_id)) THEN RAISE EXCEPTION 'home_slot_release_requires_review' USING ERRCODE='55000'; END IF;
 ELSIF TG_TABLE_NAME='partner_assignments' THEN
 IF TG_OP='INSERT' AND NEW.assignment_type='COLLECTION' AND EXISTS(SELECT 1 FROM marketplace.city_commercial_home_checkout_orders WHERE order_id=NEW.order_id) THEN
 IF NEW.assignment_status<>'COMPLETED' OR NEW.completed_at IS NULL OR NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_home_return_attestations a JOIN marketplace.city_commercial_home_return_requests r ON r.return_id=a.return_id
 JOIN marketplace.city_commercial_home_checkout_orders h ON h.order_id=r.order_id JOIN marketplace.city_commercial_offer_scopes scope ON scope.id=h.source_offer_scope_id JOIN marketplace.partner_pickup_site_approvals pk ON pk.id=scope.pickup_approval_id
 WHERE a.assignment_id=NEW.id AND h.order_id=NEW.order_id AND pk.pickup_partner_id=NEW.partner_profile_id AND a.received_at<=NEW.completed_at)
 THEN RAISE EXCEPTION 'home_return_collection_evidence_required' USING ERRCODE='55000';END IF;RETURN NEW;
 END IF;
 IF TG_OP='DELETE' THEN IF EXISTS(SELECT 1 FROM marketplace.city_commercial_home_checkout_orders WHERE order_id=OLD.order_id) THEN RAISE EXCEPTION 'home_assignment_immutable' USING ERRCODE='55000'; END IF; RETURN OLD; END IF;
 IF TG_OP='UPDATE' AND EXISTS(SELECT 1 FROM marketplace.city_commercial_home_checkout_orders WHERE order_id=OLD.order_id) AND (OLD.id,OLD.order_id,OLD.partner_profile_id,OLD.assignment_type) IS DISTINCT FROM (NEW.id,NEW.order_id,NEW.partner_profile_id,NEW.assignment_type) THEN RAISE EXCEPTION 'home_assignment_immutable' USING ERRCODE='55000'; END IF;
 SELECT * INTO v_home FROM marketplace.city_commercial_home_checkout_orders WHERE order_id=NEW.order_id;
 IF FOUND THEN
 IF NEW.partner_profile_id<>v_home.delivery_partner_id OR NEW.assignment_type<>'DELIVERY' OR NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_home_courier_receipts WHERE order_id=v_home.order_id AND assignment_id=NEW.id) OR (TG_OP='INSERT' AND NEW.assignment_status<>'IN_PROGRESS') OR (TG_OP='UPDATE' AND (OLD.order_id,OLD.partner_profile_id,OLD.assignment_type,OLD.id) IS DISTINCT FROM (NEW.order_id,NEW.partner_profile_id,NEW.assignment_type,NEW.id)) OR (TG_OP='UPDATE' AND NEW.assignment_status IS DISTINCT FROM OLD.assignment_status AND NOT (OLD.assignment_status='IN_PROGRESS' AND NEW.assignment_status='COMPLETED' AND EXISTS(SELECT 1 FROM marketplace.city_commercial_home_handovers WHERE order_id=v_home.order_id AND handed_over_at=NEW.completed_at))) THEN RAISE EXCEPTION 'home_dispatch_release_required' USING ERRCODE='55000'; END IF;
 END IF;
 ELSIF TG_TABLE_NAME='payments' THEN
 IF EXISTS(SELECT 1 FROM marketplace.city_commercial_home_checkout_orders WHERE order_id=NEW.order_id) AND (NEW.payment_provider<>'RAZORPAY' OR NEW.currency<>'INR' OR NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_home_gateway_context(NEW.order_id) c WHERE c.amount_minor=NEW.amount*100) OR (TG_OP='INSERT' AND (NEW.payment_status<>'PENDING' OR NOT marketplace.city_commercial_home_order_payment_eligible(NEW.order_id)))) THEN RAISE EXCEPTION 'home_payment_scope_required' USING ERRCODE='55000'; END IF;
 END IF;
 RETURN NEW;
END $$;
COMMIT;
