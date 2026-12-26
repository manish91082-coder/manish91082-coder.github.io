-- The destination must have its own independently prepared, customer-confirmed checkout.
BEGIN;

CREATE FUNCTION marketplace.create_my_gaon_saathi_replacement_draft(
  p_order_id uuid,p_checkout_id uuid,p_customer_requested boolean
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
DECLARE
  v_order record;
BEGIN
  SELECT * INTO STRICT v_order FROM marketplace.lock_gaon_saathi_sandbox_order_context(p_order_id);
  IF v_order.buyer_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'gaon_saathi_sandbox_order_unavailable' USING ERRCODE='42501';
  END IF;
  IF NOT marketplace.sandbox_pickup_window_can_change(p_order_id,v_order.order_status) THEN
    RAISE EXCEPTION 'gaon_saathi_sandbox_order_state_changed' USING ERRCODE='55000';
  END IF;
  RETURN marketplace.create_gaon_saathi_order_draft(p_checkout_id,p_customer_requested,p_order_id);
END;
$$;

CREATE FUNCTION marketplace.replace_my_gaon_saathi_pickup_centre(
  p_order_id uuid,p_request_id uuid,p_reviewed_current jsonb,p_order_draft_id uuid,
  p_slot_id uuid,p_reviewed_quote jsonb,p_confirmed boolean
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
DECLARE
  v_order record;
  v_customer uuid;
  v_saved marketplace.gaon_saathi_pickup_centre_changes;
  v_source marketplace.gaon_saathi_assisted_drafts;
  v_target record;
  v_old_slot uuid;
  v_old_lot uuid;
  v_deadline timestamptz;
  v_replacement uuid;
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'gaon_saathi_sandbox_only' USING ERRCODE='42501';
  END IF;
  SELECT id INTO v_customer FROM marketplace.customer_profiles WHERE user_id=auth.uid() FOR NO KEY UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'gaon_saathi_sandbox_order_unavailable' USING ERRCODE='42501';
  END IF;
  SELECT * INTO STRICT v_order FROM marketplace.lock_gaon_saathi_sandbox_order_context(p_order_id);
  IF v_order.buyer_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'gaon_saathi_sandbox_order_unavailable' USING ERRCODE='42501';
  END IF;
  IF p_confirmed IS DISTINCT FROM true OR p_request_id IS NULL
     OR jsonb_typeof(p_reviewed_current) IS DISTINCT FROM 'object'
     OR p_order_draft_id IS NULL OR p_slot_id IS NULL OR jsonb_typeof(p_reviewed_quote) IS DISTINCT FROM 'object'
     OR p_reviewed_quote->>'pickup_slot_id' IS DISTINCT FROM p_slot_id::text THEN
    RAISE EXCEPTION 'gaon_saathi_sandbox_confirmation_required' USING ERRCODE='22023';
  END IF;
  SELECT * INTO v_saved FROM marketplace.gaon_saathi_pickup_centre_changes
   WHERE customer_profile_id=v_order.customer_profile_id AND request_id=p_request_id;
  IF FOUND THEN
    IF (v_saved.original_order_id,v_saved.reviewed_current,v_saved.replacement_draft_id,v_saved.reviewed_quote)
       IS DISTINCT FROM (p_order_id,p_reviewed_current,p_order_draft_id,p_reviewed_quote) THEN
      RAISE EXCEPTION 'gaon_saathi_pickup_conflicting_replay' USING ERRCODE='22023';
    END IF;
    RETURN v_saved.replacement_order_id;
  END IF;
  IF NOT marketplace.sandbox_pickup_window_can_change(p_order_id,v_order.order_status) THEN
    RAISE EXCEPTION 'gaon_saathi_sandbox_order_state_changed' USING ERRCODE='55000';
  END IF;

  SELECT request.* INTO STRICT v_source
    FROM marketplace.gaon_saathi_sandbox_order_submissions submission
    JOIN marketplace.gaon_saathi_order_drafts draft ON draft.id=submission.order_draft_id
    JOIN marketplace.gaon_saathi_checkout_drafts checkout ON checkout.id=draft.checkout_id
    JOIN marketplace.gaon_saathi_assisted_drafts request ON request.id=checkout.request_id
    JOIN marketplace.order_lines line ON line.id=v_order.line_id
   WHERE submission.order_id=p_order_id AND request.customer_user_id=v_order.buyer_id
     AND checkout.terms->>'pickup_location_id'=v_order.pickup_location_id::text
     AND checkout.terms->>'listing_id'=line.seller_listing_id::text
     AND checkout.terms->>'product_sku_id'=line.product_sku_id::text
   FOR SHARE OF request;
  PERFORM 1 FROM marketplace.consent_records consent
   WHERE consent.id=v_source.consent_record_id AND consent.user_id=v_order.buyer_id
     AND consent.purpose='GAON_SAATHI_DRAFT_REVIEW' AND consent.consent_state='GRANTED'
     AND v_source.request_kind='supplies' AND v_source.quantity=v_order.quantity FOR SHARE;
  IF NOT FOUND OR marketplace.lock_eligible_gaon_saathi_draft_policy(v_source,v_source.operator_user_id)
     IS DISTINCT FROM v_source.site_policy_version THEN
    RAISE EXCEPTION 'gaon_saathi_replacement_source_unavailable' USING ERRCODE='55000';
  END IF;
  SELECT target.operator_user_id AS operator_id,(checkout.terms->>'pickup_location_id')::uuid AS site_id
    INTO v_target
    FROM marketplace.gaon_saathi_order_drafts draft
    JOIN marketplace.gaon_saathi_checkout_confirmations confirmation ON confirmation.checkout_id=draft.checkout_id
    JOIN marketplace.gaon_saathi_checkout_drafts checkout ON checkout.id=confirmation.checkout_id
    JOIN marketplace.gaon_saathi_assisted_drafts target ON target.id=confirmation.request_id
    JOIN marketplace.order_lines line ON line.id=v_order.line_id
    JOIN marketplace.seller_listings listing ON listing.id=line.seller_listing_id
   WHERE draft.id=p_order_draft_id AND draft.replacement_for_order_id=p_order_id
     AND target.customer_user_id=v_order.buyer_id
     AND target.id<>v_source.id AND target.consent_record_id<>v_source.consent_record_id
     AND (target.lgd_district_code,target.request_kind,target.item_code,target.quantity)
       =(v_source.lgd_district_code,v_source.request_kind,v_source.item_code,v_source.quantity)
     AND checkout.terms->>'listing_id'=line.seller_listing_id::text
     AND checkout.terms->>'product_sku_id'=line.product_sku_id::text
     AND checkout.terms->>'pickup_location_id'<>v_order.pickup_location_id::text
     AND listing.organisation_id=v_order.seller_id
   FOR UPDATE OF target;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'gaon_saathi_replacement_destination_unavailable' USING ERRCODE='55000';
  END IF;
  PERFORM 1 FROM marketplace.gaon_saathi_operator_site_assignments assignment
    JOIN marketplace.organisation_members member ON member.id=assignment.organisation_member_id
    JOIN marketplace.inventory_locations site ON site.id=assignment.site_location_id
   WHERE site.id=v_target.site_id AND member.organisation_id=site.organisation_id
     AND member.user_id=v_target.operator_id AND member.membership_status='ACTIVE'
     AND member.member_role='PARTNER_OPERATOR' AND assignment.revoked_at IS NULL FOR SHARE OF assignment,member;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'gaon_saathi_replacement_destination_operator_required' USING ERRCODE='55000';
  END IF;
  PERFORM marketplace.require_gaon_pickup_replacement_operator(v_order.pickup_location_id);
  SELECT hold.slot_id,stock.inventory_lot_id,LEAST(stock.held_until,plan.proof_expires_at)
    INTO STRICT v_old_slot,v_old_lot,v_deadline
    FROM marketplace.stock_reservations stock
    JOIN marketplace.assisted_pickup_slot_holds hold ON hold.stock_reservation_id=stock.id
    JOIN marketplace.assisted_pickup_plans plan ON plan.stock_reservation_id=stock.id
   WHERE stock.id=v_order.stock_id FOR UPDATE OF stock;
  PERFORM slot.id FROM marketplace.assisted_pickup_slots slot
   WHERE slot.id=v_old_slot OR (slot.id=p_slot_id AND slot.pickup_location_id=v_target.site_id)
   ORDER BY slot.id FOR UPDATE;
  IF marketplace.gaon_saathi_current_pickup_terms(p_order_id,v_order.stock_id) IS DISTINCT FROM p_reviewed_current THEN
    RAISE EXCEPTION 'gaon_saathi_pickup_option_changed' USING ERRCODE='55000';
  END IF;
  PERFORM marketplace.require_gaon_saathi_sandbox_stock_hold(v_order.stock_id);
  v_replacement := marketplace.submit_gaon_saathi_sandbox_order(
    p_order_draft_id,p_slot_id,p_reviewed_quote,true,v_deadline,v_old_lot,p_order_id
  );
  PERFORM marketplace.require_gaon_saathi_sandbox_stock_hold(v_order.stock_id);
  PERFORM marketplace.transition_gaon_saathi_sandbox_order(p_order_id,'ORDER_CREATED','CANCELLED');
  UPDATE marketplace.partner_assignments SET assignment_status='CANCELLED'
   WHERE id=v_order.pickup_assignment_id AND order_id=p_order_id AND assignment_status='ACCEPTED';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'gaon_saathi_pickup_assignment_changed' USING ERRCODE='55000';
  END IF;
  PERFORM marketplace.release_order_line_stock(v_order.line_id);
  PERFORM marketplace.require_gaon_saathi_sandbox_stock_hold((
    SELECT stock.id FROM marketplace.stock_reservations stock
    JOIN marketplace.order_lines line ON line.id=stock.order_line_id WHERE line.order_id=v_replacement
  ));
  INSERT INTO marketplace.gaon_saathi_pickup_centre_changes
    (original_order_id,replacement_order_id,customer_profile_id,request_id,reviewed_current,replacement_draft_id,reviewed_quote)
  VALUES (p_order_id,v_replacement,v_order.customer_profile_id,p_request_id,p_reviewed_current,p_order_draft_id,p_reviewed_quote);
  RETURN v_replacement;
END;
$$;

REVOKE ALL ON FUNCTION marketplace.create_my_gaon_saathi_replacement_draft(uuid,uuid,boolean),
  marketplace.replace_my_gaon_saathi_pickup_centre(uuid,uuid,jsonb,uuid,uuid,jsonb,boolean)
  FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.create_my_gaon_saathi_replacement_draft(uuid,uuid,boolean),
  marketplace.replace_my_gaon_saathi_pickup_centre(uuid,uuid,jsonb,uuid,uuid,jsonb,boolean) TO authenticated;

COMMIT;
