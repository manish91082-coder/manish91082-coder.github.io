-- The existing pilot PIN route resolves its own reviewed mapping, never a client-supplied SKU.
BEGIN;
DO $$
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'city_stock_interest_requires_disposable_database' USING ERRCODE='42501';
  END IF;
END;
$$;

CREATE FUNCTION marketplace.read_my_city_stock_interest_for_pin(p_pincode text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_now timestamptz := statement_timestamp();
  v_handoff uuid;
  v_choice jsonb;
  v_result jsonb := '[]'::jsonb;
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' OR NOT EXISTS (
    SELECT 1 FROM marketplace.customer_profiles buyer
      JOIN marketplace.franchise_p0_buyer_terms terms ON terms.customer_profile_id=buyer.id
     WHERE buyer.user_id=v_actor
  ) THEN
    RAISE EXCEPTION 'city_stock_interest_customer_required' USING ERRCODE='42501';
  END IF;
  IF p_pincode IS NULL OR p_pincode !~ '^[1-9][0-9]{5}$' THEN
    RAISE EXCEPTION 'city_stock_interest_review_required' USING ERRCODE='22023';
  END IF;
  FOR v_handoff IN
    SELECT scope.city_handoff_id FROM marketplace.pilot_pickup_scopes scope
     WHERE scope.pincode=p_pincode AND scope.journey='CITY' AND scope.enabled
       AND scope.starts_at<=v_now AND scope.ends_at>v_now
    UNION
    SELECT latest.handoff_id FROM (
      SELECT DISTINCT ON (link.handoff_id) link.handoff_id,consent.consent_state
        FROM marketplace.city_stock_interest_consents link
        JOIN marketplace.consent_records consent ON consent.id=link.consent_id
       WHERE link.pincode=p_pincode AND consent.user_id=v_actor AND consent.purpose='CITY_STOCK_ARRIVAL'
       ORDER BY link.handoff_id,consent.recorded_at DESC,consent.id DESC
    ) latest WHERE latest.consent_state='GRANTED'
  LOOP
    BEGIN
      v_choice := marketplace.review_my_city_stock_interest(p_pincode,v_handoff);
    EXCEPTION WHEN insufficient_privilege THEN
      CONTINUE;
    END;
    IF (v_choice->>'following')::boolean OR (v_choice->>'can_follow')::boolean THEN
      SELECT v_result || jsonb_build_array(v_choice || jsonb_build_object('product_name',handoff.sku_snapshot->>'product_name'))
        INTO v_result FROM marketplace.franchise_reviewed_listing_handoffs handoff WHERE handoff.id=v_handoff;
    END IF;
  END LOOP;
  RETURN jsonb_build_object('actor_id',v_actor,'pincode',p_pincode,'choices',v_result);
END;
$$;
REVOKE ALL ON FUNCTION marketplace.read_my_city_stock_interest_for_pin(text) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.read_my_city_stock_interest_for_pin(text) TO authenticated;
COMMIT;
