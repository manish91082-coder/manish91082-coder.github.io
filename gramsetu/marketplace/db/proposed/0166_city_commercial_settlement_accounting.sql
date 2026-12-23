-- 0166 commercial settlement accounting. Default empty, no provider/bank calls,
-- transfer creation, actual payout, customer wallet or claim of bank settlement.
BEGIN;
CREATE TABLE marketplace.city_commercial_settlement_contracts(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 offer_scope_id uuid NOT NULL UNIQUE REFERENCES marketplace.city_commercial_offer_scopes(id),
 terms_sha256 text NOT NULL CHECK(terms_sha256~'^[a-f0-9]{64}$'),
 sale_model text NOT NULL CHECK(sale_model IN('INDEPENDENT_SELLER_ONLINE','FRANCHISE_RETAIL_OWNED')),
 merchant_account_id uuid NOT NULL REFERENCES marketplace.commercial_merchant_accounts(id),
 merchant_receiving_org_id uuid NOT NULL REFERENCES marketplace.organisations(id),
 bank_account_binding_sha256 text NOT NULL CHECK(bank_account_binding_sha256~'^[a-f0-9]{64}$'),
 seller_org_id uuid NOT NULL REFERENCES marketplace.organisations(id),
 commission_org_id uuid NOT NULL REFERENCES marketplace.organisations(id),
 merchant_service_org_id uuid NOT NULL REFERENCES marketplace.organisations(id),
 tax_liability_org_id uuid NOT NULL REFERENCES marketplace.organisations(id),
 counter_org_id uuid NOT NULL REFERENCES marketplace.organisations(id),
 seller_per_unit_minor bigint NOT NULL CHECK(seller_per_unit_minor>=0),
 commission_per_unit_minor bigint NOT NULL CHECK(commission_per_unit_minor>=0),
 merchant_per_unit_minor bigint NOT NULL CHECK(merchant_per_unit_minor>=0),
 tax_per_unit_minor bigint NOT NULL CHECK(tax_per_unit_minor>=0),
 counter_fee_minor bigint NOT NULL CHECK(counter_fee_minor>=0),
 merchant_pickup_fee_minor bigint NOT NULL CHECK(merchant_pickup_fee_minor>=0),
 provider_fee_bearer text NOT NULL CHECK(provider_fee_bearer IN('MERCHANT','COMMISSION')),
 currency char(3) NOT NULL DEFAULT 'INR' CHECK(currency='INR'),
 agreement_sha256 text NOT NULL CHECK(agreement_sha256~'^[a-f0-9]{64}$'),
 finance_reviewer_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 ops_approver_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 approved_at timestamptz NOT NULL CHECK(isfinite(approved_at)),
 valid_until timestamptz NOT NULL CHECK(isfinite(valid_until)),
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK(finance_reviewer_id<>ops_approver_id AND approved_at<valid_until),
 CHECK(seller_per_unit_minor+commission_per_unit_minor+merchant_per_unit_minor>0)
);
CREATE TABLE marketplace.city_commercial_settlement_batches(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 request_id uuid NOT NULL UNIQUE,
 merchant_account_id uuid NOT NULL REFERENCES marketplace.commercial_merchant_accounts(id),
 merchant_receiving_org_id uuid NOT NULL REFERENCES marketplace.organisations(id),
 provider_settlement_ref text NOT NULL CHECK(provider_settlement_ref~'^setl_[A-Za-z0-9]{1,100}$'),
 currency char(3) NOT NULL DEFAULT 'INR' CHECK(currency='INR'),
 provider_report_sha256 text NOT NULL CHECK(provider_report_sha256~'^[a-f0-9]{64}$'),
 bank_account_binding_sha256 text NOT NULL CHECK(bank_account_binding_sha256~'^[a-f0-9]{64}$'),
 bank_statement_sha256 text NOT NULL CHECK(bank_statement_sha256~'^[a-f0-9]{64}$'),
 bank_statement_line_sha256 text NOT NULL CHECK(bank_statement_line_sha256~'^[a-f0-9]{64}$'),
 utr_binding_sha256 text NOT NULL CHECK(utr_binding_sha256~'^[a-f0-9]{64}$'),
 gross_after_refunds_minor bigint NOT NULL CHECK(gross_after_refunds_minor>0),
 provider_fee_minor bigint NOT NULL CHECK(provider_fee_minor>=0),
 provider_fee_tax_minor bigint NOT NULL CHECK(provider_fee_tax_minor>=0),
 provider_net_minor bigint NOT NULL CHECK(provider_net_minor>0),
 bank_credit_minor bigint NOT NULL CHECK(bank_credit_minor>0),
 period_closed_at timestamptz NOT NULL CHECK(isfinite(period_closed_at)),
 bank_credit_at timestamptz NOT NULL CHECK(isfinite(bank_credit_at)),
 finance_actor uuid NOT NULL REFERENCES neon_auth."user"(id),
 evidence_sha256 text NOT NULL CHECK(evidence_sha256~'^[a-f0-9]{64}$'),
 prepared_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK(provider_net_minor=gross_after_refunds_minor-provider_fee_minor-provider_fee_tax_minor AND bank_credit_minor=provider_net_minor AND bank_credit_at>=period_closed_at),
 UNIQUE(merchant_account_id,provider_settlement_ref),
 UNIQUE(bank_account_binding_sha256,bank_statement_line_sha256),
 UNIQUE(bank_account_binding_sha256,utr_binding_sha256)
);
CREATE TABLE marketplace.city_commercial_settlement_allocations(
 order_id uuid PRIMARY KEY REFERENCES marketplace.city_commercial_checkout_orders(order_id),
 batch_id uuid NOT NULL REFERENCES marketplace.city_commercial_settlement_batches(id),
 contract_id uuid NOT NULL REFERENCES marketplace.city_commercial_settlement_contracts(id),
 capture_event_id uuid NOT NULL UNIQUE REFERENCES marketplace.commercial_capture_journal(payment_event_id),
 payment_id uuid NOT NULL UNIQUE REFERENCES marketplace.payments(id),
 captured_minor bigint NOT NULL CHECK(captured_minor>0),
 refunded_minor bigint NOT NULL CHECK(refunded_minor>=0),
 provider_fee_minor bigint NOT NULL CHECK(provider_fee_minor>=0),
 provider_fee_tax_minor bigint NOT NULL CHECK(provider_fee_tax_minor>=0),
 seller_payable_minor bigint NOT NULL CHECK(seller_payable_minor>=0),
 commission_payable_minor bigint NOT NULL CHECK(commission_payable_minor>=0),
 merchant_service_payable_minor bigint NOT NULL CHECK(merchant_service_payable_minor>=0),
 tax_liability_minor bigint NOT NULL CHECK(tax_liability_minor>=0),
 counter_payable_minor bigint NOT NULL CHECK(counter_payable_minor>=0),
 calculation jsonb NOT NULL,
 CHECK(seller_payable_minor+commission_payable_minor+merchant_service_payable_minor+tax_liability_minor+counter_payable_minor+provider_fee_minor+provider_fee_tax_minor=captured_minor-refunded_minor)
);
CREATE TABLE marketplace.city_commercial_settlement_confirmations(
 batch_id uuid PRIMARY KEY REFERENCES marketplace.city_commercial_settlement_batches(id),
 ops_actor uuid NOT NULL REFERENCES neon_auth."user"(id),
 independent_review_sha256 text NOT NULL CHECK(independent_review_sha256~'^[a-f0-9]{64}$'),
 confirmed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
DO $$ DECLARE n text;BEGIN
 FOREACH n IN ARRAY ARRAY['city_commercial_settlement_contracts','city_commercial_settlement_batches','city_commercial_settlement_allocations','city_commercial_settlement_confirmations'] LOOP
  EXECUTE format('ALTER TABLE marketplace.%I ENABLE ROW LEVEL SECURITY',n);
  EXECUTE format('REVOKE ALL ON marketplace.%I FROM PUBLIC,anonymous,authenticated',n);
  EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.%I FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_checkout_rewrite()',n||'_immutable',n);
 END LOOP;
END $$;

-- Trusted contract setup only, separate from buyer terms. Exact commercial scope,
-- pre-existing contract and parties; neither reviewer is a seller/counter member.
CREATE FUNCTION marketplace.validate_city_commercial_settlement_contract() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,marketplace AS $$
DECLARE scope marketplace.city_commercial_offer_scopes; seller uuid; counter uuid; merchant uuid;
BEGIN
 SELECT * INTO STRICT scope FROM marketplace.city_commercial_offer_scopes WHERE id=NEW.offer_scope_id FOR SHARE;
 SELECT organisation_id INTO STRICT seller FROM marketplace.seller_listings WHERE id=scope.listing_id FOR SHARE;
 SELECT organisation_id INTO STRICT counter FROM marketplace.organisation_members WHERE id=scope.counter_member_id FOR SHARE;
 SELECT merchant_account_id INTO STRICT merchant FROM marketplace.commercial_merchant_seller_scopes WHERE id=scope.merchant_scope_id AND seller_organisation_id=seller FOR SHARE;
 IF NEW.sale_model<>scope.sale_model OR NEW.terms_sha256<>scope.terms_sha256 OR NEW.seller_org_id<>seller OR NEW.counter_org_id<>counter OR NEW.merchant_account_id<>merchant
 OR NEW.seller_per_unit_minor+NEW.commission_per_unit_minor+NEW.merchant_per_unit_minor<>scope.unit_price_minor
 OR NEW.tax_per_unit_minor<>scope.tax_per_unit_minor OR NEW.counter_fee_minor+NEW.merchant_pickup_fee_minor<>scope.pickup_fee_minor
 OR NEW.approved_at>clock_timestamp() OR NEW.valid_until>scope.valid_until OR NEW.valid_until<=clock_timestamp()
 OR NOT marketplace.commercial_merchant_account_is_current(merchant,scope.mode,false)
 OR EXISTS(SELECT 1 FROM marketplace.organisations org WHERE org.id IN(NEW.seller_org_id,NEW.counter_org_id,NEW.commission_org_id,NEW.merchant_service_org_id,NEW.merchant_receiving_org_id,NEW.tax_liability_org_id) AND (org.organisation_status NOT IN('ACTIVE','VERIFIED') OR NULLIF(btrim(org.legal_name),'') IS NULL))
 OR EXISTS(SELECT 1 FROM marketplace.organisation_members WHERE organisation_id IN(seller,counter) AND user_id IN(NEW.finance_reviewer_id,NEW.ops_approver_id) AND membership_status='ACTIVE')
 OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=NEW.finance_reviewer_id AND platform_role='FINANCE' AND revoked_at IS NULL AND granted_at<=NEW.approved_at)
 OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=NEW.ops_approver_id AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL AND granted_at<=NEW.approved_at)
 THEN RAISE EXCEPTION 'commercial_settlement_contract_scope_invalid' USING ERRCODE='42501'; END IF;
 IF NEW.sale_model='FRANCHISE_RETAIL_OWNED' AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_retail_offer_bindings b WHERE b.offer_scope_id=scope.id AND b.seller_of_record_id=seller AND b.merchandise_beneficiary_id=seller AND b.invoice_issuer_id=seller AND b.refund_owner_id=seller)
 THEN RAISE EXCEPTION 'commercial_settlement_retail_title_mismatch'; END IF;
 NEW.recorded_at:=clock_timestamp();
 RETURN NEW;
END $$;
CREATE TRIGGER city_commercial_settlement_contract_check BEFORE INSERT ON marketplace.city_commercial_settlement_contracts FOR EACH ROW EXECUTE FUNCTION marketplace.validate_city_commercial_settlement_contract();

-- Recompute exact accounting at prepare and confirmation; historical owner
-- contract must have been recorded/approved BEFORE checkout, never retrofitted.
CREATE FUNCTION marketplace.city_commercial_settlement_calculation(p_order uuid,p_fee bigint,p_fee_tax bigint)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,marketplace AS $$
DECLARE o marketplace.orders;co marketplace.city_commercial_checkout_orders;ct marketplace.city_commercial_settlement_contracts;
 s marketplace.city_commercial_offer_scopes;h marketplace.stock_reservations;p marketplace.payments;i marketplace.commercial_payment_intents;j marketplace.commercial_capture_journal;
 v_refunds bigint;v_returned numeric;v_refunded_pickup bigint;v_remaining numeric;v_seller bigint;v_comm bigint;v_merchant bigint;v_tax bigint;v_counter bigint;v_fee bigint;
BEGIN
 IF p_fee IS NULL OR p_fee_tax IS NULL OR p_fee<0 OR p_fee_tax<0 THEN RAISE EXCEPTION 'commercial_settlement_fee_invalid'; END IF;
 SELECT * INTO STRICT o FROM marketplace.orders WHERE id=p_order FOR UPDATE;
 SELECT * INTO STRICT co FROM marketplace.city_commercial_checkout_orders WHERE order_id=o.id FOR SHARE;
 SELECT * INTO STRICT s FROM marketplace.city_commercial_offer_scopes WHERE id=co.offer_scope_id FOR SHARE;
 SELECT * INTO STRICT ct FROM marketplace.city_commercial_settlement_contracts WHERE offer_scope_id=s.id FOR SHARE;
 SELECT * INTO STRICT h FROM marketplace.stock_reservations WHERE id=co.stock_reservation_id FOR SHARE;
 SELECT * INTO STRICT i FROM marketplace.commercial_payment_intents WHERE order_id=o.id FOR UPDATE;
 SELECT * INTO STRICT p FROM marketplace.payments WHERE id=i.payment_id AND order_id=o.id FOR UPDATE;
 SELECT * INTO STRICT j FROM marketplace.commercial_capture_journal WHERE payment_id=p.id AND credit_account='ORDER_FUNDS_PENDING_ALLOCATION' FOR SHARE;
 IF o.order_status NOT IN('DELIVERED','RETURN_REQUESTED','RETURNED') OR h.consumed_at IS NULL OR h.released_at IS NOT NULL
 OR NOT EXISTS(SELECT 1 FROM marketplace.assisted_pickup_handovers WHERE stock_reservation_id=h.id)
 OR NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_pickup_pack_evidence WHERE order_id=o.id)
 OR ct.recorded_at>co.created_at OR ct.approved_at>co.created_at OR ct.valid_until<=co.created_at
 OR ct.terms_sha256<>s.terms_sha256 OR ct.sale_model<>s.sale_model OR ct.seller_org_id<>o.seller_organisation_id
 OR ct.merchant_account_id<>i.merchant_account_id OR co.merchant_scope_id<>i.merchant_scope_id OR p.payment_provider<>'RAZORPAY'
 OR p.payment_status NOT IN('CAPTURED','PARTIALLY_REFUNDED','REFUNDED') OR p.amount<>o.grand_total OR p.currency<>'INR' OR o.currency<>'INR'
 OR p.provider_payment_reference<>j.provider_payment_id OR j.currency<>'INR' OR j.amount_minor<>p.amount*100 OR j.merchant_account_id<>ct.merchant_account_id
 OR (SELECT count(*) FROM marketplace.payments WHERE order_id=o.id)<>1 OR (SELECT count(*) FROM marketplace.commercial_capture_journal WHERE payment_id=p.id)<>1
 OR EXISTS(SELECT 1 FROM marketplace.city_commercial_cancellation_requests WHERE order_id=o.id)
 OR EXISTS(SELECT 1 FROM marketplace.support_tickets t WHERE t.order_id=o.id AND t.ticket_status NOT IN('RESOLVED','CLOSED'))
 OR EXISTS(SELECT 1 FROM marketplace.inventory_lots lot WHERE lot.id=h.inventory_lot_id AND lot.lot_status IN('QUARANTINE','RECALLED'))
 OR EXISTS(SELECT 1 FROM marketplace.commercial_provider_evidence e WHERE e.merchant_account_id=ct.merchant_account_id AND e.payment_id IS NULL AND e.evidence->>'event' LIKE 'payment.dispute.%')
 OR NOT EXISTS(SELECT 1 FROM marketplace.commercial_merchant_accounts a WHERE a.id=i.merchant_account_id AND a.mode=co.mode AND marketplace.commercial_merchant_account_is_current(a.id,a.mode,false))
 OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=ct.finance_reviewer_id AND platform_role='FINANCE' AND revoked_at IS NULL AND granted_at<=ct.approved_at)
 OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=ct.ops_approver_id AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL AND granted_at<=ct.approved_at)
 THEN RAISE EXCEPTION 'commercial_settlement_source_not_eligible' USING ERRCODE='55000'; END IF;
 IF ct.sale_model='FRANCHISE_RETAIL_OWNED' AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_retail_offer_bindings b JOIN marketplace.city_commercial_wholesale_title_conversions t ON t.purchase_id=b.title_purchase_id AND t.destination_lot_id=b.title_lot_id
 WHERE b.offer_scope_id=s.id AND b.title_lot_id=h.inventory_lot_id AND b.seller_of_record_id=o.seller_organisation_id AND b.invoice_issuer_id=o.seller_organisation_id AND b.merchandise_beneficiary_id=o.seller_organisation_id AND b.refund_owner_id=o.seller_organisation_id)
 THEN RAISE EXCEPTION 'commercial_settlement_title_beneficiary_mismatch'; END IF;
 IF co.quantity<>trunc(co.quantity) OR co.quantity<=0 OR s.unit_price_minor<>ct.seller_per_unit_minor+ct.commission_per_unit_minor+ct.merchant_per_unit_minor
 OR o.subtotal*100<>s.unit_price_minor*co.quantity OR o.tax_total*100<>ct.tax_per_unit_minor*co.quantity OR o.delivery_fee*100<>ct.counter_fee_minor+ct.merchant_pickup_fee_minor
 OR o.subtotal+o.tax_total+o.delivery_fee<>o.grand_total THEN RAISE EXCEPTION 'commercial_settlement_contract_amount_mismatch'; END IF;
 -- No unresolved return, capture, payment review, unknown refund, chargeback,
 -- support dispute, or quarantine without exact original return receipt. Full
 -- confirmed refunds are recognized but zero-net rows do not need bank allocation.
 IF EXISTS(SELECT 1 FROM marketplace.returns r WHERE r.order_id=o.id AND (r.return_status NOT IN('REJECTED','CLOSED') OR (r.return_status='CLOSED' AND NOT EXISTS(
   SELECT 1 FROM marketplace.city_commercial_refund_intents ri JOIN marketplace.commercial_refund_journal rj ON rj.refund_id=ri.refund_id
   WHERE ri.return_id=r.id AND marketplace.city_commercial_return_received_is_current(r.id)))))
 OR EXISTS(SELECT 1 FROM marketplace.refunds f WHERE f.payment_id=p.id AND (f.refund_status<>'REFUNDED' OR NOT EXISTS(
   SELECT 1 FROM marketplace.city_commercial_refund_intents ri JOIN marketplace.commercial_refund_journal rj ON rj.refund_id=ri.refund_id
   WHERE ri.refund_id=f.id AND ri.return_id IS NOT NULL AND rj.capture_event_id=j.payment_event_id)))
 OR EXISTS(SELECT 1 FROM marketplace.commercial_provider_evidence e WHERE e.payment_id=p.id AND e.result='REVIEW' AND NOT EXISTS(
   SELECT 1 FROM marketplace.commercial_refund_bindings b JOIN marketplace.commercial_refund_journal rj ON rj.refund_id=b.refund_id
   WHERE b.capture_event_id=j.payment_event_id AND b.provider_refund_id=e.evidence->>'providerRefundId' AND e.capture_disposition='DUPLICATE' AND e.refund_disposition='REVIEW' AND e.evidence->>'refundMinor'=rj.amount_minor::text))
 THEN RAISE EXCEPTION 'commercial_settlement_unresolved_aftercare_or_payment_review' USING ERRCODE='55000'; END IF;
 SELECT COALESCE(sum(rj.amount_minor),0),COALESCE(sum(ri.approved_quantity),0),COALESCE(sum(ri.pickup_fee_minor),0)
 INTO v_refunds,v_returned,v_refunded_pickup FROM marketplace.commercial_refund_journal rj JOIN marketplace.city_commercial_refund_intents ri ON ri.refund_id=rj.refund_id
 WHERE rj.capture_event_id=j.payment_event_id;
 IF v_returned<0 OR v_returned>co.quantity OR v_returned<>trunc(v_returned)
 OR v_refunded_pickup NOT IN(0,(o.delivery_fee*100)::bigint)
 OR v_refunds<>(s.unit_price_minor+ct.tax_per_unit_minor)*v_returned+v_refunded_pickup
 OR v_refunds>j.amount_minor
 OR (p.payment_status='CAPTURED' AND v_refunds<>0) OR (p.payment_status='PARTIALLY_REFUNDED' AND NOT(v_refunds>0 AND v_refunds<j.amount_minor)) OR (p.payment_status='REFUNDED' AND v_refunds<>j.amount_minor)
 THEN RAISE EXCEPTION 'commercial_settlement_refund_allocation_mismatch'; END IF;
 v_remaining:=co.quantity-v_returned;v_seller:=ct.seller_per_unit_minor*v_remaining;v_comm:=ct.commission_per_unit_minor*v_remaining;
 v_merchant:=ct.merchant_per_unit_minor*v_remaining+CASE WHEN v_refunded_pickup=0 THEN ct.merchant_pickup_fee_minor ELSE 0 END;
 v_tax:=ct.tax_per_unit_minor*v_remaining;v_counter:=CASE WHEN v_refunded_pickup=0 THEN ct.counter_fee_minor ELSE 0 END;
 v_fee:=p_fee+p_fee_tax;
 IF ct.provider_fee_bearer='MERCHANT' THEN v_merchant:=v_merchant-v_fee;ELSE v_comm:=v_comm-v_fee;END IF;
 IF v_merchant<0 OR v_comm<0 OR v_seller+v_comm+v_merchant+v_tax+v_counter+v_fee<>j.amount_minor-v_refunds OR j.amount_minor-v_refunds<=v_fee
 THEN RAISE EXCEPTION 'commercial_settlement_net_or_contract_fee_invalid'; END IF;
 RETURN jsonb_build_object('orderId',o.id,'contractId',ct.id,'paymentId',p.id,'captureEventId',j.payment_event_id,
 'merchantAccountId',ct.merchant_account_id,'merchantReceivingOrgId',ct.merchant_receiving_org_id,'bankAccountSha256',ct.bank_account_binding_sha256,
 'providerPaymentId',j.provider_payment_id,'capturedMinor',j.amount_minor,'refundedMinor',v_refunds,'providerFeeMinor',p_fee,'providerFeeTaxMinor',p_fee_tax,'sellerPayableMinor',v_seller,
 'commissionPayableMinor',v_comm,'merchantServicePayableMinor',v_merchant,'taxLiabilityMinor',v_tax,'counterPayableMinor',v_counter,'currency','INR');
END $$;

CREATE FUNCTION marketplace.city_commercial_settlement_actor(p_actor uuid,p_role text,p_order uuid) RETURNS boolean LANGUAGE plpgsql SET search_path=pg_catalog,marketplace AS $$
BEGIN
 IF p_actor IS NULL OR p_role IS NULL OR p_role NOT IN('FINANCE','OPERATIONS_ADMIN') THEN RETURN false; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=p_actor AND platform_role=p_role AND revoked_at IS NULL FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 RETURN EXISTS(SELECT 1 FROM marketplace.orders o JOIN marketplace.city_commercial_checkout_orders c ON c.order_id=o.id
 JOIN marketplace.city_commercial_settlement_contracts ct ON ct.offer_scope_id=c.offer_scope_id JOIN marketplace.customer_profiles b ON b.id=o.customer_profile_id
 WHERE o.id=p_order AND b.user_id<>p_actor AND NOT EXISTS(SELECT 1 FROM marketplace.organisation_members m WHERE m.user_id=p_actor AND m.membership_status='ACTIVE' AND m.organisation_id IN(ct.seller_org_id,ct.counter_org_id)));
END $$;

-- Independent reviewed provider/bank statement evidence. Not an API fetch or
-- an assertion that hashes by themselves prove a bank credit. Finance enters
-- exact scoped statement line set, Ops independently confirms. No payout.
CREATE FUNCTION marketplace.prepare_city_commercial_settlement(p_request uuid,p_merchant uuid,p_provider_ref text,p_bank_account_sha text,p_report_sha text,p_bank_sha text,p_bank_line_sha text,p_provider_utr_sha text,p_bank_utr_sha text,p_expected_net bigint,p_bank_credit bigint,p_closed_at timestamptz,p_bank_credit_at timestamptz,p_lines jsonb,p_evidence_sha text,p_confirmed boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor uuid:=marketplace.current_auth_user_id();v_batch uuid:=gen_random_uuid();prior marketplace.city_commercial_settlement_batches;
 e jsonb;q jsonb;v_order uuid;v_org uuid;v_gross bigint:=0;v_fee bigint:=0;v_fee_tax bigint:=0;v_calcs jsonb:='[]'::jsonb;
BEGIN
 IF actor IS NULL OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=actor AND platform_role='FINANCE' AND revoked_at IS NULL)
 OR p_request IS NULL OR p_merchant IS NULL OR COALESCE(p_provider_ref,'')!~'^setl_[A-Za-z0-9]{1,100}$'
 OR COALESCE(p_bank_account_sha,'')!~'^[a-f0-9]{64}$' OR COALESCE(p_report_sha,'')!~'^[a-f0-9]{64}$' OR COALESCE(p_bank_sha,'')!~'^[a-f0-9]{64}$'
 OR COALESCE(p_bank_line_sha,'')!~'^[a-f0-9]{64}$' OR COALESCE(p_evidence_sha,'')!~'^[a-f0-9]{64}$' OR COALESCE(p_provider_utr_sha,'')!~'^[a-f0-9]{64}$' OR p_bank_utr_sha IS DISTINCT FROM p_provider_utr_sha
 OR p_expected_net IS NULL OR p_expected_net<=0 OR p_bank_credit IS DISTINCT FROM p_expected_net OR p_closed_at IS NULL OR NOT isfinite(p_closed_at) OR p_closed_at>clock_timestamp() OR p_bank_credit_at IS NULL OR NOT isfinite(p_bank_credit_at) OR p_bank_credit_at<p_closed_at OR p_bank_credit_at>clock_timestamp()
 OR jsonb_typeof(p_lines) IS DISTINCT FROM 'array' OR octet_length(p_lines::text)>65536 OR jsonb_array_length(p_lines) NOT BETWEEN 1 AND 100 OR p_confirmed IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'commercial_settlement_finance_confirmation_invalid' USING ERRCODE='42501'; END IF;
 SELECT * INTO prior FROM marketplace.city_commercial_settlement_batches WHERE request_id=p_request;
 IF FOUND THEN
  IF prior.finance_actor<>actor OR prior.merchant_account_id<>p_merchant OR prior.provider_settlement_ref<>p_provider_ref OR prior.bank_account_binding_sha256<>p_bank_account_sha
  OR prior.provider_report_sha256<>p_report_sha OR prior.bank_statement_sha256<>p_bank_sha OR prior.bank_statement_line_sha256<>p_bank_line_sha OR prior.utr_binding_sha256<>p_provider_utr_sha
  OR prior.provider_net_minor<>p_expected_net OR prior.bank_credit_minor<>p_bank_credit OR prior.period_closed_at<>p_closed_at OR prior.bank_credit_at<>p_bank_credit_at OR prior.evidence_sha256<>p_evidence_sha
  OR (SELECT jsonb_agg(jsonb_build_object('orderId',order_id,'providerFeeMinor',provider_fee_minor,'providerFeeTaxMinor',provider_fee_tax_minor,'providerPaymentId',calculation->>'providerPaymentId') ORDER BY order_id) FROM marketplace.city_commercial_settlement_allocations WHERE batch_id=prior.id)
      IS DISTINCT FROM (SELECT jsonb_agg(value ORDER BY value->>'orderId') FROM jsonb_array_elements(p_lines))
  THEN RAISE EXCEPTION 'commercial_settlement_replay_conflict' USING ERRCODE='22023'; END IF;
  RETURN prior.id;
 END IF;
 -- Validate bounded line shape first, then globally sorted canonical order locks.
 FOR e IN SELECT value FROM jsonb_array_elements(p_lines) LOOP
  IF jsonb_typeof(e) IS DISTINCT FROM 'object' OR (SELECT count(*) FROM jsonb_object_keys(e))<>4
   OR COALESCE(e->>'orderId','')!~'^[a-f0-9-]{36}$' OR COALESCE(e->>'providerPaymentId','')!~'^pay_[A-Za-z0-9]{1,100}$' OR COALESCE(e->>'providerFeeMinor','')!~'^[0-9]{1,13}$' OR COALESCE(e->>'providerFeeTaxMinor','')!~'^[0-9]{1,13}$'
   OR jsonb_typeof(e->'providerFeeMinor') IS DISTINCT FROM 'number' OR jsonb_typeof(e->'providerFeeTaxMinor') IS DISTINCT FROM 'number'
  THEN RAISE EXCEPTION 'commercial_settlement_line_invalid'; END IF;
 END LOOP;
 IF (SELECT count(DISTINCT value->>'orderId') FROM jsonb_array_elements(p_lines))<>jsonb_array_length(p_lines) THEN RAISE EXCEPTION 'commercial_settlement_duplicate_order'; END IF;
 FOR e IN SELECT value FROM jsonb_array_elements(p_lines) ORDER BY value->>'orderId' LOOP
  v_order:=(e->>'orderId')::uuid;
  PERFORM 1 FROM marketplace.orders WHERE id=v_order FOR UPDATE;
  IF NOT marketplace.city_commercial_settlement_actor(actor,'FINANCE',v_order) THEN RAISE EXCEPTION 'commercial_settlement_independent_finance_required' USING ERRCODE='42501'; END IF;
  IF EXISTS(SELECT 1 FROM marketplace.city_commercial_settlement_allocations WHERE order_id=v_order) THEN RAISE EXCEPTION 'commercial_settlement_order_already_allocated'; END IF;
  q:=marketplace.city_commercial_settlement_calculation(v_order,(e->>'providerFeeMinor')::bigint,(e->>'providerFeeTaxMinor')::bigint);
  IF q->>'merchantAccountId'<>p_merchant::text OR q->>'bankAccountSha256'<>p_bank_account_sha OR q->>'providerPaymentId'<>e->>'providerPaymentId'
   OR (v_org IS NOT NULL AND v_org<>(q->>'merchantReceivingOrgId')::uuid)
   OR EXISTS(SELECT 1 FROM marketplace.commercial_capture_journal WHERE payment_event_id=(q->>'captureEventId')::uuid AND posted_at>p_closed_at)
   OR EXISTS(SELECT 1 FROM marketplace.commercial_refund_journal WHERE capture_event_id=(q->>'captureEventId')::uuid AND posted_at>p_closed_at)
  THEN RAISE EXCEPTION 'commercial_settlement_statement_scope_mismatch'; END IF;
  v_org:=(q->>'merchantReceivingOrgId')::uuid;v_gross:=v_gross+(q->>'capturedMinor')::bigint-(q->>'refundedMinor')::bigint;
  v_fee:=v_fee+(q->>'providerFeeMinor')::bigint;v_fee_tax:=v_fee_tax+(q->>'providerFeeTaxMinor')::bigint;
  v_calcs:=v_calcs||jsonb_build_array(q);
 END LOOP;
 IF v_gross-v_fee-v_fee_tax<>p_expected_net THEN RAISE EXCEPTION 'commercial_settlement_statement_amount_mismatch'; END IF;
 INSERT INTO marketplace.city_commercial_settlement_batches(id,request_id,merchant_account_id,merchant_receiving_org_id,provider_settlement_ref,provider_report_sha256,bank_account_binding_sha256,bank_statement_sha256,bank_statement_line_sha256,utr_binding_sha256,gross_after_refunds_minor,provider_fee_minor,provider_fee_tax_minor,provider_net_minor,bank_credit_minor,period_closed_at,bank_credit_at,finance_actor,evidence_sha256)
 VALUES(v_batch,p_request,p_merchant,v_org,p_provider_ref,p_report_sha,p_bank_account_sha,p_bank_sha,p_bank_line_sha,p_provider_utr_sha,v_gross,v_fee,v_fee_tax,p_expected_net,p_bank_credit,p_closed_at,p_bank_credit_at,actor,p_evidence_sha);
 FOR q IN SELECT value FROM jsonb_array_elements(v_calcs) LOOP
  INSERT INTO marketplace.city_commercial_settlement_allocations(order_id,batch_id,contract_id,capture_event_id,payment_id,captured_minor,refunded_minor,provider_fee_minor,provider_fee_tax_minor,seller_payable_minor,commission_payable_minor,merchant_service_payable_minor,tax_liability_minor,counter_payable_minor,calculation)
  VALUES((q->>'orderId')::uuid,v_batch,(q->>'contractId')::uuid,(q->>'captureEventId')::uuid,(q->>'paymentId')::uuid,(q->>'capturedMinor')::bigint,(q->>'refundedMinor')::bigint,(q->>'providerFeeMinor')::bigint,(q->>'providerFeeTaxMinor')::bigint,(q->>'sellerPayableMinor')::bigint,(q->>'commissionPayableMinor')::bigint,(q->>'merchantServicePayableMinor')::bigint,(q->>'taxLiabilityMinor')::bigint,(q->>'counterPayableMinor')::bigint,q);
 END LOOP;
 RETURN v_batch;
END $$;

CREATE FUNCTION marketplace.confirm_city_commercial_settlement(p_batch uuid,p_review_sha text,p_confirmed boolean) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor uuid:=marketplace.current_auth_user_id();b marketplace.city_commercial_settlement_batches;a marketplace.city_commercial_settlement_allocations;
 old marketplace.city_commercial_settlement_confirmations;q jsonb;v_gross bigint:=0;v_fee bigint:=0;v_tax bigint:=0;
BEGIN
 IF actor IS NULL OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=actor AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL)
 OR p_batch IS NULL OR COALESCE(p_review_sha,'')!~'^[a-f0-9]{64}$' OR p_confirmed IS DISTINCT FROM true THEN RAISE EXCEPTION 'commercial_settlement_ops_confirmation_invalid' USING ERRCODE='42501'; END IF;
 SELECT * INTO STRICT b FROM marketplace.city_commercial_settlement_batches WHERE id=p_batch FOR UPDATE;
 IF b.finance_actor=actor OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=b.finance_actor AND platform_role='FINANCE' AND revoked_at IS NULL AND granted_at<=b.prepared_at)
 THEN RAISE EXCEPTION 'commercial_settlement_independent_ops_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO old FROM marketplace.city_commercial_settlement_confirmations WHERE batch_id=b.id;
 IF FOUND THEN IF old.ops_actor<>actor OR old.independent_review_sha256<>p_review_sha THEN RAISE EXCEPTION 'commercial_settlement_confirmation_conflict'; END IF;RETURN b.id;END IF;
 FOR a IN SELECT * FROM marketplace.city_commercial_settlement_allocations WHERE batch_id=b.id ORDER BY order_id FOR SHARE LOOP
  PERFORM 1 FROM marketplace.orders WHERE id=a.order_id FOR UPDATE;
  IF NOT marketplace.city_commercial_settlement_actor(actor,'OPERATIONS_ADMIN',a.order_id) OR NOT marketplace.city_commercial_settlement_actor(b.finance_actor,'FINANCE',a.order_id)
  THEN RAISE EXCEPTION 'commercial_settlement_review_actor_conflict' USING ERRCODE='42501'; END IF;
  q:=marketplace.city_commercial_settlement_calculation(a.order_id,a.provider_fee_minor,a.provider_fee_tax_minor);
  IF q IS DISTINCT FROM a.calculation THEN RAISE EXCEPTION 'commercial_settlement_allocation_changed' USING ERRCODE='55000'; END IF;
  v_gross:=v_gross+a.captured_minor-a.refunded_minor;v_fee:=v_fee+a.provider_fee_minor;v_tax:=v_tax+a.provider_fee_tax_minor;
 END LOOP;
 IF v_gross<>b.gross_after_refunds_minor OR v_fee<>b.provider_fee_minor OR v_tax<>b.provider_fee_tax_minor OR v_gross-v_fee-v_tax<>b.bank_credit_minor
 THEN RAISE EXCEPTION 'commercial_settlement_reconciliation_changed'; END IF;
 INSERT INTO marketplace.city_commercial_settlement_confirmations(batch_id,ops_actor,independent_review_sha256) VALUES(b.id,actor,p_review_sha);
 RETURN b.id;
END $$;

-- Double-entry view with two balanced legs: reconcile provider clearing to a
-- reviewed merchant bank statement; allocate collected funds to liabilities.
-- This is NOT a seller/counter/platform payout, bank receipt independently
-- fetched, GST invoice, or proof any beneficiary has been remitted money.
CREATE VIEW marketplace.city_commercial_settlement_postings AS
SELECT a.batch_id,a.order_id,c.currency,x.account,x.side,x.org_id,x.amount_minor
FROM marketplace.city_commercial_settlement_allocations a JOIN marketplace.city_commercial_settlement_confirmations ok ON ok.batch_id=a.batch_id
 JOIN marketplace.city_commercial_settlement_contracts c ON c.id=a.contract_id
CROSS JOIN LATERAL (VALUES
 ('ORDER_FUNDS_PENDING_ALLOCATION','DEBIT',NULL::uuid,a.captured_minor-a.refunded_minor),
 ('SELLER_PAYABLE','CREDIT',c.seller_org_id,a.seller_payable_minor),
 ('PLATFORM_COMMISSION_PAYABLE','CREDIT',c.commission_org_id,a.commission_payable_minor),
 ('MERCHANT_SERVICE_PAYABLE','CREDIT',c.merchant_service_org_id,a.merchant_service_payable_minor),
 ('TAX_LIABILITY','CREDIT',c.tax_liability_org_id,a.tax_liability_minor),
 ('COUNTER_PAYABLE','CREDIT',c.counter_org_id,a.counter_payable_minor),
 ('PSP_FEE_CLEARING','CREDIT',NULL::uuid,a.provider_fee_minor+a.provider_fee_tax_minor),
 ('MERCHANT_BANK_REVIEWED_CLEARING','DEBIT',c.merchant_receiving_org_id,a.captured_minor-a.refunded_minor-a.provider_fee_minor-a.provider_fee_tax_minor),
 ('PSP_FEE_CLEARING','DEBIT',NULL::uuid,a.provider_fee_minor+a.provider_fee_tax_minor),
 ('PSP_CLEARING','CREDIT',NULL::uuid,a.captured_minor-a.refunded_minor)
) x(account,side,org_id,amount_minor)
WHERE x.amount_minor>0;
REVOKE ALL ON marketplace.city_commercial_settlement_postings FROM PUBLIC,anonymous,authenticated;
-- After later return/refund/dispute/revocation, immutable historical statement
-- remains, but NO downstream payout may treat the old liability as current.
CREATE FUNCTION marketplace.city_commercial_settlement_allocation_current(p_order uuid) RETURNS boolean LANGUAGE plpgsql SET search_path=pg_catalog,marketplace AS $$
DECLARE a marketplace.city_commercial_settlement_allocations;q jsonb;
BEGIN
 SELECT * INTO a FROM marketplace.city_commercial_settlement_allocations WHERE order_id=p_order;
 IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_settlement_confirmations WHERE batch_id=a.batch_id) THEN RETURN false; END IF;
 q:=marketplace.city_commercial_settlement_calculation(a.order_id,a.provider_fee_minor,a.provider_fee_tax_minor);
 RETURN q IS NOT DISTINCT FROM a.calculation;
EXCEPTION WHEN OTHERS THEN RETURN false;
END $$;
REVOKE ALL ON FUNCTION marketplace.validate_city_commercial_settlement_contract(),marketplace.city_commercial_settlement_calculation(uuid,bigint,bigint),marketplace.city_commercial_settlement_actor(uuid,text,uuid),marketplace.city_commercial_settlement_allocation_current(uuid),marketplace.prepare_city_commercial_settlement(uuid,uuid,text,text,text,text,text,text,text,bigint,bigint,timestamptz,timestamptz,jsonb,text,boolean),marketplace.confirm_city_commercial_settlement(uuid,text,boolean) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.prepare_city_commercial_settlement(uuid,uuid,text,text,text,text,text,text,text,bigint,bigint,timestamptz,timestamptz,jsonb,text,boolean),marketplace.confirm_city_commercial_settlement(uuid,text,boolean) TO authenticated;
-- Live orders cannot enter commercial checkout or provider creation without
-- separately approved settlement obligations, recorded before buyer confirmed.
-- Test/disposable flows remain available and cannot become live via this gate.
CREATE FUNCTION marketplace.city_commercial_settlement_contract_current_for_sale(p_scope uuid,p_checkout_created timestamptz)
RETURNS boolean LANGUAGE plpgsql SET search_path=pg_catalog,marketplace AS $$
DECLARE c marketplace.city_commercial_settlement_contracts;s marketplace.city_commercial_offer_scopes;
BEGIN
 SELECT * INTO s FROM marketplace.city_commercial_offer_scopes WHERE id=p_scope FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO c FROM marketplace.city_commercial_settlement_contracts WHERE offer_scope_id=s.id FOR SHARE;
 IF NOT FOUND OR c.approved_at>p_checkout_created OR c.recorded_at>p_checkout_created OR c.valid_until<=clock_timestamp()
 OR c.terms_sha256<>s.terms_sha256 OR c.sale_model<>s.sale_model
 OR c.seller_per_unit_minor+c.commission_per_unit_minor+c.merchant_per_unit_minor<>s.unit_price_minor
 OR c.tax_per_unit_minor<>s.tax_per_unit_minor OR c.counter_fee_minor+c.merchant_pickup_fee_minor<>s.pickup_fee_minor
 THEN RETURN false; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=c.finance_reviewer_id AND platform_role='FINANCE' AND revoked_at IS NULL AND granted_at<=c.approved_at FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=c.ops_approver_id AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL AND granted_at<=c.approved_at FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 RETURN EXISTS(SELECT 1 FROM marketplace.commercial_merchant_seller_scopes m JOIN marketplace.seller_listings l ON l.id=s.listing_id AND l.organisation_id=m.seller_organisation_id
 WHERE m.id=s.merchant_scope_id AND m.merchant_account_id=c.merchant_account_id AND l.organisation_id=c.seller_org_id)
 AND NOT EXISTS(SELECT 1 FROM marketplace.organisation_members WHERE user_id IN(c.finance_reviewer_id,c.ops_approver_id) AND organisation_id IN(c.seller_org_id,c.counter_org_id) AND membership_status='ACTIVE');
END $$;
CREATE FUNCTION marketplace.guard_live_commercial_settlement_checkout() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,marketplace AS $$
BEGIN
 IF NEW.mode='live' AND NOT marketplace.city_commercial_settlement_contract_current_for_sale(NEW.offer_scope_id,NEW.created_at) THEN RAISE EXCEPTION 'commercial_live_checkout_settlement_contract_required' USING ERRCODE='55000'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER commercial_live_checkout_settlement_contract BEFORE INSERT ON marketplace.city_commercial_checkout_orders FOR EACH ROW EXECUTE FUNCTION marketplace.guard_live_commercial_settlement_checkout();
CREATE FUNCTION marketplace.guard_live_commercial_settlement_intent() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,marketplace AS $$
DECLARE c marketplace.city_commercial_checkout_orders;
BEGIN
 SELECT * INTO STRICT c FROM marketplace.city_commercial_checkout_orders WHERE order_id=NEW.order_id FOR SHARE;
 IF c.mode='live' AND NOT marketplace.city_commercial_settlement_contract_current_for_sale(c.offer_scope_id,c.created_at) THEN RAISE EXCEPTION 'commercial_live_payment_settlement_contract_required' USING ERRCODE='55000'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER commercial_live_payment_settlement_contract BEFORE INSERT ON marketplace.commercial_payment_intents FOR EACH ROW EXECUTE FUNCTION marketplace.guard_live_commercial_settlement_intent();
REVOKE ALL ON FUNCTION marketplace.city_commercial_settlement_contract_current_for_sale(uuid,timestamptz),marketplace.guard_live_commercial_settlement_checkout(),marketplace.guard_live_commercial_settlement_intent() FROM PUBLIC,anonymous,authenticated;
-- Read-only scoped finance/operations statement review. No raw bank account,
-- UTR, report file bytes, customer identity or payout authorization.
CREATE FUNCTION marketplace.read_city_commercial_settlement_batch(p_batch uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor uuid:=marketplace.current_auth_user_id();result jsonb;
BEGIN
 IF actor IS NULL OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=actor AND platform_role IN('FINANCE','OPERATIONS_ADMIN') AND revoked_at IS NULL)
 THEN RAISE EXCEPTION 'commercial_settlement_finance_ops_required' USING ERRCODE='42501'; END IF;
 IF EXISTS(SELECT 1 FROM marketplace.city_commercial_settlement_allocations a JOIN marketplace.city_commercial_settlement_contracts ct ON ct.id=a.contract_id
 JOIN marketplace.organisation_members m ON m.organisation_id IN(ct.seller_org_id,ct.counter_org_id) WHERE a.batch_id=p_batch AND m.user_id=actor AND m.membership_status='ACTIVE')
 THEN RAISE EXCEPTION 'commercial_settlement_related_party_scope_denied' USING ERRCODE='42501'; END IF;
 SELECT jsonb_build_object('batchId',b.id,'status',CASE WHEN confirmation.batch_id IS NULL THEN 'AWAITING_OPS_CONFIRMATION' ELSE 'REVIEWED_STATEMENT_MATCH' END,
 'payoutStatus','NOT_PAID_BY_THIS_SYSTEM','merchantAccountId',b.merchant_account_id,'providerSettlementRef',b.provider_settlement_ref,
 'grossAfterRefundsMinor',b.gross_after_refunds_minor,'providerFeeMinor',b.provider_fee_minor,'providerFeeTaxMinor',b.provider_fee_tax_minor,
 'providerNetMinor',b.provider_net_minor,'bankCreditMinor',b.bank_credit_minor,'currency',b.currency,'periodClosedAt',b.period_closed_at,'bankCreditAt',b.bank_credit_at,
 'providerReportSha256',b.provider_report_sha256,'bankStatementSha256',b.bank_statement_sha256,'bankStatementLineSha256',b.bank_statement_line_sha256,'utrBindingSha256',b.utr_binding_sha256,
 'lines',(SELECT jsonb_agg(jsonb_build_object('orderId',a.order_id,'capturedMinor',a.captured_minor,'refundedMinor',a.refunded_minor,'sellerPayableMinor',a.seller_payable_minor,'commissionPayableMinor',a.commission_payable_minor,'merchantServicePayableMinor',a.merchant_service_payable_minor,'taxLiabilityMinor',a.tax_liability_minor,'counterPayableMinor',a.counter_payable_minor,'providerFeeMinor',a.provider_fee_minor,'providerFeeTaxMinor',a.provider_fee_tax_minor) ORDER BY a.order_id) FROM marketplace.city_commercial_settlement_allocations a WHERE a.batch_id=b.id))
 INTO result FROM marketplace.city_commercial_settlement_batches b LEFT JOIN marketplace.city_commercial_settlement_confirmations confirmation ON confirmation.batch_id=b.id WHERE b.id=p_batch;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION marketplace.read_city_commercial_settlement_batch(uuid) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.read_city_commercial_settlement_batch(uuid) TO authenticated;
COMMIT;
