-- Commercial-capable City pickup, default disabled (no staff authorizations).
-- Relies on canonical 0022 custody, 0144 trusted capture, 0146 active actor
-- checks, and 0149 real checkout/order eligibility. No sandbox receipt, money
-- mutation, home delivery, or public activation is included.
BEGIN;
CREATE TABLE marketplace.city_commercial_pickup_staff_authorizations(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 pickup_approval_id uuid NOT NULL REFERENCES marketplace.partner_pickup_site_approvals(id),
 organisation_member_id uuid NOT NULL REFERENCES marketplace.organisation_members(id),
 operation text NOT NULL CHECK(operation IN ('PACK','HANDOVER')),
 approval_evidence_sha256 text NOT NULL CHECK(approval_evidence_sha256 ~ '^[0-9a-f]{64}$'),
 authorized_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 valid_until timestamptz NOT NULL,
 revoked_at timestamptz,
 CHECK(isfinite(valid_until) AND valid_until>authorized_at),
 CHECK(revoked_at IS NULL OR revoked_at>=authorized_at)
);
CREATE UNIQUE INDEX city_commercial_pickup_staff_current_idx ON marketplace.city_commercial_pickup_staff_authorizations(pickup_approval_id,organisation_member_id,operation) WHERE revoked_at IS NULL;
ALTER TABLE marketplace.city_commercial_pickup_staff_authorizations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.city_commercial_pickup_staff_authorizations FROM PUBLIC,anonymous,authenticated;

CREATE FUNCTION marketplace.guard_city_commercial_pickup_staff_authorization()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
BEGIN
 IF TG_OP<>'UPDATE' THEN RAISE EXCEPTION 'pickup_staff_authorization_history_immutable' USING ERRCODE='55000'; END IF;
 IF OLD.revoked_at IS NOT NULL OR NEW.revoked_at IS NULL OR
   (to_jsonb(NEW)-'revoked_at') IS DISTINCT FROM (to_jsonb(OLD)-'revoked_at') THEN
   RAISE EXCEPTION 'pickup_staff_authorization_history_immutable' USING ERRCODE='55000';
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER city_commercial_pickup_staff_guard BEFORE UPDATE OR DELETE ON marketplace.city_commercial_pickup_staff_authorizations
FOR EACH ROW EXECUTE FUNCTION marketplace.guard_city_commercial_pickup_staff_authorization();
CREATE TRIGGER city_commercial_pickup_staff_no_truncate BEFORE TRUNCATE ON marketplace.city_commercial_pickup_staff_authorizations
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.guard_city_commercial_pickup_staff_authorization();

-- Evidence is not a second order ledger. One immutable packing attestation
-- references the same canonical order event and reservation.
CREATE TABLE marketplace.city_commercial_pickup_pack_evidence(
 order_id uuid PRIMARY KEY REFERENCES marketplace.orders(id),
 event_id uuid NOT NULL UNIQUE REFERENCES marketplace.order_events(id),
 staff_authorization_id uuid NOT NULL REFERENCES marketplace.city_commercial_pickup_staff_authorizations(id),
 request_id uuid NOT NULL UNIQUE,
 stock_reservation_id uuid NOT NULL REFERENCES marketplace.stock_reservations(id),
 actor_user_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 evidence_sha256 text NOT NULL CHECK(evidence_sha256 ~ '^[0-9a-f]{64}$'),
 packed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE marketplace.city_commercial_pickup_pack_evidence ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.city_commercial_pickup_pack_evidence FROM PUBLIC,anonymous,authenticated;
CREATE TRIGGER city_commercial_pickup_pack_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.city_commercial_pickup_pack_evidence
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();

CREATE FUNCTION marketplace.lock_city_commercial_pickup_staff(p_scope uuid,p_operation text)
RETURNS uuid LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE v_actor uuid:=marketplace.current_auth_user_id(); v_grant uuid;
BEGIN
 IF v_actor IS NULL OR p_operation IS NULL OR p_operation NOT IN ('PACK','HANDOVER') THEN
   RAISE EXCEPTION 'commercial_pickup_staff_scope_required' USING ERRCODE='42501'; END IF;
 SELECT grant_row.id INTO v_grant
 FROM marketplace.city_commercial_pickup_staff_authorizations grant_row
 JOIN marketplace.partner_pickup_site_approvals approval ON approval.id=grant_row.pickup_approval_id
 JOIN marketplace.inventory_locations loc ON loc.id=approval.pickup_location_id
 JOIN marketplace.partner_profiles partner ON partner.id=approval.pickup_partner_id
 JOIN marketplace.organisation_members member ON member.id=grant_row.organisation_member_id
 JOIN marketplace.organisations org ON org.id=member.organisation_id
 WHERE grant_row.pickup_approval_id=p_scope AND grant_row.operation=p_operation
   AND grant_row.revoked_at IS NULL AND grant_row.valid_until>clock_timestamp()
   AND member.user_id=v_actor AND member.membership_status='ACTIVE'
   AND org.organisation_status IN ('VERIFIED','ACTIVE') AND loc.location_status='ACTIVE'
   AND approval.approval_status='VERIFIED'
   AND ((p_operation='PACK' AND member.organisation_id=approval.seller_organisation_id
           AND member.member_role IN ('OWNER','ADMIN','SELLER_OPERATOR','INVENTORY_OPERATOR'))
     OR (p_operation='HANDOVER' AND member.organisation_id=partner.organisation_id AND member.organisation_id=loc.organisation_id
           AND member.member_role IN ('OWNER','ADMIN','PARTNER_OPERATOR')))
 FOR SHARE OF grant_row,approval,loc,partner,member,org;
 IF v_grant IS NULL THEN RAISE EXCEPTION 'commercial_pickup_staff_scope_required' USING ERRCODE='42501'; END IF;
 RETURN v_grant;
END;
$$;

-- Order-first lock matches capture/refund and stock transitions. This context
-- requires exactly one canonical order line, hold, plan, assignment and slot;
-- complex multi-line/alternate/home fulfilment must have its own reviewed gate.
CREATE FUNCTION marketplace.lock_city_commercial_pickup(p_order_id uuid)
RETURNS TABLE(order_status text,customer_profile_id uuid,seller_id uuid,stock_id uuid,
 site_id uuid,approval_id uuid,assignment_id uuid,slot_id uuid,partner_id uuid,proof_sha256 text,proof_expires_at timestamptz)
LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE v_order marketplace.orders; v_count integer;
BEGIN
 IF marketplace.current_auth_user_id() IS NULL OR p_order_id IS NULL THEN
  RAISE EXCEPTION 'commercial_pickup_staff_scope_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO v_order FROM marketplace.orders WHERE id=p_order_id FOR UPDATE;
 IF v_order.id IS NULL THEN RAISE EXCEPTION 'commercial_pickup_staff_scope_required' USING ERRCODE='42501'; END IF;
 SELECT count(*) INTO v_count FROM marketplace.order_lines WHERE order_id=p_order_id;
 IF v_count<>1 THEN RAISE EXCEPTION 'commercial_pickup_staff_scope_required' USING ERRCODE='42501'; END IF;
 RETURN QUERY SELECT v_order.order_status,v_order.customer_profile_id,v_order.seller_organisation_id,
   stock.id,checkout.pickup_location_id,checkout.pickup_approval_id,plan.pickup_assignment_id,
   hold.slot_id,checkout.pickup_partner_id,plan.proof_sha256,plan.proof_expires_at
 FROM marketplace.city_commercial_checkout_orders checkout
 JOIN marketplace.city_commercial_seller_acceptances acceptance ON acceptance.order_id=checkout.order_id
 JOIN marketplace.order_lines line ON line.order_id=checkout.order_id AND line.seller_listing_id=checkout.listing_id AND line.quantity=checkout.quantity
 JOIN marketplace.stock_reservations stock ON stock.order_line_id=line.id AND stock.quantity=line.quantity
 JOIN marketplace.inventory_lots lot ON lot.id=stock.inventory_lot_id AND lot.inventory_location_id=checkout.pickup_location_id
    AND lot.organisation_id=checkout.seller_organisation_id AND lot.product_sku_id=line.product_sku_id
 JOIN marketplace.assisted_pickup_plans plan ON plan.stock_reservation_id=stock.id AND plan.customer_profile_id=checkout.customer_profile_id
    AND plan.pickup_location_id=checkout.pickup_location_id AND plan.partner_site_approval_id=checkout.pickup_approval_id
 JOIN marketplace.assisted_pickup_slot_holds hold ON hold.stock_reservation_id=stock.id AND hold.slot_id=checkout.pickup_slot_id
 JOIN marketplace.assisted_pickup_slots slot ON slot.id=hold.slot_id AND slot.pickup_location_id=checkout.pickup_location_id
 JOIN marketplace.partner_assignments assignment ON assignment.id=plan.pickup_assignment_id AND assignment.order_id=checkout.order_id
    AND assignment.partner_profile_id=checkout.pickup_partner_id AND assignment.assignment_type='PICKUP'
 JOIN marketplace.partner_pickup_site_approvals approval ON approval.id=checkout.pickup_approval_id
    AND approval.pickup_location_id=checkout.pickup_location_id AND approval.pickup_partner_id=checkout.pickup_partner_id
    AND approval.seller_organisation_id=checkout.seller_organisation_id AND approval.product_sku_id=line.product_sku_id
 WHERE checkout.order_id=p_order_id AND checkout.customer_profile_id=v_order.customer_profile_id AND checkout.seller_organisation_id=v_order.seller_organisation_id
 FOR SHARE OF checkout,acceptance,line,stock,lot,plan,hold,slot,assignment,approval;
 IF NOT FOUND THEN RAISE EXCEPTION 'commercial_pickup_staff_scope_required' USING ERRCODE='42501'; END IF;
END;
$$;

CREATE FUNCTION marketplace.require_city_commercial_pickup_ready(p_order_id uuid,p_stock_id uuid)
RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
BEGIN
 IF marketplace.city_commercial_order_fulfilment_eligible(p_order_id) IS DISTINCT FROM true
    OR marketplace.commercial_payment_ready_for_fulfilment(p_order_id) IS DISTINCT FROM true THEN
  RAISE EXCEPTION 'commercial_pickup_paid_eligible_order_required' USING ERRCODE='55000';
 END IF;
 PERFORM 1 FROM marketplace.stock_reservations stock
 JOIN marketplace.inventory_lots lot ON lot.id=stock.inventory_lot_id
 JOIN marketplace.product_skus sku ON sku.id=lot.product_sku_id
 JOIN marketplace.fulfilment_handling_policies handling ON handling.product_sku_id=sku.id
 JOIN marketplace.assisted_pickup_plans plan ON plan.stock_reservation_id=stock.id
 JOIN marketplace.assisted_pickup_slot_holds hold ON hold.stock_reservation_id=stock.id
 JOIN marketplace.assisted_pickup_slots slot ON slot.id=hold.slot_id
 JOIN marketplace.partner_assignments assignment ON assignment.id=plan.pickup_assignment_id
 WHERE stock.id=p_stock_id AND stock.released_at IS NULL AND stock.consumed_at IS NULL
   AND stock.held_until>clock_timestamp() AND plan.proof_expires_at>clock_timestamp()
   AND lot.lot_status='AVAILABLE' AND sku.product_status='ACTIVE'
   AND handling.verification_status='VERIFIED' AND handling.handling_class='AMBIENT'
   AND (NOT handling.requires_lot_expiry OR lot.expires_on IS NOT NULL)
   AND (lot.expires_on IS NULL OR lot.expires_on>(clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::date)
   AND slot.slot_status='OPEN' AND slot.closes_at>clock_timestamp()
   AND assignment.assignment_status IN ('ACCEPTED','IN_PROGRESS')
   AND marketplace.partner_pickup_site_is_approved(plan.partner_site_approval_id,p_order_id,sku.id,assignment.id,plan.pickup_location_id)
 FOR SHARE OF stock,lot,sku,handling,plan,slot,assignment;
 IF NOT FOUND THEN RAISE EXCEPTION 'commercial_pickup_current_hold_required' USING ERRCODE='55000'; END IF;
END;
$$;

-- Scoped candidates only, not a payment/stock eligibility assertion. No proof
-- hash, buyer identity, receipt token or address leaves this function.
CREATE FUNCTION marketplace.list_my_city_commercial_pickup_work(p_operation text,p_limit integer DEFAULT 30)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE v_actor uuid:=marketplace.current_auth_user_id(); v_rows jsonb;
BEGIN
 IF v_actor IS NULL OR p_operation IS NULL OR p_operation NOT IN ('PACK','HANDOVER') THEN
  RAISE EXCEPTION 'commercial_pickup_staff_scope_required' USING ERRCODE='42501'; END IF;
 IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 50 THEN RAISE EXCEPTION 'invalid_commercial_pickup_work_limit' USING ERRCODE='22023'; END IF;
 SELECT COALESCE(jsonb_agg(to_jsonb(work)),'[]'::jsonb) INTO v_rows FROM (
  SELECT o.id order_id,o.order_number,o.order_status,line.product_name_snapshot,line.quantity,loc.location_name,
         slot.opens_at,slot.closes_at,'REQUIRES_CURRENT_VERIFICATION' verification_status
  FROM marketplace.city_commercial_checkout_orders checkout
  JOIN marketplace.city_commercial_seller_acceptances acceptance ON acceptance.order_id=checkout.order_id
  JOIN marketplace.orders o ON o.id=checkout.order_id AND o.customer_profile_id=checkout.customer_profile_id
    AND o.seller_organisation_id=checkout.seller_organisation_id
  JOIN marketplace.order_lines line ON line.order_id=o.id AND line.seller_listing_id=checkout.listing_id AND line.quantity=checkout.quantity
  JOIN marketplace.assisted_pickup_slots slot ON slot.id=checkout.pickup_slot_id AND slot.pickup_location_id=checkout.pickup_location_id
  JOIN marketplace.partner_pickup_site_approvals approval ON approval.id=checkout.pickup_approval_id
    AND approval.pickup_location_id=checkout.pickup_location_id AND approval.pickup_partner_id=checkout.pickup_partner_id
    AND approval.seller_organisation_id=checkout.seller_organisation_id AND approval.product_sku_id=line.product_sku_id
  JOIN marketplace.inventory_locations loc ON loc.id=approval.pickup_location_id
  JOIN marketplace.partner_profiles partner ON partner.id=approval.pickup_partner_id
  JOIN marketplace.city_commercial_pickup_staff_authorizations grant_row ON grant_row.pickup_approval_id=approval.id
  JOIN marketplace.organisation_members member ON member.id=grant_row.organisation_member_id
  JOIN marketplace.organisations org ON org.id=member.organisation_id
  LEFT JOIN marketplace.city_commercial_pickup_pack_evidence packed ON packed.order_id=o.id
  WHERE grant_row.operation=p_operation AND grant_row.revoked_at IS NULL AND grant_row.valid_until>clock_timestamp()
    AND member.user_id=v_actor AND member.membership_status='ACTIVE'
    AND org.organisation_status IN ('VERIFIED','ACTIVE') AND loc.location_status='ACTIVE' AND approval.approval_status='VERIFIED'
    AND ((p_operation='PACK' AND o.order_status='PAYMENT_PENDING' AND packed.order_id IS NULL
       AND member.organisation_id=approval.seller_organisation_id AND member.member_role IN ('OWNER','ADMIN','SELLER_OPERATOR','INVENTORY_OPERATOR')
       AND marketplace.city_commercial_seller_is_current(o.seller_organisation_id))
    OR (p_operation='HANDOVER' AND o.order_status='PACKED' AND packed.order_id IS NOT NULL AND packed.actor_user_id<>v_actor
       AND member.organisation_id=partner.organisation_id AND member.organisation_id=loc.organisation_id
       AND member.member_role IN ('OWNER','ADMIN','PARTNER_OPERATOR')
       AND marketplace.city_commercial_franchise_is_current(checkout.pickup_partner_id,checkout.pickup_location_id)))
  ORDER BY slot.opens_at,o.id LIMIT p_limit
 ) work;
 RETURN v_rows;
END;
$$;

CREATE FUNCTION marketplace.pack_city_commercial_pickup(p_order_id uuid,p_request_id uuid,p_evidence_sha256 text,p_confirmed boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE v record; v_actor uuid:=marketplace.current_auth_user_id(); v_grant uuid; v_pack marketplace.city_commercial_pickup_pack_evidence; v_event uuid;
BEGIN
 IF p_request_id IS NULL OR p_evidence_sha256 IS NULL OR p_evidence_sha256 !~ '^[0-9a-f]{64}$' OR p_confirmed IS DISTINCT FROM true THEN
  RAISE EXCEPTION 'commercial_pickup_pack_confirmation_required' USING ERRCODE='22023'; END IF;
 SELECT * INTO STRICT v FROM marketplace.lock_city_commercial_pickup(p_order_id);
 v_grant:=marketplace.lock_city_commercial_pickup_staff(v.approval_id,'PACK');
 IF marketplace.lock_city_commercial_seller_current(v.seller_id) IS DISTINCT FROM true THEN
  RAISE EXCEPTION 'commercial_pickup_staff_scope_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO v_pack FROM marketplace.city_commercial_pickup_pack_evidence WHERE order_id=p_order_id;
 IF FOUND THEN
   IF (v_pack.actor_user_id,v_pack.request_id,v_pack.evidence_sha256,v_pack.stock_reservation_id) IS DISTINCT FROM (v_actor,p_request_id,p_evidence_sha256,v.stock_id) THEN
    RAISE EXCEPTION 'conflicting_commercial_pickup_pack' USING ERRCODE='22023'; END IF;
   RETURN jsonb_build_object('order_id',p_order_id,'pack_recorded',true,'request_id',v_pack.request_id);
 END IF;
 IF v.order_status<>'PAYMENT_PENDING' THEN RAISE EXCEPTION 'commercial_pickup_order_state_changed' USING ERRCODE='55000'; END IF;
 PERFORM marketplace.require_city_commercial_pickup_ready(p_order_id,v.stock_id);
 UPDATE marketplace.orders SET order_status='PACKED',updated_at=clock_timestamp() WHERE id=p_order_id AND order_status='PAYMENT_PENDING';
 IF NOT FOUND THEN RAISE EXCEPTION 'commercial_pickup_order_state_changed' USING ERRCODE='55000'; END IF;
 INSERT INTO marketplace.order_events(order_id,previous_status,next_status,actor_user_id,event_note)
 VALUES(p_order_id,'PAYMENT_PENDING','PACKED',v_actor,'COMMERCIAL_PICKUP_PACKED') RETURNING id INTO v_event;
 INSERT INTO marketplace.city_commercial_pickup_pack_evidence(order_id,event_id,staff_authorization_id,request_id,stock_reservation_id,actor_user_id,evidence_sha256)
 VALUES(p_order_id,v_event,v_grant,p_request_id,v.stock_id,v_actor,p_evidence_sha256);
 RETURN jsonb_build_object('order_id',p_order_id,'pack_recorded',true,'request_id',p_request_id);
END;
$$;

CREATE FUNCTION marketplace.handover_city_commercial_pickup(p_order_id uuid,p_handover_id uuid,p_raw_proof text,p_confirmed boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE v record; v_actor uuid:=marketplace.current_auth_user_id(); v_pack marketplace.city_commercial_pickup_pack_evidence;
 v_handover marketplace.assisted_pickup_handovers; v_hash text;
BEGIN
 IF p_handover_id IS NULL OR p_raw_proof IS NULL OR p_raw_proof !~ '^[0-9a-f]{64}$' OR p_confirmed IS DISTINCT FROM true THEN
  RAISE EXCEPTION 'commercial_pickup_handover_confirmation_required' USING ERRCODE='22023'; END IF;
 SELECT * INTO STRICT v FROM marketplace.lock_city_commercial_pickup(p_order_id);
 PERFORM marketplace.lock_city_commercial_pickup_staff(v.approval_id,'HANDOVER');
 IF marketplace.lock_city_commercial_franchise_current(v.partner_id,v.site_id) IS DISTINCT FROM true THEN
  RAISE EXCEPTION 'commercial_pickup_staff_scope_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO v_pack FROM marketplace.city_commercial_pickup_pack_evidence WHERE order_id=p_order_id;
 IF NOT FOUND OR v_pack.actor_user_id=v_actor OR v_pack.stock_reservation_id<>v.stock_id THEN
   RAISE EXCEPTION 'commercial_pickup_independent_handover_required' USING ERRCODE='42501'; END IF;
 -- The stored hash is not accepted as a bearer proof; only the buyer-held
 -- high-entropy original secret is hashed inside this trusted function.
 v_hash:=encode(sha256(convert_to(p_raw_proof,'UTF8')),'hex');
 IF v_hash<>v.proof_sha256 THEN RAISE EXCEPTION 'commercial_pickup_proof_mismatch' USING ERRCODE='42501'; END IF;
 SELECT * INTO v_handover FROM marketplace.assisted_pickup_handovers WHERE stock_reservation_id=v.stock_id;
 IF FOUND THEN
   IF (v_handover.handover_id,v_handover.operator_user_id) IS DISTINCT FROM (p_handover_id,v_actor) THEN
      RAISE EXCEPTION 'conflicting_commercial_pickup_handover' USING ERRCODE='22023'; END IF;
   IF v.order_status='PACKED' OR NOT EXISTS (SELECT 1 FROM marketplace.order_events WHERE order_id=p_order_id AND next_status='DELIVERED' AND event_note='COMMERCIAL_PICKUP_DELIVERED') THEN
      RAISE EXCEPTION 'commercial_pickup_inconsistent_handover' USING ERRCODE='55000'; END IF;
   RETURN jsonb_build_object('order_id',p_order_id,'handover_recorded',true,'handover_id',p_handover_id);
 END IF;
 IF v.order_status<>'PACKED' THEN RAISE EXCEPTION 'commercial_pickup_order_state_changed' USING ERRCODE='55000'; END IF;
 PERFORM marketplace.require_city_commercial_pickup_ready(p_order_id,v.stock_id);
 SELECT * INTO v_handover FROM marketplace.complete_assisted_pickup(p_handover_id,v.stock_id,v.site_id,v.customer_profile_id,v_actor,v_hash);
 UPDATE marketplace.partner_assignments SET assignment_status='COMPLETED',completed_at=clock_timestamp()
 WHERE id=v.assignment_id AND order_id=p_order_id AND assignment_status IN ('ACCEPTED','IN_PROGRESS');
 IF NOT FOUND THEN RAISE EXCEPTION 'commercial_pickup_assignment_changed' USING ERRCODE='55000'; END IF;
 UPDATE marketplace.orders SET order_status='DELIVERED',updated_at=clock_timestamp() WHERE id=p_order_id AND order_status='PACKED';
 IF NOT FOUND THEN RAISE EXCEPTION 'commercial_pickup_order_state_changed' USING ERRCODE='55000'; END IF;
 INSERT INTO marketplace.order_events(order_id,previous_status,next_status,actor_user_id,event_note)
 VALUES(p_order_id,'PACKED','DELIVERED',v_actor,'COMMERCIAL_PICKUP_DELIVERED');
 RETURN jsonb_build_object('order_id',p_order_id,'handover_recorded',true,'handover_id',p_handover_id);
END;
$$;
REVOKE ALL ON FUNCTION marketplace.guard_city_commercial_pickup_staff_authorization(),marketplace.lock_city_commercial_pickup_staff(uuid,text),
 marketplace.lock_city_commercial_pickup(uuid),marketplace.require_city_commercial_pickup_ready(uuid,uuid),
 marketplace.list_my_city_commercial_pickup_work(text,integer),marketplace.pack_city_commercial_pickup(uuid,uuid,text,boolean),marketplace.handover_city_commercial_pickup(uuid,uuid,text,boolean) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.list_my_city_commercial_pickup_work(text,integer),marketplace.pack_city_commercial_pickup(uuid,uuid,text,boolean),marketplace.handover_city_commercial_pickup(uuid,uuid,text,boolean) TO authenticated;
COMMIT;
