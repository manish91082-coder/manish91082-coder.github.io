-- Apply only to the dedicated hosted P0, shared-commerce or City pilot synthetic database.
-- Excluded from shared staging and release migrations. Remove the two RPCs to roll back.
BEGIN;

DO $$
BEGIN
  IF current_database() NOT IN ('gramsetu_stock_test_92a4ce0738fd', 'gramsetu_stock_test_143d0a8f91f2', 'gramsetu_stock_test_72fa50c13be8') THEN
    RAISE EXCEPTION 'hosted_p0_database_required' USING ERRCODE='42501';
  END IF;
END;
$$;

CREATE FUNCTION marketplace.record_my_p0_hosted_test_tender(p_order_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
DECLARE
  v_order record;
  v_payment_id uuid;
  v_payment marketplace.payments;
  v_event marketplace.sandbox_payment_event_assessments;
  v_posting marketplace.sandbox_capture_journal;
  v_event_id text := 'hosted-p0-' || p_order_id;
BEGIN
  IF current_database() NOT IN ('gramsetu_stock_test_92a4ce0738fd', 'gramsetu_stock_test_143d0a8f91f2', 'gramsetu_stock_test_72fa50c13be8') OR auth.uid() IS NULL THEN
    RAISE EXCEPTION 'hosted_p0_database_required' USING ERRCODE='42501';
  END IF;
  SELECT * INTO STRICT v_order FROM marketplace.lock_franchise_sandbox_pickup_context(p_order_id);
  IF v_order.buyer_id IS DISTINCT FROM auth.uid() OR NOT EXISTS (
    SELECT 1 FROM marketplace.franchise_p0_order_decisions
     WHERE order_id=p_order_id AND decision='ACCEPT'
  ) THEN
    RAISE EXCEPTION 'hosted_p0_approved_buyer_order_required' USING ERRCODE='42501';
  END IF;
  v_payment_id := marketplace.start_my_franchise_sandbox_payment(p_order_id);
  SELECT * INTO STRICT v_payment FROM marketplace.payments
   WHERE id=v_payment_id
     AND order_id=p_order_id AND payment_provider='GRAMSETU_SANDBOX';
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
    RAISE EXCEPTION 'hosted_p0_active_hold_required' USING ERRCODE='55000';
  END IF;
  RETURN v_payment.id;
END;
$$;

CREATE FUNCTION marketplace.read_my_p0_hosted_pickup_proof(p_order_id uuid)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
DECLARE v_proof text;
BEGIN
  IF current_database() NOT IN ('gramsetu_stock_test_92a4ce0738fd', 'gramsetu_stock_test_143d0a8f91f2', 'gramsetu_stock_test_72fa50c13be8') OR auth.uid() IS NULL THEN
    RAISE EXCEPTION 'hosted_p0_database_required' USING ERRCODE='42501';
  END IF;
  SELECT plan.proof_sha256 INTO v_proof
    FROM marketplace.franchise_p0_orders p0
    JOIN marketplace.orders o ON o.id=p0.order_id
    JOIN marketplace.customer_profiles customer ON customer.id=o.customer_profile_id AND customer.user_id=auth.uid()
    JOIN marketplace.order_lines line ON line.order_id=o.id
    JOIN marketplace.stock_reservations stock ON stock.order_line_id=line.id
    JOIN marketplace.assisted_pickup_plans plan ON plan.stock_reservation_id=stock.id
         AND plan.customer_profile_id=customer.id
   WHERE o.id=p_order_id AND o.order_status='PACKED'
     AND stock.released_at IS NULL AND stock.consumed_at IS NULL AND stock.held_until>statement_timestamp();
  IF NOT FOUND THEN
    RAISE EXCEPTION 'hosted_p0_buyer_pickup_unavailable' USING ERRCODE='42501';
  END IF;
  RETURN v_proof;
END;
$$;

REVOKE ALL ON FUNCTION marketplace.record_my_p0_hosted_test_tender(uuid),
  marketplace.read_my_p0_hosted_pickup_proof(uuid) FROM PUBLIC, anonymous, authenticated;
GRANT EXECUTE ON FUNCTION marketplace.record_my_p0_hosted_test_tender(uuid),
  marketplace.read_my_p0_hosted_pickup_proof(uuid) TO authenticated;

COMMIT;
