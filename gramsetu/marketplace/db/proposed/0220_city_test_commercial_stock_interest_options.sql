-- Decision 72: private PIN-scoped option discovery and previous consent readback.
BEGIN;
CREATE FUNCTION marketplace.list_my_city_test_commercial_stock_interest(
  p_pin text,p_after uuid DEFAULT NULL,p_limit integer DEFAULT 12
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE
  v_actor uuid:=marketplace.current_auth_user_id();
  v_customer uuid;
  v_buyer_current boolean;
  v_candidate record;
  v_choice jsonb;
  v_choices jsonb:='[]'::jsonb;
  v_scanned integer:=0;
  v_after uuid;
  v_more boolean:=false;
BEGIN
  IF current_database()!~'^gramsetu_stock_test_[0-9a-f]{12}$' OR v_actor IS NULL THEN
    RAISE EXCEPTION 'city_test_commercial_stock_interest_buyer_required' USING ERRCODE='42501';
  END IF;
  IF p_pin IS NULL OR p_pin!~'^[1-9][0-9]{5}$' OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 20 THEN
    RAISE EXCEPTION 'city_test_commercial_stock_interest_page_required' USING ERRCODE='22023';
  END IF;
  -- Use the same buyer lock as the consent write, even for a historical withdrawal.
  SELECT id INTO v_customer FROM marketplace.customer_profiles WHERE user_id=v_actor FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'city_test_commercial_stock_interest_buyer_required' USING ERRCODE='42501';
  END IF;
  v_buyer_current:=marketplace.lock_city_commercial_buyer_current(v_customer) IS TRUE;

  FOR v_candidate IN
    WITH latest_own AS (
      SELECT DISTINCT ON (link.offer_scope_id) link.offer_scope_id,c.consent_state,c.notice_version
      FROM marketplace.city_test_commercial_stock_interest link
      JOIN marketplace.consent_records c ON c.id=link.consent_id
      JOIN marketplace.city_commercial_offer_scopes s ON s.id=link.offer_scope_id AND s.pincode=p_pin
      WHERE c.user_id=v_actor AND c.purpose='CITY_TEST_COMMERCIAL_STOCK_INTEREST'
      ORDER BY link.offer_scope_id,c.recorded_at DESC,c.id DESC
    )
    SELECT s.id,sku.product_name,loc.location_name
    FROM marketplace.city_commercial_offer_scopes s
    JOIN marketplace.seller_listings listing ON listing.id=s.listing_id
    JOIN marketplace.product_skus sku ON sku.id=listing.product_sku_id
    JOIN marketplace.partner_pickup_site_approvals pickup ON pickup.id=s.pickup_approval_id
    JOIN marketplace.inventory_locations loc ON loc.id=pickup.pickup_location_id
    LEFT JOIN latest_own own ON own.offer_scope_id=s.id
    WHERE s.mode='test' AND s.pincode=p_pin AND (p_after IS NULL OR s.id>p_after)
      AND (
        (v_buyer_current AND s.sales_enabled AND s.revoked_at IS NULL AND s.valid_until>statement_timestamp())
        OR (own.consent_state='GRANTED' AND own.notice_version='GRAMSETU-CITY-TEST-COMMERCIAL-STOCK-INTEREST-1.0')
      )
    ORDER BY s.id LIMIT p_limit+1
  LOOP
    IF v_scanned=p_limit THEN v_more:=true; EXIT; END IF;
    v_after:=v_candidate.id;
    v_scanned:=v_scanned+1;
    BEGIN
      v_choice:=marketplace.review_my_city_test_commercial_stock_interest(v_candidate.id);
    EXCEPTION WHEN insufficient_privilege THEN
      CONTINUE;
    END;
    IF (v_choice->>'following')::boolean OR (v_choice->>'can_follow')::boolean THEN
      v_choices:=v_choices||jsonb_build_array(v_choice||jsonb_build_object(
        'product_name',v_candidate.product_name,'pickup_site_name',v_candidate.location_name));
    END IF;
  END LOOP;

  RETURN jsonb_build_object('actor_id',v_actor,'pincode',p_pin,'choices',v_choices,
                            'next_after',CASE WHEN v_more THEN v_after ELSE NULL END);
END;
$$;
REVOKE ALL ON FUNCTION marketplace.list_my_city_test_commercial_stock_interest(text,uuid,integer)
  FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.list_my_city_test_commercial_stock_interest(text,uuid,integer)
  TO authenticated;
COMMIT;
