-- Rule #27: disposable non-food POS stock allotment on the canonical inventory lot.
-- This is an internal synthetic inventory primitive, not an activated POS, payment or tax invoice.
BEGIN;
DO $$
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'city_pos_disposable_only' USING ERRCODE = '42501';
  END IF;
END;
$$;

CREATE TABLE marketplace.city_pos_stock_allotments (
  id uuid PRIMARY KEY,
  inventory_lot_id uuid NOT NULL REFERENCES marketplace.inventory_lots(id),
  seller_listing_id uuid NOT NULL REFERENCES marketplace.seller_listings(id),
  operator_user_id uuid NOT NULL REFERENCES neon_auth."user"(id),
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 1000),
  unit_price numeric(12,2) NOT NULL CHECK (unit_price > 0),
  allocated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE TABLE marketplace.city_pos_synthetic_receipts (
  id uuid PRIMARY KEY,
  allotment_id uuid NOT NULL REFERENCES marketplace.city_pos_stock_allotments(id),
  operator_user_id uuid NOT NULL REFERENCES neon_auth."user"(id),
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 1000),
  amount numeric(15,2) NOT NULL CHECK (amount > 0),
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX city_pos_receipts_allotment_idx ON marketplace.city_pos_synthetic_receipts(allotment_id);

ALTER TABLE marketplace.city_pos_stock_allotments ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_pos_stock_allotments FORCE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_pos_synthetic_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_pos_synthetic_receipts FORCE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.city_pos_stock_allotments, marketplace.city_pos_synthetic_receipts
  FROM PUBLIC, anonymous, authenticated;
CREATE TRIGGER city_pos_stock_allotments_append_only
  BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.city_pos_stock_allotments
  FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();
CREATE TRIGGER city_pos_synthetic_receipts_append_only
  BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.city_pos_synthetic_receipts
  FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();

CREATE FUNCTION marketplace.allocate_city_pos_test_stock(
  p_id uuid, p_lot uuid, p_listing uuid, p_operator uuid, p_quantity integer
) RETURNS marketplace.city_pos_stock_allotments
LANGUAGE plpgsql SET search_path = pg_catalog, marketplace AS $$
DECLARE
  v_allotment marketplace.city_pos_stock_allotments;
  v_price numeric(12,2);
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'city_pos_disposable_only' USING ERRCODE = '42501';
  END IF;
  IF p_id IS NULL OR p_lot IS NULL OR p_listing IS NULL OR p_operator IS NULL
      OR p_quantity IS NULL OR p_quantity NOT BETWEEN 1 AND 1000 THEN
    RAISE EXCEPTION 'invalid_city_pos_allotment' USING ERRCODE = '22023';
  END IF;
  -- The same row lock serializes POS allocation against online reservations.
  PERFORM 1 FROM marketplace.inventory_lots WHERE id = p_lot FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'city_pos_stock_unavailable' USING ERRCODE = '55000';
  END IF;
  SELECT * INTO v_allotment FROM marketplace.city_pos_stock_allotments WHERE id = p_id;
  IF FOUND THEN
    IF (v_allotment.inventory_lot_id, v_allotment.seller_listing_id,
        v_allotment.operator_user_id, v_allotment.quantity)
      IS DISTINCT FROM (p_lot, p_listing, p_operator, p_quantity) THEN
      RAISE EXCEPTION 'city_pos_allotment_replay_conflict' USING ERRCODE = '22023';
    END IF;
    RETURN v_allotment;
  END IF;

  -- First trial is ART only, verified ambient handling, non-expiring lot, at the stock owner's active site.
  -- No food, listed-on-behalf third-party location, drafts, recalled lots or unapproved operators.
  SELECT l.unit_price INTO v_price
  FROM marketplace.inventory_lots lot
  JOIN marketplace.inventory_locations loc ON loc.id = lot.inventory_location_id
    AND loc.organisation_id = lot.organisation_id
  JOIN marketplace.product_skus sku ON sku.id = lot.product_sku_id
  JOIN marketplace.fulfilment_handling_policies hp ON hp.product_sku_id = sku.id
  JOIN marketplace.seller_listings l ON l.id = p_listing AND l.organisation_id = lot.organisation_id
    AND l.product_sku_id = lot.product_sku_id
  JOIN marketplace.organisations org ON org.id = lot.organisation_id
  JOIN marketplace.seller_profiles sp ON sp.organisation_id = lot.organisation_id
  JOIN marketplace.organisation_members m ON m.organisation_id = lot.organisation_id AND m.user_id = p_operator
  WHERE lot.id = p_lot AND lot.lot_status = 'AVAILABLE' AND lot.expires_on IS NULL
    AND lot.quantity_available >= p_quantity AND loc.location_status = 'ACTIVE'
    AND sku.category_code = 'ART' AND sku.product_status = 'ACTIVE'
    AND hp.handling_class = 'AMBIENT' AND hp.verification_status = 'VERIFIED' AND NOT hp.requires_lot_expiry
    AND org.organisation_status IN ('VERIFIED','ACTIVE') AND sp.verification_status = 'VERIFIED'
    AND m.membership_status = 'ACTIVE' AND m.member_role IN ('OWNER','ADMIN','SELLER_OPERATOR','INVENTORY_OPERATOR')
    AND l.listing_status = 'PUBLISHED' AND l.currency = 'INR' AND l.unit_price > 0
    AND (l.price_valid_from IS NULL OR l.price_valid_from <= clock_timestamp())
    AND (l.price_valid_until IS NULL OR l.price_valid_until > clock_timestamp())
  FOR SHARE OF loc, sku, hp, l, org, sp, m;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'city_pos_stock_or_actor_ineligible' USING ERRCODE = '55000';
  END IF;

  INSERT INTO marketplace.city_pos_stock_allotments (id, inventory_lot_id, seller_listing_id, operator_user_id, quantity, unit_price)
    VALUES (p_id, p_lot, p_listing, p_operator, p_quantity, v_price)
    RETURNING * INTO v_allotment;
  UPDATE marketplace.inventory_lots SET quantity_available = quantity_available - p_quantity WHERE id = p_lot;
  INSERT INTO marketplace.inventory_movements
      (inventory_lot_id,movement_type,quantity_delta,reference_type,reference_id,actor_user_id)
    VALUES (p_lot,'RESERVE',-p_quantity,'CITY_POS_TEST_ALLOTMENT',p_id,p_operator);
  RETURN v_allotment;
END;
$$;

CREATE FUNCTION marketplace.replay_city_pos_test_receipt(
  p_receipt uuid, p_allotment uuid, p_operator uuid, p_quantity integer
) RETURNS marketplace.city_pos_synthetic_receipts
LANGUAGE plpgsql SET search_path = pg_catalog, marketplace AS $$
DECLARE
  v_allotment marketplace.city_pos_stock_allotments;
  v_receipt marketplace.city_pos_synthetic_receipts;
  v_sold bigint;
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'city_pos_disposable_only' USING ERRCODE = '42501';
  END IF;
  IF p_receipt IS NULL OR p_allotment IS NULL OR p_operator IS NULL
     OR p_quantity IS NULL OR p_quantity NOT BETWEEN 1 AND 1000 THEN
    RAISE EXCEPTION 'invalid_city_pos_receipt' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_allotment FROM marketplace.city_pos_stock_allotments WHERE id = p_allotment FOR UPDATE;
  IF NOT FOUND OR v_allotment.operator_user_id <> p_operator THEN
    RAISE EXCEPTION 'city_pos_allotment_not_authorised' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_receipt FROM marketplace.city_pos_synthetic_receipts WHERE id = p_receipt;
  IF FOUND THEN
    IF (v_receipt.allotment_id, v_receipt.operator_user_id, v_receipt.quantity)
        IS DISTINCT FROM (p_allotment, p_operator, p_quantity) THEN
      RAISE EXCEPTION 'city_pos_receipt_replay_conflict' USING ERRCODE = '22023';
    END IF;
    RETURN v_receipt;
  END IF;
  SELECT coalesce(sum(quantity),0) INTO v_sold FROM marketplace.city_pos_synthetic_receipts WHERE allotment_id = p_allotment;
  IF v_sold + p_quantity > v_allotment.quantity THEN
    RAISE EXCEPTION 'city_pos_allotment_exhausted' USING ERRCODE = '55000';
  END IF;
  INSERT INTO marketplace.city_pos_synthetic_receipts (id, allotment_id, operator_user_id, quantity, amount)
    VALUES (p_receipt,p_allotment,p_operator,p_quantity,v_allotment.unit_price * p_quantity)
    RETURNING * INTO v_receipt;
  -- Do not debit the canonical lot again; the allotted stock was already excluded.
  -- This receipt is synthetic evidence and never creates a payment or settlement.
  RETURN v_receipt;
END;
$$;
REVOKE ALL ON FUNCTION marketplace.allocate_city_pos_test_stock(uuid,uuid,uuid,uuid,integer),
  marketplace.replay_city_pos_test_receipt(uuid,uuid,uuid,integer) FROM PUBLIC, anonymous, authenticated;

COMMIT;
