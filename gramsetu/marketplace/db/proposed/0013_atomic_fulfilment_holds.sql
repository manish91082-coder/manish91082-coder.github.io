-- M4 prototype. The trusted allocator must use these entry points together for slot-backed holds.
BEGIN;

CREATE TABLE marketplace.fulfilment_slot_holds (
  stock_reservation_id uuid PRIMARY KEY REFERENCES marketplace.stock_reservations(id),
  slot_id uuid NOT NULL REFERENCES marketplace.fulfilment_slot_capacity(id),
  requested_at timestamptz NOT NULL,
  released_at timestamptz
);

CREATE INDEX fulfilment_slot_holds_open_slot_idx
  ON marketplace.fulfilment_slot_holds(slot_id) WHERE released_at IS NULL;

ALTER TABLE marketplace.fulfilment_slot_holds ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.fulfilment_slot_holds FROM PUBLIC, anonymous, authenticated;

CREATE FUNCTION marketplace.reserve_order_line_fulfilment(
  p_order_line_id uuid,
  p_slot_id uuid,
  p_inventory_lot_id uuid,
  p_requested_at timestamptz,
  p_hold_minutes integer
) RETURNS marketplace.fulfilment_slot_holds
LANGUAGE plpgsql
SET search_path = pg_catalog, marketplace
AS $$
DECLARE
  v_stock marketplace.stock_reservations;
  v_hold marketplace.fulfilment_slot_holds;
  v_quantity numeric(12,3);
  v_order_id uuid;
BEGIN
  IF p_order_line_id IS NULL OR p_slot_id IS NULL OR p_inventory_lot_id IS NULL OR p_requested_at IS NULL
     OR p_hold_minutes IS NULL OR p_hold_minutes NOT BETWEEN 1 AND 30 THEN
    RAISE EXCEPTION 'invalid_fulfilment_hold_request' USING ERRCODE = '22023';
  END IF;

  -- Both entry points lock order, then slot, then stock. The order lock also
  -- serializes a retry with a reservation from an earlier request on that line.
  SELECT o.id INTO v_order_id FROM marketplace.orders o
    JOIN marketplace.order_lines line ON line.order_id = o.id
   WHERE line.id = p_order_line_id FOR UPDATE OF o;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'fulfilment_order_line_unknown' USING ERRCODE = '22023';
  END IF;

  SELECT quantity INTO STRICT v_quantity FROM marketplace.order_lines
   WHERE id = p_order_line_id AND order_id = v_order_id FOR UPDATE;
  SELECT * INTO v_stock FROM marketplace.stock_reservations WHERE order_line_id = p_order_line_id;
  IF FOUND THEN
    SELECT * INTO v_hold FROM marketplace.fulfilment_slot_holds WHERE stock_reservation_id = v_stock.id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'existing_stock_hold_has_no_fulfilment_slot' USING ERRCODE = '55000';
    END IF;
    IF v_hold.slot_id <> p_slot_id OR v_hold.requested_at <> p_requested_at
       OR v_stock.inventory_lot_id <> p_inventory_lot_id OR v_stock.quantity <> v_quantity THEN
      RAISE EXCEPTION 'fulfilment_hold_replay_mismatch' USING ERRCODE = '22023';
    END IF;
    RETURN v_hold;
  END IF;

  PERFORM 1 FROM marketplace.fulfilment_slot_capacity WHERE id = p_slot_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'fulfilment_slot_unavailable' USING ERRCODE = '55000';
  END IF;
  PERFORM 1 FROM marketplace.inventory_lots WHERE id = p_inventory_lot_id FOR UPDATE;
  IF NOT EXISTS (
    SELECT 1 FROM marketplace.fulfilment_candidates_for_line(
      p_order_line_id, p_requested_at, clock_timestamp()
    ) AS candidate
    WHERE candidate.slot_id = p_slot_id AND candidate.inventory_lot_id = p_inventory_lot_id
  ) THEN
    RAISE EXCEPTION 'fulfilment_candidate_no_longer_eligible' USING ERRCODE = '55000';
  END IF;

  SELECT * INTO STRICT v_stock FROM marketplace.reserve_order_line_stock(
    p_order_line_id, p_inventory_lot_id, p_hold_minutes
  );
  UPDATE marketplace.fulfilment_slot_capacity
     SET remaining_quantity = remaining_quantity - v_stock.quantity
   WHERE id = p_slot_id AND remaining_quantity >= v_stock.quantity;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'fulfilment_slot_unavailable' USING ERRCODE = '55000';
  END IF;

  INSERT INTO marketplace.fulfilment_slot_holds (stock_reservation_id, slot_id, requested_at)
  VALUES (v_stock.id, p_slot_id, p_requested_at)
  RETURNING * INTO v_hold;
  RETURN v_hold;
END;
$$;

CREATE FUNCTION marketplace.release_order_line_fulfilment(p_order_line_id uuid)
RETURNS marketplace.fulfilment_slot_holds
LANGUAGE plpgsql
SET search_path = pg_catalog, marketplace
AS $$
DECLARE
  v_stock marketplace.stock_reservations;
  v_hold marketplace.fulfilment_slot_holds;
BEGIN
  PERFORM 1 FROM marketplace.orders o
    JOIN marketplace.order_lines line ON line.order_id = o.id
   WHERE line.id = p_order_line_id FOR UPDATE OF o;

  SELECT hold.* INTO STRICT v_hold
    FROM marketplace.fulfilment_slot_holds hold
    JOIN marketplace.stock_reservations stock ON stock.id = hold.stock_reservation_id
   WHERE stock.order_line_id = p_order_line_id FOR UPDATE OF hold;
  IF v_hold.released_at IS NOT NULL THEN
    RETURN v_hold;
  END IF;

  PERFORM 1 FROM marketplace.fulfilment_slot_capacity WHERE id = v_hold.slot_id FOR UPDATE;
  SELECT * INTO STRICT v_stock FROM marketplace.release_order_line_stock(p_order_line_id);

  UPDATE marketplace.fulfilment_slot_capacity
     SET remaining_quantity = remaining_quantity + v_stock.quantity
   WHERE id = v_hold.slot_id;
  UPDATE marketplace.fulfilment_slot_holds
     SET released_at = v_stock.released_at
   WHERE stock_reservation_id = v_stock.id RETURNING * INTO v_hold;
  RETURN v_hold;
END;
$$;

REVOKE ALL ON FUNCTION marketplace.reserve_order_line_fulfilment(uuid, uuid, uuid, timestamptz, integer)
  FROM PUBLIC, anonymous, authenticated;
REVOKE ALL ON FUNCTION marketplace.release_order_line_fulfilment(uuid)
  FROM PUBLIC, anonymous, authenticated;
COMMIT;
