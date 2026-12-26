-- Private current stock/custody dashboard. Reads canonical movements/holds/title;
-- no purchase/title/payment write, no new sale authority. 0145 remains mutation gate.
BEGIN;
CREATE FUNCTION marketplace.list_my_city_commercial_stock_dashboard(p_limit integer DEFAULT 20)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=marketplace.current_auth_user_id();
 mode_now text:=CASE WHEN current_database()~'^gramsetu_stock_test_[0-9a-f]{12}$' THEN 'test' ELSE 'live' END;
 candidate record; entry jsonb; work jsonb; direction text; lots jsonb:='[]'::jsonb; outgoing jsonb:='[]'::jsonb; incoming jsonb:='[]'::jsonb;
 history jsonb:='[]'::jsonb; owner_view boolean; sale_verified boolean; product text; owner_name text;
BEGIN
 IF actor IS NULL THEN RAISE EXCEPTION 'commercial_stock_scope_required' USING ERRCODE='42501'; END IF;
 IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 20 THEN RAISE EXCEPTION 'invalid_commercial_stock_limit' USING ERRCODE='22023'; END IF;
 -- Exact seller/member, dual-retail operator, or specific physical custody
 -- grant. A generic counter or franchise login is not cross-owner inventory access.
 FOR candidate IN
 WITH owner_reads AS (
  SELECT lot.id lot_id,'OWNER' AS view_scope
  FROM marketplace.inventory_lots lot
  JOIN marketplace.organisation_members m ON m.organisation_id=lot.organisation_id AND m.user_id=actor AND m.membership_status='ACTIVE'
  JOIN marketplace.city_commercial_actor_activations a ON a.organisation_id=lot.organisation_id AND a.role='SELLER'
  WHERE m.member_role IN ('OWNER','ADMIN','INVENTORY_OPERATOR','SELLER_OPERATOR') AND marketplace.city_commercial_actor_activation_is_current(a.id)
  UNION
  SELECT lot.id,'OWNER'
  FROM marketplace.inventory_lots lot
  JOIN marketplace.city_commercial_wholesale_title_conversions title ON title.destination_lot_id=lot.id
  JOIN marketplace.city_commercial_wholesale_purchase_evidence purchase ON purchase.id=title.purchase_id AND purchase.franchise_organisation_id=lot.organisation_id
   AND purchase.franchise_location_id=lot.inventory_location_id AND purchase.mode=mode_now
  JOIN marketplace.city_commercial_franchise_retail_reviews review ON review.merchant_scope_id=purchase.franchise_merchant_scope_id AND review.mode=purchase.mode
  JOIN marketplace.city_commercial_franchise_retail_approvals approval ON approval.review_id=review.id
  JOIN marketplace.city_commercial_actor_activations a ON a.id=review.franchise_activation_id AND a.organisation_id=lot.organisation_id AND a.inventory_location_id=lot.inventory_location_id
  JOIN marketplace.organisation_members m ON m.id=review.seller_operator_member_id AND m.user_id=actor
  WHERE marketplace.city_commercial_franchise_retail_review_is_current(review.id,approval.approved_by)
 ), custody_reads AS (
  SELECT receipt.destination_lot_id lot_id,'CUSTODY' view_scope
  FROM marketplace.inventory_transfer_receipts receipt
  JOIN marketplace.inventory_transfer_dispatches dispatch ON dispatch.transfer_id=receipt.transfer_id
  JOIN marketplace.inventory_transfer_routes route ON route.id=dispatch.route_id AND route.destination_location_id=dispatch.destination_location_id AND route.stock_owner_id=dispatch.stock_owner_id AND route.product_sku_id=dispatch.product_sku_id
  JOIN marketplace.city_inventory_custody_authorizations grant_row ON grant_row.route_id=route.id AND grant_row.direction='RECEIVE'
  JOIN marketplace.inventory_locations loc ON loc.id=route.destination_location_id
  JOIN marketplace.organisations org ON org.id=loc.organisation_id
  JOIN marketplace.organisation_members m ON m.id=grant_row.organisation_member_id AND m.user_id=actor AND m.organisation_id=loc.organisation_id
  WHERE grant_row.revoked_at IS NULL AND grant_row.valid_until>clock_timestamp() AND m.membership_status='ACTIVE'
    AND m.member_role IN ('OWNER','ADMIN','INVENTORY_OPERATOR') AND loc.location_status='ACTIVE' AND org.organisation_status IN ('VERIFIED','ACTIVE')
   -- A title-converted child belongs to its new owner and isn't exposed via
   -- this old custody grant. The original source remains a closed historical lot.
  UNION
  SELECT short.destination_lot_id,'CUSTODY'
  FROM marketplace.inventory_transfer_discrepancies short
  JOIN marketplace.inventory_transfer_dispatches dispatch ON dispatch.transfer_id=short.transfer_id
  JOIN marketplace.inventory_transfer_routes route ON route.id=dispatch.route_id AND route.destination_location_id=dispatch.destination_location_id
    AND route.stock_owner_id=dispatch.stock_owner_id AND route.product_sku_id=dispatch.product_sku_id
  JOIN marketplace.city_inventory_custody_authorizations grant_row ON grant_row.route_id=route.id AND grant_row.direction='RECEIVE'
  JOIN marketplace.inventory_locations loc ON loc.id=route.destination_location_id
  JOIN marketplace.organisations org ON org.id=loc.organisation_id
  JOIN marketplace.organisation_members m ON m.id=grant_row.organisation_member_id AND m.user_id=actor AND m.organisation_id=loc.organisation_id
  WHERE short.destination_lot_id IS NOT NULL AND grant_row.revoked_at IS NULL AND grant_row.valid_until>clock_timestamp()
   AND m.membership_status='ACTIVE' AND m.member_role IN ('OWNER','ADMIN','INVENTORY_OPERATOR')
   AND loc.location_status='ACTIVE' AND org.organisation_status IN ('VERIFIED','ACTIVE')
  UNION
  SELECT receipt.quarantine_lot_id,'CUSTODY'
  FROM marketplace.return_receipts receipt
  JOIN marketplace.city_commercial_return_receipt_attestations attestation ON attestation.return_id=receipt.return_id
  JOIN marketplace.returns ret ON ret.id=receipt.return_id
  JOIN marketplace.city_commercial_checkout_orders checkout ON checkout.order_id=ret.order_id AND checkout.mode=mode_now
  JOIN marketplace.city_commercial_return_staff_authorizations grant_row ON grant_row.pickup_approval_id=checkout.pickup_approval_id AND grant_row.operation='RECEIVE'
  JOIN marketplace.inventory_locations loc ON loc.id=receipt.receiving_location_id
  JOIN marketplace.organisations org ON org.id=loc.organisation_id
  JOIN marketplace.organisation_members m ON m.id=grant_row.organisation_member_id AND m.user_id=actor AND m.organisation_id=loc.organisation_id
  WHERE grant_row.revoked_at IS NULL AND grant_row.valid_until>clock_timestamp() AND m.membership_status='ACTIVE'
    AND m.member_role IN ('OWNER','ADMIN','PARTNER_OPERATOR','INVENTORY_OPERATOR') AND loc.location_status='ACTIVE' AND org.organisation_status IN ('VERIFIED','ACTIVE')
  UNION
  -- Pickup staff may inspect only exact product/owner/site lots for their
  -- explicit pickup approval; not all products in the building.
  SELECT lot.id,'CUSTODY'
  FROM marketplace.inventory_lots lot
  JOIN marketplace.partner_pickup_site_approvals approval ON approval.seller_organisation_id=lot.organisation_id
    AND approval.product_sku_id=lot.product_sku_id AND approval.pickup_location_id=lot.inventory_location_id
  JOIN marketplace.city_commercial_pickup_staff_authorizations grant_row ON grant_row.pickup_approval_id=approval.id AND grant_row.operation='HANDOVER'
  JOIN marketplace.inventory_locations loc ON loc.id=lot.inventory_location_id
  JOIN marketplace.organisations org ON org.id=loc.organisation_id
  JOIN marketplace.partner_profiles partner ON partner.id=approval.pickup_partner_id AND partner.organisation_id=loc.organisation_id
  JOIN marketplace.organisation_members m ON m.id=grant_row.organisation_member_id AND m.user_id=actor AND m.organisation_id=loc.organisation_id
  WHERE grant_row.revoked_at IS NULL AND grant_row.valid_until>clock_timestamp() AND m.membership_status='ACTIVE'
   AND m.member_role IN ('OWNER','ADMIN','PARTNER_OPERATOR') AND loc.location_status='ACTIVE' AND org.organisation_status IN ('VERIFIED','ACTIVE')
   AND partner.capability_status='ACTIVE' AND approval.approval_status='VERIFIED'
 ), visible AS (
  SELECT lot_id,bool_or(view_scope='OWNER') owner_view FROM (SELECT * FROM owner_reads UNION ALL SELECT * FROM custody_reads) s GROUP BY lot_id
 )
 SELECT lot.id lot_id,lot.organisation_id,lot.product_sku_id,lot.inventory_location_id,lot.lot_code,
  sku.product_name,sku.sku_code,org.public_name owner_name,loc.location_name,
  visible.owner_view,CASE WHEN EXISTS(SELECT 1 FROM marketplace.city_commercial_wholesale_title_conversions t WHERE t.destination_lot_id=lot.id)
    THEN 'FRANCHISE_TITLE_OWNED' ELSE 'ORIGINAL_OWNER' END ownership_model,
  CASE WHEN visible.owner_view THEN 'OWNER' ELSE 'CUSTODY' END view_scope,
  lot.lot_status,lot.quantity_received,lot.quantity_available recorded_available_quantity,
  CASE WHEN lot.lot_status='AVAILABLE' AND (lot.expires_on IS NULL OR lot.expires_on>(clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::date)
   THEN lot.quantity_available ELSE 0 END reviewable_available_quantity,
  COALESCE((SELECT sum(s.quantity) FROM marketplace.stock_reservations s WHERE s.inventory_lot_id=lot.id AND s.released_at IS NULL AND s.consumed_at IS NULL AND s.held_until>clock_timestamp()),0) active_held_quantity,
  COALESCE((SELECT sum(s.quantity) FROM marketplace.stock_reservations s WHERE s.inventory_lot_id=lot.id AND s.released_at IS NULL AND s.consumed_at IS NULL AND s.held_until<=clock_timestamp()),0) expired_unreleased_quantity,
  COALESCE((SELECT t.quantity FROM marketplace.city_commercial_wholesale_title_conversions t WHERE t.source_lot_id=lot.id),0) title_out_quantity,
  lot.expires_on
 FROM visible JOIN marketplace.inventory_lots lot ON lot.id=visible.lot_id
 JOIN marketplace.product_skus sku ON sku.id=lot.product_sku_id
 JOIN marketplace.organisations org ON org.id=lot.organisation_id
 JOIN marketplace.inventory_locations loc ON loc.id=lot.inventory_location_id
 ORDER BY lot.id LIMIT p_limit
 LOOP
  sale_verified:=false;
  -- Actual offer and lot eligibility is checked together only for owner view.
  -- This is a momentary read, not a new reservation or sale permission.
  IF candidate.owner_view AND candidate.reviewable_available_quantity>0 THEN
   SELECT EXISTS(SELECT 1 FROM marketplace.city_commercial_offer_scopes scope
    JOIN marketplace.seller_listings listing ON listing.id=scope.listing_id
    JOIN marketplace.partner_pickup_site_approvals approval ON approval.id=scope.pickup_approval_id
    WHERE listing.organisation_id=candidate.organisation_id AND listing.product_sku_id=candidate.product_sku_id
     AND approval.pickup_location_id=candidate.inventory_location_id AND scope.mode=mode_now
     AND marketplace.city_commercial_offer_scope_is_current(scope.id,true)
     AND marketplace.city_commercial_lot_is_current(candidate.lot_id,scope.id,1)) INTO sale_verified;
  END IF;
  lots:=lots||jsonb_build_array((to_jsonb(candidate)-ARRAY['organisation_id','product_sku_id','inventory_location_id','owner_view'])||
   jsonb_build_object('sale_scope_status',CASE WHEN sale_verified THEN 'CURRENT_OFFER_VERIFIED'
     WHEN candidate.owner_view THEN 'OFFER_REVIEW_REQUIRED' ELSE 'CUSTODY_ONLY_NO_SALE_AUTHORITY' END));
 END LOOP;

 FOREACH direction IN ARRAY ARRAY['DISPATCH','RECEIVE'] LOOP
  work:=marketplace.list_city_inventory_custody_work(direction,p_limit);
  FOR entry IN SELECT value FROM jsonb_array_elements(work) ORDER BY value->>'route_id',value->>'source_lot_id',value->>'transfer_id' LOOP
   PERFORM marketplace.lock_city_inventory_custody_scope((entry->>'route_id')::uuid,direction);
   SELECT sku.product_name,org.public_name INTO product,owner_name
    FROM marketplace.inventory_transfer_routes route JOIN marketplace.product_skus sku ON sku.id=route.product_sku_id
    JOIN marketplace.organisations org ON org.id=route.stock_owner_id WHERE route.id=(entry->>'route_id')::uuid;
   IF NOT FOUND THEN CONTINUE; END IF;
   entry:=(entry-'product_sku_id')||jsonb_build_object('product_name',product,'owner_name',owner_name);
   IF direction='DISPATCH' THEN outgoing:=outgoing||jsonb_build_array(entry); ELSE incoming:=incoming||jsonb_build_array(entry); END IF;
  END LOOP;
 END LOOP;

 FOR candidate IN
  SELECT DISTINCT dispatch.transfer_id,dispatch.quantity dispatched_quantity,sku.product_name,owner.public_name owner_name,
   src.location_name source_site,dst.location_name destination_site,
   COALESCE(CASE WHEN receipt.transfer_id IS NOT NULL THEN dispatch.quantity END,short.received_quantity,0) received_quantity,
   COALESCE(short.missing_quantity,0) missing_quantity,
   CASE WHEN short.transfer_id IS NOT NULL THEN 'SHORT_QUARANTINE'
    WHEN receipt.disposition='AVAILABLE' THEN 'RECEIVED_AVAILABLE_RECORD'
    WHEN receipt.disposition='QUARANTINE' THEN 'RECEIVED_QUARANTINE'
    ELSE 'IN_TRANSIT' END status
  FROM marketplace.inventory_transfer_dispatches dispatch
  JOIN marketplace.inventory_transfer_routes route ON route.id=dispatch.route_id AND route.destination_location_id=dispatch.destination_location_id
   AND route.stock_owner_id=dispatch.stock_owner_id AND route.product_sku_id=dispatch.product_sku_id
  JOIN marketplace.product_skus sku ON sku.id=dispatch.product_sku_id
  JOIN marketplace.organisations owner ON owner.id=dispatch.stock_owner_id
  JOIN marketplace.inventory_lots source_lot ON source_lot.id=dispatch.source_lot_id AND source_lot.inventory_location_id=route.source_location_id
  JOIN marketplace.inventory_locations src ON src.id=source_lot.inventory_location_id
  JOIN marketplace.inventory_locations dst ON dst.id=dispatch.destination_location_id
  JOIN marketplace.city_inventory_custody_authorizations grant_row ON grant_row.route_id=route.id
  JOIN marketplace.organisation_members member ON member.id=grant_row.organisation_member_id AND member.user_id=actor AND member.membership_status='ACTIVE'
  JOIN marketplace.inventory_locations grant_loc ON grant_loc.id=CASE WHEN grant_row.direction='DISPATCH' THEN src.id ELSE dst.id END AND grant_loc.organisation_id=member.organisation_id
  JOIN marketplace.organisations grant_org ON grant_org.id=grant_loc.organisation_id
  LEFT JOIN marketplace.inventory_transfer_receipts receipt ON receipt.transfer_id=dispatch.transfer_id
  LEFT JOIN marketplace.inventory_transfer_discrepancies short ON short.transfer_id=dispatch.transfer_id
  WHERE grant_row.revoked_at IS NULL AND grant_row.valid_until>clock_timestamp() AND grant_loc.location_status='ACTIVE'
   AND grant_org.organisation_status IN ('VERIFIED','ACTIVE') AND member.member_role IN ('OWNER','ADMIN','INVENTORY_OPERATOR')
  ORDER BY dispatch.transfer_id LIMIT p_limit
 LOOP history:=history||jsonb_build_array(to_jsonb(candidate)); END LOOP;
 RETURN jsonb_build_object('actor_id',actor,'mode',mode_now,'lots',lots,'dispatch',outgoing,'receive',incoming,'history',history);
END $$;
REVOKE ALL ON FUNCTION marketplace.list_my_city_commercial_stock_dashboard(integer) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.list_my_city_commercial_stock_dashboard(integer) TO authenticated;
COMMIT;
