-- Separate dormant least-privilege runtime for server-verified recent password
-- reauthentication. No browser credential, no provider session trust here, no
-- password/raw token/proof stored or returned. Do not assign role to app users.
BEGIN;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='gramsetu_commercial_pickup_reauth_runtime') THEN
  RAISE EXCEPTION 'preexisting_pickup_reauth_runtime_role_requires_manual_review';
 END IF;
 CREATE ROLE gramsetu_commercial_pickup_reauth_runtime NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
END $$;
CREATE SCHEMA gramsetu_pickup_reauth_runtime;
REVOKE ALL ON SCHEMA gramsetu_pickup_reauth_runtime FROM PUBLIC,anonymous,authenticated;
GRANT USAGE ON SCHEMA gramsetu_pickup_reauth_runtime TO gramsetu_commercial_pickup_reauth_runtime;
ALTER DEFAULT PRIVILEGES IN SCHEMA gramsetu_pickup_reauth_runtime REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

-- Each verified server session/challenge digest is single-use globally, not
-- regenerated per order/request. Refuse any legacy duplicate rather than
-- guessing which authorization may be valid.
CREATE UNIQUE INDEX city_commercial_pickup_reauth_evidence_once
 ON marketplace.city_commercial_pickup_reissue_authorizations(session_evidence_sha256);
CREATE FUNCTION gramsetu_pickup_reauth_runtime.authorize_pickup_proof_reissue(
 p_buyer_user_id uuid,p_order_id uuid,p_request_id uuid,p_session_evidence_sha256 text,p_verified_at timestamptz
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE o marketplace.orders; c marketplace.city_commercial_checkout_orders;
 prior marketplace.city_commercial_pickup_reissue_authorizations; v_expires timestamptz; ts timestamptz:=clock_timestamp();
BEGIN
 IF p_buyer_user_id IS NULL OR p_order_id IS NULL OR p_request_id IS NULL OR p_session_evidence_sha256 IS NULL
 OR p_session_evidence_sha256!~'^[a-f0-9]{64}$' OR p_verified_at IS NULL OR NOT isfinite(p_verified_at)
 OR p_verified_at>ts THEN RAISE EXCEPTION 'pickup_reauth_verified_server_evidence_required' USING ERRCODE='22023'; END IF;
 -- Canonical order first: serializes recovery, payment, handover and refund.
 SELECT * INTO o FROM marketplace.orders WHERE id=p_order_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'pickup_reauth_owner_required' USING ERRCODE='42501'; END IF;
 SELECT co.* INTO c FROM marketplace.city_commercial_checkout_orders co
 JOIN marketplace.customer_profiles b ON b.id=co.customer_profile_id AND b.user_id=p_buyer_user_id
 WHERE co.order_id=o.id AND co.customer_profile_id=o.customer_profile_id FOR SHARE OF co,b;
 IF NOT FOUND OR NOT marketplace.lock_city_commercial_buyer_current(c.customer_profile_id) THEN
  RAISE EXCEPTION 'pickup_reauth_owner_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO prior FROM marketplace.city_commercial_pickup_reissue_authorizations WHERE order_id=o.id AND request_id=p_request_id FOR SHARE;
 IF FOUND THEN
  IF (prior.buyer_user_id,prior.session_evidence_sha256,prior.authorized_at)
      IS DISTINCT FROM (p_buyer_user_id,p_session_evidence_sha256,p_verified_at) THEN
   RAISE EXCEPTION 'pickup_reauth_conflicting_replay' USING ERRCODE='22023'; END IF;
  -- Historical exact replay cannot restore an expired or consumed grant, nor
  -- mint a fresh authorization. Status only; never return evidence/proof hashes.
  RETURN jsonb_build_object('orderId',prior.order_id,'requestId',prior.request_id,'expiresAt',prior.expires_at,
   'status',CASE WHEN EXISTS(SELECT 1 FROM marketplace.city_commercial_pickup_proof_reissues WHERE order_id=o.id AND request_id=p_request_id)
     THEN 'CONSUMED' WHEN prior.expires_at<=clock_timestamp() OR o.order_status NOT IN('PAYMENT_PENDING','PACKED')
       OR NOT marketplace.commercial_payment_ready_for_fulfilment(o.id) THEN 'UNAVAILABLE' ELSE 'AUTHORIZED' END);
 END IF;
 IF p_verified_at<ts-interval '60 seconds' THEN RAISE EXCEPTION 'pickup_reauth_fresh_server_evidence_required' USING ERRCODE='42501'; END IF;
 IF o.order_status NOT IN('PAYMENT_PENDING','PACKED') OR NOT marketplace.commercial_payment_ready_for_fulfilment(o.id)
 OR EXISTS(SELECT 1 FROM marketplace.assisted_pickup_handovers WHERE stock_reservation_id=c.stock_reservation_id)
 THEN RAISE EXCEPTION 'pickup_reauth_order_unavailable' USING ERRCODE='55000'; END IF;
 SELECT LEAST(p_verified_at+interval '5 minutes',c.eligible_until,plan.proof_expires_at,h.held_until,slot.closes_at) INTO v_expires
 FROM marketplace.stock_reservations h
 JOIN marketplace.assisted_pickup_plans plan ON plan.stock_reservation_id=h.id AND plan.customer_profile_id=c.customer_profile_id AND plan.pickup_location_id=c.pickup_location_id
 JOIN marketplace.assisted_pickup_slot_holds sh ON sh.stock_reservation_id=h.id AND sh.slot_id=c.pickup_slot_id
 JOIN marketplace.assisted_pickup_slots slot ON slot.id=sh.slot_id AND slot.pickup_location_id=c.pickup_location_id
 WHERE h.id=c.stock_reservation_id AND h.released_at IS NULL AND h.consumed_at IS NULL AND h.held_until>clock_timestamp()
 AND plan.proof_expires_at>clock_timestamp() AND slot.slot_status='OPEN' AND slot.closes_at>clock_timestamp()
 FOR SHARE OF h,plan,sh,slot;
 IF NOT FOUND OR v_expires<=clock_timestamp() THEN RAISE EXCEPTION 'pickup_reauth_order_unavailable' USING ERRCODE='55000'; END IF;
 -- Cross-order evidence retry conflicts fail atomically (unique index), even
 -- when two different orders attempt to use the same session concurrently.
 BEGIN
  INSERT INTO marketplace.city_commercial_pickup_reissue_authorizations(order_id,buyer_user_id,request_id,session_evidence_sha256,authorized_at,expires_at)
  VALUES(o.id,p_buyer_user_id,p_request_id,p_session_evidence_sha256,p_verified_at,v_expires);
 EXCEPTION WHEN unique_violation THEN
  RAISE EXCEPTION 'pickup_reauth_evidence_already_used' USING ERRCODE='22023';
 END;
 INSERT INTO marketplace.audit_events(actor_user_id,action,target_type,target_id,request_id,event_metadata)
 VALUES(p_buyer_user_id,'CITY_COMMERCIAL_PICKUP_REAUTH_AUTHORIZED','order',o.id,p_request_id::text,
  jsonb_build_object('method','SERVER_VERIFIED_PASSWORD_REAUTH','expires_at',v_expires,'evidence_sha256',p_session_evidence_sha256));
 RETURN jsonb_build_object('orderId',o.id,'requestId',p_request_id,'expiresAt',v_expires,'status','AUTHORIZED');
END $$;
REVOKE ALL ON FUNCTION gramsetu_pickup_reauth_runtime.authorize_pickup_proof_reissue(uuid,uuid,uuid,text,timestamptz) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION gramsetu_pickup_reauth_runtime.authorize_pickup_proof_reissue(uuid,uuid,uuid,text,timestamptz)
 TO gramsetu_commercial_pickup_reauth_runtime;
COMMIT;
