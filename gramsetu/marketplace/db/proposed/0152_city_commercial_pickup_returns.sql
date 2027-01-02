-- Actual-capable non-food City return-to-original-counter, default disabled.
-- 0149 checkout, 0147 delivery and 0019 immutable custody are prerequisites.
-- No refund creation, payout, provider call, stock release or policy invention.
BEGIN;

CREATE TABLE marketplace.city_commercial_return_policies(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 offer_scope_id uuid NOT NULL UNIQUE REFERENCES marketplace.city_commercial_offer_scopes(id),
 terms_sha256 text NOT NULL CHECK(terms_sha256~'^[0-9a-f]{64}$'),
 general_days integer NOT NULL CHECK(general_days BETWEEN 3 AND 365),
 wrong_damaged_days integer NOT NULL CHECK(wrong_damaged_days BETWEEN 7 AND 365),
 return_collection_fee_minor bigint NOT NULL CHECK(return_collection_fee_minor=0),
 pickup_fee_refund_rule text NOT NULL CHECK(pickup_fee_refund_rule IN ('NONE','ON_FULL_ORDER_RETURN','REVIEW_REQUIRED')),
 approval_evidence_sha256 text NOT NULL CHECK(approval_evidence_sha256~'^[0-9a-f]{64}$'),
 verified_by uuid NOT NULL REFERENCES neon_auth."user"(id),
 approved_by uuid NOT NULL REFERENCES neon_auth."user"(id),
 verified_at timestamptz NOT NULL CHECK(isfinite(verified_at)),
 approved_at timestamptz NOT NULL CHECK(isfinite(approved_at)),
 valid_until timestamptz NOT NULL CHECK(isfinite(valid_until)),
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK(verified_by<>approved_by AND verified_at<=approved_at AND approved_at<valid_until)
);
CREATE FUNCTION marketplace.check_city_commercial_return_policy_insert() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_offer_scopes s WHERE s.id=NEW.offer_scope_id
  AND s.terms_sha256=NEW.terms_sha256 AND s.category_class IN ('VILLAGE_NONFOOD','MP_ART_HANDLOOM'))
 OR NEW.approved_at>clock_timestamp()
 OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles r WHERE r.user_id=NEW.verified_by AND r.platform_role='VERIFIER' AND r.revoked_at IS NULL)
 OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles r WHERE r.user_id=NEW.approved_by AND r.platform_role='OPERATIONS_ADMIN' AND r.revoked_at IS NULL)
 OR EXISTS(SELECT 1 FROM marketplace.city_commercial_offer_scopes s JOIN marketplace.seller_listings listing ON listing.id=s.listing_id
    JOIN marketplace.organisation_members m ON m.organisation_id=listing.organisation_id
    WHERE s.id=NEW.offer_scope_id AND m.user_id IN (NEW.verified_by,NEW.approved_by) AND m.membership_status='ACTIVE')
 THEN RAISE EXCEPTION 'commercial_return_policy_review_required' USING ERRCODE='42501'; END IF;
 NEW.recorded_at:=clock_timestamp();
 RETURN NEW;
END $$;
CREATE TRIGGER city_commercial_return_policy_insert BEFORE INSERT ON marketplace.city_commercial_return_policies
FOR EACH ROW EXECUTE FUNCTION marketplace.check_city_commercial_return_policy_insert();

-- Explicit return-only scope independent of sales activation. A closed/suspended
-- sales offer does not cancel a paid customer's historical return rights.
CREATE TABLE marketplace.city_commercial_return_staff_authorizations(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 pickup_approval_id uuid NOT NULL REFERENCES marketplace.partner_pickup_site_approvals(id),
 organisation_member_id uuid NOT NULL REFERENCES marketplace.organisation_members(id),
 operation text NOT NULL CHECK(operation IN ('REVIEW','RECEIVE')),
 approval_evidence_sha256 text NOT NULL CHECK(approval_evidence_sha256~'^[0-9a-f]{64}$'),
 authorized_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 valid_until timestamptz NOT NULL,
 revoked_at timestamptz,
 CHECK(isfinite(valid_until) AND valid_until>authorized_at),
 CHECK(revoked_at IS NULL OR revoked_at>=authorized_at)
);
CREATE UNIQUE INDEX city_commercial_return_staff_current_idx ON marketplace.city_commercial_return_staff_authorizations(pickup_approval_id,organisation_member_id,operation) WHERE revoked_at IS NULL;
CREATE FUNCTION marketplace.guard_city_commercial_return_staff_authorization() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
BEGIN
 IF TG_OP<>'UPDATE' THEN RAISE EXCEPTION 'commercial_return_staff_history_immutable' USING ERRCODE='55000'; END IF;
 IF OLD.revoked_at IS NOT NULL OR NEW.revoked_at IS NULL OR (to_jsonb(OLD)-'revoked_at') IS DISTINCT FROM (to_jsonb(NEW)-'revoked_at') THEN
  RAISE EXCEPTION 'commercial_return_staff_history_immutable' USING ERRCODE='55000';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER city_commercial_return_staff_history BEFORE UPDATE OR DELETE ON marketplace.city_commercial_return_staff_authorizations
FOR EACH ROW EXECUTE FUNCTION marketplace.guard_city_commercial_return_staff_authorization();
CREATE TRIGGER city_commercial_return_staff_no_truncate BEFORE TRUNCATE ON marketplace.city_commercial_return_staff_authorizations
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.guard_city_commercial_return_staff_authorization();

CREATE TABLE marketplace.city_commercial_return_requests(
 return_id uuid PRIMARY KEY REFERENCES marketplace.returns(id),
 policy_id uuid NOT NULL REFERENCES marketplace.city_commercial_return_policies(id),
 requested_quantity numeric(12,3) NOT NULL CHECK(requested_quantity>0 AND requested_quantity<=100 AND requested_quantity=trunc(requested_quantity)),
 reason_code text NOT NULL CHECK(reason_code IN ('CHANGE_OF_MIND','WRONG_ITEM','DAMAGED')),
 private_note text CHECK(private_note IS NULL OR length(private_note)<=240),
 actor_user_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 requested_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE marketplace.city_commercial_return_reviews(
 return_id uuid PRIMARY KEY REFERENCES marketplace.city_commercial_return_requests(return_id),
 reviewer_user_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 staff_authorization_id uuid NOT NULL REFERENCES marketplace.city_commercial_return_staff_authorizations(id),
 request_id uuid NOT NULL UNIQUE,
 reviewed_quantity numeric(12,3) NOT NULL CHECK(reviewed_quantity>0),
 approval_evidence_sha256 text NOT NULL CHECK(approval_evidence_sha256~'^[0-9a-f]{64}$'),
 reviewed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE marketplace.city_commercial_return_receipt_attestations(
 return_id uuid PRIMARY KEY REFERENCES marketplace.return_receipts(return_id),
 receiver_user_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 staff_authorization_id uuid NOT NULL REFERENCES marketplace.city_commercial_return_staff_authorizations(id),
 request_id uuid NOT NULL UNIQUE,
 received_quantity numeric(12,3) NOT NULL CHECK(received_quantity>0),
 physical_condition text NOT NULL CHECK(physical_condition IN ('INTACT','DAMAGED','WRONG_ITEM','SAFETY_HOLD')),
 evidence_sha256 text NOT NULL CHECK(evidence_sha256~'^[0-9a-f]{64}$'),
 received_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

-- The lot's SKU remains the expected original-line provenance reference. A
-- WRONG_ITEM or damage observation is not an assertion of its actual identity.
-- All commercial returned stock remains non-sellable until a separate verified
-- commercial inspection/release migration is explicitly introduced.
CREATE FUNCTION marketplace.guard_city_commercial_return_lot_hold()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
BEGIN
 IF (NEW.quantity_available>0 OR NEW.lot_status IN ('AVAILABLE','RESERVED')) AND EXISTS(
   SELECT 1 FROM marketplace.return_receipts receipt
   JOIN marketplace.city_commercial_return_receipt_attestations attestation ON attestation.return_id=receipt.return_id
   WHERE receipt.quarantine_lot_id=NEW.id) THEN
   RAISE EXCEPTION 'commercial_return_lot_requires_separate_release' USING ERRCODE='55000';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER city_commercial_return_lot_hold BEFORE UPDATE OF quantity_available,lot_status ON marketplace.inventory_lots
 FOR EACH ROW EXECUTE FUNCTION marketplace.guard_city_commercial_return_lot_hold();

CREATE FUNCTION marketplace.reject_city_commercial_return_rewrite() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$ BEGIN RAISE EXCEPTION 'commercial_return_history_immutable' USING ERRCODE='55000'; END $$;
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['city_commercial_return_policies','city_commercial_return_staff_authorizations','city_commercial_return_requests','city_commercial_return_reviews','city_commercial_return_receipt_attestations'] LOOP
  EXECUTE format('ALTER TABLE marketplace.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON marketplace.%I FROM PUBLIC,anonymous,authenticated',t);
 END LOOP;
 FOREACH t IN ARRAY ARRAY['city_commercial_return_policies','city_commercial_return_requests','city_commercial_return_reviews','city_commercial_return_receipt_attestations'] LOOP
  EXECUTE format('CREATE TRIGGER commercial_return_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.%I FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_return_rewrite()',t);
 END LOOP;
END $$;

CREATE FUNCTION marketplace.lock_city_commercial_return_staff(p_scope uuid,p_operation text) RETURNS uuid
LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=marketplace.current_auth_user_id(); grant_id uuid;
BEGIN
 IF actor IS NULL OR p_operation IS NULL OR p_operation NOT IN ('REVIEW','RECEIVE') THEN
  RAISE EXCEPTION 'commercial_return_staff_scope_required' USING ERRCODE='42501'; END IF;
 SELECT grant_row.id INTO grant_id FROM marketplace.city_commercial_return_staff_authorizations grant_row
 JOIN marketplace.partner_pickup_site_approvals approval ON approval.id=grant_row.pickup_approval_id
 JOIN marketplace.inventory_locations loc ON loc.id=approval.pickup_location_id
 JOIN marketplace.partner_profiles partner ON partner.id=approval.pickup_partner_id
 JOIN marketplace.organisation_members member ON member.id=grant_row.organisation_member_id
 JOIN marketplace.organisations org ON org.id=member.organisation_id
 WHERE grant_row.pickup_approval_id=p_scope AND grant_row.operation=p_operation
 AND grant_row.revoked_at IS NULL AND grant_row.valid_until>clock_timestamp()
 AND member.user_id=actor AND member.membership_status='ACTIVE'
 AND ((p_operation='REVIEW' AND member.organisation_id=approval.seller_organisation_id
   AND org.organisation_status IN ('VERIFIED','ACTIVE','SUSPENDED') AND member.member_role IN ('OWNER','ADMIN','SELLER_OPERATOR'))
 OR (p_operation='RECEIVE' AND member.organisation_id=partner.organisation_id AND member.organisation_id=loc.organisation_id
   AND org.organisation_status IN ('VERIFIED','ACTIVE') AND loc.location_status='ACTIVE'
   AND partner.capability_status='ACTIVE' AND member.member_role IN ('OWNER','ADMIN','PARTNER_OPERATOR','INVENTORY_OPERATOR')))
 FOR SHARE OF grant_row,approval,loc,partner,member,org;
 IF grant_id IS NULL THEN RAISE EXCEPTION 'commercial_return_staff_scope_required' USING ERRCODE='42501'; END IF;
 RETURN grant_id;
END $$;

-- Historical delivery proof, not current sale eligibility. Recheck immutable
-- 0149 checkout, 0147 pack/handover, 0022 assignment and original line/stock/dispatch.
CREATE FUNCTION marketplace.lock_city_commercial_delivered_return_context(p_order_id uuid)
RETURNS TABLE(order_status text,customer_profile_id uuid,buyer_id uuid,seller_id uuid,
 line_id uuid,stock_id uuid,dispatch_id uuid,site_id uuid,approval_id uuid,assignment_id uuid,
 delivered_quantity numeric,delivered_at timestamptz,policy_id uuid,general_days int,wrong_damaged_days int)
LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE o marketplace.orders;
BEGIN
 SELECT * INTO o FROM marketplace.orders WHERE id=p_order_id FOR UPDATE;
 IF NOT FOUND OR o.order_status NOT IN ('DELIVERED','RETURN_REQUESTED','RETURNED','REFUND_PENDING','REFUNDED','DISPUTED') THEN
   RAISE EXCEPTION 'commercial_return_unavailable' USING ERRCODE='42501'; END IF;
 IF (SELECT count(*) FROM marketplace.order_lines WHERE order_id=o.id)<>1 THEN
   RAISE EXCEPTION 'commercial_return_unavailable' USING ERRCODE='42501'; END IF;
 RETURN QUERY SELECT o.order_status,o.customer_profile_id,buyer.user_id,o.seller_organisation_id,line.id,stock.id,movement.id,
  checkout.pickup_location_id,checkout.pickup_approval_id,plan.pickup_assignment_id,line.quantity,handover.handed_over_at,
  policy.id,policy.general_days,policy.wrong_damaged_days
 FROM marketplace.city_commercial_checkout_orders checkout
 JOIN marketplace.city_commercial_offer_scopes scope ON scope.id=checkout.offer_scope_id
 JOIN marketplace.city_commercial_return_policies policy ON policy.offer_scope_id=scope.id AND policy.terms_sha256=scope.terms_sha256
  AND policy.approved_at<=checkout.created_at AND policy.recorded_at<=checkout.created_at AND policy.valid_until>=checkout.created_at
  AND checkout.reviewed_quote->>'terms_sha256'=policy.terms_sha256
 JOIN marketplace.customer_profiles buyer ON buyer.id=o.customer_profile_id
 JOIN marketplace.order_lines line ON line.order_id=o.id AND line.seller_listing_id=checkout.listing_id AND line.quantity=checkout.quantity
 JOIN marketplace.stock_reservations stock ON stock.id=checkout.stock_reservation_id AND stock.order_line_id=line.id
  AND stock.quantity=line.quantity AND stock.consumed_at IS NOT NULL AND stock.released_at IS NULL
 JOIN marketplace.inventory_lots source ON source.id=stock.inventory_lot_id AND source.organisation_id=o.seller_organisation_id
  AND source.product_sku_id=line.product_sku_id AND source.inventory_location_id=checkout.pickup_location_id
 JOIN marketplace.inventory_movements movement ON movement.inventory_lot_id=source.id AND movement.movement_type='DISPATCH'
  AND movement.reference_type='ORDER_LINE' AND movement.reference_id=line.id AND movement.quantity_delta=-line.quantity
 JOIN marketplace.assisted_pickup_plans plan ON plan.stock_reservation_id=stock.id AND plan.customer_profile_id=o.customer_profile_id
  AND plan.pickup_location_id=checkout.pickup_location_id AND plan.partner_site_approval_id=checkout.pickup_approval_id
 JOIN marketplace.partner_assignments assignment ON assignment.id=plan.pickup_assignment_id AND assignment.order_id=o.id
  AND assignment.partner_profile_id=checkout.pickup_partner_id AND assignment.assignment_type='PICKUP' AND assignment.assignment_status='COMPLETED'
 JOIN marketplace.assisted_pickup_handovers handover ON handover.stock_reservation_id=stock.id
 JOIN marketplace.city_commercial_pickup_pack_evidence packed ON packed.order_id=o.id AND packed.stock_reservation_id=stock.id
 WHERE checkout.order_id=o.id AND checkout.customer_profile_id=o.customer_profile_id AND checkout.seller_organisation_id=o.seller_organisation_id
  AND scope.category_class IN ('VILLAGE_NONFOOD','MP_ART_HANDLOOM')
  AND checkout.mode=(CASE WHEN current_database()~'^gramsetu_stock_test_[0-9a-f]{12}$' THEN 'test' ELSE 'live' END)
  AND EXISTS(SELECT 1 FROM marketplace.order_events e WHERE e.order_id=o.id AND e.next_status='DELIVERED' AND e.event_note='COMMERCIAL_PICKUP_DELIVERED')
  AND (SELECT count(*) FROM marketplace.inventory_movements m WHERE m.inventory_lot_id=source.id AND m.movement_type='DISPATCH' AND m.reference_type='ORDER_LINE' AND m.reference_id=line.id)=1
 FOR SHARE OF checkout,scope,policy,buyer,line,stock,source,movement,plan,assignment,handover,packed;
 IF NOT FOUND THEN RAISE EXCEPTION 'commercial_return_unavailable' USING ERRCODE='42501'; END IF;
END $$;

CREATE FUNCTION marketplace.request_my_city_commercial_return(p_order_id uuid,p_return_id uuid,p_quantity integer,p_reason_code text,p_note text,p_confirmed boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=marketplace.current_auth_user_id(); v record; prior record; v_left numeric; days int; note text:=nullif(btrim(p_note),'');
BEGIN
 IF actor IS NULL OR p_order_id IS NULL OR p_return_id IS NULL OR p_quantity IS NULL OR p_quantity NOT BETWEEN 1 AND 100
   OR p_reason_code IS NULL OR p_reason_code NOT IN ('CHANGE_OF_MIND','WRONG_ITEM','DAMAGED')
   OR length(note)>240 OR p_confirmed IS DISTINCT FROM true THEN
  RAISE EXCEPTION 'commercial_return_confirmation_required' USING ERRCODE='22023'; END IF;
 SELECT * INTO STRICT v FROM marketplace.lock_city_commercial_delivered_return_context(p_order_id);
 IF v.buyer_id<>actor THEN RAISE EXCEPTION 'commercial_return_unavailable' USING ERRCODE='42501'; END IF;
 SELECT r.order_id,r.order_line_id,r.customer_profile_id,q.* INTO prior FROM marketplace.returns r
 JOIN marketplace.city_commercial_return_requests q ON q.return_id=r.id WHERE r.id=p_return_id;
 IF FOUND THEN
  IF (prior.order_id,prior.order_line_id,prior.customer_profile_id,prior.policy_id,prior.requested_quantity,prior.reason_code,prior.private_note,prior.actor_user_id)
   IS DISTINCT FROM (p_order_id,v.line_id,v.customer_profile_id,v.policy_id,p_quantity::numeric,p_reason_code,note,actor) THEN
   RAISE EXCEPTION 'conflicting_commercial_return_request' USING ERRCODE='22023'; END IF;
  RETURN p_return_id;
 END IF;
 IF v.order_status NOT IN ('DELIVERED','RETURN_REQUESTED') THEN RAISE EXCEPTION 'commercial_return_order_requires_review' USING ERRCODE='55000'; END IF;
 days:=CASE WHEN p_reason_code='CHANGE_OF_MIND' THEN v.general_days ELSE v.wrong_damaged_days END;
 -- Exact elapsed local calendar interval from trusted delivery, no client clock.
 IF clock_timestamp()>v.delivered_at+make_interval(days=>days) THEN
  RAISE EXCEPTION 'commercial_return_window_requires_support_review' USING ERRCODE='55000'; END IF;
 SELECT v.delivered_quantity-COALESCE(sum(q.requested_quantity),0) INTO v_left
 FROM marketplace.returns r JOIN marketplace.city_commercial_return_requests q ON q.return_id=r.id
 WHERE r.order_id=p_order_id AND r.return_status<>'REJECTED';
 IF p_quantity>v_left OR EXISTS(SELECT 1 FROM marketplace.returns r WHERE r.order_id=p_order_id AND r.return_status IN ('REQUESTED','UNDER_REVIEW','APPROVED','PICKUP_PENDING')) THEN
  RAISE EXCEPTION 'commercial_return_quantity_or_open_case' USING ERRCODE='55000'; END IF;
 INSERT INTO marketplace.returns(id,order_id,order_line_id,customer_profile_id,return_reason)
 VALUES(p_return_id,p_order_id,v.line_id,v.customer_profile_id,p_reason_code);
 INSERT INTO marketplace.city_commercial_return_requests(return_id,policy_id,requested_quantity,reason_code,private_note,actor_user_id)
 VALUES(p_return_id,v.policy_id,p_quantity,p_reason_code,note,actor);
 IF v.order_status='DELIVERED' THEN
  UPDATE marketplace.orders SET order_status='RETURN_REQUESTED',updated_at=clock_timestamp() WHERE id=p_order_id AND order_status='DELIVERED';
  INSERT INTO marketplace.order_events(order_id,previous_status,next_status,actor_user_id,event_note)
  VALUES(p_order_id,'DELIVERED','RETURN_REQUESTED',actor,'COMMERCIAL_PICKUP_RETURN_REQUESTED');
 END IF;
 RETURN p_return_id;
END $$;

CREATE FUNCTION marketplace.approve_city_commercial_return(p_order_id uuid,p_return_id uuid,p_request_id uuid,p_quantity integer,p_evidence_sha256 text,p_confirmed boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=marketplace.current_auth_user_id(); v record; r marketplace.returns; q marketplace.city_commercial_return_requests; review marketplace.city_commercial_return_reviews; grant_id uuid;
BEGIN
 IF actor IS NULL OR p_request_id IS NULL OR p_quantity IS NULL OR p_quantity NOT BETWEEN 1 AND 100
  OR p_evidence_sha256 IS NULL OR p_evidence_sha256!~'^[0-9a-f]{64}$' OR p_confirmed IS DISTINCT FROM true THEN
  RAISE EXCEPTION 'commercial_return_review_confirmation_required' USING ERRCODE='22023'; END IF;
 SELECT * INTO STRICT v FROM marketplace.lock_city_commercial_delivered_return_context(p_order_id);
 grant_id:=marketplace.lock_city_commercial_return_staff(v.approval_id,'REVIEW');
 SELECT * INTO r FROM marketplace.returns WHERE id=p_return_id AND order_id=p_order_id AND order_line_id=v.line_id AND customer_profile_id=v.customer_profile_id FOR UPDATE;
 SELECT * INTO q FROM marketplace.city_commercial_return_requests WHERE return_id=p_return_id AND policy_id=v.policy_id FOR SHARE;
 IF r.id IS NULL OR q.return_id IS NULL OR actor=v.buyer_id THEN RAISE EXCEPTION 'commercial_return_unavailable' USING ERRCODE='42501'; END IF;
 SELECT * INTO review FROM marketplace.city_commercial_return_reviews WHERE return_id=p_return_id;
 IF FOUND THEN
  IF (review.reviewer_user_id,review.request_id,review.reviewed_quantity,review.approval_evidence_sha256)
    IS DISTINCT FROM (actor,p_request_id,p_quantity::numeric,p_evidence_sha256) THEN RAISE EXCEPTION 'conflicting_commercial_return_review' USING ERRCODE='22023'; END IF;
  RETURN p_return_id;
 END IF;
 IF v.order_status<>'RETURN_REQUESTED' OR r.return_status<>'REQUESTED' OR p_quantity<>q.requested_quantity THEN
  RAISE EXCEPTION 'commercial_return_review_quantity_or_state_changed' USING ERRCODE='55000'; END IF;
 INSERT INTO marketplace.city_commercial_return_reviews(return_id,reviewer_user_id,staff_authorization_id,request_id,reviewed_quantity,approval_evidence_sha256)
 VALUES(p_return_id,actor,grant_id,p_request_id,p_quantity,p_evidence_sha256);
 UPDATE marketplace.returns SET return_status='APPROVED',approved_receipt_quantity=p_quantity,
  approved_receipt_assignment_id=v.assignment_id,approved_receipt_location_id=v.site_id WHERE id=p_return_id;
 RETURN p_return_id;
END $$;

CREATE FUNCTION marketplace.receive_city_commercial_return(p_order_id uuid,p_return_id uuid,p_request_id uuid,p_quantity integer,p_condition text,p_evidence_sha256 text,p_confirmed boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=marketplace.current_auth_user_id(); v record; r marketplace.returns; review marketplace.city_commercial_return_reviews;
 attestation marketplace.city_commercial_return_receipt_attestations; receipt marketplace.return_receipts; grant_id uuid;
BEGIN
 IF actor IS NULL OR p_request_id IS NULL OR p_quantity IS NULL OR p_quantity NOT BETWEEN 1 AND 100
  OR p_condition IS NULL OR p_condition NOT IN ('INTACT','DAMAGED','WRONG_ITEM','SAFETY_HOLD')
  OR p_evidence_sha256 IS NULL OR p_evidence_sha256!~'^[0-9a-f]{64}$' OR p_confirmed IS DISTINCT FROM true THEN
  RAISE EXCEPTION 'commercial_return_receipt_confirmation_required' USING ERRCODE='22023'; END IF;
 SELECT * INTO STRICT v FROM marketplace.lock_city_commercial_delivered_return_context(p_order_id);
 grant_id:=marketplace.lock_city_commercial_return_staff(v.approval_id,'RECEIVE');
 SELECT * INTO r FROM marketplace.returns WHERE id=p_return_id AND order_id=p_order_id AND order_line_id=v.line_id AND customer_profile_id=v.customer_profile_id FOR UPDATE;
 SELECT * INTO review FROM marketplace.city_commercial_return_reviews WHERE return_id=p_return_id FOR SHARE;
 IF r.id IS NULL OR review.return_id IS NULL OR actor IN (v.buyer_id,review.reviewer_user_id) THEN
  RAISE EXCEPTION 'commercial_return_independent_receiver_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO attestation FROM marketplace.city_commercial_return_receipt_attestations WHERE return_id=p_return_id;
 IF FOUND THEN
  IF (attestation.receiver_user_id,attestation.request_id,attestation.received_quantity,attestation.physical_condition,attestation.evidence_sha256)
   IS DISTINCT FROM (actor,p_request_id,p_quantity::numeric,p_condition,p_evidence_sha256) THEN RAISE EXCEPTION 'conflicting_commercial_return_receipt' USING ERRCODE='22023'; END IF;
  RETURN p_return_id;
 END IF;
 IF r.return_status<>'APPROVED' OR p_quantity<>review.reviewed_quantity OR p_quantity<>r.approved_receipt_quantity THEN
  RAISE EXCEPTION 'commercial_return_physical_count_requires_review' USING ERRCODE='55000'; END IF;
 -- Existing trusted canonical primitive moves only received units into quarantine
 -- under original seller/lot ownership, independent from sale availability.
 SELECT * INTO receipt FROM marketplace.receive_return_into_quarantine(p_return_id,v.dispatch_id,v.assignment_id,v.site_id,p_quantity,p_evidence_sha256);
 INSERT INTO marketplace.city_commercial_return_receipt_attestations(return_id,receiver_user_id,staff_authorization_id,request_id,received_quantity,physical_condition,evidence_sha256)
 VALUES(receipt.return_id,actor,grant_id,p_request_id,p_quantity,p_condition,p_evidence_sha256);
 RETURN p_return_id;
END $$;

CREATE FUNCTION marketplace.read_my_city_commercial_return(p_return_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=marketplace.current_auth_user_id(); result jsonb;
BEGIN
 IF actor IS NULL THEN RAISE EXCEPTION 'commercial_return_unavailable' USING ERRCODE='42501'; END IF;
 SELECT jsonb_build_object('return_id',r.id,'order_id',r.order_id,'status',r.return_status,
  'requested_quantity',q.requested_quantity,'reason_code',q.reason_code,'approved_quantity',r.approved_receipt_quantity,
  'received_quantity',receipt.quantity,'refund_state',CASE WHEN r.return_status='CLOSED' THEN 'RETURN_CLOSED_CHECK_FINANCE_STATEMENT' WHEN r.return_status='REFUND_PENDING' THEN 'FINANCE_CONFIRMATION_PENDING' ELSE 'SEPARATE_FINANCE_REVIEW_REQUIRED' END)
 INTO result FROM marketplace.returns r
 JOIN marketplace.city_commercial_return_requests q ON q.return_id=r.id
 JOIN marketplace.customer_profiles buyer ON buyer.id=r.customer_profile_id AND buyer.user_id=actor
 LEFT JOIN marketplace.return_receipts receipt ON receipt.return_id=r.id
 WHERE r.id=p_return_id AND q.actor_user_id=actor;
 IF NOT FOUND THEN RAISE EXCEPTION 'commercial_return_unavailable' USING ERRCODE='42501'; END IF;
 RETURN result;
END $$;

-- Private Finance predicate checks exact historical physical receipt and ownership.
-- No current sales status or staff renewal can erase an already received obligation.
CREATE FUNCTION marketplace.city_commercial_return_received_is_current(p_return_id uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE v record; v_order_id uuid;
BEGIN
 SELECT r.order_id INTO v_order_id FROM marketplace.returns r WHERE r.id=p_return_id;
 IF NOT FOUND THEN RETURN false; END IF;
 BEGIN SELECT * INTO STRICT v FROM marketplace.lock_city_commercial_delivered_return_context(v_order_id);
 EXCEPTION WHEN insufficient_privilege THEN RETURN false; END;
 PERFORM 1 FROM marketplace.returns r
 JOIN marketplace.city_commercial_return_requests q ON q.return_id=r.id AND q.policy_id=v.policy_id
 JOIN marketplace.city_commercial_return_reviews review ON review.return_id=r.id
 JOIN marketplace.return_receipts receipt ON receipt.return_id=r.id AND receipt.order_line_id=v.line_id
  AND receipt.dispatch_movement_id=v.dispatch_id AND receipt.receiving_assignment_id=v.assignment_id AND receipt.receiving_location_id=v.site_id
 JOIN marketplace.city_commercial_return_receipt_attestations attestation ON attestation.return_id=receipt.return_id
 JOIN marketplace.inventory_lots quarantine ON quarantine.id=receipt.quarantine_lot_id
 JOIN marketplace.inventory_movements movement ON movement.inventory_lot_id=quarantine.id AND movement.reference_type='RETURN'
  AND movement.reference_id=r.id AND movement.movement_type='RETURN' AND movement.quantity_delta=receipt.quantity
 WHERE r.id=p_return_id AND r.order_id=v_order_id AND r.order_line_id=v.line_id AND r.customer_profile_id=v.customer_profile_id
  AND r.return_status IN ('RECEIVED','REFUND_PENDING','CLOSED') AND r.approved_receipt_quantity=q.requested_quantity
  AND receipt.quantity=q.requested_quantity AND review.reviewed_quantity=receipt.quantity AND attestation.received_quantity=receipt.quantity
  AND attestation.evidence_sha256=receipt.evidence_sha256 AND review.reviewer_user_id<>attestation.receiver_user_id
  AND q.actor_user_id NOT IN (review.reviewer_user_id,attestation.receiver_user_id)
  AND quarantine.organisation_id=v.seller_id AND quarantine.inventory_location_id=v.site_id
  AND quarantine.quantity_available=0 AND quarantine.quantity_received=receipt.quantity
  AND quarantine.lot_status IN ('QUARANTINE','RECALLED','EXPIRED')
 FOR SHARE OF r,q,review,receipt,attestation,quarantine,movement;
 RETURN FOUND;
END $$;

REVOKE ALL ON FUNCTION marketplace.check_city_commercial_return_policy_insert(),marketplace.guard_city_commercial_return_staff_authorization(),
 marketplace.reject_city_commercial_return_rewrite(),marketplace.guard_city_commercial_return_lot_hold(),marketplace.lock_city_commercial_return_staff(uuid,text),
 marketplace.lock_city_commercial_delivered_return_context(uuid),marketplace.city_commercial_return_received_is_current(uuid),
 marketplace.request_my_city_commercial_return(uuid,uuid,integer,text,text,boolean),
 marketplace.approve_city_commercial_return(uuid,uuid,uuid,integer,text,boolean),
 marketplace.receive_city_commercial_return(uuid,uuid,uuid,integer,text,text,boolean),
 marketplace.read_my_city_commercial_return(uuid) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.request_my_city_commercial_return(uuid,uuid,integer,text,text,boolean),
 marketplace.approve_city_commercial_return(uuid,uuid,uuid,integer,text,boolean),
 marketplace.receive_city_commercial_return(uuid,uuid,uuid,integer,text,text,boolean),
 marketplace.read_my_city_commercial_return(uuid) TO authenticated;
COMMIT;
