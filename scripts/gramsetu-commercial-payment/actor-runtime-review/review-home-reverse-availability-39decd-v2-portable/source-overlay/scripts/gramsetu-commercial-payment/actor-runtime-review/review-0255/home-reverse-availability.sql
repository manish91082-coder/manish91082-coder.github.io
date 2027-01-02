-- Detached review-only availability projection, no order/return/booking writes.
BEGIN;
DO $$ BEGIN IF current_database()!~'^gramsetu_stock_test_[a-f0-9]{12}$' THEN RAISE EXCEPTION 'disposable TEST only'; END IF; END $$;
CREATE SCHEMA gs_test_home_reverse_availability;
REVOKE ALL ON SCHEMA gs_test_home_reverse_availability FROM PUBLIC,anonymous,authenticated;
CREATE ROLE gs_test_home_reverse_read NOLOGIN;
GRANT USAGE ON SCHEMA gs_test_home_reverse_availability TO gs_test_home_reverse_read;
-- Separate admitted TEST reverse-service review. Never derive from outbound availability.
CREATE TABLE gs_test_home_reverse_availability.scope(
 order_id uuid PRIMARY KEY REFERENCES marketplace.city_commercial_home_checkout_orders(order_id),
 actor_id uuid NOT NULL, session_digest text NOT NULL CHECK(session_digest~'^[a-f0-9]{64}$'),
 transport_key bytea NOT NULL CHECK(octet_length(transport_key)=32),
 expires_at timestamptz NOT NULL, revoked_at timestamptz
);
CREATE TABLE gs_test_home_reverse_availability.reverse_review(
 order_id uuid PRIMARY KEY REFERENCES gs_test_home_reverse_availability.scope,
 address_review_id uuid NOT NULL REFERENCES marketplace.city_commercial_home_address_reviews(id),
 route_evidence_sha256 text NOT NULL CHECK(route_evidence_sha256~'^[a-f0-9]{64}$'),
 verifier_id uuid NOT NULL, ops_id uuid NOT NULL CHECK(ops_id<>verifier_id),
 starts_at timestamptz NOT NULL, ends_at timestamptz NOT NULL CHECK(ends_at>starts_at),
 remaining_quantity integer NOT NULL CHECK(remaining_quantity>=0),
 buyer_fee_minor integer NOT NULL CHECK(buyer_fee_minor=0),
 valid_until timestamptz NOT NULL, revoked_at timestamptz
);
REVOKE ALL ON ALL TABLES IN SCHEMA gs_test_home_reverse_availability FROM PUBLIC,anonymous,authenticated,gs_test_home_reverse_read;
CREATE FUNCTION gs_test_home_reverse_availability.read_options(p_order uuid,p_session text,p_reason text,p_quantity int,p_expiry bigint,p_mac text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,gs_test_home_reverse_availability,marketplace,public AS $$
DECLARE a gs_test_home_reverse_availability.scope%ROWTYPE; c record; center_open boolean; home_open boolean; now_at timestamptz:=clock_timestamp();
BEGIN
 IF current_database()!~'^gramsetu_stock_test_[a-f0-9]{12}$' OR p_session IS NULL OR p_reason IS NULL OR p_reason NOT IN('CHANGE_OF_MIND','WRONG_ITEM','DAMAGED') OR p_quantity IS NULL OR p_quantity NOT BETWEEN 1 AND 100 OR p_expiry IS NULL OR p_expiry<=extract(epoch from now_at) OR p_expiry>extract(epoch from now_at)+20 THEN RAISE EXCEPTION 'scope denied' USING ERRCODE='42501'; END IF;
 SELECT * INTO a FROM gs_test_home_reverse_availability.scope WHERE order_id=p_order FOR SHARE;
 IF NOT FOUND OR a.actor_id IS DISTINCT FROM marketplace.current_auth_user_id() OR a.session_digest IS DISTINCT FROM p_session OR a.revoked_at IS NOT NULL OR a.expires_at<=now_at OR p_mac IS DISTINCT FROM encode(gramsetu_actor_crypto.hmac(convert_to(concat_ws('|','GS-HOME-REVERSE-READ-TEST-v1',p_order,a.actor_id,p_session,p_reason,p_quantity,p_expiry,txid_current(),pg_backend_pid()),'UTF8'),a.transport_key,'sha256'),'hex') THEN RAISE EXCEPTION 'scope denied' USING ERRCODE='42501'; END IF;
 SELECT * INTO STRICT c FROM marketplace.lock_city_commercial_home_return_context(p_order);
 IF c.buyer_id IS DISTINCT FROM a.actor_id THEN RAISE EXCEPTION 'scope denied' USING ERRCODE='42501'; END IF;
 IF p_quantity>c.quantity OR now_at>c.delivered_at+make_interval(days=>CASE WHEN p_reason='CHANGE_OF_MIND' THEN c.general_days ELSE c.wrong_days END) OR EXISTS(SELECT 1 FROM marketplace.city_commercial_home_return_requests WHERE order_id=p_order) THEN
 RETURN jsonb_build_object('eligibility','REVIEW_REQUIRED','centerAvailable',false,'homeTestAvailability','UNAVAILABLE','buyerReverseFeeMinor',0,'bookingEnabled',false,'testOnly',true);
 END IF;
 SELECT EXISTS(SELECT 1 FROM marketplace.city_commercial_home_return_staff g JOIN marketplace.organisation_members m ON m.id=g.member_id WHERE g.policy_id=c.policy_id AND g.operation='RECEIVE' AND g.revoked_at IS NULL AND g.valid_until>now_at AND g.approved_at<=now_at AND m.organisation_id=c.center_org_id AND m.membership_status='ACTIVE' AND m.member_role IN('OWNER','ADMIN','SELLER_OPERATOR','INVENTORY_OPERATOR','PARTNER_OPERATOR')) INTO center_open;
 -- Evidence is separately reviewed and only describes synthetic availability.
 -- Existing outward address evidence, current review/roles and capacity must all still agree.
 SELECT EXISTS(SELECT 1 FROM gs_test_home_reverse_availability.reverse_review r
 JOIN marketplace.city_commercial_home_address_reviews ar ON ar.id=r.address_review_id
 JOIN marketplace.city_commercial_home_address_confirmations ac ON ac.review_id=ar.id
 JOIN marketplace.customer_profiles cp ON cp.id=ar.customer_profile_id
 WHERE r.order_id=p_order AND cp.user_id=a.actor_id AND ac.actor_user_id=a.actor_id AND ar.revoked_at IS NULL AND ar.expires_at>now_at AND ar.address_snapshot_sha256=marketplace.city_commercial_home_address_digest(ar.address_id)
 AND r.revoked_at IS NULL AND r.valid_until>now_at AND r.starts_at>now_at AND r.ends_at<=r.valid_until AND r.remaining_quantity>=p_quantity AND r.buyer_fee_minor=0
 AND EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=r.verifier_id AND platform_role='VERIFIER' AND revoked_at IS NULL)
 AND EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=r.ops_id AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL)) INTO home_open;
 RETURN jsonb_build_object('eligibility','ELIGIBLE','centerAvailable',center_open,'homeTestAvailability',CASE WHEN home_open THEN 'REVIEWED_TEST_ONLY' ELSE 'UNAVAILABLE' END,'buyerReverseFeeMinor',0,'bookingEnabled',false,'testOnly',true);
END $$;
REVOKE ALL ON FUNCTION gs_test_home_reverse_availability.read_options(uuid,text,text,int,bigint,text) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION gs_test_home_reverse_availability.read_options(uuid,text,text,int,bigint,text) TO gs_test_home_reverse_read;
COMMIT;
