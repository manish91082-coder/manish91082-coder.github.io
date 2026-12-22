-- M6 isolated prototype for one approved receipt per return case.
BEGIN;

ALTER TABLE marketplace.returns
  ADD COLUMN approved_receipt_quantity numeric(12,3) CHECK (approved_receipt_quantity > 0),
  ADD COLUMN approved_receipt_assignment_id uuid REFERENCES marketplace.partner_assignments(id),
  ADD COLUMN approved_receipt_location_id uuid REFERENCES marketplace.inventory_locations(id),
  ADD CONSTRAINT returns_receipt_approval_complete CHECK (
    num_nonnulls(approved_receipt_quantity, approved_receipt_assignment_id, approved_receipt_location_id) IN (0, 3)
  );

CREATE TABLE marketplace.return_receipts (
  return_id uuid PRIMARY KEY REFERENCES marketplace.returns(id),
  order_line_id uuid NOT NULL REFERENCES marketplace.order_lines(id),
  dispatch_movement_id uuid NOT NULL REFERENCES marketplace.inventory_movements(id),
  receiving_assignment_id uuid NOT NULL REFERENCES marketplace.partner_assignments(id),
  receiving_location_id uuid NOT NULL REFERENCES marketplace.inventory_locations(id),
  quarantine_lot_id uuid NOT NULL UNIQUE REFERENCES marketplace.inventory_lots(id),
  quantity numeric(12,3) NOT NULL CHECK (quantity > 0),
  evidence_sha256 text NOT NULL CHECK (evidence_sha256 ~ '^[0-9a-f]{64}$'),
  received_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX return_receipts_order_line_idx ON marketplace.return_receipts(order_line_id);
CREATE INDEX return_receipts_dispatch_movement_idx ON marketplace.return_receipts(dispatch_movement_id);
CREATE INDEX return_dispatch_moves_lot_idx ON marketplace.inventory_movements(inventory_lot_id)
  WHERE movement_type = 'DISPATCH';
ALTER TABLE marketplace.return_receipts ENABLE ROW LEVEL SECURITY;

CREATE TRIGGER return_receipts_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.return_receipts
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();

CREATE FUNCTION marketplace.receive_return_into_quarantine(
  p_return_id uuid,
  p_dispatch_movement_id uuid,
  p_receiving_assignment_id uuid,
  p_inventory_location_id uuid,
  p_quantity numeric,
  p_evidence_sha256 text
) RETURNS marketplace.return_receipts
LANGUAGE plpgsql SET search_path = pg_catalog, marketplace
AS $$
DECLARE
  v_order marketplace.orders;
  v_line marketplace.order_lines;
  v_return marketplace.returns;
  v_dispatch marketplace.inventory_movements;
  v_source marketplace.inventory_lots;
  v_receipt marketplace.return_receipts;
  v_quarantine_id uuid;
  v_line_received numeric;
  v_dispatch_received numeric;
BEGIN
  IF p_return_id IS NULL OR p_dispatch_movement_id IS NULL OR p_receiving_assignment_id IS NULL
     OR p_inventory_location_id IS NULL OR p_quantity IS NULL OR p_quantity <= 0
     OR p_quantity > 999999999.999 OR p_quantity <> round(p_quantity, 3)
     OR p_evidence_sha256 IS NULL OR p_evidence_sha256 !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'invalid_return_receipt' USING ERRCODE = '22023';
  END IF;

  -- Match stock order/line lock ordering and serialize receipts across cases for the same order.
  SELECT customer_order.* INTO STRICT v_order
    FROM marketplace.orders customer_order JOIN marketplace.returns return_case ON return_case.order_id = customer_order.id
   WHERE return_case.id = p_return_id FOR UPDATE OF customer_order;
  SELECT * INTO STRICT v_return FROM marketplace.returns
   WHERE id = p_return_id AND order_id = v_order.id FOR UPDATE;
  SELECT * INTO STRICT v_line FROM marketplace.order_lines
   WHERE id = v_return.order_line_id AND order_id = v_order.id FOR UPDATE;

  SELECT * INTO v_receipt FROM marketplace.return_receipts WHERE return_id = p_return_id;
  IF FOUND THEN
    IF (v_receipt.dispatch_movement_id, v_receipt.receiving_assignment_id,
        v_receipt.receiving_location_id, v_receipt.quantity, v_receipt.evidence_sha256)
       IS DISTINCT FROM (p_dispatch_movement_id, p_receiving_assignment_id,
                         p_inventory_location_id, p_quantity, p_evidence_sha256) THEN
      RAISE EXCEPTION 'conflicting_return_receipt_replay' USING ERRCODE = '22023';
    END IF;
    RETURN v_receipt;
  END IF;

  IF v_order.order_status NOT IN ('DELIVERED', 'RETURN_REQUESTED')
     OR v_order.customer_profile_id <> v_return.customer_profile_id
     OR v_return.return_status NOT IN ('APPROVED', 'PICKUP_PENDING')
     OR v_return.approved_receipt_assignment_id IS DISTINCT FROM p_receiving_assignment_id
     OR v_return.approved_receipt_location_id IS DISTINCT FROM p_inventory_location_id
     OR v_return.approved_receipt_quantity IS NULL OR p_quantity > v_return.approved_receipt_quantity THEN
    RAISE EXCEPTION 'return_receipt_not_approved' USING ERRCODE = '55000';
  END IF;

  PERFORM 1 FROM marketplace.partner_assignments assignment
    JOIN marketplace.partner_profiles partner ON partner.id = assignment.partner_profile_id
    JOIN marketplace.inventory_locations location ON location.organisation_id = partner.organisation_id
   WHERE assignment.id = p_receiving_assignment_id AND assignment.order_id = v_order.id
     AND assignment.assignment_type IN ('COLLECTION', 'PICKUP') AND assignment.assignment_status = 'COMPLETED'
     AND partner.partner_type IN ('COLLECTION', 'LOCAL_STORE') AND partner.capability_status = 'ACTIVE'
     AND location.id = p_inventory_location_id AND location.location_status = 'ACTIVE'
   FOR SHARE OF assignment, partner, location;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'return_receiving_site_ineligible' USING ERRCODE = '55000';
  END IF;

  SELECT * INTO v_dispatch FROM marketplace.inventory_movements
   WHERE id = p_dispatch_movement_id AND movement_type = 'DISPATCH'
     AND reference_type = 'ORDER_LINE' AND reference_id = v_line.id AND quantity_delta < 0 FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'return_dispatch_evidence_missing' USING ERRCODE = '55000';
  END IF;

  SELECT * INTO v_source FROM marketplace.inventory_lots WHERE id = v_dispatch.inventory_lot_id FOR SHARE;
  IF v_source.organisation_id IS DISTINCT FROM v_order.seller_organisation_id
     OR v_source.product_sku_id IS DISTINCT FROM v_line.product_sku_id THEN
    RAISE EXCEPTION 'return_dispatch_lot_mismatch' USING ERRCODE = '55000';
  END IF;

  SELECT COALESCE(sum(quantity), 0), COALESCE(sum(quantity) FILTER (WHERE dispatch_movement_id = v_dispatch.id), 0)
    INTO v_line_received, v_dispatch_received FROM marketplace.return_receipts WHERE order_line_id = v_line.id;
  IF v_line_received + p_quantity > v_line.quantity OR v_dispatch_received + p_quantity > -v_dispatch.quantity_delta THEN
    RAISE EXCEPTION 'return_quantity_exceeds_dispatch' USING ERRCODE = '55000';
  END IF;

  INSERT INTO marketplace.inventory_lots
    (organisation_id, product_sku_id, inventory_location_id, lot_code, quantity_received,
     quantity_available, manufactured_on, expires_on, lot_status)
  VALUES (v_source.organisation_id, v_source.product_sku_id, p_inventory_location_id, 'RETURN:' || p_return_id,
          p_quantity, 0, v_source.manufactured_on, v_source.expires_on,
          CASE WHEN v_source.lot_status IN ('RECALLED','EXPIRED') THEN v_source.lot_status ELSE 'QUARANTINE' END)
  RETURNING id INTO v_quarantine_id;

  INSERT INTO marketplace.inventory_movements
    (inventory_lot_id, movement_type, quantity_delta, reference_type, reference_id)
  VALUES (v_quarantine_id, 'RETURN', p_quantity, 'RETURN', p_return_id);

  INSERT INTO marketplace.return_receipts
    (return_id, order_line_id, dispatch_movement_id, receiving_assignment_id, receiving_location_id, quarantine_lot_id, quantity, evidence_sha256)
  VALUES (p_return_id, v_line.id, v_dispatch.id, p_receiving_assignment_id, p_inventory_location_id, v_quarantine_id, p_quantity, p_evidence_sha256)
  RETURNING * INTO v_receipt;

  UPDATE marketplace.returns SET return_status = 'RECEIVED' WHERE id = p_return_id;
  RETURN v_receipt;
END;
$$;

CREATE FUNCTION marketplace.propagate_return_lot_hold()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, marketplace
AS $$
BEGIN
  -- Preserve receipt and inspection evidence while carrying a source hold to its return lots.
  UPDATE marketplace.inventory_lots child SET lot_status = NEW.lot_status
    FROM marketplace.inventory_movements dispatch
    JOIN marketplace.return_receipts receipt ON receipt.dispatch_movement_id = dispatch.id
   WHERE dispatch.inventory_lot_id = NEW.id AND dispatch.movement_type = 'DISPATCH'
     AND child.id = receipt.quarantine_lot_id
     AND child.lot_status <> 'RECALLED' AND child.lot_status <> NEW.lot_status;
  RETURN NEW;
END;
$$;

CREATE TRIGGER return_propagate_lot_hold
AFTER UPDATE OF lot_status ON marketplace.inventory_lots FOR EACH ROW
WHEN (OLD.lot_status IS DISTINCT FROM NEW.lot_status AND NEW.lot_status IN ('RECALLED','EXPIRED'))
EXECUTE FUNCTION marketplace.propagate_return_lot_hold();

REVOKE ALL ON marketplace.return_receipts FROM PUBLIC, anonymous, authenticated;
REVOKE ALL ON FUNCTION marketplace.receive_return_into_quarantine(uuid,uuid,uuid,uuid,numeric,text),
  marketplace.propagate_return_lot_hold()
  FROM PUBLIC, anonymous, authenticated;

COMMIT;
