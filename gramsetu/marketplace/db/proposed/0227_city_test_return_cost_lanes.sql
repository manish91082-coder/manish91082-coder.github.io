-- Decision #101. Shared read-only cost projection with separate pickup and HOME
-- receipt provenance. No doorstep collection or money movement.
BEGIN;

ALTER TABLE marketplace.city_test_pickup_return_cost_reviews RENAME TO city_test_return_cost_reviews;
ALTER TABLE marketplace.city_test_return_cost_reviews
  DROP CONSTRAINT city_test_pickup_return_cost_reviews_return_id_fkey,
  ADD FOREIGN KEY(return_id) REFERENCES marketplace.return_receipts(return_id),
  ADD COLUMN lane text NOT NULL DEFAULT 'PICKUP' CHECK(lane IN ('PICKUP','HOME'));

CREATE FUNCTION marketplace.read_my_city_test_return_cost(p_return uuid,p_lane text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE
  actor uuid := marketplace.current_auth_user_id();
  v record;
  party text := 'HOLD';
BEGIN
  IF NOT marketplace.commercial_payment_mode_matches_database('test') OR actor IS NULL
     OR p_lane IS NULL OR p_lane NOT IN ('PICKUP','HOME') THEN
    RAISE EXCEPTION 'city_test_return_cost_unavailable' USING ERRCODE='42501';
  END IF;
  WITH provenance AS (
    SELECT p.return_id,p.actor_user_id AS buyer_id,p.reason_code,c.seller_organisation_id AS seller_id,
           a.receiver_user_id AS receiver_id,a.physical_condition,a.evidence_sha256,r.reviewer_user_id AS reviewer_id
    FROM marketplace.city_commercial_return_requests p
    JOIN marketplace.city_commercial_return_policies policy ON policy.id=p.policy_id AND policy.return_collection_fee_minor=0
    JOIN marketplace.returns ret ON ret.id=p.return_id
    JOIN marketplace.city_commercial_checkout_orders c ON c.order_id=ret.order_id AND c.mode='test'
    JOIN marketplace.city_commercial_return_receipt_attestations a ON a.return_id=p.return_id
    JOIN marketplace.city_commercial_return_reviews r ON r.return_id=p.return_id
    WHERE p_lane='PICKUP' AND p.return_id=p_return
    UNION ALL
    SELECT h.return_id,h.buyer_user_id,h.reason,c.seller_org_id,a.receiver_id,a.condition,a.evidence_sha256,r.reviewer_id
    FROM marketplace.city_commercial_home_return_requests h
    JOIN marketplace.city_commercial_home_return_policies policy ON policy.id=h.policy_id AND policy.collection_fee_minor=0
    JOIN marketplace.city_commercial_home_checkout_orders c ON c.order_id=h.order_id AND c.mode='test'
    JOIN marketplace.city_commercial_home_return_attestations a ON a.return_id=h.return_id
    JOIN marketplace.city_commercial_home_return_reviews r ON r.return_id=h.return_id
    WHERE p_lane='HOME' AND h.return_id=p_return
  )
  SELECT review.finding,review.cost_minor,p.reason_code,p.physical_condition INTO v
  FROM marketplace.city_test_return_cost_reviews review
  JOIN provenance p ON p.return_id=review.return_id AND p.seller_id=review.supplier_id
  JOIN marketplace.returns ret ON ret.id=p.return_id
  JOIN marketplace.orders o ON o.id=ret.order_id AND o.seller_organisation_id=p.seller_id AND o.currency='INR'
  JOIN marketplace.return_receipts rr ON rr.return_id=p.return_id AND rr.evidence_sha256=p.evidence_sha256
  JOIN marketplace.inventory_locations loc ON loc.id=rr.receiving_location_id
  WHERE review.return_id=p_return AND review.lane=p_lane AND review.ops_id=actor
    AND review.receipt_sha256=p.evidence_sha256
    AND review.approved_at<=clock_timestamp() AND review.expires_at>clock_timestamp() AND review.revoked_at IS NULL
    AND review.ops_id NOT IN (p.buyer_id,p.receiver_id,p.reviewer_id)
    AND review.verifier_id NOT IN (p.buyer_id,p.receiver_id,p.reviewer_id)
    AND EXISTS (SELECT 1 FROM marketplace.platform_roles
      WHERE user_id=actor AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL AND granted_at<=review.approved_at)
    AND EXISTS (SELECT 1 FROM marketplace.platform_roles
      WHERE user_id=review.verifier_id AND platform_role='VERIFIER' AND revoked_at IS NULL AND granted_at<=review.approved_at)
    AND NOT EXISTS (SELECT 1 FROM marketplace.organisation_members m
      WHERE m.user_id IN(review.ops_id,review.verifier_id) AND m.membership_status='ACTIVE'
        AND (m.organisation_id IN(review.supplier_id,loc.organisation_id)
        OR m.organisation_id IN(
          SELECT pp.organisation_id FROM marketplace.partner_assignments pa
          JOIN marketplace.partner_profiles pp ON pp.id=pa.partner_profile_id
          WHERE pa.order_id=o.id AND pa.assignment_type IN ('DELIVERY','COLLECTION')
        )));
  IF NOT FOUND OR NOT (CASE p_lane
      WHEN 'PICKUP' THEN marketplace.city_commercial_return_received_is_current(p_return)
      WHEN 'HOME' THEN marketplace.city_commercial_home_return_received_current(p_return)
    END) THEN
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

CREATE OR REPLACE FUNCTION marketplace.read_my_city_test_pickup_return_cost(p_return uuid)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER
SET search_path=pg_catalog,marketplace,pg_temp AS $$
  SELECT marketplace.read_my_city_test_return_cost(p_return,'PICKUP');
$$;
REVOKE ALL ON FUNCTION marketplace.read_my_city_test_return_cost(uuid,text) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.read_my_city_test_return_cost(uuid,text) TO authenticated;
COMMIT;
