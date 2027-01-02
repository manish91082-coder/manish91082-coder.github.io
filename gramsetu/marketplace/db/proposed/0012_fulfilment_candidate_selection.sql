-- M4 prototype. Read-only candidate selection; no reservation, route activation or checkout.
BEGIN;

CREATE TABLE marketplace.fulfilment_handling_policies (
  product_sku_id uuid PRIMARY KEY REFERENCES marketplace.product_skus(id),
  handling_class text NOT NULL CHECK (handling_class IN ('AMBIENT','FRESH','CHILLED','FRAGILE')),
  requires_lot_expiry boolean NOT NULL,
  verification_status text NOT NULL DEFAULT 'PENDING' CHECK (verification_status IN ('PENDING','VERIFIED','SUSPENDED'))
);

-- One authorized route from a canonical location through a verified service area.
CREATE TABLE marketplace.fulfilment_routes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  inventory_location_id uuid NOT NULL REFERENCES marketplace.inventory_locations(id),
  service_area_id uuid NOT NULL REFERENCES marketplace.service_areas(id),
  route_status text NOT NULL DEFAULT 'PENDING' CHECK (route_status IN ('PENDING','VERIFIED','SUSPENDED')),
  distance_m integer NOT NULL CHECK (distance_m >= 0),
  eta_minutes integer NOT NULL CHECK (eta_minutes > 0),
  is_local_route boolean NOT NULL DEFAULT false,
  supports_cold_chain boolean NOT NULL DEFAULT false,
  supports_fragile boolean NOT NULL DEFAULT false,
  packaging_verified boolean NOT NULL DEFAULT false,
  UNIQUE (inventory_location_id, service_area_id)
);

CREATE TABLE marketplace.fulfilment_slot_capacity (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  route_id uuid NOT NULL REFERENCES marketplace.fulfilment_routes(id),
  opens_at timestamptz NOT NULL,
  closes_at timestamptz NOT NULL CHECK (closes_at > opens_at),
  remaining_quantity numeric(14,3) NOT NULL CHECK (remaining_quantity >= 0),
  slot_status text NOT NULL DEFAULT 'PENDING' CHECK (slot_status IN ('PENDING','OPEN','SUSPENDED')),
  UNIQUE (route_id, opens_at, closes_at)
);

ALTER TABLE marketplace.fulfilment_handling_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.fulfilment_routes ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.fulfilment_slot_capacity ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.fulfilment_handling_policies, marketplace.fulfilment_routes,
  marketplace.fulfilment_slot_capacity FROM PUBLIC, anonymous, authenticated;

CREATE FUNCTION marketplace.fulfilment_candidates_for_line(
  p_order_line_id uuid,
  p_requested_at timestamptz,
  p_as_of timestamptz
) RETURNS TABLE (
  route_id uuid,
  slot_id uuid,
  inventory_lot_id uuid,
  eta_minutes integer,
  distance_m integer
)
LANGUAGE sql STABLE
SET search_path = pg_catalog, marketplace
AS $$
  SELECT route.id, slot.id, lot.id, route.eta_minutes, route.distance_m
  FROM marketplace.order_lines AS line
  JOIN marketplace.orders AS customer_order ON customer_order.id = line.order_id
  JOIN marketplace.seller_listings AS listing
    ON listing.id = line.seller_listing_id
   AND listing.product_sku_id = line.product_sku_id
   AND listing.organisation_id = customer_order.seller_organisation_id
  JOIN marketplace.product_skus AS sku ON sku.id = line.product_sku_id
  JOIN marketplace.organisations AS seller ON seller.id = listing.organisation_id
  JOIN marketplace.seller_profiles AS seller_profile ON seller_profile.organisation_id = seller.id
  JOIN marketplace.fulfilment_handling_policies AS handling ON handling.product_sku_id = sku.id
  JOIN marketplace.inventory_lots AS lot
    ON lot.product_sku_id = sku.id AND lot.organisation_id = seller.id
  JOIN marketplace.inventory_locations AS location
    ON location.id = lot.inventory_location_id AND location.organisation_id = seller.id
  JOIN marketplace.fulfilment_routes AS route ON route.inventory_location_id = location.id
  JOIN marketplace.service_areas AS area
    ON area.id = route.service_area_id AND area.organisation_id = seller.id
  LEFT JOIN marketplace.partner_profiles AS carrier ON carrier.id = area.partner_profile_id
  LEFT JOIN marketplace.organisations AS carrier_org ON carrier_org.id = carrier.organisation_id
  JOIN marketplace.fulfilment_slot_capacity AS slot ON slot.route_id = route.id
  WHERE line.id = p_order_line_id
    AND customer_order.order_status IN ('ORDER_CREATED','PAYMENT_PENDING','COD_REVIEW')
    AND p_requested_at >= p_as_of
    AND area.state = 'Madhya Pradesh'
    AND area.pincode = customer_order.delivery_address_snapshot->>'pincode'
    AND area.pincode ~ '^[1-9][0-9]{5}$'
    AND area.service_status = 'ACTIVE'
    AND area.daily_capacity > 0
    AND listing.listing_status = 'PUBLISHED'
    AND listing.unit_price = line.unit_price_snapshot
    AND listing.currency = customer_order.currency
    AND (listing.price_valid_from IS NULL OR listing.price_valid_from <= p_as_of)
    AND (listing.price_valid_until IS NULL OR listing.price_valid_until > p_as_of)
    AND sku.product_status = 'ACTIVE'
    AND seller.organisation_status IN ('VERIFIED','ACTIVE')
    AND seller_profile.verification_status = 'VERIFIED'
    AND handling.verification_status = 'VERIFIED'
    AND lot.lot_status = 'AVAILABLE'
    AND lot.quantity_available >= line.quantity
    AND (lot.expires_on IS NULL OR lot.expires_on >= (p_requested_at AT TIME ZONE 'Asia/Kolkata')::date)
    AND (NOT handling.requires_lot_expiry AND handling.handling_class NOT IN ('FRESH','CHILLED') OR lot.expires_on IS NOT NULL)
    AND location.location_status = 'ACTIVE'
    AND route.route_status = 'VERIFIED'
    AND route.packaging_verified
    AND (handling.handling_class <> 'FRESH' OR route.is_local_route)
    AND (handling.handling_class <> 'CHILLED' OR route.supports_cold_chain)
    AND (handling.handling_class <> 'FRAGILE' OR route.supports_fragile)
    AND (area.partner_profile_id IS NULL OR (
      carrier.capability_status = 'ACTIVE'
      AND carrier.partner_type IN ('DELIVERY','FULFILMENT')
      AND carrier_org.organisation_status IN ('VERIFIED','ACTIVE')
    ))
    AND slot.slot_status = 'OPEN'
    AND slot.remaining_quantity >= line.quantity
    AND slot.opens_at <= p_requested_at
    AND slot.closes_at > p_requested_at
  ORDER BY route.eta_minutes, route.distance_m, lot.expires_on NULLS LAST, route.id, slot.id, lot.id;
$$;

REVOKE ALL ON FUNCTION marketplace.fulfilment_candidates_for_line(uuid, timestamptz, timestamptz)
  FROM PUBLIC, anonymous, authenticated;
COMMIT;
