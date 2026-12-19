-- M6: site-scoped reconciliation of dispatched stock in the isolated proposal suite.
BEGIN;

CREATE TABLE marketplace.inventory_reconciliation_site_assignments (
  location_id uuid NOT NULL REFERENCES marketplace.inventory_locations(id),
  organisation_member_id uuid NOT NULL REFERENCES marketplace.organisation_members(id),
  assigned_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  revoked_at timestamptz,
  PRIMARY KEY (location_id, organisation_member_id),
  CHECK (revoked_at IS NULL OR revoked_at >= assigned_at)
);

ALTER TABLE marketplace.inventory_reconciliation_site_assignments ENABLE ROW LEVEL SECURITY;

CREATE INDEX inventory_reconciliation_active_assignments_by_member_idx
  ON marketplace.inventory_reconciliation_site_assignments(organisation_member_id, location_id)
  WHERE revoked_at IS NULL;

-- The roster and transfer read share the same site authorization.
CREATE VIEW marketplace.assigned_inventory_reconciliation_sites AS
SELECT location.id AS location_id, location.location_name
  FROM marketplace.inventory_reconciliation_site_assignments assignment
  JOIN marketplace.inventory_locations location ON location.id = assignment.location_id
  JOIN marketplace.organisations organisation ON organisation.id = location.organisation_id
  JOIN marketplace.organisation_members member ON member.id = assignment.organisation_member_id
 WHERE assignment.revoked_at IS NULL
   AND location.location_status = 'ACTIVE' AND member.organisation_id = location.organisation_id
   AND organisation.organisation_status IN ('VERIFIED','ACTIVE')
   AND member.user_id = marketplace.current_auth_user_id() AND member.membership_status = 'ACTIVE'
   AND member.member_role IN ('OWNER','ADMIN','INVENTORY_OPERATOR');

CREATE FUNCTION marketplace.list_assigned_reconciliation_sites()
RETURNS TABLE (location_id uuid, location_name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp
AS $$
  SELECT site.location_id, site.location_name
    FROM marketplace.assigned_inventory_reconciliation_sites site
   ORDER BY site.location_name, site.location_id;
$$;

ALTER TABLE marketplace.inventory_transfer_dispatches
  ADD COLUMN dispatch_source_location_id uuid REFERENCES marketplace.inventory_locations(id);

CREATE FUNCTION marketplace.snapshot_inventory_transfer_source_location()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, marketplace
AS $$
BEGIN
  SELECT lot.inventory_location_id INTO STRICT NEW.dispatch_source_location_id
    FROM marketplace.inventory_lots lot
   WHERE lot.id = NEW.source_lot_id;
  RETURN NEW;
END;
$$;

CREATE TRIGGER inventory_transfer_dispatches_source_location
BEFORE INSERT ON marketplace.inventory_transfer_dispatches
FOR EACH ROW EXECUTE FUNCTION marketplace.snapshot_inventory_transfer_source_location();

CREATE INDEX inventory_transfer_dispatches_source_day_idx
  ON marketplace.inventory_transfer_dispatches(dispatch_source_location_id, dispatched_at DESC, transfer_id DESC);
CREATE INDEX inventory_transfer_dispatches_destination_day_idx
  ON marketplace.inventory_transfer_dispatches(destination_location_id, dispatched_at DESC, transfer_id DESC);

CREATE FUNCTION marketplace.read_inventory_transfer_reconciliation(
  p_location_id uuid, p_dispatch_day date, p_limit integer DEFAULT 50,
  p_before_dispatched_at timestamptz DEFAULT NULL, p_before_transfer_id uuid DEFAULT NULL
) RETURNS TABLE (
  transfer_id uuid,
  direction text,
  product_sku_id uuid,
  dispatched_at timestamptz,
  recorded_at timestamptz,
  receipt_status text,
  dispatched_quantity numeric,
  received_quantity numeric,
  quarantined_at_receipt_quantity numeric,
  missing_quantity numeric,
  in_transit_quantity numeric
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp
AS $$
DECLARE
  v_start timestamptz;
  v_end timestamptz;
BEGIN
  IF p_location_id IS NULL OR p_dispatch_day IS NULL OR NOT isfinite(p_dispatch_day)
     OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100
     OR (p_before_dispatched_at IS NULL) <> (p_before_transfer_id IS NULL) THEN
    RAISE EXCEPTION 'invalid_inventory_transfer_reconciliation_request' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM marketplace.assigned_inventory_reconciliation_sites site
     WHERE site.location_id = p_location_id
  ) THEN
    RAISE EXCEPTION 'inventory_transfer_reconciliation_not_authorised' USING ERRCODE = '42501';
  END IF;

  v_start := p_dispatch_day::timestamp AT TIME ZONE 'Asia/Kolkata';
  v_end := (p_dispatch_day + 1)::timestamp AT TIME ZONE 'Asia/Kolkata';
  RETURN QUERY
  WITH site_dispatches AS (
    SELECT dispatch.*, dispatch.destination_location_id = p_location_id AS is_inbound
      FROM marketplace.inventory_transfer_dispatches dispatch
      JOIN marketplace.inventory_transfer_routes route ON route.id = dispatch.route_id
      JOIN marketplace.inventory_lots lot ON lot.id = dispatch.source_lot_id
     WHERE dispatch.dispatched_at >= v_start AND dispatch.dispatched_at < v_end
       AND (p_before_dispatched_at IS NULL
            OR (dispatch.dispatched_at, dispatch.transfer_id) < (p_before_dispatched_at, p_before_transfer_id))
       AND (
         dispatch.destination_location_id = p_location_id
         OR dispatch.dispatch_source_location_id = p_location_id
         OR (dispatch.dispatch_source_location_id IS NULL
             AND route.source_location_id = p_location_id AND lot.inventory_location_id = p_location_id
             AND route.stock_owner_id = dispatch.stock_owner_id AND lot.organisation_id = dispatch.stock_owner_id
             AND route.product_sku_id = dispatch.product_sku_id AND lot.product_sku_id = dispatch.product_sku_id)
       )
     ORDER BY dispatch.dispatched_at DESC, dispatch.transfer_id DESC
     LIMIT p_limit
  )
  SELECT dispatch.transfer_id, CASE WHEN dispatch.is_inbound THEN 'INBOUND' ELSE 'OUTBOUND' END,
         dispatch.product_sku_id, dispatch.dispatched_at,
         COALESCE(receipt.received_at, discrepancy.recorded_at),
         CASE
           WHEN discrepancy.received_quantity = 0 THEN 'MISSING'
           WHEN discrepancy.transfer_id IS NOT NULL THEN 'SHORT'
           WHEN receipt.disposition = 'QUARANTINE' THEN 'QUARANTINED'
           WHEN receipt.transfer_id IS NOT NULL THEN 'RECEIVED'
           ELSE 'IN_TRANSIT'
         END,
         dispatch.quantity,
         CASE WHEN receipt.transfer_id IS NOT NULL THEN dispatch.quantity
              ELSE COALESCE(discrepancy.received_quantity, 0) END,
         CASE WHEN receipt.disposition = 'QUARANTINE' THEN dispatch.quantity
              ELSE COALESCE(discrepancy.received_quantity, 0) END,
         COALESCE(discrepancy.missing_quantity, 0),
         CASE WHEN receipt.transfer_id IS NULL AND discrepancy.transfer_id IS NULL THEN dispatch.quantity ELSE 0 END
    FROM site_dispatches dispatch
    LEFT JOIN marketplace.inventory_transfer_receipts receipt ON receipt.transfer_id = dispatch.transfer_id
    LEFT JOIN marketplace.inventory_transfer_discrepancies discrepancy ON discrepancy.transfer_id = dispatch.transfer_id
   ORDER BY dispatch.dispatched_at DESC, dispatch.transfer_id DESC;
END;
$$;

REVOKE ALL ON marketplace.inventory_reconciliation_site_assignments,
  marketplace.assigned_inventory_reconciliation_sites FROM PUBLIC, anonymous, authenticated;
REVOKE ALL ON FUNCTION marketplace.snapshot_inventory_transfer_source_location(),
  marketplace.list_assigned_reconciliation_sites(),
  marketplace.read_inventory_transfer_reconciliation(uuid,date,integer,timestamptz,uuid)
  FROM PUBLIC, anonymous, authenticated;
GRANT EXECUTE ON FUNCTION marketplace.list_assigned_reconciliation_sites(),
  marketplace.read_inventory_transfer_reconciliation(uuid,date,integer,timestamptz,uuid)
  TO authenticated;

COMMIT;
