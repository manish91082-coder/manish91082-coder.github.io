-- Read-only pickup terms for an independent city franchise counter in disposable QA.
BEGIN;

CREATE TABLE marketplace.franchise_sandbox_pickup_terms (
  listing_id uuid NOT NULL REFERENCES marketplace.seller_listings(id),
  pickup_approval_id uuid NOT NULL REFERENCES marketplace.partner_pickup_site_approvals(id),
  tax_total numeric(12,2) NOT NULL CHECK (tax_total>=0),
  pickup_fee numeric(12,2) NOT NULL CHECK (pickup_fee>=0),
  enabled boolean NOT NULL DEFAULT false,
  PRIMARY KEY (listing_id,pickup_approval_id)
);
ALTER TABLE marketplace.franchise_sandbox_pickup_terms ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.franchise_sandbox_pickup_terms FROM PUBLIC,anonymous,authenticated;

CREATE FUNCTION marketplace.franchise_sandbox_pickup_quote(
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
    AND listing.listing_status='PUBLISHED' AND listing.published_at IS NOT NULL
    AND listing.unit_price>0 AND listing.currency='INR'
    AND (listing.price_valid_from IS NULL OR listing.price_valid_from<=v_now)
    AND (listing.price_valid_until IS NULL OR listing.price_valid_until>v_now)
    AND seller.organisation_status IN ('VERIFIED','ACTIVE') AND seller_profile.verification_status='VERIFIED'
    AND sku.product_status='ACTIVE' AND origin.claim_status='VERIFIED' AND source.site_status='VERIFIED'
    AND origin.state='Madhya Pradesh' AND source.state='Madhya Pradesh'
    AND (origin.valid_until IS NULL OR origin.valid_until>=v_today)
    AND handling.verification_status='VERIFIED' AND handling.handling_class='AMBIENT'
    AND pickup.approval_status='VERIFIED' AND partner.partner_type='LOCAL_STORE' AND partner.capability_status='ACTIVE'
    AND franchise.organisation_type='FRANCHISE_OPERATOR' AND franchise.organisation_status IN ('ACTIVE','VERIFIED')
    AND franchise.id<>seller.id AND site.location_status='ACTIVE'
    AND slot.slot_status='OPEN' AND marketplace.pickup_public_remaining(slot)>0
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
CREATE FUNCTION marketplace.read_my_franchise_sandbox_pickup_quote(
  p_listing_id uuid,p_pickup_approval_id uuid,p_slot_id uuid,p_quantity integer
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp
AS $$
DECLARE
  v_quote jsonb;
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'franchise_sandbox_only' USING ERRCODE='42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM marketplace.customer_profiles profile WHERE profile.user_id=auth.uid()) THEN
    RAISE EXCEPTION 'franchise_sandbox_customer_required' USING ERRCODE='42501';
  END IF;
  IF p_quantity IS NULL OR p_quantity<=0 THEN
    RAISE EXCEPTION 'franchise_sandbox_quantity_required' USING ERRCODE='22023';
  END IF;

  v_quote := marketplace.franchise_sandbox_pickup_quote(p_listing_id,p_pickup_approval_id,p_slot_id,p_quantity);
  IF v_quote IS NULL THEN
    RAISE EXCEPTION 'franchise_sandbox_quote_unavailable' USING ERRCODE='55000';
  END IF;
  RETURN v_quote;
END;
$$;

REVOKE ALL ON FUNCTION marketplace.franchise_sandbox_pickup_quote(uuid,uuid,uuid,integer)
  FROM PUBLIC,anonymous,authenticated;
REVOKE ALL ON FUNCTION marketplace.read_my_franchise_sandbox_pickup_quote(uuid,uuid,uuid,integer)
  FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.read_my_franchise_sandbox_pickup_quote(uuid,uuid,uuid,integer)
  TO authenticated;

COMMIT;
