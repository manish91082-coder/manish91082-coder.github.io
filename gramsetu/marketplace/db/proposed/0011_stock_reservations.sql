-- M4 prototype. Apply only to an isolated test database until routing and release gates are accepted.
BEGIN;

CREATE TABLE marketplace.stock_reservations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_line_id uuid NOT NULL UNIQUE REFERENCES marketplace.order_lines(id),
  inventory_lot_id uuid NOT NULL REFERENCES marketplace.inventory_lots(id),
  quantity numeric(14,3) NOT NULL CHECK (quantity > 0),
  held_until timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  released_at timestamptz,
  consumed_at timestamptz,
  release_reason text CHECK (release_reason IN ('EXPIRED','ORDER_TERMINATED','PICKUP_NO_SHOW')),
  CHECK ((released_at IS NULL) = (release_reason IS NULL)),
  CHECK (released_at IS NULL OR consumed_at IS NULL)
);

CREATE INDEX stock_reservations_open_expiry_idx
  ON marketplace.stock_reservations(held_until) WHERE released_at IS NULL AND consumed_at IS NULL;
CREATE INDEX stock_reservations_lot_idx ON marketplace.stock_reservations(inventory_lot_id);
ALTER TABLE marketplace.stock_reservations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.stock_reservations FROM PUBLIC, anonymous, authenticated;

-- Backend-only primitive for one order line and one selected lot.
-- Service area, handling, slot and partner gates belong to the allocator that chooses the lot.
CREATE FUNCTION marketplace.reserve_order_line_stock_at_location(
  p_order_line_id uuid,
  p_inventory_lot_id uuid,
  p_hold_minutes integer,
  p_approved_pickup_location_id uuid
) RETURNS marketplace.stock_reservations
LANGUAGE plpgsql
SET search_path = pg_catalog, marketplace
AS $$
DECLARE
  v_order marketplace.orders;
  v_line marketplace.order_lines;
  v_hold marketplace.stock_reservations;
  v_holding_since timestamptz;
BEGIN
  IF p_order_line_id IS NULL OR p_inventory_lot_id IS NULL THEN
    RAISE EXCEPTION 'stock_hold_identifiers_required' USING ERRCODE = '22023';
  END IF;
  IF p_hold_minutes IS NULL OR p_hold_minutes NOT BETWEEN 1 AND 30 THEN
    RAISE EXCEPTION 'invalid_stock_hold_duration' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO STRICT v_line FROM marketplace.order_lines WHERE id = p_order_line_id;
  -- Both reservation and release lock the order before touching the canonical lot.
  SELECT * INTO STRICT v_order FROM marketplace.orders WHERE id = v_line.order_id FOR UPDATE;
  SELECT * INTO STRICT v_line FROM marketplace.order_lines
   WHERE id = p_order_line_id AND order_id = v_order.id FOR UPDATE;
  SELECT * INTO v_hold FROM marketplace.stock_reservations WHERE order_line_id = v_line.id;
  IF FOUND THEN
    IF v_hold.inventory_lot_id <> p_inventory_lot_id OR v_hold.quantity <> v_line.quantity
       OR NOT EXISTS (
         SELECT 1 FROM marketplace.inventory_lots lot
           JOIN marketplace.inventory_locations location ON location.id = lot.inventory_location_id
          WHERE lot.id = v_hold.inventory_lot_id
            AND CASE WHEN p_approved_pickup_location_id IS NULL THEN location.organisation_id = lot.organisation_id
                     ELSE location.id = p_approved_pickup_location_id END
       ) THEN
      RAISE EXCEPTION 'stock_hold_replay_mismatch' USING ERRCODE = '22023';
    END IF;
    RETURN v_hold;
  END IF;

  IF v_order.order_status NOT IN ('ORDER_CREATED','PAYMENT_PENDING','COD_REVIEW') THEN
    RAISE EXCEPTION 'listing_ineligible_or_terms_changed' USING ERRCODE = '55000';
  END IF;

  -- Lock and recheck the current lot row in one update. The stock quantity is shared
  -- by all listings and collections that refer to this same organisation, SKU and lot.
  UPDATE marketplace.inventory_lots AS lot
     SET quantity_available = lot.quantity_available - v_line.quantity
   WHERE lot.id = p_inventory_lot_id
     AND lot.product_sku_id = v_line.product_sku_id
     AND lot.organisation_id = v_order.seller_organisation_id
     AND lot.lot_status = 'AVAILABLE'
     AND lot.quantity_available >= v_line.quantity
     AND (lot.expires_on IS NULL OR lot.expires_on >= (clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::date)
     AND EXISTS (
       SELECT 1 FROM marketplace.inventory_locations loc
       WHERE loc.id = lot.inventory_location_id
         AND CASE WHEN p_approved_pickup_location_id IS NULL THEN loc.organisation_id = lot.organisation_id
                  ELSE loc.id = p_approved_pickup_location_id END
         AND loc.location_status = 'ACTIVE'
     );
  IF NOT FOUND THEN
    RAISE EXCEPTION 'stock_unavailable_or_lot_ineligible' USING ERRCODE = '55000';
  END IF;

  -- Recheck price when the lot lock has been acquired, including time spent waiting.
  IF NOT EXISTS (
       SELECT 1 FROM marketplace.seller_listings l
       JOIN marketplace.product_skus s ON s.id = l.product_sku_id
       JOIN marketplace.organisations o ON o.id = l.organisation_id
       JOIN marketplace.seller_profiles sp ON sp.organisation_id = l.organisation_id
       WHERE l.id = v_line.seller_listing_id
         AND l.organisation_id = v_order.seller_organisation_id
         AND l.product_sku_id = v_line.product_sku_id
         AND l.listing_status = 'PUBLISHED'
         AND s.product_status = 'ACTIVE'
         AND o.organisation_status IN ('VERIFIED','ACTIVE')
         AND sp.verification_status = 'VERIFIED'
         AND l.currency = v_order.currency
         AND l.unit_price = v_line.unit_price_snapshot
         AND (l.price_valid_from IS NULL OR l.price_valid_from <= clock_timestamp())
         AND (l.price_valid_until IS NULL OR l.price_valid_until > clock_timestamp())
     ) THEN
    RAISE EXCEPTION 'listing_ineligible_or_terms_changed' USING ERRCODE = '55000';
  END IF;

  v_holding_since := clock_timestamp();
  INSERT INTO marketplace.stock_reservations
    (order_line_id, inventory_lot_id, quantity, held_until, created_at)
  VALUES
    (v_line.id, p_inventory_lot_id, v_line.quantity, v_holding_since + make_interval(mins => p_hold_minutes), v_holding_since)
  RETURNING * INTO v_hold;

  INSERT INTO marketplace.inventory_movements
    (inventory_lot_id, movement_type, quantity_delta, reference_type, reference_id)
  VALUES (v_hold.inventory_lot_id, 'RESERVE', -v_hold.quantity, 'STOCK_RESERVATION', v_hold.id);
  RETURN v_hold;
END;
$$;

-- Seller-operated stock remains the only default reservation path.
CREATE FUNCTION marketplace.reserve_order_line_stock(
  p_order_line_id uuid, p_inventory_lot_id uuid, p_hold_minutes integer
) RETURNS marketplace.stock_reservations
LANGUAGE sql SET search_path = pg_catalog, marketplace
AS $$
  SELECT * FROM marketplace.reserve_order_line_stock_at_location(
    p_order_line_id, p_inventory_lot_id, p_hold_minutes, NULL
  );
$$;

-- Internal inventory mutation. Call only after the workflow has authorised release.
CREATE FUNCTION marketplace.restore_unconsumed_stock_hold(
  p_reservation_id uuid, p_release_reason text, p_actor_user_id uuid
) RETURNS marketplace.stock_reservations
LANGUAGE plpgsql SET search_path = pg_catalog, marketplace
AS $$
DECLARE
  v_hold marketplace.stock_reservations;
BEGIN
  PERFORM 1 FROM marketplace.orders customer_order
    JOIN marketplace.order_lines line ON line.order_id = customer_order.id
    JOIN marketplace.stock_reservations stock ON stock.order_line_id = line.id
   WHERE stock.id = p_reservation_id FOR UPDATE OF customer_order;
  SELECT * INTO STRICT v_hold FROM marketplace.stock_reservations WHERE id = p_reservation_id FOR UPDATE;
  IF v_hold.released_at IS NOT NULL THEN
    RETURN v_hold;
  END IF;
  IF v_hold.consumed_at IS NOT NULL THEN
    RAISE EXCEPTION 'stock_hold_already_consumed' USING ERRCODE = '55000';
  END IF;

  -- Release any attached pickup capacity before locking the canonical lot.
  UPDATE marketplace.stock_reservations SET released_at = clock_timestamp(), release_reason = p_release_reason
   WHERE id = v_hold.id RETURNING * INTO v_hold;
  -- Restore the accountable quantity without reactivating a recalled or expired lot.
  UPDATE marketplace.inventory_lots SET quantity_available = quantity_available + v_hold.quantity
   WHERE id = v_hold.inventory_lot_id;
  INSERT INTO marketplace.inventory_movements
    (inventory_lot_id, movement_type, quantity_delta, reference_type, reference_id, actor_user_id)
  VALUES (v_hold.inventory_lot_id, 'RELEASE', v_hold.quantity, 'STOCK_RESERVATION', v_hold.id, p_actor_user_id);
  RETURN v_hold;
END;
$$;

CREATE FUNCTION marketplace.release_order_line_stock(p_order_line_id uuid)
RETURNS marketplace.stock_reservations
LANGUAGE plpgsql
SET search_path = pg_catalog, marketplace
AS $$
DECLARE
  v_order marketplace.orders;
  v_hold marketplace.stock_reservations;
  v_reason text;
BEGIN
  SELECT o.* INTO STRICT v_order
    FROM marketplace.orders o JOIN marketplace.order_lines line ON line.order_id = o.id
   WHERE line.id = p_order_line_id FOR UPDATE OF o;
  SELECT * INTO STRICT v_hold FROM marketplace.stock_reservations
   WHERE order_line_id = p_order_line_id FOR UPDATE;
  IF v_hold.released_at IS NOT NULL THEN
    RETURN v_hold;
  END IF;
  IF v_hold.consumed_at IS NOT NULL THEN
    RAISE EXCEPTION 'stock_hold_already_consumed' USING ERRCODE = '55000';
  END IF;

  IF v_order.order_status IN ('CANCELLED','PAYMENT_FAILED','SELLER_REJECTED') THEN
    v_reason := 'ORDER_TERMINATED';
  ELSIF v_order.order_status IN ('ORDER_CREATED','PAYMENT_PENDING','COD_REVIEW')
        AND v_hold.held_until <= clock_timestamp() THEN
    v_reason := 'EXPIRED';
  ELSE
    RAISE EXCEPTION 'stock_hold_cannot_release' USING ERRCODE = '55000';
  END IF;

  RETURN marketplace.restore_unconsumed_stock_hold(v_hold.id, v_reason, NULL);
END;
$$;

REVOKE ALL ON FUNCTION marketplace.reserve_order_line_stock_at_location(uuid,uuid,integer,uuid),
  marketplace.reserve_order_line_stock(uuid, uuid, integer)
  FROM PUBLIC, anonymous, authenticated;
REVOKE ALL ON FUNCTION marketplace.restore_unconsumed_stock_hold(uuid,text,uuid),
  marketplace.release_order_line_stock(uuid)
  FROM PUBLIC, anonymous, authenticated;

COMMIT;
