-- Disposable owner-only read-only statement. Not a tax invoice, merchant bill,
-- refund initiation or payment authorization. No new financial writes.
BEGIN;
DO $$ BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'city_p0_test_statement_disposable_only' USING ERRCODE='42501';
  END IF;
END $$;
CREATE FUNCTION marketplace.read_my_city_p0_test_payment_statement(p_order_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE
  v_order record;
  v_line record;
  v_payment marketplace.payments;
  v_capture marketplace.sandbox_capture_journal;
  v_refunded numeric;
  v_pending boolean;
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' OR auth.uid() IS NULL OR p_order_id IS NULL THEN
    RAISE EXCEPTION 'city_p0_test_statement_unavailable' USING ERRCODE='42501';
  END IF;
  SELECT o.id,o.currency,o.subtotal,o.tax_total,o.delivery_fee,o.grand_total,sub.reviewed_quote
    INTO v_order
    FROM marketplace.franchise_p0_orders p0
    JOIN marketplace.orders o ON o.id=p0.order_id
    JOIN marketplace.customer_profiles buyer ON buyer.id=o.customer_profile_id AND buyer.user_id=auth.uid()
    JOIN marketplace.franchise_sandbox_pickup_submissions sub ON sub.order_id=o.id AND sub.customer_profile_id=buyer.id
    JOIN marketplace.franchise_p0_buyer_terms terms ON terms.customer_profile_id=buyer.id
    WHERE o.id=p_order_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'city_p0_test_statement_unavailable' USING ERRCODE='42501';
  END IF;
  -- Only the immutable, zero-tax synthetic pickup quote and handed-over single
  -- line are within this statement's scope. Never silently omit a tax amount.
  IF v_order.currency<>'INR' OR v_order.tax_total<>0 OR v_order.subtotal<0 OR v_order.delivery_fee<0
    OR v_order.grand_total<>v_order.subtotal+v_order.delivery_fee
    OR jsonb_typeof(v_order.reviewed_quote->'subtotal') IS DISTINCT FROM 'number'
    OR jsonb_typeof(v_order.reviewed_quote->'tax_total') IS DISTINCT FROM 'number'
    OR jsonb_typeof(v_order.reviewed_quote->'pickup_fee') IS DISTINCT FROM 'number'
    OR jsonb_typeof(v_order.reviewed_quote->'grand_total') IS DISTINCT FROM 'number'
    OR jsonb_typeof(v_order.reviewed_quote->'quantity') IS DISTINCT FROM 'number'
    OR jsonb_typeof(v_order.reviewed_quote->'unit_price') IS DISTINCT FROM 'number'
    OR (v_order.reviewed_quote->>'subtotal')::numeric IS DISTINCT FROM v_order.subtotal
    OR (v_order.reviewed_quote->>'tax_total')::numeric IS DISTINCT FROM v_order.tax_total
    OR (v_order.reviewed_quote->>'pickup_fee')::numeric IS DISTINCT FROM v_order.delivery_fee
    OR (v_order.reviewed_quote->>'grand_total')::numeric IS DISTINCT FROM v_order.grand_total
    OR v_order.reviewed_quote->>'currency' IS DISTINCT FROM 'INR' THEN
    RAISE EXCEPTION 'city_p0_test_statement_review_required' USING ERRCODE='55000';
  END IF;
  IF (SELECT count(*) FROM marketplace.order_lines WHERE order_id=p_order_id)<>1 OR
    (SELECT count(*) FROM marketplace.order_lines line
      JOIN marketplace.stock_reservations stock ON stock.order_line_id=line.id AND stock.consumed_at IS NOT NULL
      JOIN marketplace.assisted_pickup_handovers h ON h.stock_reservation_id=stock.id
      WHERE line.order_id=p_order_id)<>1 THEN
    RAISE EXCEPTION 'city_p0_test_statement_review_required' USING ERRCODE='55000';
  END IF;
  SELECT line.quantity,line.unit_price_snapshot,line.tax_snapshot,line.line_total,
         line.product_sku_id,line.seller_listing_id INTO v_line
    FROM marketplace.order_lines line
    JOIN marketplace.stock_reservations stock ON stock.order_line_id=line.id AND stock.consumed_at IS NOT NULL
    JOIN marketplace.assisted_pickup_handovers handover ON handover.stock_reservation_id=stock.id
    WHERE line.order_id=p_order_id;
  IF NOT FOUND OR v_line.tax_snapshot<>0 OR v_line.line_total<>v_order.subtotal
     OR v_line.unit_price_snapshot*v_line.quantity<>v_order.subtotal
     OR (v_order.reviewed_quote->>'quantity')::numeric IS DISTINCT FROM v_line.quantity
     OR (v_order.reviewed_quote->>'unit_price')::numeric IS DISTINCT FROM v_line.unit_price_snapshot
     OR v_order.reviewed_quote->>'product_sku_id' IS DISTINCT FROM v_line.product_sku_id::text
     OR v_order.reviewed_quote->>'listing_id' IS DISTINCT FROM v_line.seller_listing_id::text THEN
    RAISE EXCEPTION 'city_p0_test_statement_review_required' USING ERRCODE='55000';
  END IF;
  IF (SELECT count(*) FROM marketplace.payments WHERE order_id=p_order_id)<>1 THEN
    RAISE EXCEPTION 'city_p0_test_statement_review_required' USING ERRCODE='55000';
  END IF;
  SELECT * INTO v_payment FROM marketplace.payments
   WHERE order_id=p_order_id AND payment_provider='GRAMSETU_SANDBOX';
  IF NOT FOUND OR v_payment.currency<>v_order.currency OR v_payment.amount<>v_order.grand_total THEN
    RAISE EXCEPTION 'city_p0_test_statement_review_required' USING ERRCODE='55000';
  END IF;
  SELECT * INTO v_capture FROM marketplace.sandbox_capture_journal WHERE payment_id=v_payment.id;
  IF NOT FOUND OR v_capture.currency<>v_order.currency OR v_capture.amount_minor<>v_order.grand_total*100
       OR v_capture.credit_account<>'ORDER_FUNDS_PENDING_ALLOCATION' THEN
    RAISE EXCEPTION 'city_p0_test_statement_review_required' USING ERRCODE='55000';
  END IF;
  -- Both directions of the refund relation are checked. An unjournaled
  -- REFUNDED row or conflicting mutable refund cannot become a customer claim.
  IF EXISTS (
    SELECT 1 FROM marketplace.refunds r
      LEFT JOIN marketplace.sandbox_refund_journal j ON j.refund_id=r.id
    WHERE (r.payment_id=v_payment.id OR r.order_id=p_order_id OR j.capture_event_id=v_capture.payment_event_id)
      AND (r.payment_id<>v_payment.id OR r.order_id<>p_order_id
        OR (r.refund_status='REFUNDED' AND j.refund_id IS NULL)
        OR (j.refund_id IS NOT NULL AND (
          r.refund_status<>'REFUNDED' OR j.capture_event_id<>v_capture.payment_event_id
          OR j.amount_minor<>r.amount*100 OR j.currency<>v_capture.currency
          OR j.provider_refund_reference IS DISTINCT FROM r.provider_refund_reference)))
  ) THEN
    RAISE EXCEPTION 'city_p0_test_statement_review_required' USING ERRCODE='55000';
  END IF;
  SELECT coalesce(sum(amount_minor),0) INTO v_refunded FROM marketplace.sandbox_refund_journal
   WHERE capture_event_id=v_capture.payment_event_id;
  IF v_refunded<0 OR v_refunded>v_capture.amount_minor THEN
    RAISE EXCEPTION 'city_p0_test_statement_review_required' USING ERRCODE='55000';
  END IF;
  SELECT EXISTS(SELECT 1 FROM marketplace.refunds WHERE payment_id=v_payment.id
    AND refund_status IN ('REQUESTED','APPROVED','PROCESSING')) INTO v_pending;
  RETURN jsonb_build_object('synthetic_only',true,'document_type','TEST_PAYMENT_STATEMENT','order_id',p_order_id,
    'currency','INR','subtotal_minor',(v_order.subtotal*100)::bigint,
    'pickup_fee_minor',(v_order.delivery_fee*100)::bigint,'grand_total_minor',(v_order.grand_total*100)::bigint,
    'captured_minor',v_capture.amount_minor,'refunded_minor',v_refunded::bigint,
    'net_minor',(v_capture.amount_minor-v_refunded)::bigint,'refund_pending',v_pending);
END;
$$;
REVOKE ALL ON FUNCTION marketplace.read_my_city_p0_test_payment_statement(uuid) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.read_my_city_p0_test_payment_statement(uuid) TO authenticated;
COMMIT;
