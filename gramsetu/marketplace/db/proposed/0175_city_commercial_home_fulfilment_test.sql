-- Controlled test home packing/custody/delivery: exact canonical 0172 order,
-- 0174 provider capture readiness, no promotion of 0171 reservations or live sale.
BEGIN;
CREATE TABLE marketplace.city_commercial_home_dispatch_authorizations(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), contract_id uuid NOT NULL REFERENCES marketplace.city_commercial_home_contracts(id),
 seller_member_id uuid NOT NULL REFERENCES marketplace.organisation_members(id), courier_admission_id uuid NOT NULL REFERENCES marketplace.city_commercial_delivery_admissions(id),
 verifier_id uuid NOT NULL REFERENCES neon_auth."user"(id), ops_id uuid NOT NULL REFERENCES neon_auth."user"(id), custody_policy_sha256 text NOT NULL CHECK(custody_policy_sha256~'^[0-9a-f]{64}$'),
 approved_at timestamptz NOT NULL CHECK(isfinite(approved_at)), valid_until timestamptz NOT NULL CHECK(isfinite(valid_until)), enabled boolean NOT NULL DEFAULT false, revoked_at timestamptz,
 CHECK(verifier_id<>ops_id AND approved_at<valid_until), CHECK(revoked_at IS NULL OR NOT enabled), UNIQUE(contract_id,seller_member_id,courier_admission_id)
);
CREATE TABLE marketplace.city_commercial_home_pack_evidence(
 order_id uuid PRIMARY KEY REFERENCES marketplace.city_commercial_home_checkout_orders(order_id), authorization_id uuid NOT NULL REFERENCES marketplace.city_commercial_home_dispatch_authorizations(id), actor_user_id uuid NOT NULL REFERENCES neon_auth."user"(id), request_id uuid NOT NULL UNIQUE, stock_reservation_id uuid NOT NULL UNIQUE REFERENCES marketplace.stock_reservations(id), quantity integer NOT NULL CHECK(quantity BETWEEN 1 AND 100), seal_sha256 text NOT NULL CHECK(seal_sha256~'^[0-9a-f]{64}$'), evidence_sha256 text NOT NULL CHECK(evidence_sha256~'^[0-9a-f]{64}$'), packed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE marketplace.city_commercial_home_dispatch_offers(
 order_id uuid PRIMARY KEY REFERENCES marketplace.city_commercial_home_pack_evidence(order_id), actor_user_id uuid NOT NULL REFERENCES neon_auth."user"(id), request_id uuid NOT NULL UNIQUE, evidence_sha256 text NOT NULL CHECK(evidence_sha256~'^[0-9a-f]{64}$'), dispatched_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE marketplace.city_commercial_home_courier_receipts(
 order_id uuid PRIMARY KEY REFERENCES marketplace.city_commercial_home_dispatch_offers(order_id), actor_user_id uuid NOT NULL REFERENCES neon_auth."user"(id), request_id uuid NOT NULL UNIQUE, assignment_id uuid NOT NULL UNIQUE REFERENCES marketplace.partner_assignments(id) DEFERRABLE INITIALLY DEFERRED, quantity integer NOT NULL CHECK(quantity BETWEEN 1 AND 100), seal_sha256 text NOT NULL CHECK(seal_sha256~'^[0-9a-f]{64}$'), evidence_sha256 text NOT NULL CHECK(evidence_sha256~'^[0-9a-f]{64}$'), received_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE marketplace.city_commercial_home_handovers(
 order_id uuid PRIMARY KEY REFERENCES marketplace.city_commercial_home_courier_receipts(order_id), actor_user_id uuid NOT NULL REFERENCES neon_auth."user"(id), request_id uuid NOT NULL UNIQUE, stock_reservation_id uuid NOT NULL UNIQUE REFERENCES marketplace.stock_reservations(id), address_review_id uuid NOT NULL REFERENCES marketplace.city_commercial_home_address_reviews(id), evidence_sha256 text NOT NULL CHECK(evidence_sha256~'^[0-9a-f]{64}$'), handed_over_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
DO $$ DECLARE t text;BEGIN
 FOREACH t IN ARRAY ARRAY['city_commercial_home_dispatch_authorizations','city_commercial_home_pack_evidence','city_commercial_home_dispatch_offers','city_commercial_home_courier_receipts','city_commercial_home_handovers'] LOOP
 EXECUTE format('ALTER TABLE marketplace.%I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('REVOKE ALL ON marketplace.%I FROM PUBLIC,anonymous,authenticated',t);
 IF t<>'city_commercial_home_dispatch_authorizations' THEN EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.%I FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite()',t||'_immutable',t); END IF;
 END LOOP;
END $$;
CREATE TRIGGER home_dispatch_auth_immutable BEFORE UPDATE OR DELETE ON marketplace.city_commercial_home_dispatch_authorizations FOR EACH ROW EXECUTE FUNCTION marketplace.guard_home_test_bookability();
CREATE TRIGGER home_dispatch_auth_no_truncate BEFORE TRUNCATE ON marketplace.city_commercial_home_dispatch_authorizations FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();
-- Exact reviewed packer and delivery admission, separate legal parties; no
-- current active route/profile is created. Private helper no client grant.
CREATE FUNCTION marketplace.lock_city_commercial_home_dispatch_authorization(p_order uuid,p_authorization uuid,p_role text) RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=marketplace.current_auth_user_id(); h marketplace.city_commercial_home_checkout_orders; g marketplace.city_commercial_home_dispatch_authorizations; c marketplace.city_commercial_home_contracts; member marketplace.organisation_members; courier marketplace.city_commercial_delivery_admissions;
BEGIN
 IF actor IS NULL OR p_role NOT IN('PACK','COURIER') OR current_database()!~'^gramsetu_stock_test_[0-9a-f]{12}$' THEN RETURN false; END IF;
 SELECT * INTO h FROM marketplace.city_commercial_home_checkout_orders WHERE order_id=p_order FOR SHARE;
 SELECT * INTO g FROM marketplace.city_commercial_home_dispatch_authorizations WHERE id=p_authorization AND contract_id=h.contract_id FOR SHARE;
 IF g.id IS NULL OR NOT g.enabled OR g.revoked_at IS NOT NULL OR g.approved_at>clock_timestamp() OR g.valid_until<=clock_timestamp() OR h.mode<>'test' THEN RETURN false; END IF;
 SELECT * INTO c FROM marketplace.city_commercial_home_contracts WHERE id=h.contract_id FOR SHARE;
 PERFORM 1 FROM marketplace.fulfilment_slot_capacity WHERE id=h.slot_id AND route_id=h.route_id AND opens_at=(h.reviewed_quote->>'opens_at')::timestamptz AND closes_at=(h.reviewed_quote->>'closes_at')::timestamptz FOR SHARE; IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO member FROM marketplace.organisation_members WHERE id=g.seller_member_id AND organisation_id=h.seller_org_id AND membership_status='ACTIVE' AND member_role IN('OWNER','ADMIN','SELLER_OPERATOR','INVENTORY_OPERATOR') FOR SHARE;
 SELECT * INTO courier FROM marketplace.city_commercial_delivery_admissions WHERE id=g.courier_admission_id AND partner_profile_id=h.delivery_partner_id AND organisation_id=c.delivery_org_id FOR SHARE;
 IF member.id IS NULL OR courier.id IS NULL OR member.user_id=courier.actor_user_id OR member.user_id IN(g.verifier_id,g.ops_id) OR courier.actor_user_id IN(g.verifier_id,g.ops_id) OR NOT marketplace.lock_city_commercial_seller_current(h.seller_org_id) OR NOT marketplace.lock_city_commercial_delivery_admission_current(courier.id) OR EXISTS(SELECT 1 FROM marketplace.customer_profiles WHERE id=h.customer_profile_id AND user_id IN(member.user_id,courier.actor_user_id,g.verifier_id,g.ops_id)) OR EXISTS(SELECT 1 FROM marketplace.organisation_members WHERE user_id IN(g.verifier_id,g.ops_id) AND organisation_id IN(h.seller_org_id,c.delivery_org_id) AND membership_status='ACTIVE') THEN RETURN false; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=g.verifier_id AND platform_role='VERIFIER' AND revoked_at IS NULL FOR SHARE; IF NOT FOUND THEN RETURN false; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=g.ops_id AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL FOR SHARE; IF NOT FOUND THEN RETURN false; END IF;
 RETURN (p_role='PACK' AND actor=member.user_id) OR (p_role='COURIER' AND actor=courier.actor_user_id);
END $$;
CREATE FUNCTION marketplace.pack_city_commercial_home(p_order uuid,p_authorization uuid,p_request uuid,p_quantity integer,p_seal text,p_evidence text,p_confirmed boolean) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=marketplace.current_auth_user_id(); o marketplace.orders; h marketplace.city_commercial_home_checkout_orders; prior marketplace.city_commercial_home_pack_evidence;
BEGIN
 IF p_request IS NULL OR p_confirmed IS DISTINCT FROM true OR p_quantity IS NULL OR p_seal IS NULL OR p_seal!~'^[0-9a-f]{64}$' OR p_evidence IS NULL OR p_evidence!~'^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'home_pack_confirmation_required' USING ERRCODE='22023'; END IF;
 SELECT * INTO o FROM marketplace.orders WHERE id=p_order FOR UPDATE;
 SELECT * INTO h FROM marketplace.city_commercial_home_checkout_orders WHERE order_id=p_order FOR SHARE;
 IF NOT FOUND OR NOT marketplace.lock_city_commercial_home_dispatch_authorization(p_order,p_authorization,'PACK') THEN RAISE EXCEPTION 'home_pack_scope_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO prior FROM marketplace.city_commercial_home_pack_evidence WHERE order_id=p_order;
 IF FOUND THEN IF (prior.authorization_id,prior.actor_user_id,prior.request_id,prior.quantity,prior.seal_sha256,prior.evidence_sha256) IS DISTINCT FROM (p_authorization,actor,p_request,p_quantity,p_seal,p_evidence) THEN RAISE EXCEPTION 'home_pack_conflict' USING ERRCODE='22023'; END IF; RETURN p_order; END IF;
 IF o.order_status<>'PAYMENT_PENDING' OR p_quantity<>h.quantity OR NOT marketplace.commercial_payment_ready_for_fulfilment(p_order) THEN RAISE EXCEPTION 'home_pack_paid_proof_required' USING ERRCODE='55000'; END IF;
 INSERT INTO marketplace.city_commercial_home_pack_evidence(order_id,authorization_id,actor_user_id,request_id,stock_reservation_id,quantity,seal_sha256,evidence_sha256) VALUES(p_order,p_authorization,actor,p_request,h.stock_reservation_id,p_quantity,p_seal,p_evidence);
 UPDATE marketplace.orders SET order_status='PACKED',updated_at=clock_timestamp() WHERE id=p_order;
 INSERT INTO marketplace.order_events(order_id,previous_status,next_status,actor_user_id,event_note) VALUES(p_order,'PAYMENT_PENDING','PACKED',actor,'COMMERCIAL_HOME_PACKED');
 RETURN p_order;
END $$;
CREATE FUNCTION marketplace.offer_city_commercial_home_dispatch(p_order uuid,p_request uuid,p_evidence text,p_confirmed boolean) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=marketplace.current_auth_user_id(); o marketplace.orders; pack marketplace.city_commercial_home_pack_evidence; prior marketplace.city_commercial_home_dispatch_offers;
BEGIN
 IF p_request IS NULL OR p_evidence IS NULL OR p_evidence!~'^[0-9a-f]{64}$' OR p_confirmed IS DISTINCT FROM true THEN RAISE EXCEPTION 'home_dispatch_confirmation_required' USING ERRCODE='22023'; END IF;
 SELECT * INTO o FROM marketplace.orders WHERE id=p_order FOR UPDATE;
 SELECT * INTO pack FROM marketplace.city_commercial_home_pack_evidence WHERE order_id=p_order FOR SHARE;
 IF NOT FOUND OR pack.actor_user_id<>actor OR NOT marketplace.lock_city_commercial_home_dispatch_authorization(p_order,pack.authorization_id,'PACK') THEN RAISE EXCEPTION 'home_dispatch_scope_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO prior FROM marketplace.city_commercial_home_dispatch_offers WHERE order_id=p_order;
 IF FOUND THEN IF (prior.actor_user_id,prior.request_id,prior.evidence_sha256) IS DISTINCT FROM (actor,p_request,p_evidence) THEN RAISE EXCEPTION 'home_dispatch_conflict' USING ERRCODE='22023'; END IF; RETURN p_order; END IF;
 IF o.order_status<>'PACKED' OR NOT marketplace.commercial_payment_ready_for_fulfilment(p_order) THEN RAISE EXCEPTION 'home_dispatch_paid_proof_required' USING ERRCODE='55000'; END IF;
 INSERT INTO marketplace.city_commercial_home_dispatch_offers(order_id,actor_user_id,request_id,evidence_sha256) VALUES(p_order,actor,p_request,p_evidence);
 INSERT INTO marketplace.order_events(order_id,previous_status,next_status,actor_user_id,event_note) VALUES(p_order,'PACKED','PACKED',actor,'COMMERCIAL_HOME_CUSTODY_OFFERED');
 RETURN p_order;
END $$;
CREATE FUNCTION marketplace.accept_city_commercial_home_custody(p_order uuid,p_request uuid,p_quantity integer,p_seal text,p_evidence text,p_confirmed boolean) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=marketplace.current_auth_user_id(); o marketplace.orders; h marketplace.city_commercial_home_checkout_orders; pack marketplace.city_commercial_home_pack_evidence; prior marketplace.city_commercial_home_courier_receipts; assignment uuid:=gen_random_uuid();
BEGIN
 IF p_request IS NULL OR p_quantity IS NULL OR p_seal IS NULL OR p_seal!~'^[0-9a-f]{64}$' OR p_evidence IS NULL OR p_evidence!~'^[0-9a-f]{64}$' OR p_confirmed IS DISTINCT FROM true THEN RAISE EXCEPTION 'home_custody_confirmation_required' USING ERRCODE='22023'; END IF;
 SELECT * INTO o FROM marketplace.orders WHERE id=p_order FOR UPDATE;
 SELECT * INTO h FROM marketplace.city_commercial_home_checkout_orders WHERE order_id=p_order FOR SHARE;
 SELECT * INTO pack FROM marketplace.city_commercial_home_pack_evidence WHERE order_id=p_order FOR SHARE;
 IF NOT FOUND OR pack.actor_user_id=actor OR NOT marketplace.lock_city_commercial_home_dispatch_authorization(p_order,pack.authorization_id,'COURIER') THEN RAISE EXCEPTION 'home_custody_scope_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO prior FROM marketplace.city_commercial_home_courier_receipts WHERE order_id=p_order;
 IF FOUND THEN IF (prior.actor_user_id,prior.request_id,prior.quantity,prior.seal_sha256,prior.evidence_sha256) IS DISTINCT FROM (actor,p_request,p_quantity,p_seal,p_evidence) THEN RAISE EXCEPTION 'home_custody_conflict' USING ERRCODE='22023'; END IF; RETURN prior.assignment_id; END IF;
 IF o.order_status<>'PACKED' OR p_quantity<>pack.quantity OR p_seal<>pack.seal_sha256 OR NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_home_dispatch_offers WHERE order_id=p_order AND actor_user_id<>actor) OR NOT marketplace.commercial_payment_ready_for_fulfilment(p_order) THEN RAISE EXCEPTION 'home_custody_not_ready_or_discrepant' USING ERRCODE='55000'; END IF;
 INSERT INTO marketplace.city_commercial_home_courier_receipts(order_id,actor_user_id,request_id,assignment_id,quantity,seal_sha256,evidence_sha256) VALUES(p_order,actor,p_request,assignment,p_quantity,p_seal,p_evidence);
 INSERT INTO marketplace.partner_assignments(id,partner_profile_id,order_id,assignment_type,assignment_status) VALUES(assignment,h.delivery_partner_id,p_order,'DELIVERY','IN_PROGRESS');
 INSERT INTO marketplace.order_events(order_id,previous_status,next_status,actor_user_id,event_note) VALUES(p_order,'PACKED','PACKED',actor,'COMMERCIAL_HOME_COURIER_CUSTODY_ACCEPTED');
 RETURN assignment;
END $$;
-- Courier-only minimal destination read: no customer name/phone/address line,
-- ciphertext, secret/hash or evidence-storage reference is disclosed to app.
CREATE FUNCTION marketplace.read_my_city_commercial_home_destination(p_order uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=marketplace.current_auth_user_id(); h marketplace.city_commercial_home_checkout_orders; pack marketplace.city_commercial_home_pack_evidence; receipt marketplace.city_commercial_home_courier_receipts; result jsonb;
BEGIN
 PERFORM 1 FROM marketplace.orders WHERE id=p_order AND order_status='PACKED' FOR UPDATE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT * INTO h FROM marketplace.city_commercial_home_checkout_orders WHERE order_id=p_order FOR SHARE;
 SELECT * INTO pack FROM marketplace.city_commercial_home_pack_evidence WHERE order_id=p_order FOR SHARE;
 SELECT * INTO receipt FROM marketplace.city_commercial_home_courier_receipts WHERE order_id=p_order AND actor_user_id=actor FOR SHARE;
 IF NOT FOUND OR NOT marketplace.lock_city_commercial_home_dispatch_authorization(p_order,pack.authorization_id,'COURIER') OR NOT marketplace.commercial_payment_ready_for_fulfilment(p_order) OR NOT EXISTS(SELECT 1 FROM marketplace.partner_assignments WHERE id=receipt.assignment_id AND order_id=p_order AND partner_profile_id=h.delivery_partner_id AND assignment_type='DELIVERY' AND assignment_status='IN_PROGRESS') THEN RETURN NULL; END IF;
 SELECT jsonb_build_object('order_id',p_order,'assignment_id',receipt.assignment_id,'address_review_id',r.id,'district',a.district,'pincode',a.pincode,'private_address_access_required',true,'test_only',true) INTO result FROM marketplace.city_commercial_home_address_reviews r JOIN marketplace.customer_addresses a ON a.id=r.address_id AND a.customer_profile_id=h.customer_profile_id WHERE r.id=h.address_review_id AND r.revoked_at IS NULL AND r.expires_at>clock_timestamp() AND marketplace.city_commercial_home_address_digest(a.id)=r.address_snapshot_sha256 FOR SHARE OF r,a;
 RETURN result;
END $$;
CREATE FUNCTION marketplace.handover_city_commercial_home(p_order uuid,p_request uuid,p_raw_proof text,p_destination_review uuid,p_evidence text,p_confirmed boolean) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=marketplace.current_auth_user_id(); o marketplace.orders; h marketplace.city_commercial_home_checkout_orders; pack marketplace.city_commercial_home_pack_evidence; receipt marketplace.city_commercial_home_courier_receipts; prior marketplace.city_commercial_home_handovers; observed timestamptz;
BEGIN
 IF p_request IS NULL OR p_raw_proof IS NULL OR p_raw_proof!~'^[0-9a-f]{64}$' OR p_destination_review IS NULL OR p_evidence IS NULL OR p_evidence!~'^[0-9a-f]{64}$' OR p_confirmed IS DISTINCT FROM true THEN RAISE EXCEPTION 'home_handover_confirmation_required' USING ERRCODE='22023'; END IF;
 SELECT * INTO o FROM marketplace.orders WHERE id=p_order FOR UPDATE;
 SELECT * INTO h FROM marketplace.city_commercial_home_checkout_orders WHERE order_id=p_order FOR SHARE;
 SELECT * INTO pack FROM marketplace.city_commercial_home_pack_evidence WHERE order_id=p_order FOR SHARE;
 SELECT * INTO receipt FROM marketplace.city_commercial_home_courier_receipts WHERE order_id=p_order AND actor_user_id=actor FOR SHARE;
 IF NOT FOUND OR NOT marketplace.lock_city_commercial_home_dispatch_authorization(p_order,pack.authorization_id,'COURIER') THEN RAISE EXCEPTION 'home_handover_scope_required' USING ERRCODE='42501'; END IF;
 IF encode(sha256(convert_to(p_raw_proof,'UTF8')),'hex')<>h.proof_sha256 OR p_destination_review<>h.address_review_id THEN RAISE EXCEPTION 'home_handover_proof_mismatch' USING ERRCODE='42501'; END IF;
 SELECT * INTO prior FROM marketplace.city_commercial_home_handovers WHERE order_id=p_order;
 IF FOUND THEN IF (prior.actor_user_id,prior.request_id,prior.address_review_id,prior.evidence_sha256) IS DISTINCT FROM (actor,p_request,p_destination_review,p_evidence) THEN RAISE EXCEPTION 'home_handover_conflict' USING ERRCODE='22023'; END IF; IF o.order_status<>'DELIVERED' THEN RAISE EXCEPTION 'home_handover_inconsistent' USING ERRCODE='55000'; END IF; RETURN p_order; END IF;
 IF o.order_status<>'PACKED' OR NOT marketplace.commercial_payment_ready_for_fulfilment(p_order) OR marketplace.read_my_city_commercial_home_destination(p_order) IS NULL THEN RAISE EXCEPTION 'home_handover_paid_destination_required' USING ERRCODE='55000'; END IF;
 observed:=clock_timestamp();
 PERFORM 1 FROM marketplace.fulfilment_slot_capacity WHERE id=h.slot_id AND opens_at<=observed AND closes_at>observed FOR SHARE;
 IF NOT FOUND OR h.eligible_until<=observed THEN RAISE EXCEPTION 'home_handover_slot_unavailable' USING ERRCODE='55000'; END IF;
 INSERT INTO marketplace.city_commercial_home_handovers(order_id,actor_user_id,request_id,stock_reservation_id,address_review_id,evidence_sha256,handed_over_at) VALUES(p_order,actor,p_request,h.stock_reservation_id,p_destination_review,p_evidence,observed);
 UPDATE marketplace.stock_reservations SET consumed_at=observed WHERE id=h.stock_reservation_id AND released_at IS NULL AND consumed_at IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'home_handover_stock_changed' USING ERRCODE='55000'; END IF;
 -- Converts canonical hold to physical dispatch. No return to available stock,
 -- and slot quantity remains spent (completed delivery consumed its capacity).
 INSERT INTO marketplace.inventory_movements(inventory_lot_id,movement_type,quantity_delta,reference_type,reference_id,actor_user_id) VALUES(h.lot_id,'RELEASE',h.quantity,'STOCK_RESERVATION',h.stock_reservation_id,actor),(h.lot_id,'DISPATCH',-h.quantity,'ORDER_LINE',h.order_line_id,actor);
 UPDATE marketplace.partner_assignments SET assignment_status='COMPLETED',completed_at=observed WHERE id=receipt.assignment_id AND order_id=p_order AND partner_profile_id=h.delivery_partner_id AND assignment_status='IN_PROGRESS';
 IF NOT FOUND THEN RAISE EXCEPTION 'home_handover_assignment_changed' USING ERRCODE='55000'; END IF;
 UPDATE marketplace.orders SET order_status='DELIVERED',updated_at=observed WHERE id=p_order;
 INSERT INTO marketplace.order_events(order_id,previous_status,next_status,actor_user_id,event_note) VALUES(p_order,'PACKED','DELIVERED',actor,'COMMERCIAL_HOME_DELIVERED');
 RETURN p_order;
END $$;
-- Replace only the exact 0172 guard. Every newly permitted transition requires
-- immutable home evidence first; existing cancellation/payment safety retained.
CREATE OR REPLACE FUNCTION marketplace.guard_city_commercial_home_checkout_boundary() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE v_home marketplace.city_commercial_home_checkout_orders;
BEGIN
 IF TG_TABLE_NAME='orders' THEN
 IF EXISTS(SELECT 1 FROM marketplace.city_commercial_home_checkout_orders WHERE order_id=OLD.id) AND NEW.order_status IS DISTINCT FROM OLD.order_status AND NOT ((OLD.order_status,NEW.order_status)=('ORDER_CREATED','SELLER_ACCEPTED') OR (OLD.order_status,NEW.order_status)=('SELLER_ACCEPTED','PAYMENT_PENDING') OR (NEW.order_status='CANCELLED' AND EXISTS(SELECT 1 FROM marketplace.city_commercial_home_unpaid_cancellations WHERE order_id=OLD.id)) OR ((OLD.order_status,NEW.order_status)=('PAYMENT_PENDING','PACKED') AND EXISTS(SELECT 1 FROM marketplace.city_commercial_home_pack_evidence WHERE order_id=OLD.id)) OR ((OLD.order_status,NEW.order_status)=('PACKED','DELIVERED') AND EXISTS(SELECT 1 FROM marketplace.city_commercial_home_handovers WHERE order_id=OLD.id))) THEN RAISE EXCEPTION 'home_dispatch_release_required' USING ERRCODE='55000'; END IF;
 ELSIF TG_TABLE_NAME='stock_reservations' THEN
 IF EXISTS(SELECT 1 FROM marketplace.city_commercial_home_checkout_orders h WHERE h.stock_reservation_id=OLD.id AND ((OLD.consumed_at IS DISTINCT FROM NEW.consumed_at AND NOT (OLD.consumed_at IS NULL AND NEW.consumed_at IS NOT NULL AND EXISTS(SELECT 1 FROM marketplace.city_commercial_home_handovers WHERE order_id=h.order_id AND handed_over_at=NEW.consumed_at))) OR (OLD.released_at IS DISTINCT FROM NEW.released_at AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_home_unpaid_cancellations WHERE order_id=h.order_id)))) THEN RAISE EXCEPTION 'home_dispatch_release_required' USING ERRCODE='55000'; END IF;
 ELSIF TG_TABLE_NAME='fulfilment_slot_holds' THEN
 IF OLD.released_at IS DISTINCT FROM NEW.released_at AND EXISTS(SELECT 1 FROM marketplace.city_commercial_home_checkout_orders h WHERE h.stock_reservation_id=OLD.stock_reservation_id AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_home_unpaid_cancellations WHERE order_id=h.order_id)) THEN RAISE EXCEPTION 'home_slot_release_requires_review' USING ERRCODE='55000'; END IF;
 ELSIF TG_TABLE_NAME='partner_assignments' THEN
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
CREATE TRIGGER commercial_home_assignment_no_delete BEFORE DELETE ON marketplace.partner_assignments FOR EACH ROW EXECUTE FUNCTION marketplace.guard_city_commercial_home_checkout_boundary();
REVOKE ALL ON FUNCTION marketplace.lock_city_commercial_home_dispatch_authorization(uuid,uuid,text),marketplace.pack_city_commercial_home(uuid,uuid,uuid,integer,text,text,boolean),marketplace.offer_city_commercial_home_dispatch(uuid,uuid,text,boolean),marketplace.accept_city_commercial_home_custody(uuid,uuid,integer,text,text,boolean),marketplace.read_my_city_commercial_home_destination(uuid),marketplace.handover_city_commercial_home(uuid,uuid,text,uuid,text,boolean) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.pack_city_commercial_home(uuid,uuid,uuid,integer,text,text,boolean),marketplace.offer_city_commercial_home_dispatch(uuid,uuid,text,boolean),marketplace.accept_city_commercial_home_custody(uuid,uuid,integer,text,text,boolean),marketplace.read_my_city_commercial_home_destination(uuid),marketplace.handover_city_commercial_home(uuid,uuid,text,uuid,text,boolean) TO authenticated;
COMMIT;
