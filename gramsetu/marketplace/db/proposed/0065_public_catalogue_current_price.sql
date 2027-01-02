-- Public offers require a current positive INR price and effective publication.
BEGIN;

DO $migration$
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'catalogue_price_readiness_proposal_requires_disposable_database' USING ERRCODE = '42501';
  END IF;
END;
$migration$;

CREATE VIEW marketplace.eligible_catalogue_routes
WITH (security_barrier = true)
AS
SELECT lot.product_sku_id, lot.organisation_id, location.organisation_id AS location_owner,
  lot.quantity_available, route.id AS route_id, area.organisation_id AS area_owner,
  area.pincode, area.daily_capacity, partner.partner_type
FROM marketplace.inventory_lots lot
  JOIN marketplace.inventory_locations location ON location.id = lot.inventory_location_id
  JOIN marketplace.fulfilment_routes route ON route.inventory_location_id = location.id
  JOIN marketplace.fulfilment_handling_policies handling
    ON handling.product_sku_id = lot.product_sku_id AND handling.verification_status = 'VERIFIED'
  JOIN marketplace.service_areas area ON area.id = route.service_area_id
  LEFT JOIN marketplace.partner_profiles partner ON partner.id = area.partner_profile_id
  LEFT JOIN marketplace.organisations operator ON operator.id = partner.organisation_id
  WHERE lot.quantity_available > 0
    AND lot.lot_status = 'AVAILABLE'
    AND (lot.expires_on IS NULL OR lot.expires_on > (statement_timestamp() AT TIME ZONE 'Asia/Kolkata')::date)
    AND ((NOT handling.requires_lot_expiry AND handling.handling_class NOT IN ('FRESH','CHILLED'))
      OR lot.expires_on IS NOT NULL)
    AND location.location_status = 'ACTIVE'
    AND route.route_status = 'VERIFIED'
    AND route.packaging_verified
    AND (handling.handling_class <> 'FRESH' OR route.is_local_route)
    AND (handling.handling_class <> 'CHILLED' OR route.supports_cold_chain)
    AND (handling.handling_class <> 'FRAGILE' OR route.supports_fragile)
    AND area.service_status = 'ACTIVE'
    AND area.state = 'Madhya Pradesh'
    AND area.pincode IS NOT NULL
    AND (
      (location.organisation_id = lot.organisation_id AND area.organisation_id = lot.organisation_id AND area.partner_profile_id IS NULL)
      OR (
        partner.capability_status = 'ACTIVE'
        AND operator.organisation_status IN ('VERIFIED', 'ACTIVE')
        AND (
          (location.organisation_id = lot.organisation_id AND partner.partner_type IN ('DELIVERY', 'FULFILMENT'))
          OR (
            location.organisation_id = partner.organisation_id
            AND partner.partner_type IN ('LOCAL_STORE', 'COLLECTION')
            AND EXISTS (
              SELECT 1
              FROM marketplace.partner_pickup_site_approvals pickup
              WHERE pickup.seller_organisation_id = lot.organisation_id
                AND pickup.product_sku_id = lot.product_sku_id
                AND pickup.pickup_location_id = location.id
                AND pickup.pickup_partner_id = partner.id
                AND pickup.approval_status = 'VERIFIED'
            )
          )
        )
      )
    );

CREATE VIEW marketplace.eligible_catalogue_listings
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
  l.published_at,
  l.id AS listing_id,
  l.organisation_id
FROM marketplace.seller_listings l
JOIN marketplace.product_skus s ON s.id = l.product_sku_id
JOIN marketplace.organisations o ON o.id = l.organisation_id
JOIN marketplace.seller_profiles sp ON sp.organisation_id = o.id
JOIN marketplace.origin_claims oc ON oc.id = l.origin_claim_id AND oc.organisation_id = o.id
  AND oc.product_sku_id = s.id
JOIN marketplace.producer_sites ps ON ps.id = oc.producer_site_id AND ps.organisation_id = o.id
WHERE l.listing_status = 'PUBLISHED'
  AND l.currency = 'INR'
  AND l.unit_price > 0
  AND l.unit_price <> 'NaN'::numeric
  AND (l.price_valid_from IS NULL OR l.price_valid_from <= statement_timestamp())
  AND (l.price_valid_until IS NULL OR l.price_valid_until > statement_timestamp())
  AND l.published_at <= statement_timestamp()
  AND o.organisation_status IN ('VERIFIED','ACTIVE')
  AND sp.verification_status = 'VERIFIED'
  AND s.product_status = 'ACTIVE'
  AND oc.claim_status = 'VERIFIED'
  AND (oc.valid_until IS NULL OR oc.valid_until >= (statement_timestamp() AT TIME ZONE 'Asia/Kolkata')::date)
  AND ps.site_status = 'VERIFIED'
  AND oc.state = 'Madhya Pradesh'
  AND ps.state = oc.state
  AND lower(btrim(oc.district)) = lower(btrim(ps.district))
  AND lower(btrim(oc.village)) = lower(btrim(ps.village))
  AND EXISTS (
    SELECT 1 FROM marketplace.origin_evidence evidence
    WHERE evidence.origin_claim_id = oc.id
      AND evidence.evidence_status = 'ACCEPTED'
      AND coalesce(nullif(btrim(evidence.source_url), ''), nullif(btrim(evidence.private_object_key), '')) IS NOT NULL
      AND (evidence.issued_on IS NULL OR evidence.issued_on <= (statement_timestamp() AT TIME ZONE 'Asia/Kolkata')::date)
      AND (evidence.expires_on IS NULL OR evidence.expires_on >= (statement_timestamp() AT TIME ZONE 'Asia/Kolkata')::date)
  )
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
    GROUP BY cr.compliance_type
    HAVING NOT bool_and(cr.review_status IN ('ACCEPTED','NOT_APPLICABLE_REVIEWED'))
      OR NOT bool_or(
        (cr.valid_from IS NULL OR cr.valid_from <= (statement_timestamp() AT TIME ZONE 'Asia/Kolkata')::date)
        AND (cr.valid_until IS NULL OR cr.valid_until >= (statement_timestamp() AT TIME ZONE 'Asia/Kolkata')::date)
      )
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
    SELECT 1 FROM marketplace.eligible_catalogue_routes route
    WHERE route.product_sku_id=s.id AND route.organisation_id=o.id
  );

REVOKE ALL ON marketplace.eligible_catalogue_routes, marketplace.eligible_catalogue_listings
FROM PUBLIC,anonymous,authenticated;

CREATE OR REPLACE VIEW marketplace.public_catalogue
WITH (security_barrier = true)
AS
SELECT product_sku_id,sku_code,product_name,category_code,category_group,variant_name,
  net_quantity,quantity_unit,seller_name,origin_village,origin_district,verified_origin_activity,
  unit_price,currency,published_at
FROM marketplace.eligible_catalogue_listings;

COMMIT;
