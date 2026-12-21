-- Buyer-scoped slot discovery and submitted-order recovery for the disposable sandbox.
BEGIN;

CREATE FUNCTION marketplace.read_my_gaon_saathi_sandbox_order_options(p_order_draft_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp
AS $$
DECLARE
  v_request marketplace.gaon_saathi_assisted_drafts;
  v_checkout marketplace.gaon_saathi_checkout_drafts;
  v_order_id uuid;
  v_options jsonb;
  v_now timestamptz;
  v_parent_order uuid;
  v_deadline timestamptz;
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'gaon_saathi_sandbox_only' USING ERRCODE='42501';
  END IF;
  SELECT request.* INTO v_request FROM marketplace.gaon_saathi_assisted_drafts request
    JOIN marketplace.gaon_saathi_checkout_confirmations confirmation ON confirmation.request_id=request.id
    JOIN marketplace.gaon_saathi_order_drafts draft ON draft.checkout_id=confirmation.checkout_id
   WHERE draft.id=p_order_draft_id AND request.customer_user_id=auth.uid();
  IF NOT FOUND THEN
    RAISE EXCEPTION 'gaon_saathi_order_draft_unavailable' USING ERRCODE='42501';
  END IF;
  SELECT order_id INTO v_order_id FROM marketplace.gaon_saathi_sandbox_order_submissions
   WHERE order_draft_id=p_order_draft_id;
  IF FOUND THEN
    WITH RECURSIVE booking AS (
      SELECT v_order_id AS order_id
      UNION
      SELECT change.replacement_order_id FROM booking
      JOIN marketplace.gaon_saathi_pickup_centre_changes change ON change.original_order_id=booking.order_id
      JOIN marketplace.customer_profiles customer ON customer.id=change.customer_profile_id
       AND customer.user_id=auth.uid()
    )
    SELECT order_id INTO STRICT v_order_id FROM booking
    WHERE NOT EXISTS (
      SELECT 1 FROM marketplace.gaon_saathi_pickup_centre_changes change WHERE change.original_order_id=booking.order_id
    );
    RETURN jsonb_build_object('order_id',v_order_id,'slots','[]'::jsonb);
  END IF;
  SELECT checkout.* INTO STRICT v_checkout FROM marketplace.gaon_saathi_checkout_drafts checkout
    JOIN marketplace.gaon_saathi_order_drafts draft ON draft.checkout_id=checkout.id WHERE draft.id=p_order_draft_id;
  IF marketplace.lock_gaon_saathi_checkout_terms(v_request,v_checkout.offer_id)
     IS DISTINCT FROM v_checkout.terms THEN
    RAISE EXCEPTION 'gaon_saathi_checkout_terms_changed' USING ERRCODE='55000';
  END IF;
  SELECT replacement_for_order_id INTO STRICT v_parent_order
    FROM marketplace.gaon_saathi_order_drafts WHERE id=p_order_draft_id;
  IF v_parent_order IS NOT NULL THEN
    SELECT LEAST(stock.held_until,plan.proof_expires_at) INTO v_deadline
      FROM marketplace.orders original
      JOIN marketplace.customer_profiles customer ON customer.id=original.customer_profile_id
      JOIN marketplace.order_lines line ON line.order_id=original.id
      JOIN marketplace.stock_reservations stock ON stock.order_line_id=line.id
      JOIN marketplace.assisted_pickup_plans plan ON plan.stock_reservation_id=stock.id
     WHERE original.id=v_parent_order AND customer.user_id=auth.uid() AND original.order_status='ORDER_CREATED'
       AND stock.released_at IS NULL AND stock.consumed_at IS NULL
       AND NOT EXISTS (SELECT 1 FROM marketplace.payments payment WHERE payment.order_id=original.id);
  END IF;
  v_now := clock_timestamp();
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'pickup_slot_id',slot.id,'opens_at',slot.opens_at AT TIME ZONE 'UTC',
    'closes_at',slot.closes_at AT TIME ZONE 'UTC'
  ) ORDER BY slot.opens_at,slot.id),'[]'::jsonb) INTO v_options
  FROM (
    SELECT candidate.id,candidate.opens_at,candidate.closes_at
      FROM marketplace.assisted_pickup_slots candidate
      JOIN marketplace.gaon_saathi_sandbox_checkout_fees fee ON fee.offer_id=v_checkout.offer_id AND fee.enabled
     WHERE candidate.pickup_location_id=(v_checkout.terms->>'pickup_location_id')::uuid
       AND candidate.slot_status='OPEN' AND marketplace.pickup_public_remaining(candidate)>0
       AND GREATEST(candidate.opens_at,v_now)<LEAST(candidate.closes_at,v_now+interval '10 minutes')
       AND (v_parent_order IS NULL OR (
         v_deadline>v_now+interval '1 minute' AND candidate.closes_at<=v_deadline-interval '1 minute'
       ))
       AND (v_checkout.terms->>'item_subtotal')::numeric+fee.tax_total+fee.pickup_fee<=9999999999.99
     ORDER BY candidate.opens_at,candidate.id LIMIT 20
  ) slot;
  RETURN jsonb_build_object('order_id',NULL,'slots',v_options);
END;
$$;

REVOKE ALL ON FUNCTION marketplace.read_my_gaon_saathi_sandbox_order_options(uuid) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.read_my_gaon_saathi_sandbox_order_options(uuid) TO authenticated;

COMMIT;
