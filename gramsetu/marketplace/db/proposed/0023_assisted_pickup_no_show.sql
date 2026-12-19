-- M6 isolated closeout for an expired pickup whose stock is verified unclaimed at the site.
BEGIN;

CREATE TABLE marketplace.assisted_pickup_no_shows (
  stock_reservation_id uuid PRIMARY KEY REFERENCES marketplace.assisted_pickup_plans(stock_reservation_id),
  closeout_id uuid NOT NULL UNIQUE,
  operator_user_id uuid NOT NULL REFERENCES neon_auth."user"(id),
  expiry_reason text NOT NULL CHECK (expiry_reason IN ('PROOF_EXPIRED','STOCK_HOLD_EXPIRED','PICKUP_SLOT_ENDED')),
  evidence_sha256 text NOT NULL CHECK (evidence_sha256 ~ '^[0-9a-f]{64}$'),
  closed_at timestamptz NOT NULL
);

ALTER TABLE marketplace.assisted_pickup_no_shows ENABLE ROW LEVEL SECURITY;

CREATE TRIGGER assisted_pickup_no_shows_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.assisted_pickup_no_shows
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();

CREATE FUNCTION marketplace.close_expired_assisted_pickup(
  p_closeout_id uuid, p_stock_reservation_id uuid, p_pickup_location_id uuid,
  p_operator_user_id uuid, p_unclaimed_stock_verified boolean, p_evidence_sha256 text
) RETURNS marketplace.assisted_pickup_no_shows
LANGUAGE plpgsql SET search_path = pg_catalog, marketplace
AS $$
DECLARE
  v_order marketplace.orders;
  v_stock marketplace.stock_reservations;
  v_plan marketplace.assisted_pickup_plans;
  v_closeout marketplace.assisted_pickup_no_shows;
  v_slot_closes_at timestamptz;
  v_expires_at timestamptz;
BEGIN
  IF p_closeout_id IS NULL OR p_stock_reservation_id IS NULL OR p_pickup_location_id IS NULL
     OR p_operator_user_id IS NULL OR p_evidence_sha256 IS NULL OR p_evidence_sha256 !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'invalid_assisted_pickup_closeout' USING ERRCODE = '22023';
  END IF;
  IF p_unclaimed_stock_verified IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'assisted_pickup_unclaimed_stock_unverified' USING ERRCODE = '55000';
  END IF;

  -- Serialize with handover, ordinary release and expiry for this order.
  SELECT customer_order.* INTO STRICT v_order FROM marketplace.orders customer_order
    JOIN marketplace.order_lines line ON line.order_id = customer_order.id
    JOIN marketplace.stock_reservations stock ON stock.order_line_id = line.id
   WHERE stock.id = p_stock_reservation_id FOR UPDATE OF customer_order;
  SELECT * INTO STRICT v_stock FROM marketplace.stock_reservations WHERE id = p_stock_reservation_id FOR UPDATE;
  SELECT * INTO STRICT v_plan FROM marketplace.assisted_pickup_plans WHERE stock_reservation_id = v_stock.id;

  PERFORM 1 FROM marketplace.inventory_locations location
    JOIN marketplace.organisation_members member ON member.organisation_id = location.organisation_id
   WHERE location.id = v_plan.pickup_location_id AND location.id = p_pickup_location_id AND location.location_status = 'ACTIVE'
     AND member.user_id = p_operator_user_id AND member.membership_status = 'ACTIVE'
     AND member.member_role IN ('OWNER','ADMIN','INVENTORY_OPERATOR','PARTNER_OPERATOR') FOR SHARE OF location, member;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'assisted_pickup_operator_not_authorised' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_closeout FROM marketplace.assisted_pickup_no_shows WHERE stock_reservation_id = v_stock.id;
  IF FOUND THEN
    IF (v_closeout.closeout_id, v_closeout.operator_user_id, v_closeout.evidence_sha256)
       IS DISTINCT FROM (p_closeout_id, p_operator_user_id, p_evidence_sha256) THEN
      RAISE EXCEPTION 'conflicting_assisted_pickup_closeout' USING ERRCODE = '22023';
    END IF;
    RETURN v_closeout;
  END IF;

  IF v_stock.consumed_at IS NOT NULL OR EXISTS (
    SELECT 1 FROM marketplace.assisted_pickup_handovers WHERE stock_reservation_id = v_stock.id
  ) THEN
    RAISE EXCEPTION 'assisted_pickup_already_collected' USING ERRCODE = '55000';
  END IF;
  IF v_stock.released_at IS NOT NULL OR v_order.order_status <> 'PACKED'
     OR v_order.customer_profile_id <> v_plan.customer_profile_id
     OR EXISTS (SELECT 1 FROM marketplace.fulfilment_slot_holds WHERE stock_reservation_id = v_stock.id) THEN
    RAISE EXCEPTION 'assisted_pickup_closeout_ineligible' USING ERRCODE = '55000';
  END IF;

  SELECT slot.closes_at INTO v_slot_closes_at FROM marketplace.assisted_pickup_slots slot
    JOIN marketplace.assisted_pickup_slot_holds hold ON hold.slot_id = slot.id
   WHERE hold.stock_reservation_id = v_stock.id FOR UPDATE OF slot;

  PERFORM 1 FROM marketplace.inventory_lots lot
    JOIN marketplace.order_lines line ON line.product_sku_id = lot.product_sku_id
   WHERE lot.id = v_stock.inventory_lot_id AND lot.inventory_location_id = v_plan.pickup_location_id
     AND lot.organisation_id = v_order.seller_organisation_id AND line.id = v_stock.order_line_id
   FOR UPDATE OF lot;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'assisted_pickup_closeout_lot_mismatch' USING ERRCODE = '55000';
  END IF;

  v_expires_at := LEAST(v_stock.held_until, v_plan.proof_expires_at, v_slot_closes_at);
  IF clock_timestamp() < v_expires_at THEN
    RAISE EXCEPTION 'assisted_pickup_still_claimable' USING ERRCODE = '55000';
  END IF;

  SELECT * INTO STRICT v_stock FROM marketplace.restore_unconsumed_stock_hold(v_stock.id, 'PICKUP_NO_SHOW', p_operator_user_id);
  INSERT INTO marketplace.assisted_pickup_no_shows
    (stock_reservation_id,closeout_id,operator_user_id,expiry_reason,evidence_sha256,closed_at)
  VALUES (v_stock.id,p_closeout_id,p_operator_user_id,
          CASE WHEN v_expires_at = v_stock.held_until THEN 'STOCK_HOLD_EXPIRED'
               WHEN v_expires_at = v_plan.proof_expires_at THEN 'PROOF_EXPIRED'
               ELSE 'PICKUP_SLOT_ENDED' END,
          p_evidence_sha256,v_stock.released_at)
  ON CONFLICT DO NOTHING RETURNING * INTO v_closeout;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'conflicting_assisted_pickup_closeout' USING ERRCODE = '22023';
  END IF;
  RETURN v_closeout;
END;
$$;

REVOKE ALL ON marketplace.assisted_pickup_no_shows FROM PUBLIC, anonymous, authenticated;
REVOKE ALL ON FUNCTION marketplace.close_expired_assisted_pickup(uuid,uuid,uuid,uuid,boolean,text)
  FROM PUBLIC, anonymous, authenticated;

COMMIT;
