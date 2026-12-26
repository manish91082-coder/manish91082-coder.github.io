-- 0180: test-only home-delivered return-to-approved-center and canonical
-- refund. No real doorstep collection, live provider call, payout or synthetic pickup.
BEGIN;
CREATE TABLE marketplace.city_commercial_home_return_policies(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),contract_id uuid NOT NULL UNIQUE REFERENCES marketplace.city_commercial_home_contracts(id),
 home_terms_sha256 text NOT NULL CHECK(home_terms_sha256~'^[a-f0-9]{64}$'),
 general_days integer NOT NULL CHECK(general_days BETWEEN 3 AND 365),wrong_damaged_days integer NOT NULL CHECK(wrong_damaged_days BETWEEN 7 AND 365),
 collection_fee_minor bigint NOT NULL CHECK(collection_fee_minor=0),delivery_fee_refund_rule text NOT NULL CHECK(delivery_fee_refund_rule IN('NONE','ON_FULL_ORDER_RETURN','REVIEW_REQUIRED')),
 approval_sha256 text NOT NULL CHECK(approval_sha256~'^[a-f0-9]{64}$'),verified_by uuid NOT NULL REFERENCES neon_auth."user"(id),approved_by uuid NOT NULL REFERENCES neon_auth."user"(id),
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),valid_until timestamptz NOT NULL CHECK(isfinite(valid_until)),
 CHECK(verified_by<>approved_by AND valid_until>recorded_at)
);
CREATE TABLE marketplace.city_commercial_home_return_staff(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),policy_id uuid NOT NULL REFERENCES marketplace.city_commercial_home_return_policies(id),
 member_id uuid NOT NULL REFERENCES marketplace.organisation_members(id),operation text NOT NULL CHECK(operation IN('REVIEW','RECEIVE')),
 approval_sha256 text NOT NULL CHECK(approval_sha256~'^[a-f0-9]{64}$'),approved_at timestamptz NOT NULL DEFAULT clock_timestamp(),valid_until timestamptz NOT NULL CHECK(isfinite(valid_until)),
 revoked_at timestamptz,CHECK(valid_until>approved_at),CHECK(revoked_at IS NULL OR revoked_at>=approved_at)
);
CREATE UNIQUE INDEX commercial_home_return_staff_current ON marketplace.city_commercial_home_return_staff(policy_id,member_id,operation) WHERE revoked_at IS NULL;
CREATE TABLE marketplace.city_commercial_home_return_requests(
 return_id uuid PRIMARY KEY REFERENCES marketplace.returns(id) DEFERRABLE INITIALLY DEFERRED,
 order_id uuid NOT NULL UNIQUE REFERENCES marketplace.city_commercial_home_checkout_orders(order_id),
 policy_id uuid NOT NULL REFERENCES marketplace.city_commercial_home_return_policies(id),
 quantity integer NOT NULL CHECK(quantity BETWEEN 1 AND 100),
 reason text NOT NULL CHECK(reason IN('CHANGE_OF_MIND','WRONG_ITEM','DAMAGED')),
 buyer_user_id uuid NOT NULL REFERENCES neon_auth."user"(id),requested_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE marketplace.city_commercial_home_return_reviews(
 return_id uuid PRIMARY KEY REFERENCES marketplace.city_commercial_home_return_requests(return_id),
 reviewer_id uuid NOT NULL REFERENCES neon_auth."user"(id),staff_id uuid NOT NULL REFERENCES marketplace.city_commercial_home_return_staff(id),
 request_id uuid NOT NULL UNIQUE,evidence_sha256 text NOT NULL CHECK(evidence_sha256~'^[a-f0-9]{64}$'),reviewed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE marketplace.city_commercial_home_return_attestations(
 return_id uuid PRIMARY KEY REFERENCES marketplace.city_commercial_home_return_requests(return_id),
 receiver_id uuid NOT NULL REFERENCES neon_auth."user"(id),staff_id uuid NOT NULL REFERENCES marketplace.city_commercial_home_return_staff(id),
 request_id uuid NOT NULL UNIQUE,assignment_id uuid NOT NULL UNIQUE REFERENCES marketplace.partner_assignments(id) DEFERRABLE INITIALLY DEFERRED,
 quantity integer NOT NULL CHECK(quantity BETWEEN 1 AND 100),condition text NOT NULL CHECK(condition IN('INTACT','DAMAGED','WRONG_ITEM','SAFETY_HOLD')),
 evidence_sha256 text NOT NULL CHECK(evidence_sha256~'^[a-f0-9]{64}$'),received_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE marketplace.city_commercial_home_refund_reviews(
 return_id uuid NOT NULL REFERENCES marketplace.city_commercial_home_return_requests(return_id),
 review_role text NOT NULL CHECK(review_role IN('FINANCE','OPERATIONS_ADMIN')),reviewer_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 request_id uuid NOT NULL UNIQUE,quote jsonb NOT NULL CHECK(jsonb_typeof(quote)='object'),evidence_sha256 text NOT NULL CHECK(evidence_sha256~'^[a-f0-9]{64}$'),
 reviewed_at timestamptz NOT NULL DEFAULT clock_timestamp(),PRIMARY KEY(return_id,review_role),UNIQUE(return_id,reviewer_id)
);
CREATE TABLE marketplace.city_commercial_home_refund_authorizations(
 return_id uuid PRIMARY KEY REFERENCES marketplace.city_commercial_home_return_requests(return_id),refund_id uuid NOT NULL UNIQUE REFERENCES marketplace.refunds(id) DEFERRABLE INITIALLY DEFERRED,
 quote jsonb NOT NULL CHECK(jsonb_typeof(quote)='object'),authorized_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE marketplace.city_commercial_refund_intents ADD COLUMN home_delivery_fee_minor bigint NOT NULL DEFAULT 0 CHECK(home_delivery_fee_minor>=0 AND home_delivery_fee_minor<=amount_minor);
DO $$ DECLARE n text;BEGIN
 FOREACH n IN ARRAY ARRAY['city_commercial_home_return_policies','city_commercial_home_return_staff','city_commercial_home_return_requests','city_commercial_home_return_reviews','city_commercial_home_return_attestations','city_commercial_home_refund_reviews','city_commercial_home_refund_authorizations'] LOOP
 EXECUTE format('ALTER TABLE marketplace.%I ENABLE ROW LEVEL SECURITY',n);
 EXECUTE format('REVOKE ALL ON marketplace.%I FROM PUBLIC,anonymous,authenticated',n);
 IF n<>'city_commercial_home_return_staff' THEN EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.%I FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_checkout_rewrite()',n||'_immutable',n); END IF;
 END LOOP;
END $$;
CREATE TRIGGER commercial_home_return_staff_immutable BEFORE UPDATE OR DELETE ON marketplace.city_commercial_home_return_staff FOR EACH ROW EXECUTE FUNCTION marketplace.guard_city_commercial_return_staff_authorization();
CREATE TRIGGER commercial_home_return_staff_no_truncate BEFORE TRUNCATE ON marketplace.city_commercial_home_return_staff FOR EACH STATEMENT EXECUTE FUNCTION marketplace.guard_city_commercial_return_staff_authorization();

CREATE FUNCTION marketplace.guard_city_commercial_home_return_policy() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,marketplace AS $$
DECLARE c marketplace.city_commercial_home_contracts;s marketplace.city_commercial_offer_scopes;
BEGIN
 SELECT * INTO STRICT c FROM marketplace.city_commercial_home_contracts WHERE id=NEW.contract_id FOR SHARE;
 SELECT o.* INTO STRICT s FROM marketplace.city_commercial_home_quote_scopes q JOIN marketplace.city_commercial_offer_scopes o ON o.id=q.source_offer_scope_id WHERE q.id=c.home_scope_id FOR SHARE OF q,o;
 IF c.mode<>'test' OR NOT marketplace.commercial_payment_mode_matches_database('test') OR NEW.home_terms_sha256<>c.home_terms_sha256 OR s.category_class NOT IN('VILLAGE_NONFOOD','MP_ART_HANDLOOM')
 OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=NEW.verified_by AND platform_role='VERIFIER' AND revoked_at IS NULL)
 OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=NEW.approved_by AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL)
 OR EXISTS(SELECT 1 FROM marketplace.organisation_members WHERE user_id IN(NEW.verified_by,NEW.approved_by) AND organisation_id IN(c.seller_org_id,c.delivery_org_id) AND membership_status='ACTIVE')
 THEN RAISE EXCEPTION 'home_return_policy_review_required' USING ERRCODE='42501';END IF;
 NEW.recorded_at:=clock_timestamp();RETURN NEW;
END $$;
CREATE TRIGGER commercial_home_return_policy_guard BEFORE INSERT ON marketplace.city_commercial_home_return_policies FOR EACH ROW EXECUTE FUNCTION marketplace.guard_city_commercial_home_return_policy();

-- Historical seller/route, original consumption and real home delivery.
-- Return destination is a separately approved source-center intake, never
-- the original home courier assignment masquerading as a pickup.
CREATE FUNCTION marketplace.lock_city_commercial_home_return_context(p_order uuid)
RETURNS TABLE(buyer_id uuid,customer_id uuid,line_id uuid,seller_id uuid,policy_id uuid,quantity integer,delivered_at timestamptz,general_days integer,wrong_days integer,center_id uuid,center_org_id uuid,center_partner_id uuid,dispatch_id uuid)
LANGUAGE plpgsql SET search_path=pg_catalog,marketplace AS $$
DECLARE o marketplace.orders;
BEGIN
 SELECT * INTO STRICT o FROM marketplace.orders WHERE id=p_order FOR UPDATE;
 IF o.order_status NOT IN('DELIVERED','RETURN_REQUESTED') THEN RAISE EXCEPTION 'home_return_not_delivered' USING ERRCODE='55000';END IF;
 RETURN QUERY SELECT buyer.user_id,h.customer_profile_id,h.order_line_id,h.seller_org_id,pol.id,h.quantity,hand.handed_over_at,pol.general_days,pol.wrong_damaged_days,site.id,site.organisation_id,pick.pickup_partner_id,mv.id
 FROM marketplace.city_commercial_home_checkout_orders h
 JOIN marketplace.city_commercial_home_contracts c ON c.id=h.contract_id AND c.mode='test'
 JOIN marketplace.city_commercial_home_return_policies pol ON pol.contract_id=c.id AND pol.home_terms_sha256=c.home_terms_sha256 AND pol.recorded_at<=h.created_at AND pol.valid_until>=h.created_at
 JOIN marketplace.city_commercial_offer_scopes s ON s.id=h.source_offer_scope_id AND s.category_class IN('VILLAGE_NONFOOD','MP_ART_HANDLOOM')
 JOIN marketplace.customer_profiles buyer ON buyer.id=h.customer_profile_id
 JOIN marketplace.city_commercial_home_handovers hand ON hand.order_id=h.order_id AND hand.stock_reservation_id=h.stock_reservation_id
 JOIN marketplace.stock_reservations hold ON hold.id=h.stock_reservation_id AND hold.order_line_id=h.order_line_id AND hold.inventory_lot_id=h.lot_id AND hold.quantity=h.quantity AND hold.consumed_at=hand.handed_over_at AND hold.released_at IS NULL
 JOIN marketplace.city_commercial_home_courier_receipts cr ON cr.order_id=h.order_id AND cr.actor_user_id=hand.actor_user_id
 JOIN marketplace.partner_assignments pa ON pa.id=cr.assignment_id AND pa.order_id=h.order_id AND pa.assignment_type='DELIVERY' AND pa.assignment_status='COMPLETED'
 JOIN marketplace.inventory_movements mv ON mv.inventory_lot_id=h.lot_id AND mv.reference_type='ORDER_LINE' AND mv.reference_id=h.order_line_id AND mv.movement_type='DISPATCH' AND mv.quantity_delta=-h.quantity
 JOIN marketplace.inventory_lots lot ON lot.id=hold.inventory_lot_id AND lot.organisation_id=h.seller_org_id
 JOIN marketplace.order_lines ln ON ln.id=h.order_line_id AND ln.order_id=h.order_id AND ln.quantity=h.quantity AND ln.product_sku_id=lot.product_sku_id
 JOIN marketplace.partner_pickup_site_approvals pick ON pick.id=s.pickup_approval_id AND pick.pickup_location_id=lot.inventory_location_id AND pick.seller_organisation_id=h.seller_org_id AND pick.product_sku_id=ln.product_sku_id
 JOIN marketplace.partner_profiles partner ON partner.id=pick.pickup_partner_id AND partner.partner_type='LOCAL_STORE'
 JOIN marketplace.inventory_locations site ON site.id=pick.pickup_location_id AND site.organisation_id=partner.organisation_id
 WHERE h.order_id=o.id AND h.customer_profile_id=o.customer_profile_id AND h.seller_org_id=o.seller_organisation_id AND h.mode='test' AND marketplace.commercial_payment_mode_matches_database('test')
 AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_checkout_orders WHERE order_id=o.id)
 AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_home_test_orders WHERE order_id=o.id)
 FOR SHARE OF h,c,pol,s,buyer,hand,hold,cr,pa,mv,lot,ln,pick,partner,site;
 IF NOT FOUND THEN RAISE EXCEPTION 'home_return_context_unavailable' USING ERRCODE='42501';END IF;
END $$;
CREATE FUNCTION marketplace.lock_city_commercial_home_return_staff(p_policy uuid,p_org uuid,p_op text,p_actor uuid) RETURNS uuid
LANGUAGE plpgsql SET search_path=pg_catalog,marketplace AS $$
DECLARE g uuid;
BEGIN
 SELECT a.id INTO g FROM marketplace.city_commercial_home_return_staff a JOIN marketplace.organisation_members m ON m.id=a.member_id WHERE a.policy_id=p_policy AND a.operation=p_op AND a.revoked_at IS NULL AND a.approved_at<=clock_timestamp() AND a.valid_until>clock_timestamp() AND m.organisation_id=p_org AND m.user_id=p_actor AND m.membership_status='ACTIVE'
 AND m.member_role IN('OWNER','ADMIN','SELLER_OPERATOR','INVENTORY_OPERATOR','PARTNER_OPERATOR')
 FOR SHARE OF a,m;
 IF NOT FOUND THEN RAISE EXCEPTION 'home_return_staff_denied' USING ERRCODE='42501';END IF;RETURN g;
END $$;

CREATE FUNCTION marketplace.request_my_city_commercial_home_return(p_order uuid,p_return uuid,p_quantity integer,p_reason text,p_confirmed boolean) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE u uuid:=marketplace.current_auth_user_id();v record;old marketplace.city_commercial_home_return_requests;days int;
BEGIN
 IF u IS NULL OR p_return IS NULL OR p_quantity IS NULL OR p_quantity NOT BETWEEN 1 AND 100 OR p_reason IS NULL OR p_reason NOT IN('CHANGE_OF_MIND','WRONG_ITEM','DAMAGED') OR p_confirmed IS DISTINCT FROM true THEN RAISE EXCEPTION 'home_return_confirmation_required' USING ERRCODE='22023';END IF;
 SELECT * INTO STRICT v FROM marketplace.lock_city_commercial_home_return_context(p_order);
 IF u<>v.buyer_id THEN RAISE EXCEPTION 'home_return_owner_denied' USING ERRCODE='42501';END IF;
 SELECT * INTO old FROM marketplace.city_commercial_home_return_requests WHERE order_id=p_order;
 IF FOUND THEN IF (old.return_id,old.policy_id,old.quantity,old.reason,old.buyer_user_id) IS DISTINCT FROM (p_return,v.policy_id,p_quantity,p_reason,u) THEN RAISE EXCEPTION 'home_return_request_conflict' USING ERRCODE='22023';END IF;RETURN p_return;END IF;
 days:=CASE WHEN p_reason='CHANGE_OF_MIND' THEN v.general_days ELSE v.wrong_days END;
 IF p_quantity>v.quantity OR clock_timestamp()>v.delivered_at+make_interval(days=>days) THEN RAISE EXCEPTION 'home_return_quantity_or_window_review' USING ERRCODE='55000';END IF;
 INSERT INTO marketplace.city_commercial_home_return_requests(return_id,order_id,policy_id,quantity,reason,buyer_user_id) VALUES(p_return,p_order,v.policy_id,p_quantity,p_reason,u);
 INSERT INTO marketplace.returns(id,order_id,order_line_id,customer_profile_id,return_reason) VALUES(p_return,p_order,v.line_id,v.customer_id,p_reason);
 UPDATE marketplace.orders SET order_status='RETURN_REQUESTED',updated_at=clock_timestamp() WHERE id=p_order AND order_status='DELIVERED';
 INSERT INTO marketplace.order_events(order_id,previous_status,next_status,actor_user_id,event_note) VALUES(p_order,'DELIVERED','RETURN_REQUESTED',u,'COMMERCIAL_HOME_RETURN_REQUESTED');
 RETURN p_return;
END $$;
CREATE FUNCTION marketplace.approve_city_commercial_home_return(p_order uuid,p_return uuid,p_request uuid,p_quantity integer,p_evidence text,p_confirmed boolean) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE u uuid:=marketplace.current_auth_user_id();v record;h marketplace.city_commercial_home_return_requests;old marketplace.city_commercial_home_return_reviews;g uuid;
BEGIN
 IF u IS NULL OR p_request IS NULL OR p_quantity IS NULL OR p_evidence IS NULL OR p_evidence!~'^[a-f0-9]{64}$' OR p_confirmed IS DISTINCT FROM true THEN RAISE EXCEPTION 'home_return_review_confirmation_required' USING ERRCODE='22023';END IF;
 SELECT * INTO STRICT v FROM marketplace.lock_city_commercial_home_return_context(p_order);
 SELECT * INTO STRICT h FROM marketplace.city_commercial_home_return_requests WHERE return_id=p_return AND order_id=p_order FOR SHARE;
 IF u=v.buyer_id THEN RAISE EXCEPTION 'home_return_review_denied' USING ERRCODE='42501';END IF;
 g:=marketplace.lock_city_commercial_home_return_staff(v.policy_id,v.seller_id,'REVIEW',u);
 SELECT * INTO old FROM marketplace.city_commercial_home_return_reviews WHERE return_id=p_return;
 IF FOUND THEN IF (old.reviewer_id,old.staff_id,old.request_id,old.evidence_sha256,h.quantity) IS DISTINCT FROM (u,g,p_request,p_evidence,p_quantity) THEN RAISE EXCEPTION 'home_return_review_conflict' USING ERRCODE='22023';END IF;RETURN p_return;END IF;
 IF p_quantity<>h.quantity OR NOT EXISTS(SELECT 1 FROM marketplace.returns WHERE id=p_return AND return_status='REQUESTED') THEN RAISE EXCEPTION 'home_return_review_quantity_or_state' USING ERRCODE='55000';END IF;
 INSERT INTO marketplace.city_commercial_home_return_reviews(return_id,reviewer_id,staff_id,request_id,evidence_sha256) VALUES(p_return,u,g,p_request,p_evidence);
 UPDATE marketplace.returns SET return_status='APPROVED' WHERE id=p_return;RETURN p_return;
END $$;
CREATE FUNCTION marketplace.receive_city_commercial_home_return(p_order uuid,p_return uuid,p_request uuid,p_quantity integer,p_condition text,p_evidence text,p_confirmed boolean) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE u uuid:=marketplace.current_auth_user_id();v record;h marketplace.city_commercial_home_return_requests;review marketplace.city_commercial_home_return_reviews;old marketplace.city_commercial_home_return_attestations;g uuid;a uuid:=gen_random_uuid();rec marketplace.return_receipts;
BEGIN
 IF u IS NULL OR p_request IS NULL OR p_quantity IS NULL OR p_condition IS NULL OR p_condition NOT IN('INTACT','DAMAGED','WRONG_ITEM','SAFETY_HOLD') OR p_evidence IS NULL OR p_evidence!~'^[a-f0-9]{64}$' OR p_confirmed IS DISTINCT FROM true THEN RAISE EXCEPTION 'home_return_receipt_confirmation_required' USING ERRCODE='22023';END IF;
 SELECT * INTO STRICT v FROM marketplace.lock_city_commercial_home_return_context(p_order);
 SELECT * INTO STRICT h FROM marketplace.city_commercial_home_return_requests WHERE return_id=p_return AND order_id=p_order FOR SHARE;
 SELECT * INTO STRICT review FROM marketplace.city_commercial_home_return_reviews WHERE return_id=p_return FOR SHARE;
 IF u IN(v.buyer_id,review.reviewer_id) THEN RAISE EXCEPTION 'home_return_independent_receiver_required' USING ERRCODE='42501';END IF;
 g:=marketplace.lock_city_commercial_home_return_staff(v.policy_id,v.center_org_id,'RECEIVE',u);
 SELECT * INTO old FROM marketplace.city_commercial_home_return_attestations WHERE return_id=p_return;
 IF FOUND THEN IF (old.receiver_id,old.staff_id,old.request_id,old.quantity,old.condition,old.evidence_sha256) IS DISTINCT FROM (u,g,p_request,p_quantity,p_condition,p_evidence) THEN RAISE EXCEPTION 'home_return_receipt_conflict' USING ERRCODE='22023';END IF;RETURN p_return;END IF;
 IF p_quantity<>h.quantity OR NOT EXISTS(SELECT 1 FROM marketplace.returns WHERE id=p_return AND return_status='APPROVED') THEN RAISE EXCEPTION 'home_return_receipt_quantity_or_state' USING ERRCODE='55000';END IF;
 INSERT INTO marketplace.city_commercial_home_return_attestations(return_id,receiver_id,staff_id,request_id,assignment_id,quantity,condition,evidence_sha256) VALUES(p_return,u,g,p_request,a,p_quantity,p_condition,p_evidence);
 -- Physical center intake observed now: separate real COLLECTION assignment;
 -- not the previous home DELIVERY and not a fake original pickup.
 INSERT INTO marketplace.partner_assignments(id,order_id,partner_profile_id,assignment_type,assignment_status,completed_at) VALUES(a,p_order,v.center_partner_id,'COLLECTION','COMPLETED',clock_timestamp());
 UPDATE marketplace.returns SET approved_receipt_quantity=p_quantity,approved_receipt_assignment_id=a,approved_receipt_location_id=v.center_id WHERE id=p_return;
 SELECT * INTO rec FROM marketplace.receive_return_into_quarantine(p_return,v.dispatch_id,a,v.center_id,p_quantity,p_evidence);
 RETURN p_return;
END $$;
CREATE FUNCTION marketplace.city_commercial_home_return_received_current(p_return uuid) RETURNS boolean
LANGUAGE plpgsql SET search_path=pg_catalog,marketplace AS $$
DECLARE h marketplace.city_commercial_home_return_requests;v record;
BEGIN
 SELECT * INTO h FROM marketplace.city_commercial_home_return_requests WHERE return_id=p_return;
 IF NOT FOUND THEN RETURN false;END IF;
 SELECT * INTO STRICT v FROM marketplace.lock_city_commercial_home_return_context(h.order_id);
 RETURN EXISTS(SELECT 1 FROM marketplace.returns r JOIN marketplace.return_receipts rr ON rr.return_id=r.id
 JOIN marketplace.city_commercial_home_return_attestations a ON a.return_id=r.id AND a.assignment_id=rr.receiving_assignment_id AND a.quantity=rr.quantity AND a.evidence_sha256=rr.evidence_sha256
 JOIN marketplace.city_commercial_home_return_reviews review ON review.return_id=r.id
 JOIN marketplace.inventory_lots lot ON lot.id=rr.quarantine_lot_id
 JOIN marketplace.partner_assignments pa ON pa.id=a.assignment_id AND pa.order_id=h.order_id AND pa.assignment_type='COLLECTION' AND pa.assignment_status='COMPLETED' AND pa.partner_profile_id=v.center_partner_id
 WHERE r.id=p_return AND r.order_id=h.order_id AND r.order_line_id=v.line_id AND r.customer_profile_id=v.customer_id AND r.return_status IN('RECEIVED','CLOSED')
 AND a.receiver_id NOT IN(h.buyer_user_id,review.reviewer_id) AND a.quantity=h.quantity AND rr.quantity=h.quantity AND rr.dispatch_movement_id=v.dispatch_id AND rr.receiving_location_id=v.center_id
 AND lot.organisation_id=v.seller_id AND lot.inventory_location_id=v.center_id AND lot.quantity_available=0 AND lot.lot_status IN('QUARANTINE','RECALLED','EXPIRED')
 AND EXISTS(SELECT 1 FROM marketplace.inventory_movements m WHERE m.inventory_lot_id=lot.id AND m.movement_type='RETURN' AND m.reference_type='RETURN' AND m.reference_id=p_return AND m.quantity_delta=h.quantity));
EXCEPTION WHEN OTHERS THEN RETURN false;
END $$;
CREATE FUNCTION marketplace.guard_city_commercial_home_return_lot_hold() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,marketplace AS $$
BEGIN
 IF (NEW.quantity_available>0 OR NEW.lot_status IN('AVAILABLE','RESERVED')) AND EXISTS(SELECT 1 FROM marketplace.return_receipts rr JOIN marketplace.city_commercial_home_return_attestations a ON a.return_id=rr.return_id WHERE rr.quarantine_lot_id=NEW.id)
 THEN RAISE EXCEPTION 'home_return_quarantine_release_not_authorized' USING ERRCODE='55000';END IF;RETURN NEW;
END $$;
CREATE TRIGGER city_commercial_home_return_lot_hold BEFORE UPDATE OF quantity_available,lot_status ON marketplace.inventory_lots FOR EACH ROW EXECUTE FUNCTION marketplace.guard_city_commercial_home_return_lot_hold();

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
-- Narrow replacement of 0178 raw-home aftercare guard. Only exact prior
-- trusted home request, review, receipt and refund authorization may transition.
CREATE OR REPLACE FUNCTION marketplace.guard_city_commercial_home_aftercare_boundary() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,marketplace AS $$
DECLARE new_order uuid;old_order uuid;new_payment uuid;old_payment uuid;home boolean;
BEGIN
 IF TG_OP<>'DELETE' THEN new_order:=NEW.order_id;IF TG_TABLE_NAME='refunds' THEN new_payment:=NEW.payment_id;END IF;END IF;
 IF TG_OP<>'INSERT' THEN old_order:=OLD.order_id;IF TG_TABLE_NAME='refunds' THEN old_payment:=OLD.payment_id;END IF;END IF;
 home:=EXISTS(SELECT 1 FROM marketplace.city_commercial_home_checkout_orders h WHERE h.order_id IN(new_order,old_order))
 OR EXISTS(SELECT 1 FROM marketplace.payments p JOIN marketplace.city_commercial_home_checkout_orders h ON h.order_id=p.order_id WHERE p.id IN(new_payment,old_payment));
 IF NOT home THEN IF TG_OP='DELETE' THEN RETURN OLD;END IF;RETURN NEW;END IF;
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'home_aftercare_immutable' USING ERRCODE='55000';END IF;
 IF TG_TABLE_NAME='returns' THEN
  IF NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_home_return_requests r JOIN marketplace.city_commercial_home_checkout_orders h ON h.order_id=r.order_id
   WHERE r.order_id=NEW.order_id AND r.return_id=NEW.id AND h.order_line_id=NEW.order_line_id AND h.customer_profile_id=NEW.customer_profile_id AND r.reason=NEW.return_reason)
  THEN RAISE EXCEPTION 'home_return_provenance_required' USING ERRCODE='55000';END IF;
  IF TG_OP='INSERT' THEN IF NEW.return_status<>'REQUESTED' THEN RAISE EXCEPTION 'home_return_state_invalid' USING ERRCODE='55000';END IF;RETURN NEW;END IF;
  IF (OLD.id,OLD.order_id,OLD.order_line_id,OLD.customer_profile_id,OLD.return_reason,OLD.created_at) IS DISTINCT FROM (NEW.id,NEW.order_id,NEW.order_line_id,NEW.customer_profile_id,NEW.return_reason,NEW.created_at)
  THEN RAISE EXCEPTION 'home_return_immutable' USING ERRCODE='55000';END IF;
  IF OLD.return_status='REQUESTED' AND NEW.return_status='APPROVED' AND EXISTS(SELECT 1 FROM marketplace.city_commercial_home_return_reviews WHERE return_id=NEW.id) THEN RETURN NEW;END IF;
  IF OLD.return_status='APPROVED' AND NEW.return_status='APPROVED' AND EXISTS(SELECT 1 FROM marketplace.city_commercial_home_return_attestations a WHERE a.return_id=NEW.id AND a.quantity=NEW.approved_receipt_quantity AND a.assignment_id=NEW.approved_receipt_assignment_id) THEN RETURN NEW;END IF;
  IF OLD.return_status='APPROVED' AND NEW.return_status='RECEIVED' AND EXISTS(SELECT 1 FROM marketplace.city_commercial_home_return_attestations a JOIN marketplace.return_receipts rr ON rr.return_id=a.return_id AND rr.receiving_assignment_id=a.assignment_id AND rr.quantity=a.quantity WHERE a.return_id=NEW.id) THEN RETURN NEW;END IF;
  IF OLD.return_status='RECEIVED' AND NEW.return_status='CLOSED' AND EXISTS(SELECT 1 FROM marketplace.city_commercial_home_refund_authorizations a JOIN marketplace.commercial_refund_journal j ON j.refund_id=a.refund_id JOIN marketplace.refunds f ON f.id=a.refund_id AND f.refund_status='REFUNDED' WHERE a.return_id=NEW.id) THEN RETURN NEW;END IF;
 ELSE
  IF NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_home_refund_authorizations a JOIN marketplace.city_commercial_home_return_requests r ON r.return_id=a.return_id
   WHERE a.refund_id=NEW.id AND r.order_id=NEW.order_id AND (a.quote->>'paymentId')::uuid=NEW.payment_id AND (a.quote->>'amountMinor')::bigint=NEW.amount*100 AND NEW.idempotency_key='commercial_home_return:'||r.return_id)
  THEN RAISE EXCEPTION 'home_refund_provenance_required' USING ERRCODE='55000';END IF;
  IF TG_OP='INSERT' THEN IF NEW.refund_status<>'APPROVED' OR NEW.provider_refund_reference IS NOT NULL THEN RAISE EXCEPTION 'home_refund_state_invalid' USING ERRCODE='55000';END IF;RETURN NEW;END IF;
  IF (OLD.id,OLD.order_id,OLD.payment_id,OLD.amount,OLD.idempotency_key,OLD.created_at) IS DISTINCT FROM (NEW.id,NEW.order_id,NEW.payment_id,NEW.amount,NEW.idempotency_key,NEW.created_at) THEN RAISE EXCEPTION 'home_refund_immutable' USING ERRCODE='55000';END IF;
  IF OLD.refund_status='APPROVED' AND NEW.refund_status='PROCESSING' AND EXISTS(SELECT 1 FROM marketplace.city_commercial_refund_intents WHERE refund_id=NEW.id AND state='CLAIMED') THEN RETURN NEW;END IF;
  IF OLD.refund_status='PROCESSING' AND NEW.refund_status='PROCESSING' AND EXISTS(SELECT 1 FROM marketplace.commercial_refund_bindings WHERE refund_id=NEW.id AND provider_refund_id=NEW.provider_refund_reference) THEN RETURN NEW;END IF;
  IF OLD.refund_status='PROCESSING' AND NEW.refund_status='REFUNDED' AND EXISTS(SELECT 1 FROM marketplace.commercial_refund_journal WHERE refund_id=NEW.id AND amount_minor=NEW.amount*100) THEN RETURN NEW;END IF;
 END IF;
 RAISE EXCEPTION 'home_aftercare_transition_not_authorized' USING ERRCODE='55000';
END $$;

-- Confirmed return receipt creates entitlement, not a money transfer. Any
-- prior settlement allocation requires a separate correction workflow;
-- return remains visible and quarantined even when automatic refund blocked.
CREATE FUNCTION marketplace.city_commercial_home_refund_actor(p_return uuid,p_actor uuid,p_role text) RETURNS boolean
LANGUAGE plpgsql SET search_path=pg_catalog,marketplace AS $$
BEGIN
 IF p_actor IS NULL OR p_role NOT IN('FINANCE','OPERATIONS_ADMIN') THEN RETURN false;END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=p_actor AND platform_role=p_role AND revoked_at IS NULL FOR SHARE;IF NOT FOUND THEN RETURN false;END IF;
 RETURN EXISTS(SELECT 1 FROM marketplace.city_commercial_home_return_requests h JOIN marketplace.city_commercial_home_checkout_orders o ON o.order_id=h.order_id
 JOIN marketplace.city_commercial_home_contracts c ON c.id=o.contract_id JOIN marketplace.city_commercial_home_return_reviews review ON review.return_id=h.return_id JOIN marketplace.city_commercial_home_return_attestations a ON a.return_id=h.return_id
 JOIN marketplace.city_commercial_home_return_staff staff ON staff.id=a.staff_id JOIN marketplace.organisation_members center_m ON center_m.id=staff.member_id
 WHERE h.return_id=p_return AND p_actor NOT IN(h.buyer_user_id,review.reviewer_id,a.receiver_id) AND NOT EXISTS(SELECT 1 FROM marketplace.organisation_members m WHERE m.user_id=p_actor AND m.membership_status='ACTIVE' AND m.organisation_id IN(c.seller_org_id,c.delivery_org_id,c.merchant_receiving_org_id,center_m.organisation_id)));
END $$;
CREATE FUNCTION marketplace.city_commercial_home_refund_quote(p_return uuid,p_existing uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SET search_path=pg_catalog,marketplace AS $$
DECLARE home marketplace.city_commercial_home_return_requests;policy marketplace.city_commercial_home_return_policies;
 h marketplace.city_commercial_home_checkout_orders;c marketplace.city_commercial_home_contracts;o marketplace.orders;
 i marketplace.commercial_payment_intents;p marketplace.payments;j marketplace.commercial_capture_journal;g marketplace.city_commercial_refund_release_policies;fee bigint:=0;amount bigint;
BEGIN
 SELECT * INTO STRICT home FROM marketplace.city_commercial_home_return_requests WHERE return_id=p_return FOR SHARE;
 SELECT * INTO STRICT o FROM marketplace.orders WHERE id=home.order_id FOR UPDATE;
 IF NOT marketplace.city_commercial_home_return_received_current(p_return) OR NOT EXISTS(SELECT 1 FROM marketplace.returns WHERE id=p_return AND return_status='RECEIVED')
 OR EXISTS(SELECT 1 FROM marketplace.city_commercial_settlement_allocations WHERE order_id=o.id) THEN RAISE EXCEPTION 'home_refund_receipt_or_settlement_correction_required' USING ERRCODE='55000';END IF;
 SELECT * INTO STRICT policy FROM marketplace.city_commercial_home_return_policies WHERE id=home.policy_id FOR SHARE;
 SELECT * INTO STRICT h FROM marketplace.city_commercial_home_checkout_orders WHERE order_id=o.id FOR SHARE;
 SELECT * INTO STRICT c FROM marketplace.city_commercial_home_contracts WHERE id=h.contract_id FOR SHARE;
 SELECT * INTO STRICT i FROM marketplace.commercial_payment_intents WHERE order_id=o.id FOR UPDATE;
 SELECT * INTO STRICT p FROM marketplace.payments WHERE id=i.payment_id AND order_id=o.id FOR UPDATE;
 SELECT * INTO STRICT j FROM marketplace.commercial_capture_journal WHERE payment_id=p.id AND credit_account='ORDER_FUNDS_PENDING_ALLOCATION' FOR SHARE;
 IF NOT marketplace.commercial_payment_mode_matches_database('test') OR h.mode<>'test' OR c.mode<>'test' OR p.payment_provider<>'RAZORPAY' OR p.payment_status<>'CAPTURED' OR p.currency<>'INR' OR p.amount<>o.grand_total OR j.amount_minor<>h.amount_minor OR j.amount_minor<>p.amount*100 OR p.provider_payment_reference IS DISTINCT FROM j.provider_payment_id
 OR c.merchant_account_id<>i.merchant_account_id OR c.merchant_account_id<>j.merchant_account_id OR c.merchant_scope_id<>i.merchant_scope_id
 OR policy.delivery_fee_refund_rule='REVIEW_REQUIRED' OR NOT marketplace.city_commercial_refund_policy_current(c.merchant_account_id,'test')
 OR (SELECT count(*) FROM marketplace.payments WHERE order_id=o.id)<>1 OR (SELECT count(*) FROM marketplace.commercial_capture_journal WHERE payment_id=p.id)<>1
 OR EXISTS(SELECT 1 FROM marketplace.refunds WHERE payment_id=p.id AND id IS DISTINCT FROM p_existing)
 OR EXISTS(SELECT 1 FROM marketplace.commercial_refund_journal WHERE capture_event_id=j.payment_event_id)
 OR EXISTS(SELECT 1 FROM marketplace.commercial_provider_evidence e WHERE e.payment_id=p.id AND (e.result='REVIEW' OR COALESCE((e.evidence->>'amountRefundedMinor')::bigint,0)>0))
 OR EXISTS(SELECT 1 FROM marketplace.commercial_provider_evidence e WHERE e.merchant_account_id=c.merchant_account_id AND e.payment_id IS NULL AND e.evidence->>'event' LIKE 'payment.dispute.%')
 THEN RAISE EXCEPTION 'home_refund_payment_or_policy_review_required' USING ERRCODE='55000';END IF;
 SELECT * INTO STRICT g FROM marketplace.city_commercial_refund_release_policies WHERE merchant_account_id=c.merchant_account_id FOR SHARE;
 IF home.quantity>h.quantity OR (o.subtotal+o.tax_total)*100<>(c.seller_per_unit_minor+c.commission_per_unit_minor+c.merchant_per_unit_minor+c.tax_per_unit_minor)*h.quantity OR o.delivery_fee*100<>c.delivery_partner_fee_minor+c.merchant_delivery_fee_minor THEN RAISE EXCEPTION 'home_refund_original_amount_mismatch';END IF;
 IF policy.delivery_fee_refund_rule='ON_FULL_ORDER_RETURN' AND home.quantity=h.quantity THEN fee:=(o.delivery_fee*100)::bigint;END IF;
 amount:=(c.seller_per_unit_minor+c.commission_per_unit_minor+c.merchant_per_unit_minor+c.tax_per_unit_minor)*home.quantity+fee;
 IF amount<=0 OR amount>j.amount_minor THEN RAISE EXCEPTION 'home_refund_amount_invalid';END IF;
 RETURN jsonb_build_object('returnId',p_return,'orderId',o.id,'paymentId',p.id,'captureEventId',j.payment_event_id,'merchantAccountId',c.merchant_account_id,'amountMinor',amount,'priorRefundedMinor',0,'quantity',home.quantity,'deliveryFeeMinor',fee,'policySha256',g.evidence_sha256,'currency','INR');
END $$;
CREATE FUNCTION marketplace.quote_my_city_commercial_home_refund(p_return uuid,p_role text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
BEGIN IF NOT marketplace.city_commercial_home_refund_actor(p_return,marketplace.current_auth_user_id(),p_role) THEN RAISE EXCEPTION 'home_refund_role_denied' USING ERRCODE='42501';END IF;
 RETURN marketplace.city_commercial_home_refund_quote(p_return,NULL);END $$;
CREATE FUNCTION marketplace.city_commercial_home_refund_review_current(p_return uuid,p_quote jsonb) RETURNS boolean
LANGUAGE plpgsql SET search_path=pg_catalog,marketplace AS $$
DECLARE r marketplace.city_commercial_home_refund_reviews;v_count integer:=0;
BEGIN
 FOR r IN SELECT * FROM marketplace.city_commercial_home_refund_reviews WHERE return_id=p_return FOR SHARE LOOP
 IF r.quote IS DISTINCT FROM p_quote OR NOT marketplace.city_commercial_home_refund_actor(p_return,r.reviewer_id,r.review_role) THEN RETURN false;END IF;
 v_count:=v_count+1;END LOOP;
 RETURN v_count=2;
END $$;
CREATE FUNCTION marketplace.approve_my_city_commercial_home_refund(p_return uuid,p_request uuid,p_role text,p_expected bigint,p_evidence text,p_confirmed boolean) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE u uuid:=marketplace.current_auth_user_id();q jsonb;old marketplace.city_commercial_home_refund_reviews;existing marketplace.city_commercial_home_refund_authorizations;f marketplace.city_commercial_home_refund_reviews;id uuid:=gen_random_uuid();
BEGIN
 IF u IS NULL OR p_request IS NULL OR p_role IS NULL OR p_expected IS NULL OR p_expected<=0 OR p_evidence IS NULL OR p_evidence!~'^[a-f0-9]{64}$' OR p_confirmed IS DISTINCT FROM true OR NOT marketplace.city_commercial_home_refund_actor(p_return,u,p_role) THEN RAISE EXCEPTION 'home_refund_role_denied' USING ERRCODE='42501';END IF;
 PERFORM 1 FROM marketplace.orders o JOIN marketplace.city_commercial_home_return_requests r ON r.order_id=o.id WHERE r.return_id=p_return FOR UPDATE OF o;
 SELECT * INTO old FROM marketplace.city_commercial_home_refund_reviews WHERE return_id=p_return AND review_role=p_role;
 SELECT * INTO existing FROM marketplace.city_commercial_home_refund_authorizations WHERE return_id=p_return;
 IF old.return_id IS NOT NULL THEN
 IF (old.reviewer_id,old.request_id,old.evidence_sha256,(old.quote->>'amountMinor')::bigint) IS DISTINCT FROM (u,p_request,p_evidence,p_expected) THEN RAISE EXCEPTION 'home_refund_approval_conflict' USING ERRCODE='22023';END IF;
 RETURN existing.refund_id;END IF;
 q:=marketplace.city_commercial_home_refund_quote(p_return,NULL);
 IF (q->>'amountMinor')::bigint<>p_expected THEN RAISE EXCEPTION 'home_refund_quote_changed' USING ERRCODE='55000';END IF;
 INSERT INTO marketplace.city_commercial_home_refund_reviews(return_id,review_role,reviewer_id,request_id,quote,evidence_sha256) VALUES(p_return,p_role,u,p_request,q,p_evidence);
 IF NOT marketplace.city_commercial_home_refund_review_current(p_return,q) THEN
 IF (SELECT count(*) FROM marketplace.city_commercial_home_refund_reviews WHERE return_id=p_return)>1 THEN RAISE EXCEPTION 'home_refund_independent_review_stale' USING ERRCODE='55000';END IF;RETURN NULL;END IF;
 SELECT * INTO STRICT f FROM marketplace.city_commercial_home_refund_reviews WHERE return_id=p_return AND review_role='FINANCE';
 INSERT INTO marketplace.city_commercial_home_refund_authorizations(return_id,refund_id,quote) VALUES(p_return,id,q);
 INSERT INTO marketplace.refunds(id,payment_id,order_id,amount,refund_status,idempotency_key) VALUES(id,(q->>'paymentId')::uuid,(q->>'orderId')::uuid,p_expected::numeric/100,'APPROVED','commercial_home_return:'||p_return);
 INSERT INTO marketplace.city_commercial_refund_intents(refund_id,return_id,capture_event_id,merchant_account_id,approved_quantity,amount_minor,prior_refunded_minor,pickup_fee_minor,home_delivery_fee_minor,approved_by,approval_sha256,policy_sha256,request_id)
 VALUES(id,p_return,(q->>'captureEventId')::uuid,(q->>'merchantAccountId')::uuid,(q->>'quantity')::numeric,p_expected,0,0,(q->>'deliveryFeeMinor')::bigint,f.reviewer_id,f.evidence_sha256,q->>'policySha256',f.request_id);
 RETURN id;
END $$;
CREATE FUNCTION marketplace.read_my_city_commercial_home_return(p_order uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE u uuid:=marketplace.current_auth_user_id();result jsonb;
BEGIN
 SELECT jsonb_build_object('orderId',h.order_id,'returnId',h.return_id,'quantity',h.quantity,'reason',h.reason,'returnStatus',r.return_status,'refundStatus',CASE WHEN f.id IS NOT NULL THEN f.refund_status WHEN EXISTS(SELECT 1 FROM marketplace.city_commercial_settlement_allocations WHERE order_id=h.order_id) THEN 'SETTLEMENT_CORRECTION_REVIEW_REQUIRED' ELSE 'REVIEW_REQUIRED' END,'refundAmountMinor',CASE WHEN f.id IS NOT NULL THEN (f.amount*100)::bigint ELSE NULL END,'testOnly',true)
 INTO result FROM marketplace.city_commercial_home_return_requests h JOIN marketplace.returns r ON r.id=h.return_id LEFT JOIN marketplace.city_commercial_home_refund_authorizations a ON a.return_id=h.return_id LEFT JOIN marketplace.refunds f ON f.id=a.refund_id
 WHERE h.order_id=p_order AND h.buyer_user_id=u AND marketplace.commercial_payment_mode_matches_database('test');RETURN result;
END $$;

CREATE OR REPLACE FUNCTION marketplace.commercial_refund_worker_claim(p_refund uuid,p_account text,p_mode text) RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,marketplace AS $$
DECLARE v marketplace.city_commercial_refund_intents;r marketplace.refunds;q jsonb;w jsonb;
BEGIN
 PERFORM 1 FROM marketplace.orders o JOIN marketplace.refunds rf ON rf.order_id=o.id WHERE rf.id=p_refund FOR UPDATE OF o;
 SELECT * INTO STRICT r FROM marketplace.refunds WHERE id=p_refund FOR UPDATE;
 SELECT * INTO STRICT v FROM marketplace.city_commercial_refund_intents WHERE refund_id=p_refund FOR UPDATE;
 w:=marketplace.commercial_refund_worker_view(p_refund,p_account,p_mode);
 IF w IS NULL THEN RAISE EXCEPTION 'commercial_refund_worker_scope_mismatch'; END IF;
 IF v.state<>'APPROVED' THEN RETURN w; END IF;
 IF v.cancellation_order_id IS NOT NULL THEN
  q:=marketplace.city_commercial_cancel_refund_quote(v.cancellation_order_id,p_refund)||jsonb_build_object('priorRefundedMinor',0);
  IF NOT marketplace.city_commercial_cancel_refund_reviews_current(v.cancellation_order_id,q)
   OR NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_cancel_refund_reviews WHERE order_id=v.cancellation_order_id AND review_role='FINANCE' AND reviewer_user_id=v.approved_by)
   OR v.return_id IS NOT NULL OR v.approved_quantity IS NOT NULL OR v.prior_refunded_minor<>0
  THEN RAISE EXCEPTION 'commercial_cancel_refund_dual_approval_not_current' USING ERRCODE='42501'; END IF;
 ELSIF EXISTS(SELECT 1 FROM marketplace.city_commercial_home_return_requests WHERE return_id=v.return_id) THEN
  q:=marketplace.city_commercial_home_refund_quote(v.return_id,p_refund);
  IF p_mode<>'test' OR NOT marketplace.city_commercial_home_refund_review_current(v.return_id,q)
  OR NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_home_refund_authorizations a WHERE a.return_id=v.return_id AND a.refund_id=p_refund AND a.quote=q)
  OR NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_home_refund_reviews WHERE return_id=v.return_id AND review_role='FINANCE' AND reviewer_id=v.approved_by)
  OR v.pickup_fee_minor<>0 OR v.home_delivery_fee_minor<>(q->>'deliveryFeeMinor')::bigint
  THEN RAISE EXCEPTION 'home_refund_dual_authority_not_current' USING ERRCODE='42501';END IF;
 ELSE
  q:=marketplace.city_commercial_refund_quote(v.return_id,v.approved_by);
 END IF;
 IF (q->>'amountMinor')::bigint<>v.amount_minor OR (q->>'priorRefundedMinor')::bigint<>v.prior_refunded_minor OR q->>'policySha256'<>v.policy_sha256 OR r.refund_status<>'APPROVED'
 THEN RAISE EXCEPTION 'commercial_refund_claim_revalidation_failed'; END IF;
 UPDATE marketplace.city_commercial_refund_intents SET state='CLAIMED' WHERE refund_id=p_refund;
 UPDATE marketplace.refunds SET refund_status='PROCESSING' WHERE id=p_refund;
 RETURN w||jsonb_build_object('state','CLAIMED');
END $$;
CREATE OR REPLACE FUNCTION marketplace.city_commercial_home_settlement_calculation(p_order uuid,p_fee bigint,p_fee_tax bigint)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,marketplace AS $$
DECLARE o marketplace.orders;h marketplace.city_commercial_home_checkout_orders;c marketplace.city_commercial_home_contracts;
 s marketplace.city_commercial_offer_scopes;q marketplace.city_commercial_home_quote_scopes;r marketplace.stock_reservations;
 i marketplace.commercial_payment_intents;p marketplace.payments;j marketplace.commercial_capture_journal;
 v_seller bigint;v_comm bigint;v_merchant bigint;v_tax bigint;v_delivery bigint;v_fee bigint;v_refunded bigint:=0;v_returned integer:=0;v_delivery_refunded bigint:=0;v_remaining integer;
BEGIN
 IF p_fee IS NULL OR p_fee_tax IS NULL OR p_fee<0 OR p_fee_tax<0 THEN RAISE EXCEPTION 'commercial_settlement_fee_invalid';END IF;
 SELECT * INTO STRICT o FROM marketplace.orders WHERE id=p_order FOR UPDATE;
 SELECT * INTO STRICT h FROM marketplace.city_commercial_home_checkout_orders WHERE order_id=o.id FOR SHARE;
 SELECT * INTO STRICT c FROM marketplace.city_commercial_home_contracts WHERE id=h.contract_id FOR SHARE;
 SELECT * INTO STRICT s FROM marketplace.city_commercial_offer_scopes WHERE id=h.source_offer_scope_id FOR SHARE;
 SELECT * INTO STRICT q FROM marketplace.city_commercial_home_quote_scopes WHERE id=h.home_scope_id FOR SHARE;
 SELECT * INTO STRICT r FROM marketplace.stock_reservations WHERE id=h.stock_reservation_id FOR SHARE;
 PERFORM 1 FROM marketplace.inventory_lots WHERE id=h.lot_id AND lot_status NOT IN('QUARANTINE','RECALLED') FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'commercial_home_settlement_lot_safety_hold' USING ERRCODE='55000';END IF;
 SELECT * INTO STRICT i FROM marketplace.commercial_payment_intents WHERE order_id=o.id FOR UPDATE;
 SELECT * INTO STRICT p FROM marketplace.payments WHERE id=i.payment_id AND order_id=o.id FOR UPDATE;
 SELECT * INTO STRICT j FROM marketplace.commercial_capture_journal WHERE payment_id=p.id AND credit_account='ORDER_FUNDS_PENDING_ALLOCATION' FOR SHARE;
 IF h.mode<>'test' OR c.mode<>'test' OR q.mode<>'test' OR s.mode<>'test' OR NOT marketplace.commercial_payment_mode_matches_database('test')
 OR o.order_status NOT IN('DELIVERED','RETURN_REQUESTED') OR h.customer_profile_id<>o.customer_profile_id OR h.seller_org_id<>o.seller_organisation_id
 OR c.seller_org_id<>o.seller_organisation_id OR c.seller_org_id=c.delivery_org_id OR c.home_scope_id<>q.id OR c.slot_id<>h.slot_id OR c.merchant_scope_id<>h.merchant_scope_id OR c.merchant_scope_id<>s.merchant_scope_id
 OR c.sale_model<>s.sale_model OR c.home_terms_sha256<>q.home_terms_sha256 OR q.source_offer_scope_id<>s.id OR q.inventory_lot_id<>h.lot_id OR q.home_route_id<>h.route_id OR s.listing_id<>h.listing_id
 OR c.revoked_at IS NOT NULL OR c.approved_at>h.created_at OR c.valid_until<=h.created_at OR c.merchant_account_id<>i.merchant_account_id OR h.merchant_scope_id<>i.merchant_scope_id
 OR r.order_line_id<>h.order_line_id OR r.inventory_lot_id<>h.lot_id OR r.quantity<>h.quantity OR r.consumed_at IS NULL OR r.released_at IS NOT NULL
 OR NOT EXISTS(SELECT 1 FROM marketplace.fulfilment_slot_holds sh WHERE sh.stock_reservation_id=r.id AND sh.slot_id=h.slot_id AND sh.released_at IS NULL)
 OR NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_home_handovers hand
 JOIN marketplace.city_commercial_home_courier_receipts cr ON cr.order_id=hand.order_id AND cr.actor_user_id=hand.actor_user_id
 JOIN marketplace.city_commercial_home_dispatch_offers off ON off.order_id=hand.order_id
 JOIN marketplace.city_commercial_home_pack_evidence pack ON pack.order_id=hand.order_id AND pack.actor_user_id=off.actor_user_id AND pack.stock_reservation_id=r.id
 JOIN marketplace.city_commercial_home_dispatch_authorizations au ON au.id=pack.authorization_id AND au.contract_id=c.id
 JOIN marketplace.city_commercial_delivery_admissions ca ON ca.id=au.courier_admission_id AND ca.partner_profile_id=h.delivery_partner_id AND ca.organisation_id=c.delivery_org_id AND ca.actor_user_id=cr.actor_user_id
 JOIN marketplace.partner_assignments pa ON pa.id=cr.assignment_id AND pa.order_id=hand.order_id AND pa.partner_profile_id=h.delivery_partner_id AND pa.assignment_type='DELIVERY' AND pa.assignment_status='COMPLETED' AND pa.completed_at=hand.handed_over_at
 WHERE hand.order_id=o.id AND hand.stock_reservation_id=r.id AND hand.address_review_id=h.address_review_id AND hand.handed_over_at=r.consumed_at AND pack.quantity=h.quantity AND cr.quantity=pack.quantity AND cr.seal_sha256=pack.seal_sha256
 AND pack.actor_user_id<>cr.actor_user_id AND pack.packed_at>=h.created_at AND off.dispatched_at>=pack.packed_at AND cr.received_at>=off.dispatched_at AND hand.handed_over_at>=cr.received_at AND hand.handed_over_at<h.eligible_until)
 OR (SELECT count(*) FROM marketplace.inventory_movements m WHERE m.inventory_lot_id=h.lot_id AND m.reference_type='ORDER_LINE' AND m.reference_id=h.order_line_id AND m.movement_type='DISPATCH' AND m.quantity_delta= -h.quantity)<>1
 OR EXISTS(SELECT 1 FROM marketplace.city_commercial_checkout_orders WHERE order_id=o.id)
 OR EXISTS(SELECT 1 FROM marketplace.city_commercial_home_test_orders WHERE order_id=o.id)
 OR EXISTS(SELECT 1 FROM marketplace.city_commercial_home_unpaid_cancellations WHERE order_id=o.id)
 OR p.payment_provider<>'RAZORPAY' OR p.payment_status NOT IN('CAPTURED','PARTIALLY_REFUNDED','REFUNDED') OR p.amount<>o.grand_total OR p.currency<>'INR' OR o.currency<>'INR'
 OR j.currency<>'INR' OR j.amount_minor<>p.amount*100 OR j.amount_minor<>h.amount_minor OR j.merchant_account_id<>c.merchant_account_id OR p.provider_payment_reference IS DISTINCT FROM j.provider_payment_id
 OR (SELECT count(*) FROM marketplace.payments WHERE order_id=o.id)<>1 OR (SELECT count(*) FROM marketplace.commercial_capture_journal WHERE payment_id=p.id)<>1
 OR EXISTS(SELECT 1 FROM marketplace.returns r2 WHERE r2.order_id=o.id AND (r2.return_status<>'CLOSED' OR NOT marketplace.city_commercial_home_return_received_current(r2.id) OR NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_home_refund_authorizations a JOIN marketplace.commercial_refund_journal rj ON rj.refund_id=a.refund_id AND rj.capture_event_id=j.payment_event_id WHERE a.return_id=r2.id)))
 OR EXISTS(SELECT 1 FROM marketplace.refunds rf WHERE (rf.order_id=o.id OR rf.payment_id=p.id) AND (rf.refund_status<>'REFUNDED' OR NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_home_refund_authorizations a JOIN marketplace.commercial_refund_journal rj ON rj.refund_id=a.refund_id AND rj.capture_event_id=j.payment_event_id WHERE a.refund_id=rf.id)))
 OR EXISTS(SELECT 1 FROM marketplace.commercial_provider_evidence e WHERE e.payment_id=p.id AND e.result='REVIEW' AND NOT EXISTS(SELECT 1 FROM marketplace.commercial_refund_bindings rb JOIN marketplace.commercial_refund_journal rj ON rj.refund_id=rb.refund_id AND rj.capture_event_id=j.payment_event_id WHERE rb.provider_refund_id=e.evidence->>'providerRefundId' AND e.capture_disposition='DUPLICATE' AND e.refund_disposition='REVIEW' AND e.evidence->>'refundMinor'=rj.amount_minor::text))
 OR EXISTS(SELECT 1 FROM marketplace.commercial_provider_evidence e WHERE e.merchant_account_id=c.merchant_account_id AND e.payment_id IS NULL AND e.evidence->>'event' LIKE 'payment.dispute.%')
 OR EXISTS(SELECT 1 FROM marketplace.support_tickets t WHERE t.order_id=o.id) -- until independently released home aftercare exists
 OR EXISTS(SELECT 1 FROM marketplace.inventory_lots lot WHERE lot.id=h.lot_id AND lot.lot_status IN('QUARANTINE','RECALLED'))
 OR NOT EXISTS(SELECT 1 FROM marketplace.commercial_merchant_accounts a WHERE a.id=c.merchant_account_id AND a.mode='test' AND marketplace.commercial_merchant_account_is_current(a.id,a.mode,false))
 OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=c.finance_reviewer_id AND platform_role='FINANCE' AND revoked_at IS NULL AND granted_at<=c.approved_at)
 OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=c.ops_approver_id AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL AND granted_at<=c.approved_at)
 THEN RAISE EXCEPTION 'commercial_home_settlement_source_not_eligible' USING ERRCODE='55000';END IF;
 IF c.sale_model='FRANCHISE_RETAIL_OWNED' AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_retail_offer_bindings b JOIN marketplace.city_commercial_wholesale_title_conversions t ON t.purchase_id=b.title_purchase_id AND t.destination_lot_id=b.title_lot_id
 WHERE b.offer_scope_id=s.id AND b.title_lot_id=r.inventory_lot_id AND b.seller_of_record_id=o.seller_organisation_id AND b.invoice_issuer_id=o.seller_organisation_id AND b.merchandise_beneficiary_id=o.seller_organisation_id AND b.refund_owner_id=o.seller_organisation_id)
 THEN RAISE EXCEPTION 'commercial_home_settlement_title_beneficiary_mismatch';END IF;
 IF s.unit_price_minor<>c.seller_per_unit_minor+c.commission_per_unit_minor+c.merchant_per_unit_minor OR s.tax_per_unit_minor<>c.tax_per_unit_minor
 OR q.delivery_fee_minor<>c.delivery_partner_fee_minor+c.merchant_delivery_fee_minor
 OR o.subtotal*100<>s.unit_price_minor*h.quantity OR o.tax_total*100<>c.tax_per_unit_minor*h.quantity OR o.delivery_fee*100<>q.delivery_fee_minor
 OR o.subtotal+o.tax_total+o.delivery_fee<>o.grand_total THEN RAISE EXCEPTION 'commercial_home_settlement_contract_amount_mismatch';END IF;
 SELECT COALESCE(sum(rj.amount_minor),0),COALESCE(sum(hr.quantity),0),COALESCE(sum(ri.home_delivery_fee_minor),0) INTO v_refunded,v_returned,v_delivery_refunded
 FROM marketplace.commercial_refund_journal rj JOIN marketplace.city_commercial_home_refund_authorizations a ON a.refund_id=rj.refund_id
 JOIN marketplace.city_commercial_home_return_requests hr ON hr.return_id=a.return_id JOIN marketplace.city_commercial_refund_intents ri ON ri.refund_id=rj.refund_id
 WHERE rj.capture_event_id=j.payment_event_id AND hr.order_id=o.id AND ri.pickup_fee_minor=0;
 IF v_returned>h.quantity OR v_refunded<>(s.unit_price_minor+c.tax_per_unit_minor)*v_returned+v_delivery_refunded
 OR v_delivery_refunded NOT IN(0,q.delivery_fee_minor) OR (v_delivery_refunded>0 AND v_returned<>h.quantity)
 OR (p.payment_status='CAPTURED' AND v_refunded<>0) OR (p.payment_status='PARTIALLY_REFUNDED' AND NOT(v_refunded>0 AND v_refunded<j.amount_minor)) OR (p.payment_status='REFUNDED' AND v_refunded<>j.amount_minor)
 OR EXISTS(SELECT 1 FROM marketplace.commercial_refund_journal x WHERE x.capture_event_id=j.payment_event_id AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_home_refund_authorizations a WHERE a.refund_id=x.refund_id))
 THEN RAISE EXCEPTION 'home_settlement_refund_exactness_required' USING ERRCODE='55000';END IF;
 v_remaining:=h.quantity-v_returned;
 v_seller:=c.seller_per_unit_minor*v_remaining;v_comm:=c.commission_per_unit_minor*v_remaining;
 v_merchant:=c.merchant_per_unit_minor*v_remaining+CASE WHEN v_delivery_refunded=0 THEN c.merchant_delivery_fee_minor ELSE 0 END;
 v_tax:=c.tax_per_unit_minor*v_remaining;v_delivery:=CASE WHEN v_delivery_refunded=0 THEN c.delivery_partner_fee_minor ELSE 0 END;v_fee:=p_fee+p_fee_tax;
 IF c.provider_fee_bearer='MERCHANT' THEN v_merchant:=v_merchant-v_fee;ELSE v_comm:=v_comm-v_fee;END IF;
 IF v_merchant<0 OR v_comm<0 OR v_seller+v_comm+v_merchant+v_tax+v_delivery+v_fee<>j.amount_minor-v_refunded OR j.amount_minor-v_refunded<=v_fee
 THEN RAISE EXCEPTION 'commercial_home_settlement_net_or_contract_fee_invalid';END IF;
 RETURN jsonb_build_object('orderId',o.id,'contractId',NULL,'homeContractId',c.id,'paymentId',p.id,'captureEventId',j.payment_event_id,
 'merchantAccountId',c.merchant_account_id,'merchantReceivingOrgId',c.merchant_receiving_org_id,'bankAccountSha256',c.bank_binding_sha256,
 'providerPaymentId',j.provider_payment_id,'capturedMinor',j.amount_minor,'refundedMinor',v_refunded,'providerFeeMinor',p_fee,'providerFeeTaxMinor',p_fee_tax,
 'sellerPayableMinor',v_seller,'commissionPayableMinor',v_comm,'merchantServicePayableMinor',v_merchant,'taxLiabilityMinor',v_tax,'counterPayableMinor',0,'deliveryPayableMinor',v_delivery,'currency','INR');
END $$;
REVOKE ALL ON FUNCTION marketplace.guard_city_commercial_home_return_policy(),marketplace.lock_city_commercial_home_return_context(uuid),marketplace.lock_city_commercial_home_return_staff(uuid,uuid,text,uuid),marketplace.city_commercial_home_return_received_current(uuid),marketplace.guard_city_commercial_home_return_lot_hold(),marketplace.city_commercial_home_refund_actor(uuid,uuid,text),marketplace.city_commercial_home_refund_quote(uuid,uuid),marketplace.city_commercial_home_refund_review_current(uuid,jsonb),marketplace.request_my_city_commercial_home_return(uuid,uuid,integer,text,boolean),marketplace.approve_city_commercial_home_return(uuid,uuid,uuid,integer,text,boolean),marketplace.receive_city_commercial_home_return(uuid,uuid,uuid,integer,text,text,boolean),marketplace.quote_my_city_commercial_home_refund(uuid,text),marketplace.approve_my_city_commercial_home_refund(uuid,uuid,text,bigint,text,boolean),marketplace.read_my_city_commercial_home_return(uuid),marketplace.commercial_refund_worker_claim(uuid,text,text),marketplace.city_commercial_home_settlement_calculation(uuid,bigint,bigint) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.request_my_city_commercial_home_return(uuid,uuid,integer,text,boolean),marketplace.approve_city_commercial_home_return(uuid,uuid,uuid,integer,text,boolean),marketplace.receive_city_commercial_home_return(uuid,uuid,uuid,integer,text,text,boolean),marketplace.quote_my_city_commercial_home_refund(uuid,text),marketplace.approve_my_city_commercial_home_refund(uuid,uuid,text,bigint,text,boolean),marketplace.read_my_city_commercial_home_return(uuid) TO authenticated;
CREATE OR REPLACE FUNCTION marketplace.commercial_gateway_record_evidence(
 p_provider_account_id text,p_mode text,p_kind text,p_provider_event_id text,p_digest text,
 p_payment_id uuid,p_order_id uuid,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,marketplace
AS $$
DECLARE a marketplace.commercial_merchant_accounts; o marketplace.orders; p marketplace.payments;
 i marketplace.commercial_payment_intents; v_prior marketplace.commercial_provider_evidence;
 v_capture marketplace.commercial_capture_journal; v_refund marketplace.refunds;
 v_refund_binding marketplace.commercial_refund_bindings; v_refunded bigint;
 v_source text; v_event_id uuid; v_evidence_id uuid; v_pay_ref text; v_provider_order text;
 v_amount bigint; v_currency char(3); v_total_refunded bigint; v_state text; v_captured boolean;
 v_refund_id uuid; v_refund_ref text; v_refund_amount bigint; v_refund_state text; v_refund_currency char(3);
 v_capture_disposition text:='NONE'; v_refund_disposition text:='NONE';
 v_result text:='COMMITTED'; v_post_capture boolean:=false; v_post_refund boolean:=false;
 v_credit text; v_prior_capture_count integer; v_exact boolean;
BEGIN
 IF p_kind NOT IN('PAYMENT_FETCH','REFUND_FETCH','CHECKOUT_FETCH','REFUND_QUERY','UNBOUND_PROVIDER_EVENT','PROVIDER_REVIEW')
  OR p_provider_event_id IS NULL OR p_provider_event_id !~ '^[A-Za-z0-9_-]{1,180}$'
  OR p_digest IS NULL OR p_digest !~ '^[0-9a-f]{64}$'
  OR jsonb_typeof(p_data) IS DISTINCT FROM 'object' OR octet_length(p_data::text)>4096
  OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_data) AS k
   WHERE k NOT IN('providerPaymentId','providerOrderId','amountMinor','currency','providerState','captured',
     'amountRefundedMinor','captureCandidate','providerRefundId','refundId','refundMinor','refundCurrency','refundState','refundCandidate','event'))
  OR (p_data?'event' AND (jsonb_typeof(p_data->'event') IS DISTINCT FROM 'string' OR p_data->>'event' !~ '^[a-z.]{1,64}$'))
  OR (p_payment_id IS NULL)<>(p_order_id IS NULL)
 THEN RAISE EXCEPTION 'commercial_provider_evidence_invalid' USING ERRCODE='22023'; END IF;
 v_source:=CASE p_kind WHEN 'CHECKOUT_FETCH' THEN 'CHECKOUT' WHEN 'REFUND_QUERY' THEN 'REFUND_QUERY' ELSE 'WEBHOOK' END;
 SELECT * INTO STRICT a FROM marketplace.commercial_merchant_accounts WHERE provider='RAZORPAY'
  AND mode=p_mode AND provider_account_id=p_provider_account_id;
 IF NOT marketplace.commercial_merchant_account_is_current(a.id,p_mode,false)
 THEN RAISE EXCEPTION 'commercial_verification_disabled' USING ERRCODE='42501'; END IF;

 -- Serialize canonical updates and holds using order before payment and actor/scope.
 IF p_payment_id IS NOT NULL THEN
   SELECT * INTO STRICT o FROM marketplace.orders WHERE id=p_order_id FOR UPDATE;
   SELECT * INTO STRICT p FROM marketplace.payments WHERE id=p_payment_id AND order_id=o.id FOR UPDATE;
   SELECT * INTO STRICT i FROM marketplace.commercial_payment_intents WHERE payment_id=p.id AND order_id=o.id FOR UPDATE;
   IF i.merchant_account_id<>a.id OR p.payment_provider<>'RAZORPAY' OR i.provider_order_id IS NULL
      OR p_kind IN('UNBOUND_PROVIDER_EVENT','PROVIDER_REVIEW')
      OR to_regclass('marketplace.city_commercial_checkout_orders') IS NULL
   THEN RAISE EXCEPTION 'commercial_evidence_payment_scope_mismatch' USING ERRCODE='42501'; END IF;
   IF NOT EXISTS(SELECT 1 FROM marketplace.commercial_gateway_order_context(o.id) q WHERE q.merchant_scope_id=i.merchant_scope_id AND q.mode=p_mode AND q.amount_minor=p.amount*100)
   THEN RAISE EXCEPTION 'commercial_evidence_provenance_mismatch' USING ERRCODE='42501'; END IF;
 END IF;
 PERFORM 1 FROM marketplace.commercial_merchant_accounts WHERE id=a.id FOR SHARE;
 IF NOT marketplace.commercial_merchant_account_is_current(a.id,p_mode,false)
 THEN RAISE EXCEPTION 'commercial_verification_disabled' USING ERRCODE='42501'; END IF;

 SELECT * INTO v_prior FROM marketplace.commercial_provider_evidence WHERE merchant_account_id=a.id AND source=v_source
    AND provider_event_id=p_provider_event_id;
 IF FOUND THEN
   IF v_prior.digest<>p_digest OR v_prior.payment_id IS DISTINCT FROM p_payment_id OR v_prior.order_id IS DISTINCT FROM p_order_id
     THEN RAISE EXCEPTION 'commercial_event_conflicting_replay' USING ERRCODE='22023'; END IF;
   RETURN jsonb_build_object('result','DUPLICATE');
 END IF;
 IF EXISTS(SELECT 1 FROM marketplace.commercial_provider_evidence WHERE merchant_account_id=a.id AND source=v_source AND digest=p_digest)
 THEN RETURN jsonb_build_object('result','DUPLICATE'); END IF;

 IF p_payment_id IS NULL THEN
   -- Retain only type and canonical-shaped references. Raw events/PII never stored.
   IF p_kind NOT IN('UNBOUND_PROVIDER_EVENT','PROVIDER_REVIEW')
      OR NOT p_data?'event'
      OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_data) AS k WHERE k NOT IN('event','providerPaymentId','providerOrderId','refundId'))
      OR (p_data?'providerPaymentId' AND COALESCE(p_data->>'providerPaymentId','') !~ '^pay_[A-Za-z0-9]{1,100}$')
      OR (p_data?'providerOrderId' AND COALESCE(p_data->>'providerOrderId','') !~ '^order_[A-Za-z0-9]{1,100}$')
      OR (p_data?'refundId' AND p_data->>'refundId' IS NOT NULL AND p_data->>'refundId' !~ '^rfnd_[A-Za-z0-9]{1,100}$')
   THEN RAISE EXCEPTION 'commercial_unbound_review_invalid'; END IF;
   v_result:='REVIEW';
 ELSE
   v_pay_ref:=p_data->>'providerPaymentId'; v_provider_order:=p_data->>'providerOrderId';
   IF v_pay_ref IS NULL OR v_pay_ref !~ '^pay_[A-Za-z0-9]{1,100}$'
      OR v_provider_order IS DISTINCT FROM i.provider_order_id
      OR COALESCE(p_data->>'amountMinor','') !~ '^[0-9]{1,13}$'
      OR COALESCE(p_data->>'amountRefundedMinor','') !~ '^[0-9]{1,13}$'
      OR COALESCE(p_data->>'currency','') !~ '^[A-Z]{3}$'
      OR COALESCE(p_data->>'providerState','') NOT IN('created','authorized','captured','refunded','failed')
      OR jsonb_typeof(p_data->'amountMinor') IS DISTINCT FROM 'number'
      OR jsonb_typeof(p_data->'amountRefundedMinor') IS DISTINCT FROM 'number'
      OR jsonb_typeof(p_data->'captured') IS DISTINCT FROM 'boolean'
      OR (p_data?'captureCandidate' AND jsonb_typeof(p_data->'captureCandidate') IS DISTINCT FROM 'boolean')
   THEN RAISE EXCEPTION 'commercial_bound_evidence_invalid'; END IF;
   v_amount:=(p_data->>'amountMinor')::bigint; v_currency:=(p_data->>'currency')::char(3);
   v_total_refunded:=(p_data->>'amountRefundedMinor')::bigint; v_state:=p_data->>'providerState';
   v_captured:=(p_data->>'captured')::boolean;
   IF v_amount<=0 OR v_total_refunded>v_amount THEN RAISE EXCEPTION 'commercial_provider_amount_invalid'; END IF;
   v_exact:=v_amount=p.amount*100 AND v_currency=p.currency AND p.amount=o.grand_total AND p.currency=o.currency;
   v_event_id:=gen_random_uuid();

   SELECT * INTO v_capture FROM marketplace.commercial_capture_journal WHERE merchant_account_id=a.id AND provider_payment_id=v_pay_ref;
   IF FOUND THEN
     IF v_capture.payment_id<>p.id OR v_capture.amount_minor<>v_amount OR v_capture.currency<>v_currency
     THEN RAISE EXCEPTION 'commercial_provider_capture_conflict' USING ERRCODE='22023'; END IF;
     v_capture_disposition:=CASE WHEN v_captured AND v_state IN('captured','refunded') AND v_exact THEN 'DUPLICATE' ELSE 'REVIEW' END;
     IF v_capture_disposition='REVIEW' THEN v_result:='REVIEW'; END IF;
   ELSIF v_captured AND v_state IN('captured','refunded') THEN
     SELECT count(*) INTO v_prior_capture_count FROM marketplace.commercial_capture_journal WHERE payment_id=p.id;
     v_post_capture:=true;
     -- Current proof/stock/counter + merchant role locks. No reliance on browser
     -- captureCandidate flag. New actual capture with any uncertainty goes suspense.
     IF v_prior_capture_count=0 AND v_exact AND v_total_refunded=0 AND v_state='captured'
        AND i.state='OPEN' AND o.order_status='PAYMENT_PENDING'
        AND p.payment_status IN('PENDING','AUTHORIZED')
        AND marketplace.lock_commercial_merchant_scope_current(i.merchant_scope_id,o.seller_organisation_id,p_mode,false)
        AND marketplace.commercial_order_is_current(o.id,false)
        AND NOT EXISTS(SELECT 1 FROM marketplace.payments other WHERE other.order_id=o.id AND other.id<>p.id
          AND other.payment_status IN('CAPTURED','PARTIALLY_REFUNDED','REFUNDED'))
     THEN v_capture_disposition:='ALLOCATE';v_credit:='ORDER_FUNDS_PENDING_ALLOCATION';
     ELSE v_capture_disposition:='SUSPENSE';v_credit:='PAYMENT_REVIEW_SUSPENSE';v_result:='REVIEW';
     END IF;
   ELSE
     v_capture_disposition:=CASE WHEN v_exact AND NOT v_captured AND v_state IN('created','authorized','failed') THEN 'OBSERVED' ELSE 'REVIEW' END;
     IF v_capture_disposition='REVIEW' THEN v_result:='REVIEW'; END IF;
   END IF;

   IF p_kind IN('REFUND_FETCH','REFUND_QUERY') THEN
     v_refund_ref:=p_data->>'providerRefundId';v_refund_state:=p_data->>'refundState';
     IF v_refund_ref IS NULL OR v_refund_ref !~ '^rfnd_[A-Za-z0-9]{1,100}$'
       OR COALESCE(p_data->>'refundMinor','') !~ '^[0-9]{1,13}$'
       OR jsonb_typeof(p_data->'refundMinor') IS DISTINCT FROM 'number'
       OR COALESCE(v_refund_state,'') NOT IN('pending','processed','failed')
       OR COALESCE(p_data->>'refundCurrency','') !~ '^[A-Z]{3}$'
       OR (p_data->>'refundId' IS NOT NULL AND p_data->>'refundId' !~ '^[a-f0-9-]{36}$')
       OR (p_data?'refundCandidate' AND jsonb_typeof(p_data->'refundCandidate') IS DISTINCT FROM 'boolean')
     THEN RAISE EXCEPTION 'commercial_refund_evidence_invalid'; END IF;
     v_refund_amount:=(p_data->>'refundMinor')::bigint; v_refund_currency:=(p_data->>'refundCurrency')::char(3);
     IF v_refund_amount<=0 THEN RAISE EXCEPTION 'commercial_refund_evidence_amount_invalid'; END IF;
     v_refund_id:=(p_data->>'refundId')::uuid;
     SELECT * INTO v_refund_binding FROM marketplace.commercial_refund_bindings
      WHERE merchant_account_id=a.id AND provider_refund_id=v_refund_ref AND refund_id=v_refund_id;
     IF NOT FOUND OR v_capture.payment_event_id IS NULL OR v_refund_binding.capture_event_id<>v_capture.payment_event_id
       OR v_refund_state<>'processed' OR v_total_refunded<v_refund_amount OR v_refund_currency<>v_currency OR v_refund_amount>v_amount
       OR v_refund_binding.approved_by=i.buyer_user_id OR v_refund_binding.approved_at>clock_timestamp()
       OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles r WHERE r.user_id=v_refund_binding.approved_by
          AND r.platform_role IN('FINANCE','OPERATIONS_ADMIN','SUPER_ADMIN') AND r.revoked_at IS NULL AND r.granted_at<=v_refund_binding.approved_at)
       OR EXISTS(SELECT 1 FROM marketplace.organisation_members m WHERE m.organisation_id=o.seller_organisation_id AND m.user_id=v_refund_binding.approved_by AND m.membership_status='ACTIVE')
     THEN v_refund_disposition:='REVIEW';v_result:='REVIEW';
     ELSE
       SELECT * INTO STRICT v_refund FROM marketplace.refunds WHERE id=v_refund_binding.refund_id FOR UPDATE;
       IF v_refund.payment_id<>p.id OR v_refund.order_id<>o.id OR v_refund.provider_refund_reference IS DISTINCT FROM v_refund_ref
         OR v_refund.amount*100<>v_refund_amount OR v_currency<>v_capture.currency
       THEN RAISE EXCEPTION 'commercial_refund_conflicting_reference'; END IF;
       IF EXISTS(SELECT 1 FROM marketplace.commercial_refund_journal WHERE refund_id=v_refund.id) THEN
         IF NOT EXISTS(SELECT 1 FROM marketplace.commercial_refund_journal WHERE refund_id=v_refund.id
           AND capture_event_id=v_capture.payment_event_id AND amount_minor=v_refund_amount AND currency=v_currency)
         THEN RAISE EXCEPTION 'commercial_refund_conflicting_replay'; END IF;
         v_refund_disposition:='DUPLICATE';
       ELSIF v_refund.refund_status<>'PROCESSING' THEN v_refund_disposition:='REVIEW';v_result:='REVIEW';
       ELSE
         SELECT COALESCE(sum(amount_minor),0) INTO v_refunded FROM marketplace.commercial_refund_journal
          WHERE capture_event_id=v_capture.payment_event_id;
         IF v_refunded+v_refund_amount>v_capture.amount_minor OR v_total_refunded<v_refunded+v_refund_amount
           OR (EXISTS(SELECT 1 FROM marketplace.city_commercial_home_checkout_orders WHERE order_id=o.id) AND v_total_refunded<>v_refunded+v_refund_amount)
          THEN v_refund_disposition:='REVIEW';v_result:='REVIEW';
         ELSE v_refund_disposition:='CONFIRMED';v_post_refund:=true; END IF;
       END IF;
     END IF;
   ELSIF EXISTS(SELECT 1 FROM jsonb_object_keys(p_data) k WHERE k IN('providerRefundId','refundId','refundMinor','refundCurrency','refundState','refundCandidate'))
   THEN RAISE EXCEPTION 'commercial_payment_has_refund_fields';
   END IF;
 END IF;

 -- A deferred exact FK permits immutable evidence dedup before canonical event
 -- insert; a conflict can never write a second journal or change money.
 INSERT INTO marketplace.commercial_provider_evidence(merchant_account_id,source,kind,provider_event_id,digest,payment_id,order_id,payment_event_id,
 evidence,capture_disposition,refund_disposition,result)
 VALUES(a.id,v_source,p_kind,p_provider_event_id,p_digest,p_payment_id,p_order_id,v_event_id,p_data,v_capture_disposition,v_refund_disposition,v_result)
 ON CONFLICT DO NOTHING RETURNING id INTO v_evidence_id;
 IF NOT FOUND THEN
   SELECT * INTO v_prior FROM marketplace.commercial_provider_evidence WHERE merchant_account_id=a.id AND source=v_source AND provider_event_id=p_provider_event_id;
   IF FOUND AND (v_prior.digest<>p_digest OR v_prior.payment_id IS DISTINCT FROM p_payment_id OR v_prior.order_id IS DISTINCT FROM p_order_id)
   THEN RAISE EXCEPTION 'commercial_event_conflicting_replay'; END IF;
   RETURN jsonb_build_object('result','DUPLICATE');
 END IF;
 IF p_payment_id IS NOT NULL THEN
  INSERT INTO marketplace.payment_events(id,payment_id,provider_event_id,event_type,signature_verified,raw_event_hash)
  VALUES(v_event_id,p.id,'RAZORPAY:'||a.id||':'||v_source||':'||p_provider_event_id,p_kind,true,p_digest);
  IF v_post_capture THEN
    INSERT INTO marketplace.commercial_capture_journal(payment_event_id,payment_id,merchant_account_id,provider_payment_id,amount_minor,currency,credit_account)
    VALUES(v_event_id,p.id,a.id,v_pay_ref,v_amount,v_currency,v_credit);
    IF v_capture_disposition='ALLOCATE' THEN
      UPDATE marketplace.payments SET payment_status='CAPTURED',provider_payment_reference=v_pay_ref WHERE id=p.id;
    END IF;
  ELSIF v_capture_disposition='OBSERVED' AND v_state='authorized' AND p.payment_status='PENDING'
    AND NOT EXISTS(SELECT 1 FROM marketplace.commercial_capture_journal j WHERE j.payment_id=p.id) THEN
    UPDATE marketplace.payments SET payment_status='AUTHORIZED' WHERE id=p.id;
  END IF;
  IF v_post_refund THEN
    INSERT INTO marketplace.commercial_refund_journal(refund_id,capture_event_id,payment_event_id,amount_minor,currency)
     VALUES(v_refund.id,v_capture.payment_event_id,v_event_id,v_refund_amount,v_currency);
    UPDATE marketplace.refunds SET refund_status='REFUNDED' WHERE id=v_refund.id;
    -- Only canonical primary allocation drives canonical payment refund state.
    IF v_capture.credit_account='ORDER_FUNDS_PENDING_ALLOCATION' AND p.provider_payment_reference=v_pay_ref THEN
      UPDATE marketplace.payments SET payment_status=CASE WHEN v_refunded+v_refund_amount=v_capture.amount_minor THEN 'REFUNDED' ELSE 'PARTIALLY_REFUNDED' END
       WHERE id=p.id AND payment_status IN('CAPTURED','PARTIALLY_REFUNDED');
    END IF;
  END IF;
 END IF;
 RETURN jsonb_build_object('result',v_result);
END $$;
REVOKE ALL ON FUNCTION marketplace.commercial_gateway_record_evidence(text,text,text,text,text,uuid,uuid,jsonb) FROM PUBLIC,anonymous,authenticated;
CREATE FUNCTION marketplace.guard_city_commercial_home_refund_intent_provenance() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,marketplace AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM marketplace.city_commercial_home_return_requests WHERE return_id=NEW.return_id) THEN
  IF NEW.pickup_fee_minor<>0 OR NEW.cancellation_order_id IS NOT NULL OR NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_home_refund_authorizations a WHERE a.return_id=NEW.return_id AND a.refund_id=NEW.refund_id AND (a.quote->>'deliveryFeeMinor')::bigint=NEW.home_delivery_fee_minor AND (a.quote->>'quantity')::numeric=NEW.approved_quantity AND (a.quote->>'amountMinor')::bigint=NEW.amount_minor AND (a.quote->>'captureEventId')::uuid=NEW.capture_event_id AND (a.quote->>'merchantAccountId')::uuid=NEW.merchant_account_id AND NEW.prior_refunded_minor=0)
  THEN RAISE EXCEPTION 'home_refund_intent_provenance_invalid' USING ERRCODE='55000';END IF;
 ELSIF NEW.home_delivery_fee_minor<>0 THEN RAISE EXCEPTION 'home_refund_fee_not_pickup' USING ERRCODE='55000';END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER commercial_home_refund_intent_provenance BEFORE INSERT ON marketplace.city_commercial_refund_intents FOR EACH ROW EXECUTE FUNCTION marketplace.guard_city_commercial_home_refund_intent_provenance();
REVOKE ALL ON FUNCTION marketplace.guard_city_commercial_home_refund_intent_provenance() FROM PUBLIC,anonymous,authenticated;
COMMIT;
