-- Decision 72: explicit, private City TEST stock-interest records. No dispatch.
BEGIN;
CREATE TABLE marketplace.city_test_commercial_stock_interest (
  consent_id uuid PRIMARY KEY REFERENCES marketplace.consent_records(id),
  offer_scope_id uuid NOT NULL REFERENCES marketplace.city_commercial_offer_scopes(id)
);
CREATE INDEX city_test_commercial_stock_interest_scope_idx
  ON marketplace.city_test_commercial_stock_interest(offer_scope_id);
ALTER TABLE marketplace.city_test_commercial_stock_interest ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_test_commercial_stock_interest FORCE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.city_test_commercial_stock_interest FROM PUBLIC,anonymous,authenticated;
CREATE TRIGGER city_test_commercial_stock_interest_immutable
  BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.city_test_commercial_stock_interest
  FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();

CREATE FUNCTION marketplace.review_my_city_test_commercial_stock_interest(
  p_scope uuid,p_follow boolean DEFAULT NULL,p_notice_version text DEFAULT NULL,
  p_expected_actor uuid DEFAULT NULL,p_expected_revision uuid DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE
  v_actor uuid:=marketplace.current_auth_user_id();
  v_notice constant text:='GRAMSETU-CITY-TEST-COMMERCIAL-STOCK-INTEREST-1.0';
  v_purpose constant text:='CITY_TEST_COMMERCIAL_STOCK_INTEREST';
  v_customer uuid;
  v_buyer_current boolean;
  v_scope marketplace.city_commercial_offer_scopes;
  v_consent marketplace.consent_records;
  v_reviewed boolean:=false;
  v_available boolean:=false;
  v_following boolean;
  v_can_follow boolean;
BEGIN
  IF current_database()!~'^gramsetu_stock_test_[0-9a-f]{12}$' OR v_actor IS NULL THEN
    RAISE EXCEPTION 'city_test_commercial_stock_interest_buyer_required' USING ERRCODE='42501';
  END IF;
  IF p_scope IS NULL
    OR (p_follow IS NULL AND (p_notice_version IS NOT NULL OR p_expected_actor IS NOT NULL OR p_expected_revision IS NOT NULL))
    OR (p_follow IS NOT NULL AND p_notice_version IS DISTINCT FROM v_notice) THEN
    RAISE EXCEPTION 'city_test_commercial_stock_interest_review_required' USING ERRCODE='22023';
  END IF;
  IF p_follow IS NOT NULL AND p_expected_actor IS DISTINCT FROM v_actor THEN
    RAISE EXCEPTION 'city_test_commercial_stock_interest_actor_changed' USING ERRCODE='42501';
  END IF;

  -- Serialize preference changes, including the first grant, for this buyer.
  SELECT id INTO v_customer FROM marketplace.customer_profiles WHERE user_id=v_actor FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'city_test_commercial_stock_interest_buyer_required' USING ERRCODE='42501';
  END IF;
  SELECT c.* INTO v_consent FROM marketplace.city_test_commercial_stock_interest link
  JOIN marketplace.consent_records c ON c.id=link.consent_id
  WHERE link.offer_scope_id=p_scope AND c.user_id=v_actor AND c.purpose=v_purpose
  ORDER BY c.recorded_at DESC,c.id DESC LIMIT 1;

  v_buyer_current:=marketplace.lock_city_commercial_buyer_current(v_customer) IS TRUE;
  SELECT * INTO v_scope FROM marketplace.city_commercial_offer_scopes WHERE id=p_scope AND mode='test' FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'city_test_commercial_stock_interest_scope_unavailable' USING ERRCODE='42501';
  END IF;
  IF v_scope.sales_enabled AND v_buyer_current THEN
    v_reviewed:=marketplace.city_commercial_offer_scope_is_current(p_scope,false) IS TRUE;
    IF v_reviewed THEN
      v_available:=marketplace.city_commercial_offer_scope_is_current(p_scope,true) IS TRUE;
    END IF;
  END IF;
  v_can_follow:=v_reviewed AND NOT v_available;
  IF (NOT v_reviewed AND v_consent.id IS NULL) OR (p_follow IS TRUE AND NOT v_can_follow) THEN
    RAISE EXCEPTION 'city_test_commercial_stock_interest_scope_unavailable' USING ERRCODE='42501';
  END IF;

  v_following:=coalesce(v_consent.notice_version=v_notice AND v_consent.consent_state='GRANTED',false);
  IF p_follow IS NOT NULL THEN
    IF p_expected_revision IS DISTINCT FROM v_consent.id THEN
      RAISE EXCEPTION 'city_test_commercial_stock_interest_review_changed' USING ERRCODE='55000';
    END IF;
    IF p_follow IS DISTINCT FROM v_following THEN
      INSERT INTO marketplace.consent_records(user_id,purpose,notice_version,consent_state,recorded_at)
      VALUES (v_actor,v_purpose,v_notice,CASE WHEN p_follow THEN 'GRANTED' ELSE 'WITHDRAWN' END,
              greatest(clock_timestamp(),v_consent.recorded_at+interval '1 microsecond'))
      RETURNING * INTO v_consent;
      INSERT INTO marketplace.city_test_commercial_stock_interest(consent_id,offer_scope_id)
      VALUES (v_consent.id,p_scope);
      v_following:=p_follow;
    END IF;
  END IF;

  RETURN jsonb_build_object('actor_id',v_actor,'offer_scope_id',p_scope,'pincode',v_scope.pincode,
    'notice_version',v_notice,'revision',v_consent.id,'following',v_following,
    'can_follow',v_can_follow,'available_for_sale',v_available);
END;
$$;
REVOKE ALL ON FUNCTION marketplace.review_my_city_test_commercial_stock_interest(uuid,boolean,text,uuid,uuid)
  FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.review_my_city_test_commercial_stock_interest(uuid,boolean,text,uuid,uuid)
  TO authenticated;
COMMIT;
