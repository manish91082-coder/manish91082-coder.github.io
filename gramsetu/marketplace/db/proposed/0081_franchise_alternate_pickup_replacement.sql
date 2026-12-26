-- Keep immutable booking snapshots and use a new allocation for a confirmed centre change.
BEGIN;

CREATE FUNCTION marketplace.replace_my_franchise_pickup_centre(
  p_order_id uuid,p_request_id uuid,p_reviewed_current jsonb,p_reviewed_option jsonb,p_confirmed boolean
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
DECLARE
  v_customer uuid;
  v_order record;
  v_saved marketplace.franchise_pickup_centre_changes;
  v_comparison jsonb;
  v_old_slot uuid;
  v_new_slot uuid;
  v_quote jsonb;
  v_deadline timestamptz;
  v_line uuid;
  v_old_lot uuid;
  v_replacement uuid;
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'franchise_sandbox_only' USING ERRCODE='42501';
  END IF;
  -- Checkout and replacements serialize per customer. Payment serializes on the order below.
  SELECT id INTO v_customer FROM marketplace.customer_profiles WHERE user_id=auth.uid() FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'franchise_sandbox_order_unavailable' USING ERRCODE='42501';
  END IF;
  SELECT * INTO STRICT v_order FROM marketplace.lock_franchise_sandbox_pickup_context(p_order_id);
  IF v_order.buyer_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'franchise_sandbox_order_unavailable' USING ERRCODE='42501';
  END IF;
  IF p_confirmed IS DISTINCT FROM true OR p_request_id IS NULL OR jsonb_typeof(p_reviewed_current) IS DISTINCT FROM 'object'
     OR jsonb_typeof(p_reviewed_option) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'franchise_pickup_review_required' USING ERRCODE='22023';
  END IF;
  SELECT * INTO v_saved FROM marketplace.franchise_pickup_centre_changes
   WHERE customer_profile_id=v_customer AND request_id=p_request_id;
  IF FOUND THEN
    IF (v_saved.original_order_id,v_saved.reviewed_current,v_saved.reviewed_option)
       IS DISTINCT FROM (p_order_id,p_reviewed_current,p_reviewed_option) THEN
      RAISE EXCEPTION 'franchise_pickup_conflicting_replay' USING ERRCODE='22023';
    END IF;
    RETURN v_saved.replacement_order_id;
  END IF;
  IF NOT marketplace.sandbox_pickup_window_can_change(p_order_id,v_order.order_status) THEN
    RAISE EXCEPTION 'franchise_sandbox_order_state_changed' USING ERRCODE='55000';
  END IF;

  SELECT hold.slot_id,stock.order_line_id,stock.inventory_lot_id,LEAST(stock.held_until,plan.proof_expires_at)
    INTO STRICT v_old_slot,v_line,v_old_lot,v_deadline
    FROM marketplace.stock_reservations stock
    JOIN marketplace.assisted_pickup_slot_holds hold ON hold.stock_reservation_id=stock.id
    JOIN marketplace.assisted_pickup_plans plan ON plan.stock_reservation_id=stock.id
   WHERE stock.id=v_order.stock_id FOR UPDATE OF stock;
  v_quote := p_reviewed_option->'quote';
  v_new_slot := (v_quote->>'pickup_slot_id')::uuid;
  -- Crossed transfers use the same slot lock order, before either lot is touched.
  PERFORM id FROM marketplace.assisted_pickup_slots
   WHERE id IN (v_old_slot,v_new_slot) ORDER BY id FOR UPDATE;
  v_comparison := marketplace.list_my_franchise_alternate_pickup_quotes(p_order_id);
  IF v_comparison->'current' IS DISTINCT FROM p_reviewed_current OR NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_comparison->'options') AS candidate(option)
     WHERE option=p_reviewed_option
  ) THEN
    RAISE EXCEPTION 'franchise_pickup_option_changed' USING ERRCODE='55000';
  END IF;

  v_replacement := marketplace.submit_franchise_sandbox_pickup(
    gen_random_uuid(),(v_quote->>'pickup_approval_id')::uuid,v_quote,true,v_deadline,v_old_lot
  );
  PERFORM marketplace.require_gaon_saathi_sandbox_stock_hold(v_order.stock_id);
  PERFORM marketplace.transition_gaon_saathi_sandbox_order(p_order_id,'ORDER_CREATED','CANCELLED');
  UPDATE marketplace.partner_assignments SET assignment_status='CANCELLED'
   WHERE id=v_order.assignment_id AND order_id=p_order_id AND assignment_status='ACCEPTED';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'franchise_pickup_assignment_changed' USING ERRCODE='55000';
  END IF;
  PERFORM marketplace.release_order_line_stock(v_line);
  PERFORM marketplace.require_gaon_saathi_sandbox_stock_hold((
    SELECT stock.id FROM marketplace.stock_reservations stock
    JOIN marketplace.order_lines line ON line.id=stock.order_line_id
    WHERE line.order_id=v_replacement
  ));
  INSERT INTO marketplace.franchise_pickup_centre_changes
    (original_order_id,replacement_order_id,customer_profile_id,request_id,reviewed_current,reviewed_option)
  VALUES (p_order_id,v_replacement,v_customer,p_request_id,p_reviewed_current,p_reviewed_option);
  RETURN v_replacement;
END;
$$;

REVOKE ALL ON FUNCTION marketplace.replace_my_franchise_pickup_centre(uuid,uuid,jsonb,jsonb,boolean)
  FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.replace_my_franchise_pickup_centre(uuid,uuid,jsonb,jsonb,boolean) TO authenticated;

COMMIT;
