-- 0153 canonical delivered-return refund authorization. Default off; no merchant,
-- policy, refund, worker login, provider call or payout created by migration.
BEGIN;
CREATE TABLE marketplace.city_commercial_refund_release_policies(
 merchant_account_id uuid PRIMARY KEY REFERENCES marketplace.commercial_merchant_accounts(id),
 evidence_sha256 text NOT NULL CHECK(evidence_sha256 ~ '^[0-9a-f]{64}$'),
 finance_reviewer_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 ops_approver_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 approved_at timestamptz NOT NULL CHECK(isfinite(approved_at)),
 valid_until timestamptz NOT NULL CHECK(isfinite(valid_until)),
 enabled boolean NOT NULL DEFAULT false,
 CHECK(finance_reviewer_id<>ops_approver_id AND valid_until>approved_at)
);
CREATE TABLE marketplace.city_commercial_refund_intents(
 refund_id uuid PRIMARY KEY REFERENCES marketplace.refunds(id),
 return_id uuid NOT NULL UNIQUE REFERENCES marketplace.returns(id),
 capture_event_id uuid NOT NULL REFERENCES marketplace.commercial_capture_journal(payment_event_id),
 merchant_account_id uuid NOT NULL REFERENCES marketplace.commercial_merchant_accounts(id),
 approved_quantity numeric(12,3) NOT NULL CHECK(approved_quantity>0 AND approved_quantity<>'NaN'::numeric),
 amount_minor bigint NOT NULL CHECK(amount_minor>0),
 prior_refunded_minor bigint NOT NULL CHECK(prior_refunded_minor>=0),
 pickup_fee_minor bigint NOT NULL CHECK(pickup_fee_minor>=0 AND pickup_fee_minor<=amount_minor),
 approved_by uuid NOT NULL REFERENCES neon_auth."user"(id),
 approved_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 approval_sha256 text NOT NULL CHECK(approval_sha256~'^[0-9a-f]{64}$'),
 policy_sha256 text NOT NULL CHECK(policy_sha256~'^[0-9a-f]{64}$'),
 request_id uuid NOT NULL UNIQUE,
 claim_id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
 state text NOT NULL DEFAULT 'APPROVED' CHECK(state IN('APPROVED','CLAIMED','REVIEW','BOUND')),
 provider_refund_ref text CHECK(provider_refund_ref~'^rfnd_[A-Za-z0-9]{1,100}$'),
 UNIQUE(merchant_account_id,provider_refund_ref)
);
ALTER TABLE marketplace.city_commercial_refund_release_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_commercial_refund_intents ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.city_commercial_refund_release_policies, marketplace.city_commercial_refund_intents FROM PUBLIC,anonymous,authenticated;
CREATE FUNCTION marketplace.guard_city_commercial_refund_intent() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,marketplace AS $$
BEGIN
 IF TG_OP<>'UPDATE' THEN RAISE EXCEPTION 'commercial_refund_intent_immutable'; END IF;
 IF (to_jsonb(NEW)-'state'-'provider_refund_ref') IS DISTINCT FROM (to_jsonb(OLD)-'state'-'provider_refund_ref')
   OR OLD.provider_refund_ref IS NOT NULL AND NEW.provider_refund_ref IS DISTINCT FROM OLD.provider_refund_ref
   OR NOT ((OLD.state='APPROVED' AND NEW.state='CLAIMED') OR
      (OLD.state IN('CLAIMED','REVIEW') AND NEW.state IN('REVIEW','BOUND')) OR
      (OLD.state='BOUND' AND NEW.state='BOUND'))
 THEN RAISE EXCEPTION 'commercial_refund_intent_transition_invalid'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER city_commercial_refund_intent_guard BEFORE UPDATE OR DELETE ON marketplace.city_commercial_refund_intents FOR EACH ROW EXECUTE FUNCTION marketplace.guard_city_commercial_refund_intent();
CREATE TRIGGER city_commercial_refund_intent_no_truncate BEFORE TRUNCATE ON marketplace.city_commercial_refund_intents FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_commercial_payment_rewrite();

-- Current merchant-specific fund release is separately authorized from sales.
-- No real commercial money until account/role/mode and explicit policy match.
CREATE FUNCTION marketplace.city_commercial_refund_policy_current(p_account uuid,p_mode text) RETURNS boolean LANGUAGE plpgsql SET search_path=pg_catalog,marketplace AS $$
DECLARE g marketplace.city_commercial_refund_release_policies;
BEGIN
 PERFORM 1 FROM marketplace.commercial_merchant_accounts WHERE id=p_account FOR SHARE;
 SELECT * INTO g FROM marketplace.city_commercial_refund_release_policies WHERE merchant_account_id=p_account FOR SHARE;
 IF NOT FOUND OR NOT g.enabled OR g.approved_at>clock_timestamp() OR g.valid_until<=clock_timestamp() OR NOT marketplace.commercial_merchant_account_is_current(p_account,p_mode,false) THEN RETURN false; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id IN(g.finance_reviewer_id,g.ops_approver_id) FOR SHARE;
 RETURN EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=g.finance_reviewer_id AND platform_role='FINANCE' AND revoked_at IS NULL AND granted_at<=g.approved_at)
  AND EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=g.ops_approver_id AND platform_role IN('OPERATIONS_ADMIN','SUPER_ADMIN') AND revoked_at IS NULL AND granted_at<=g.approved_at);
END $$;

-- Finance read-calculation and approval use same locked canonical inputs.
-- Exact original line total contains tax; cumulative rounding prevents penny
-- drift. Pickup fee can only be refunded once by explicit historical terms.
CREATE FUNCTION marketplace.city_commercial_refund_quote(p_return_id uuid,p_actor uuid) RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,marketplace AS $$
DECLARE o marketplace.orders;r marketplace.returns;l marketplace.order_lines;rr marketplace.return_receipts;
 p marketplace.payments;i marketplace.commercial_payment_intents;j marketplace.commercial_capture_journal;
 a marketplace.commercial_merchant_accounts;g marketplace.city_commercial_refund_release_policies;
 v_rule text;v_prior_quantity numeric;v_prior_minor bigint;v_prior_fee bigint;v_line_minor bigint;v_fee bigint:=0;v_total bigint;
 v_reviewer uuid;v_receiver uuid;
BEGIN
 IF p_actor IS NULL OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=p_actor AND platform_role='FINANCE' AND revoked_at IS NULL) THEN RAISE EXCEPTION 'commercial_refund_independent_finance_required' USING ERRCODE='42501'; END IF;
 SELECT customer_order.* INTO STRICT o FROM marketplace.orders customer_order JOIN marketplace.returns ret ON ret.order_id=customer_order.id WHERE ret.id=p_return_id FOR UPDATE OF customer_order;
 SELECT * INTO STRICT r FROM marketplace.returns WHERE id=p_return_id FOR UPDATE;
 SELECT * INTO STRICT l FROM marketplace.order_lines WHERE id=r.order_line_id AND order_id=o.id FOR UPDATE;
 SELECT * INTO STRICT rr FROM marketplace.return_receipts WHERE return_id=r.id AND order_line_id=l.id FOR SHARE;
 SELECT * INTO STRICT i FROM marketplace.commercial_payment_intents WHERE order_id=o.id FOR UPDATE;
 SELECT * INTO STRICT p FROM marketplace.payments WHERE id=i.payment_id AND order_id=o.id FOR UPDATE;
 SELECT * INTO STRICT j FROM marketplace.commercial_capture_journal WHERE payment_id=p.id AND credit_account='ORDER_FUNDS_PENDING_ALLOCATION' FOR SHARE;
 SELECT * INTO STRICT a FROM marketplace.commercial_merchant_accounts WHERE id=i.merchant_account_id FOR SHARE;
 IF r.return_status<>'RECEIVED' OR o.order_status NOT IN('RETURN_REQUESTED','RETURNED','DELIVERED') OR NOT marketplace.city_commercial_return_received_is_current(r.id)
  OR p.payment_provider<>'RAZORPAY' OR p.payment_status NOT IN('CAPTURED','PARTIALLY_REFUNDED') OR p.currency<>'INR' OR o.currency<>'INR' OR p.amount<>o.grand_total
  OR j.amount_minor<>p.amount*100 OR j.currency<>p.currency OR j.provider_payment_id IS DISTINCT FROM p.provider_payment_reference OR j.merchant_account_id<>a.id
  OR (SELECT count(*) FROM marketplace.commercial_capture_journal WHERE payment_id=p.id)<>1
  OR EXISTS(SELECT 1 FROM marketplace.payments other WHERE other.order_id=o.id AND other.id<>p.id AND other.payment_status IN('AUTHORIZED','CAPTURED','PARTIALLY_REFUNDED','REFUNDED'))
  OR (SELECT count(*) FROM marketplace.order_lines WHERE order_id=o.id)<>1
  OR l.line_total+o.delivery_fee<>o.grand_total OR rr.quantity<=0 OR rr.quantity>l.quantity
  OR NOT marketplace.city_commercial_refund_policy_current(a.id,a.mode)
  OR EXISTS(SELECT 1 FROM marketplace.commercial_provider_evidence e WHERE e.merchant_account_id=a.id AND e.payment_id IS NULL AND e.evidence->>'event' LIKE 'payment.dispute.%')
 THEN RAISE EXCEPTION 'commercial_refund_source_not_eligible' USING ERRCODE='55000'; END IF;
 SELECT * INTO STRICT g FROM marketplace.city_commercial_refund_release_policies WHERE merchant_account_id=a.id FOR SHARE;
 SELECT reviewer_user_id INTO STRICT v_reviewer FROM marketplace.city_commercial_return_reviews WHERE return_id=r.id FOR SHARE;
 SELECT receiver_user_id INTO STRICT v_receiver FROM marketplace.city_commercial_return_receipt_attestations WHERE return_id=r.id FOR SHARE;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=p_actor AND platform_role='FINANCE' AND revoked_at IS NULL FOR SHARE;
 IF NOT FOUND OR p_actor IN(i.buyer_user_id,v_reviewer,v_receiver) OR EXISTS(SELECT 1 FROM marketplace.organisation_members WHERE organisation_id=o.seller_organisation_id AND user_id=p_actor AND membership_status='ACTIVE')
 THEN RAISE EXCEPTION 'commercial_refund_independent_finance_required' USING ERRCODE='42501'; END IF;
 SELECT pol.pickup_fee_refund_rule INTO STRICT v_rule FROM marketplace.city_commercial_return_requests req JOIN marketplace.city_commercial_return_policies pol ON pol.id=req.policy_id WHERE req.return_id=r.id FOR SHARE OF req,pol;
 IF v_rule NOT IN('NONE','ON_FULL_ORDER_RETURN') THEN RAISE EXCEPTION 'commercial_refund_fee_review_required'; END IF;
 IF EXISTS(SELECT 1 FROM marketplace.refunds old WHERE old.payment_id=p.id AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_refund_intents ri WHERE ri.refund_id=old.id))
  OR EXISTS(SELECT 1 FROM marketplace.city_commercial_refund_intents ri JOIN marketplace.refunds old ON old.id=ri.refund_id WHERE old.payment_id=p.id AND ri.return_id<>r.id AND NOT EXISTS(SELECT 1 FROM marketplace.commercial_refund_journal x WHERE x.refund_id=old.id))
  OR EXISTS(SELECT 1 FROM marketplace.commercial_provider_evidence e WHERE e.payment_id=p.id AND e.result='REVIEW'
   AND NOT EXISTS(SELECT 1 FROM marketplace.commercial_refund_bindings rb JOIN marketplace.commercial_refund_journal x ON x.refund_id=rb.refund_id WHERE rb.provider_refund_id=e.evidence->>'providerRefundId' AND rb.capture_event_id=j.payment_event_id AND e.capture_disposition='DUPLICATE' AND e.refund_disposition='REVIEW' AND e.evidence->>'refundMinor'=x.amount_minor::text AND e.evidence->>'refundCurrency'=x.currency))
 THEN RAISE EXCEPTION 'commercial_refund_unresolved_payment_review'; END IF;
 SELECT COALESCE(sum(ri.approved_quantity),0),COALESCE(sum(ri.amount_minor),0),COALESCE(sum(ri.pickup_fee_minor),0)
 INTO v_prior_quantity,v_prior_minor,v_prior_fee FROM marketplace.city_commercial_refund_intents ri JOIN marketplace.refunds old ON old.id=ri.refund_id WHERE old.payment_id=p.id AND ri.return_id<>r.id;
 IF v_prior_minor<>(SELECT COALESCE(sum(amount_minor),0) FROM marketplace.commercial_refund_journal WHERE capture_event_id=j.payment_event_id)
  OR v_prior_quantity+rr.quantity>l.quantity THEN RAISE EXCEPTION 'commercial_refund_prior_value_mismatch'; END IF;
 v_line_minor:=round(l.line_total*100*(v_prior_quantity+rr.quantity)/l.quantity)::bigint-round(l.line_total*100*v_prior_quantity/l.quantity)::bigint;
 IF v_rule='ON_FULL_ORDER_RETURN' AND v_prior_quantity+rr.quantity=l.quantity AND v_prior_fee=0 THEN v_fee:=(o.delivery_fee*100)::bigint; END IF;
 v_total:=v_line_minor+v_fee;
 IF v_total<=0 OR v_prior_minor+v_total>j.amount_minor THEN RAISE EXCEPTION 'commercial_refund_amount_invalid'; END IF;
 RETURN jsonb_build_object('returnId',r.id,'paymentId',p.id,'orderId',o.id,'merchantAccountId',a.id,'captureEventId',j.payment_event_id,
 'amountMinor',v_total,'quantity',rr.quantity,'priorRefundedMinor',v_prior_minor,'pickupFeeMinor',v_fee,'policySha256',g.evidence_sha256,'currency','INR');
END $$;

CREATE FUNCTION marketplace.quote_my_city_commercial_refund(p_return_id uuid) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT marketplace.city_commercial_refund_quote(p_return_id,marketplace.current_auth_user_id());
$$;
CREATE FUNCTION marketplace.approve_my_city_commercial_refund(p_return_id uuid,p_request_id uuid,p_expected_minor bigint,p_evidence_sha256 text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE q jsonb;v_actor uuid:=marketplace.current_auth_user_id();old marketplace.city_commercial_refund_intents;v_refund uuid:=gen_random_uuid();
BEGIN
 IF v_actor IS NULL OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=v_actor AND platform_role='FINANCE' AND revoked_at IS NULL) OR p_request_id IS NULL OR p_expected_minor IS NULL OR p_expected_minor<=0 OR p_evidence_sha256 IS NULL OR p_evidence_sha256!~'^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'commercial_refund_approval_invalid'; END IF;
 -- Same order lock protects replay/approval against concurrent returns/refunds.
 PERFORM 1 FROM marketplace.orders o JOIN marketplace.returns r ON r.order_id=o.id WHERE r.id=p_return_id FOR UPDATE OF o;
 SELECT * INTO old FROM marketplace.city_commercial_refund_intents WHERE return_id=p_return_id;
 IF FOUND THEN
  IF old.request_id=p_request_id AND old.approved_by=v_actor AND old.amount_minor=p_expected_minor AND old.approval_sha256=p_evidence_sha256 THEN RETURN old.refund_id; END IF;
  RAISE EXCEPTION 'commercial_refund_approval_conflict';
 END IF;
 q:=marketplace.city_commercial_refund_quote(p_return_id,v_actor);
 IF (q->>'amountMinor')::bigint<>p_expected_minor THEN RAISE EXCEPTION 'commercial_refund_quote_changed'; END IF;
 INSERT INTO marketplace.refunds(id,payment_id,order_id,amount,refund_status,idempotency_key) VALUES(v_refund,(q->>'paymentId')::uuid,(q->>'orderId')::uuid,p_expected_minor::numeric/100,'APPROVED','commercial_return:'||p_return_id);
 INSERT INTO marketplace.city_commercial_refund_intents(refund_id,return_id,capture_event_id,merchant_account_id,approved_quantity,amount_minor,prior_refunded_minor,pickup_fee_minor,approved_by,approval_sha256,policy_sha256,request_id)
 VALUES(v_refund,p_return_id,(q->>'captureEventId')::uuid,(q->>'merchantAccountId')::uuid,(q->>'quantity')::numeric,p_expected_minor,(q->>'priorRefundedMinor')::bigint,(q->>'pickupFeeMinor')::bigint,v_actor,p_evidence_sha256,q->>'policySha256',p_request_id);
 RETURN v_refund;
END $$;

CREATE FUNCTION marketplace.commercial_refund_worker_view(p_refund uuid,p_account text,p_mode text) RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog,marketplace AS $$
 SELECT jsonb_build_object('provider','RAZORPAY','mode',a.mode,'accountId',a.provider_account_id,
 'refundId',r.id,'paymentId',r.payment_id,'orderId',r.order_id,'claimId',ri.claim_id,
 'providerOrderId',pi.provider_order_id,'providerPaymentId',j.provider_payment_id,
 'providerRefundId',ri.provider_refund_ref,'amountMinor',ri.amount_minor,'paymentAmountMinor',j.amount_minor,'priorRefundedMinor',ri.prior_refunded_minor,
 'currency',j.currency,'state',CASE WHEN x.refund_id IS NOT NULL AND r.refund_status='REFUNDED' THEN 'REFUNDED' WHEN ri.state='CLAIMED' THEN 'WORKING' ELSE ri.state END)
 FROM marketplace.city_commercial_refund_intents ri JOIN marketplace.refunds r ON r.id=ri.refund_id
 JOIN marketplace.commercial_capture_journal j ON j.payment_event_id=ri.capture_event_id AND j.payment_id=r.payment_id
 JOIN marketplace.commercial_payment_intents pi ON pi.payment_id=r.payment_id AND pi.order_id=r.order_id
 JOIN marketplace.commercial_merchant_accounts a ON a.id=ri.merchant_account_id AND a.id=j.merchant_account_id
 LEFT JOIN marketplace.commercial_refund_journal x ON x.refund_id=r.id
 WHERE r.id=p_refund AND a.provider_account_id=p_account AND a.mode=p_mode;
$$;

CREATE FUNCTION marketplace.commercial_refund_worker_claim(p_refund uuid,p_account text,p_mode text) RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,marketplace AS $$
DECLARE v marketplace.city_commercial_refund_intents;r marketplace.refunds;q jsonb;w jsonb;
BEGIN
 PERFORM 1 FROM marketplace.orders o JOIN marketplace.refunds rf ON rf.order_id=o.id WHERE rf.id=p_refund FOR UPDATE OF o;
 SELECT * INTO STRICT r FROM marketplace.refunds WHERE id=p_refund FOR UPDATE;
 SELECT * INTO STRICT v FROM marketplace.city_commercial_refund_intents WHERE refund_id=p_refund FOR UPDATE;
 w:=marketplace.commercial_refund_worker_view(p_refund,p_account,p_mode);
 IF w IS NULL THEN RAISE EXCEPTION 'commercial_refund_worker_scope_mismatch'; END IF;
 IF v.state<>'APPROVED' THEN RETURN w; END IF;
 q:=marketplace.city_commercial_refund_quote(v.return_id,v.approved_by);
 IF (q->>'amountMinor')::bigint<>v.amount_minor OR (q->>'priorRefundedMinor')::bigint<>v.prior_refunded_minor OR q->>'policySha256'<>v.policy_sha256 OR r.refund_status<>'APPROVED'
 THEN RAISE EXCEPTION 'commercial_refund_claim_revalidation_failed'; END IF;
 UPDATE marketplace.city_commercial_refund_intents SET state='CLAIMED' WHERE refund_id=p_refund;
 UPDATE marketplace.refunds SET refund_status='PROCESSING' WHERE id=p_refund;
 RETURN w||jsonb_build_object('state','CLAIMED');
END $$;

CREATE FUNCTION marketplace.commercial_refund_worker_mark_review(p_refund uuid,p_claim uuid,p_account text,p_mode text,p_provider_ref text)
RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,marketplace AS $$
BEGIN
 PERFORM 1 FROM marketplace.orders o JOIN marketplace.refunds rf ON rf.order_id=o.id WHERE rf.id=p_refund FOR UPDATE OF o;
 IF marketplace.commercial_refund_worker_view(p_refund,p_account,p_mode) IS NULL THEN RAISE EXCEPTION 'commercial_refund_worker_scope_mismatch'; END IF;
 UPDATE marketplace.city_commercial_refund_intents SET state='REVIEW',provider_refund_ref=COALESCE(provider_refund_ref,p_provider_ref)
 WHERE refund_id=p_refund AND claim_id=p_claim AND state IN('CLAIMED','REVIEW') AND (provider_refund_ref IS NULL OR p_provider_ref IS NULL OR provider_refund_ref=p_provider_ref);
 IF NOT FOUND AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_refund_intents WHERE refund_id=p_refund AND claim_id=p_claim AND state='BOUND') THEN RAISE EXCEPTION 'commercial_refund_review_conflict'; END IF;
END $$;

CREATE FUNCTION marketplace.commercial_refund_worker_bind(p_refund uuid,p_claim uuid,p_account text,p_mode text,p_provider_ref text,p_amount bigint,p_receipt text)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,marketplace AS $$
DECLARE v marketplace.city_commercial_refund_intents;r marketplace.refunds;w jsonb;
BEGIN
 PERFORM 1 FROM marketplace.orders o JOIN marketplace.refunds rf ON rf.order_id=o.id WHERE rf.id=p_refund FOR UPDATE OF o;
 SELECT * INTO STRICT r FROM marketplace.refunds WHERE id=p_refund FOR UPDATE;
 SELECT * INTO STRICT v FROM marketplace.city_commercial_refund_intents WHERE refund_id=p_refund FOR UPDATE;
 w:=marketplace.commercial_refund_worker_view(p_refund,p_account,p_mode);
 IF w IS NULL OR v.claim_id<>p_claim OR v.amount_minor<>p_amount OR p_provider_ref IS NULL OR p_provider_ref!~'^rfnd_[A-Za-z0-9]{1,100}$'
  OR p_receipt IS DISTINCT FROM 'gr_'||substr(encode(sha256(convert_to(p_refund::text,'UTF8')),'hex'),1,36)
  OR (v.provider_refund_ref IS NOT NULL AND v.provider_refund_ref<>p_provider_ref)
 THEN RAISE EXCEPTION 'commercial_refund_provider_binding_invalid'; END IF;
 IF v.state='BOUND' THEN RETURN w; END IF;
 IF v.state NOT IN('CLAIMED','REVIEW') OR r.refund_status<>'PROCESSING' THEN RAISE EXCEPTION 'commercial_refund_binding_state_invalid'; END IF;
 -- A verified response for already-issued funds must be retained even after a
 -- sales/release policy stop. 0144 still checks merchant verification and finance
 -- authority for journal posting; no new outbound refund occurs here.
 INSERT INTO marketplace.commercial_refund_bindings(refund_id,capture_event_id,merchant_account_id,provider_refund_id,approved_by,approved_at,approval_sha256)
 VALUES(p_refund,v.capture_event_id,v.merchant_account_id,p_provider_ref,v.approved_by,v.approved_at,v.approval_sha256);
 UPDATE marketplace.refunds SET provider_refund_reference=p_provider_ref WHERE id=p_refund;
 UPDATE marketplace.city_commercial_refund_intents SET state='BOUND',provider_refund_ref=p_provider_ref WHERE refund_id=p_refund;
 RETURN marketplace.commercial_refund_worker_view(p_refund,p_account,p_mode);
END $$;

CREATE FUNCTION marketplace.commercial_refund_worker_finalize(p_refund uuid,p_account text,p_mode text)
RETURNS boolean LANGUAGE plpgsql SET search_path=pg_catalog,marketplace AS $$
DECLARE v marketplace.city_commercial_refund_intents; r marketplace.refunds; w jsonb;
BEGIN
 PERFORM 1 FROM marketplace.orders o JOIN marketplace.refunds rf ON rf.order_id=o.id WHERE rf.id=p_refund FOR UPDATE OF o;
 w:=marketplace.commercial_refund_worker_view(p_refund,p_account,p_mode);
 IF w IS NULL OR w->>'state'<>'REFUNDED' THEN RETURN false; END IF;
 SELECT * INTO STRICT v FROM marketplace.city_commercial_refund_intents WHERE refund_id=p_refund;
 SELECT * INTO STRICT r FROM marketplace.refunds WHERE id=p_refund FOR UPDATE;
 -- Only journal-confirmed refund resolves return; stock stays quarantined.
 UPDATE marketplace.returns SET return_status='CLOSED',resolution_note='Commercial provider refund confirmed; quarantine retained' WHERE id=v.return_id AND order_id=r.order_id AND return_status='RECEIVED';
 RETURN EXISTS(SELECT 1 FROM marketplace.returns WHERE id=v.return_id AND return_status='CLOSED');
END $$;

REVOKE ALL ON FUNCTION marketplace.guard_city_commercial_refund_intent(),marketplace.city_commercial_refund_policy_current(uuid,text),marketplace.city_commercial_refund_quote(uuid,uuid),marketplace.commercial_refund_worker_view(uuid,text,text),marketplace.commercial_refund_worker_claim(uuid,text,text),marketplace.commercial_refund_worker_mark_review(uuid,uuid,text,text,text),marketplace.commercial_refund_worker_bind(uuid,uuid,text,text,text,bigint,text),marketplace.commercial_refund_worker_finalize(uuid,text,text) FROM PUBLIC,anonymous,authenticated;
REVOKE ALL ON FUNCTION marketplace.quote_my_city_commercial_refund(uuid),marketplace.approve_my_city_commercial_refund(uuid,uuid,bigint,text) FROM PUBLIC,anonymous;
GRANT EXECUTE ON FUNCTION marketplace.quote_my_city_commercial_refund(uuid),marketplace.approve_my_city_commercial_refund(uuid,uuid,bigint,text) TO authenticated;
-- Separate least-privilege REFUND worker, not browser/payment runtime.
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='gramsetu_commercial_refund_worker') THEN RAISE EXCEPTION 'preexisting_refund_worker_role_requires_review'; END IF;
 CREATE ROLE gramsetu_commercial_refund_worker NOLOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS;
END $$;
CREATE SCHEMA gramsetu_refund_runtime;
REVOKE ALL ON SCHEMA gramsetu_refund_runtime FROM PUBLIC,anonymous,authenticated;
GRANT USAGE ON SCHEMA gramsetu_refund_runtime TO gramsetu_commercial_refund_worker;
ALTER DEFAULT PRIVILEGES IN SCHEMA gramsetu_refund_runtime REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
CREATE FUNCTION gramsetu_refund_runtime.view(uuid,text,text) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ SELECT marketplace.commercial_refund_worker_view($1,$2,$3) $$;
REVOKE ALL ON FUNCTION gramsetu_refund_runtime.view(uuid,text,text) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION gramsetu_refund_runtime.view(uuid,text,text) TO gramsetu_commercial_refund_worker;
CREATE FUNCTION gramsetu_refund_runtime.claim(uuid,text,text) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ SELECT marketplace.commercial_refund_worker_claim($1,$2,$3) $$;
REVOKE ALL ON FUNCTION gramsetu_refund_runtime.claim(uuid,text,text) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION gramsetu_refund_runtime.claim(uuid,text,text) TO gramsetu_commercial_refund_worker;
CREATE FUNCTION gramsetu_refund_runtime.mark_review(uuid,uuid,text,text,text) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ SELECT marketplace.commercial_refund_worker_mark_review($1,$2,$3,$4,$5) $$;
REVOKE ALL ON FUNCTION gramsetu_refund_runtime.mark_review(uuid,uuid,text,text,text) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION gramsetu_refund_runtime.mark_review(uuid,uuid,text,text,text) TO gramsetu_commercial_refund_worker;
CREATE FUNCTION gramsetu_refund_runtime.bind(uuid,uuid,text,text,text,bigint,text) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ SELECT marketplace.commercial_refund_worker_bind($1,$2,$3,$4,$5,$6,$7) $$;
REVOKE ALL ON FUNCTION gramsetu_refund_runtime.bind(uuid,uuid,text,text,text,bigint,text) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION gramsetu_refund_runtime.bind(uuid,uuid,text,text,text,bigint,text) TO gramsetu_commercial_refund_worker;
CREATE FUNCTION gramsetu_refund_runtime.finalize(uuid,text,text) RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ SELECT marketplace.commercial_refund_worker_finalize($1,$2,$3) $$;
REVOKE ALL ON FUNCTION gramsetu_refund_runtime.finalize(uuid,text,text) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION gramsetu_refund_runtime.finalize(uuid,text,text) TO gramsetu_commercial_refund_worker;
CREATE FUNCTION gramsetu_refund_runtime.record_evidence(p_refund uuid,p_account text,p_mode text,p_event text,p_digest text,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE w jsonb;
BEGIN
 w:=marketplace.commercial_refund_worker_view(p_refund,p_account,p_mode);
 IF w IS NULL OR w->>'state' NOT IN('BOUND','REFUNDED') OR p_data->>'refundId' IS DISTINCT FROM p_refund::text
  OR p_data->>'providerRefundId' IS DISTINCT FROM w->>'providerRefundId' OR p_data->>'providerPaymentId' IS DISTINCT FROM w->>'providerPaymentId'
  OR p_data->>'providerOrderId' IS DISTINCT FROM w->>'providerOrderId' OR p_data->>'refundMinor' IS DISTINCT FROM w->>'amountMinor'
  OR (p_data->>'refundState'='processed' AND p_data->>'amountRefundedMinor' IS DISTINCT FROM ((w->>'priorRefundedMinor')::bigint+(w->>'amountMinor')::bigint)::text)
 THEN RAISE EXCEPTION 'commercial_refund_worker_evidence_scope_mismatch'; END IF;
 RETURN marketplace.commercial_gateway_record_evidence(p_account,p_mode,'REFUND_QUERY',p_event,p_digest,(w->>'paymentId')::uuid,(w->>'orderId')::uuid,p_data);
END $$;
REVOKE ALL ON FUNCTION gramsetu_refund_runtime.record_evidence(uuid,text,text,text,text,jsonb) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION gramsetu_refund_runtime.record_evidence(uuid,text,text,text,text,jsonb) TO gramsetu_commercial_refund_worker;
DO $$ BEGIN
 IF has_schema_privilege('gramsetu_commercial_refund_worker','marketplace','USAGE') OR has_schema_privilege('authenticated','gramsetu_refund_runtime','USAGE') OR has_schema_privilege('anonymous','gramsetu_refund_runtime','USAGE') THEN RAISE EXCEPTION 'commercial_refund_worker_acl_invalid'; END IF;
END $$;
COMMIT;
