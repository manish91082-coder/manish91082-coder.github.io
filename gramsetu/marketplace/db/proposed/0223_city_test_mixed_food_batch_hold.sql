-- Decision 92: use the canonical recall state when two food variants cannot
-- be told apart. Existing custody/title propagation also fences descendants.
BEGIN;
CREATE TABLE marketplace.city_test_mixed_food_batch_holds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid NOT NULL REFERENCES neon_auth."user"(id),
  request_id uuid NOT NULL,
  lot_ids uuid[] NOT NULL CHECK (cardinality(lot_ids)>=2),
  review_evidence_sha256 text NOT NULL CHECK (review_evidence_sha256~'^[a-f0-9]{64}$'),
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE(actor_id,request_id)
);
ALTER TABLE marketplace.city_test_mixed_food_batch_holds ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_test_mixed_food_batch_holds FORCE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.city_test_mixed_food_batch_holds FROM PUBLIC,anonymous,authenticated;
CREATE TRIGGER city_test_mixed_food_batch_hold_history
 BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.city_test_mixed_food_batch_holds
 FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();

CREATE FUNCTION marketplace.hold_city_test_mixed_food_batches(
  p_request uuid,p_lots uuid[],p_review_evidence_sha256 text,p_confirmed boolean
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE
  v_actor uuid:=marketplace.current_auth_user_id();
  v_lots uuid[];
  v_count integer;
  v_skus integer;
  v_groups integer;
  v_hold marketplace.city_test_mixed_food_batch_holds;
BEGIN
  IF v_actor IS NULL OR current_database()!~'^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'city_test_mixed_food_ops_required' USING ERRCODE='42501';
  END IF;
  PERFORM 1 FROM marketplace.platform_roles
    WHERE user_id=v_actor AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'city_test_mixed_food_ops_required' USING ERRCODE='42501';
  END IF;
  SELECT array_agg(DISTINCT lot_id ORDER BY lot_id) INTO v_lots FROM unnest(p_lots) AS ids(lot_id);
  IF p_request IS NULL OR p_confirmed IS DISTINCT FROM true OR p_review_evidence_sha256 IS NULL
    OR p_review_evidence_sha256!~'^[a-f0-9]{64}$' OR coalesce(cardinality(v_lots),0)<2
    OR array_position(v_lots,NULL) IS NOT NULL OR cardinality(v_lots)<>cardinality(p_lots) THEN
    RAISE EXCEPTION 'city_test_mixed_food_review_required' USING ERRCODE='22023';
  END IF;

  -- The same rows are locked by stock reservation and custody transitions.
  PERFORM 1 FROM marketplace.inventory_lots WHERE id=ANY(v_lots) ORDER BY id FOR UPDATE;
  SELECT * INTO v_hold FROM marketplace.city_test_mixed_food_batch_holds
    WHERE actor_id=v_actor AND request_id=p_request;
  IF FOUND THEN
    IF (v_hold.lot_ids,v_hold.review_evidence_sha256) IS DISTINCT FROM (v_lots,p_review_evidence_sha256) THEN
      RAISE EXCEPTION 'city_test_mixed_food_review_conflicting_replay' USING ERRCODE='22023';
    END IF;
    RETURN v_hold.id;
  END IF;

  SELECT count(*),count(DISTINCT sku.id),
    count(DISTINCT (lot.organisation_id,lot.inventory_location_id,sku.catalogue_family_id))
  INTO v_count,v_skus,v_groups
  FROM marketplace.inventory_lots lot
  JOIN marketplace.product_skus sku ON sku.id=lot.product_sku_id
  WHERE lot.id=ANY(v_lots) AND sku.category_code='FOOD';
  IF v_count<>cardinality(v_lots) OR v_skus<2 OR v_groups<>1 THEN
    RAISE EXCEPTION 'city_test_mixed_food_scope_required' USING ERRCODE='42501';
  END IF;
  INSERT INTO marketplace.city_test_mixed_food_batch_holds(actor_id,request_id,lot_ids,review_evidence_sha256)
    VALUES(v_actor,p_request,v_lots,p_review_evidence_sha256) RETURNING * INTO v_hold;
  UPDATE marketplace.inventory_lots SET lot_status='RECALLED'
    WHERE id=ANY(v_lots) AND lot_status<>'RECALLED';
  RETURN v_hold.id;
END;
$$;
REVOKE ALL ON FUNCTION marketplace.hold_city_test_mixed_food_batches(uuid,uuid[],text,boolean)
  FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.hold_city_test_mixed_food_batches(uuid,uuid[],text,boolean)
  TO authenticated;
COMMIT;
