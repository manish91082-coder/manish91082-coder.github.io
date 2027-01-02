-- Separate, route-scoped discovery of recently approved independent sellers in disposable QA.
BEGIN;
DO $$
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'local_discovery_requires_disposable_database' USING ERRCODE='42501';
  END IF;
END;
$$;

CREATE TABLE marketplace.local_discovery_seller_windows (
  organisation_id uuid PRIMARY KEY REFERENCES marketplace.organisations(id),
  seller_class text NOT NULL CHECK (seller_class IN ('INDEPENDENT','PLATFORM_OWNED')),
  eligible_from timestamptz NOT NULL CHECK (isfinite(eligible_from)),
  eligible_until timestamptz NOT NULL CHECK (isfinite(eligible_until) AND eligible_until > eligible_from)
);
ALTER TABLE marketplace.local_discovery_seller_windows ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.local_discovery_seller_windows FROM PUBLIC,anonymous,authenticated;

CREATE FUNCTION marketplace.rank_local_discovery(p_pincode text,p_day date,p_limit integer)
RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog,marketplace,pg_temp
AS $$
  WITH per_seller AS (
    SELECT DISTINCT ON (listing.organisation_id) listing.organisation_id,
      listing.sku_code, listing.product_name, listing.seller_name,
      listing.origin_district, listing.unit_price, listing.currency
    FROM marketplace.eligible_catalogue_listings listing
    JOIN marketplace.local_discovery_seller_windows seller USING (organisation_id)
    JOIN marketplace.seller_profiles profile USING (organisation_id)
    WHERE seller.seller_class='INDEPENDENT'
      AND profile.verified_at<=seller.eligible_from
      AND seller.eligible_from<=statement_timestamp() AND seller.eligible_until>statement_timestamp()
      AND EXISTS (
        SELECT 1 FROM marketplace.eligible_catalogue_routes route
        JOIN marketplace.fulfilment_slot_capacity slot ON slot.route_id=route.route_id
        WHERE route.organisation_id=listing.organisation_id
          AND route.product_sku_id=listing.product_sku_id
          AND route.area_owner=listing.organisation_id AND route.location_owner=listing.organisation_id
          AND (route.partner_type IS NULL OR route.partner_type IN ('DELIVERY','FULFILMENT'))
          AND route.pincode=p_pincode AND route.daily_capacity>0 AND route.quantity_available>=1
          AND slot.slot_status='OPEN' AND slot.remaining_quantity>=1
          AND slot.opens_at<=statement_timestamp() AND slot.closes_at>statement_timestamp()
      )
    ORDER BY listing.organisation_id,listing.published_at DESC,listing.listing_id
  ), ranked AS (
    SELECT per_seller.*, row_number() OVER (ORDER BY organisation_id)-1 AS seller_index,
      count(*) OVER () AS seller_count
    FROM per_seller
  ), page AS (
    SELECT sku_code,product_name,seller_name,origin_district,unit_price,currency,
      (seller_index-(p_day-DATE '2000-01-01')%seller_count+seller_count)%seller_count AS rotation_position
    FROM ranked ORDER BY rotation_position LIMIT p_limit
  )
  SELECT coalesce(jsonb_agg(to_jsonb(page)-'rotation_position' ORDER BY rotation_position),'[]'::jsonb) FROM page;
$$;
REVOKE ALL ON FUNCTION marketplace.rank_local_discovery(text,date,integer) FROM PUBLIC,anonymous,authenticated;

CREATE FUNCTION marketplace.list_new_local_discovery(p_pincode text,p_limit integer DEFAULT 6)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'local_discovery_requires_disposable_database' USING ERRCODE='42501';
  END IF;
  IF p_pincode IS NULL OR p_pincode !~ '^[1-9][0-9]{5}$' OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 12 THEN
    RAISE EXCEPTION 'local_discovery_invalid_scope' USING ERRCODE='22023';
  END IF;
  RETURN marketplace.rank_local_discovery(p_pincode,(statement_timestamp() AT TIME ZONE 'Asia/Kolkata')::date,p_limit);
END;
$$;
REVOKE ALL ON FUNCTION marketplace.list_new_local_discovery(text,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION marketplace.list_new_local_discovery(text,integer) TO anonymous,authenticated;

COMMIT;
