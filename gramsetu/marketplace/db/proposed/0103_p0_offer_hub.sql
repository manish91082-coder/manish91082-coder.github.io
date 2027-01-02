-- Read-only, buyer-scoped offer discovery on the disposable city pickup fixture.
BEGIN;
DO $$
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'p0_offer_hub_requires_disposable_database' USING ERRCODE='42501';
  END IF;
END;
$$;

CREATE FUNCTION marketplace.list_my_franchise_p0_offer_hub(p_pincode text,p_quantity integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE
  v_scope marketplace.pilot_pickup_scopes;
  v_options jsonb;
  v_offers jsonb := '[]'::jsonb;
  v_now timestamptz := statement_timestamp();
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'p0_offer_hub_requires_disposable_database' USING ERRCODE='42501';
  END IF;
  IF marketplace.read_my_franchise_p0_buyer() IS NULL THEN
    RAISE EXCEPTION 'franchise_p0_terms_required' USING ERRCODE='42501';
  END IF;
  IF p_quantity IS NULL OR p_quantity<1 THEN
    RAISE EXCEPTION 'franchise_sandbox_quantity_required' USING ERRCODE='22023';
  END IF;

  IF (marketplace.check_pilot_pickup_availability(p_pincode)->>'city_pickup')::boolean THEN
    SELECT * INTO v_scope FROM marketplace.pilot_pickup_scopes
      WHERE pincode=p_pincode AND journey='CITY' AND enabled AND starts_at<=v_now AND ends_at>v_now;
    IF FOUND THEN
      BEGIN
        v_options := marketplace.list_my_reviewed_franchise_pickups(v_scope.city_handoff_id,p_quantity);
        WITH matching AS (
          SELECT DISTINCT ON (offer->>'id') offer, option AS quote,
            least((offer->>'valid_until')::timestamptz,((option->>'closes_at')||'Z')::timestamptz,v_scope.ends_at) AS expires
          FROM jsonb_array_elements(v_options) AS options(option)
          CROSS JOIN LATERAL jsonb_array_elements(marketplace.review_my_franchise_p0_offers(
            v_scope.city_handoff_id,(option->>'pickup_slot_id')::uuid,p_quantity,option
          )->'offers') AS eligible(offer)
          WHERE ((option->>'opens_at')||'Z')::timestamptz<=v_now AND ((option->>'closes_at')||'Z')::timestamptz>v_now
            AND (((option->>'opens_at')||'Z')::timestamptz AT TIME ZONE 'Asia/Kolkata')::date =
                (v_now AT TIME ZONE 'Asia/Kolkata')::date
          ORDER BY offer->>'id', option->>'opens_at', option->>'pickup_slot_id'
        )
        SELECT coalesce(jsonb_agg(jsonb_build_object(
          'title',offer->'title','product_name',quote->'product_name','pickup_site',quote->'pickup_site_name',
          'minimum_quantity',offer->'minimum_quantity','discount_minor',offer->'discount_minor',
          'payable_minor',offer->'payable_minor','visible_until',expires
        ) ORDER BY (offer->>'minimum_quantity')::integer, (offer->>'discount_minor')::bigint DESC, offer->>'id'),'[]'::jsonb)
        INTO v_offers FROM matching;
      EXCEPTION WHEN object_not_in_prerequisite_state THEN
        -- The live quote can disappear between reading available pickup slots and reviewing offers.
        v_offers := '[]'::jsonb;
      END;
    END IF;
  END IF;

  RETURN jsonb_build_object('pincode',p_pincode,'quantity',p_quantity,'currency','INR','offers',v_offers);
END;
$$;

REVOKE ALL ON FUNCTION marketplace.list_my_franchise_p0_offer_hub(text,integer) FROM PUBLIC,anonymous;
GRANT EXECUTE ON FUNCTION marketplace.list_my_franchise_p0_offer_hub(text,integer) TO authenticated;
COMMIT;
