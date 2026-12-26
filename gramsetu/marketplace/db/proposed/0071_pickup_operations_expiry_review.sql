-- Aggregate expired stock holds by whether ordinary expiry is blocked for payment review.
BEGIN;

DO $migration$
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'pickup_expiry_operations_requires_disposable_database' USING ERRCODE = '42501';
  END IF;
END;
$migration$;

CREATE FUNCTION marketplace.stock_expiry_requires_payment_review(p_order_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, marketplace, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM marketplace.payments payment
     WHERE payment.order_id=p_order_id
       AND payment.payment_status IN ('AUTHORIZED','CAPTURED','PARTIALLY_REFUNDED')
  );
$$;
REVOKE ALL ON FUNCTION marketplace.stock_expiry_requires_payment_review(uuid) FROM PUBLIC,anonymous,authenticated;

CREATE OR REPLACE FUNCTION marketplace.release_order_line_stock(p_order_line_id uuid)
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
    IF marketplace.stock_expiry_requires_payment_review(v_order.id) THEN
      RAISE EXCEPTION 'stock_hold_expiry_requires_payment_review' USING ERRCODE = '55000';
    END IF;
    v_reason := 'EXPIRED';
  ELSE
    RAISE EXCEPTION 'stock_hold_cannot_release' USING ERRCODE = '55000';
  END IF;

  RETURN marketplace.restore_unconsumed_stock_hold(v_hold.id, v_reason, NULL);
END;
$$;

CREATE OR REPLACE FUNCTION marketplace.read_sandbox_pickup_operations_health()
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
    SELECT order_id,'CITY_FRANCHISE' AS direction FROM marketplace.franchise_sandbox_pickup_submissions city
    WHERE NOT EXISTS (
      SELECT 1 FROM marketplace.franchise_pickup_centre_changes change WHERE change.original_order_id=city.order_id
    )
    UNION ALL
    SELECT order_id,'GAON_SAATHI' FROM marketplace.gaon_saathi_sandbox_order_submissions village
    WHERE NOT EXISTS (
      SELECT 1 FROM marketplace.gaon_saathi_pickup_centre_changes change WHERE change.original_order_id=village.order_id
    )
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
      marketplace.stock_expiry_requires_payment_review(o.id) AS payment_review_required,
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
      count(*) FILTER (WHERE evidence.expired_hold AND evidence.payment_review_required
        AND evidence.order_status IN ('ORDER_CREATED','PAYMENT_PENDING','COD_REVIEW'))
        AS expired_orders_awaiting_payment_review,
      count(*) FILTER (WHERE evidence.expired_hold AND NOT evidence.payment_review_required
        AND evidence.order_status IN ('ORDER_CREATED','PAYMENT_PENDING','COD_REVIEW'))
        AS expired_unpaid_orders_for_release_review,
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
