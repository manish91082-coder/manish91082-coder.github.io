-- 0144: default-off commercial provider bridge, canonical payments/events/refunds.
-- No deployment grant, credentials, provider calls, merchant records or activation.
-- 0149 owns real checkout provenance/current eligibility. Before it exists, fail closed.
BEGIN;

CREATE TABLE marketplace.commercial_merchant_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL CHECK (provider='RAZORPAY'),
  mode text NOT NULL CHECK (mode IN ('test','live')),
  provider_account_id text NOT NULL CHECK (provider_account_id ~ '^acc_[A-Za-z0-9]{1,100}$'),
  agreement_sha256 text NOT NULL CHECK (agreement_sha256 ~ '^[0-9a-f]{64}$'),
  verified_by uuid NOT NULL REFERENCES neon_auth."user"(id),
  approved_by uuid NOT NULL REFERENCES neon_auth."user"(id),
  verified_at timestamptz NOT NULL,
  approved_at timestamptz NOT NULL,
  sales_enabled boolean NOT NULL DEFAULT false,
  verification_enabled boolean NOT NULL DEFAULT false,
  revoked_at timestamptz,
  CHECK (verified_by<>approved_by AND isfinite(verified_at) AND isfinite(approved_at) AND verified_at<=approved_at),
  CHECK (NOT sales_enabled OR verification_enabled),
  CHECK (revoked_at IS NULL OR (isfinite(revoked_at) AND NOT sales_enabled)),
  UNIQUE(provider,mode,provider_account_id)
);

CREATE TABLE marketplace.commercial_merchant_seller_scopes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_account_id uuid NOT NULL REFERENCES marketplace.commercial_merchant_accounts(id),
  seller_organisation_id uuid NOT NULL REFERENCES marketplace.organisations(id),
  agreement_sha256 text NOT NULL CHECK (agreement_sha256 ~ '^[0-9a-f]{64}$'),
  verified_by uuid NOT NULL REFERENCES neon_auth."user"(id),
  approved_by uuid NOT NULL REFERENCES neon_auth."user"(id),
  verified_at timestamptz NOT NULL,
  approved_at timestamptz NOT NULL,
  active boolean NOT NULL DEFAULT false,
  revoked_at timestamptz,
  CHECK (verified_by<>approved_by AND isfinite(verified_at) AND isfinite(approved_at) AND verified_at<=approved_at),
  CHECK (revoked_at IS NULL OR (isfinite(revoked_at) AND NOT active)),
  UNIQUE(merchant_account_id,seller_organisation_id)
);

-- One canonical payment/order anchor. External provider order ID is NOT payment ID.
CREATE TABLE marketplace.commercial_payment_intents (
  payment_id uuid PRIMARY KEY REFERENCES marketplace.payments(id),
  order_id uuid NOT NULL UNIQUE REFERENCES marketplace.orders(id),
  merchant_scope_id uuid NOT NULL REFERENCES marketplace.commercial_merchant_seller_scopes(id),
  merchant_account_id uuid NOT NULL REFERENCES marketplace.commercial_merchant_accounts(id),
  buyer_user_id uuid NOT NULL REFERENCES neon_auth."user"(id),
  claim_id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  receipt text NOT NULL CHECK(receipt ~ '^gs_[0-9a-f]{36}$'),
  state text NOT NULL DEFAULT 'CLAIMED' CHECK(state IN ('CLAIMED','OPEN','REVIEW')),
  provider_order_id text CHECK (provider_order_id ~ '^order_[A-Za-z0-9]{1,100}$'),
  provider_order_status text CHECK(provider_order_status='created'),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (provider_order_status IS NULL OR provider_order_id IS NOT NULL),
  CHECK (state<>'OPEN' OR (provider_order_id IS NOT NULL AND provider_order_status IS NOT DISTINCT FROM 'created')),
  UNIQUE(merchant_account_id,receipt),
  UNIQUE(merchant_account_id,provider_order_id)
);

-- Immutable provider evidence, not a second financial balance. Unknown provider events
-- retain minimal review evidence without fabricating a canonical payment.
CREATE TABLE marketplace.commercial_provider_evidence (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_account_id uuid NOT NULL REFERENCES marketplace.commercial_merchant_accounts(id),
  source text NOT NULL CHECK(source IN('WEBHOOK','CHECKOUT','REFUND_QUERY')),
  kind text NOT NULL CHECK(kind IN('PAYMENT_FETCH','REFUND_FETCH','CHECKOUT_FETCH','REFUND_QUERY','UNBOUND_PROVIDER_EVENT','PROVIDER_REVIEW')),
  provider_event_id text NOT NULL CHECK(provider_event_id ~ '^[A-Za-z0-9_-]{1,180}$'),
  digest text NOT NULL CHECK(digest ~ '^[0-9a-f]{64}$'),
  payment_id uuid REFERENCES marketplace.payments(id),
  order_id uuid REFERENCES marketplace.orders(id),
  payment_event_id uuid UNIQUE REFERENCES marketplace.payment_events(id) DEFERRABLE INITIALLY DEFERRED,
  evidence jsonb NOT NULL CHECK(jsonb_typeof(evidence)='object'),
  capture_disposition text NOT NULL CHECK(capture_disposition IN('NONE','OBSERVED','DUPLICATE','ALLOCATE','SUSPENSE','REVIEW')),
  refund_disposition text NOT NULL CHECK(refund_disposition IN('NONE','DUPLICATE','CONFIRMED','REVIEW')),
  result text NOT NULL CHECK(result IN('COMMITTED','REVIEW')),
  received_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK ((payment_id IS NULL) = (order_id IS NULL) AND (payment_id IS NULL) = (payment_event_id IS NULL)),
  UNIQUE(merchant_account_id,source,provider_event_id),
  UNIQUE(merchant_account_id,source,digest)
);

-- One immutable journal entry per actual provider capture. Additional captures on
-- the same canonical intent go to suspense, not a second order/stock release.
CREATE TABLE marketplace.commercial_capture_journal (
  payment_event_id uuid PRIMARY KEY REFERENCES marketplace.payment_events(id),
  payment_id uuid NOT NULL REFERENCES marketplace.payments(id),
  merchant_account_id uuid NOT NULL REFERENCES marketplace.commercial_merchant_accounts(id),
  provider_payment_id text NOT NULL CHECK(provider_payment_id ~ '^pay_[A-Za-z0-9]{1,100}$'),
  amount_minor bigint NOT NULL CHECK(amount_minor>0),
  currency char(3) NOT NULL CHECK(currency ~ '^[A-Z]{3}$'),
  credit_account text NOT NULL CHECK(credit_account IN('ORDER_FUNDS_PENDING_ALLOCATION','PAYMENT_REVIEW_SUSPENSE')),
  posted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE(merchant_account_id,provider_payment_id)
);
CREATE UNIQUE INDEX commercial_one_capture_allocation ON marketplace.commercial_capture_journal(payment_id)
 WHERE credit_account='ORDER_FUNDS_PENDING_ALLOCATION';

-- Future separately authorized refund initiation records exact approved canonical
-- refund + provider reference here. No initiate/refund/payout function in 0144.
CREATE TABLE marketplace.commercial_refund_bindings (
  refund_id uuid PRIMARY KEY REFERENCES marketplace.refunds(id),
  capture_event_id uuid NOT NULL REFERENCES marketplace.commercial_capture_journal(payment_event_id),
  merchant_account_id uuid NOT NULL REFERENCES marketplace.commercial_merchant_accounts(id),
  provider_refund_id text NOT NULL CHECK(provider_refund_id ~ '^rfnd_[A-Za-z0-9]{1,100}$'),
  approved_by uuid NOT NULL REFERENCES neon_auth."user"(id),
  approved_at timestamptz NOT NULL CHECK(isfinite(approved_at)),
  approval_sha256 text NOT NULL CHECK(approval_sha256 ~ '^[0-9a-f]{64}$'),
  UNIQUE(merchant_account_id,provider_refund_id)
);

CREATE TABLE marketplace.commercial_refund_journal (
  refund_id uuid PRIMARY KEY REFERENCES marketplace.commercial_refund_bindings(refund_id),
  capture_event_id uuid NOT NULL REFERENCES marketplace.commercial_capture_journal(payment_event_id),
  payment_event_id uuid NOT NULL UNIQUE REFERENCES marketplace.payment_events(id),
  amount_minor bigint NOT NULL CHECK(amount_minor>0),
  currency char(3) NOT NULL CHECK(currency ~ '^[A-Z]{3}$'),
  posted_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

-- Allocation/suspense postings derive from canonical payment IDs, not mutable wallets.
CREATE VIEW marketplace.commercial_payment_postings AS
SELECT c.payment_id,c.payment_event_id,c.currency,p.account,p.side,c.amount_minor
FROM marketplace.commercial_capture_journal c
CROSS JOIN LATERAL (VALUES ('PSP_CLEARING','DEBIT'),(c.credit_account,'CREDIT')) p(account,side)
UNION ALL
SELECT c.payment_id,r.payment_event_id,r.currency,p.account,p.side,r.amount_minor
FROM marketplace.commercial_refund_journal r
JOIN marketplace.commercial_capture_journal c ON c.payment_event_id=r.capture_event_id
CROSS JOIN LATERAL (VALUES(c.credit_account,'DEBIT'),('PSP_CLEARING','CREDIT')) p(account,side);

CREATE FUNCTION marketplace.reject_commercial_payment_rewrite()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog
AS $$ BEGIN RAISE EXCEPTION 'commercial_financial_evidence_append_only' USING ERRCODE='55000'; END; $$;

DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['commercial_merchant_accounts','commercial_merchant_seller_scopes','commercial_payment_intents',
   'commercial_provider_evidence','commercial_capture_journal','commercial_refund_bindings','commercial_refund_journal']
 LOOP
  EXECUTE format('ALTER TABLE marketplace.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON marketplace.%I FROM PUBLIC, anonymous, authenticated',t);
 END LOOP;
 FOREACH t IN ARRAY ARRAY['commercial_provider_evidence','commercial_capture_journal','commercial_refund_bindings','commercial_refund_journal']
 LOOP
  EXECUTE format('CREATE TRIGGER commercial_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.%I FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_commercial_payment_rewrite()',t);
 END LOOP;
END $$;
REVOKE ALL ON marketplace.commercial_payment_postings FROM PUBLIC,anonymous,authenticated;

-- Config may be disabled/revoked, never change the reviewed identity/terms row or
-- revive a revoked row. Merchant onboarding is deliberately not a client RPC.
CREATE FUNCTION marketplace.guard_commercial_merchant_config()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog
AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'commercial_merchant_config_immutable'; END IF;
 IF (to_jsonb(NEW)-ARRAY['sales_enabled','verification_enabled','active','revoked_at'])
      IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['sales_enabled','verification_enabled','active','revoked_at'])
      OR (OLD.revoked_at IS NOT NULL AND NEW.revoked_at IS DISTINCT FROM OLD.revoked_at)
      OR (NEW.revoked_at IS NOT NULL AND COALESCE((to_jsonb(NEW)->>'sales_enabled')::boolean,false))
 THEN RAISE EXCEPTION 'commercial_merchant_approval_immutable'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER merchant_account_guard BEFORE UPDATE OR DELETE ON marketplace.commercial_merchant_accounts
 FOR EACH ROW EXECUTE FUNCTION marketplace.guard_commercial_merchant_config();
CREATE TRIGGER merchant_seller_guard BEFORE UPDATE OR DELETE ON marketplace.commercial_merchant_seller_scopes
 FOR EACH ROW EXECUTE FUNCTION marketplace.guard_commercial_merchant_config();
CREATE TRIGGER merchant_account_no_truncate BEFORE TRUNCATE ON marketplace.commercial_merchant_accounts
 FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_commercial_payment_rewrite();
CREATE TRIGGER merchant_seller_no_truncate BEFORE TRUNCATE ON marketplace.commercial_merchant_seller_scopes
 FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_commercial_payment_rewrite();

CREATE FUNCTION marketplace.commercial_payment_mode_matches_database(p_mode text)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog
AS $$ SELECT CASE p_mode WHEN 'test' THEN current_database() ~ '^gramsetu_stock_test_[0-9a-f]{12}$'
 WHEN 'live' THEN current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' ELSE false END; $$;

CREATE FUNCTION marketplace.commercial_finance_review_current(p_verified uuid,p_approved uuid,p_at timestamptz)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,marketplace
AS $$
 SELECT p_verified<>p_approved AND EXISTS (SELECT 1 FROM marketplace.platform_roles
  WHERE user_id=p_verified AND platform_role='VERIFIER' AND revoked_at IS NULL AND granted_at<=p_at)
 AND EXISTS (SELECT 1 FROM marketplace.platform_roles
  WHERE user_id=p_approved AND platform_role IN ('OPERATIONS_ADMIN','SUPER_ADMIN') AND revoked_at IS NULL AND granted_at<=p_at);
$$;

CREATE FUNCTION marketplace.commercial_merchant_account_is_current(p_id uuid,p_mode text,p_for_sale boolean)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,marketplace
AS $$
 SELECT COALESCE(EXISTS(SELECT 1 FROM marketplace.commercial_merchant_accounts a
  WHERE a.id=p_id AND a.provider='RAZORPAY' AND a.mode=p_mode
   AND marketplace.commercial_payment_mode_matches_database(p_mode)
   AND a.revoked_at IS NULL AND a.verified_at<=clock_timestamp() AND a.approved_at<=clock_timestamp()
   AND a.verification_enabled AND (NOT p_for_sale OR a.sales_enabled)
   AND marketplace.commercial_finance_review_current(a.verified_by,a.approved_by,a.approved_at)),false);
$$;

CREATE FUNCTION marketplace.commercial_merchant_scope_is_current(p_scope_id uuid,p_seller_organisation_id uuid,p_mode text,p_for_sale boolean)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,marketplace
AS $$
 SELECT COALESCE(EXISTS(SELECT 1 FROM marketplace.commercial_merchant_seller_scopes s
 JOIN marketplace.organisations o ON o.id=s.seller_organisation_id
 JOIN marketplace.seller_profiles p ON p.organisation_id=o.id
 WHERE s.id=p_scope_id AND s.seller_organisation_id=p_seller_organisation_id
  AND s.active AND s.revoked_at IS NULL AND s.approved_at<=clock_timestamp()
  AND o.organisation_status IN('VERIFIED','ACTIVE') AND p.verification_status='VERIFIED'
  AND marketplace.commercial_merchant_account_is_current(s.merchant_account_id,p_mode,p_for_sale)
  AND marketplace.commercial_finance_review_current(s.verified_by,s.approved_by,s.approved_at)
  AND NOT EXISTS(SELECT 1 FROM marketplace.organisation_members m WHERE m.organisation_id=o.id
    AND m.user_id IN(s.verified_by,s.approved_by) AND m.membership_status='ACTIVE')),false);
$$;

-- Late-bound 0149 dependency. No synthetic order can be upgraded even if someone
-- supplies an incorrect provenance record; actual real checkout is independently required.
CREATE FUNCTION marketplace.commercial_order_is_current(p_order uuid,p_for_new_payment boolean)
RETURNS boolean LANGUAGE plpgsql SET search_path=pg_catalog,marketplace
AS $$
BEGIN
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

CREATE FUNCTION marketplace.commercial_gateway_authorize(p_provider_account_id text,p_mode text,p_operation text)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,marketplace
AS $$
DECLARE a marketplace.commercial_merchant_accounts; v_current boolean;
BEGIN
 IF p_operation NOT IN('START','VERIFY') THEN RAISE EXCEPTION 'commercial_invalid_operation'; END IF;
 SELECT * INTO a FROM marketplace.commercial_merchant_accounts WHERE provider='RAZORPAY'
  AND mode=p_mode AND provider_account_id=p_provider_account_id;
 v_current:=FOUND AND marketplace.commercial_merchant_account_is_current(a.id,p_mode,p_operation='START')
  AND to_regclass('marketplace.city_commercial_checkout_orders') IS NOT NULL
  AND to_regprocedure('marketplace.city_commercial_order_payment_eligible(uuid)') IS NOT NULL
  AND to_regprocedure('marketplace.city_commercial_order_fulfilment_eligible(uuid)') IS NOT NULL;
 RETURN jsonb_build_object('allowed',COALESCE(v_current,false),'provider','RAZORPAY','mode',p_mode,'accountId',p_provider_account_id,
  'durable',true,'canonicalLedger',true,'merchantVerified',COALESCE(v_current,false),
  'salesEnabled',COALESCE(a.sales_enabled AND v_current,false),'liveLaunchApproved',COALESCE(p_mode='live' AND a.sales_enabled AND v_current,false),
  'liveVerificationApproved',COALESCE(p_mode='live' AND a.verification_enabled AND v_current,false));
END $$;

CREATE FUNCTION marketplace.commercial_gateway_binding(p_payment_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog,marketplace
AS $$
 SELECT jsonb_build_object('provider','RAZORPAY','mode',a.mode,'accountId',a.provider_account_id,
  'paymentId',p.id,'orderId',i.order_id,'buyerUserId',i.buyer_user_id,
  'amountMinor',(p.amount*100)::bigint,'currency',p.currency,'claimId',i.claim_id,
  'state',CASE WHEN i.state='CLAIMED' THEN 'WORKING' ELSE i.state END,
  'providerOrderId',i.provider_order_id,'providerOrderStatus',i.provider_order_status)
 FROM marketplace.commercial_payment_intents i JOIN marketplace.payments p ON p.id=i.payment_id
 JOIN marketplace.commercial_merchant_accounts a ON a.id=i.merchant_account_id
 WHERE i.payment_id=p_payment_id AND p.order_id=i.order_id AND p.payment_provider='RAZORPAY';
$$;

CREATE FUNCTION marketplace.commercial_gateway_claim_intent(p_user_id uuid,p_order_id uuid,p_provider_account_id text,p_mode text)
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
 FROM marketplace.city_commercial_checkout_orders WHERE order_id=o.id;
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

CREATE FUNCTION marketplace.commercial_gateway_complete_intent(p_payment_id uuid,p_claim_id uuid,p_provider_account_id text,p_mode text,
 p_provider_order_id text,p_provider_order_status text,p_receipt text)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,marketplace
AS $$
DECLARE o marketplace.orders; i marketplace.commercial_payment_intents; a marketplace.commercial_merchant_accounts; v_state text;
BEGIN
 SELECT z.* INTO STRICT o FROM marketplace.orders z JOIN marketplace.commercial_payment_intents x ON x.order_id=z.id
 WHERE x.payment_id=p_payment_id FOR UPDATE OF z;
 SELECT * INTO STRICT i FROM marketplace.commercial_payment_intents WHERE payment_id=p_payment_id FOR UPDATE;
 SELECT * INTO STRICT a FROM marketplace.commercial_merchant_accounts WHERE id=i.merchant_account_id FOR SHARE;
 IF a.provider_account_id<>p_provider_account_id OR a.mode<>p_mode OR i.claim_id<>p_claim_id OR i.receipt<>p_receipt
  OR p_provider_order_id IS NULL OR p_provider_order_id !~ '^order_[A-Za-z0-9]{1,100}$' OR p_provider_order_status IS DISTINCT FROM 'created'
 THEN RAISE EXCEPTION 'commercial_intent_binding_mismatch'; END IF;
 IF i.provider_order_id IS NOT NULL THEN
   IF i.provider_order_id<>p_provider_order_id THEN RAISE EXCEPTION 'commercial_intent_conflicting_replay'; END IF;
   IF i.state='OPEN' AND (o.order_status<>'PAYMENT_PENDING' OR NOT marketplace.commercial_order_is_current(o.id,false)
     OR NOT marketplace.lock_commercial_merchant_scope_current(i.merchant_scope_id,o.seller_organisation_id,p_mode,true))
   THEN RETURN marketplace.commercial_gateway_binding(i.payment_id)||jsonb_build_object('state','REVIEW'); END IF;
   RETURN marketplace.commercial_gateway_binding(i.payment_id);
 END IF;
 IF i.state NOT IN('CLAIMED','REVIEW') THEN RAISE EXCEPTION 'commercial_intent_not_claimed'; END IF;
 v_state:=CASE WHEN i.state='CLAIMED' AND o.order_status='PAYMENT_PENDING'
   AND marketplace.commercial_order_is_current(o.id,false)
   AND marketplace.lock_commercial_merchant_scope_current(i.merchant_scope_id,o.seller_organisation_id,p_mode,true)
   THEN 'OPEN' ELSE 'REVIEW' END;
 UPDATE marketplace.commercial_payment_intents SET provider_order_id=p_provider_order_id,
   provider_order_status=p_provider_order_status,state=v_state WHERE payment_id=i.payment_id;
 RETURN marketplace.commercial_gateway_binding(i.payment_id);
END $$;

CREATE FUNCTION marketplace.commercial_gateway_mark_ambiguous(p_payment_id uuid,p_claim_id uuid,p_provider_account_id text,p_mode text,p_provider_order_id text)
RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,marketplace
AS $$
DECLARE o marketplace.orders; i marketplace.commercial_payment_intents; a marketplace.commercial_merchant_accounts;
BEGIN
 SELECT z.* INTO STRICT o FROM marketplace.orders z JOIN marketplace.commercial_payment_intents x ON x.order_id=z.id
 WHERE x.payment_id=p_payment_id FOR UPDATE OF z;
 SELECT * INTO STRICT i FROM marketplace.commercial_payment_intents WHERE payment_id=p_payment_id FOR UPDATE;
 SELECT * INTO STRICT a FROM marketplace.commercial_merchant_accounts WHERE id=i.merchant_account_id FOR SHARE;
 IF i.claim_id<>p_claim_id OR a.provider_account_id<>p_provider_account_id OR a.mode<>p_mode
  OR (p_provider_order_id IS NOT NULL AND p_provider_order_id !~ '^order_[A-Za-z0-9]{1,100}$')
 THEN RAISE EXCEPTION 'commercial_intent_binding_mismatch'; END IF;
 IF i.provider_order_id IS NOT NULL AND p_provider_order_id IS NOT NULL AND i.provider_order_id<>p_provider_order_id
 THEN RAISE EXCEPTION 'commercial_intent_conflicting_replay'; END IF;
 -- Do not overwrite a committed OPEN result on lost DB acknowledgments.
 UPDATE marketplace.commercial_payment_intents SET state='REVIEW',provider_order_id=COALESCE(provider_order_id,p_provider_order_id)
 WHERE payment_id=i.payment_id AND state IN('CLAIMED','REVIEW');
END $$;

CREATE FUNCTION marketplace.commercial_gateway_find_buyer_intent(p_user_id uuid,p_order_id uuid,p_provider_account_id text,p_mode text)
RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog,marketplace
AS $$
 SELECT marketplace.commercial_gateway_binding(i.payment_id) FROM marketplace.commercial_payment_intents i
 JOIN marketplace.commercial_merchant_accounts a ON a.id=i.merchant_account_id
 JOIN marketplace.orders o ON o.id=i.order_id
 JOIN marketplace.customer_profiles c ON c.id=o.customer_profile_id AND c.user_id=i.buyer_user_id
 WHERE i.order_id=p_order_id AND i.buyer_user_id=p_user_id AND a.provider_account_id=p_provider_account_id AND a.mode=p_mode;
$$;

CREATE FUNCTION marketplace.commercial_gateway_find_provider_intent(p_provider_order_id text,p_provider_account_id text,p_mode text)
RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog,marketplace
AS $$
 SELECT marketplace.commercial_gateway_binding(i.payment_id) FROM marketplace.commercial_payment_intents i
 JOIN marketplace.commercial_merchant_accounts a ON a.id=i.merchant_account_id
 WHERE i.provider_order_id=p_provider_order_id AND a.provider_account_id=p_provider_account_id AND a.mode=p_mode;
$$;

CREATE FUNCTION marketplace.commercial_gateway_find_refund_binding(p_payment_id uuid,p_refund_id uuid,p_provider_refund_id text,p_provider_account_id text,p_mode text)
RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog,marketplace
AS $$
 SELECT jsonb_build_object('paymentId',r.payment_id,'refundId',r.id,'providerPaymentId',j.provider_payment_id,
  'providerRefundId',b.provider_refund_id,'amountMinor',(r.amount*100)::bigint,'currency',j.currency)
 FROM marketplace.commercial_refund_bindings b JOIN marketplace.refunds r ON r.id=b.refund_id
 JOIN marketplace.commercial_capture_journal j ON j.payment_event_id=b.capture_event_id AND j.payment_id=r.payment_id
 JOIN marketplace.commercial_merchant_accounts a ON a.id=b.merchant_account_id AND a.id=j.merchant_account_id
 WHERE r.payment_id=p_payment_id AND (p_refund_id IS NOT NULL OR p_provider_refund_id IS NOT NULL)
  AND (p_refund_id IS NULL OR r.id=p_refund_id) AND (p_provider_refund_id IS NULL OR b.provider_refund_id=p_provider_refund_id)
  AND r.provider_refund_reference=b.provider_refund_id AND r.refund_status IN('PROCESSING','REFUNDED')
  AND a.provider_account_id=p_provider_account_id AND a.mode=p_mode;
$$;

-- Mutation callers acquire order/payment first, then this exact scope lock.
CREATE FUNCTION marketplace.lock_commercial_merchant_scope_current(p_scope_id uuid,p_seller_organisation_id uuid,p_mode text,p_for_sale boolean)
RETURNS boolean LANGUAGE plpgsql SET search_path=pg_catalog,marketplace
AS $$
DECLARE s marketplace.commercial_merchant_seller_scopes; a marketplace.commercial_merchant_accounts;
BEGIN
 SELECT * INTO s FROM marketplace.commercial_merchant_seller_scopes WHERE id=p_scope_id FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO a FROM marketplace.commercial_merchant_accounts WHERE id=s.merchant_account_id FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id IN(s.verified_by,s.approved_by,a.verified_by,a.approved_by)
 ORDER BY id FOR SHARE;
 PERFORM 1 FROM marketplace.organisations WHERE id=s.seller_organisation_id FOR SHARE;
 PERFORM 1 FROM marketplace.seller_profiles WHERE organisation_id=s.seller_organisation_id FOR SHARE;
 RETURN marketplace.commercial_merchant_scope_is_current(p_scope_id,p_seller_organisation_id,p_mode,p_for_sale);
END $$;

CREATE FUNCTION marketplace.guard_commercial_intent_update()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog
AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'commercial_intent_immutable'; END IF;
 IF (to_jsonb(NEW)-ARRAY['state','provider_order_id','provider_order_status'])
    IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['state','provider_order_id','provider_order_status'])
 OR (OLD.provider_order_id IS NOT NULL AND NEW.provider_order_id IS DISTINCT FROM OLD.provider_order_id)
 OR (OLD.state='OPEN' AND NEW.state<>'OPEN')
 OR (OLD.state='REVIEW' AND NEW.state<>'REVIEW')
 THEN RAISE EXCEPTION 'commercial_intent_immutable'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER commercial_intent_guard BEFORE UPDATE OR DELETE ON marketplace.commercial_payment_intents
FOR EACH ROW EXECUTE FUNCTION marketplace.guard_commercial_intent_update();
CREATE TRIGGER commercial_intent_no_truncate BEFORE TRUNCATE ON marketplace.commercial_payment_intents
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_commercial_payment_rewrite();

-- Persist authenticated normalized evidence (server validated raw HMAC and then
-- authoritative API fetch). Nothing here accepts buyer-supplied success flags.
CREATE FUNCTION marketplace.commercial_gateway_record_evidence(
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
   IF NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_checkout_orders q WHERE q.order_id=o.id
    AND q.merchant_scope_id=i.merchant_scope_id AND q.mode=p_mode AND q.amount_minor=p.amount*100)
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

-- Private predicate consumed by the actual commercial pack/handover transaction.
-- Caller locks order row first; this predicate revalidates current canonical roles,
-- stock/slot, exact paid evidence and outstanding review. Never a sandbox promotion.
CREATE FUNCTION marketplace.commercial_payment_ready_for_fulfilment(p_order_id uuid)
RETURNS boolean LANGUAGE plpgsql SET search_path=pg_catalog,marketplace
AS $$
DECLARE o marketplace.orders; i marketplace.commercial_payment_intents; p marketplace.payments;
 a marketplace.commercial_merchant_accounts; j marketplace.commercial_capture_journal;
BEGIN
 SELECT * INTO o FROM marketplace.orders WHERE id=p_order_id FOR UPDATE;
 IF NOT FOUND OR o.order_status NOT IN('PAYMENT_PENDING','PACKED') THEN RETURN false; END IF;
 SELECT * INTO i FROM marketplace.commercial_payment_intents WHERE order_id=o.id FOR UPDATE;
 IF NOT FOUND OR i.state<>'OPEN' THEN RETURN false; END IF;
 SELECT * INTO p FROM marketplace.payments WHERE id=i.payment_id AND order_id=o.id FOR UPDATE;
 SELECT * INTO a FROM marketplace.commercial_merchant_accounts WHERE id=i.merchant_account_id FOR SHARE;
 IF p.id IS NULL OR a.id IS NULL OR p.payment_provider<>'RAZORPAY' OR p.payment_status<>'CAPTURED'
   OR p.amount<>o.grand_total OR p.currency<>o.currency OR p.provider_payment_reference IS NULL
   OR NOT marketplace.lock_commercial_merchant_scope_current(i.merchant_scope_id,o.seller_organisation_id,a.mode,false)
   OR NOT marketplace.commercial_order_is_current(o.id,false)
 THEN RETURN false; END IF;
 SELECT * INTO j FROM marketplace.commercial_capture_journal WHERE payment_id=p.id AND credit_account='ORDER_FUNDS_PENDING_ALLOCATION';
 IF NOT FOUND OR j.merchant_account_id<>a.id OR j.provider_payment_id<>p.provider_payment_reference
   OR j.amount_minor<>p.amount*100 OR j.currency<>p.currency
   OR (SELECT count(*) FROM marketplace.commercial_capture_journal WHERE payment_id=p.id)<>1
   OR EXISTS(SELECT 1 FROM marketplace.refunds r WHERE r.payment_id=p.id AND r.refund_status NOT IN('REJECTED','FAILED'))
   OR EXISTS(SELECT 1 FROM marketplace.commercial_refund_journal WHERE capture_event_id=j.payment_event_id)
   OR EXISTS(SELECT 1 FROM marketplace.commercial_provider_evidence e WHERE e.payment_id=p.id AND
     (e.result='REVIEW' OR COALESCE((e.evidence->>'amountRefundedMinor')::bigint,0)>0))
   OR EXISTS(SELECT 1 FROM marketplace.commercial_provider_evidence e WHERE e.merchant_account_id=a.id AND e.payment_id IS NULL
     AND e.evidence->>'event' LIKE 'payment.dispute.%')
   OR EXISTS(SELECT 1 FROM marketplace.payments other WHERE other.order_id=o.id AND other.id<>p.id
      AND other.payment_status IN('AUTHORIZED','CAPTURED','PARTIALLY_REFUNDED','REFUNDED'))
 THEN RETURN false; END IF;
 RETURN true;
END $$;


-- Freeze only unresolved commercial payment holds. No release/restore or journal
-- reversal is performed here. An OPEN pending intent can expire; later capture
-- is recorded in suspense. A verified full refund cancellation needs separate
-- authorized disposition; this guard deliberately prevents blind restoration.
CREATE FUNCTION marketplace.guard_commercial_stock_payment_release()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,marketplace
AS $$
BEGIN
 IF OLD.released_at IS NULL AND NEW.released_at IS NOT NULL AND EXISTS(
  SELECT 1 FROM marketplace.order_lines l JOIN marketplace.commercial_payment_intents i ON i.order_id=l.order_id
  JOIN marketplace.payments p ON p.id=i.payment_id
  WHERE l.id=NEW.order_line_id AND (
    i.state IN('CLAIMED','REVIEW') OR p.payment_status IN('AUTHORIZED','CAPTURED','PARTIALLY_REFUNDED')
    OR EXISTS(SELECT 1 FROM marketplace.commercial_provider_evidence e WHERE e.payment_id=p.id AND e.result='REVIEW'
      AND e.evidence->>'providerState'='authorized')
    OR EXISTS(SELECT 1 FROM marketplace.commercial_capture_journal j WHERE j.payment_id=p.id
      AND COALESCE((SELECT sum(r.amount_minor) FROM marketplace.commercial_refund_journal r WHERE r.capture_event_id=j.payment_event_id),0)<j.amount_minor)
    OR (EXISTS(SELECT 1 FROM marketplace.commercial_capture_journal j WHERE j.payment_id=p.id)
      AND p.payment_status<>'REFUNDED')
  )
 ) THEN RAISE EXCEPTION 'commercial_stock_release_needs_reconciled_payment_review' USING ERRCODE='55000'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER commercial_stock_release_guard BEFORE UPDATE OF released_at ON marketplace.stock_reservations
 FOR EACH ROW EXECUTE FUNCTION marketplace.guard_commercial_stock_payment_release();

-- No direct grants. Real server role + exact vetted EXECUTE grants are a separate
-- deployment gate; all client-facing RPC and public static packages stay unchanged.
DO $$
DECLARE f record;
BEGIN
 FOR f IN SELECT oid::regprocedure AS signature FROM pg_proc
 WHERE pronamespace='marketplace'::regnamespace AND (proname LIKE 'commercial\_%' OR proname LIKE 'lock\_commercial\_%'
   OR proname IN('reject_commercial_payment_rewrite','guard_commercial_merchant_config','guard_commercial_intent_update','guard_commercial_stock_payment_release'))
 LOOP
   EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC,anonymous,authenticated',f.signature);
 END LOOP;
END $$;
COMMIT;
