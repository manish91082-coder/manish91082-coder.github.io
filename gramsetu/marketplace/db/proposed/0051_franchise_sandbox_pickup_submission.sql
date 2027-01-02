-- Disposable checkout confirmation for the independent city counter.
BEGIN;

CREATE TABLE marketplace.franchise_sandbox_pickup_counter_assignments (
  pickup_approval_id uuid PRIMARY KEY REFERENCES marketplace.partner_pickup_site_approvals(id),
  organisation_member_id uuid NOT NULL REFERENCES marketplace.organisation_members(id),
  revoked_at timestamptz
);

CREATE TABLE marketplace.franchise_sandbox_pickup_submissions (
  customer_profile_id uuid NOT NULL REFERENCES marketplace.customer_profiles(id),
  request_id uuid NOT NULL,
  pickup_approval_id uuid NOT NULL REFERENCES marketplace.partner_pickup_site_approvals(id),
  order_id uuid NOT NULL UNIQUE REFERENCES marketplace.orders(id),
  reviewed_quote jsonb NOT NULL,
  PRIMARY KEY (customer_profile_id,request_id)
);

CREATE TABLE marketplace.franchise_pickup_centre_changes (
  original_order_id uuid PRIMARY KEY REFERENCES marketplace.orders(id),
  replacement_order_id uuid NOT NULL UNIQUE REFERENCES marketplace.orders(id),
  customer_profile_id uuid NOT NULL REFERENCES marketplace.customer_profiles(id),
  request_id uuid NOT NULL,
  reviewed_current jsonb NOT NULL,
  reviewed_option jsonb NOT NULL,
  changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (customer_profile_id,request_id),
  CHECK (original_order_id<>replacement_order_id)
);
ALTER TABLE marketplace.franchise_pickup_centre_changes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.franchise_pickup_centre_changes FROM PUBLIC,anonymous,authenticated;
CREATE TRIGGER franchise_pickup_centre_changes_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.franchise_pickup_centre_changes
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();

ALTER TABLE marketplace.franchise_sandbox_pickup_counter_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.franchise_sandbox_pickup_submissions ENABLE ROW LEVEL SECURITY;

CREATE TRIGGER franchise_sandbox_pickup_submissions_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.franchise_sandbox_pickup_submissions
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();

CREATE FUNCTION marketplace.submit_franchise_sandbox_pickup(
  p_request_id uuid, p_pickup_approval_id uuid, p_reviewed_quote jsonb, p_confirmed boolean,
  p_latest_expiry timestamptz,p_replaced_lot_id uuid
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp
AS $$
DECLARE
  v_customer uuid;
  v_saved marketplace.franchise_sandbox_pickup_submissions;
  v_listing uuid;
  v_slot uuid;
  v_quantity integer;
  v_quote jsonb;
  v_terms record;
  v_counter uuid;
  v_lot uuid;
  v_order uuid;
  v_line uuid;
  v_assignment uuid;
  v_plan marketplace.assisted_pickup_plans;
  v_hold_minutes integer := 10;
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'franchise_sandbox_only' USING ERRCODE='42501';
  END IF;
  IF p_confirmed IS DISTINCT FROM true OR p_request_id IS NULL OR p_pickup_approval_id IS NULL
     OR jsonb_typeof(p_reviewed_quote) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'franchise_sandbox_confirmation_required' USING ERRCODE='22023';
  END IF;

  SELECT id INTO v_customer FROM marketplace.customer_profiles WHERE user_id=auth.uid() FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'franchise_sandbox_customer_required' USING ERRCODE='42501';
  END IF;
  SELECT * INTO v_saved FROM marketplace.franchise_sandbox_pickup_submissions
   WHERE customer_profile_id=v_customer AND request_id=p_request_id;
  IF FOUND THEN
    IF v_saved.pickup_approval_id IS DISTINCT FROM p_pickup_approval_id
       OR v_saved.reviewed_quote IS DISTINCT FROM p_reviewed_quote THEN
      RAISE EXCEPTION 'franchise_sandbox_conflicting_confirmation' USING ERRCODE='22023';
    END IF;
    RETURN v_saved.order_id;
  END IF;

  v_listing := (p_reviewed_quote->>'listing_id')::uuid;
  v_slot := (p_reviewed_quote->>'pickup_slot_id')::uuid;
  v_quantity := (p_reviewed_quote->>'quantity')::integer;

  SELECT listing.organisation_id AS seller_id, listing.product_sku_id AS sku_id,
         site.id AS site_id, partner.id AS partner_id, handling.requires_lot_expiry
    INTO v_terms
    FROM marketplace.franchise_sandbox_pickup_terms terms
    JOIN marketplace.seller_listings listing ON listing.id=terms.listing_id
    JOIN marketplace.product_skus sku ON sku.id=listing.product_sku_id
    JOIN marketplace.organisations seller ON seller.id=listing.organisation_id
    JOIN marketplace.seller_profiles profile ON profile.organisation_id=seller.id
    JOIN marketplace.origin_claims origin ON origin.id=listing.origin_claim_id
    JOIN marketplace.producer_sites source ON source.id=origin.producer_site_id
    JOIN marketplace.fulfilment_handling_policies handling ON handling.product_sku_id=sku.id
    JOIN marketplace.partner_pickup_site_approvals pickup ON pickup.id=terms.pickup_approval_id
    JOIN marketplace.inventory_locations site ON site.id=pickup.pickup_location_id
    JOIN marketplace.partner_profiles partner ON partner.id=pickup.pickup_partner_id
    JOIN marketplace.organisations franchise ON franchise.id=site.organisation_id
   WHERE terms.listing_id=v_listing AND terms.pickup_approval_id=p_pickup_approval_id
   FOR SHARE OF terms, listing, sku, seller, profile, origin, source, handling, pickup, site, partner, franchise;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'franchise_sandbox_quote_unavailable' USING ERRCODE='55000';
  END IF;
  SELECT member.user_id INTO v_counter
    FROM marketplace.franchise_sandbox_pickup_counter_assignments assignment
    JOIN marketplace.organisation_members member ON member.id=assignment.organisation_member_id
    JOIN marketplace.inventory_locations site ON site.organisation_id=member.organisation_id
   WHERE assignment.pickup_approval_id=p_pickup_approval_id AND assignment.revoked_at IS NULL
     AND site.id=v_terms.site_id AND member.membership_status='ACTIVE'
     AND member.member_role='PARTNER_OPERATOR'
   FOR SHARE OF assignment, member;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'franchise_sandbox_counter_unassigned' USING ERRCODE='55000';
  END IF;

  -- Match the allocator's slot-before-lot lock order.
  PERFORM 1 FROM marketplace.assisted_pickup_slots
   WHERE id=v_slot AND pickup_location_id=v_terms.site_id
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'franchise_sandbox_quote_unavailable' USING ERRCODE='55000';
  END IF;
  v_quote := marketplace.read_my_franchise_sandbox_pickup_quote(v_listing,p_pickup_approval_id,v_slot,v_quantity);
  IF v_quote IS DISTINCT FROM p_reviewed_quote THEN
    RAISE EXCEPTION 'franchise_sandbox_quote_changed' USING ERRCODE='55000';
  END IF;
  IF p_replaced_lot_id IS NOT NULL THEN
    -- Lock the original and eligible destination lots in the same order for crossed moves.
    PERFORM lot.id FROM marketplace.inventory_lots lot
     WHERE lot.id=p_replaced_lot_id OR (
       lot.organisation_id=v_terms.seller_id AND lot.product_sku_id=v_terms.sku_id
       AND lot.inventory_location_id=v_terms.site_id
     )
     ORDER BY lot.id FOR UPDATE;
  END IF;
  SELECT lot.id INTO v_lot FROM marketplace.inventory_lots lot
   WHERE lot.organisation_id=v_terms.seller_id AND lot.product_sku_id=v_terms.sku_id
     AND lot.inventory_location_id=v_terms.site_id AND lot.lot_status='AVAILABLE'
     AND lot.quantity_available>=v_quantity AND lot.quantity_available<>'NaN'::numeric
     AND (NOT v_terms.requires_lot_expiry OR lot.expires_on IS NOT NULL)
     AND (lot.expires_on IS NULL OR lot.expires_on>((clock_timestamp()+interval '10 minutes') AT TIME ZONE 'Asia/Kolkata')::date)
   ORDER BY lot.expires_on NULLS LAST,lot.id LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'franchise_sandbox_stock_unavailable' USING ERRCODE='55000';
  END IF;
  -- The selection can wait behind a stock change. Recheck time-sensitive quote terms after the last lock.
  IF marketplace.read_my_franchise_sandbox_pickup_quote(v_listing,p_pickup_approval_id,v_slot,v_quantity)
     IS DISTINCT FROM v_quote THEN
    RAISE EXCEPTION 'franchise_sandbox_quote_changed' USING ERRCODE='55000';
  END IF;

  INSERT INTO marketplace.orders(
    order_number,customer_profile_id,seller_organisation_id,delivery_address_snapshot,currency,
    subtotal,tax_total,delivery_fee,grand_total,order_status,idempotency_key
  ) VALUES (
    'GS-FRANCHISE-QA-'||v_customer||'-'||p_request_id,v_customer,v_terms.seller_id,
    jsonb_build_object('fulfilment','PICKUP','pickup_location_id',v_terms.site_id),'INR',
    (v_quote->>'subtotal')::numeric,(v_quote->>'tax_total')::numeric,
    (v_quote->>'pickup_fee')::numeric,(v_quote->>'grand_total')::numeric,
    'ORDER_CREATED','franchise-sandbox:'||v_customer||':'||p_request_id
  ) RETURNING id INTO v_order;
  INSERT INTO marketplace.order_lines(
    order_id,product_sku_id,seller_listing_id,product_name_snapshot,sku_code_snapshot,
    quantity,unit_price_snapshot,tax_snapshot,line_total
  ) VALUES (
    v_order,v_terms.sku_id,v_listing,v_quote->>'product_name',v_quote->>'sku_code',
    v_quantity,(v_quote->>'unit_price')::numeric,(v_quote->>'tax_total')::numeric,
    (v_quote->>'subtotal')::numeric+(v_quote->>'tax_total')::numeric
  ) RETURNING id INTO v_line;
  INSERT INTO marketplace.partner_assignments(partner_profile_id,order_id,assignment_type,assignment_status)
  VALUES (v_terms.partner_id,v_order,'PICKUP','ACCEPTED') RETURNING id INTO v_assignment;

  IF p_latest_expiry IS NOT NULL THEN
    v_hold_minutes := LEAST(10,floor(extract(epoch FROM p_latest_expiry-clock_timestamp())/60)::integer);
    IF v_hold_minutes<1 THEN
      RAISE EXCEPTION 'franchise_sandbox_replacement_expired' USING ERRCODE='55000';
    END IF;
  END IF;
  v_plan := marketplace.allocate_partner_pickup(
    v_line,v_lot,p_pickup_approval_id,v_assignment,v_terms.site_id,v_counter,
    encode(sha256(convert_to(gen_random_uuid()::text,'UTF8')),'hex'),
    COALESCE(p_latest_expiry,clock_timestamp()+interval '10 minutes'),v_hold_minutes,v_slot
  );
  IF p_latest_expiry IS NOT NULL AND EXISTS (
    SELECT 1 FROM marketplace.stock_reservations stock
    JOIN marketplace.assisted_pickup_slots slot ON slot.id=v_slot
    WHERE stock.id=v_plan.stock_reservation_id
      AND (stock.held_until>p_latest_expiry OR slot.closes_at>stock.held_until)
  ) THEN
    RAISE EXCEPTION 'franchise_sandbox_replacement_expired' USING ERRCODE='55000';
  END IF;
  INSERT INTO marketplace.franchise_sandbox_pickup_submissions(
    customer_profile_id,request_id,pickup_approval_id,order_id,reviewed_quote
  ) VALUES (v_customer,p_request_id,p_pickup_approval_id,v_order,v_quote);
  RETURN v_order;
END;
$$;

CREATE FUNCTION marketplace.submit_my_franchise_sandbox_pickup(
  p_request_id uuid,p_pickup_approval_id uuid,p_reviewed_quote jsonb,p_confirmed boolean
) RETURNS uuid
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp
AS $$
  SELECT marketplace.submit_franchise_sandbox_pickup(p_request_id,p_pickup_approval_id,p_reviewed_quote,p_confirmed,NULL,NULL);
$$;

REVOKE ALL ON FUNCTION marketplace.submit_franchise_sandbox_pickup(uuid,uuid,jsonb,boolean,timestamptz,uuid)
  FROM PUBLIC,anonymous,authenticated;

REVOKE ALL ON marketplace.franchise_sandbox_pickup_counter_assignments,marketplace.franchise_sandbox_pickup_submissions
  FROM PUBLIC,anonymous,authenticated;
REVOKE ALL ON FUNCTION marketplace.submit_my_franchise_sandbox_pickup(uuid,uuid,jsonb,boolean)
  FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.submit_my_franchise_sandbox_pickup(uuid,uuid,jsonb,boolean) TO authenticated;

COMMIT;
