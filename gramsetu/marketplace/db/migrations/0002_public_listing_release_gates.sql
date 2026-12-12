DROP POLICY product_skus_member_read ON marketplace.product_skus;

CREATE POLICY product_skus_member_read ON marketplace.product_skus
FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM marketplace.seller_listings l
    WHERE l.product_sku_id = marketplace.product_skus.id
      AND marketplace.is_org_member(l.organisation_id)
  )
  OR marketplace.has_platform_role('MODERATOR')
  OR marketplace.has_platform_role('VERIFIER')
);

CREATE INDEX organisation_members_user_status_idx ON marketplace.organisation_members(user_id,membership_status);
CREATE INDEX seller_listings_org_status_idx ON marketplace.seller_listings(organisation_id,listing_status);
CREATE INDEX seller_listings_sku_idx ON marketplace.seller_listings(product_sku_id);
CREATE INDEX origin_claims_org_status_idx ON marketplace.origin_claims(organisation_id,claim_status);
CREATE INDEX origin_claims_site_idx ON marketplace.origin_claims(producer_site_id);
CREATE INDEX origin_evidence_claim_idx ON marketplace.origin_evidence(origin_claim_id);
CREATE INDEX seller_documents_org_status_idx ON marketplace.seller_documents(organisation_id,review_status);
CREATE INDEX product_media_sku_approval_idx ON marketplace.product_media(product_sku_id,media_status,rights_status,product_match_status);
CREATE INDEX inventory_lots_sku_location_status_idx ON marketplace.inventory_lots(product_sku_id,inventory_location_id,lot_status);
CREATE INDEX inventory_locations_org_status_idx ON marketplace.inventory_locations(organisation_id,location_status);
CREATE INDEX service_areas_pincode_status_idx ON marketplace.service_areas(pincode,service_status);
CREATE INDEX partner_profiles_org_status_idx ON marketplace.partner_profiles(organisation_id,capability_status);
CREATE INDEX partner_territories_territory_idx ON marketplace.partner_territories(territory_id,assignment_status);
CREATE INDEX partner_assignments_partner_status_idx ON marketplace.partner_assignments(partner_profile_id,assignment_status);
CREATE INDEX customer_addresses_profile_idx ON marketplace.customer_addresses(customer_profile_id);
CREATE INDEX carts_user_status_idx ON marketplace.carts(user_id,cart_status);
CREATE INDEX cart_items_cart_idx ON marketplace.cart_items(cart_id);
CREATE INDEX orders_customer_status_created_idx ON marketplace.orders(customer_profile_id,order_status,created_at DESC);
CREATE INDEX orders_seller_status_created_idx ON marketplace.orders(seller_organisation_id,order_status,created_at DESC);
CREATE INDEX order_lines_order_idx ON marketplace.order_lines(order_id);
CREATE INDEX order_events_order_created_idx ON marketplace.order_events(order_id,created_at DESC);
CREATE INDEX payments_order_status_idx ON marketplace.payments(order_id,payment_status);
CREATE INDEX payment_events_payment_received_idx ON marketplace.payment_events(payment_id,received_at DESC);
CREATE INDEX refunds_order_status_idx ON marketplace.refunds(order_id,refund_status);
CREATE INDEX shipments_order_status_idx ON marketplace.shipments(order_id,shipment_status);
CREATE INDEX returns_customer_status_idx ON marketplace.returns(customer_profile_id,return_status);
CREATE INDEX support_tickets_creator_status_idx ON marketplace.support_tickets(created_by,ticket_status);
CREATE INDEX franchise_applications_applicant_status_idx ON marketplace.franchise_applications(applicant_user_id,application_status);
CREATE INDEX settlement_batches_org_period_idx ON marketplace.settlement_batches(organisation_id,period_start,period_end);
CREATE INDEX outbox_events_status_next_attempt_idx ON marketplace.outbox_events(delivery_status,next_attempt_at);
CREATE INDEX ai_suggestions_creator_created_idx ON marketplace.ai_suggestions(created_by,created_at DESC);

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
    WHERE cr.product_sku_id = s.id
      AND cr.review_status IN ('ACCEPTED','NOT_APPLICABLE_REVIEWED')
  )
  AND NOT EXISTS (
    SELECT 1 FROM marketplace.product_compliance_records cr
    WHERE cr.product_sku_id = s.id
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

GRANT SELECT ON marketplace.public_catalogue TO anonymous, authenticated;
