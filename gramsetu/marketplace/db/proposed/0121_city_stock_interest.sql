-- Disposable only. Record a buyer's interest in a reviewed City SKU and PIN.
BEGIN;
DO $$
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'city_stock_interest_requires_disposable_database' USING ERRCODE='42501';
  END IF;
END;
$$;

CREATE TABLE marketplace.city_stock_interest_consents (
  consent_id uuid PRIMARY KEY REFERENCES marketplace.consent_records(id),
  handoff_id uuid NOT NULL REFERENCES marketplace.franchise_reviewed_listing_handoffs(id),
  pincode text NOT NULL CHECK (pincode ~ '^[1-9][0-9]{5}$')
);
CREATE INDEX city_stock_interest_scope_idx ON marketplace.city_stock_interest_consents(handoff_id,pincode);
ALTER TABLE marketplace.city_stock_interest_consents ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.city_stock_interest_consents FROM PUBLIC,anonymous,authenticated;
CREATE TRIGGER city_stock_interest_consents_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.city_stock_interest_consents
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();

CREATE FUNCTION marketplace.review_my_city_stock_interest(
  p_pincode text,p_handoff_id uuid,p_follow boolean DEFAULT NULL,
  p_notice_version text DEFAULT NULL,p_expected_actor uuid DEFAULT NULL,p_expected_revision uuid DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_notice constant text := 'GRAMSETU-CITY-STOCK-INTEREST-1.0';
  v_consent marketplace.consent_records;
  v_handoff marketplace.franchise_reviewed_listing_handoffs;
  v_eligible boolean := false;
  v_following boolean;
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' OR v_actor IS NULL THEN
    RAISE EXCEPTION 'city_stock_interest_customer_required' USING ERRCODE='42501';
  END IF;
  IF p_pincode IS NULL OR p_pincode !~ '^[1-9][0-9]{5}$' OR p_handoff_id IS NULL
     OR (p_follow IS NULL AND (p_notice_version IS NOT NULL OR p_expected_actor IS NOT NULL OR p_expected_revision IS NOT NULL))
     OR (p_follow IS NOT NULL AND p_notice_version IS DISTINCT FROM v_notice) THEN
    RAISE EXCEPTION 'city_stock_interest_review_required' USING ERRCODE='22023';
  END IF;
  IF p_follow IS NOT NULL AND p_expected_actor IS DISTINCT FROM v_actor THEN
    RAISE EXCEPTION 'city_stock_interest_customer_changed' USING ERRCODE='42501';
  END IF;

  -- Serialize against other reviews by this same enrolled buyer.
  PERFORM 1 FROM marketplace.customer_profiles buyer
    JOIN marketplace.franchise_p0_buyer_terms terms ON terms.customer_profile_id=buyer.id
   WHERE buyer.user_id=v_actor FOR UPDATE OF buyer;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'city_stock_interest_customer_required' USING ERRCODE='42501';
  END IF;
  SELECT consent.* INTO v_consent
    FROM marketplace.city_stock_interest_consents scope
    JOIN marketplace.consent_records consent ON consent.id=scope.consent_id
   WHERE scope.handoff_id=p_handoff_id AND scope.pincode=p_pincode AND consent.user_id=v_actor
     AND consent.purpose='CITY_STOCK_ARRIVAL'
   ORDER BY consent.recorded_at DESC,consent.id DESC LIMIT 1;

  -- This is the exact reviewed PIN/site relation. A catalogue label or forecast cannot supply it.
  PERFORM 1 FROM marketplace.pilot_pickup_scopes scope
   WHERE scope.pincode=p_pincode AND scope.journey='CITY' AND scope.city_handoff_id=p_handoff_id
     AND scope.enabled AND scope.starts_at<=statement_timestamp() AND scope.ends_at>statement_timestamp()
   FOR SHARE;
  IF FOUND THEN
    BEGIN
      v_handoff := marketplace.current_franchise_reviewed_listing(p_handoff_id);
      SELECT EXISTS (
        SELECT 1 FROM marketplace.seller_listings listing
        JOIN marketplace.origin_claims origin ON origin.id=listing.origin_claim_id
        JOIN marketplace.producer_sites source ON source.id=origin.producer_site_id
        JOIN marketplace.franchise_sandbox_pickup_terms terms ON terms.listing_id=listing.id
        JOIN marketplace.partner_pickup_site_approvals pickup ON pickup.id=terms.pickup_approval_id
        JOIN marketplace.inventory_locations site ON site.id=pickup.pickup_location_id
       WHERE listing.id=v_handoff.listing_id AND listing.listing_status='PUBLISHED'
         AND listing.published_at<=statement_timestamp() AND origin.claim_status='VERIFIED'
         AND source.site_status='VERIFIED' AND terms.enabled AND pickup.id=v_handoff.pickup_approval_id
         AND pickup.approval_status='VERIFIED' AND site.id=v_handoff.pickup_site_id AND site.location_status='ACTIVE'
         FOR SHARE OF listing,origin,source,terms,pickup,site
      ) INTO v_eligible;
    EXCEPTION WHEN object_not_in_prerequisite_state THEN
      v_eligible := false;
    END;
  END IF;
  IF (NOT v_eligible AND v_consent.id IS NULL) OR (p_follow IS TRUE AND NOT v_eligible) THEN
    RAISE EXCEPTION 'city_stock_interest_scope_unavailable' USING ERRCODE='42501';
  END IF;
  v_following := coalesce(v_consent.consent_state='GRANTED' AND v_consent.notice_version=v_notice,false);
  IF p_follow IS NOT NULL THEN
    IF p_expected_revision IS DISTINCT FROM v_consent.id THEN
      RAISE EXCEPTION 'city_stock_interest_review_changed' USING ERRCODE='55000';
    END IF;
    IF p_follow IS DISTINCT FROM v_following THEN
      INSERT INTO marketplace.consent_records(user_id,purpose,notice_version,consent_state,recorded_at)
      VALUES (v_actor,'CITY_STOCK_ARRIVAL',v_notice,CASE WHEN p_follow THEN 'GRANTED' ELSE 'WITHDRAWN' END,
        greatest(clock_timestamp(),v_consent.recorded_at + interval '1 microsecond'))
      RETURNING * INTO v_consent;
      INSERT INTO marketplace.city_stock_interest_consents(consent_id,handoff_id,pincode)
      VALUES (v_consent.id,p_handoff_id,p_pincode);
      v_following := p_follow;
    END IF;
  END IF;
  RETURN jsonb_build_object('actor_id',v_actor,'handoff_id',p_handoff_id,'pincode',p_pincode,
    'notice_version',v_notice,'revision',v_consent.id,'following',v_following,'can_follow',v_eligible);
END;
$$;
REVOKE ALL ON FUNCTION marketplace.review_my_city_stock_interest(text,uuid,boolean,text,uuid,uuid)
  FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.review_my_city_stock_interest(text,uuid,boolean,text,uuid,uuid)
  TO authenticated;
COMMIT;
