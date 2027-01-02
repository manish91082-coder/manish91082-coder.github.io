-- Bounded keyset browse. No legacy API change, no order/stock/role mutation.
-- The cursor is a context-bound opaque position, not identity or authority.
BEGIN;
CREATE FUNCTION marketplace.city_commercial_collection_cursor(p_pin text,p_collection text,p_mode text,p_query text,p_origin text,p_scope uuid)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT encode(sha256(convert_to(jsonb_build_array('gramsetu-commercial-collection-v1',p_pin,p_collection,p_mode,p_query,p_origin,p_scope::text)::text,'UTF8')),'hex')
$$;
CREATE FUNCTION marketplace.list_city_commercial_pickup_collection_page(
 p_pin text,p_collection text,p_mode text,p_search text DEFAULT '',p_origin text DEFAULT 'ANY',p_cursor text DEFAULT NULL,p_limit integer DEFAULT 12)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE e record; rows jsonb:='[]'::jsonb; q text; tokens text[]; scanned integer:=0; more boolean:=false;
 after_category text; after_id uuid; last_scanned uuid; next_token text;
BEGIN
 IF p_pin IS NULL OR p_pin!~'^[1-9][0-9]{5}$' OR p_collection IS NULL OR p_collection NOT IN('ALL','VILLAGE_ORIGIN','MP_LOCAL_FOOD','MP_ART_HANDLOOM','VILLAGE_COW_BASED')
 OR p_mode IS NULL OR p_mode NOT IN('test','live') OR p_origin IS NULL OR p_origin NOT IN('ANY','GROWN','MADE_OR_PROCESSED','PACKED')
 OR (p_origin<>'ANY' AND p_collection NOT IN('VILLAGE_ORIGIN','VILLAGE_COW_BASED'))
 OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 20 OR p_search IS NULL OR length(p_search)>120
 OR p_search~'[[:cntrl:]]' OR (p_cursor IS NOT NULL AND p_cursor!~'^[0-9a-f]{64}$') THEN
 RAISE EXCEPTION 'commercial_collection_page_arguments_required' USING ERRCODE='22023'; END IF;
 q:=lower(regexp_replace(btrim(normalize(p_search,NFKC)),'[[:space:]]+',' ','g'));
 tokens:=CASE WHEN q='' THEN ARRAY[]::text[] ELSE string_to_array(q,' ') END;
 IF cardinality(tokens)>8 OR length(q)>120 THEN RAISE EXCEPTION 'commercial_collection_search_too_long' USING ERRCODE='22023'; END IF;
 -- Exact DB mode, never fall back from LIVE to TEST, never nearby PIN stock.
 IF NOT marketplace.commercial_payment_mode_matches_database(p_mode) OR (p_mode='live' AND p_collection IN('MP_LOCAL_FOOD','VILLAGE_COW_BASED')) THEN
 RETURN jsonb_build_object('offers',rows,'limited',false,'next_cursor',NULL); END IF;
 IF p_cursor IS NOT NULL THEN
  -- Historical immutable scope remains resolvable after revocation. No raw
  -- last-ineligible ID/name returned; hash binds exact PIN/mode/query/filter.
  SELECT sc.category_class,sc.id INTO after_category,after_id
  FROM marketplace.city_commercial_offer_scopes sc
  WHERE sc.pincode=p_pin AND sc.mode=p_mode
  AND marketplace.city_commercial_collection_cursor(p_pin,p_collection,p_mode,q,p_origin,sc.id)=p_cursor;
  IF NOT FOUND THEN RAISE EXCEPTION 'commercial_collection_cursor_restart_required' USING ERRCODE='22023'; END IF;
 END IF;
 FOR e IN SELECT sc.id,sc.revision,sc.mode,sc.sale_model,sc.category_class,sc.unit_price_minor,sc.tax_per_unit_minor,sc.pickup_fee_minor,sc.max_quantity,
  sku.product_name,sku.sku_code,sku.net_quantity,sku.quantity_unit,seller.public_name,origin.district,origin.village,origin.activity_claim,loc.location_name
 FROM marketplace.city_commercial_offer_scopes sc JOIN marketplace.seller_listings listing ON listing.id=sc.listing_id
 JOIN marketplace.product_skus sku ON sku.id=listing.product_sku_id JOIN marketplace.organisations seller ON seller.id=listing.organisation_id
 JOIN marketplace.origin_claims origin ON origin.id=listing.origin_claim_id
 JOIN marketplace.partner_pickup_site_approvals a ON a.id=sc.pickup_approval_id JOIN marketplace.inventory_locations loc ON loc.id=a.pickup_location_id
 WHERE sc.pincode=p_pin AND sc.mode=p_mode AND sc.sales_enabled AND sc.revoked_at IS NULL AND sc.valid_until>clock_timestamp()
 AND (p_mode<>'live' OR sc.category_class IN('VILLAGE_NONFOOD','MP_ART_HANDLOOM'))
 AND (after_id IS NULL OR (sc.category_class,sc.id)>(after_category,after_id))
 AND (p_collection='ALL' OR (p_collection='VILLAGE_ORIGIN' AND sc.category_class IN('VILLAGE_NONFOOD','VILLAGE_FOOD','VILLAGE_COW_BASED'))
 OR (p_collection='MP_LOCAL_FOOD' AND sc.category_class='MP_FOOD_SPECIALTY')
 OR (p_collection='MP_ART_HANDLOOM' AND sc.category_class='MP_ART_HANDLOOM')
 OR (p_collection='VILLAGE_COW_BASED' AND sc.category_class='VILLAGE_COW_BASED'))
 -- No inference of cow source from keyword, generic biogas, ART name or an
 -- AI/example picture: require exact reviewed scope class and family group.
 AND (sc.category_class<>'VILLAGE_COW_BASED' OR lower(btrim(coalesce(sku.category_group,''))) IN('gobar','gomutra','panchagavya'))
 -- No conflating harvested with grown, assembled with made, or packed with
 -- manufacture. Existing canonical current gate verifies exact origin claim.
 AND (p_origin='ANY' OR (p_origin='GROWN' AND origin.activity_claim='GROWN')
 OR (p_origin='MADE_OR_PROCESSED' AND origin.activity_claim IN('MADE','PROCESSED'))
 OR (p_origin='PACKED' AND origin.activity_claim='PACKED'))
 AND NOT EXISTS(SELECT 1 FROM unnest(tokens) t(token) WHERE strpos(lower(normalize(concat_ws(' ',sku.product_name,sku.sku_code,seller.public_name,origin.district,origin.village),NFKC)),t.token)=0)
 ORDER BY sc.category_class,sc.id LIMIT 81
 LOOP
  IF scanned>=80 OR jsonb_array_length(rows)>=p_limit THEN more:=true; EXIT; END IF;
  scanned:=scanned+1; last_scanned:=e.id;
  -- Only a current orderable offer is returned. Invalid candidates are skipped
  -- even if they matched category/search. No stock quantity/PII manufactured.
  IF marketplace.city_commercial_offer_scope_is_current(e.id,true) THEN rows:=rows||jsonb_build_array(to_jsonb(e)); END IF;
 END LOOP;
 IF more AND last_scanned IS NOT NULL THEN next_token:=marketplace.city_commercial_collection_cursor(p_pin,p_collection,p_mode,q,p_origin,last_scanned); END IF;
 RETURN jsonb_build_object('offers',rows,'limited',more,'next_cursor',next_token);
END $$;
REVOKE ALL ON FUNCTION marketplace.city_commercial_collection_cursor(text,text,text,text,text,uuid),marketplace.list_city_commercial_pickup_collection_page(text,text,text,text,text,text,integer) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.list_city_commercial_pickup_collection_page(text,text,text,text,text,text,integer) TO anonymous,authenticated;
COMMIT;
