-- Preserve expired reservation quantities while payment is authorized or captured.
BEGIN;

DO $migration$
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'payment_aware_expiry_requires_disposable_database' USING ERRCODE = '42501';
  END IF;
END;
$migration$;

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
    IF EXISTS (
      SELECT 1 FROM marketplace.payments payment
       WHERE payment.order_id = v_order.id
         AND payment.payment_status IN ('AUTHORIZED','CAPTURED','PARTIALLY_REFUNDED')
    ) THEN
      RAISE EXCEPTION 'stock_hold_expiry_requires_payment_review' USING ERRCODE = '55000';
    END IF;
    v_reason := 'EXPIRED';
  ELSE
    RAISE EXCEPTION 'stock_hold_cannot_release' USING ERRCODE = '55000';
  END IF;

  RETURN marketplace.restore_unconsumed_stock_hold(v_hold.id, v_reason, NULL);
END;
$$;

COMMIT;
