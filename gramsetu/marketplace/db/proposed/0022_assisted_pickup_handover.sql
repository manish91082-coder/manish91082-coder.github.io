-- M6 isolated pickup handover. Private plans bind already-held stock and verified proof.
BEGIN;

CREATE TABLE marketplace.partner_pickup_site_approvals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_organisation_id uuid NOT NULL REFERENCES marketplace.organisations(id),
  product_sku_id uuid NOT NULL REFERENCES marketplace.product_skus(id),
  pickup_location_id uuid NOT NULL REFERENCES marketplace.inventory_locations(id),
  pickup_partner_id uuid NOT NULL REFERENCES marketplace.partner_profiles(id),
  approval_status text NOT NULL DEFAULT 'PENDING' CHECK (approval_status IN ('PENDING','VERIFIED','SUSPENDED')),
  UNIQUE (seller_organisation_id,product_sku_id,pickup_location_id,pickup_partner_id)
);

ALTER TABLE marketplace.partner_pickup_site_approvals ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION marketplace.partner_pickup_site_is_approved(
  p_approval_id uuid, p_order_id uuid, p_product_sku_id uuid, p_assignment_id uuid, p_location_id uuid
) RETURNS boolean
LANGUAGE plpgsql SET search_path = pg_catalog, marketplace
AS $$
BEGIN
  PERFORM 1 FROM marketplace.partner_pickup_site_approvals approval
    JOIN marketplace.orders customer_order ON customer_order.seller_organisation_id = approval.seller_organisation_id
    JOIN marketplace.partner_profiles partner ON partner.id = approval.pickup_partner_id
    JOIN marketplace.organisations operator_org ON operator_org.id = partner.organisation_id
    JOIN marketplace.partner_assignments assignment ON assignment.partner_profile_id = partner.id
    JOIN marketplace.inventory_locations location ON location.organisation_id = partner.organisation_id
   WHERE approval.id = p_approval_id AND approval.approval_status = 'VERIFIED'
     AND approval.product_sku_id = p_product_sku_id AND approval.pickup_location_id = p_location_id
     AND customer_order.id = p_order_id AND assignment.order_id = customer_order.id AND assignment.id = p_assignment_id
     AND assignment.assignment_type = 'PICKUP' AND assignment.assignment_status IN ('ACCEPTED','IN_PROGRESS')
     AND partner.partner_type IN ('COLLECTION','LOCAL_STORE') AND partner.capability_status = 'ACTIVE'
     AND operator_org.organisation_status IN ('VERIFIED','ACTIVE')
     AND location.id = p_location_id AND location.location_status = 'ACTIVE'
   FOR SHARE OF approval, partner, operator_org, assignment, location;
  RETURN FOUND;
END;
$$;

CREATE TABLE marketplace.assisted_pickup_plans (
  stock_reservation_id uuid PRIMARY KEY REFERENCES marketplace.stock_reservations(id),
  pickup_assignment_id uuid NOT NULL REFERENCES marketplace.partner_assignments(id),
  pickup_location_id uuid NOT NULL REFERENCES marketplace.inventory_locations(id),
  partner_site_approval_id uuid REFERENCES marketplace.partner_pickup_site_approvals(id),
  customer_profile_id uuid NOT NULL REFERENCES marketplace.customer_profiles(id),
  proof_sha256 text NOT NULL UNIQUE CHECK (proof_sha256 ~ '^[0-9a-f]{64}$'),
  proof_expires_at timestamptz NOT NULL CHECK (isfinite(proof_expires_at))
);

CREATE TABLE marketplace.assisted_pickup_slots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pickup_location_id uuid NOT NULL REFERENCES marketplace.inventory_locations(id),
  opens_at timestamptz NOT NULL CHECK (isfinite(opens_at)),
  closes_at timestamptz NOT NULL CHECK (isfinite(closes_at)),
  slot_status text NOT NULL DEFAULT 'OPEN' CHECK (slot_status IN ('OPEN','SUSPENDED','CLOSED')),
  capacity integer NOT NULL CHECK (capacity > 0),
  remaining_capacity integer NOT NULL CHECK (remaining_capacity BETWEEN 0 AND capacity),
  CHECK (opens_at < closes_at),
  UNIQUE (pickup_location_id,opens_at,closes_at)
);

-- Later disposable policies may restrict the remainder without creating additional capacity.
CREATE FUNCTION marketplace.pickup_public_remaining(p_slot marketplace.assisted_pickup_slots)
RETURNS integer LANGUAGE sql STABLE SET search_path=pg_catalog,marketplace AS $$
  SELECT p_slot.remaining_capacity;
$$;

CREATE TABLE marketplace.assisted_pickup_slot_holds (
  stock_reservation_id uuid PRIMARY KEY REFERENCES marketplace.assisted_pickup_plans(stock_reservation_id),
  slot_id uuid NOT NULL REFERENCES marketplace.assisted_pickup_slots(id)
);

ALTER TABLE marketplace.assisted_pickup_slots ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.assisted_pickup_slot_holds ENABLE ROW LEVEL SECURITY;

CREATE TRIGGER assisted_pickup_slot_holds_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.assisted_pickup_slot_holds
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();

CREATE FUNCTION marketplace.restore_assisted_pickup_capacity()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, marketplace
AS $$
BEGIN
  UPDATE marketplace.assisted_pickup_slots slot SET remaining_capacity = slot.remaining_capacity + 1
    FROM marketplace.assisted_pickup_slot_holds hold
   WHERE hold.stock_reservation_id = NEW.id AND hold.slot_id = slot.id;
  RETURN NEW;
END;
$$;

CREATE TRIGGER stock_release_restores_assisted_pickup_capacity
AFTER UPDATE OF released_at ON marketplace.stock_reservations FOR EACH ROW
WHEN (OLD.released_at IS NULL AND NEW.released_at IS NOT NULL)
EXECUTE FUNCTION marketplace.restore_assisted_pickup_capacity();

CREATE TABLE marketplace.assisted_pickup_handovers (
  stock_reservation_id uuid PRIMARY KEY REFERENCES marketplace.assisted_pickup_plans(stock_reservation_id),
  handover_id uuid NOT NULL UNIQUE,
  operator_user_id uuid NOT NULL REFERENCES neon_auth."user"(id),
  handed_over_at timestamptz NOT NULL
);

ALTER TABLE marketplace.assisted_pickup_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.assisted_pickup_handovers ENABLE ROW LEVEL SECURITY;

CREATE TRIGGER assisted_pickup_plans_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.assisted_pickup_plans
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();

CREATE TRIGGER assisted_pickup_handovers_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.assisted_pickup_handovers
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();

CREATE FUNCTION marketplace.complete_assisted_pickup(
  p_handover_id uuid, p_stock_reservation_id uuid, p_pickup_location_id uuid,
  p_customer_profile_id uuid, p_operator_user_id uuid, p_proof_sha256 text
) RETURNS marketplace.assisted_pickup_handovers
LANGUAGE plpgsql SET search_path = pg_catalog, marketplace
AS $$
DECLARE
  v_order marketplace.orders;
  v_line marketplace.order_lines;
  v_stock marketplace.stock_reservations;
  v_plan marketplace.assisted_pickup_plans;
  v_handover marketplace.assisted_pickup_handovers;
  v_now timestamptz;
  v_lot_expires_on date;
  v_slot marketplace.assisted_pickup_slots;
BEGIN
  IF p_handover_id IS NULL OR p_stock_reservation_id IS NULL OR p_pickup_location_id IS NULL
     OR p_customer_profile_id IS NULL OR p_operator_user_id IS NULL
     OR p_proof_sha256 IS NULL OR p_proof_sha256 !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'invalid_assisted_pickup_handover' USING ERRCODE = '22023';
  END IF;

  SELECT customer_order.* INTO STRICT v_order FROM marketplace.orders customer_order
    JOIN marketplace.order_lines line ON line.order_id = customer_order.id
    JOIN marketplace.stock_reservations stock ON stock.order_line_id = line.id
   WHERE stock.id = p_stock_reservation_id FOR UPDATE OF customer_order;
  SELECT line.* INTO STRICT v_line FROM marketplace.order_lines line
    JOIN marketplace.stock_reservations stock ON stock.order_line_id = line.id
   WHERE line.order_id = v_order.id AND stock.id = p_stock_reservation_id FOR UPDATE OF line;
  SELECT * INTO STRICT v_stock FROM marketplace.stock_reservations WHERE id = p_stock_reservation_id FOR UPDATE;
  SELECT * INTO STRICT v_plan FROM marketplace.assisted_pickup_plans WHERE stock_reservation_id = v_stock.id;

  IF v_plan.pickup_location_id <> p_pickup_location_id OR v_plan.customer_profile_id <> p_customer_profile_id
     OR v_order.customer_profile_id <> p_customer_profile_id OR v_plan.proof_sha256 <> p_proof_sha256 THEN
    RAISE EXCEPTION 'assisted_pickup_proof_mismatch' USING ERRCODE = '42501';
  END IF;

  PERFORM 1 FROM marketplace.inventory_locations location
    JOIN marketplace.organisation_members member ON member.organisation_id = location.organisation_id
   WHERE location.id = v_plan.pickup_location_id AND location.location_status = 'ACTIVE'
     AND member.user_id = p_operator_user_id AND member.membership_status = 'ACTIVE'
     AND member.member_role IN ('OWNER','ADMIN','INVENTORY_OPERATOR','PARTNER_OPERATOR') FOR SHARE OF location, member;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'assisted_pickup_operator_not_authorised' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_handover FROM marketplace.assisted_pickup_handovers WHERE stock_reservation_id = v_stock.id;
  IF FOUND THEN
    IF (v_handover.handover_id, v_handover.operator_user_id)
       IS DISTINCT FROM (p_handover_id, p_operator_user_id) THEN
      RAISE EXCEPTION 'conflicting_assisted_pickup_handover' USING ERRCODE = '22023';
    END IF;
    RETURN v_handover;
  END IF;

  IF v_order.order_status <> 'PACKED' OR v_stock.released_at IS NOT NULL OR v_stock.consumed_at IS NOT NULL
     OR v_stock.quantity <> v_line.quantity
     OR EXISTS (SELECT 1 FROM marketplace.fulfilment_slot_holds WHERE stock_reservation_id = v_stock.id) THEN
    RAISE EXCEPTION 'assisted_pickup_stock_not_ready' USING ERRCODE = '55000';
  END IF;

  PERFORM 1 FROM marketplace.partner_assignments assignment
    JOIN marketplace.partner_profiles partner ON partner.id = assignment.partner_profile_id
    JOIN marketplace.inventory_locations location ON location.organisation_id = partner.organisation_id
   WHERE assignment.id = v_plan.pickup_assignment_id AND assignment.order_id = v_order.id
     AND assignment.assignment_type = 'PICKUP' AND assignment.assignment_status IN ('ACCEPTED','IN_PROGRESS')
     AND partner.partner_type IN ('COLLECTION','LOCAL_STORE') AND partner.capability_status = 'ACTIVE'
     AND location.id = v_plan.pickup_location_id FOR SHARE OF assignment, partner;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'assisted_pickup_assignment_ineligible' USING ERRCODE = '55000';
  END IF;

  IF v_plan.partner_site_approval_id IS NOT NULL THEN
    IF NOT marketplace.partner_pickup_site_is_approved(
      v_plan.partner_site_approval_id, v_order.id, v_line.product_sku_id, v_plan.pickup_assignment_id, v_plan.pickup_location_id
    ) THEN
      RAISE EXCEPTION 'partner_pickup_site_not_approved' USING ERRCODE = '55000';
    END IF;
  ELSIF NOT EXISTS (
    SELECT 1 FROM marketplace.inventory_locations location WHERE location.id = v_plan.pickup_location_id
      AND location.organisation_id = v_order.seller_organisation_id
  ) THEN
    RAISE EXCEPTION 'partner_pickup_site_not_approved' USING ERRCODE = '55000';
  END IF;

  SELECT slot.* INTO v_slot FROM marketplace.assisted_pickup_slots slot
    JOIN marketplace.assisted_pickup_slot_holds hold ON hold.slot_id = slot.id
   WHERE hold.stock_reservation_id = v_stock.id FOR SHARE OF slot;
  IF (NOT FOUND AND v_plan.partner_site_approval_id IS NOT NULL)
     OR (FOUND AND (v_slot.pickup_location_id <> v_plan.pickup_location_id OR v_slot.slot_status <> 'OPEN')) THEN
    RAISE EXCEPTION 'assisted_pickup_slot_ineligible' USING ERRCODE = '55000';
  END IF;

  SELECT lot.expires_on INTO v_lot_expires_on FROM marketplace.inventory_lots lot
    JOIN marketplace.product_skus sku ON sku.id = lot.product_sku_id
    JOIN marketplace.fulfilment_handling_policies handling ON handling.product_sku_id = sku.id
   WHERE lot.id = v_stock.inventory_lot_id AND lot.inventory_location_id = v_plan.pickup_location_id
     AND lot.organisation_id = v_order.seller_organisation_id AND sku.id = v_line.product_sku_id
     AND lot.lot_status = 'AVAILABLE' AND sku.product_status = 'ACTIVE'
     AND handling.verification_status = 'VERIFIED' AND handling.handling_class = 'AMBIENT'
     AND (NOT handling.requires_lot_expiry OR lot.expires_on IS NOT NULL)
   FOR SHARE OF lot, sku, handling;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'assisted_pickup_lot_ineligible' USING ERRCODE = '55000';
  END IF;

  v_now := clock_timestamp();
  IF v_lot_expires_on <= (v_now AT TIME ZONE 'Asia/Kolkata')::date THEN
    RAISE EXCEPTION 'assisted_pickup_lot_ineligible' USING ERRCODE = '55000';
  END IF;
  IF v_slot.id IS NOT NULL AND (v_now < v_slot.opens_at OR v_now >= v_slot.closes_at) THEN
    RAISE EXCEPTION 'assisted_pickup_slot_ineligible' USING ERRCODE = '55000';
  END IF;
  IF v_now >= LEAST(v_stock.held_until, v_plan.proof_expires_at) THEN
    RAISE EXCEPTION 'assisted_pickup_hold_or_proof_expired' USING ERRCODE = '55000';
  END IF;

  INSERT INTO marketplace.assisted_pickup_handovers
    (stock_reservation_id,handover_id,operator_user_id,handed_over_at)
  VALUES (v_stock.id,p_handover_id,p_operator_user_id,v_now)
  ON CONFLICT DO NOTHING RETURNING * INTO v_handover;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'conflicting_assisted_pickup_handover' USING ERRCODE = '22023';
  END IF;

  UPDATE marketplace.stock_reservations SET consumed_at = v_now WHERE id = v_stock.id;
  -- Convert the held movement to dispatch without giving the quantity back to availability.
  INSERT INTO marketplace.inventory_movements
    (inventory_lot_id,movement_type,quantity_delta,reference_type,reference_id,actor_user_id)
  VALUES (v_stock.inventory_lot_id,'RELEASE',v_stock.quantity,'STOCK_RESERVATION',v_stock.id,p_operator_user_id),
         (v_stock.inventory_lot_id,'DISPATCH',-v_stock.quantity,'ORDER_LINE',v_line.id,p_operator_user_id);
  RETURN v_handover;
END;
$$;

REVOKE ALL ON marketplace.partner_pickup_site_approvals, marketplace.assisted_pickup_plans,
  marketplace.assisted_pickup_handovers, marketplace.assisted_pickup_slots, marketplace.assisted_pickup_slot_holds
  FROM PUBLIC, anonymous, authenticated;
REVOKE ALL ON FUNCTION marketplace.restore_assisted_pickup_capacity(),
  marketplace.partner_pickup_site_is_approved(uuid,uuid,uuid,uuid,uuid),
  marketplace.complete_assisted_pickup(uuid,uuid,uuid,uuid,uuid,text)
  FROM PUBLIC, anonymous, authenticated;

COMMIT;
