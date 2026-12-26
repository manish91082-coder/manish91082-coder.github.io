-- Decision #101 read-only responsibility projection for an adjudicated
-- synthetic centre receipt. No customer deduction or financial posting.
BEGIN;

CREATE TABLE marketplace.city_test_pickup_return_cost_reviews (
  return_id uuid PRIMARY KEY REFERENCES marketplace.city_commercial_return_receipt_attestations(return_id),
  supplier_id uuid NOT NULL REFERENCES marketplace.organisations(id),
  verifier_id uuid NOT NULL REFERENCES neon_auth."user"(id),
  ops_id uuid NOT NULL REFERENCES neon_auth."user"(id),
  finding text NOT NULL CHECK(finding IN ('CHANGE_OF_MIND','SUPPLIER_CONFIRMED','UNRESOLVED')),
  receipt_sha256 text NOT NULL CHECK(receipt_sha256 ~ '^[0-9a-f]{64}$'),
  finding_sha256 text NOT NULL CHECK(finding_sha256 ~ '^[0-9a-f]{64}$'),
  cost_sha256 text CHECK(cost_sha256 ~ '^[0-9a-f]{64}$'),
  cost_minor bigint CHECK(cost_minor BETWEEN 0 AND 999999999999),
  approved_at timestamptz NOT NULL CHECK(isfinite(approved_at)),
  expires_at timestamptz NOT NULL CHECK(isfinite(expires_at)),
  revoked_at timestamptz CHECK(revoked_at IS NULL OR revoked_at>=approved_at),
  CHECK (verifier_id<>ops_id AND receipt_sha256<>finding_sha256 AND approved_at<expires_at),
  CHECK (
    (finding='UNRESOLVED' AND cost_sha256 IS NULL AND cost_minor IS NULL)
    OR (finding<>'UNRESOLVED' AND cost_sha256 IS NOT NULL AND cost_minor IS NOT NULL
        AND cost_sha256 NOT IN (receipt_sha256,finding_sha256))
  )
);
ALTER TABLE marketplace.city_test_pickup_return_cost_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.city_test_pickup_return_cost_reviews FROM PUBLIC,anonymous,authenticated;
CREATE FUNCTION marketplace.guard_city_test_pickup_return_cost_review()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
  IF OLD.revoked_at IS NOT NULL OR NEW.revoked_at IS NULL
     OR (to_jsonb(OLD)-'revoked_at') IS DISTINCT FROM (to_jsonb(NEW)-'revoked_at') THEN
    RAISE EXCEPTION 'city_test_pickup_return_cost_review_immutable' USING ERRCODE='55000';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION marketplace.guard_city_test_pickup_return_cost_review() FROM PUBLIC,anonymous,authenticated;
CREATE TRIGGER city_test_pickup_return_cost_review_update BEFORE UPDATE
  ON marketplace.city_test_pickup_return_cost_reviews FOR EACH ROW
  EXECUTE FUNCTION marketplace.guard_city_test_pickup_return_cost_review();
CREATE TRIGGER city_test_pickup_return_cost_review_removal BEFORE DELETE OR TRUNCATE
  ON marketplace.city_test_pickup_return_cost_reviews FOR EACH STATEMENT
  EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();


CREATE FUNCTION marketplace.read_my_city_test_pickup_return_cost(p_return uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE
  actor uuid := marketplace.current_auth_user_id();
  v record;
  party text := 'HOLD';
BEGIN
  IF NOT marketplace.commercial_payment_mode_matches_database('test') OR actor IS NULL THEN
    RAISE EXCEPTION 'city_test_return_cost_unavailable' USING ERRCODE='42501';
  END IF;
  SELECT review.finding,review.cost_minor,req.reason_code,receipt.physical_condition
    INTO v
    FROM marketplace.city_test_pickup_return_cost_reviews review
    JOIN marketplace.city_commercial_return_requests req ON req.return_id=review.return_id
    JOIN marketplace.city_commercial_return_policies policy ON policy.id=req.policy_id AND policy.return_collection_fee_minor=0
    JOIN marketplace.city_commercial_return_receipt_attestations receipt ON receipt.return_id=req.return_id
    JOIN marketplace.city_commercial_return_reviews original_review ON original_review.return_id=req.return_id
    JOIN marketplace.returns ret ON ret.id=req.return_id
    JOIN marketplace.city_commercial_checkout_orders co ON co.order_id=ret.order_id AND co.mode='test'
    JOIN marketplace.orders o ON o.id=co.order_id AND o.seller_organisation_id=co.seller_organisation_id AND o.currency='INR'
    JOIN marketplace.inventory_locations loc ON loc.id=co.pickup_location_id
    WHERE review.return_id=p_return AND review.ops_id=actor AND review.supplier_id=co.seller_organisation_id
      AND review.receipt_sha256=receipt.evidence_sha256
      AND review.approved_at<=clock_timestamp() AND review.expires_at>clock_timestamp() AND review.revoked_at IS NULL
      AND req.actor_user_id NOT IN (review.ops_id,review.verifier_id)
      AND receipt.receiver_user_id NOT IN (review.ops_id,review.verifier_id)
      AND original_review.reviewer_user_id NOT IN (review.ops_id,review.verifier_id)
      AND EXISTS (SELECT 1 FROM marketplace.platform_roles
        WHERE user_id=actor AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL AND granted_at<=review.approved_at)
      AND EXISTS (SELECT 1 FROM marketplace.platform_roles
        WHERE user_id=review.verifier_id AND platform_role='VERIFIER' AND revoked_at IS NULL AND granted_at<=review.approved_at)
      AND NOT EXISTS (SELECT 1 FROM marketplace.organisation_members m
        WHERE m.user_id IN(review.ops_id,review.verifier_id) AND m.membership_status='ACTIVE'
         AND m.organisation_id IN(review.supplier_id,loc.organisation_id));
  IF NOT FOUND OR NOT marketplace.city_commercial_return_received_is_current(p_return) THEN
    RAISE EXCEPTION 'city_test_return_cost_unavailable' USING ERRCODE='42501';
  END IF;

  IF v.finding='CHANGE_OF_MIND' AND v.reason_code='CHANGE_OF_MIND' AND v.physical_condition='INTACT' THEN
    party := 'GRAMSETU';
  ELSIF v.finding='SUPPLIER_CONFIRMED' AND
      ((v.reason_code='WRONG_ITEM' AND v.physical_condition='WRONG_ITEM') OR
       (v.reason_code='DAMAGED' AND v.physical_condition='DAMAGED')) THEN
    party := 'SUPPLIER';
  END IF;
  RETURN jsonb_build_object('responsibility',party,'reviewedCostMinor',CASE WHEN party<>'HOLD' THEN v.cost_minor END,
    'currency','INR','buyerCollectionFeeDeductionMinor',0,'collectionFeeMinor',0,
    'settlementAction','NOT_AUTHORIZED','testOnly',true);
END $$;

REVOKE ALL ON FUNCTION marketplace.read_my_city_test_pickup_return_cost(uuid) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.read_my_city_test_pickup_return_cost(uuid) TO authenticated;
COMMIT;
