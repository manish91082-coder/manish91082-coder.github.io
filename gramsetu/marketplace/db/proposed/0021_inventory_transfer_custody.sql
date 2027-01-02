-- M6 isolated custody transfer prototype. Ownership remains with the source lot owner.
BEGIN;

CREATE TABLE marketplace.inventory_transfer_routes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  stock_owner_id uuid NOT NULL REFERENCES marketplace.organisations(id),
  product_sku_id uuid NOT NULL REFERENCES marketplace.product_skus(id),
  source_location_id uuid NOT NULL REFERENCES marketplace.inventory_locations(id),
  destination_location_id uuid NOT NULL REFERENCES marketplace.inventory_locations(id),
  authorisation_status text NOT NULL DEFAULT 'PENDING' CHECK (authorisation_status IN ('PENDING','VERIFIED','SUSPENDED')),
  CHECK (source_location_id <> destination_location_id),
  UNIQUE (stock_owner_id, product_sku_id, source_location_id, destination_location_id)
);

CREATE TABLE marketplace.inventory_transfer_dispatches (
  transfer_id uuid PRIMARY KEY,
  route_id uuid NOT NULL REFERENCES marketplace.inventory_transfer_routes(id),
  source_lot_id uuid NOT NULL REFERENCES marketplace.inventory_lots(id),
  destination_location_id uuid NOT NULL REFERENCES marketplace.inventory_locations(id),
  stock_owner_id uuid NOT NULL REFERENCES marketplace.organisations(id),
  product_sku_id uuid NOT NULL REFERENCES marketplace.product_skus(id),
  dispatcher_id uuid NOT NULL REFERENCES neon_auth."user"(id),
  quantity numeric(14,3) NOT NULL CHECK (quantity > 0),
  manufactured_on date,
  expires_on date,
  evidence_sha256 text NOT NULL CHECK (evidence_sha256 ~ '^[0-9a-f]{64}$'),
  dispatched_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX inventory_transfer_source_lot_idx ON marketplace.inventory_transfer_dispatches(source_lot_id);

CREATE TABLE marketplace.inventory_transfer_receipts (
  transfer_id uuid PRIMARY KEY REFERENCES marketplace.inventory_transfer_dispatches(transfer_id),
  destination_lot_id uuid NOT NULL UNIQUE REFERENCES marketplace.inventory_lots(id),
  receiver_id uuid NOT NULL REFERENCES neon_auth."user"(id),
  received_intact boolean NOT NULL,
  disposition text NOT NULL CHECK (disposition IN ('AVAILABLE','QUARANTINE')),
  evidence_sha256 text NOT NULL CHECK (evidence_sha256 ~ '^[0-9a-f]{64}$'),
  received_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

ALTER TABLE marketplace.inventory_transfer_routes ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.inventory_transfer_dispatches ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.inventory_transfer_receipts ENABLE ROW LEVEL SECURITY;

CREATE TRIGGER inventory_transfer_dispatches_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.inventory_transfer_dispatches
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();

CREATE TRIGGER inventory_transfer_receipts_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.inventory_transfer_receipts
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();

CREATE FUNCTION marketplace.dispatch_inventory_transfer(
  p_transfer_id uuid, p_route_id uuid, p_source_lot_id uuid, p_dispatcher_id uuid,
  p_quantity numeric, p_evidence_sha256 text
) RETURNS marketplace.inventory_transfer_dispatches
LANGUAGE plpgsql SET search_path = pg_catalog, marketplace
AS $$
DECLARE
  v_source marketplace.inventory_lots;
  v_route marketplace.inventory_transfer_routes;
  v_dispatch marketplace.inventory_transfer_dispatches;
BEGIN
  IF p_transfer_id IS NULL OR p_route_id IS NULL OR p_source_lot_id IS NULL OR p_dispatcher_id IS NULL
     OR p_quantity IS NULL OR p_quantity <= 0 OR p_quantity > 99999999999.999 OR p_quantity <> round(p_quantity,3)
     OR p_evidence_sha256 IS NULL OR p_evidence_sha256 !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'invalid_inventory_transfer_dispatch' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO STRICT v_source FROM marketplace.inventory_lots WHERE id = p_source_lot_id FOR UPDATE;
  SELECT * INTO STRICT v_route FROM marketplace.inventory_transfer_routes WHERE id = p_route_id FOR SHARE;

  PERFORM 1 FROM marketplace.inventory_locations location
    JOIN marketplace.organisation_members member ON member.organisation_id = location.organisation_id
   WHERE location.id = v_source.inventory_location_id AND member.user_id = p_dispatcher_id
     AND member.member_role IN ('OWNER','ADMIN','INVENTORY_OPERATOR') AND member.membership_status = 'ACTIVE'
   FOR SHARE OF location, member;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'inventory_transfer_dispatcher_not_authorised' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_dispatch FROM marketplace.inventory_transfer_dispatches WHERE transfer_id = p_transfer_id;
  IF FOUND THEN
    IF (v_dispatch.route_id, v_dispatch.source_lot_id, v_dispatch.dispatcher_id, v_dispatch.quantity, v_dispatch.evidence_sha256)
       IS DISTINCT FROM (p_route_id, p_source_lot_id, p_dispatcher_id, p_quantity, p_evidence_sha256) THEN
      RAISE EXCEPTION 'conflicting_inventory_transfer_dispatch' USING ERRCODE = '22023';
    END IF;
    RETURN v_dispatch;
  END IF;

  IF v_route.authorisation_status <> 'VERIFIED' OR v_route.stock_owner_id <> v_source.organisation_id
     OR v_route.product_sku_id <> v_source.product_sku_id OR v_route.source_location_id <> v_source.inventory_location_id
     OR v_source.lot_status <> 'AVAILABLE' OR v_source.quantity_available < p_quantity
     OR (v_source.expires_on IS NOT NULL AND v_source.expires_on <= current_date) THEN
    RAISE EXCEPTION 'inventory_transfer_source_ineligible' USING ERRCODE = '55000';
  END IF;

  PERFORM 1 FROM marketplace.inventory_locations source_location
    JOIN marketplace.inventory_locations destination ON destination.id = v_route.destination_location_id
    JOIN marketplace.product_skus sku ON sku.id = v_source.product_sku_id
    JOIN marketplace.fulfilment_handling_policies handling ON handling.product_sku_id = sku.id
   WHERE source_location.id = v_route.source_location_id
     AND source_location.location_status = 'ACTIVE' AND destination.location_status = 'ACTIVE'
     AND sku.product_status = 'ACTIVE' AND handling.verification_status = 'VERIFIED' AND handling.handling_class = 'AMBIENT'
     AND (NOT handling.requires_lot_expiry OR v_source.expires_on IS NOT NULL)
   FOR SHARE OF source_location, destination, sku, handling;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'inventory_transfer_handling_or_site_ineligible' USING ERRCODE = '55000';
  END IF;

  INSERT INTO marketplace.inventory_transfer_dispatches
    (transfer_id,route_id,source_lot_id,destination_location_id,stock_owner_id,product_sku_id,
     dispatcher_id,quantity,manufactured_on,expires_on,evidence_sha256)
  VALUES (p_transfer_id,p_route_id,p_source_lot_id,v_route.destination_location_id,v_source.organisation_id,
          v_source.product_sku_id,p_dispatcher_id,p_quantity,v_source.manufactured_on,v_source.expires_on,p_evidence_sha256)
  ON CONFLICT DO NOTHING RETURNING * INTO v_dispatch;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'conflicting_inventory_transfer_dispatch' USING ERRCODE = '22023';
  END IF;

  UPDATE marketplace.inventory_lots SET quantity_available = quantity_available - p_quantity WHERE id = p_source_lot_id;
  INSERT INTO marketplace.inventory_movements
    (inventory_lot_id,movement_type,quantity_delta,reference_type,reference_id,actor_user_id)
  VALUES (p_source_lot_id,'DISPATCH',-p_quantity,'INVENTORY_TRANSFER',p_transfer_id,p_dispatcher_id);
  RETURN v_dispatch;
END;
$$;

CREATE FUNCTION marketplace.receive_inventory_transfer(
  p_transfer_id uuid, p_receiver_id uuid, p_quantity numeric, p_received_intact boolean, p_evidence_sha256 text
) RETURNS marketplace.inventory_transfer_receipts
LANGUAGE plpgsql SET search_path = pg_catalog, marketplace
AS $$
DECLARE
  v_dispatch marketplace.inventory_transfer_dispatches;
  v_source marketplace.inventory_lots;
  v_receipt marketplace.inventory_transfer_receipts;
  v_destination_lot uuid;
  v_disposition text := 'QUARANTINE';
BEGIN
  IF p_transfer_id IS NULL OR p_receiver_id IS NULL OR p_quantity IS NULL OR p_quantity <= 0
     OR p_received_intact IS NULL OR p_evidence_sha256 IS NULL OR p_evidence_sha256 !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'invalid_inventory_transfer_receipt' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO STRICT v_dispatch FROM marketplace.inventory_transfer_dispatches WHERE transfer_id = p_transfer_id;
  SELECT * INTO STRICT v_source FROM marketplace.inventory_lots WHERE id = v_dispatch.source_lot_id FOR UPDATE;

  PERFORM 1 FROM marketplace.inventory_locations location
    JOIN marketplace.organisation_members member ON member.organisation_id = location.organisation_id
   WHERE location.id = v_dispatch.destination_location_id AND member.user_id = p_receiver_id
     AND member.member_role IN ('OWNER','ADMIN','INVENTORY_OPERATOR') AND member.membership_status = 'ACTIVE'
   FOR SHARE OF location, member;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'inventory_transfer_receiver_not_authorised' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_receipt FROM marketplace.inventory_transfer_receipts WHERE transfer_id = p_transfer_id;
  IF FOUND THEN
    IF (v_receipt.receiver_id, v_receipt.received_intact, v_receipt.evidence_sha256, v_dispatch.quantity)
       IS DISTINCT FROM (p_receiver_id, p_received_intact, p_evidence_sha256, p_quantity) THEN
      RAISE EXCEPTION 'conflicting_inventory_transfer_receipt' USING ERRCODE = '22023';
    END IF;
    RETURN v_receipt;
  END IF;
  IF p_quantity <> v_dispatch.quantity THEN
    RAISE EXCEPTION 'inventory_transfer_quantity_mismatch' USING ERRCODE = '55000';
  END IF;

  PERFORM 1 FROM marketplace.inventory_transfer_routes route
    JOIN marketplace.inventory_locations location ON location.id = v_dispatch.destination_location_id
    JOIN marketplace.product_skus sku ON sku.id = v_dispatch.product_sku_id
    JOIN marketplace.fulfilment_handling_policies handling ON handling.product_sku_id = sku.id
   WHERE route.id = v_dispatch.route_id AND route.authorisation_status = 'VERIFIED'
     AND route.destination_location_id = v_dispatch.destination_location_id
     AND route.source_location_id = v_source.inventory_location_id
     AND route.stock_owner_id = v_dispatch.stock_owner_id AND route.product_sku_id = v_dispatch.product_sku_id
     AND location.location_status = 'ACTIVE' AND sku.product_status = 'ACTIVE'
     AND handling.verification_status = 'VERIFIED' AND handling.handling_class = 'AMBIENT'
     AND p_received_intact AND v_source.lot_status = 'AVAILABLE'
     AND v_source.organisation_id = v_dispatch.stock_owner_id AND v_source.product_sku_id = v_dispatch.product_sku_id
     AND v_source.manufactured_on IS NOT DISTINCT FROM v_dispatch.manufactured_on
     AND v_source.expires_on IS NOT DISTINCT FROM v_dispatch.expires_on
     AND (NOT handling.requires_lot_expiry OR v_dispatch.expires_on IS NOT NULL)
     AND (v_dispatch.expires_on IS NULL OR v_dispatch.expires_on > current_date)
   FOR SHARE OF route, location, sku, handling;
  IF FOUND THEN
    v_disposition := 'AVAILABLE';
  END IF;

  INSERT INTO marketplace.inventory_lots
    (organisation_id,product_sku_id,inventory_location_id,lot_code,
     quantity_received,quantity_available,manufactured_on,expires_on,lot_status)
  VALUES (v_dispatch.stock_owner_id,v_dispatch.product_sku_id,v_dispatch.destination_location_id,'TRANSFER:' || p_transfer_id,
          p_quantity,CASE WHEN v_disposition = 'AVAILABLE' THEN p_quantity ELSE 0 END,
          v_dispatch.manufactured_on,v_dispatch.expires_on,v_disposition)
  RETURNING id INTO v_destination_lot;

  INSERT INTO marketplace.inventory_transfer_receipts
    (transfer_id,destination_lot_id,receiver_id,received_intact,disposition,evidence_sha256)
  VALUES (p_transfer_id,v_destination_lot,p_receiver_id,p_received_intact,v_disposition,p_evidence_sha256)
  RETURNING * INTO v_receipt;

  INSERT INTO marketplace.inventory_movements
    (inventory_lot_id,movement_type,quantity_delta,reference_type,reference_id,actor_user_id)
  VALUES (v_destination_lot,'RECEIVE',p_quantity,'INVENTORY_TRANSFER',p_transfer_id,p_receiver_id);
  RETURN v_receipt;
END;
$$;

-- Stop sale of already-received descendants when a previously dispatched lot is recalled or expired.
CREATE FUNCTION marketplace.propagate_transfer_lot_hold()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, marketplace
AS $$
BEGIN
  UPDATE marketplace.inventory_lots child SET lot_status = NEW.lot_status
    FROM marketplace.inventory_transfer_dispatches dispatch
    JOIN marketplace.inventory_transfer_receipts receipt ON receipt.transfer_id = dispatch.transfer_id
   WHERE dispatch.source_lot_id = NEW.id AND child.id = receipt.destination_lot_id
     AND child.lot_status <> 'RECALLED' AND child.lot_status <> NEW.lot_status;
  RETURN NEW;
END;
$$;

CREATE TRIGGER inventory_transfer_propagate_lot_hold
AFTER UPDATE OF lot_status ON marketplace.inventory_lots FOR EACH ROW
WHEN (OLD.lot_status IS DISTINCT FROM NEW.lot_status AND NEW.lot_status IN ('RECALLED','EXPIRED'))
EXECUTE FUNCTION marketplace.propagate_transfer_lot_hold();

REVOKE ALL ON marketplace.inventory_transfer_routes, marketplace.inventory_transfer_dispatches,
  marketplace.inventory_transfer_receipts FROM PUBLIC, anonymous, authenticated;
REVOKE ALL ON FUNCTION marketplace.dispatch_inventory_transfer(uuid,uuid,uuid,uuid,numeric,text),
  marketplace.receive_inventory_transfer(uuid,uuid,numeric,boolean,text), marketplace.propagate_transfer_lot_hold()
  FROM PUBLIC, anonymous, authenticated;

COMMIT;
