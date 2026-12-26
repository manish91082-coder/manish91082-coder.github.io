-- M6: preserve evidence of short or missing transfers without releasing stock or settling the loss.
BEGIN;

CREATE TABLE marketplace.inventory_transfer_discrepancies (
  transfer_id uuid PRIMARY KEY REFERENCES marketplace.inventory_transfer_dispatches(transfer_id),
  receiver_id uuid NOT NULL REFERENCES neon_auth."user"(id),
  destination_lot_id uuid UNIQUE REFERENCES marketplace.inventory_lots(id),
  received_quantity numeric(14,3) NOT NULL CHECK (received_quantity >= 0),
  missing_quantity numeric(14,3) NOT NULL CHECK (missing_quantity > 0),
  evidence_sha256 text NOT NULL CHECK (evidence_sha256 ~ '^[0-9a-f]{64}$'),
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK ((received_quantity > 0) = (destination_lot_id IS NOT NULL))
);

ALTER TABLE marketplace.inventory_transfer_discrepancies ENABLE ROW LEVEL SECURITY;

CREATE TRIGGER inventory_transfer_discrepancies_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.inventory_transfer_discrepancies
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();

CREATE FUNCTION marketplace.record_inventory_transfer_discrepancy(
  p_transfer_id uuid, p_receiver_id uuid, p_received_quantity numeric, p_evidence_sha256 text
) RETURNS marketplace.inventory_transfer_discrepancies
LANGUAGE plpgsql SET search_path = pg_catalog, marketplace
AS $$
DECLARE
  v_dispatch marketplace.inventory_transfer_dispatches;
  v_discrepancy marketplace.inventory_transfer_discrepancies;
  v_destination_lot uuid;
BEGIN
  IF p_transfer_id IS NULL OR p_receiver_id IS NULL OR p_received_quantity IS NULL
     OR p_received_quantity < 0 OR p_received_quantity > 99999999999.999
     OR p_received_quantity <> round(p_received_quantity,3)
     OR p_evidence_sha256 IS NULL OR p_evidence_sha256 !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'invalid_inventory_transfer_discrepancy' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO STRICT v_dispatch FROM marketplace.inventory_transfer_dispatches WHERE transfer_id = p_transfer_id;
  -- This is the same lock order as the full receipt and lot recall paths.
  PERFORM 1 FROM marketplace.inventory_lots WHERE id = v_dispatch.source_lot_id FOR UPDATE;

  PERFORM 1 FROM marketplace.inventory_locations location
    JOIN marketplace.organisation_members member ON member.organisation_id = location.organisation_id
   WHERE location.id = v_dispatch.destination_location_id AND member.user_id = p_receiver_id
     AND member.member_role IN ('OWNER','ADMIN','INVENTORY_OPERATOR') AND member.membership_status = 'ACTIVE'
   FOR SHARE OF location, member;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'inventory_transfer_receiver_not_authorised' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_discrepancy FROM marketplace.inventory_transfer_discrepancies WHERE transfer_id = p_transfer_id;
  IF FOUND THEN
    IF (v_discrepancy.receiver_id, v_discrepancy.received_quantity, v_discrepancy.evidence_sha256)
       IS DISTINCT FROM (p_receiver_id, p_received_quantity, p_evidence_sha256) THEN
      RAISE EXCEPTION 'conflicting_inventory_transfer_discrepancy' USING ERRCODE = '22023';
    END IF;
    RETURN v_discrepancy;
  END IF;

  IF EXISTS (SELECT 1 FROM marketplace.inventory_transfer_receipts WHERE transfer_id = p_transfer_id) THEN
    RAISE EXCEPTION 'inventory_transfer_receipt_already_recorded' USING ERRCODE = '55000';
  END IF;
  IF p_received_quantity >= v_dispatch.quantity THEN
    RAISE EXCEPTION 'inventory_transfer_discrepancy_requires_short_quantity' USING ERRCODE = '22023';
  END IF;

  IF p_received_quantity > 0 THEN
    INSERT INTO marketplace.inventory_lots
      (organisation_id,product_sku_id,inventory_location_id,lot_code,
       quantity_received,quantity_available,manufactured_on,expires_on,lot_status)
    VALUES (v_dispatch.stock_owner_id,v_dispatch.product_sku_id,v_dispatch.destination_location_id,'TRANSFER-SHORT:' || p_transfer_id,
            p_received_quantity,0,v_dispatch.manufactured_on,v_dispatch.expires_on,'QUARANTINE')
    RETURNING id INTO v_destination_lot;

    INSERT INTO marketplace.inventory_movements
      (inventory_lot_id,movement_type,quantity_delta,reference_type,reference_id,actor_user_id)
    VALUES (v_destination_lot,'RECEIVE',p_received_quantity,'INVENTORY_TRANSFER',p_transfer_id,p_receiver_id);
  END IF;

  INSERT INTO marketplace.inventory_transfer_discrepancies
    (transfer_id,receiver_id,destination_lot_id,received_quantity,missing_quantity,evidence_sha256)
  VALUES (p_transfer_id,p_receiver_id,v_destination_lot,p_received_quantity,
          v_dispatch.quantity-p_received_quantity,p_evidence_sha256)
  RETURNING * INTO v_discrepancy;
  RETURN v_discrepancy;
END;
$$;

CREATE FUNCTION marketplace.reject_receipt_after_transfer_discrepancy()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, marketplace
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM marketplace.inventory_transfer_discrepancies WHERE transfer_id = NEW.transfer_id) THEN
    RAISE EXCEPTION 'inventory_transfer_discrepancy_already_recorded' USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER inventory_transfer_receipts_discrepancy_guard
BEFORE INSERT ON marketplace.inventory_transfer_receipts
FOR EACH ROW EXECUTE FUNCTION marketplace.reject_receipt_after_transfer_discrepancy();

CREATE OR REPLACE FUNCTION marketplace.propagate_transfer_lot_hold()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, marketplace
AS $$
BEGIN
  UPDATE marketplace.inventory_lots child SET lot_status = NEW.lot_status
    FROM marketplace.inventory_transfer_dispatches dispatch
    LEFT JOIN marketplace.inventory_transfer_receipts receipt USING (transfer_id)
    LEFT JOIN marketplace.inventory_transfer_discrepancies discrepancy USING (transfer_id)
   WHERE dispatch.source_lot_id = NEW.id
     AND child.id = COALESCE(receipt.destination_lot_id, discrepancy.destination_lot_id)
     AND child.lot_status <> 'RECALLED' AND child.lot_status <> NEW.lot_status;
  RETURN NEW;
END;
$$;

REVOKE ALL ON marketplace.inventory_transfer_discrepancies FROM PUBLIC, anonymous, authenticated;
REVOKE ALL ON FUNCTION marketplace.record_inventory_transfer_discrepancy(uuid,uuid,numeric,text),
  marketplace.reject_receipt_after_transfer_discrepancy()
  FROM PUBLIC, anonymous, authenticated;

COMMIT;
