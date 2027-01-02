-- Read the historical stock journal alongside a closed internal Support case.
BEGIN;

CREATE INDEX return_custody_discrepancy_movements_idx
  ON marketplace.inventory_movements (reference_id)
  WHERE reference_type='RETURN_CUSTODY_DISCREPANCY';

CREATE FUNCTION marketplace.read_closed_return_custody_reconciliation(p_ticket_id uuid)
RETURNS TABLE (
  ticket_id uuid,return_id uuid,closed_at timestamptz,receipt_quantity numeric,
  expected_quantity numeric,received_quantity numeric,missing_quantity numeric,damaged_quantity numeric,
  quantity_adjustment numeric,reconciled boolean
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp
AS $$
BEGIN
  IF NOT (marketplace.has_platform_role('OPERATIONS_ADMIN') OR marketplace.has_platform_role('SUPER_ADMIN')) THEN
    RAISE EXCEPTION 'return_custody_reconciliation_not_authorised' USING ERRCODE='42501';
  END IF;

  RETURN QUERY SELECT ticket.id,handoff.return_id,closure.created_at,receipt.quantity,
                      discrepancy.expected_quantity,discrepancy.received_quantity,discrepancy.missing_quantity,
                      discrepancy.damaged_quantity,adjustment.quantity,
                      receipt.quantity=discrepancy.expected_quantity
                        AND adjustment.quantity=-discrepancy.missing_quantity
                        AND adjustment.entry_count=CASE WHEN discrepancy.missing_quantity>0 THEN 1 ELSE 0 END
                        AND adjustment.entry_count=adjustment.matching_count
    FROM marketplace.return_custody_support_handoffs handoff
    JOIN marketplace.support_tickets ticket ON ticket.id=handoff.ticket_id
    JOIN marketplace.support_ticket_triage_events closure ON closure.support_ticket_id=ticket.id
      AND closure.expected_revision=ticket.triage_revision-1 AND closure.action='CLOSE' AND closure.next_status='CLOSED'
    JOIN marketplace.return_custody_discrepancies discrepancy ON discrepancy.return_id=handoff.return_id
    JOIN marketplace.return_receipts receipt ON receipt.return_id=handoff.return_id
    CROSS JOIN LATERAL (
      SELECT COALESCE(sum(movement.quantity_delta),0) AS quantity,count(*) AS entry_count,
             count(*) FILTER (WHERE movement.inventory_lot_id=receipt.quarantine_lot_id
                                AND movement.movement_type='ADJUSTMENT') AS matching_count
        FROM marketplace.inventory_movements movement
       WHERE movement.reference_type='RETURN_CUSTODY_DISCREPANCY' AND movement.reference_id=handoff.return_id
    ) adjustment
   WHERE handoff.ticket_id=p_ticket_id AND ticket.ticket_status='CLOSED';
END;
$$;

REVOKE ALL ON FUNCTION marketplace.read_closed_return_custody_reconciliation(uuid)
  FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.read_closed_return_custody_reconciliation(uuid) TO authenticated;

COMMIT;
