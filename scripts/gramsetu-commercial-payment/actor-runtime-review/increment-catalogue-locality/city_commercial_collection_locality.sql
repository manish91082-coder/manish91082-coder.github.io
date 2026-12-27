-- Additive, default-closed collection review. Apply only after 0203 and the
-- reviewed 0221/0224 guest catalogue runtime. No evidence or privileges seeded.
BEGIN;

CREATE TABLE marketplace.city_commercial_origin_locality_reviews (
 origin_claim_id uuid NOT NULL REFERENCES marketplace.origin_claims(id),
 producer_site_id uuid NOT NULL REFERENCES marketplace.producer_sites(id),
 product_sku_id uuid NOT NULL REFERENCES marketplace.product_skus(id),
 activity_claim text NOT NULL CHECK (activity_claim IN ('GROWN','HARVESTED','MADE','PROCESSED','PACKED','ASSEMBLED')),
 state text NOT NULL,
 district text NOT NULL,
 locality text NOT NULL,
 gram_panchayat text,
 block_or_tehsil text,
 pincode text,
 jurisdiction text NOT NULL CHECK (jurisdiction IN ('RURAL','MUNICIPAL','UNKNOWN')),
 authority_reference text NOT NULL CHECK (length(btrim(authority_reference)) BETWEEN 1 AND 250),
 evidence_sha256 text NOT NULL CHECK (evidence_sha256 ~ '^[a-f0-9]{64}$'),
 verifier_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 approver_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 reviewed_at timestamptz NOT NULL,
 valid_until timestamptz NOT NULL,
 revoked_at timestamptz,
 PRIMARY KEY (origin_claim_id, reviewed_at),
 CHECK (verifier_id <> approver_id),
 CHECK (isfinite(reviewed_at) AND isfinite(valid_until) AND valid_until > reviewed_at),
 CHECK (revoked_at IS NULL OR (isfinite(revoked_at) AND revoked_at >= reviewed_at))
);
ALTER TABLE marketplace.city_commercial_origin_locality_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_commercial_origin_locality_reviews FORCE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.city_commercial_origin_locality_reviews FROM PUBLIC,anonymous,authenticated,gs_public_collection_rpc;
CREATE TRIGGER origin_locality_review_history
 BEFORE UPDATE OR DELETE ON marketplace.city_commercial_origin_locality_reviews
 FOR EACH ROW EXECUTE FUNCTION marketplace.restrict_city_commercial_origin_supply_update();
CREATE TRIGGER origin_locality_review_no_truncate
 BEFORE TRUNCATE ON marketplace.city_commercial_origin_locality_reviews
 FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();

-- The latest determination wins even if revoked, expired or superseding Rural
-- with Unknown. No previous review may silently take its place.
CREATE FUNCTION marketplace.city_commercial_origin_is_reviewed_rural(p_claim uuid)
RETURNS boolean LANGUAGE sql VOLATILE SET search_path=pg_catalog,marketplace,pg_temp AS $$
 SELECT EXISTS (
  SELECT 1
  FROM (
   SELECT r.* FROM marketplace.city_commercial_origin_locality_reviews r
   WHERE r.origin_claim_id=p_claim ORDER BY r.reviewed_at DESC LIMIT 1
  ) review
  JOIN marketplace.origin_claims claim ON claim.id=review.origin_claim_id
   AND claim.producer_site_id=review.producer_site_id
   AND claim.product_sku_id=review.product_sku_id
   AND claim.activity_claim=review.activity_claim
  JOIN marketplace.producer_sites site ON site.id=review.producer_site_id
  JOIN marketplace.platform_roles verifier ON verifier.user_id=review.verifier_id
   AND verifier.platform_role='VERIFIER' AND verifier.revoked_at IS NULL AND verifier.granted_at<=review.reviewed_at
  JOIN marketplace.platform_roles approver ON approver.user_id=review.approver_id
   AND approver.platform_role='OPERATIONS_ADMIN' AND approver.revoked_at IS NULL AND approver.granted_at<=review.reviewed_at
  WHERE review.jurisdiction='RURAL' AND review.revoked_at IS NULL
   AND review.reviewed_at<=clock_timestamp() AND review.valid_until>clock_timestamp()
   AND site.site_status='VERIFIED'
   AND claim.claim_status='VERIFIED' AND review.activity_claim=ANY(site.activity_types)
   AND (site.state,site.district,site.village,site.gram_panchayat,site.block_or_tehsil,site.pincode)
    IS NOT DISTINCT FROM (review.state,review.district,review.locality,review.gram_panchayat,review.block_or_tehsil,review.pincode)
   AND (claim.state,claim.district,claim.village)=(site.state,site.district,site.village)
 )
$$;
REVOKE ALL ON FUNCTION marketplace.city_commercial_origin_is_reviewed_rural(uuid) FROM PUBLIC,anonymous,authenticated,gs_public_collection_rpc;

-- Use the existing offer in each eligible collection. A placement never
-- creates an additional offer, listing, stock lot or reservation path.
CREATE FUNCTION marketplace.city_commercial_collection_includes(p_collection text,p_category text,p_claim uuid)
RETURNS boolean LANGUAGE sql VOLATILE SET search_path=pg_catalog,marketplace,pg_temp AS $$
 SELECT CASE p_collection
  WHEN 'ALL' THEN CASE WHEN p_category IN ('VILLAGE_NONFOOD','VILLAGE_FOOD','VILLAGE_COW_BASED')
   THEN marketplace.city_commercial_origin_is_reviewed_rural(p_claim) ELSE true END
  WHEN 'VILLAGE_ORIGIN' THEN p_category IN ('VILLAGE_NONFOOD','VILLAGE_FOOD','VILLAGE_COW_BASED','MP_ART_HANDLOOM')
   AND marketplace.city_commercial_origin_is_reviewed_rural(p_claim)
  WHEN 'VILLAGE_COW_BASED' THEN p_category='VILLAGE_COW_BASED' AND marketplace.city_commercial_origin_is_reviewed_rural(p_claim)
  WHEN 'MP_LOCAL_FOOD' THEN p_category='MP_FOOD_SPECIALTY'
  WHEN 'MP_ART_HANDLOOM' THEN p_category='MP_ART_HANDLOOM'
  ELSE false
 END
$$;
REVOKE ALL ON FUNCTION marketplace.city_commercial_collection_includes(text,text,uuid) FROM PUBLIC,anonymous,authenticated,gs_public_collection_rpc;

CREATE OR REPLACE FUNCTION marketplace.list_city_commercial_pickup_collection_offers(p_pin text,p_collection text,p_mode text,p_limit integer DEFAULT 12)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE entry record; public_card jsonb; rows jsonb:='[]'::jsonb; scanned integer:=0; limited boolean:=false;
BEGIN
 IF p_pin IS NULL OR p_pin!~'^[1-9][0-9]{5}$' OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 20
 OR p_collection IS NULL OR p_collection NOT IN ('ALL','VILLAGE_ORIGIN','MP_LOCAL_FOOD','MP_ART_HANDLOOM')
 OR p_mode IS NULL OR p_mode NOT IN ('test','live')
 THEN RAISE EXCEPTION 'commercial_collection_pin_mode_limit_required' USING ERRCODE='22023'; END IF;
 FOR entry IN SELECT sc.id,sc.revision,sc.mode,sc.sale_model,sc.category_class,sc.unit_price_minor,sc.tax_per_unit_minor,sc.pickup_fee_minor,sc.max_quantity,
  s.product_name,s.sku_code,s.net_quantity,s.quantity_unit,o.public_name,seller_origin.district,seller_origin.village,seller_origin.activity_claim,loc.location_name,seller_origin.id AS private_origin_id
 FROM marketplace.city_commercial_offer_scopes sc JOIN marketplace.seller_listings listing ON listing.id=sc.listing_id
 JOIN marketplace.product_skus s ON s.id=listing.product_sku_id JOIN marketplace.organisations o ON o.id=listing.organisation_id
 JOIN marketplace.origin_claims seller_origin ON seller_origin.id=listing.origin_claim_id
 JOIN marketplace.partner_pickup_site_approvals a ON a.id=sc.pickup_approval_id JOIN marketplace.inventory_locations loc ON loc.id=a.pickup_location_id
 WHERE sc.pincode=p_pin AND sc.mode=p_mode AND sc.sales_enabled AND sc.revoked_at IS NULL AND sc.valid_until>clock_timestamp()
 AND (p_collection='ALL'
 OR (p_collection='VILLAGE_ORIGIN' AND sc.category_class IN ('VILLAGE_NONFOOD','VILLAGE_FOOD','VILLAGE_COW_BASED','MP_ART_HANDLOOM'))
 OR (p_collection='MP_LOCAL_FOOD' AND sc.category_class='MP_FOOD_SPECIALTY')
 OR (p_collection='MP_ART_HANDLOOM' AND sc.category_class='MP_ART_HANDLOOM')
 OR (p_collection='VILLAGE_COW_BASED' AND sc.category_class='VILLAGE_COW_BASED'))
 ORDER BY sc.category_class,s.product_name,sc.id LIMIT 81
 LOOP
  IF scanned>=80 OR jsonb_array_length(rows)>=p_limit THEN limited:=true; EXIT; END IF;
  scanned:=scanned+1;
  IF marketplace.city_commercial_collection_includes(p_collection,entry.category_class,entry.private_origin_id)
   AND marketplace.city_commercial_offer_scope_is_current(entry.id,true) THEN
   public_card:=to_jsonb(entry)-'private_origin_id';
   rows:=rows||jsonb_build_array(public_card);
  END IF;
 END LOOP;
 RETURN jsonb_build_object('offers',rows,'limited',limited);
END $$;

CREATE OR REPLACE FUNCTION marketplace.list_city_commercial_pickup_collection_page(
 p_pin text,p_collection text,p_mode text,p_search text DEFAULT '',p_origin text DEFAULT 'ANY',p_cursor text DEFAULT NULL,p_limit integer DEFAULT 12)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE e record; public_card jsonb; rows jsonb:='[]'::jsonb; q text; tokens text[]; scanned integer:=0; more boolean:=false;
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
  sku.product_name,sku.sku_code,sku.net_quantity,sku.quantity_unit,seller.public_name,origin.district,origin.village,origin.activity_claim,loc.location_name,origin.id AS private_origin_id
 FROM marketplace.city_commercial_offer_scopes sc JOIN marketplace.seller_listings listing ON listing.id=sc.listing_id
 JOIN marketplace.product_skus sku ON sku.id=listing.product_sku_id JOIN marketplace.organisations seller ON seller.id=listing.organisation_id
 JOIN marketplace.origin_claims origin ON origin.id=listing.origin_claim_id
 JOIN marketplace.partner_pickup_site_approvals a ON a.id=sc.pickup_approval_id JOIN marketplace.inventory_locations loc ON loc.id=a.pickup_location_id
 WHERE sc.pincode=p_pin AND sc.mode=p_mode AND sc.sales_enabled AND sc.revoked_at IS NULL AND sc.valid_until>clock_timestamp()
 AND (p_mode<>'live' OR sc.category_class IN('VILLAGE_NONFOOD','MP_ART_HANDLOOM'))
 AND (after_id IS NULL OR (sc.category_class,sc.id)>(after_category,after_id))
 AND (p_collection='ALL'
 OR (p_collection='VILLAGE_ORIGIN' AND sc.category_class IN ('VILLAGE_NONFOOD','VILLAGE_FOOD','VILLAGE_COW_BASED','MP_ART_HANDLOOM'))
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
  IF marketplace.city_commercial_collection_includes(p_collection,e.category_class,e.private_origin_id)
   AND marketplace.city_commercial_offer_scope_is_current(e.id,true) THEN
   public_card:=to_jsonb(e)-'private_origin_id';
   rows:=rows||jsonb_build_array(public_card);
  END IF;
 END LOOP;
 IF more AND last_scanned IS NOT NULL THEN next_token:=marketplace.city_commercial_collection_cursor(p_pin,p_collection,p_mode,q,p_origin,last_scanned); END IF;
 RETURN jsonb_build_object('offers',rows,'limited',more,'next_cursor',next_token);
END $$;

COMMIT;
