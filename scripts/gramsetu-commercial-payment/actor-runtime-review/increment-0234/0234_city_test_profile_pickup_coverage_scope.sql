-- 0234: narrow exact signed commissioning profile coverage fence after 0232.
-- No whole-organisation coverage claim, no new grants/rpc or real activation.
BEGIN;
DO $guard$
DECLARE s text;
BEGIN
 SELECT prosrc INTO STRICT s FROM pg_catalog.pg_proc WHERE oid='marketplace.read_my_city_commercial_actor_activations()'::regprocedure;
 IF encode(pg_catalog.sha256(convert_to(s,'UTF8')),'hex') IS DISTINCT FROM '80d75c8f879aad0d49084fdb6113cb3582b0a6e707b478b08f824296441a04fa' THEN
  RAISE EXCEPTION '0234 exact 0232 coverage predecessor required';
 END IF;
END $guard$;
CREATE OR REPLACE FUNCTION marketplace.read_my_city_commercial_actor_activations()
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $function$
DECLARE actor uuid:=marketplace.current_auth_user_id(); a record; candidate record; item jsonb;
 result jsonb:='[]'::jsonb; zones jsonb; active boolean; walked integer; bounded boolean; sale_check boolean;
 profile jsonb; profile_offer uuid; profile_merchant uuid; profile_slot uuid; profile_sha text;
 signed_test boolean:=(session_user='gs_ops_applicant_rpc' AND current_database()~'^gramsetu_stock_test_[0-9a-f]{12}$');
BEGIN
 IF signed_test THEN
  -- Private profile_current independently verifies exact signed manifest,
  -- lane, expiry, revocation and role allowlist. No browser scope argument.
  profile:=gramsetu_test_private.profile_current(session_user);
  profile_offer:=(profile->>'offer_scope_id')::uuid;
  profile_merchant:=(profile->>'merchant_account_id')::uuid;
  profile_slot:=(profile->>'pickup_slot_id')::uuid;
  profile_sha:=profile->>'profile_sha256';
  IF profile_offer IS NULL OR profile_merchant IS NULL OR profile_slot IS NULL OR profile_sha IS NULL
     OR profile_sha!~'^[a-f0-9]{64}$' THEN RAISE EXCEPTION '0234 exact profile coverage denied' USING ERRCODE='42501';END IF;
 END IF;
 FOR a IN SELECT * FROM marketplace.city_commercial_actor_activations
   WHERE actor_user_id=actor ORDER BY activated_at,id
 LOOP
  active:=marketplace.city_commercial_actor_activation_is_current(a.id);
  item:=jsonb_build_object('activation_id',a.id,'enrollment_id',a.enrollment_id,'role',a.role,
   'customer_profile_id',a.customer_profile_id,'organisation_id',a.organisation_id,'inventory_location_id',a.inventory_location_id,
   'producer_site_id',a.producer_site_id,'partner_profile_id',a.partner_profile_id,'capability_current',active);
  IF signed_test AND a.role IN ('SELLER','FRANCHISE') THEN
   zones:='{}'::jsonb;walked:=0;bounded:=false;
   IF active THEN
    -- Only exact approved offer bindings, never raw master geography,
    -- standalone ACTIVE service_area, producer site, or territory assignment.
    -- New-sale gate additionally checks current stock; fulfilment gate gives
    -- the independently reviewed route even when stock/price/sales need review.
    FOR candidate IN
     SELECT scope.id,area.pincode,area.district,scope.sales_enabled
     FROM marketplace.city_commercial_offer_scopes scope
     JOIN marketplace.seller_listings listing ON listing.id=scope.listing_id
     JOIN marketplace.partner_pickup_site_approvals pickup ON pickup.id=scope.pickup_approval_id
       AND pickup.seller_organisation_id=listing.organisation_id AND pickup.product_sku_id=listing.product_sku_id
     JOIN marketplace.fulfilment_routes route ON route.id=scope.route_id AND route.inventory_location_id=pickup.pickup_location_id
     JOIN marketplace.service_areas area ON area.id=route.service_area_id AND area.partner_profile_id=pickup.pickup_partner_id
     JOIN marketplace.commercial_merchant_seller_scopes merchant_scope ON merchant_scope.id=scope.merchant_scope_id
       AND merchant_scope.seller_organisation_id=listing.organisation_id AND merchant_scope.merchant_account_id=profile_merchant
     JOIN marketplace.commercial_merchant_accounts account ON account.id=profile_merchant AND account.mode='test'
       AND account.provider_account_id=profile->>'provider_account_id'
     JOIN marketplace.assisted_pickup_slots slot ON slot.id=profile_slot AND slot.pickup_location_id=pickup.pickup_location_id
     WHERE scope.id=profile_offer AND scope.mode='test' AND scope.revoked_at IS NULL AND scope.valid_until>clock_timestamp()
       AND scope.approved_at<=clock_timestamp() AND scope.fulfilment_enabled AND scope.sales_enabled
       AND scope.pincode=area.pincode AND area.pincode~'^[1-9][0-9]{5}$' AND area.state='Madhya Pradesh'
       AND area.service_status='ACTIVE' AND area.daily_capacity>0 AND route.route_status='VERIFIED' AND route.packaging_verified
       AND pickup.approval_status='VERIFIED' AND length(btrim(area.district)) BETWEEN 1 AND 100
       AND ((a.role='SELLER' AND listing.organisation_id=a.organisation_id)
         OR (a.role='FRANCHISE' AND pickup.pickup_partner_id=a.partner_profile_id AND pickup.pickup_location_id=a.inventory_location_id
              AND area.organisation_id=a.organisation_id))
     ORDER BY scope.id LIMIT 41
    LOOP
     walked:=walked+1;
     IF walked>40 THEN bounded:=true;EXIT;END IF;
     -- Keep the canonical scope/merchant/actor lock order; never acquire the
     -- actor mutation lock before offer scope. Read-only metadata projection.
     IF NOT marketplace.city_commercial_offer_scope_is_current(candidate.id,false) THEN CONTINUE; END IF;
     IF NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_offer_scopes WHERE id=candidate.id AND sales_enabled AND revoked_at IS NULL) THEN CONTINUE;END IF;
     sale_check:=marketplace.city_commercial_offer_scope_is_current(candidate.id,true);
     -- One exact district+PIN per approved area, never sum shared capacity.
     IF NOT (zones ? (candidate.pincode||':'||candidate.district)) AND (SELECT count(*) FROM jsonb_object_keys(zones))>=20 THEN
      bounded:=true;CONTINUE;
     END IF;
     IF sale_check OR NOT (zones ? (candidate.pincode||':'||candidate.district)) THEN
      zones:=zones||jsonb_build_object(candidate.pincode||':'||candidate.district,
       jsonb_build_object('pincode',candidate.pincode,'district',candidate.district,'route_status','REVIEWED_PICKUP_ROUTE',
        'offer_check',CASE WHEN sale_check THEN 'CURRENT_OFFER_GATE_PASSED' ELSE 'SALE_OR_STOCK_REVIEW_REQUIRED' END));
     END IF;
    END LOOP;
   END IF;
   -- If role support became stale during this bounded read, emit no coverage.
   active:=marketplace.city_commercial_actor_activation_is_current(a.id);
   IF NOT active THEN zones:='{}'::jsonb;bounded:=false;END IF;
   item:=item||jsonb_build_object('capability_current',active,'pickup_coverage',jsonb_build_object(
    'status',CASE WHEN active THEN 'CURRENT_SCOPED_PICKUP_REVIEW' ELSE 'CAPABILITY_REVIEW_REQUIRED' END,
    'rows',(SELECT coalesce(jsonb_agg(value ORDER BY key),'[]'::jsonb) FROM jsonb_each(zones)),
    'limited',bounded,'exclusive',false,'home_delivery_active',false,'stock_or_slot_reserved',false));
  END IF;
  result:=result||jsonb_build_array(item);
 END LOOP;
 IF signed_test AND (gramsetu_test_private.profile_current(session_user)->>'profile_sha256') IS DISTINCT FROM profile_sha THEN
  RAISE EXCEPTION '0234 profile changed during coverage read' USING ERRCODE='42501';
 END IF;
 RETURN result;
END $function$;
COMMIT;
