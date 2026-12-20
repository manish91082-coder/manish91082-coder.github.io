-- Require a reviewed specification for the exact SKU when issuing pickup terms.
BEGIN;

DO $migration$
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'pickup_specification_requires_disposable_database' USING ERRCODE = '42501';
  END IF;
END;
$migration$;

-- Reuse stock and listed-offer checks for comparison, independently of consent.
CREATE FUNCTION marketplace.lock_gaon_saathi_listed_offer(
  p_approval_id uuid,p_offer_id uuid,p_quantity integer
) RETURNS jsonb
LANGUAGE plpgsql SET search_path = pg_catalog, marketplace
AS $$
DECLARE
  v_terms jsonb;
BEGIN
  SELECT jsonb_build_object(
    'offer_id',offer.id,'listing_id',listing.id,'product_sku_id',sku.id,'sku_code',sku.sku_code,
    'product_name',sku.product_name,'seller_name',seller.public_name,
    'pickup_location_id',site.id,'pickup_location_name',site.location_name,
    'quantity',p_quantity,'unit_price',listing.unit_price,'currency',listing.currency,
    'item_subtotal',listing.unit_price*p_quantity,'site_policy_version',approval.policy_version
  ) INTO v_terms
    FROM marketplace.gaon_saathi_checkout_offers offer
    JOIN marketplace.gaon_saathi_request_approvals approval ON approval.id=offer.request_approval_id
    JOIN marketplace.inventory_locations site ON site.id=approval.site_location_id
    JOIN marketplace.service_areas area ON area.id=approval.service_area_id
    JOIN marketplace.seller_listings listing ON listing.id=offer.listing_id
    JOIN marketplace.product_skus sku ON sku.id=listing.product_sku_id
    JOIN marketplace.organisations seller ON seller.id=listing.organisation_id
    JOIN marketplace.seller_profiles profile ON profile.organisation_id=seller.id
    JOIN marketplace.origin_claims origin ON origin.id=listing.origin_claim_id
      AND origin.organisation_id=seller.id AND origin.product_sku_id=sku.id
    JOIN marketplace.producer_sites source ON source.id=origin.producer_site_id AND source.organisation_id=seller.id
    JOIN marketplace.fulfilment_handling_policies handling ON handling.product_sku_id=sku.id
    JOIN marketplace.partner_pickup_site_approvals pickup ON pickup.id=offer.pickup_approval_id
      AND pickup.product_sku_id=sku.id AND pickup.seller_organisation_id=seller.id
      AND pickup.pickup_location_id=site.id AND pickup.pickup_partner_id=area.partner_profile_id
   WHERE offer.id=p_offer_id AND offer.request_approval_id=p_approval_id
     AND offer.offer_status='VERIFIED' AND pickup.approval_status='VERIFIED'
     AND listing.listing_status='PUBLISHED' AND listing.published_at<=clock_timestamp()
     AND listing.currency='INR' AND listing.unit_price>0 AND listing.unit_price<>'NaN'::numeric
     AND (listing.price_valid_from IS NULL OR listing.price_valid_from<=clock_timestamp())
     AND (listing.price_valid_until IS NULL OR listing.price_valid_until>clock_timestamp())
     AND seller.organisation_status IN ('VERIFIED','ACTIVE') AND profile.verification_status='VERIFIED'
     AND marketplace.seller_sku_compliance_is_current(seller.id,sku.id,(clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::date)
     AND sku.product_status='ACTIVE' AND origin.claim_status='VERIFIED' AND source.site_status='VERIFIED'
     AND EXISTS (
       SELECT 1 FROM marketplace.product_specifications specification
        WHERE specification.product_sku_id=sku.id AND specification.reviewed_status='APPROVED'
     )
     AND (origin.valid_until IS NULL OR origin.valid_until>=(clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::date)
     AND handling.verification_status='VERIFIED' AND handling.handling_class='AMBIENT'
     AND EXISTS (
       SELECT 1 FROM marketplace.inventory_lots lot
        WHERE lot.organisation_id=seller.id AND lot.product_sku_id=sku.id
          AND lot.inventory_location_id=site.id AND lot.lot_status='AVAILABLE'
          AND lot.quantity_available>=p_quantity AND lot.quantity_available<>'NaN'::numeric
          AND (NOT handling.requires_lot_expiry OR lot.expires_on IS NOT NULL)
          AND (lot.expires_on IS NULL OR lot.expires_on>(clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::date)
     )
   FOR SHARE OF offer,listing,sku,seller,profile,origin,source,handling,pickup;
  RETURN v_terms;
END;
$$;

REVOKE ALL ON FUNCTION marketplace.lock_gaon_saathi_listed_offer(uuid,uuid,integer)
  FROM PUBLIC,anonymous,authenticated;

CREATE OR REPLACE FUNCTION marketplace.lock_gaon_saathi_checkout_terms(
  p_request marketplace.gaon_saathi_assisted_drafts,p_offer_id uuid
) RETURNS jsonb
LANGUAGE plpgsql SET search_path = pg_catalog, marketplace
AS $$
DECLARE
  v_terms jsonb;
BEGIN
  PERFORM 1 FROM marketplace.consent_records consent
   WHERE consent.id=p_request.consent_record_id AND consent.user_id=p_request.customer_user_id
     AND consent.purpose='GAON_SAATHI_DRAFT_REVIEW' AND consent.consent_state='GRANTED'
   FOR SHARE;
  IF NOT FOUND OR p_request.request_kind<>'supplies' OR p_request.quantity IS NULL THEN
    RAISE EXCEPTION 'gaon_saathi_checkout_consent_required' USING ERRCODE='55000';
  END IF;
  IF marketplace.lock_eligible_gaon_saathi_draft_policy(p_request,p_request.operator_user_id)
     IS DISTINCT FROM p_request.site_policy_version THEN
    RAISE EXCEPTION 'gaon_saathi_draft_policy_changed' USING ERRCODE='55000';
  END IF;

  v_terms := marketplace.lock_gaon_saathi_listed_offer(p_request.approval_id,p_offer_id,p_request.quantity);
  IF v_terms IS NULL THEN
    RAISE EXCEPTION 'gaon_saathi_checkout_offer_unavailable' USING ERRCODE='55000';
  END IF;
  RETURN v_terms;
END;
$$;

CREATE OR REPLACE FUNCTION marketplace.franchise_sandbox_pickup_quote(
  p_listing_id uuid,p_pickup_approval_id uuid,p_slot_id uuid,p_quantity integer
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp
AS $$
DECLARE
  v_now timestamptz := clock_timestamp();
  v_today date := (v_now AT TIME ZONE 'Asia/Kolkata')::date;
  v_quote jsonb;
BEGIN

  SELECT jsonb_build_object(
    'listing_id',listing.id,'product_sku_id',sku.id,'sku_code',sku.sku_code,'product_name',sku.product_name,
    'seller_id',seller.id,'seller_name',seller.public_name,'origin_activity',origin.activity_claim,
    'origin_district',source.district,'origin_village',source.village,
    'pickup_site_id',site.id,'pickup_site_name',site.location_name,'pickup_operator_name',franchise.public_name,
    'pickup_approval_id',pickup.id,'pickup_slot_id',slot.id,'opens_at',slot.opens_at AT TIME ZONE 'UTC','closes_at',slot.closes_at AT TIME ZONE 'UTC',
    'quantity',p_quantity,'currency',listing.currency,'unit_price',listing.unit_price,
    'subtotal',listing.unit_price*p_quantity,'tax_total',terms.tax_total,'pickup_fee',terms.pickup_fee,
    'grand_total',listing.unit_price*p_quantity+terms.tax_total+terms.pickup_fee
  ) INTO v_quote
  FROM marketplace.franchise_sandbox_pickup_terms terms
  JOIN marketplace.seller_listings listing ON listing.id=terms.listing_id
  JOIN marketplace.product_skus sku ON sku.id=listing.product_sku_id
  JOIN marketplace.organisations seller ON seller.id=listing.organisation_id
  JOIN marketplace.seller_profiles seller_profile ON seller_profile.organisation_id=seller.id
  JOIN marketplace.origin_claims origin ON origin.id=listing.origin_claim_id
    AND origin.product_sku_id=sku.id AND origin.organisation_id=seller.id
  JOIN marketplace.producer_sites source ON source.id=origin.producer_site_id AND source.organisation_id=origin.organisation_id
  JOIN marketplace.fulfilment_handling_policies handling ON handling.product_sku_id=sku.id
  JOIN marketplace.partner_pickup_site_approvals pickup ON pickup.id=terms.pickup_approval_id
    AND pickup.product_sku_id=sku.id AND pickup.seller_organisation_id=seller.id
  JOIN marketplace.partner_profiles partner ON partner.id=pickup.pickup_partner_id
  JOIN marketplace.inventory_locations site ON site.id=pickup.pickup_location_id
    AND site.organisation_id=partner.organisation_id
  JOIN marketplace.organisations franchise ON franchise.id=site.organisation_id
  JOIN marketplace.assisted_pickup_slots slot ON slot.id=p_slot_id AND slot.pickup_location_id=site.id
  WHERE listing.id=p_listing_id AND pickup.id=p_pickup_approval_id AND terms.enabled
    AND listing.listing_status='PUBLISHED' AND listing.published_at<=v_now
    AND listing.unit_price>0 AND listing.unit_price<>'NaN'::numeric AND listing.currency='INR'
    AND (listing.price_valid_from IS NULL OR listing.price_valid_from<=v_now)
    AND (listing.price_valid_until IS NULL OR listing.price_valid_until>v_now)
    AND seller.organisation_status IN ('VERIFIED','ACTIVE') AND seller_profile.verification_status='VERIFIED'
    AND marketplace.seller_sku_compliance_is_current(seller.id,sku.id,v_today)
    AND sku.product_status='ACTIVE' AND origin.claim_status='VERIFIED' AND source.site_status='VERIFIED'
    AND EXISTS (
      SELECT 1 FROM marketplace.product_specifications specification
       WHERE specification.product_sku_id=sku.id AND specification.reviewed_status='APPROVED'
    )
    AND origin.state='Madhya Pradesh' AND source.state='Madhya Pradesh'
    AND (origin.valid_until IS NULL OR origin.valid_until>=v_today)
    AND lower(btrim(origin.district))=lower(btrim(source.district))
    AND lower(btrim(origin.village))=lower(btrim(source.village))
    AND EXISTS (
      SELECT 1 FROM marketplace.origin_evidence evidence
       WHERE evidence.origin_claim_id=origin.id
         AND evidence.evidence_status='ACCEPTED'
         AND coalesce(nullif(btrim(evidence.source_url),''),nullif(btrim(evidence.private_object_key),'')) IS NOT NULL
         AND (evidence.issued_on IS NULL OR evidence.issued_on<=v_today)
         AND (evidence.expires_on IS NULL OR evidence.expires_on>=v_today)
    )
    AND handling.verification_status='VERIFIED' AND handling.handling_class='AMBIENT'
    AND pickup.approval_status='VERIFIED' AND partner.partner_type='LOCAL_STORE' AND partner.capability_status='ACTIVE'
    AND franchise.organisation_type='FRANCHISE_OPERATOR' AND franchise.organisation_status IN ('ACTIVE','VERIFIED')
    AND franchise.id<>seller.id AND site.location_status='ACTIVE'
    AND slot.slot_status='OPEN' AND slot.remaining_capacity>0
    AND GREATEST(slot.opens_at,v_now)<LEAST(slot.closes_at,v_now+interval '10 minutes')
    AND listing.unit_price*p_quantity+terms.tax_total+terms.pickup_fee<=9999999999.99
    AND EXISTS (
      SELECT 1 FROM marketplace.inventory_lots lot
      WHERE lot.organisation_id=seller.id AND lot.product_sku_id=sku.id AND lot.inventory_location_id=site.id
        AND lot.lot_status='AVAILABLE' AND lot.quantity_available>=p_quantity
        AND (NOT handling.requires_lot_expiry OR lot.expires_on IS NOT NULL)
        AND (lot.expires_on IS NULL OR lot.expires_on>v_today)
    );
  RETURN v_quote;
END;
$$;

COMMIT;
