-- Disposable-only, owner scoped, read-only mixed fulfilment quote review.
-- NOT an activation, order reservation, combined payment or mutation authority.
BEGIN;
DO $$ BEGIN IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN RAISE EXCEPTION 'mixed_review_disposable_only' USING ERRCODE='42501'; END IF; END $$;
CREATE SCHEMA gs_mixed_bag_review;
REVOKE ALL ON SCHEMA gs_mixed_bag_review FROM PUBLIC,anonymous,authenticated;
CREATE FUNCTION gs_mixed_bag_review.read_quote(
    p_pickup_scope uuid,p_pickup_slot uuid,p_pickup_quantity integer,
    p_home_scope uuid,p_home_slot uuid,p_home_address_review uuid,p_home_quantity integer)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path=pg_catalog,pg_temp AS $$
DECLARE
 actor uuid:=marketplace.current_auth_user_id(); customer uuid;
 p jsonb; h jsonb; sr record; retail record;
 expiry timestamptz; total bigint; subtotal bigint; taxes bigint; fees bigint;
BEGIN
 IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$'
 OR actor IS NULL OR p_pickup_scope IS NULL OR p_pickup_slot IS NULL OR p_home_scope IS NULL
 OR p_home_slot IS NULL OR p_home_address_review IS NULL OR p_pickup_quantity IS NULL OR p_home_quantity IS NULL
 OR p_pickup_quantity NOT BETWEEN 1 AND 100 OR p_home_quantity NOT BETWEEN 1 AND 100
 THEN RAISE EXCEPTION 'mixed_review_scope_required' USING ERRCODE='42501'; END IF;
 SELECT c.id INTO customer FROM marketplace.customer_profiles c WHERE c.user_id=actor FOR SHARE;
 IF customer IS NULL OR marketplace.lock_city_commercial_buyer_current(customer) IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'mixed_review_buyer_required' USING ERRCODE='42501'; END IF;
 -- Known canonical stock scope only, not caller-supplied names/prices or mode.
 SELECT o.mode,o.valid_until,l.organisation_id,l.product_sku_id,a.pickup_location_id
 INTO sr FROM marketplace.city_commercial_offer_scopes o
 JOIN marketplace.seller_listings l ON l.id=o.listing_id
 JOIN marketplace.partner_pickup_site_approvals a ON a.id=o.pickup_approval_id
 WHERE o.id=p_pickup_scope FOR SHARE OF o,l,a;
 SELECT hs.mode,o.mode source_mode,l.organisation_id,l.product_sku_id,lot.inventory_location_id,hs.source_offer_scope_id
 INTO retail FROM marketplace.city_commercial_home_quote_scopes hs
 JOIN marketplace.city_commercial_offer_scopes o ON o.id=hs.source_offer_scope_id
 JOIN marketplace.seller_listings l ON l.id=o.listing_id
 JOIN marketplace.inventory_lots lot ON lot.id=hs.inventory_lot_id
 WHERE hs.id=p_home_scope FOR SHARE OF hs,o,l,lot;
 IF sr.mode IS DISTINCT FROM 'test' OR retail.mode IS DISTINCT FROM 'test' OR retail.source_mode IS DISTINCT FROM 'test'
 THEN RAISE EXCEPTION 'mixed_review_test_scopes_required' USING ERRCODE='42501'; END IF;
 -- Separate legal owners may offer same SKU. Same physical seller/SKU/site
 -- across lanes needs aggregate availability review + unified locks first.
 IF retail.source_offer_scope_id=p_pickup_scope OR
 (sr.organisation_id,sr.product_sku_id,sr.pickup_location_id) IS NOT DISTINCT FROM (retail.organisation_id,retail.product_sku_id,retail.inventory_location_id)
 THEN RAISE EXCEPTION 'mixed_review_duplicate_physical_scope' USING ERRCODE='22023'; END IF;
 p:=marketplace.read_my_city_commercial_pickup_quote(p_pickup_scope,p_pickup_slot,p_pickup_quantity);
 h:=marketplace.read_my_city_commercial_home_quote(p_home_scope,p_home_slot,p_home_address_review,p_home_quantity);
 IF p IS NULL OR h IS NULL OR p->>'mode' IS DISTINCT FROM 'test'
 OR p->>'offer_scope_id' IS DISTINCT FROM p_pickup_scope::text OR p->>'pickup_slot_id' IS DISTINCT FROM p_pickup_slot::text
 OR h->>'home_quote_scope_id' IS DISTINCT FROM p_home_scope::text OR h->>'slot_id' IS DISTINCT FROM p_home_slot::text
 OR h->>'address_review_id' IS DISTINCT FROM p_home_address_review::text OR (p->>'quantity')::integer IS DISTINCT FROM p_pickup_quantity
 OR (h->>'quantity')::integer IS DISTINCT FROM p_home_quantity
 OR p->>'currency' IS DISTINCT FROM 'INR' OR h->>'currency' IS DISTINCT FROM 'INR'
 OR h->>'status' IS DISTINCT FROM 'REVIEW_ONLY_NOT_BOOKABLE'
 OR h->'reserved' IS DISTINCT FROM 'false'::jsonb OR h->'home_delivery_active' IS DISTINCT FROM 'false'::jsonb
 THEN RAISE EXCEPTION 'mixed_review_quote_mismatch' USING ERRCODE='55000'; END IF;
 subtotal:=(p->>'subtotal_minor')::bigint+(h->>'subtotal_minor')::bigint;
 taxes:=(p->>'tax_minor')::bigint+(h->>'tax_minor')::bigint;
 fees:=(p->>'pickup_fee_minor')::bigint+(h->>'delivery_fee_minor')::bigint;
 total:=(p->>'total_minor')::bigint+(h->>'total_minor')::bigint;
 IF total IS DISTINCT FROM subtotal+taxes+fees OR total NOT BETWEEN 200 AND 1999999999998 OR fees<0
 THEN RAISE EXCEPTION 'mixed_review_amount_mismatch' USING ERRCODE='55000'; END IF;
 expiry:=least((p->>'closes_at')::timestamp AT TIME ZONE 'UTC',sr.valid_until,(h->>'review_until')::timestamptz,clock_timestamp()+interval '5 minutes');
 IF expiry<=clock_timestamp()+interval '1 minute' THEN RAISE EXCEPTION 'mixed_review_expired' USING ERRCODE='55000'; END IF;
 -- Only owner-visible line presentation. No private address ID/route/lot,
 -- merchant account, user UUID, proof/hash of private material or write ticket.
 RETURN jsonb_build_object(
  'version','GS_MIXED_BAG_QUOTE_REVIEW_V1','mode','test','currency','INR','status','REVIEW_ONLY_NOT_BOOKABLE',
  'reserved',false,'orderCreated',false,'paymentInitiated',false,'checkoutAvailable',false,'separateConfirmationRequired',true,
  'reviewUntil',expiry,'subtotalMinor',subtotal,'taxMinor',taxes,'feeMinor',fees,'totalMinor',total,
  'lines',jsonb_build_array(
    jsonb_build_object('journey','PICKUP','scopeId',p->>'offer_scope_id','slotId',p->>'pickup_slot_id','revision',(p->>'revision')::integer,
      'termsSha256',p->>'terms_sha256','product',p->>'product_name','seller',p->>'seller_name','destination',p->>'pickup_site_name',
      'quantity',(p->>'quantity')::integer,'unitMinor',(p->>'unit_price_minor')::bigint,'subtotalMinor',(p->>'subtotal_minor')::bigint,
      'taxMinor',(p->>'tax_minor')::bigint,'feeMinor',(p->>'pickup_fee_minor')::bigint,'totalMinor',(p->>'total_minor')::bigint,
      'opensAt',(p->>'opens_at')::timestamp AT TIME ZONE 'UTC','closesAt',(p->>'closes_at')::timestamp AT TIME ZONE 'UTC'),
    jsonb_build_object('journey','HOME','scopeId',h->>'home_quote_scope_id','slotId',h->>'slot_id','revision',(h->>'revision')::integer,
      'termsSha256',h->>'home_terms_sha256','product',h->>'product_name','seller',h->>'seller_name','destination',h->>'delivery_pin',
      'quantity',(h->>'quantity')::integer,'unitMinor',(h->>'unit_price_minor')::bigint,'subtotalMinor',(h->>'subtotal_minor')::bigint,
      'taxMinor',(h->>'tax_minor')::bigint,'feeMinor',(h->>'delivery_fee_minor')::bigint,'totalMinor',(h->>'total_minor')::bigint,
      'opensAt',(h->>'opens_at')::timestamptz,'closesAt',(h->>'closes_at')::timestamptz)));
END $$;
REVOKE ALL ON FUNCTION gs_mixed_bag_review.read_quote(uuid,uuid,integer,uuid,uuid,uuid,integer) FROM PUBLIC,anonymous,authenticated;
COMMIT;
