-- Apply only to the dedicated hosted Gaon Saathi supplies or shared-commerce synthetic database.
-- Excluded from shared staging and release migrations. Remove the three RPCs to roll back.
BEGIN;

DO $$
BEGIN
  IF current_database() NOT IN ('gramsetu_stock_test_6f58d39e210c', 'gramsetu_stock_test_143d0a8f91f2') THEN
    RAISE EXCEPTION 'hosted_gaon_database_required' USING ERRCODE='42501';
  END IF;
END;
$$;

CREATE FUNCTION marketplace.record_my_gaon_hosted_test_tender(p_order_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
DECLARE
  v_order record;
  v_payment_id uuid;
  v_payment marketplace.payments;
  v_event marketplace.sandbox_payment_event_assessments;
  v_posting marketplace.sandbox_capture_journal;
  v_event_id text := 'hosted-gaon-' || p_order_id;
BEGIN
  IF current_database() NOT IN ('gramsetu_stock_test_6f58d39e210c', 'gramsetu_stock_test_143d0a8f91f2') OR auth.uid() IS NULL THEN
    RAISE EXCEPTION 'hosted_gaon_database_required' USING ERRCODE='42501';
  END IF;
  SELECT * INTO STRICT v_order FROM marketplace.lock_gaon_saathi_sandbox_order_context(p_order_id);
  IF v_order.buyer_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'hosted_gaon_buyer_order_required' USING ERRCODE='42501';
  END IF;
  v_payment_id := marketplace.start_my_gaon_saathi_sandbox_payment(p_order_id);
  SELECT * INTO STRICT v_payment FROM marketplace.payments
   WHERE id=v_payment_id
     AND order_id=p_order_id AND payment_provider='GRAMSETU_SANDBOX'
     AND idempotency_key='gaon-sandbox-payment:'||p_order_id;
  IF EXISTS (
    SELECT 1 FROM marketplace.sandbox_capture_journal
     WHERE payment_id=v_payment.id AND credit_account='ORDER_FUNDS_PENDING_ALLOCATION'
       AND amount_minor=v_order.amount*100 AND currency=v_order.currency
  ) THEN
    RETURN v_payment.id;
  END IF;
  v_event := marketplace.record_verified_sandbox_payment_event(
    v_payment.id,v_payment.provider_payment_reference,v_event_id,'CAPTURED',clock_timestamp(),
    (v_order.amount*100)::bigint,v_order.currency::text,encode(sha256(convert_to(v_event_id,'UTF8')),'hex')
  );
  v_posting := marketplace.post_sandbox_capture_journal(v_event.payment_event_id);
  IF v_posting.credit_account <> 'ORDER_FUNDS_PENDING_ALLOCATION' THEN
    RAISE EXCEPTION 'hosted_gaon_active_hold_required' USING ERRCODE='55000';
  END IF;
  RETURN v_payment.id;
END;
$$;

CREATE FUNCTION marketplace.read_my_gaon_hosted_pickup_proof(p_order_id uuid)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
DECLARE v_proof text;
BEGIN
  IF current_database() NOT IN ('gramsetu_stock_test_6f58d39e210c', 'gramsetu_stock_test_143d0a8f91f2') OR auth.uid() IS NULL THEN
    RAISE EXCEPTION 'hosted_gaon_database_required' USING ERRCODE='42501';
  END IF;
  SELECT plan.proof_sha256 INTO v_proof
    FROM marketplace.gaon_saathi_sandbox_order_submissions submission
    JOIN marketplace.orders o ON o.id=submission.order_id
    JOIN marketplace.customer_profiles customer ON customer.id=o.customer_profile_id AND customer.user_id=auth.uid()
    JOIN marketplace.order_lines line ON line.order_id=o.id
    JOIN marketplace.stock_reservations stock ON stock.order_line_id=line.id
    JOIN marketplace.assisted_pickup_plans plan ON plan.stock_reservation_id=stock.id
         AND plan.customer_profile_id=customer.id
   WHERE o.id=p_order_id AND o.order_status='PACKED'
     AND stock.released_at IS NULL AND stock.consumed_at IS NULL
     AND statement_timestamp()<LEAST(stock.held_until,plan.proof_expires_at);
  IF NOT FOUND THEN
    RAISE EXCEPTION 'hosted_gaon_buyer_pickup_unavailable' USING ERRCODE='42501';
  END IF;
  RETURN v_proof;
END;
$$;

CREATE FUNCTION marketplace.read_my_gaon_hosted_receipt(p_order_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
DECLARE v_receipt jsonb;
BEGIN
  IF current_database() NOT IN ('gramsetu_stock_test_6f58d39e210c', 'gramsetu_stock_test_143d0a8f91f2') OR auth.uid() IS NULL THEN
    RAISE EXCEPTION 'hosted_gaon_database_required' USING ERRCODE='42501';
  END IF;
  SELECT jsonb_build_object('order_id',o.id,'grand_total',o.grand_total,
    'currency',o.currency,'handed_over_at',handover.handed_over_at) INTO v_receipt
    FROM marketplace.gaon_saathi_sandbox_order_submissions submission
    JOIN marketplace.orders o ON o.id=submission.order_id
    JOIN marketplace.customer_profiles customer ON customer.id=o.customer_profile_id AND customer.user_id=auth.uid()
    JOIN marketplace.order_lines line ON line.order_id=o.id
    JOIN marketplace.stock_reservations stock ON stock.order_line_id=line.id
    JOIN marketplace.assisted_pickup_handovers handover ON handover.stock_reservation_id=stock.id
   WHERE o.id=p_order_id AND o.order_status IN ('DELIVERED','RETURN_REQUESTED');
  IF NOT FOUND THEN
    RAISE EXCEPTION 'hosted_gaon_buyer_receipt_unavailable' USING ERRCODE='42501';
  END IF;
  RETURN v_receipt;
END;
$$;

REVOKE ALL ON FUNCTION marketplace.record_my_gaon_hosted_test_tender(uuid),
  marketplace.read_my_gaon_hosted_pickup_proof(uuid), marketplace.read_my_gaon_hosted_receipt(uuid)
  FROM PUBLIC, anonymous, authenticated;
GRANT EXECUTE ON FUNCTION marketplace.record_my_gaon_hosted_test_tender(uuid),
  marketplace.read_my_gaon_hosted_pickup_proof(uuid), marketplace.read_my_gaon_hosted_receipt(uuid)
  TO authenticated;

COMMIT;
