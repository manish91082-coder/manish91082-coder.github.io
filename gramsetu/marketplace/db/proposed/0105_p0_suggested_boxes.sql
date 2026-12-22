-- Reviewed single-SKU starter boxes for the disposable city pickup pilot.
BEGIN;
DO $$
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'suggested_boxes_requires_disposable_database' USING ERRCODE='42501';
  END IF;
END;
$$;

CREATE TABLE marketplace.franchise_p0_box_candidates (
  pincode text NOT NULL,
  journey text GENERATED ALWAYS AS ('CITY'::text) STORED,
  position smallint NOT NULL CHECK (position BETWEEN 1 AND 8),
  handoff_id uuid NOT NULL REFERENCES marketplace.franchise_reviewed_listing_handoffs(id),
  independent_brand_reviewed boolean NOT NULL DEFAULT false,
  local_speciality_reviewed boolean NOT NULL DEFAULT false,
  safety_label text NOT NULL CHECK (length(btrim(safety_label)) BETWEEN 1 AND 220),
  PRIMARY KEY (pincode,position),
  UNIQUE (pincode,handoff_id),
  FOREIGN KEY (pincode,journey) REFERENCES marketplace.pilot_pickup_scopes(pincode,journey)
);
ALTER TABLE marketplace.franchise_p0_box_candidates ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.franchise_p0_box_candidates FROM PUBLIC,anonymous,authenticated;

CREATE FUNCTION marketplace.list_my_franchise_p0_boxes(p_pincode text,p_quantity integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp SET TimeZone='UTC' AS $$
DECLARE
  v_scope marketplace.pilot_pickup_scopes;
  v_candidate marketplace.franchise_p0_box_candidates;
  v_anchor marketplace.franchise_reviewed_listing_handoffs;
  v_review marketplace.franchise_reviewed_listing_handoffs;
  v_quote jsonb;
  v_choice jsonb;
  v_price_until timestamptz;
  v_now timestamptz := statement_timestamp();
  v_candidates jsonb := '[]'::jsonb;
  v_boxes jsonb := '[]'::jsonb;
  v_chosen_skus text[] := '{}';
  v_kind text;
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' OR marketplace.read_my_franchise_p0_buyer() IS NULL THEN
    RAISE EXCEPTION 'suggested_boxes_buyer_required' USING ERRCODE='42501';
  END IF;
  IF p_quantity IS NULL OR p_quantity NOT BETWEEN 1 AND 99 THEN
    RAISE EXCEPTION 'suggested_boxes_invalid_quantity' USING ERRCODE='22023';
  END IF;
  IF (marketplace.check_pilot_pickup_availability(p_pincode)->>'city_pickup')::boolean THEN
    SELECT * INTO STRICT v_scope FROM marketplace.pilot_pickup_scopes WHERE pincode=p_pincode AND journey='CITY';
    IF NOT v_scope.enabled OR NOT (v_scope.starts_at<=v_now AND v_scope.ends_at>v_now) THEN
      RETURN jsonb_build_object('pincode',p_pincode,'quantity',p_quantity,'boxes',v_boxes);
    END IF;
    BEGIN
      v_anchor := marketplace.current_franchise_reviewed_listing(v_scope.city_handoff_id);
    EXCEPTION WHEN object_not_in_prerequisite_state THEN
      RETURN jsonb_build_object('pincode',p_pincode,'quantity',p_quantity,'boxes',v_boxes);
    END;
    FOR v_candidate IN SELECT * FROM marketplace.franchise_p0_box_candidates
      WHERE pincode=p_pincode AND independent_brand_reviewed ORDER BY position
    LOOP
      BEGIN
        v_review := marketplace.current_franchise_reviewed_listing(v_candidate.handoff_id);
        IF v_review.pickup_site_id<>v_anchor.pickup_site_id OR
           v_review.specification_snapshot->>'reviewed_status' IS DISTINCT FROM 'APPROVED' OR
           coalesce((v_review.sku_snapshot->>'net_quantity')::numeric,0)<=0 OR
           coalesce(btrim(v_review.sku_snapshot->>'quantity_unit'),'')='' THEN CONTINUE; END IF;
        SELECT quote INTO v_quote
          FROM jsonb_array_elements(marketplace.list_my_reviewed_franchise_pickups(v_review.id,p_quantity)) q(quote)
          WHERE (quote->>'closes_at')::timestamptz>v_now
            AND ((quote->>'opens_at')::timestamptz AT TIME ZONE 'Asia/Kolkata')::date=(v_now AT TIME ZONE 'Asia/Kolkata')::date
          ORDER BY (quote->>'opens_at')::timestamptz,quote->>'pickup_slot_id' LIMIT 1;
        IF v_quote IS NULL THEN CONTINUE; END IF;
        SELECT price_valid_until INTO v_price_until FROM marketplace.seller_listings WHERE id=v_review.listing_id;
        v_candidates := v_candidates || jsonb_build_array(jsonb_build_object(
          'handoff_id',v_review.id,'sku_code',v_quote->'sku_code','product_name',v_quote->'product_name',
          'brand_review','INDEPENDENT_REVIEWED','seller_name',v_quote->'seller_name',
          'origin_activity',v_quote->'origin_activity','origin_village',v_quote->'origin_village',
          'origin_district',v_quote->'origin_district',
          'materials',nullif(btrim(v_review.specification_snapshot->>'ingredients_or_materials'),''),
          'pack_size',v_review.sku_snapshot->'net_quantity','pack_unit',v_review.sku_snapshot->'quantity_unit',
          'safety_label',v_candidate.safety_label,'allergens',v_review.specification_snapshot->'allergens',
          'total',v_quote->'grand_total','pickup_site',v_quote->'pickup_site_name','slot_id',v_quote->'pickup_slot_id',
          'opens_at',(v_quote->>'opens_at')::timestamptz,'closes_at',(v_quote->>'closes_at')::timestamptz,
          'expires_at',least((v_quote->>'closes_at')::timestamptz,v_scope.ends_at,v_price_until),
          'local_speciality',v_candidate.local_speciality_reviewed));
      EXCEPTION WHEN object_not_in_prerequisite_state THEN
        CONTINUE;
      END;
    END LOOP;
  END IF;

  FOREACH v_kind IN ARRAY ARRAY['BUDGET','LOCAL','EARLY'] LOOP
    SELECT box INTO v_choice FROM jsonb_array_elements(v_candidates) AS candidates(box)
     WHERE NOT (box->>'sku_code'=ANY(v_chosen_skus)) AND (v_kind<>'LOCAL' OR (box->>'local_speciality')::boolean)
     ORDER BY CASE WHEN v_kind='BUDGET' THEN (box->>'total')::numeric END,
       (box->>'opens_at')::timestamptz,(box->>'total')::numeric,box->>'handoff_id' LIMIT 1;
    IF FOUND THEN
      v_chosen_skus := array_append(v_chosen_skus,v_choice->>'sku_code');
      v_boxes := v_boxes || jsonb_build_array((v_choice-'local_speciality') || jsonb_build_object('kind',v_kind));
    END IF;
  END LOOP;
  RETURN jsonb_build_object('pincode',p_pincode,'quantity',p_quantity,'boxes',v_boxes);
END;
$$;

REVOKE ALL ON FUNCTION marketplace.list_my_franchise_p0_boxes(text,integer) FROM PUBLIC,anonymous;
GRANT EXECUTE ON FUNCTION marketplace.list_my_franchise_p0_boxes(text,integer) TO authenticated;
COMMIT;
