-- Synthetic buyer submission for the disposable database only.
BEGIN;

CREATE TABLE marketplace.gaon_saathi_sandbox_checkout_fees (
  offer_id uuid PRIMARY KEY REFERENCES marketplace.gaon_saathi_checkout_offers(id),
  tax_total numeric(12,2) NOT NULL CHECK (tax_total>=0),
  pickup_fee numeric(12,2) NOT NULL CHECK (pickup_fee>=0),
  enabled boolean NOT NULL DEFAULT false
);

CREATE TABLE marketplace.gaon_saathi_sandbox_order_submissions (
  order_draft_id uuid PRIMARY KEY REFERENCES marketplace.gaon_saathi_order_drafts(id),
  order_id uuid NOT NULL UNIQUE REFERENCES marketplace.orders(id),
  reviewed_quote jsonb NOT NULL,
  submitted_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

ALTER TABLE marketplace.gaon_saathi_sandbox_checkout_fees ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.gaon_saathi_sandbox_order_submissions ENABLE ROW LEVEL SECURITY;

CREATE TRIGGER gaon_saathi_sandbox_order_submissions_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.gaon_saathi_sandbox_order_submissions
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();

CREATE TABLE marketplace.gaon_saathi_pickup_centre_changes (
  original_order_id uuid PRIMARY KEY REFERENCES marketplace.gaon_saathi_sandbox_order_submissions(order_id),
  replacement_order_id uuid NOT NULL UNIQUE REFERENCES marketplace.gaon_saathi_sandbox_order_submissions(order_id),
  customer_profile_id uuid NOT NULL REFERENCES marketplace.customer_profiles(id),
  request_id uuid NOT NULL,
  reviewed_current jsonb NOT NULL,
  replacement_draft_id uuid NOT NULL UNIQUE REFERENCES marketplace.gaon_saathi_order_drafts(id),
  reviewed_quote jsonb NOT NULL,
  changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (customer_profile_id,request_id),
  CHECK (original_order_id<>replacement_order_id)
);
ALTER TABLE marketplace.gaon_saathi_pickup_centre_changes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.gaon_saathi_pickup_centre_changes FROM PUBLIC,anonymous,authenticated;
CREATE TRIGGER gaon_saathi_pickup_centre_changes_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.gaon_saathi_pickup_centre_changes
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();

CREATE FUNCTION marketplace.gaon_saathi_sandbox_order_quote(
  p_request marketplace.gaon_saathi_assisted_drafts,p_checkout marketplace.gaon_saathi_checkout_drafts,p_slot_id uuid
) RETURNS jsonb
LANGUAGE plpgsql SET search_path = pg_catalog, marketplace
AS $$
DECLARE
  v_quote jsonb;
  v_subtotal numeric := (p_checkout.terms->>'item_subtotal')::numeric;
BEGIN
  IF marketplace.lock_gaon_saathi_checkout_terms(p_request,p_checkout.offer_id)
     IS DISTINCT FROM p_checkout.terms THEN
    RAISE EXCEPTION 'gaon_saathi_checkout_terms_changed' USING ERRCODE='55000';
  END IF;
  SELECT jsonb_build_object(
           'checkout_terms',p_checkout.terms,'pickup_slot_id',slot.id,
           'opens_at',slot.opens_at AT TIME ZONE 'UTC','closes_at',slot.closes_at AT TIME ZONE 'UTC',
           'tax_total',fee.tax_total,'pickup_fee',fee.pickup_fee,
           'grand_total',v_subtotal+fee.tax_total+fee.pickup_fee
         ) INTO v_quote
    FROM marketplace.gaon_saathi_sandbox_checkout_fees fee
    JOIN marketplace.assisted_pickup_slots slot ON slot.id=p_slot_id
   WHERE fee.offer_id=p_checkout.offer_id AND fee.enabled
     AND slot.pickup_location_id=(p_checkout.terms->>'pickup_location_id')::uuid
     AND slot.slot_status='OPEN' AND marketplace.pickup_public_remaining(slot)>0
     AND GREATEST(slot.opens_at,clock_timestamp()) < LEAST(slot.closes_at,clock_timestamp()+interval '10 minutes')
     AND v_subtotal+fee.tax_total+fee.pickup_fee<=9999999999.99
   FOR SHARE OF fee,slot;
  IF v_quote IS NULL THEN
    RAISE EXCEPTION 'gaon_saathi_sandbox_quote_unavailable' USING ERRCODE='55000';
  END IF;
  RETURN v_quote;
END;
$$;

CREATE FUNCTION marketplace.read_my_gaon_saathi_sandbox_order_quote(p_order_draft_id uuid,p_slot_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp
AS $$
DECLARE
  v_request marketplace.gaon_saathi_assisted_drafts;
  v_checkout marketplace.gaon_saathi_checkout_drafts;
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
  SELECT checkout.* INTO STRICT v_checkout FROM marketplace.gaon_saathi_checkout_drafts checkout
    JOIN marketplace.gaon_saathi_order_drafts draft ON draft.checkout_id=checkout.id WHERE draft.id=p_order_draft_id;
  RETURN marketplace.gaon_saathi_sandbox_order_quote(v_request,v_checkout,p_slot_id);
END;
$$;

CREATE FUNCTION marketplace.submit_gaon_saathi_sandbox_order(
  p_order_draft_id uuid,p_slot_id uuid,p_reviewed_quote jsonb,p_customer_confirmed boolean,
  p_latest_expiry timestamptz,p_replaced_lot_id uuid,p_replaced_order_id uuid
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp
AS $$
DECLARE
  v_request marketplace.gaon_saathi_assisted_drafts;
  v_checkout marketplace.gaon_saathi_checkout_drafts;
  v_saved marketplace.gaon_saathi_sandbox_order_submissions;
  v_quote jsonb;
  v_location uuid;
  v_sku uuid;
  v_listing uuid;
  v_seller uuid;
  v_pickup_approval uuid;
  v_partner uuid;
  v_customer uuid;
  v_lot uuid;
  v_order uuid;
  v_line uuid;
  v_assignment uuid;
  v_plan marketplace.assisted_pickup_plans;
  v_hold_minutes integer := 10;
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'gaon_saathi_sandbox_only' USING ERRCODE='42501';
  END IF;
  IF p_slot_id IS NULL OR p_reviewed_quote IS NULL OR p_customer_confirmed IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'gaon_saathi_sandbox_confirmation_required' USING ERRCODE='22023';
  END IF;
  SELECT request.* INTO v_request FROM marketplace.gaon_saathi_assisted_drafts request
    JOIN marketplace.gaon_saathi_checkout_confirmations confirmation ON confirmation.request_id=request.id
    JOIN marketplace.gaon_saathi_order_drafts draft ON draft.checkout_id=confirmation.checkout_id
   WHERE draft.id=p_order_draft_id AND request.customer_user_id=auth.uid() FOR UPDATE OF request;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'gaon_saathi_order_draft_unavailable' USING ERRCODE='42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM marketplace.gaon_saathi_order_drafts
     WHERE id=p_order_draft_id AND replacement_for_order_id IS NOT DISTINCT FROM p_replaced_order_id
  ) THEN
    RAISE EXCEPTION 'gaon_saathi_order_draft_purpose_conflict' USING ERRCODE='22023';
  END IF;
  SELECT * INTO v_saved FROM marketplace.gaon_saathi_sandbox_order_submissions WHERE order_draft_id=p_order_draft_id;
  IF FOUND THEN
    IF p_replaced_lot_id IS NOT NULL THEN
      RAISE EXCEPTION 'gaon_saathi_replacement_draft_already_submitted' USING ERRCODE='55000';
    END IF;
    IF v_saved.reviewed_quote IS DISTINCT FROM p_reviewed_quote
       OR v_saved.reviewed_quote->>'pickup_slot_id' IS DISTINCT FROM p_slot_id::text THEN
      RAISE EXCEPTION 'conflicting_gaon_saathi_sandbox_submission' USING ERRCODE='22023';
    END IF;
    RETURN v_saved.order_id;
  END IF;

  SELECT checkout.* INTO STRICT v_checkout FROM marketplace.gaon_saathi_checkout_drafts checkout
    JOIN marketplace.gaon_saathi_order_drafts draft ON draft.checkout_id=checkout.id WHERE draft.id=p_order_draft_id;
  v_location := (v_checkout.terms->>'pickup_location_id')::uuid;
  -- Lock only capacity at the customer's approved site before comparing mutable slot terms.
  PERFORM 1 FROM marketplace.assisted_pickup_slots
   WHERE id=p_slot_id AND pickup_location_id=v_location FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'gaon_saathi_sandbox_quote_unavailable' USING ERRCODE='55000';
  END IF;
  v_quote := marketplace.gaon_saathi_sandbox_order_quote(v_request,v_checkout,p_slot_id);
  IF v_quote IS DISTINCT FROM p_reviewed_quote THEN
    RAISE EXCEPTION 'gaon_saathi_sandbox_quote_changed' USING ERRCODE='55000';
  END IF;

  v_sku := (v_checkout.terms->>'product_sku_id')::uuid;
  v_listing := (v_checkout.terms->>'listing_id')::uuid;
  SELECT listing.organisation_id,offer.pickup_approval_id,pickup.pickup_partner_id
    INTO STRICT v_seller,v_pickup_approval,v_partner
    FROM marketplace.seller_listings listing
    JOIN marketplace.gaon_saathi_checkout_offers offer ON offer.listing_id=listing.id
    JOIN marketplace.partner_pickup_site_approvals pickup ON pickup.id=offer.pickup_approval_id
   WHERE listing.id=v_listing AND offer.id=v_checkout.offer_id;

  IF p_replaced_lot_id IS NOT NULL THEN
    PERFORM lot.id FROM marketplace.inventory_lots lot
     WHERE lot.id=p_replaced_lot_id OR (
       lot.organisation_id=v_seller AND lot.product_sku_id=v_sku AND lot.inventory_location_id=v_location
     )
     ORDER BY lot.id FOR UPDATE;
  END IF;
  SELECT lot.id INTO v_lot FROM marketplace.inventory_lots lot
   WHERE lot.organisation_id=v_seller AND lot.product_sku_id=v_sku AND lot.inventory_location_id=v_location
     AND lot.lot_status='AVAILABLE' AND lot.quantity_available>=v_request.quantity AND lot.quantity_available<>'NaN'::numeric
     AND (lot.expires_on IS NULL OR lot.expires_on>
          (COALESCE(p_latest_expiry,clock_timestamp()+interval '10 minutes') AT TIME ZONE 'Asia/Kolkata')::date)
     AND (lot.expires_on IS NOT NULL OR NOT EXISTS (
       SELECT 1 FROM marketplace.fulfilment_handling_policies handling
        WHERE handling.product_sku_id=v_sku AND handling.requires_lot_expiry
     ))
   ORDER BY lot.expires_on NULLS LAST,lot.id LIMIT 1;
  IF v_lot IS NULL THEN
    RAISE EXCEPTION 'gaon_saathi_sandbox_stock_unavailable' USING ERRCODE='55000';
  END IF;

  IF p_replaced_lot_id IS NOT NULL
     AND marketplace.gaon_saathi_sandbox_order_quote(v_request,v_checkout,p_slot_id) IS DISTINCT FROM v_quote THEN
    RAISE EXCEPTION 'gaon_saathi_sandbox_quote_changed' USING ERRCODE='55000';
  END IF;

  INSERT INTO marketplace.customer_profiles (user_id) VALUES (v_request.customer_user_id)
  ON CONFLICT (user_id) DO NOTHING;
  SELECT id INTO STRICT v_customer FROM marketplace.customer_profiles WHERE user_id=v_request.customer_user_id;

  INSERT INTO marketplace.orders (
    order_number,customer_profile_id,seller_organisation_id,delivery_address_snapshot,currency,subtotal,
    tax_total,delivery_fee,grand_total,order_status,idempotency_key
  ) VALUES (
    'GS-SANDBOX-'||p_order_draft_id,v_customer,v_seller,
    jsonb_build_object('fulfilment','PICKUP','pickup_location_id',v_location),'INR',
    (v_checkout.terms->>'item_subtotal')::numeric,(v_quote->>'tax_total')::numeric,
    (v_quote->>'pickup_fee')::numeric,(v_quote->>'grand_total')::numeric,
    'ORDER_CREATED','gaon-sandbox:'||p_order_draft_id
  ) RETURNING id INTO v_order;
  INSERT INTO marketplace.order_lines (
    order_id,product_sku_id,seller_listing_id,product_name_snapshot,sku_code_snapshot,
    quantity,unit_price_snapshot,tax_snapshot,line_total
  ) VALUES (
    v_order,v_sku,v_listing,v_checkout.terms->>'product_name',v_checkout.terms->>'sku_code',
    v_request.quantity,(v_checkout.terms->>'unit_price')::numeric,(v_quote->>'tax_total')::numeric,
    (v_checkout.terms->>'item_subtotal')::numeric+(v_quote->>'tax_total')::numeric
  ) RETURNING id INTO v_line;
  INSERT INTO marketplace.partner_assignments (partner_profile_id,order_id,assignment_type,assignment_status)
  VALUES (v_partner,v_order,'PICKUP','ACCEPTED') RETURNING id INTO v_assignment;

  IF p_latest_expiry IS NOT NULL THEN
    v_hold_minutes := LEAST(10,floor(extract(epoch FROM p_latest_expiry-clock_timestamp())/60)::integer);
    IF v_hold_minutes<1 THEN
      RAISE EXCEPTION 'gaon_saathi_replacement_expired' USING ERRCODE='55000';
    END IF;
  END IF;
  v_plan := marketplace.allocate_partner_pickup(
    v_line,v_lot,v_pickup_approval,v_assignment,v_location,v_request.operator_user_id,
    encode(sha256(convert_to(gen_random_uuid()::text,'UTF8')),'hex'),
    COALESCE(p_latest_expiry,clock_timestamp()+interval '10 minutes'),v_hold_minutes,p_slot_id
  );
  IF p_latest_expiry IS NOT NULL AND EXISTS (
    SELECT 1 FROM marketplace.stock_reservations stock
    JOIN marketplace.assisted_pickup_slots slot ON slot.id=p_slot_id
    WHERE stock.id=v_plan.stock_reservation_id
      AND (stock.held_until>p_latest_expiry OR slot.closes_at>stock.held_until)
  ) THEN
    RAISE EXCEPTION 'gaon_saathi_replacement_expired' USING ERRCODE='55000';
  END IF;
  INSERT INTO marketplace.gaon_saathi_sandbox_order_submissions (order_draft_id,order_id,reviewed_quote)
  VALUES (p_order_draft_id,v_order,v_quote);
  RETURN v_order;
END;
$$;

CREATE FUNCTION marketplace.submit_my_gaon_saathi_sandbox_order(
  p_order_draft_id uuid,p_slot_id uuid,p_reviewed_quote jsonb,p_customer_confirmed boolean
) RETURNS uuid
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp
AS $$
  SELECT marketplace.submit_gaon_saathi_sandbox_order(
    p_order_draft_id,p_slot_id,p_reviewed_quote,p_customer_confirmed,NULL,NULL,NULL
  );
$$;

REVOKE ALL ON FUNCTION marketplace.submit_gaon_saathi_sandbox_order(uuid,uuid,jsonb,boolean,timestamptz,uuid,uuid)
  FROM PUBLIC,anonymous,authenticated;

REVOKE ALL ON marketplace.gaon_saathi_sandbox_checkout_fees, marketplace.gaon_saathi_sandbox_order_submissions
  FROM PUBLIC,anonymous,authenticated;
REVOKE ALL ON FUNCTION marketplace.gaon_saathi_sandbox_order_quote(
    marketplace.gaon_saathi_assisted_drafts,marketplace.gaon_saathi_checkout_drafts,uuid
  ), marketplace.read_my_gaon_saathi_sandbox_order_quote(uuid,uuid),
  marketplace.submit_my_gaon_saathi_sandbox_order(uuid,uuid,jsonb,boolean) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.read_my_gaon_saathi_sandbox_order_quote(uuid,uuid),
  marketplace.submit_my_gaon_saathi_sandbox_order(uuid,uuid,jsonb,boolean) TO authenticated;

COMMIT;
