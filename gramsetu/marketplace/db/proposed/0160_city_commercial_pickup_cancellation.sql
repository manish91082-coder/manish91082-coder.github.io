-- 0160 pre-pack commercial cancellation. No provider mutation or payout.
BEGIN;
CREATE TABLE marketplace.city_commercial_cancellation_requests(
 order_id uuid PRIMARY KEY REFERENCES marketplace.city_commercial_checkout_orders(order_id),
 request_id uuid NOT NULL UNIQUE,
 buyer_user_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 prior_order_status text NOT NULL CHECK(prior_order_status IN('ORDER_CREATED','SELLER_ACCEPTED','PAYMENT_PENDING')),
 reason_code text NOT NULL CHECK(reason_code IN('CHANGED_MIND','DUPLICATE_ORDER','OTHER')),
 requested_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE marketplace.city_commercial_cancellation_observations(
 observation_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 order_id uuid NOT NULL REFERENCES marketplace.city_commercial_cancellation_requests(order_id),
 payment_id uuid NOT NULL REFERENCES marketplace.payments(id),
 merchant_account_id uuid NOT NULL REFERENCES marketplace.commercial_merchant_accounts(id),
 provider_order_id text NOT NULL CHECK(provider_order_id~'^order_[A-Za-z0-9]{1,100}$'),
 evidence_sha256 text NOT NULL CHECK(evidence_sha256~'^[0-9a-f]{64}$'),
 -- Sanitized authoritative terminal paid order and all matching attempts.
 -- No customer names, contact, signatures, provider credentials, raw payload.
 observed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 evidence jsonb NOT NULL CHECK(jsonb_typeof(evidence)='object' AND octet_length(evidence::text)<=24000),
 UNIQUE(order_id,evidence_sha256)
);
CREATE TABLE marketplace.city_commercial_cancellation_reviews(
 observation_id uuid NOT NULL REFERENCES marketplace.city_commercial_cancellation_observations(observation_id),
 review_role text NOT NULL CHECK(review_role IN('FINANCE','OPERATIONS_ADMIN')),
 reviewer_user_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 review_sha256 text NOT NULL CHECK(review_sha256~'^[0-9a-f]{64}$'),
 reviewed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(observation_id,review_role),
 UNIQUE(observation_id,reviewer_user_id)
);
CREATE TABLE marketplace.city_commercial_cancellation_completions(
 order_id uuid PRIMARY KEY REFERENCES marketplace.city_commercial_cancellation_requests(order_id),
 request_id uuid NOT NULL UNIQUE REFERENCES marketplace.city_commercial_cancellation_requests(request_id),
 stock_reservation_id uuid NOT NULL UNIQUE REFERENCES marketplace.stock_reservations(id),
 pickup_slot_id uuid NOT NULL REFERENCES marketplace.assisted_pickup_slots(id),
 released_quantity numeric(12,3) NOT NULL CHECK(released_quantity>0),
 disposition text NOT NULL CHECK(disposition IN('NO_PROVIDER_INTENT','FULL_REFUND_VERIFIED')),
 observation_id uuid REFERENCES marketplace.city_commercial_cancellation_observations(observation_id),
 completed_by uuid NOT NULL REFERENCES neon_auth."user"(id),
 completed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK((disposition='FULL_REFUND_VERIFIED')=(observation_id IS NOT NULL))
);
DO $$ DECLARE n text;BEGIN
 FOR n IN SELECT unnest(ARRAY['city_commercial_cancellation_requests','city_commercial_cancellation_observations','city_commercial_cancellation_reviews','city_commercial_cancellation_completions']) LOOP
  EXECUTE format('ALTER TABLE marketplace.%I ENABLE ROW LEVEL SECURITY',n);
  EXECUTE format('REVOKE ALL ON marketplace.%I FROM PUBLIC,anonymous,authenticated',n);
  EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.%I FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_checkout_rewrite()',n||'_immutable',n);
 END LOOP;
END $$;

-- All commercial orders with any claimed/open/review provider intent require
-- explicit terminal evidence. A created/attempted Razorpay order remains
-- payable: empty/failed attempt list or local expiration is NOT terminal.
CREATE FUNCTION marketplace.city_commercial_cancel_full_refund_safe(p_observation uuid) RETURNS boolean
LANGUAGE plpgsql SET search_path=pg_catalog,marketplace AS $$
DECLARE t marketplace.city_commercial_cancellation_observations;o marketplace.orders;p marketplace.payments;
 i marketplace.commercial_payment_intents;a marketplace.commercial_merchant_accounts;
 j marketplace.commercial_capture_journal;v jsonb;e jsonb;v_capture_count integer:=0;v_attempts integer;v_payment_ids text[]:=ARRAY[]::text[];
BEGIN
 SELECT * INTO t FROM marketplace.city_commercial_cancellation_observations WHERE observation_id=p_observation FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO STRICT o FROM marketplace.orders WHERE id=t.order_id FOR UPDATE;
 SELECT * INTO STRICT p FROM marketplace.payments WHERE id=t.payment_id AND order_id=o.id FOR UPDATE;
 SELECT * INTO STRICT i FROM marketplace.commercial_payment_intents WHERE payment_id=p.id AND order_id=o.id FOR UPDATE;
 SELECT * INTO STRICT a FROM marketplace.commercial_merchant_accounts WHERE id=t.merchant_account_id FOR SHARE;
 IF o.order_status NOT IN('CANCEL_REQUESTED','CANCELLED') OR p.payment_provider<>'RAZORPAY' OR p.payment_status<>'REFUNDED'
 OR p.currency<>'INR' OR p.amount<>o.grand_total OR i.state<>'OPEN' OR i.merchant_account_id<>a.id OR i.provider_order_id<>t.provider_order_id
 OR NOT marketplace.commercial_merchant_account_is_current(a.id,a.mode,false)
 OR (SELECT count(*) FROM marketplace.payments WHERE order_id=o.id)<>1
 OR (SELECT count(*) FROM marketplace.commercial_capture_journal WHERE payment_id=p.id)<>1
 OR EXISTS(SELECT 1 FROM marketplace.city_commercial_pickup_pack_evidence WHERE order_id=o.id)
 OR EXISTS(SELECT 1 FROM marketplace.commercial_provider_evidence k WHERE k.merchant_account_id=a.id AND k.payment_id IS NULL AND k.evidence->>'event' LIKE 'payment.dispute.%')
 THEN RETURN false; END IF;
 SELECT * INTO STRICT j FROM marketplace.commercial_capture_journal WHERE payment_id=p.id AND merchant_account_id=a.id
  AND credit_account='ORDER_FUNDS_PENDING_ALLOCATION' AND provider_payment_id=p.provider_payment_reference FOR SHARE;
 IF j.amount_minor<>p.amount*100 OR j.currency<>p.currency OR (SELECT COALESCE(sum(amount_minor),0) FROM marketplace.commercial_refund_journal WHERE capture_event_id=j.payment_event_id)<>j.amount_minor
 OR EXISTS(SELECT 1 FROM marketplace.refunds f WHERE f.payment_id=p.id AND (f.refund_status<>'REFUNDED' OR NOT EXISTS(SELECT 1 FROM marketplace.commercial_refund_journal r WHERE r.refund_id=f.id)))
 OR EXISTS(SELECT 1 FROM marketplace.commercial_provider_evidence k WHERE k.payment_id=p.id AND k.result='REVIEW'
   AND NOT EXISTS(SELECT 1 FROM marketplace.commercial_refund_bindings b JOIN marketplace.commercial_refund_journal r ON r.refund_id=b.refund_id WHERE b.capture_event_id=j.payment_event_id AND b.provider_refund_id=k.evidence->>'providerRefundId'
    AND k.capture_disposition='DUPLICATE' AND k.refund_disposition='REVIEW' AND k.evidence->>'refundMinor'=r.amount_minor::text))
 THEN RETURN false; END IF;
 v:=t.evidence;
 IF (SELECT count(*) FROM jsonb_object_keys(v))<>8 OR v->>'providerOrderId' IS DISTINCT FROM i.provider_order_id
 OR v->>'orderStatus' IS DISTINCT FROM 'paid' OR v->>'currency' IS DISTINCT FROM p.currency
 OR v->>'amountMinor' IS DISTINCT FROM j.amount_minor::text OR v->>'amountPaidMinor' IS DISTINCT FROM j.amount_minor::text OR v->>'amountDueMinor' IS DISTINCT FROM '0'
 OR COALESCE(v->>'attempts','')!~'^[0-9]{1,3}$' OR jsonb_typeof(v->'payments') IS DISTINCT FROM 'array'
 THEN RETURN false; END IF;
 v_attempts:=(v->>'attempts')::integer;
 IF v_attempts<1 OR v_attempts>100 OR jsonb_array_length(v->'payments')<>v_attempts THEN RETURN false; END IF;
 FOR e IN SELECT value FROM jsonb_array_elements(v->'payments') LOOP
  IF jsonb_typeof(e) IS DISTINCT FROM 'object' OR (SELECT count(*) FROM jsonb_object_keys(e))<>6
   OR COALESCE(e->>'providerPaymentId','')!~'^pay_[A-Za-z0-9]{1,100}$' OR e->>'providerPaymentId'=ANY(v_payment_ids)
   OR e->>'providerOrderId' IS DISTINCT FROM i.provider_order_id OR e->>'amountMinor' IS DISTINCT FROM j.amount_minor::text
   OR COALESCE(e->>'amountRefundedMinor','')!~'^[0-9]{1,13}$' OR jsonb_typeof(e->'captured') IS DISTINCT FROM 'boolean'
  THEN RETURN false; END IF;
  v_payment_ids:=array_append(v_payment_ids,e->>'providerPaymentId');
  IF e->>'providerPaymentId'=j.provider_payment_id THEN
   IF e->>'status' IS DISTINCT FROM 'refunded' OR e->>'captured' IS DISTINCT FROM 'true' OR e->>'amountRefundedMinor' IS DISTINCT FROM j.amount_minor::text THEN RETURN false; END IF;
   v_capture_count:=v_capture_count+1;
  ELSIF e->>'status' IS DISTINCT FROM 'failed' OR e->>'captured' IS DISTINCT FROM 'false' OR e->>'amountRefundedMinor' IS DISTINCT FROM '0' THEN RETURN false; END IF;
 END LOOP;
 RETURN v_capture_count=1;
EXCEPTION WHEN no_data_found THEN RETURN false;
END $$;

-- Private trust boundary, called only after server fetched terminal order and
-- the complete payment list from actual merchant API; never grant browser.
CREATE FUNCTION marketplace.record_city_commercial_cancel_observation(p_order uuid,p_account text,p_mode text,p_evidence jsonb,p_digest text)
RETURNS uuid LANGUAGE plpgsql SET search_path=pg_catalog,marketplace AS $$
DECLARE o marketplace.orders;i marketplace.commercial_payment_intents;a marketplace.commercial_merchant_accounts;v_id uuid;v_prior marketplace.city_commercial_cancellation_observations;
BEGIN
 SELECT * INTO STRICT o FROM marketplace.orders WHERE id=p_order FOR UPDATE;
 SELECT * INTO STRICT i FROM marketplace.commercial_payment_intents WHERE order_id=o.id FOR UPDATE;
 SELECT * INTO STRICT a FROM marketplace.commercial_merchant_accounts WHERE id=i.merchant_account_id FOR SHARE;
 IF o.order_status<>'CANCEL_REQUESTED' OR a.provider_account_id<>p_account OR a.mode<>p_mode OR p_digest IS NULL OR p_digest!~'^[0-9a-f]{64}$'
 OR jsonb_typeof(p_evidence) IS DISTINCT FROM 'object' OR octet_length(p_evidence::text)>24000
 THEN RAISE EXCEPTION 'commercial_cancel_provider_observation_invalid' USING ERRCODE='42501'; END IF;
 SELECT * INTO v_prior FROM marketplace.city_commercial_cancellation_observations WHERE order_id=p_order AND evidence_sha256=p_digest;
 IF FOUND THEN
  IF v_prior.evidence IS DISTINCT FROM p_evidence THEN RAISE EXCEPTION 'commercial_cancel_observation_conflict'; END IF;
  RETURN v_prior.observation_id;
 END IF;
 INSERT INTO marketplace.city_commercial_cancellation_observations(order_id,payment_id,merchant_account_id,provider_order_id,evidence_sha256,evidence)
 VALUES(o.id,i.payment_id,a.id,i.provider_order_id,p_digest,p_evidence) RETURNING observation_id INTO v_id;
 IF NOT marketplace.city_commercial_cancel_full_refund_safe(v_id) THEN RAISE EXCEPTION 'commercial_cancel_refund_not_reconciled' USING ERRCODE='55000'; END IF;
 RETURN v_id;
END $$;
CREATE FUNCTION gramsetu_payment_runtime.record_cancel_observation(uuid,text,text,jsonb,text)
RETURNS uuid LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ SELECT marketplace.record_city_commercial_cancel_observation($1,$2,$3,$4,$5) $$;
REVOKE ALL ON FUNCTION gramsetu_payment_runtime.record_cancel_observation(uuid,text,text,jsonb,text) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION gramsetu_payment_runtime.record_cancel_observation(uuid,text,text,jsonb,text) TO gramsetu_commercial_payment_runtime;

CREATE FUNCTION marketplace.city_commercial_cancel_money_clear(p_order uuid,p_observation uuid) RETURNS boolean LANGUAGE plpgsql SET search_path=pg_catalog,marketplace AS $$
DECLARE f marketplace.city_commercial_cancellation_reviews;v_fin uuid;v_ops uuid;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM marketplace.commercial_payment_intents WHERE order_id=p_order)
 AND NOT EXISTS(SELECT 1 FROM marketplace.payments WHERE order_id=p_order) THEN RETURN p_observation IS NULL; END IF;
 IF p_observation IS NULL OR NOT marketplace.city_commercial_cancel_full_refund_safe(p_observation)
 OR NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_cancellation_observations WHERE observation_id=p_observation AND order_id=p_order
   AND observed_at>clock_timestamp()-interval '10 minutes') THEN RETURN false; END IF;
 FOR f IN SELECT * FROM marketplace.city_commercial_cancellation_reviews WHERE observation_id=p_observation FOR SHARE LOOP
  PERFORM 1 FROM marketplace.platform_roles WHERE user_id=f.reviewer_user_id AND platform_role=f.review_role AND revoked_at IS NULL AND granted_at<=f.reviewed_at FOR SHARE;
  IF NOT FOUND THEN RETURN false; END IF;
  IF f.review_role='FINANCE' THEN v_fin:=f.reviewer_user_id;ELSE v_ops:=f.reviewer_user_id;END IF;
 END LOOP;
 RETURN v_fin IS NOT NULL AND v_ops IS NOT NULL AND v_fin<>v_ops;
END $$;

-- Close a pre-pack order and release the exact canonical hold once. The existing
-- stock release trigger restores slot capacity in the same transaction.
CREATE FUNCTION marketplace.finish_city_commercial_cancel(p_order uuid,p_observation uuid,p_actor uuid)
RETURNS text LANGUAGE plpgsql SET search_path=pg_catalog,marketplace AS $$
DECLARE o marketplace.orders;c marketplace.city_commercial_checkout_orders;r marketplace.city_commercial_cancellation_requests;h marketplace.stock_reservations;l marketplace.order_lines;v_slot uuid;v_completion marketplace.city_commercial_cancellation_completions;
BEGIN
 SELECT * INTO STRICT o FROM marketplace.orders WHERE id=p_order FOR UPDATE;
 SELECT * INTO STRICT r FROM marketplace.city_commercial_cancellation_requests WHERE order_id=o.id FOR SHARE;
 SELECT * INTO v_completion FROM marketplace.city_commercial_cancellation_completions WHERE order_id=o.id;
 IF FOUND THEN RETURN 'CANCELLED'; END IF;
 IF o.order_status<>'CANCEL_REQUESTED' OR EXISTS(SELECT 1 FROM marketplace.city_commercial_pickup_pack_evidence WHERE order_id=o.id)
 THEN RAISE EXCEPTION 'commercial_cancel_after_packing_denied' USING ERRCODE='55000'; END IF;
 IF NOT marketplace.city_commercial_cancel_money_clear(o.id,p_observation) THEN RETURN 'CANCEL_REQUESTED'; END IF;
 SELECT * INTO STRICT c FROM marketplace.city_commercial_checkout_orders WHERE order_id=o.id FOR SHARE;
 SELECT * INTO STRICT l FROM marketplace.order_lines WHERE order_id=o.id FOR UPDATE;
 SELECT * INTO STRICT h FROM marketplace.stock_reservations WHERE id=c.stock_reservation_id AND order_line_id=l.id FOR UPDATE;
 SELECT slot_id INTO STRICT v_slot FROM marketplace.assisted_pickup_slot_holds WHERE stock_reservation_id=h.id FOR SHARE;
 IF h.consumed_at IS NOT NULL OR h.quantity<>c.quantity OR v_slot<>c.pickup_slot_id OR EXISTS(SELECT 1 FROM marketplace.assisted_pickup_handovers WHERE stock_reservation_id=h.id) THEN RAISE EXCEPTION 'commercial_cancel_custody_mismatch' USING ERRCODE='55000'; END IF;
 INSERT INTO marketplace.city_commercial_cancellation_completions(order_id,request_id,stock_reservation_id,pickup_slot_id,released_quantity,disposition,observation_id,completed_by)
 VALUES(o.id,r.request_id,h.id,v_slot,h.quantity,CASE WHEN p_observation IS NULL THEN 'NO_PROVIDER_INTENT' ELSE 'FULL_REFUND_VERIFIED' END,p_observation,p_actor);
 UPDATE marketplace.orders SET order_status='CANCELLED',updated_at=clock_timestamp() WHERE id=o.id;
 IF h.released_at IS NULL THEN PERFORM marketplace.restore_unconsumed_stock_hold(h.id,'ORDER_TERMINATED',p_actor); END IF;
 UPDATE marketplace.partner_assignments SET assignment_status='CANCELLED' WHERE id IN(SELECT pickup_assignment_id FROM marketplace.assisted_pickup_plans WHERE stock_reservation_id=h.id) AND order_id=o.id AND assignment_status IN('ACCEPTED','ASSIGNED');
 INSERT INTO marketplace.order_events(order_id,previous_status,next_status,actor_user_id,event_note) VALUES(o.id,'CANCEL_REQUESTED','CANCELLED',p_actor,CASE WHEN p_observation IS NULL THEN 'COMMERCIAL_CANCEL_NO_INTENT' ELSE 'COMMERCIAL_CANCEL_FULL_REFUND_VERIFIED' END);
 RETURN 'CANCELLED';
END $$;

CREATE FUNCTION marketplace.request_my_city_commercial_cancel(p_order uuid,p_request uuid,p_reason text,p_confirmed boolean)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor uuid:=marketplace.current_auth_user_id();o marketplace.orders;r marketplace.city_commercial_cancellation_requests;
BEGIN
 IF actor IS NULL OR p_order IS NULL OR p_request IS NULL OR p_reason IS NULL OR p_reason NOT IN('CHANGED_MIND','DUPLICATE_ORDER','OTHER') OR p_confirmed IS DISTINCT FROM true THEN RAISE EXCEPTION 'commercial_cancel_confirmation_required' USING ERRCODE='22023'; END IF;
 SELECT customer_order.* INTO o FROM marketplace.orders customer_order JOIN marketplace.city_commercial_checkout_orders c ON c.order_id=customer_order.id AND c.customer_profile_id=customer_order.customer_profile_id JOIN marketplace.customer_profiles b ON b.id=c.customer_profile_id AND b.user_id=actor
 WHERE customer_order.id=p_order FOR UPDATE OF customer_order;
 IF NOT FOUND THEN RAISE EXCEPTION 'commercial_cancel_owner_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO r FROM marketplace.city_commercial_cancellation_requests WHERE order_id=o.id;
 IF FOUND THEN
  IF r.request_id<>p_request OR r.buyer_user_id<>actor OR r.reason_code<>p_reason THEN RAISE EXCEPTION 'commercial_cancel_conflicting_replay' USING ERRCODE='22023'; END IF;
  IF EXISTS(SELECT 1 FROM marketplace.city_commercial_cancellation_completions WHERE order_id=o.id) THEN RETURN 'CANCELLED'; END IF;
  RETURN marketplace.finish_city_commercial_cancel(o.id,NULL,actor);
 END IF;
 IF o.order_status NOT IN('ORDER_CREATED','SELLER_ACCEPTED','PAYMENT_PENDING') OR EXISTS(SELECT 1 FROM marketplace.city_commercial_pickup_pack_evidence WHERE order_id=o.id)
 THEN RAISE EXCEPTION 'commercial_cancel_after_packing_denied' USING ERRCODE='55000'; END IF;
 INSERT INTO marketplace.city_commercial_cancellation_requests(order_id,request_id,buyer_user_id,prior_order_status,reason_code) VALUES(o.id,p_request,actor,o.order_status,p_reason);
 UPDATE marketplace.orders SET order_status='CANCEL_REQUESTED',updated_at=clock_timestamp() WHERE id=o.id;
 INSERT INTO marketplace.order_events(order_id,previous_status,next_status,actor_user_id,event_note) VALUES(o.id,o.order_status,'CANCEL_REQUESTED',actor,'COMMERCIAL_BUYER_CANCEL_REQUEST');
 RETURN marketplace.finish_city_commercial_cancel(o.id,NULL,actor);
END $$;

CREATE FUNCTION marketplace.review_city_commercial_cancel(p_order uuid,p_observation uuid,p_role text,p_review_sha256 text,p_confirmed boolean)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor uuid:=marketplace.current_auth_user_id();o marketplace.orders;r marketplace.city_commercial_cancellation_requests;prev marketplace.city_commercial_cancellation_reviews;
BEGIN
 IF actor IS NULL OR p_role IS NULL OR p_role NOT IN('FINANCE','OPERATIONS_ADMIN') OR p_review_sha256 IS NULL OR p_review_sha256!~'^[0-9a-f]{64}$' OR p_confirmed IS DISTINCT FROM true THEN RAISE EXCEPTION 'commercial_cancel_review_confirmation_required' USING ERRCODE='22023'; END IF;
 SELECT * INTO STRICT o FROM marketplace.orders WHERE id=p_order FOR UPDATE;
 SELECT * INTO STRICT r FROM marketplace.city_commercial_cancellation_requests WHERE order_id=o.id FOR SHARE;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=actor AND platform_role=p_role AND revoked_at IS NULL FOR SHARE;
 IF NOT FOUND OR actor=r.buyer_user_id OR EXISTS(SELECT 1 FROM marketplace.organisation_members WHERE user_id=actor AND membership_status='ACTIVE' AND (organisation_id=o.seller_organisation_id OR organisation_id IN(SELECT loc.organisation_id FROM marketplace.city_commercial_checkout_orders co JOIN marketplace.inventory_locations loc ON loc.id=co.pickup_location_id WHERE co.order_id=o.id)))
 THEN RAISE EXCEPTION 'commercial_cancel_independent_review_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO prev FROM marketplace.city_commercial_cancellation_reviews WHERE observation_id=p_observation AND review_role=p_role;
 IF FOUND THEN
  IF prev.reviewer_user_id<>actor OR prev.review_sha256<>p_review_sha256 THEN RAISE EXCEPTION 'commercial_cancel_review_conflict' USING ERRCODE='22023'; END IF;
  IF EXISTS(SELECT 1 FROM marketplace.city_commercial_cancellation_completions WHERE order_id=o.id AND observation_id=p_observation) THEN RETURN 'CANCELLED'; END IF;
 ELSE
  IF o.order_status<>'CANCEL_REQUESTED' OR NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_cancellation_observations WHERE observation_id=p_observation AND order_id=o.id AND observed_at>clock_timestamp()-interval '10 minutes')
   OR NOT marketplace.city_commercial_cancel_full_refund_safe(p_observation) THEN RAISE EXCEPTION 'commercial_cancel_observation_expired_or_unreconciled' USING ERRCODE='55000'; END IF;
  INSERT INTO marketplace.city_commercial_cancellation_reviews(observation_id,review_role,reviewer_user_id,review_sha256) VALUES(p_observation,p_role,actor,p_review_sha256);
 END IF;
 RETURN marketplace.finish_city_commercial_cancel(o.id,p_observation,actor);
END $$;

-- Override 0144 guard: OPEN unpaid after expiry is NOT evidence of nonpayable.
-- Protect even pre-existing expiry/release code paths; non-commercial unchanged.
CREATE OR REPLACE FUNCTION marketplace.guard_commercial_stock_payment_release()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,marketplace AS $$
DECLARE v_order uuid;v_obs uuid;
BEGIN
 IF OLD.released_at IS NULL AND NEW.released_at IS NOT NULL THEN
  SELECT l.order_id INTO v_order FROM marketplace.order_lines l JOIN marketplace.commercial_payment_intents i ON i.order_id=l.order_id WHERE l.id=NEW.order_line_id;
  IF FOUND THEN
   SELECT c.observation_id INTO v_obs FROM marketplace.city_commercial_cancellation_completions c
   WHERE c.order_id=v_order AND c.stock_reservation_id=NEW.id AND c.disposition='FULL_REFUND_VERIFIED';
   IF NOT FOUND OR NOT marketplace.city_commercial_cancel_money_clear(v_order,v_obs) THEN RAISE EXCEPTION 'commercial_stock_release_needs_reconciled_payment_review' USING ERRCODE='55000'; END IF;
  END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION marketplace.stock_expiry_requires_payment_review(p_order_id uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,marketplace AS $$
 SELECT EXISTS(SELECT 1 FROM marketplace.commercial_payment_intents WHERE order_id=p_order_id)
 OR EXISTS(SELECT 1 FROM marketplace.payments WHERE order_id=p_order_id AND payment_status IN('AUTHORIZED','CAPTURED','PARTIALLY_REFUNDED'));
$$;
REVOKE ALL ON FUNCTION marketplace.city_commercial_cancel_full_refund_safe(uuid),marketplace.record_city_commercial_cancel_observation(uuid,text,text,jsonb,text),marketplace.city_commercial_cancel_money_clear(uuid,uuid),marketplace.finish_city_commercial_cancel(uuid,uuid,uuid),marketplace.guard_commercial_stock_payment_release(),marketplace.stock_expiry_requires_payment_review(uuid) FROM PUBLIC,anonymous,authenticated;
REVOKE ALL ON FUNCTION marketplace.request_my_city_commercial_cancel(uuid,uuid,text,boolean),marketplace.review_city_commercial_cancel(uuid,uuid,text,text,boolean) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.request_my_city_commercial_cancel(uuid,uuid,text,boolean),marketplace.review_city_commercial_cancel(uuid,uuid,text,text,boolean) TO authenticated;
-- Buyer-visible opaque status. No provider/finance references or staff data.
CREATE FUNCTION marketplace.read_my_city_commercial_cancel(p_order uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor uuid:=marketplace.current_auth_user_id(); result jsonb;
BEGIN
 IF actor IS NULL THEN RAISE EXCEPTION 'commercial_cancel_owner_required' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_checkout_orders c JOIN marketplace.customer_profiles b ON b.id=c.customer_profile_id WHERE c.order_id=p_order AND b.user_id=actor)
 THEN RAISE EXCEPTION 'commercial_cancel_owner_required' USING ERRCODE='42501'; END IF;
 SELECT jsonb_build_object('orderId',r.order_id,'status',CASE WHEN c.order_id IS NULL THEN 'CANCEL_REQUESTED' ELSE 'CANCELLED' END,
  'reason',r.reason_code,'requestedAt',r.requested_at,'paymentDisposition',COALESCE(c.disposition,'REVIEW_REQUIRED'))
 INTO result FROM marketplace.city_commercial_cancellation_requests r LEFT JOIN marketplace.city_commercial_cancellation_completions c ON c.order_id=r.order_id WHERE r.order_id=p_order;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION marketplace.read_my_city_commercial_cancel(uuid) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.read_my_city_commercial_cancel(uuid) TO authenticated;
COMMIT;
