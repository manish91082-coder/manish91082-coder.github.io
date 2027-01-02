-- Decision 51: upcoming document dates for the seller's own independent offers.
-- Advisory read only. Checkout remains the authority for sale eligibility.
BEGIN;
CREATE FUNCTION marketplace.list_my_city_seller_compliance_expiries(p_limit integer DEFAULT 20)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE
 actor uuid:=marketplace.current_auth_user_id();
 now_at timestamptz:=statement_timestamp();
 today date:=(now_at AT TIME ZONE 'Asia/Kolkata')::date;
 mode_now text:=CASE WHEN current_database()~'^gramsetu_stock_test_[0-9a-f]{12}$' THEN 'test' ELSE 'live' END;
 result jsonb;
BEGIN
 IF actor IS NULL THEN RAISE EXCEPTION 'city_seller_compliance_scope_required' USING ERRCODE='42501'; END IF;
 IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 20 THEN RAISE EXCEPTION 'invalid_city_seller_compliance_limit' USING ERRCODE='22023'; END IF;

 WITH relevant_scopes AS (
  SELECT listing.organisation_id,listing.product_sku_id,scope.required_compliance_types,scope.required_accepted_types
  FROM marketplace.city_commercial_offer_scopes scope
  JOIN marketplace.seller_listings listing ON listing.id=scope.listing_id
  WHERE scope.sale_model='INDEPENDENT_SELLER_ONLINE' AND scope.mode=mode_now
    AND scope.sales_enabled AND scope.revoked_at IS NULL AND scope.approved_at<=now_at AND scope.valid_until>now_at
    AND EXISTS (
     SELECT 1 FROM marketplace.organisation_members member
     JOIN marketplace.city_commercial_actor_activations activation
       ON activation.organisation_id=member.organisation_id AND activation.role='SELLER'
     WHERE member.organisation_id=listing.organisation_id AND member.user_id=actor AND member.membership_status='ACTIVE'
       AND member.member_role IN ('OWNER','ADMIN','SELLER_OPERATOR')
       AND marketplace.city_commercial_actor_activation_is_current(activation.id)
    )
 ), dates AS (
  SELECT scope.organisation_id,scope.product_sku_id,required.kind,max(record.valid_until) AS valid_until
  FROM relevant_scopes scope
  CROSS JOIN LATERAL unnest(scope.required_compliance_types) AS required(kind)
  JOIN marketplace.product_compliance_records record ON record.organisation_id=scope.organisation_id
   AND record.product_sku_id=scope.product_sku_id AND record.compliance_type=required.kind
  WHERE record.review_status IN ('ACCEPTED','NOT_APPLICABLE_REVIEWED')
    AND (record.valid_from IS NULL OR record.valid_from<=today)
    AND (record.valid_until IS NULL OR record.valid_until>=today)
    AND (required.kind<>ALL(scope.required_accepted_types)
      OR (record.review_status='ACCEPTED' AND nullif(btrim(record.licence_or_certificate_hash),'') IS NOT NULL))
  GROUP BY scope.organisation_id,scope.product_sku_id,scope.required_accepted_types,required.kind
  HAVING bool_and(record.valid_until IS NOT NULL) AND isfinite(max(record.valid_until))
 ), earliest_per_requirement AS (
  SELECT organisation_id,product_sku_id,kind,min(valid_until) AS valid_until
  FROM dates GROUP BY organisation_id,product_sku_id,kind
 ), upcoming AS (
  SELECT sku.sku_code,sku.product_name,seller.public_name AS seller_name,expiry.kind AS compliance_type,expiry.valid_until
  FROM earliest_per_requirement expiry
  JOIN marketplace.product_skus sku ON sku.id=expiry.product_sku_id
  JOIN marketplace.organisations seller ON seller.id=expiry.organisation_id
  ORDER BY expiry.valid_until,sku.sku_code,expiry.kind,expiry.organisation_id
  LIMIT p_limit
 )
 SELECT coalesce(jsonb_agg(to_jsonb(upcoming) ORDER BY valid_until,sku_code,compliance_type,seller_name),'[]'::jsonb)
 INTO result FROM upcoming;
 RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION marketplace.list_my_city_seller_compliance_expiries(integer) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.list_my_city_seller_compliance_expiries(integer) TO authenticated;
COMMIT;
