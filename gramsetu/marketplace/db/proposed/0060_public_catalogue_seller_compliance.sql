-- Bind public-offer compliance to the seller of the SKU.
BEGIN;

DO $migration$
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'seller_compliance_catalogue_proposal_requires_disposable_database' USING ERRCODE = '42501';
  END IF;
END;
$migration$;

CREATE OR REPLACE VIEW marketplace.public_catalogue
WITH (security_barrier = true)
AS
SELECT
  s.id AS product_sku_id,
  s.sku_code,
  s.product_name,
  s.category_code,
  s.category_group,
  s.variant_name,
  s.net_quantity,
  s.quantity_unit,
  o.public_name AS seller_name,
  oc.village AS origin_village,
  oc.district AS origin_district,
  oc.activity_claim AS verified_origin_activity,
  l.unit_price,
  l.currency,
  l.published_at
FROM marketplace.seller_listings l
JOIN marketplace.product_skus s ON s.id = l.product_sku_id
JOIN marketplace.organisations o ON o.id = l.organisation_id
JOIN marketplace.seller_profiles sp ON sp.organisation_id = o.id
JOIN marketplace.origin_claims oc ON oc.id = l.origin_claim_id AND oc.organisation_id = o.id
  AND oc.product_sku_id = s.id
JOIN marketplace.producer_sites ps ON ps.id = oc.producer_site_id AND ps.organisation_id = o.id
WHERE l.listing_status = 'PUBLISHED'
  AND l.unit_price IS NOT NULL
  AND (l.price_valid_from IS NULL OR l.price_valid_from <= now())
  AND (l.price_valid_until IS NULL OR l.price_valid_until > now())
  AND l.published_at IS NOT NULL
  AND o.organisation_status IN ('VERIFIED','ACTIVE')
  AND sp.verification_status = 'VERIFIED'
  AND s.product_status = 'ACTIVE'
  AND oc.claim_status = 'VERIFIED'
  AND (oc.valid_until IS NULL OR oc.valid_until >= CURRENT_DATE)
  AND ps.site_status = 'VERIFIED'
  AND EXISTS (
    SELECT 1 FROM marketplace.product_specifications spec
    WHERE spec.product_sku_id = s.id
      AND spec.reviewed_status = 'APPROVED'
  )
  AND EXISTS (
    SELECT 1 FROM marketplace.product_compliance_records cr
    WHERE cr.product_sku_id = s.id AND cr.organisation_id = o.id
      AND cr.review_status IN ('ACCEPTED','NOT_APPLICABLE_REVIEWED')
  )
  AND NOT EXISTS (
    SELECT 1 FROM marketplace.product_compliance_records cr
    WHERE cr.product_sku_id = s.id AND cr.organisation_id = o.id
      AND cr.review_status NOT IN ('ACCEPTED','NOT_APPLICABLE_REVIEWED')
  )
  AND EXISTS (
    SELECT 1 FROM marketplace.product_media m
    WHERE m.product_sku_id = s.id
      AND m.organisation_id = o.id
      AND m.media_status = 'APPROVED_FOR_LISTING'
      AND m.rights_status = 'CLEARED'
      AND m.product_match_status = 'VERIFIED'
      AND m.visual_status = 'APPROVED'
  )
  AND EXISTS (
    SELECT 1
    FROM marketplace.inventory_lots il
    JOIN marketplace.inventory_locations loc ON loc.id = il.inventory_location_id
    WHERE il.product_sku_id = s.id
      AND il.organisation_id = o.id
      AND il.quantity_available > 0
      AND il.lot_status = 'AVAILABLE'
      AND loc.location_status = 'ACTIVE'
  )
  AND EXISTS (
    SELECT 1
    FROM marketplace.service_areas sa
    WHERE sa.service_status = 'ACTIVE'
      AND sa.pincode IS NOT NULL
      AND (
        sa.organisation_id = o.id
        OR EXISTS (
          SELECT 1
          FROM marketplace.partner_profiles pp
          WHERE pp.id = sa.partner_profile_id
            AND pp.capability_status = 'ACTIVE'
        )
      )
  );

COMMIT;
