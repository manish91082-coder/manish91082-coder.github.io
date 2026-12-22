-- M6 isolated allocation against canonical seller stock prepositioned at a verified partner site.
BEGIN;

CREATE FUNCTION marketplace.allocate_partner_pickup(
  p_order_line_id uuid, p_inventory_lot_id uuid, p_approval_id uuid, p_pickup_assignment_id uuid,
  p_pickup_location_id uuid, p_operator_user_id uuid, p_proof_sha256 text,
  p_proof_expires_at timestamptz, p_hold_minutes integer, p_slot_id uuid
) RETURNS marketplace.assisted_pickup_plans
LANGUAGE plpgsql SET search_path = pg_catalog, marketplace
AS $$
DECLARE
  v_order marketplace.orders;
  v_line marketplace.order_lines;
  v_stock marketplace.stock_reservations;
  v_plan marketplace.assisted_pickup_plans;
  v_slot marketplace.assisted_pickup_slots;
BEGIN
  IF p_order_line_id IS NULL OR p_inventory_lot_id IS NULL OR p_approval_id IS NULL OR p_slot_id IS NULL
     OR p_pickup_assignment_id IS NULL OR p_pickup_location_id IS NULL OR p_operator_user_id IS NULL
     OR p_proof_sha256 IS NULL OR p_proof_sha256 !~ '^[0-9a-f]{64}$'
     OR p_proof_expires_at IS NULL OR NOT isfinite(p_proof_expires_at)
     OR p_hold_minutes IS NULL OR p_hold_minutes NOT BETWEEN 1 AND 30 THEN
    RAISE EXCEPTION 'invalid_partner_pickup_allocation' USING ERRCODE = '22023';
  END IF;

  SELECT customer_order.* INTO STRICT v_order FROM marketplace.orders customer_order
    JOIN marketplace.order_lines line ON line.order_id = customer_order.id
   WHERE line.id = p_order_line_id FOR UPDATE OF customer_order;
  SELECT * INTO STRICT v_line FROM marketplace.order_lines
   WHERE id = p_order_line_id AND order_id = v_order.id FOR UPDATE;

  PERFORM 1 FROM marketplace.inventory_locations location
    JOIN marketplace.organisation_members member ON member.organisation_id = location.organisation_id
   WHERE location.id = p_pickup_location_id AND location.location_status = 'ACTIVE'
     AND member.user_id = p_operator_user_id AND member.membership_status = 'ACTIVE'
     AND member.member_role IN ('OWNER','ADMIN','INVENTORY_OPERATOR','PARTNER_OPERATOR') FOR SHARE OF location, member;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'assisted_pickup_operator_not_authorised' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_stock FROM marketplace.stock_reservations WHERE order_line_id = p_order_line_id;
  IF FOUND THEN
    SELECT * INTO v_plan FROM marketplace.assisted_pickup_plans WHERE stock_reservation_id = v_stock.id;
    IF NOT FOUND OR v_stock.inventory_lot_id <> p_inventory_lot_id OR v_stock.quantity <> v_line.quantity
       OR NOT EXISTS (
         SELECT 1 FROM marketplace.assisted_pickup_slot_holds hold
          WHERE hold.stock_reservation_id = v_stock.id AND hold.slot_id = p_slot_id
       )
       OR make_interval(mins => p_hold_minutes) <> v_stock.held_until - v_stock.created_at
       OR (v_plan.partner_site_approval_id, v_plan.pickup_assignment_id, v_plan.pickup_location_id,
           v_plan.customer_profile_id, v_plan.proof_sha256, v_plan.proof_expires_at)
          IS DISTINCT FROM (p_approval_id, p_pickup_assignment_id, p_pickup_location_id,
                            v_order.customer_profile_id, p_proof_sha256, p_proof_expires_at) THEN
      RAISE EXCEPTION 'conflicting_partner_pickup_allocation' USING ERRCODE = '22023';
    END IF;
    RETURN v_plan;
  END IF;

  IF NOT marketplace.partner_pickup_site_is_approved(
    p_approval_id, v_order.id, v_line.product_sku_id, p_pickup_assignment_id, p_pickup_location_id
  ) THEN
    RAISE EXCEPTION 'partner_pickup_site_not_approved' USING ERRCODE = '55000';
  END IF;

  -- Capacity is locked before stock so competing orders and releases use one lock order.
  SELECT slot.* INTO v_slot FROM marketplace.assisted_pickup_slots slot
   WHERE slot.id = p_slot_id AND slot.pickup_location_id = p_pickup_location_id AND slot.slot_status = 'OPEN'
     AND marketplace.pickup_public_remaining(slot) > 0 AND slot.closes_at > clock_timestamp() FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'partner_pickup_slot_unavailable' USING ERRCODE = '55000';
  END IF;

  PERFORM 1 FROM marketplace.inventory_lots lot
    JOIN marketplace.fulfilment_handling_policies handling ON handling.product_sku_id = lot.product_sku_id
   WHERE lot.id = p_inventory_lot_id AND lot.inventory_location_id = p_pickup_location_id
     AND lot.organisation_id = v_order.seller_organisation_id AND lot.product_sku_id = v_line.product_sku_id
     AND handling.handling_class = 'AMBIENT' AND handling.verification_status = 'VERIFIED'
     AND (NOT handling.requires_lot_expiry OR lot.expires_on IS NOT NULL)
   FOR UPDATE OF lot FOR SHARE OF handling;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'partner_pickup_lot_ineligible' USING ERRCODE = '55000';
  END IF;

  IF p_proof_expires_at <= clock_timestamp() THEN
    RAISE EXCEPTION 'partner_pickup_proof_expired' USING ERRCODE = '55000';
  END IF;

  SELECT * INTO STRICT v_stock FROM marketplace.reserve_order_line_stock_at_location(
    p_order_line_id, p_inventory_lot_id, p_hold_minutes, p_pickup_location_id
  );
  IF GREATEST(v_slot.opens_at, v_stock.created_at) >= LEAST(v_slot.closes_at, v_stock.held_until, p_proof_expires_at) THEN
    RAISE EXCEPTION 'partner_pickup_slot_unavailable' USING ERRCODE = '55000';
  END IF;
  -- Same-day expiry is ineligible for handover under the pickup policy.
  IF EXISTS (
    SELECT 1 FROM marketplace.inventory_lots lot WHERE lot.id = v_stock.inventory_lot_id
      AND lot.expires_on <= (v_stock.held_until AT TIME ZONE 'Asia/Kolkata')::date
  ) THEN
    RAISE EXCEPTION 'partner_pickup_lot_ineligible' USING ERRCODE = '55000';
  END IF;

  INSERT INTO marketplace.assisted_pickup_plans
    (stock_reservation_id,pickup_assignment_id,pickup_location_id,partner_site_approval_id,
     customer_profile_id,proof_sha256,proof_expires_at)
  VALUES (v_stock.id,p_pickup_assignment_id,p_pickup_location_id,p_approval_id,
          v_order.customer_profile_id,p_proof_sha256,p_proof_expires_at)
  ON CONFLICT DO NOTHING RETURNING * INTO v_plan;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'conflicting_partner_pickup_allocation' USING ERRCODE = '22023';
  END IF;
  INSERT INTO marketplace.assisted_pickup_slot_holds (stock_reservation_id,slot_id) VALUES (v_stock.id,p_slot_id);
  UPDATE marketplace.assisted_pickup_slots SET remaining_capacity = remaining_capacity - 1 WHERE id = p_slot_id;
  RETURN v_plan;
END;
$$;

REVOKE ALL ON FUNCTION marketplace.allocate_partner_pickup(uuid,uuid,uuid,uuid,uuid,uuid,text,timestamptz,integer,uuid)
  FROM PUBLIC, anonymous, authenticated;

COMMIT;
