-- Decision 35: independent reviewed pack-label notices for controlled City TEST.
-- The product specification's legacy allergens array is not a label decision.
-- No client write, food launch admission, stock hold or checkout authorization.
BEGIN;

CREATE TABLE marketplace.city_food_pack_label_reviews (
 offer_scope_id uuid PRIMARY KEY REFERENCES marketplace.city_commercial_offer_scopes(id),
 product_sku_id uuid NOT NULL REFERENCES marketplace.product_skus(id),
 sku_code text NOT NULL,
 net_quantity numeric(12,3) NOT NULL CHECK(net_quantity>0 AND net_quantity<>'NaN'::numeric),
 quantity_unit text NOT NULL,
 specification_updated_at timestamptz NOT NULL CHECK(isfinite(specification_updated_at)),
 present_hi text CHECK(present_hi IS NULL OR (char_length(btrim(present_hi)) BETWEEN 1 AND 500 AND present_hi !~ '[[:cntrl:]]')),
 may_contact_hi text CHECK(may_contact_hi IS NULL OR (char_length(btrim(may_contact_hi)) BETWEEN 1 AND 500 AND may_contact_hi !~ '[[:cntrl:]]')),
 source_label_sha256 text NOT NULL CHECK(source_label_sha256~'^[a-f0-9]{64}$'),
 verified_by uuid NOT NULL REFERENCES neon_auth."user"(id),
 approved_by uuid NOT NULL REFERENCES neon_auth."user"(id),
 verified_at timestamptz NOT NULL CHECK(isfinite(verified_at)),
 approved_at timestamptz NOT NULL CHECK(isfinite(approved_at)),
 valid_until timestamptz NOT NULL CHECK(isfinite(valid_until)),
 revoked_at timestamptz,
 CHECK(present_hi IS NOT NULL OR may_contact_hi IS NOT NULL),
 CHECK(verified_by<>approved_by AND verified_at<=approved_at AND approved_at<valid_until),
 CHECK(revoked_at IS NULL OR revoked_at>=approved_at)
);
ALTER TABLE marketplace.city_food_pack_label_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_food_pack_label_reviews FORCE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.city_food_pack_label_reviews FROM PUBLIC,anonymous,authenticated;

CREATE FUNCTION marketplace.guard_city_food_pack_label_review() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
BEGIN
 IF TG_OP='INSERT' THEN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' OR NOT EXISTS (
   SELECT 1 FROM marketplace.city_commercial_offer_scopes scope
   JOIN marketplace.seller_listings listing ON listing.id=scope.listing_id AND listing.product_sku_id=NEW.product_sku_id
   JOIN marketplace.product_skus sku ON sku.id=listing.product_sku_id AND sku.category_code='FOOD'
    AND (sku.sku_code,sku.net_quantity,sku.quantity_unit)=(NEW.sku_code,NEW.net_quantity,NEW.quantity_unit)
   JOIN marketplace.product_specifications spec ON spec.product_sku_id=sku.id
    AND spec.reviewed_status='APPROVED' AND spec.updated_at=NEW.specification_updated_at
   WHERE scope.id=NEW.offer_scope_id AND scope.mode='test' AND scope.category_class IN ('VILLAGE_FOOD','MP_FOOD_SPECIALTY')
  ) THEN RAISE EXCEPTION 'city_food_pack_label_pack_mismatch' USING ERRCODE='23514'; END IF;
  RETURN NEW;
 END IF;
 IF TG_OP<>'UPDATE' OR OLD.revoked_at IS NOT NULL OR NEW.revoked_at IS NULL
  OR (to_jsonb(OLD)-'revoked_at') IS DISTINCT FROM (to_jsonb(NEW)-'revoked_at') THEN
  RAISE EXCEPTION 'city_food_pack_label_review_immutable' USING ERRCODE='55000';
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER city_food_pack_label_review_history BEFORE INSERT OR UPDATE OR DELETE ON marketplace.city_food_pack_label_reviews
 FOR EACH ROW EXECUTE FUNCTION marketplace.guard_city_food_pack_label_review();
CREATE TRIGGER city_food_pack_label_review_no_truncate BEFORE TRUNCATE ON marketplace.city_food_pack_label_reviews
 FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();
REVOKE ALL ON FUNCTION marketplace.guard_city_food_pack_label_review() FROM PUBLIC,anonymous,authenticated;

CREATE FUNCTION marketplace.read_city_food_pack_label(p_scope uuid,p_revision bigint)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE
 label record;
 unknown jsonb:=jsonb_build_object('status','UNKNOWN','present_hi',NULL,'may_contact_hi',NULL);
BEGIN
 IF p_scope IS NULL OR p_revision IS NULL OR p_revision<1 THEN
  RAISE EXCEPTION 'city_food_pack_label_scope_required' USING ERRCODE='22023';
 END IF;
 IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' OR NOT EXISTS (
  SELECT 1 FROM marketplace.city_commercial_offer_scopes scope
  WHERE scope.id=p_scope AND scope.revision=p_revision AND scope.mode='test'
    AND scope.category_class IN ('VILLAGE_FOOD','MP_FOOD_SPECIALTY')
 ) OR NOT marketplace.city_commercial_offer_scope_is_current(p_scope,true) THEN RETURN unknown; END IF;

 SELECT review.present_hi,review.may_contact_hi INTO label
 FROM marketplace.city_food_pack_label_reviews review
 JOIN marketplace.city_commercial_offer_scopes scope ON scope.id=review.offer_scope_id
 JOIN marketplace.seller_listings listing ON listing.id=scope.listing_id AND listing.product_sku_id=review.product_sku_id
 JOIN marketplace.product_skus sku ON sku.id=review.product_sku_id AND sku.category_code='FOOD'
  AND sku.sku_code=review.sku_code AND sku.net_quantity=review.net_quantity AND sku.quantity_unit=review.quantity_unit
 JOIN marketplace.product_specifications spec ON spec.product_sku_id=sku.id
  AND spec.reviewed_status='APPROVED' AND spec.updated_at=review.specification_updated_at
 JOIN marketplace.platform_roles verifier ON verifier.user_id=review.verified_by
  AND verifier.platform_role='VERIFIER' AND verifier.revoked_at IS NULL AND verifier.granted_at<=review.verified_at
 JOIN marketplace.platform_roles approver ON approver.user_id=review.approved_by
  AND approver.platform_role='OPERATIONS_ADMIN' AND approver.revoked_at IS NULL AND approver.granted_at<=review.approved_at
 WHERE review.offer_scope_id=p_scope AND review.revoked_at IS NULL
  AND review.approved_at<=statement_timestamp() AND review.valid_until>statement_timestamp()
 FOR SHARE OF review,sku,spec,verifier,approver;
 IF NOT FOUND THEN RETURN unknown; END IF;
 RETURN jsonb_build_object('status','REVIEWED_NOTICE','present_hi',label.present_hi,'may_contact_hi',label.may_contact_hi);
END;
$$;
REVOKE ALL ON FUNCTION marketplace.read_city_food_pack_label(uuid,bigint) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.read_city_food_pack_label(uuid,bigint) TO anonymous,authenticated;
COMMIT;
