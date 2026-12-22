-- Aggregate readiness evidence for the two disposable pickup journeys.
BEGIN;
CREATE FUNCTION marketplace.read_sandbox_pickup_operations_health()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp
AS $$
DECLARE
  v_observed_at timestamptz := statement_timestamp();
  v_health jsonb;
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'sandbox_pickup_operations_only' USING ERRCODE='42501';
  END IF;
  IF NOT (marketplace.has_platform_role('OPERATIONS_ADMIN') OR marketplace.has_platform_role('SUPER_ADMIN')) THEN
    RAISE EXCEPTION 'sandbox_pickup_operations_role_required' USING ERRCODE='42501';
  END IF;

  WITH directions(direction) AS (
    VALUES ('CITY_FRANCHISE'::text),('GAON_SAATHI'::text)
  ), submitted AS (
    SELECT order_id,'CITY_FRANCHISE' AS direction FROM marketplace.franchise_sandbox_pickup_submissions
    UNION ALL
    SELECT order_id,'GAON_SAATHI' FROM marketplace.gaon_saathi_sandbox_order_submissions
  ), evidence AS (
    SELECT submitted.direction,o.order_status,
      EXISTS (
        SELECT 1 FROM marketplace.order_lines line
        JOIN marketplace.stock_reservations stock ON stock.order_line_id=line.id
        JOIN marketplace.assisted_pickup_handovers handover ON handover.stock_reservation_id=stock.id
        WHERE line.order_id=o.id
      ) AS dispatched,
      EXISTS (
        SELECT 1 FROM marketplace.return_receipts receipt
        JOIN marketplace.order_lines line ON line.id=receipt.order_line_id
        JOIN marketplace.inventory_lots returned ON returned.id=receipt.quarantine_lot_id
        WHERE line.order_id=o.id AND returned.lot_status IN ('QUARANTINE','RECALLED','EXPIRED') AND returned.quantity_available=0
       ) AS held_return,
      EXISTS (
        SELECT 1 FROM marketplace.return_receipts receipt
        JOIN marketplace.order_lines line ON line.id=receipt.order_line_id
        JOIN marketplace.inventory_lots returned ON returned.id=receipt.quarantine_lot_id
        WHERE line.order_id=o.id AND returned.lot_status='RECALLED'
      ) AS recalled_return,
      EXISTS (
        SELECT 1 FROM marketplace.order_lines line
        JOIN marketplace.stock_reservations stock ON stock.order_line_id=line.id
        WHERE line.order_id=o.id AND stock.held_until<=v_observed_at
          AND stock.released_at IS NULL AND stock.consumed_at IS NULL
      ) AS expired_hold,
      CASE
        WHEN payment.id IS NULL THEN 'NO_PAYMENT_ATTEMPT'
        WHEN capture.payment_event_id IS NULL THEN 'PENDING_CAPTURE'
        WHEN capture.credit_account='PAYMENT_REVIEW_SUSPENSE' THEN 'CAPTURE_REVIEW'
        ELSE review.current_result
      END AS reconciliation_status,
      EXISTS (
        SELECT 1 FROM marketplace.sandbox_pickup_finance_review_events acknowledged
        WHERE acknowledged.payment_id=payment.id AND acknowledged.action='ACKNOWLEDGE_MISMATCH'
          AND NOT EXISTS (
            SELECT 1 FROM marketplace.sandbox_pickup_finance_review_events verified
            WHERE verified.acknowledgement_id=acknowledged.event_id AND verified.action='VERIFY_MATCH'
          )
      ) AS open_finance_review,
      EXISTS (
        SELECT 1 FROM marketplace.sandbox_pickup_finance_review_events verified
        WHERE verified.payment_id=payment.id AND verified.action='VERIFY_MATCH'
          AND verified.statement_line_reference=review.statement_line_reference
      ) AS verified_current_statement
    FROM submitted
    JOIN marketplace.orders o ON o.id=submitted.order_id
    LEFT JOIN marketplace.payments payment ON payment.id=marketplace.find_sandbox_pickup_finance_payment(o.id)
    LEFT JOIN marketplace.sandbox_capture_journal capture ON capture.payment_id=payment.id
    LEFT JOIN marketplace.sandbox_settlement_review review ON review.payment_id=payment.id
  ), counts AS (
    SELECT directions.direction,count(evidence.direction) AS submitted_orders,
      count(*) FILTER (WHERE evidence.order_status='PACKED') AS ready_for_pickup,
      count(*) FILTER (WHERE evidence.dispatched) AS dispatched_orders,
      count(*) FILTER (WHERE evidence.held_return) AS orders_with_held_returns,
      count(*) FILTER (WHERE evidence.recalled_return) AS orders_with_recalled_returns,
      count(*) FILTER (WHERE evidence.expired_hold) AS orders_with_expired_holds,
      count(*) FILTER (WHERE evidence.reconciliation_status='PENDING_CAPTURE') AS pending_captures,
      count(*) FILTER (WHERE evidence.reconciliation_status='MISSING_STATEMENT') AS missing_statements,
      count(*) FILTER (WHERE evidence.reconciliation_status IN (
        'CURRENCY_MISMATCH','AMOUNT_MISMATCH','UNJOURNALED_REFUND','CAPTURE_REVIEW','STALE_REFUND_ACTIVITY'
      )) AS statement_exceptions,
      count(*) FILTER (WHERE evidence.reconciliation_status='MATCHED') AS matched_statements,
      count(*) FILTER (WHERE evidence.open_finance_review) AS open_finance_reviews,
      count(*) FILTER (WHERE evidence.reconciliation_status='MATCHED' AND evidence.verified_current_statement)
        AS verified_current_matches
    FROM directions
    LEFT JOIN evidence USING (direction)
    GROUP BY directions.direction
  )
  SELECT jsonb_build_object('observed_at',v_observed_at,'directions',jsonb_agg(counts ORDER BY counts.direction))
    INTO v_health FROM counts;
  RETURN v_health;
END;
$$;
REVOKE ALL ON FUNCTION marketplace.read_sandbox_pickup_operations_health() FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.read_sandbox_pickup_operations_health() TO authenticated;
COMMIT;
