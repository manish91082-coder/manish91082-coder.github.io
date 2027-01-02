-- 0174: one existing canonical gateway; no parallel payment tables, no
-- real-capable home payments. Mode=test ONLY on disposable DB via 0172.
BEGIN;
CREATE FUNCTION marketplace.commercial_gateway_order_context(p_order uuid)
RETURNS TABLE(merchant_scope_id uuid,mode text,amount_minor bigint)
LANGUAGE sql STABLE SET search_path=pg_catalog,marketplace AS $$
 SELECT q.merchant_scope_id,q.mode,q.amount_minor FROM marketplace.city_commercial_checkout_orders q
 WHERE q.order_id=p_order AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_home_checkout_orders h WHERE h.order_id=p_order)
 UNION ALL
 SELECT h.merchant_scope_id,h.mode,h.amount_minor FROM marketplace.city_commercial_home_gateway_context(p_order) h
 WHERE h.mode='test' AND marketplace.commercial_payment_mode_matches_database('test')
 AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_checkout_orders q WHERE q.order_id=p_order)
$$;

CREATE OR REPLACE FUNCTION marketplace.commercial_order_is_current(p_order uuid,p_for_new_payment boolean)
RETURNS boolean LANGUAGE plpgsql SET search_path=pg_catalog,marketplace
AS $$
BEGIN
 -- Historical distinct home order context must exist; current eligibility is
 -- rechecked by its exact actor/contract/lot/route/slot/hold predicates.
 IF EXISTS(SELECT 1 FROM marketplace.city_commercial_home_checkout_orders WHERE order_id=p_order) THEN
   IF NOT EXISTS(SELECT 1 FROM marketplace.commercial_gateway_order_context(p_order) c
    JOIN marketplace.orders o ON o.id=p_order
    WHERE c.mode='test' AND c.amount_minor=o.grand_total*100 AND o.currency='INR'
    AND NOT EXISTS(SELECT 1 FROM marketplace.franchise_sandbox_pickup_submissions x WHERE x.order_id=o.id)
    AND NOT EXISTS(SELECT 1 FROM marketplace.gaon_saathi_sandbox_order_submissions x WHERE x.order_id=o.id)
    AND NOT EXISTS(SELECT 1 FROM marketplace.payments p WHERE p.order_id=o.id AND p.payment_provider='GRAMSETU_SANDBOX')
    AND o.order_number NOT LIKE 'GS-FRANCHISE-QA-%' AND o.idempotency_key NOT LIKE 'franchise-sandbox:%'
    AND marketplace.commercial_merchant_scope_is_current(c.merchant_scope_id,o.seller_organisation_id,c.mode,p_for_new_payment))
   THEN RETURN false; END IF;
   IF p_for_new_payment THEN RETURN COALESCE(marketplace.city_commercial_home_order_payment_eligible(p_order),false); END IF;
   RETURN COALESCE(marketplace.city_commercial_home_order_fulfilment_eligible(p_order),false);
 END IF;
 IF to_regclass('marketplace.city_commercial_checkout_orders') IS NULL
  OR to_regclass('marketplace.city_commercial_seller_acceptances') IS NULL
  OR to_regprocedure('marketplace.city_commercial_order_payment_eligible(uuid)') IS NULL
  OR to_regprocedure('marketplace.city_commercial_order_fulfilment_eligible(uuid)') IS NULL THEN RETURN false; END IF;
 IF NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_checkout_orders q
  JOIN marketplace.city_commercial_seller_acceptances a ON a.order_id=q.order_id
  JOIN marketplace.orders o ON o.id=q.order_id AND o.customer_profile_id=q.customer_profile_id AND o.seller_organisation_id=q.seller_organisation_id
  WHERE q.order_id=p_order AND q.eligible_until>clock_timestamp()
   AND q.amount_minor=o.grand_total*100 AND o.currency='INR'
   AND marketplace.commercial_payment_mode_matches_database(q.mode)
   AND NOT EXISTS(SELECT 1 FROM marketplace.franchise_sandbox_pickup_submissions x WHERE x.order_id=o.id)
   AND NOT EXISTS(SELECT 1 FROM marketplace.gaon_saathi_sandbox_order_submissions x WHERE x.order_id=o.id)
   AND NOT EXISTS(SELECT 1 FROM marketplace.payments p WHERE p.order_id=o.id AND p.payment_provider='GRAMSETU_SANDBOX')
   AND o.order_number NOT LIKE 'GS-FRANCHISE-QA-%'
   AND o.idempotency_key NOT LIKE 'franchise-sandbox:%'
   AND marketplace.commercial_merchant_scope_is_current(q.merchant_scope_id,o.seller_organisation_id,q.mode,p_for_new_payment)
 ) THEN RETURN false; END IF;
 IF p_for_new_payment THEN RETURN COALESCE(marketplace.city_commercial_order_payment_eligible(p_order),false); END IF;
 RETURN COALESCE(marketplace.city_commercial_order_fulfilment_eligible(p_order),false);
END $$;

CREATE OR REPLACE FUNCTION marketplace.commercial_gateway_claim_intent(p_user_id uuid,p_order_id uuid,p_provider_account_id text,p_mode text)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,marketplace
AS $$
DECLARE o marketplace.orders; i marketplace.commercial_payment_intents; a marketplace.commercial_merchant_accounts;
 s marketplace.commercial_merchant_seller_scopes; v_scope uuid; v_mode text; v_minor bigint; v_payment uuid:=gen_random_uuid(); v_receipt text;
BEGIN
 SELECT * INTO STRICT o FROM marketplace.orders WHERE id=p_order_id FOR UPDATE;
 IF NOT EXISTS(SELECT 1 FROM marketplace.customer_profiles c WHERE c.id=o.customer_profile_id AND c.user_id=p_user_id)
 THEN RAISE EXCEPTION 'commercial_order_owner_required' USING ERRCODE='42501'; END IF;
 IF to_regclass('marketplace.city_commercial_checkout_orders') IS NULL THEN RAISE EXCEPTION 'commercial_checkout_not_installed'; END IF;
 SELECT merchant_scope_id,mode,amount_minor INTO STRICT v_scope,v_mode,v_minor
 FROM marketplace.commercial_gateway_order_context(o.id);
 IF v_mode<>p_mode OR v_minor<>o.grand_total*100 OR o.currency<>'INR' OR v_minor<100
 THEN RAISE EXCEPTION 'commercial_order_terms_changed'; END IF;
 SELECT * INTO STRICT s FROM marketplace.commercial_merchant_seller_scopes WHERE id=v_scope FOR SHARE;
 SELECT * INTO STRICT a FROM marketplace.commercial_merchant_accounts WHERE id=s.merchant_account_id FOR SHARE;
 IF a.mode<>p_mode OR a.provider_account_id<>p_provider_account_id
   OR NOT marketplace.lock_commercial_merchant_scope_current(s.id,o.seller_organisation_id,p_mode,true)
 THEN RAISE EXCEPTION 'commercial_merchant_scope_denied' USING ERRCODE='42501'; END IF;
 SELECT * INTO i FROM marketplace.commercial_payment_intents WHERE order_id=o.id FOR UPDATE;
 IF FOUND THEN
   IF i.buyer_user_id<>p_user_id OR i.merchant_scope_id<>s.id OR i.merchant_account_id<>a.id
    THEN RAISE EXCEPTION 'commercial_intent_scope_changed'; END IF;
   IF i.state='OPEN' AND (o.order_status<>'PAYMENT_PENDING' OR NOT marketplace.commercial_order_is_current(o.id,false)
    OR NOT EXISTS(SELECT 1 FROM marketplace.payments p WHERE p.id=i.payment_id AND p.payment_status='PENDING')
    OR EXISTS(SELECT 1 FROM marketplace.commercial_capture_journal j WHERE j.payment_id=i.payment_id))
     THEN RAISE EXCEPTION 'commercial_existing_payment_not_open'; END IF;
   RETURN marketplace.commercial_gateway_binding(i.payment_id);
 END IF;
 IF o.order_status<>'SELLER_ACCEPTED' OR NOT marketplace.commercial_order_is_current(o.id,true)
  OR EXISTS(SELECT 1 FROM marketplace.payments p WHERE p.order_id=o.id)
 THEN RAISE EXCEPTION 'commercial_payment_not_eligible' USING ERRCODE='55000'; END IF;
 v_receipt:='gs_'||left(encode(sha256(convert_to(v_payment::text,'UTF8')),'hex'),36);
 INSERT INTO marketplace.payments(id,order_id,payment_provider,amount,currency,payment_status,idempotency_key)
 VALUES(v_payment,o.id,'RAZORPAY',o.grand_total,o.currency,'PENDING','commercial-razorpay:'||o.id);
 INSERT INTO marketplace.commercial_payment_intents(payment_id,order_id,merchant_scope_id,merchant_account_id,buyer_user_id,receipt)
 VALUES(v_payment,o.id,s.id,a.id,p_user_id,v_receipt);
 UPDATE marketplace.orders SET order_status='PAYMENT_PENDING',updated_at=clock_timestamp() WHERE id=o.id AND order_status='SELLER_ACCEPTED';
 INSERT INTO marketplace.order_events(order_id,previous_status,next_status,actor_user_id,event_note)
 VALUES(o.id,'SELLER_ACCEPTED','PAYMENT_PENDING',p_user_id,'COMMERCIAL_PROVIDER_INTENT_CLAIMED');
 RETURN marketplace.commercial_gateway_binding(v_payment) || jsonb_build_object('state','CLAIMED');
END $$;

CREATE OR REPLACE FUNCTION marketplace.commercial_gateway_record_evidence(
 p_provider_account_id text,p_mode text,p_kind text,p_provider_event_id text,p_digest text,
 p_payment_id uuid,p_order_id uuid,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,marketplace
AS $$
DECLARE a marketplace.commercial_merchant_accounts; o marketplace.orders; p marketplace.payments;
 i marketplace.commercial_payment_intents; v_prior marketplace.commercial_provider_evidence;
 v_capture marketplace.commercial_capture_journal; v_refund marketplace.refunds;
 v_refund_binding marketplace.commercial_refund_bindings; v_refunded bigint;
 v_source text; v_event_id uuid; v_evidence_id uuid; v_pay_ref text; v_provider_order text;
 v_amount bigint; v_currency char(3); v_total_refunded bigint; v_state text; v_captured boolean;
 v_refund_id uuid; v_refund_ref text; v_refund_amount bigint; v_refund_state text; v_refund_currency char(3);
 v_capture_disposition text:='NONE'; v_refund_disposition text:='NONE';
 v_result text:='COMMITTED'; v_post_capture boolean:=false; v_post_refund boolean:=false;
 v_credit text; v_prior_capture_count integer; v_exact boolean;
BEGIN
 IF p_kind NOT IN('PAYMENT_FETCH','REFUND_FETCH','CHECKOUT_FETCH','REFUND_QUERY','UNBOUND_PROVIDER_EVENT','PROVIDER_REVIEW')
  OR p_provider_event_id IS NULL OR p_provider_event_id !~ '^[A-Za-z0-9_-]{1,180}$'
  OR p_digest IS NULL OR p_digest !~ '^[0-9a-f]{64}$'
  OR jsonb_typeof(p_data) IS DISTINCT FROM 'object' OR octet_length(p_data::text)>4096
  OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_data) AS k
   WHERE k NOT IN('providerPaymentId','providerOrderId','amountMinor','currency','providerState','captured',
     'amountRefundedMinor','captureCandidate','providerRefundId','refundId','refundMinor','refundCurrency','refundState','refundCandidate','event'))
  OR (p_data?'event' AND (jsonb_typeof(p_data->'event') IS DISTINCT FROM 'string' OR p_data->>'event' !~ '^[a-z.]{1,64}$'))
  OR (p_payment_id IS NULL)<>(p_order_id IS NULL)
 THEN RAISE EXCEPTION 'commercial_provider_evidence_invalid' USING ERRCODE='22023'; END IF;
 v_source:=CASE p_kind WHEN 'CHECKOUT_FETCH' THEN 'CHECKOUT' WHEN 'REFUND_QUERY' THEN 'REFUND_QUERY' ELSE 'WEBHOOK' END;
 SELECT * INTO STRICT a FROM marketplace.commercial_merchant_accounts WHERE provider='RAZORPAY'
  AND mode=p_mode AND provider_account_id=p_provider_account_id;
 IF NOT marketplace.commercial_merchant_account_is_current(a.id,p_mode,false)
 THEN RAISE EXCEPTION 'commercial_verification_disabled' USING ERRCODE='42501'; END IF;

 -- Serialize canonical updates and holds using order before payment and actor/scope.
 IF p_payment_id IS NOT NULL THEN
   SELECT * INTO STRICT o FROM marketplace.orders WHERE id=p_order_id FOR UPDATE;
   SELECT * INTO STRICT p FROM marketplace.payments WHERE id=p_payment_id AND order_id=o.id FOR UPDATE;
   SELECT * INTO STRICT i FROM marketplace.commercial_payment_intents WHERE payment_id=p.id AND order_id=o.id FOR UPDATE;
   IF i.merchant_account_id<>a.id OR p.payment_provider<>'RAZORPAY' OR i.provider_order_id IS NULL
      OR p_kind IN('UNBOUND_PROVIDER_EVENT','PROVIDER_REVIEW')
      OR to_regclass('marketplace.city_commercial_checkout_orders') IS NULL
   THEN RAISE EXCEPTION 'commercial_evidence_payment_scope_mismatch' USING ERRCODE='42501'; END IF;
   IF NOT EXISTS(SELECT 1 FROM marketplace.commercial_gateway_order_context(o.id) q WHERE q.merchant_scope_id=i.merchant_scope_id AND q.mode=p_mode AND q.amount_minor=p.amount*100)
   THEN RAISE EXCEPTION 'commercial_evidence_provenance_mismatch' USING ERRCODE='42501'; END IF;
 END IF;
 PERFORM 1 FROM marketplace.commercial_merchant_accounts WHERE id=a.id FOR SHARE;
 IF NOT marketplace.commercial_merchant_account_is_current(a.id,p_mode,false)
 THEN RAISE EXCEPTION 'commercial_verification_disabled' USING ERRCODE='42501'; END IF;

 SELECT * INTO v_prior FROM marketplace.commercial_provider_evidence WHERE merchant_account_id=a.id AND source=v_source
    AND provider_event_id=p_provider_event_id;
 IF FOUND THEN
   IF v_prior.digest<>p_digest OR v_prior.payment_id IS DISTINCT FROM p_payment_id OR v_prior.order_id IS DISTINCT FROM p_order_id
     THEN RAISE EXCEPTION 'commercial_event_conflicting_replay' USING ERRCODE='22023'; END IF;
   RETURN jsonb_build_object('result','DUPLICATE');
 END IF;
 IF EXISTS(SELECT 1 FROM marketplace.commercial_provider_evidence WHERE merchant_account_id=a.id AND source=v_source AND digest=p_digest)
 THEN RETURN jsonb_build_object('result','DUPLICATE'); END IF;

 IF p_payment_id IS NULL THEN
   -- Retain only type and canonical-shaped references. Raw events/PII never stored.
   IF p_kind NOT IN('UNBOUND_PROVIDER_EVENT','PROVIDER_REVIEW')
      OR NOT p_data?'event'
      OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_data) AS k WHERE k NOT IN('event','providerPaymentId','providerOrderId','refundId'))
      OR (p_data?'providerPaymentId' AND COALESCE(p_data->>'providerPaymentId','') !~ '^pay_[A-Za-z0-9]{1,100}$')
      OR (p_data?'providerOrderId' AND COALESCE(p_data->>'providerOrderId','') !~ '^order_[A-Za-z0-9]{1,100}$')
      OR (p_data?'refundId' AND p_data->>'refundId' IS NOT NULL AND p_data->>'refundId' !~ '^rfnd_[A-Za-z0-9]{1,100}$')
   THEN RAISE EXCEPTION 'commercial_unbound_review_invalid'; END IF;
   v_result:='REVIEW';
 ELSE
   v_pay_ref:=p_data->>'providerPaymentId'; v_provider_order:=p_data->>'providerOrderId';
   IF v_pay_ref IS NULL OR v_pay_ref !~ '^pay_[A-Za-z0-9]{1,100}$'
      OR v_provider_order IS DISTINCT FROM i.provider_order_id
      OR COALESCE(p_data->>'amountMinor','') !~ '^[0-9]{1,13}$'
      OR COALESCE(p_data->>'amountRefundedMinor','') !~ '^[0-9]{1,13}$'
      OR COALESCE(p_data->>'currency','') !~ '^[A-Z]{3}$'
      OR COALESCE(p_data->>'providerState','') NOT IN('created','authorized','captured','refunded','failed')
      OR jsonb_typeof(p_data->'amountMinor') IS DISTINCT FROM 'number'
      OR jsonb_typeof(p_data->'amountRefundedMinor') IS DISTINCT FROM 'number'
      OR jsonb_typeof(p_data->'captured') IS DISTINCT FROM 'boolean'
      OR (p_data?'captureCandidate' AND jsonb_typeof(p_data->'captureCandidate') IS DISTINCT FROM 'boolean')
   THEN RAISE EXCEPTION 'commercial_bound_evidence_invalid'; END IF;
   v_amount:=(p_data->>'amountMinor')::bigint; v_currency:=(p_data->>'currency')::char(3);
   v_total_refunded:=(p_data->>'amountRefundedMinor')::bigint; v_state:=p_data->>'providerState';
   v_captured:=(p_data->>'captured')::boolean;
   IF v_amount<=0 OR v_total_refunded>v_amount THEN RAISE EXCEPTION 'commercial_provider_amount_invalid'; END IF;
   v_exact:=v_amount=p.amount*100 AND v_currency=p.currency AND p.amount=o.grand_total AND p.currency=o.currency;
   v_event_id:=gen_random_uuid();

   SELECT * INTO v_capture FROM marketplace.commercial_capture_journal WHERE merchant_account_id=a.id AND provider_payment_id=v_pay_ref;
   IF FOUND THEN
     IF v_capture.payment_id<>p.id OR v_capture.amount_minor<>v_amount OR v_capture.currency<>v_currency
     THEN RAISE EXCEPTION 'commercial_provider_capture_conflict' USING ERRCODE='22023'; END IF;
     v_capture_disposition:=CASE WHEN v_captured AND v_state IN('captured','refunded') AND v_exact THEN 'DUPLICATE' ELSE 'REVIEW' END;
     IF v_capture_disposition='REVIEW' THEN v_result:='REVIEW'; END IF;
   ELSIF v_captured AND v_state IN('captured','refunded') THEN
     SELECT count(*) INTO v_prior_capture_count FROM marketplace.commercial_capture_journal WHERE payment_id=p.id;
     v_post_capture:=true;
     -- Current proof/stock/counter + merchant role locks. No reliance on browser
     -- captureCandidate flag. New actual capture with any uncertainty goes suspense.
     IF v_prior_capture_count=0 AND v_exact AND v_total_refunded=0 AND v_state='captured'
        AND i.state='OPEN' AND o.order_status='PAYMENT_PENDING'
        AND p.payment_status IN('PENDING','AUTHORIZED')
        AND marketplace.lock_commercial_merchant_scope_current(i.merchant_scope_id,o.seller_organisation_id,p_mode,false)
        AND marketplace.commercial_order_is_current(o.id,false)
        AND NOT EXISTS(SELECT 1 FROM marketplace.payments other WHERE other.order_id=o.id AND other.id<>p.id
          AND other.payment_status IN('CAPTURED','PARTIALLY_REFUNDED','REFUNDED'))
     THEN v_capture_disposition:='ALLOCATE';v_credit:='ORDER_FUNDS_PENDING_ALLOCATION';
     ELSE v_capture_disposition:='SUSPENSE';v_credit:='PAYMENT_REVIEW_SUSPENSE';v_result:='REVIEW';
     END IF;
   ELSE
     v_capture_disposition:=CASE WHEN v_exact AND NOT v_captured AND v_state IN('created','authorized','failed') THEN 'OBSERVED' ELSE 'REVIEW' END;
     IF v_capture_disposition='REVIEW' THEN v_result:='REVIEW'; END IF;
   END IF;

   IF p_kind IN('REFUND_FETCH','REFUND_QUERY') THEN
     v_refund_ref:=p_data->>'providerRefundId';v_refund_state:=p_data->>'refundState';
     IF v_refund_ref IS NULL OR v_refund_ref !~ '^rfnd_[A-Za-z0-9]{1,100}$'
       OR COALESCE(p_data->>'refundMinor','') !~ '^[0-9]{1,13}$'
       OR jsonb_typeof(p_data->'refundMinor') IS DISTINCT FROM 'number'
       OR COALESCE(v_refund_state,'') NOT IN('pending','processed','failed')
       OR COALESCE(p_data->>'refundCurrency','') !~ '^[A-Z]{3}$'
       OR (p_data->>'refundId' IS NOT NULL AND p_data->>'refundId' !~ '^[a-f0-9-]{36}$')
       OR (p_data?'refundCandidate' AND jsonb_typeof(p_data->'refundCandidate') IS DISTINCT FROM 'boolean')
     THEN RAISE EXCEPTION 'commercial_refund_evidence_invalid'; END IF;
     v_refund_amount:=(p_data->>'refundMinor')::bigint; v_refund_currency:=(p_data->>'refundCurrency')::char(3);
     IF v_refund_amount<=0 THEN RAISE EXCEPTION 'commercial_refund_evidence_amount_invalid'; END IF;
     v_refund_id:=(p_data->>'refundId')::uuid;
     SELECT * INTO v_refund_binding FROM marketplace.commercial_refund_bindings
      WHERE merchant_account_id=a.id AND provider_refund_id=v_refund_ref AND refund_id=v_refund_id;
     IF NOT FOUND OR v_capture.payment_event_id IS NULL OR v_refund_binding.capture_event_id<>v_capture.payment_event_id
       OR v_refund_state<>'processed' OR v_total_refunded<v_refund_amount OR v_refund_currency<>v_currency OR v_refund_amount>v_amount
       OR v_refund_binding.approved_by=i.buyer_user_id OR v_refund_binding.approved_at>clock_timestamp()
       OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles r WHERE r.user_id=v_refund_binding.approved_by
          AND r.platform_role IN('FINANCE','OPERATIONS_ADMIN','SUPER_ADMIN') AND r.revoked_at IS NULL AND r.granted_at<=v_refund_binding.approved_at)
       OR EXISTS(SELECT 1 FROM marketplace.organisation_members m WHERE m.organisation_id=o.seller_organisation_id AND m.user_id=v_refund_binding.approved_by AND m.membership_status='ACTIVE')
     THEN v_refund_disposition:='REVIEW';v_result:='REVIEW';
     ELSE
       SELECT * INTO STRICT v_refund FROM marketplace.refunds WHERE id=v_refund_binding.refund_id FOR UPDATE;
       IF v_refund.payment_id<>p.id OR v_refund.order_id<>o.id OR v_refund.provider_refund_reference IS DISTINCT FROM v_refund_ref
         OR v_refund.amount*100<>v_refund_amount OR v_currency<>v_capture.currency
       THEN RAISE EXCEPTION 'commercial_refund_conflicting_reference'; END IF;
       IF EXISTS(SELECT 1 FROM marketplace.commercial_refund_journal WHERE refund_id=v_refund.id) THEN
         IF NOT EXISTS(SELECT 1 FROM marketplace.commercial_refund_journal WHERE refund_id=v_refund.id
           AND capture_event_id=v_capture.payment_event_id AND amount_minor=v_refund_amount AND currency=v_currency)
         THEN RAISE EXCEPTION 'commercial_refund_conflicting_replay'; END IF;
         v_refund_disposition:='DUPLICATE';
       ELSIF v_refund.refund_status<>'PROCESSING' THEN v_refund_disposition:='REVIEW';v_result:='REVIEW';
       ELSE
         SELECT COALESCE(sum(amount_minor),0) INTO v_refunded FROM marketplace.commercial_refund_journal
          WHERE capture_event_id=v_capture.payment_event_id;
         IF v_refunded+v_refund_amount>v_capture.amount_minor OR v_total_refunded<v_refunded+v_refund_amount
          THEN v_refund_disposition:='REVIEW';v_result:='REVIEW';
         ELSE v_refund_disposition:='CONFIRMED';v_post_refund:=true; END IF;
       END IF;
     END IF;
   ELSIF EXISTS(SELECT 1 FROM jsonb_object_keys(p_data) k WHERE k IN('providerRefundId','refundId','refundMinor','refundCurrency','refundState','refundCandidate'))
   THEN RAISE EXCEPTION 'commercial_payment_has_refund_fields';
   END IF;
 END IF;

 -- A deferred exact FK permits immutable evidence dedup before canonical event
 -- insert; a conflict can never write a second journal or change money.
 INSERT INTO marketplace.commercial_provider_evidence(merchant_account_id,source,kind,provider_event_id,digest,payment_id,order_id,payment_event_id,
 evidence,capture_disposition,refund_disposition,result)
 VALUES(a.id,v_source,p_kind,p_provider_event_id,p_digest,p_payment_id,p_order_id,v_event_id,p_data,v_capture_disposition,v_refund_disposition,v_result)
 ON CONFLICT DO NOTHING RETURNING id INTO v_evidence_id;
 IF NOT FOUND THEN
   SELECT * INTO v_prior FROM marketplace.commercial_provider_evidence WHERE merchant_account_id=a.id AND source=v_source AND provider_event_id=p_provider_event_id;
   IF FOUND AND (v_prior.digest<>p_digest OR v_prior.payment_id IS DISTINCT FROM p_payment_id OR v_prior.order_id IS DISTINCT FROM p_order_id)
   THEN RAISE EXCEPTION 'commercial_event_conflicting_replay'; END IF;
   RETURN jsonb_build_object('result','DUPLICATE');
 END IF;
 IF p_payment_id IS NOT NULL THEN
  INSERT INTO marketplace.payment_events(id,payment_id,provider_event_id,event_type,signature_verified,raw_event_hash)
  VALUES(v_event_id,p.id,'RAZORPAY:'||a.id||':'||v_source||':'||p_provider_event_id,p_kind,true,p_digest);
  IF v_post_capture THEN
    INSERT INTO marketplace.commercial_capture_journal(payment_event_id,payment_id,merchant_account_id,provider_payment_id,amount_minor,currency,credit_account)
    VALUES(v_event_id,p.id,a.id,v_pay_ref,v_amount,v_currency,v_credit);
    IF v_capture_disposition='ALLOCATE' THEN
      UPDATE marketplace.payments SET payment_status='CAPTURED',provider_payment_reference=v_pay_ref WHERE id=p.id;
    END IF;
  ELSIF v_capture_disposition='OBSERVED' AND v_state='authorized' AND p.payment_status='PENDING'
    AND NOT EXISTS(SELECT 1 FROM marketplace.commercial_capture_journal j WHERE j.payment_id=p.id) THEN
    UPDATE marketplace.payments SET payment_status='AUTHORIZED' WHERE id=p.id;
  END IF;
  IF v_post_refund THEN
    INSERT INTO marketplace.commercial_refund_journal(refund_id,capture_event_id,payment_event_id,amount_minor,currency)
     VALUES(v_refund.id,v_capture.payment_event_id,v_event_id,v_refund_amount,v_currency);
    UPDATE marketplace.refunds SET refund_status='REFUNDED' WHERE id=v_refund.id;
    -- Only canonical primary allocation drives canonical payment refund state.
    IF v_capture.credit_account='ORDER_FUNDS_PENDING_ALLOCATION' AND p.provider_payment_reference=v_pay_ref THEN
      UPDATE marketplace.payments SET payment_status=CASE WHEN v_refunded+v_refund_amount=v_capture.amount_minor THEN 'REFUNDED' ELSE 'PARTIALLY_REFUNDED' END
       WHERE id=p.id AND payment_status IN('CAPTURED','PARTIALLY_REFUNDED');
    END IF;
  END IF;
 END IF;
 RETURN jsonb_build_object('result',v_result);
END $$;

CREATE OR REPLACE FUNCTION marketplace.guard_live_commercial_settlement_intent() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,marketplace AS $$
DECLARE c marketplace.city_commercial_checkout_orders;
BEGIN
 SELECT * INTO c FROM marketplace.city_commercial_checkout_orders WHERE order_id=NEW.order_id FOR SHARE;
 IF FOUND THEN
   IF EXISTS(SELECT 1 FROM marketplace.city_commercial_home_checkout_orders WHERE order_id=NEW.order_id) THEN RAISE EXCEPTION 'commercial_ambiguous_order_provenance' USING ERRCODE='55000'; END IF;
   IF c.mode='live' AND NOT marketplace.city_commercial_settlement_contract_current_for_sale(c.offer_scope_id,c.created_at) THEN RAISE EXCEPTION 'commercial_live_payment_settlement_contract_required' USING ERRCODE='55000'; END IF;
 ELSE
   IF NOT EXISTS(SELECT 1 FROM marketplace.commercial_gateway_order_context(NEW.order_id) ctx
    JOIN marketplace.commercial_merchant_seller_scopes s ON s.id=ctx.merchant_scope_id
    JOIN marketplace.commercial_merchant_accounts a ON a.id=s.merchant_account_id
    JOIN marketplace.payments p ON p.id=NEW.payment_id AND p.order_id=NEW.order_id
    JOIN marketplace.orders o ON o.id=NEW.order_id
    JOIN marketplace.customer_profiles buyer ON buyer.id=o.customer_profile_id
    WHERE ctx.mode='test' AND a.mode='test' AND s.id=NEW.merchant_scope_id AND a.id=NEW.merchant_account_id
      AND p.payment_provider='RAZORPAY' AND p.payment_status='PENDING' AND p.currency='INR' AND p.amount*100=ctx.amount_minor
      AND o.order_status='SELLER_ACCEPTED' AND buyer.user_id=NEW.buyer_user_id
      AND marketplace.commercial_payment_mode_matches_database('test')
      AND marketplace.city_commercial_home_order_payment_eligible(NEW.order_id))
   THEN RAISE EXCEPTION 'commercial_home_payment_test_scope_required' USING ERRCODE='55000'; END IF;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION marketplace.commercial_gateway_order_context(uuid),marketplace.commercial_order_is_current(uuid,boolean),marketplace.commercial_gateway_claim_intent(uuid,uuid,text,text),marketplace.commercial_gateway_record_evidence(text,text,text,text,text,uuid,uuid,jsonb),marketplace.guard_live_commercial_settlement_intent() FROM PUBLIC,anonymous,authenticated;
COMMIT;
