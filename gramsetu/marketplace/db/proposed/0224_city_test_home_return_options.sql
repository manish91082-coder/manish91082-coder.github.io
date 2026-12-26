-- Read-only decision #98 availability for isolated TEST. This supplies no
-- transport booking, queue reservation, refund or payment action.
BEGIN;

CREATE TABLE marketplace.city_test_home_return_capacity (
  order_id uuid PRIMARY KEY REFERENCES marketplace.city_commercial_home_checkout_orders(order_id),
  reverse_route_evidence_sha256 text NOT NULL CHECK (reverse_route_evidence_sha256 ~ '^[0-9a-f]{64}$'),
  verifier_id uuid NOT NULL REFERENCES neon_auth."user"(id),
  ops_id uuid NOT NULL REFERENCES neon_auth."user"(id),
  approved_at timestamptz NOT NULL,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  valid_until timestamptz NOT NULL,
  remaining_quantity integer NOT NULL CHECK (remaining_quantity BETWEEN 0 AND 100),
  revoked_at timestamptz,
  CHECK (verifier_id <> ops_id AND approved_at < starts_at AND starts_at < ends_at
         AND ends_at <= valid_until AND isfinite(valid_until))
);
ALTER TABLE marketplace.city_test_home_return_capacity ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.city_test_home_return_capacity FROM PUBLIC, anonymous, authenticated;

CREATE FUNCTION marketplace.read_my_city_test_home_return_options(p_order uuid, p_reason text, p_quantity integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, marketplace, pg_temp AS $$
DECLARE
  buyer uuid := marketplace.current_auth_user_id();
  ctx record;
  checked_at timestamptz := clock_timestamp();
  eligible boolean;
  centre_available boolean := false;
  home_available boolean := false;
BEGIN
  IF NOT marketplace.commercial_payment_mode_matches_database('test') OR buyer IS NULL OR
     NOT EXISTS (
       SELECT 1 FROM marketplace.city_commercial_home_checkout_orders h
       JOIN marketplace.customer_profiles c ON c.id=h.customer_profile_id
       WHERE h.order_id=p_order AND h.mode='test' AND c.user_id=buyer
     ) THEN
    RAISE EXCEPTION 'city_test_home_return_unavailable' USING ERRCODE='42501';
  END IF;
  IF p_reason IS NULL OR p_reason NOT IN ('CHANGE_OF_MIND','WRONG_ITEM','DAMAGED') OR
     p_quantity IS NULL OR p_quantity NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION 'city_test_home_return_invalid_selection' USING ERRCODE='22023';
  END IF;

  SELECT * INTO STRICT ctx FROM marketplace.lock_city_commercial_home_return_context(p_order);
  eligible := p_quantity <= ctx.quantity AND checked_at <= ctx.delivered_at + make_interval(
      days => CASE WHEN p_reason='CHANGE_OF_MIND' THEN ctx.general_days ELSE ctx.wrong_days END)
    AND NOT EXISTS (SELECT 1 FROM marketplace.city_commercial_home_return_requests WHERE order_id=p_order);

  IF eligible THEN
    SELECT EXISTS (
      SELECT 1 FROM marketplace.city_commercial_home_return_staff g
      JOIN marketplace.organisation_members m ON m.id=g.member_id
      JOIN marketplace.inventory_locations loc ON loc.id=ctx.center_id
      JOIN marketplace.organisations org ON org.id=loc.organisation_id
      JOIN marketplace.partner_profiles partner ON partner.id=ctx.center_partner_id AND partner.organisation_id=org.id
      WHERE g.policy_id=ctx.policy_id AND g.operation='RECEIVE' AND g.revoked_at IS NULL
        AND g.approved_at<=checked_at AND g.valid_until>checked_at
        AND m.organisation_id=ctx.center_org_id AND m.membership_status='ACTIVE'
        AND m.member_role IN ('OWNER','ADMIN','SELLER_OPERATOR','INVENTORY_OPERATOR','PARTNER_OPERATOR')
        AND org.organisation_status IN ('VERIFIED','ACTIVE')
        AND loc.location_status='ACTIVE' AND partner.capability_status='ACTIVE'
    ) INTO centre_available;

    SELECT EXISTS (
      SELECT 1 FROM marketplace.city_test_home_return_capacity cap
      JOIN marketplace.city_commercial_home_checkout_orders h ON h.order_id=cap.order_id
      JOIN marketplace.city_commercial_home_address_reviews ar ON ar.id=h.address_review_id AND ar.customer_profile_id=h.customer_profile_id
      JOIN marketplace.city_commercial_home_address_confirmations ac ON ac.review_id=ar.id AND ac.actor_user_id=buyer
      WHERE cap.order_id=p_order AND cap.approved_at<=checked_at AND cap.starts_at>checked_at
        AND cap.revoked_at IS NULL AND cap.remaining_quantity>=p_quantity
        AND ar.revoked_at IS NULL AND ar.expires_at>=cap.ends_at AND ar.reviewed_at<=checked_at
        AND ac.confirmed_at<=checked_at
        AND ar.address_snapshot_sha256=marketplace.city_commercial_home_address_digest(ar.address_id)
        AND buyer NOT IN (cap.verifier_id,cap.ops_id)
        AND EXISTS (SELECT 1 FROM marketplace.platform_roles
          WHERE user_id=cap.verifier_id AND platform_role='VERIFIER' AND revoked_at IS NULL)
        AND EXISTS (SELECT 1 FROM marketplace.platform_roles
          WHERE user_id=cap.ops_id AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL)
    ) INTO home_available;
  END IF;

  RETURN jsonb_build_object('eligible',eligible,'centreAvailable',centre_available,'homeAvailable',home_available,
    'buyerCollectionFeeMinor',0,'bookingEnabled',false,'testOnly',true);
END $$;

REVOKE ALL ON FUNCTION marketplace.read_my_city_test_home_return_options(uuid,text,integer) FROM PUBLIC, anonymous, authenticated;
GRANT EXECUTE ON FUNCTION marketplace.read_my_city_test_home_return_options(uuid,text,integer) TO authenticated;
COMMIT;
