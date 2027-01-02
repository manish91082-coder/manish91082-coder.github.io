-- M6 disposable accounting for missing or damaged quantities on a quarantined return.
BEGIN;

CREATE TABLE marketplace.return_custody_discrepancies (
  return_id uuid PRIMARY KEY REFERENCES marketplace.return_custody_dispatches(return_id),
  inspector_id uuid NOT NULL REFERENCES neon_auth."user"(id),
  expected_quantity numeric(12,3) NOT NULL CHECK (expected_quantity>0),
  received_quantity numeric(12,3) NOT NULL CHECK (received_quantity BETWEEN 0 AND expected_quantity),
  missing_quantity numeric(12,3) GENERATED ALWAYS AS (expected_quantity-received_quantity) STORED,
  damaged_quantity numeric(12,3) NOT NULL CHECK (damaged_quantity BETWEEN 0 AND received_quantity),
  evidence_sha256 text NOT NULL CHECK (evidence_sha256 ~ '^[0-9a-f]{64}$'),
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (received_quantity<expected_quantity OR damaged_quantity>0)
);

ALTER TABLE marketplace.return_custody_discrepancies ENABLE ROW LEVEL SECURITY;

CREATE TRIGGER return_custody_discrepancies_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.return_custody_discrepancies
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();

CREATE FUNCTION marketplace.reject_return_arrival_after_discrepancy()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, marketplace, pg_temp
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM marketplace.return_custody_discrepancies WHERE return_id=NEW.return_id) THEN
    RAISE EXCEPTION 'return_custody_discrepancy_already_recorded' USING ERRCODE='55000';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER return_custody_arrival_discrepancy_guard
BEFORE INSERT ON marketplace.return_custody_arrivals
FOR EACH ROW EXECUTE FUNCTION marketplace.reject_return_arrival_after_discrepancy();

CREATE FUNCTION marketplace.record_return_custody_discrepancy(
  p_return_id uuid,p_destination_id uuid,p_actor_id uuid,p_received numeric,p_damaged numeric,p_evidence_sha256 text
) RETURNS marketplace.return_custody_discrepancies
LANGUAGE plpgsql SET search_path = pg_catalog, marketplace, pg_temp
AS $$
DECLARE
  v_status text;
  v_owner uuid;
  v_dispatch marketplace.return_custody_dispatches;
  v_receipt marketplace.return_receipts;
  v_lot marketplace.inventory_lots;
  v_discrepancy marketplace.return_custody_discrepancies;
BEGIN
  IF p_return_id IS NULL OR p_destination_id IS NULL OR p_actor_id IS NULL
     OR p_received IS NULL OR p_received NOT BETWEEN 0 AND 999999999.999 OR p_received<>round(p_received,3)
     OR p_damaged IS NULL OR p_damaged NOT BETWEEN 0 AND p_received OR p_damaged<>round(p_damaged,3)
     OR p_evidence_sha256 IS NULL OR p_evidence_sha256 !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'invalid_return_custody_discrepancy' USING ERRCODE='22023';
  END IF;

  -- Full arrival and discrepancy share the return lock.
  SELECT return_status INTO STRICT v_status FROM marketplace.returns WHERE id=p_return_id FOR UPDATE;
  SELECT * INTO v_dispatch FROM marketplace.return_custody_dispatches WHERE return_id=p_return_id;
  IF NOT FOUND OR v_dispatch.destination_id<>p_destination_id THEN
    RAISE EXCEPTION 'return_custody_arrival_not_dispatched' USING ERRCODE='55000';
  END IF;
  v_owner := marketplace.return_custody_authorise_counter_actor(p_destination_id,p_actor_id);
  IF p_actor_id=v_dispatch.dispatcher_id THEN
    RAISE EXCEPTION 'return_custody_arrival_requires_independent_inspector' USING ERRCODE='42501';
  END IF;

  SELECT * INTO v_discrepancy FROM marketplace.return_custody_discrepancies WHERE return_id=p_return_id;
  IF FOUND THEN
    IF (v_discrepancy.inspector_id,v_discrepancy.received_quantity,v_discrepancy.damaged_quantity,v_discrepancy.evidence_sha256)
       IS DISTINCT FROM (p_actor_id,p_received,p_damaged,p_evidence_sha256) THEN
      RAISE EXCEPTION 'conflicting_return_custody_discrepancy' USING ERRCODE='22023';
    END IF;
    RETURN v_discrepancy;
  END IF;
  IF EXISTS (SELECT 1 FROM marketplace.return_custody_arrivals WHERE return_id=p_return_id) THEN
    RAISE EXCEPTION 'return_custody_arrival_already_recorded' USING ERRCODE='55000';
  END IF;

  SELECT * INTO STRICT v_receipt FROM marketplace.return_receipts WHERE return_id=p_return_id;
  IF p_received>v_receipt.quantity OR (p_received=v_receipt.quantity AND p_damaged=0) THEN
    RAISE EXCEPTION 'return_custody_discrepancy_requires_missing_or_damaged' USING ERRCODE='22023';
  END IF;
  SELECT * INTO STRICT v_lot FROM marketplace.inventory_lots WHERE id=v_receipt.quarantine_lot_id FOR UPDATE;
  IF v_status<>'RECEIVED' OR v_lot.organisation_id<>v_owner OR v_lot.inventory_location_id<>v_receipt.receiving_location_id
     OR v_lot.quantity_received<>v_receipt.quantity OR v_lot.quantity_available<>0
     OR v_lot.lot_status NOT IN ('QUARANTINE','RECALLED','EXPIRED') THEN
    RAISE EXCEPTION 'return_custody_arrival_mismatch' USING ERRCODE='55000';
  END IF;

  INSERT INTO marketplace.return_custody_discrepancies
    (return_id,inspector_id,expected_quantity,received_quantity,damaged_quantity,evidence_sha256)
  VALUES (p_return_id,p_actor_id,v_receipt.quantity,p_received,p_damaged,p_evidence_sha256)
  RETURNING * INTO v_discrepancy;

  -- The receipt keeps its historical quantity. Move only what actually arrived.
  -- Retain the original lot identity so source recall and expiry still apply.
  UPDATE marketplace.inventory_lots
     SET quantity_received=p_received,
         inventory_location_id=CASE WHEN p_received>0 THEN p_destination_id ELSE inventory_location_id END,
         lot_status=CASE WHEN p_received=0 AND lot_status='QUARANTINE' THEN 'CLOSED' ELSE lot_status END
   WHERE id=v_lot.id;

  IF v_discrepancy.missing_quantity>0 THEN
    INSERT INTO marketplace.inventory_movements
      (inventory_lot_id,movement_type,quantity_delta,reference_type,reference_id,actor_user_id)
    VALUES (v_lot.id,'ADJUSTMENT',-v_discrepancy.missing_quantity,'RETURN_CUSTODY_DISCREPANCY',p_return_id,p_actor_id);
  END IF;
  RETURN v_discrepancy;
END;
$$;

REVOKE ALL ON marketplace.return_custody_discrepancies FROM PUBLIC,anonymous,authenticated;
REVOKE ALL ON FUNCTION marketplace.record_return_custody_discrepancy(uuid,uuid,uuid,numeric,numeric,text),
  marketplace.reject_return_arrival_after_discrepancy() FROM PUBLIC,anonymous,authenticated;

COMMIT;
