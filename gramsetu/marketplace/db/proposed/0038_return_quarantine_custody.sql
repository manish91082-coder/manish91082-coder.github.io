-- M6 disposable custody transfer for a whole quarantined third-party return.
BEGIN;

CREATE TABLE marketplace.return_custody_dispatches (
  return_id uuid PRIMARY KEY REFERENCES marketplace.return_inspections(return_id),
  route_id uuid NOT NULL REFERENCES marketplace.inventory_transfer_routes(id),
  destination_id uuid NOT NULL REFERENCES marketplace.inventory_locations(id),
  dispatcher_id uuid NOT NULL REFERENCES neon_auth."user"(id),
  evidence_sha256 text NOT NULL CHECK (evidence_sha256 ~ '^[0-9a-f]{64}$'),
  dispatched_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE TABLE marketplace.return_custody_arrivals (
  return_id uuid PRIMARY KEY REFERENCES marketplace.return_custody_dispatches(return_id),
  inspector_id uuid NOT NULL REFERENCES neon_auth."user"(id),
  quantity numeric(12,3) NOT NULL CHECK (quantity>0),
  condition_result text NOT NULL CHECK (condition_result IN ('PASS','FAIL')),
  evidence_sha256 text NOT NULL CHECK (evidence_sha256 ~ '^[0-9a-f]{64}$'),
  arrived_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

ALTER TABLE marketplace.return_custody_dispatches ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.return_custody_arrivals ENABLE ROW LEVEL SECURITY;

CREATE TRIGGER return_custody_dispatches_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.return_custody_dispatches
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();

CREATE TRIGGER return_custody_arrivals_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.return_custody_arrivals
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();

CREATE FUNCTION marketplace.return_custody_authorise_counter_actor(p_site uuid,p_actor uuid)
RETURNS uuid LANGUAGE plpgsql SET search_path = pg_catalog, marketplace, pg_temp
AS $$
DECLARE v_owner uuid;
BEGIN
  SELECT location.organisation_id INTO v_owner
    FROM marketplace.inventory_locations location
    JOIN marketplace.organisations organisation ON organisation.id=location.organisation_id
    JOIN marketplace.organisation_members member ON member.organisation_id=organisation.id
    JOIN marketplace.return_inspector_site_assignments assignment
      ON assignment.location_id=location.id AND assignment.organisation_member_id=member.id
   WHERE location.id=p_site AND location.location_status='ACTIVE'
     AND organisation.organisation_status IN ('ACTIVE','VERIFIED')
     AND member.user_id=p_actor AND member.membership_status='ACTIVE'
     AND member.member_role IN ('OWNER','ADMIN','INVENTORY_OPERATOR') AND assignment.revoked_at IS NULL
   FOR SHARE OF location,organisation,member,assignment;
  IF NOT FOUND THEN RAISE EXCEPTION 'return_custody_actor_not_authorised' USING ERRCODE='42501'; END IF;
  RETURN v_owner;
END;
$$;

CREATE FUNCTION marketplace.dispatch_quarantined_return(
  p_return_id uuid,p_route_id uuid,p_actor_id uuid,p_evidence_sha256 text
) RETURNS marketplace.return_custody_dispatches
LANGUAGE plpgsql SET search_path = pg_catalog, marketplace, pg_temp
AS $$
DECLARE
  v_status text;
  v_custodian uuid;
  v_receipt marketplace.return_receipts;
  v_dispatch marketplace.return_custody_dispatches;
  v_original marketplace.inventory_lots;
  v_lot marketplace.inventory_lots;
  v_route marketplace.inventory_transfer_routes;
BEGIN
  IF p_return_id IS NULL OR p_route_id IS NULL OR p_actor_id IS NULL
     OR p_evidence_sha256 IS NULL OR p_evidence_sha256 !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'invalid_return_custody_dispatch' USING ERRCODE='22023';
  END IF;

  SELECT return_status INTO STRICT v_status FROM marketplace.returns WHERE id=p_return_id FOR UPDATE;
  SELECT * INTO STRICT v_receipt FROM marketplace.return_receipts WHERE return_id=p_return_id;
  v_custodian := marketplace.return_custody_authorise_counter_actor(v_receipt.receiving_location_id,p_actor_id);
  SELECT * INTO v_dispatch FROM marketplace.return_custody_dispatches WHERE return_id=p_return_id;
  IF FOUND THEN
    IF (v_dispatch.route_id,v_dispatch.dispatcher_id,v_dispatch.evidence_sha256)
       IS DISTINCT FROM (p_route_id,p_actor_id,p_evidence_sha256) THEN
      RAISE EXCEPTION 'conflicting_return_custody_dispatch' USING ERRCODE='22023';
    END IF;
    RETURN v_dispatch;
  END IF;

  IF v_status<>'RECEIVED' OR NOT EXISTS (
    SELECT 1 FROM marketplace.return_inspections WHERE return_id=p_return_id
  ) THEN RAISE EXCEPTION 'return_custody_requires_initial_inspection' USING ERRCODE='55000'; END IF;

  -- Keep lock order compatible with source recall and return restock.
  SELECT original.* INTO STRICT v_original FROM marketplace.inventory_lots original
    JOIN marketplace.inventory_movements dispatch ON dispatch.inventory_lot_id=original.id
   WHERE dispatch.id=v_receipt.dispatch_movement_id FOR SHARE OF original,dispatch;
  SELECT * INTO STRICT v_lot FROM marketplace.inventory_lots WHERE id=v_receipt.quarantine_lot_id FOR UPDATE;

  IF v_custodian=v_lot.organisation_id OR v_original.organisation_id<>v_lot.organisation_id
     OR v_original.product_sku_id<>v_lot.product_sku_id OR v_lot.inventory_location_id<>v_receipt.receiving_location_id
     OR v_lot.quantity_received<>v_receipt.quantity OR v_lot.quantity_available<>0
     OR v_lot.lot_status NOT IN ('QUARANTINE','RECALLED','EXPIRED') THEN
    RAISE EXCEPTION 'return_custody_lot_ineligible' USING ERRCODE='55000';
  END IF;
  SELECT route.* INTO v_route FROM marketplace.inventory_transfer_routes route
    JOIN marketplace.inventory_locations destination ON destination.id=route.destination_location_id
    JOIN marketplace.organisations owner ON owner.id=destination.organisation_id
    JOIN marketplace.fulfilment_handling_policies handling ON handling.product_sku_id=route.product_sku_id
   WHERE route.id=p_route_id AND route.authorisation_status='VERIFIED'
     AND route.stock_owner_id=v_lot.organisation_id AND route.product_sku_id=v_lot.product_sku_id
     AND route.source_location_id=v_receipt.receiving_location_id
     AND destination.id=v_original.inventory_location_id AND destination.organisation_id=v_lot.organisation_id
     AND destination.location_status='ACTIVE' AND owner.organisation_status IN ('ACTIVE','VERIFIED')
     AND handling.verification_status='VERIFIED' AND handling.handling_class='AMBIENT'
     AND (NOT handling.requires_lot_expiry OR v_lot.expires_on IS NOT NULL)
   FOR SHARE OF route,destination,owner,handling;
  IF NOT FOUND THEN RAISE EXCEPTION 'return_custody_route_not_authorised' USING ERRCODE='55000'; END IF;

  INSERT INTO marketplace.return_custody_dispatches(return_id,route_id,destination_id,dispatcher_id,evidence_sha256)
  VALUES (p_return_id,p_route_id,v_route.destination_location_id,p_actor_id,p_evidence_sha256)
  RETURNING * INTO v_dispatch;
  RETURN v_dispatch;
END;
$$;

CREATE FUNCTION marketplace.inspect_quarantined_return_arrival(
  p_return_id uuid,p_destination_id uuid,p_actor_id uuid,p_quantity numeric,p_condition text,p_evidence_sha256 text
) RETURNS marketplace.return_custody_arrivals
LANGUAGE plpgsql SET search_path = pg_catalog, marketplace, pg_temp
AS $$
DECLARE
  v_status text;
  v_owner uuid;
  v_receipt marketplace.return_receipts;
  v_dispatch marketplace.return_custody_dispatches;
  v_arrival marketplace.return_custody_arrivals;
  v_lot marketplace.inventory_lots;
BEGIN
  IF p_return_id IS NULL OR p_destination_id IS NULL OR p_actor_id IS NULL
     OR p_quantity IS NULL OR p_quantity<=0 OR p_quantity<>round(p_quantity,3)
     OR p_condition IS NULL OR p_condition NOT IN ('PASS','FAIL')
     OR p_evidence_sha256 IS NULL OR p_evidence_sha256 !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'invalid_return_custody_arrival' USING ERRCODE='22023';
  END IF;

  SELECT return_status INTO STRICT v_status FROM marketplace.returns WHERE id=p_return_id FOR UPDATE;
  SELECT * INTO v_dispatch FROM marketplace.return_custody_dispatches WHERE return_id=p_return_id;
  IF NOT FOUND OR v_dispatch.destination_id<>p_destination_id THEN
    RAISE EXCEPTION 'return_custody_arrival_not_dispatched' USING ERRCODE='55000';
  END IF;
  v_owner := marketplace.return_custody_authorise_counter_actor(p_destination_id,p_actor_id);
  IF p_actor_id=v_dispatch.dispatcher_id THEN
    RAISE EXCEPTION 'return_custody_arrival_requires_independent_inspector' USING ERRCODE='42501';
  END IF;

  SELECT * INTO v_arrival FROM marketplace.return_custody_arrivals WHERE return_id=p_return_id;
  IF FOUND THEN
    IF (v_arrival.inspector_id,v_arrival.quantity,v_arrival.condition_result,v_arrival.evidence_sha256)
       IS DISTINCT FROM (p_actor_id,p_quantity,p_condition,p_evidence_sha256) THEN
      RAISE EXCEPTION 'conflicting_return_custody_arrival' USING ERRCODE='22023';
    END IF;
    RETURN v_arrival;
  END IF;

  SELECT * INTO STRICT v_receipt FROM marketplace.return_receipts WHERE return_id=p_return_id;
  SELECT * INTO STRICT v_lot FROM marketplace.inventory_lots WHERE id=v_receipt.quarantine_lot_id FOR UPDATE;
  IF v_status<>'RECEIVED' OR v_lot.organisation_id<>v_owner OR v_lot.inventory_location_id<>v_receipt.receiving_location_id
     OR p_quantity<>v_receipt.quantity OR v_lot.quantity_received<>p_quantity OR v_lot.quantity_available<>0
     OR v_lot.lot_status NOT IN ('QUARANTINE','RECALLED','EXPIRED') THEN
    RAISE EXCEPTION 'return_custody_arrival_mismatch' USING ERRCODE='55000';
  END IF;

  -- Receive an already dispatched parcel into quarantine even if its route has since closed.
  -- Move its single canonical lot; the original receipt remains the physical movement record.
  UPDATE marketplace.inventory_lots SET inventory_location_id=p_destination_id WHERE id=v_lot.id;
  INSERT INTO marketplace.return_custody_arrivals(return_id,inspector_id,quantity,condition_result,evidence_sha256)
  VALUES (p_return_id,p_actor_id,p_quantity,p_condition,p_evidence_sha256) RETURNING * INTO v_arrival;
  RETURN v_arrival;
END;
$$;

REVOKE ALL ON marketplace.return_custody_dispatches,marketplace.return_custody_arrivals FROM PUBLIC,anonymous,authenticated;
REVOKE ALL ON FUNCTION marketplace.return_custody_authorise_counter_actor(uuid,uuid),
  marketplace.dispatch_quarantined_return(uuid,uuid,uuid,text),
  marketplace.inspect_quarantined_return_arrival(uuid,uuid,uuid,numeric,text,text)
  FROM PUBLIC,anonymous,authenticated;

COMMIT;
