-- 0164: separately authorized pre-pack paid cancellation refund. No fake
-- delivered return, no payment initiation by browser, no provider calls or payout.
BEGIN;
ALTER TABLE marketplace.city_commercial_refund_intents
 ALTER COLUMN return_id DROP NOT NULL,
 ALTER COLUMN approved_quantity DROP NOT NULL,
 ADD COLUMN cancellation_order_id uuid UNIQUE REFERENCES marketplace.city_commercial_cancellation_requests(order_id),
 ADD CONSTRAINT commercial_refund_exact_provenance CHECK(
  (return_id IS NOT NULL AND approved_quantity IS NOT NULL AND cancellation_order_id IS NULL)
  OR (return_id IS NULL AND approved_quantity IS NULL AND cancellation_order_id IS NOT NULL)
 );
CREATE TABLE marketplace.city_commercial_cancel_refund_reviews(
 order_id uuid NOT NULL REFERENCES marketplace.city_commercial_cancellation_requests(order_id),
 review_role text NOT NULL CHECK(review_role IN('FINANCE','OPERATIONS_ADMIN')),
 reviewer_user_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 request_id uuid NOT NULL UNIQUE,
 amount_minor bigint NOT NULL CHECK(amount_minor>0),
 capture_event_id uuid NOT NULL REFERENCES marketplace.commercial_capture_journal(payment_event_id),
 merchant_account_id uuid NOT NULL REFERENCES marketplace.commercial_merchant_accounts(id),
 policy_sha256 text NOT NULL CHECK(policy_sha256~'^[0-9a-f]{64}$'),
 approval_sha256 text NOT NULL CHECK(approval_sha256~'^[0-9a-f]{64}$'),
 reviewed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(order_id,review_role),
 UNIQUE(order_id,reviewer_user_id)
);
ALTER TABLE marketplace.city_commercial_cancel_refund_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.city_commercial_cancel_refund_reviews FROM PUBLIC,anonymous,authenticated;
CREATE TRIGGER commercial_cancel_refund_review_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.city_commercial_cancel_refund_reviews
 FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_checkout_rewrite();

-- Historical cancellation, not current seller sales capability. Exactly one full
-- allocated provider capture; no pack/handover, no partial, no ambiguous money.
CREATE FUNCTION marketplace.city_commercial_cancel_refund_quote(p_order uuid,p_existing_refund uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,marketplace AS $$
DECLARE o marketplace.orders;c marketplace.city_commercial_checkout_orders;cr marketplace.city_commercial_cancellation_requests;
 h marketplace.stock_reservations;p marketplace.payments;i marketplace.commercial_payment_intents;j marketplace.commercial_capture_journal;
 a marketplace.commercial_merchant_accounts;g marketplace.city_commercial_refund_release_policies;
BEGIN
 SELECT * INTO STRICT o FROM marketplace.orders WHERE id=p_order FOR UPDATE;
 SELECT * INTO STRICT cr FROM marketplace.city_commercial_cancellation_requests WHERE order_id=o.id FOR SHARE;
 SELECT * INTO STRICT c FROM marketplace.city_commercial_checkout_orders WHERE order_id=o.id AND customer_profile_id=o.customer_profile_id FOR SHARE;
 SELECT * INTO STRICT h FROM marketplace.stock_reservations WHERE id=c.stock_reservation_id FOR UPDATE;
 SELECT * INTO STRICT i FROM marketplace.commercial_payment_intents WHERE order_id=o.id FOR UPDATE;
 SELECT * INTO STRICT p FROM marketplace.payments WHERE id=i.payment_id AND order_id=o.id FOR UPDATE;
 SELECT * INTO STRICT a FROM marketplace.commercial_merchant_accounts WHERE id=i.merchant_account_id FOR SHARE;
 IF o.order_status<>'CANCEL_REQUESTED' OR cr.prior_order_status<>'PAYMENT_PENDING' OR i.buyer_user_id<>cr.buyer_user_id
 OR h.released_at IS NOT NULL OR h.consumed_at IS NOT NULL OR h.quantity<>c.quantity
 OR NOT EXISTS(SELECT 1 FROM marketplace.order_lines l WHERE l.id=h.order_line_id AND l.order_id=o.id)
 OR NOT EXISTS(SELECT 1 FROM marketplace.assisted_pickup_slot_holds s WHERE s.stock_reservation_id=h.id AND s.slot_id=c.pickup_slot_id)
 OR EXISTS(SELECT 1 FROM marketplace.assisted_pickup_handovers WHERE stock_reservation_id=h.id)
 OR EXISTS(SELECT 1 FROM marketplace.city_commercial_pickup_pack_evidence WHERE order_id=o.id)
 OR EXISTS(SELECT 1 FROM marketplace.returns WHERE order_id=o.id)
 OR EXISTS(SELECT 1 FROM marketplace.city_commercial_cancellation_completions WHERE order_id=o.id)
 OR i.state<>'OPEN' OR i.provider_order_id IS NULL OR i.merchant_scope_id<>c.merchant_scope_id
 OR p.payment_provider<>'RAZORPAY' OR p.payment_status<>'CAPTURED' OR p.provider_payment_reference IS NULL
 OR p.currency<>o.currency OR p.currency<>'INR' OR p.amount<>o.grand_total OR p.amount*100<>c.amount_minor OR c.mode<>a.mode
 OR (SELECT count(*) FROM marketplace.payments WHERE order_id=o.id)<>1
 OR (SELECT count(*) FROM marketplace.commercial_capture_journal WHERE payment_id=p.id)<>1
 OR EXISTS(SELECT 1 FROM marketplace.refunds f WHERE f.payment_id=p.id AND f.id IS DISTINCT FROM p_existing_refund)
 OR EXISTS(SELECT 1 FROM marketplace.commercial_provider_evidence k WHERE k.payment_id=p.id AND k.result='REVIEW')
 OR EXISTS(SELECT 1 FROM marketplace.commercial_provider_evidence k WHERE k.merchant_account_id=a.id AND k.payment_id IS NULL AND k.evidence->>'event' LIKE 'payment.dispute.%')
 OR NOT marketplace.city_commercial_refund_policy_current(a.id,a.mode)
 THEN RAISE EXCEPTION 'commercial_cancel_refund_source_not_eligible' USING ERRCODE='55000'; END IF;
 SELECT * INTO STRICT j FROM marketplace.commercial_capture_journal WHERE payment_id=p.id AND merchant_account_id=a.id AND credit_account='ORDER_FUNDS_PENDING_ALLOCATION' AND provider_payment_id=p.provider_payment_reference FOR SHARE;
 IF j.amount_minor<>p.amount*100 OR j.currency<>p.currency OR j.amount_minor<=0
 OR EXISTS(SELECT 1 FROM marketplace.commercial_refund_journal WHERE capture_event_id=j.payment_event_id)
 THEN RAISE EXCEPTION 'commercial_cancel_refund_capture_mismatch' USING ERRCODE='55000'; END IF;
 IF p_existing_refund IS NOT NULL AND NOT EXISTS(SELECT 1 FROM marketplace.refunds f JOIN marketplace.city_commercial_refund_intents ri ON ri.refund_id=f.id AND ri.cancellation_order_id=o.id
 WHERE f.id=p_existing_refund AND f.payment_id=p.id AND f.order_id=o.id AND f.amount*100=j.amount_minor AND f.refund_status='APPROVED' AND ri.return_id IS NULL AND ri.approved_quantity IS NULL)
 THEN RAISE EXCEPTION 'commercial_cancel_refund_existing_intent_mismatch'; END IF;
 SELECT * INTO STRICT g FROM marketplace.city_commercial_refund_release_policies WHERE merchant_account_id=a.id FOR SHARE;
 RETURN jsonb_build_object('orderId',o.id,'paymentId',p.id,'merchantAccountId',a.id,'captureEventId',j.payment_event_id,
 'amountMinor',j.amount_minor,'pickupFeeMinor',(o.delivery_fee*100)::bigint,'currency','INR','policySha256',g.evidence_sha256);
END $$;

CREATE FUNCTION marketplace.city_commercial_cancel_refund_actor(p_order uuid,p_actor uuid,p_role text)
RETURNS boolean LANGUAGE plpgsql SET search_path=pg_catalog,marketplace AS $$
BEGIN
 IF p_actor IS NULL OR p_role NOT IN('FINANCE','OPERATIONS_ADMIN') THEN RETURN false; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=p_actor AND platform_role=p_role AND revoked_at IS NULL FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 RETURN EXISTS(SELECT 1 FROM marketplace.city_commercial_cancellation_requests r JOIN marketplace.orders o ON o.id=r.order_id
 JOIN marketplace.city_commercial_checkout_orders c ON c.order_id=o.id JOIN marketplace.inventory_locations loc ON loc.id=c.pickup_location_id
 WHERE r.order_id=p_order AND r.buyer_user_id<>p_actor
 AND NOT EXISTS(SELECT 1 FROM marketplace.organisation_members m WHERE m.user_id=p_actor AND m.membership_status='ACTIVE' AND m.organisation_id IN(o.seller_organisation_id,loc.organisation_id)));
END $$;

-- Both immutable reviews bind exact amount, allocated capture and merchant policy.
-- Claim rechecks these current actors before one outbound provider POST.
CREATE FUNCTION marketplace.city_commercial_cancel_refund_reviews_current(p_order uuid,p_quote jsonb)
RETURNS boolean LANGUAGE plpgsql SET search_path=pg_catalog,marketplace AS $$
DECLARE review marketplace.city_commercial_cancel_refund_reviews;v_fin uuid;v_ops uuid;
BEGIN
 FOR review IN SELECT * FROM marketplace.city_commercial_cancel_refund_reviews WHERE order_id=p_order FOR SHARE LOOP
  IF NOT marketplace.city_commercial_cancel_refund_actor(p_order,review.reviewer_user_id,review.review_role)
   OR review.amount_minor<>(p_quote->>'amountMinor')::bigint OR review.capture_event_id<>(p_quote->>'captureEventId')::uuid
   OR review.merchant_account_id<>(p_quote->>'merchantAccountId')::uuid OR review.policy_sha256<>p_quote->>'policySha256'
   OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles r WHERE r.user_id=review.reviewer_user_id AND r.platform_role=review.review_role
     AND r.revoked_at IS NULL AND r.granted_at<=review.reviewed_at)
  THEN RETURN false; END IF;
  IF review.review_role='FINANCE' THEN v_fin:=review.reviewer_user_id;ELSE v_ops:=review.reviewer_user_id;END IF;
 END LOOP;
 RETURN v_fin IS NOT NULL AND v_ops IS NOT NULL AND v_fin<>v_ops;
END $$;

CREATE FUNCTION marketplace.quote_my_city_commercial_cancel_refund(p_order uuid,p_role text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor uuid:=marketplace.current_auth_user_id();q jsonb;
BEGIN
 IF actor IS NULL OR p_role IS NULL OR p_role NOT IN('FINANCE','OPERATIONS_ADMIN')
 OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=actor AND platform_role=p_role AND revoked_at IS NULL)
 THEN RAISE EXCEPTION 'commercial_cancel_refund_independent_reviewer_required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM marketplace.orders WHERE id=p_order FOR UPDATE;
 IF NOT marketplace.city_commercial_cancel_refund_actor(p_order,actor,p_role) THEN RAISE EXCEPTION 'commercial_cancel_refund_independent_reviewer_required' USING ERRCODE='42501'; END IF;
 q:=marketplace.city_commercial_cancel_refund_quote(p_order,NULL);
 RETURN jsonb_build_object('orderId',p_order,'amountMinor',q->'amountMinor','pickupFeeMinor',q->'pickupFeeMinor','currency','INR');
END $$;

CREATE FUNCTION marketplace.approve_my_city_commercial_cancel_refund(p_order uuid,p_request uuid,p_role text,p_expected_minor bigint,p_evidence_sha256 text,p_confirmed boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor uuid:=marketplace.current_auth_user_id();q jsonb;prev marketplace.city_commercial_cancel_refund_reviews;
 fin marketplace.city_commercial_cancel_refund_reviews;ops marketplace.city_commercial_cancel_refund_reviews;
 existing marketplace.city_commercial_refund_intents;v_refund uuid:=gen_random_uuid();v_hash text;
BEGIN
 IF actor IS NULL OR p_order IS NULL OR p_request IS NULL OR p_role IS NULL OR p_role NOT IN('FINANCE','OPERATIONS_ADMIN')
 OR p_expected_minor IS NULL OR p_expected_minor<=0 OR p_evidence_sha256 IS NULL OR p_evidence_sha256!~'^[0-9a-f]{64}$' OR p_confirmed IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'commercial_cancel_refund_confirmation_required' USING ERRCODE='22023'; END IF;
 PERFORM 1 FROM marketplace.orders WHERE id=p_order FOR UPDATE;
 IF NOT marketplace.city_commercial_cancel_refund_actor(p_order,actor,p_role) THEN RAISE EXCEPTION 'commercial_cancel_refund_independent_reviewer_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO prev FROM marketplace.city_commercial_cancel_refund_reviews WHERE order_id=p_order AND review_role=p_role;
 IF FOUND AND (prev.reviewer_user_id<>actor OR prev.request_id<>p_request OR prev.amount_minor<>p_expected_minor OR prev.approval_sha256<>p_evidence_sha256)
 THEN RAISE EXCEPTION 'commercial_cancel_refund_review_conflict' USING ERRCODE='22023'; END IF;
 SELECT * INTO existing FROM marketplace.city_commercial_refund_intents WHERE cancellation_order_id=p_order;
 IF FOUND THEN
  IF prev.order_id IS NULL THEN RAISE EXCEPTION 'commercial_cancel_refund_approval_conflict'; END IF;
  RETURN jsonb_build_object('status','APPROVED','refundId',existing.refund_id,'amountMinor',existing.amount_minor);
 END IF;
 q:=marketplace.city_commercial_cancel_refund_quote(p_order,NULL);
 IF (q->>'amountMinor')::bigint<>p_expected_minor THEN RAISE EXCEPTION 'commercial_cancel_refund_quote_changed' USING ERRCODE='55000'; END IF;
 IF prev.order_id IS NULL THEN
  INSERT INTO marketplace.city_commercial_cancel_refund_reviews(order_id,review_role,reviewer_user_id,request_id,amount_minor,capture_event_id,merchant_account_id,policy_sha256,approval_sha256)
  VALUES(p_order,p_role,actor,p_request,p_expected_minor,(q->>'captureEventId')::uuid,(q->>'merchantAccountId')::uuid,q->>'policySha256',p_evidence_sha256);
 END IF;
 IF NOT marketplace.city_commercial_cancel_refund_reviews_current(p_order,q) THEN RETURN jsonb_build_object('status','AWAITING_SECOND_REVIEW','amountMinor',p_expected_minor); END IF;
 SELECT * INTO STRICT fin FROM marketplace.city_commercial_cancel_refund_reviews WHERE order_id=p_order AND review_role='FINANCE';
 SELECT * INTO STRICT ops FROM marketplace.city_commercial_cancel_refund_reviews WHERE order_id=p_order AND review_role='OPERATIONS_ADMIN';
 v_hash:=encode(sha256(convert_to(fin.approval_sha256||':'||ops.approval_sha256||':'||fin.request_id||':'||ops.request_id,'UTF8')),'hex');
 INSERT INTO marketplace.refunds(id,payment_id,order_id,amount,refund_status,idempotency_key)
 VALUES(v_refund,(q->>'paymentId')::uuid,p_order,p_expected_minor::numeric/100,'APPROVED','commercial_cancel_refund:'||p_order);
 INSERT INTO marketplace.city_commercial_refund_intents(refund_id,cancellation_order_id,capture_event_id,merchant_account_id,amount_minor,prior_refunded_minor,pickup_fee_minor,approved_by,approval_sha256,policy_sha256,request_id)
 VALUES(v_refund,p_order,(q->>'captureEventId')::uuid,(q->>'merchantAccountId')::uuid,p_expected_minor,0,(q->>'pickupFeeMinor')::bigint,fin.reviewer_user_id,v_hash,q->>'policySha256',fin.request_id);
 RETURN jsonb_build_object('status','APPROVED','refundId',v_refund,'amountMinor',p_expected_minor);
END $$;

-- Single established 0153 worker claim, no duplicate provider initiation path.
CREATE OR REPLACE FUNCTION marketplace.commercial_refund_worker_claim(p_refund uuid,p_account text,p_mode text) RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,marketplace AS $$
DECLARE v marketplace.city_commercial_refund_intents;r marketplace.refunds;q jsonb;w jsonb;
BEGIN
 PERFORM 1 FROM marketplace.orders o JOIN marketplace.refunds rf ON rf.order_id=o.id WHERE rf.id=p_refund FOR UPDATE OF o;
 SELECT * INTO STRICT r FROM marketplace.refunds WHERE id=p_refund FOR UPDATE;
 SELECT * INTO STRICT v FROM marketplace.city_commercial_refund_intents WHERE refund_id=p_refund FOR UPDATE;
 w:=marketplace.commercial_refund_worker_view(p_refund,p_account,p_mode);
 IF w IS NULL THEN RAISE EXCEPTION 'commercial_refund_worker_scope_mismatch'; END IF;
 IF v.state<>'APPROVED' THEN RETURN w; END IF;
 IF v.cancellation_order_id IS NOT NULL THEN
  q:=marketplace.city_commercial_cancel_refund_quote(v.cancellation_order_id,p_refund)||jsonb_build_object('priorRefundedMinor',0);
  IF NOT marketplace.city_commercial_cancel_refund_reviews_current(v.cancellation_order_id,q)
   OR NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_cancel_refund_reviews WHERE order_id=v.cancellation_order_id AND review_role='FINANCE' AND reviewer_user_id=v.approved_by)
   OR v.return_id IS NOT NULL OR v.approved_quantity IS NOT NULL OR v.prior_refunded_minor<>0
  THEN RAISE EXCEPTION 'commercial_cancel_refund_dual_approval_not_current' USING ERRCODE='42501'; END IF;
 ELSE
  q:=marketplace.city_commercial_refund_quote(v.return_id,v.approved_by);
 END IF;
 IF (q->>'amountMinor')::bigint<>v.amount_minor OR (q->>'priorRefundedMinor')::bigint<>v.prior_refunded_minor OR q->>'policySha256'<>v.policy_sha256 OR r.refund_status<>'APPROVED'
 THEN RAISE EXCEPTION 'commercial_refund_claim_revalidation_failed'; END IF;
 UPDATE marketplace.city_commercial_refund_intents SET state='CLAIMED' WHERE refund_id=p_refund;
 UPDATE marketplace.refunds SET refund_status='PROCESSING' WHERE id=p_refund;
 RETURN w||jsonb_build_object('state','CLAIMED');
END $$;

CREATE OR REPLACE FUNCTION marketplace.commercial_refund_worker_finalize(p_refund uuid,p_account text,p_mode text)
RETURNS boolean LANGUAGE plpgsql SET search_path=pg_catalog,marketplace AS $$
DECLARE v marketplace.city_commercial_refund_intents; r marketplace.refunds; w jsonb;
BEGIN
 PERFORM 1 FROM marketplace.orders o JOIN marketplace.refunds rf ON rf.order_id=o.id WHERE rf.id=p_refund FOR UPDATE OF o;
 w:=marketplace.commercial_refund_worker_view(p_refund,p_account,p_mode);
 IF w IS NULL OR w->>'state'<>'REFUNDED' THEN RETURN false; END IF;
 SELECT * INTO STRICT v FROM marketplace.city_commercial_refund_intents WHERE refund_id=p_refund;
 SELECT * INTO STRICT r FROM marketplace.refunds WHERE id=p_refund FOR UPDATE;
 -- 0160 independent terminal provider observation and separate dual approval
 -- are still required for cancellation release; never synthesize return or
 -- close order/restore stock from a refund callback alone.
 IF v.cancellation_order_id IS NOT NULL THEN RETURN false; END IF;
 UPDATE marketplace.returns SET return_status='CLOSED',resolution_note='Commercial provider refund confirmed; quarantine retained' WHERE id=v.return_id AND order_id=r.order_id AND return_status='RECEIVED';
 RETURN EXISTS(SELECT 1 FROM marketplace.returns WHERE id=v.return_id AND return_status='CLOSED');
END $$;

-- Buyer-owned safe refund progress. No provider/payment reference, no staff IDs.
CREATE FUNCTION marketplace.read_my_city_commercial_cancel_refund(p_order uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor uuid:=marketplace.current_auth_user_id();answer jsonb;
BEGIN
 IF actor IS NULL OR NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_cancellation_requests WHERE order_id=p_order AND buyer_user_id=actor)
 THEN RAISE EXCEPTION 'commercial_cancel_refund_owner_required' USING ERRCODE='42501'; END IF;
 SELECT jsonb_build_object('orderId',p_order,'amountMinor',i.amount_minor,'currency','INR',
  'status',CASE WHEN r.refund_status='REFUNDED' AND EXISTS(SELECT 1 FROM marketplace.commercial_refund_journal j WHERE j.refund_id=r.id) THEN 'REFUNDED'
     WHEN i.state='REVIEW' THEN 'REVIEW' ELSE r.refund_status END)
 INTO answer FROM marketplace.city_commercial_refund_intents i JOIN marketplace.refunds r ON r.id=i.refund_id WHERE i.cancellation_order_id=p_order;
 RETURN answer;
END $$;
REVOKE ALL ON FUNCTION marketplace.city_commercial_cancel_refund_quote(uuid,uuid),marketplace.city_commercial_cancel_refund_actor(uuid,uuid,text),marketplace.city_commercial_cancel_refund_reviews_current(uuid,jsonb),marketplace.commercial_refund_worker_claim(uuid,text,text),marketplace.commercial_refund_worker_finalize(uuid,text,text),marketplace.quote_my_city_commercial_cancel_refund(uuid,text),marketplace.approve_my_city_commercial_cancel_refund(uuid,uuid,text,bigint,text,boolean),marketplace.read_my_city_commercial_cancel_refund(uuid) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.quote_my_city_commercial_cancel_refund(uuid,text),marketplace.approve_my_city_commercial_cancel_refund(uuid,uuid,text,bigint,text,boolean),marketplace.read_my_city_commercial_cancel_refund(uuid) TO authenticated;
COMMIT;
