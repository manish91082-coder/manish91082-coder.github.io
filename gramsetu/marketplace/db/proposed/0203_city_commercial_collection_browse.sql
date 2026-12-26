-- Category-aware pickup browse; legacy two-argument API unchanged.
BEGIN;
CREATE FUNCTION marketplace.list_city_commercial_pickup_collection_offers(p_pin text,p_collection text,p_mode text,p_limit integer DEFAULT 12)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE entry record; rows jsonb:='[]'::jsonb; scanned integer:=0; limited boolean:=false;
BEGIN
 IF p_pin IS NULL OR p_pin!~'^[1-9][0-9]{5}$' OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 20
 OR p_collection IS NULL OR p_collection NOT IN ('ALL','VILLAGE_ORIGIN','MP_LOCAL_FOOD','MP_ART_HANDLOOM')
 OR p_mode IS NULL OR p_mode NOT IN ('test','live')
 THEN RAISE EXCEPTION 'commercial_collection_pin_mode_limit_required' USING ERRCODE='22023'; END IF;
 FOR entry IN SELECT sc.id,sc.revision,sc.mode,sc.sale_model,sc.category_class,sc.unit_price_minor,sc.tax_per_unit_minor,sc.pickup_fee_minor,sc.max_quantity,
  s.product_name,s.sku_code,s.net_quantity,s.quantity_unit,o.public_name,seller_origin.district,seller_origin.village,seller_origin.activity_claim,loc.location_name
 FROM marketplace.city_commercial_offer_scopes sc JOIN marketplace.seller_listings listing ON listing.id=sc.listing_id
 JOIN marketplace.product_skus s ON s.id=listing.product_sku_id JOIN marketplace.organisations o ON o.id=listing.organisation_id
 JOIN marketplace.origin_claims seller_origin ON seller_origin.id=listing.origin_claim_id
 JOIN marketplace.partner_pickup_site_approvals a ON a.id=sc.pickup_approval_id JOIN marketplace.inventory_locations loc ON loc.id=a.pickup_location_id
 WHERE sc.pincode=p_pin AND sc.mode=p_mode AND sc.sales_enabled AND sc.revoked_at IS NULL AND sc.valid_until>clock_timestamp()
 AND (p_collection='ALL' OR (p_collection='VILLAGE_ORIGIN' AND sc.category_class IN ('VILLAGE_NONFOOD','VILLAGE_FOOD','VILLAGE_COW_BASED'))
 OR (p_collection='MP_LOCAL_FOOD' AND sc.category_class='MP_FOOD_SPECIALTY') OR (p_collection='MP_ART_HANDLOOM' AND sc.category_class='MP_ART_HANDLOOM'))
 ORDER BY sc.category_class,s.product_name,sc.id LIMIT 81
 LOOP
  IF scanned>=80 OR jsonb_array_length(rows)>=p_limit THEN limited:=true; EXIT; END IF;
  scanned:=scanned+1;
  IF marketplace.city_commercial_offer_scope_is_current(entry.id,true) THEN rows:=rows||jsonb_build_array(to_jsonb(entry)); END IF;
 END LOOP;
 RETURN jsonb_build_object('offers',rows,'limited',limited);
END $$;
REVOKE ALL ON FUNCTION marketplace.list_city_commercial_pickup_collection_offers(text,text,text,integer) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.list_city_commercial_pickup_collection_offers(text,text,text,integer) TO anonymous,authenticated;
COMMIT;
