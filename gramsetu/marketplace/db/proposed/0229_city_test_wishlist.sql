-- T09: account-owned references to canonical SKUs. Local TEST review only.
BEGIN;

CREATE TABLE marketplace.city_test_wishlist_items (
  customer_profile_id uuid NOT NULL REFERENCES marketplace.customer_profiles(id) ON DELETE CASCADE,
  product_sku_id uuid NOT NULL REFERENCES marketplace.product_skus(id) ON DELETE RESTRICT,
  saved_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (customer_profile_id, product_sku_id)
);

ALTER TABLE marketplace.city_test_wishlist_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_test_wishlist_items FORCE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.city_test_wishlist_items FROM PUBLIC, anonymous, authenticated;

CREATE FUNCTION marketplace.list_my_city_test_wishlist(p_expected_actor uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, marketplace, pg_temp AS $$
DECLARE
  buyer_id uuid;
  actor_id uuid := marketplace.current_auth_user_id();
BEGIN
  IF NOT marketplace.commercial_payment_mode_matches_database('test')
      OR actor_id IS NULL OR actor_id IS DISTINCT FROM p_expected_actor THEN
    RAISE EXCEPTION 'city_test_wishlist_buyer_required' USING ERRCODE = '42501';
  END IF;

  SELECT cp.id INTO buyer_id
  FROM marketplace.customer_profiles cp
  WHERE cp.user_id = actor_id AND EXISTS (
    SELECT 1 FROM marketplace.city_commercial_actor_activations a
    WHERE a.customer_profile_id = cp.id AND a.role = 'BUYER'
      AND marketplace.city_commercial_actor_activation_is_current(a.id)
  );
  IF NOT FOUND THEN
    RAISE EXCEPTION 'city_test_wishlist_buyer_required' USING ERRCODE = '42501';
  END IF;

  -- A saved SKU stays removable when its public catalogue reference is withdrawn.
  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object(
      'item_id', item.product_sku_id,
      'sku_code', visible.sku_code,
      'product_name', visible.product_name
    ) ORDER BY item.saved_at DESC, item.product_sku_id)
    FROM marketplace.city_test_wishlist_items item
    LEFT JOIN LATERAL (
      SELECT sku.sku_code, sku.product_name
      FROM marketplace.product_skus sku
      WHERE sku.id = item.product_sku_id AND EXISTS (
        SELECT 1 FROM marketplace.seller_listings listing
        JOIN marketplace.city_commercial_offer_scopes scope ON scope.listing_id = listing.id
        WHERE listing.product_sku_id = sku.id AND scope.mode = 'test' AND scope.sales_enabled
          AND scope.revoked_at IS NULL AND scope.valid_until > statement_timestamp()
          AND marketplace.city_commercial_offer_scope_is_current(scope.id, false)
      )
    ) visible ON true
    WHERE item.customer_profile_id = buyer_id
  ), '[]'::jsonb);
END
$$;

CREATE FUNCTION marketplace.set_my_city_test_wishlist(
  p_expected_actor uuid, p_sku uuid, p_saved boolean, p_offer_scope uuid DEFAULT NULL
)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, marketplace, pg_temp AS $$
DECLARE
  buyer_id uuid;
  sku_id uuid;
  actor_id uuid := marketplace.current_auth_user_id();
BEGIN
  IF NOT marketplace.commercial_payment_mode_matches_database('test')
      OR actor_id IS NULL OR actor_id IS DISTINCT FROM p_expected_actor THEN
    RAISE EXCEPTION 'city_test_wishlist_buyer_required' USING ERRCODE = '42501';
  END IF;
  IF p_saved IS NULL OR p_saved IS DISTINCT FROM (p_offer_scope IS NOT NULL)
      OR (NOT p_saved AND p_sku IS NULL) THEN
    RAISE EXCEPTION 'city_test_wishlist_intent_required' USING ERRCODE = '22023';
  END IF;

  -- Serialize writes for the owner's list, including the first saved SKU.
  SELECT id INTO buyer_id FROM marketplace.customer_profiles WHERE user_id = actor_id FOR UPDATE;
  IF NOT FOUND OR marketplace.lock_city_commercial_buyer_current(buyer_id) IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'city_test_wishlist_buyer_required' USING ERRCODE = '42501';
  END IF;

  IF NOT p_saved THEN
    DELETE FROM marketplace.city_test_wishlist_items
    WHERE customer_profile_id = buyer_id AND product_sku_id = p_sku;
    RETURN false;
  END IF;

  -- Resolve the public offer reference server-side. Never require an internal SKU ID to save.
  SELECT listing.product_sku_id INTO sku_id
  FROM marketplace.city_commercial_offer_scopes scope
  JOIN marketplace.seller_listings listing ON listing.id = scope.listing_id
  WHERE scope.id = p_offer_scope AND scope.mode = 'test' AND scope.sales_enabled;
  IF NOT FOUND OR (p_sku IS NOT NULL AND p_sku IS DISTINCT FROM sku_id)
      OR marketplace.city_commercial_offer_scope_is_current(p_offer_scope, false) IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'city_test_wishlist_reference_unavailable' USING ERRCODE = '42501';
  END IF;

  IF EXISTS (
    SELECT 1 FROM marketplace.city_test_wishlist_items
    WHERE customer_profile_id = buyer_id AND product_sku_id = sku_id
  ) THEN
    RETURN true;
  END IF;
  IF (SELECT count(*) FROM marketplace.city_test_wishlist_items WHERE customer_profile_id = buyer_id) >= 50 THEN
    RAISE EXCEPTION 'city_test_wishlist_limit' USING ERRCODE = '54000';
  END IF;

  INSERT INTO marketplace.city_test_wishlist_items(customer_profile_id, product_sku_id)
  VALUES (buyer_id, sku_id);
  RETURN true;
END
$$;

REVOKE ALL ON FUNCTION marketplace.list_my_city_test_wishlist(uuid),
  marketplace.set_my_city_test_wishlist(uuid, uuid, boolean, uuid)
  FROM PUBLIC, anonymous, authenticated;
COMMIT;
