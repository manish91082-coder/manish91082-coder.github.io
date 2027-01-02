-- 0178: home delivered settlement shares 0166's immutable allocations,
-- batches, confirmations and postings. Test-only; no payout/refund issuance.
BEGIN;
ALTER TABLE marketplace.city_commercial_settlement_allocations
 DROP CONSTRAINT city_commercial_settlement_allocations_order_id_fkey,
 ALTER COLUMN contract_id DROP NOT NULL,
 ADD COLUMN home_contract_id uuid REFERENCES marketplace.city_commercial_home_contracts(id),
 ADD COLUMN delivery_payable_minor bigint NOT NULL DEFAULT 0 CHECK(delivery_payable_minor>=0),
 ADD CONSTRAINT commercial_settlement_canonical_order FOREIGN KEY(order_id) REFERENCES marketplace.orders(id),
 ADD CONSTRAINT commercial_settlement_exact_contract CHECK((contract_id IS NULL)<>(home_contract_id IS NULL) AND (contract_id IS NULL OR delivery_payable_minor=0) AND (home_contract_id IS NULL OR counter_payable_minor=0));
DO $$ DECLARE n text; BEGIN
 SELECT conname INTO STRICT n FROM pg_constraint WHERE conrelid='marketplace.city_commercial_settlement_allocations'::regclass AND contype='c' AND pg_get_constraintdef(oid) LIKE '%seller_payable_minor%commission_payable_minor%merchant_service_payable_minor%';
 EXECUTE format('ALTER TABLE marketplace.city_commercial_settlement_allocations DROP CONSTRAINT %I',n);
END $$;
ALTER TABLE marketplace.city_commercial_settlement_allocations ADD CONSTRAINT commercial_settlement_exact_liability CHECK(seller_payable_minor+commission_payable_minor+merchant_service_payable_minor+tax_liability_minor+counter_payable_minor+delivery_payable_minor+provider_fee_minor+provider_fee_tax_minor=captured_minor-refunded_minor);
CREATE FUNCTION marketplace.guard_commercial_settlement_order_contract() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,marketplace AS $$
BEGIN
 IF NEW.home_contract_id IS NOT NULL THEN
 IF NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_home_checkout_orders h WHERE h.order_id=NEW.order_id AND h.contract_id=NEW.home_contract_id AND h.mode='test' AND marketplace.commercial_payment_mode_matches_database('test'))
 OR EXISTS(SELECT 1 FROM marketplace.city_commercial_checkout_orders WHERE order_id=NEW.order_id)
 THEN RAISE EXCEPTION 'settlement_home_contract_scope_invalid' USING ERRCODE='55000';END IF;
 ELSE
 IF NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_checkout_orders c JOIN marketplace.city_commercial_settlement_contracts ct ON ct.offer_scope_id=c.offer_scope_id
 WHERE c.order_id=NEW.order_id AND ct.id=NEW.contract_id)
 OR EXISTS(SELECT 1 FROM marketplace.city_commercial_home_checkout_orders WHERE order_id=NEW.order_id)
 THEN RAISE EXCEPTION 'settlement_pickup_contract_scope_invalid' USING ERRCODE='55000';END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER commercial_settlement_order_contract_guard BEFORE INSERT ON marketplace.city_commercial_settlement_allocations FOR EACH ROW EXECUTE FUNCTION marketplace.guard_commercial_settlement_order_contract();

-- Home aftercare support remains separate. Prevent pickup or generic raw
-- return/refund rows from pretending home receipt/authorization exists.
CREATE FUNCTION marketplace.guard_city_commercial_home_aftercare_boundary() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,marketplace AS $$
DECLARE new_order uuid;old_order uuid;new_payment uuid;old_payment uuid;
BEGIN
 IF TG_OP<>'DELETE' THEN new_order:=NEW.order_id;IF TG_TABLE_NAME='refunds' THEN new_payment:=NEW.payment_id;END IF;END IF;
 IF TG_OP<>'INSERT' THEN old_order:=OLD.order_id;IF TG_TABLE_NAME='refunds' THEN old_payment:=OLD.payment_id;END IF;END IF;
 IF EXISTS(SELECT 1 FROM marketplace.city_commercial_home_checkout_orders h WHERE h.order_id IN(new_order,old_order))
 OR EXISTS(SELECT 1 FROM marketplace.payments p JOIN marketplace.city_commercial_home_checkout_orders h ON h.order_id=p.order_id WHERE p.id IN(new_payment,old_payment))
 THEN RAISE EXCEPTION 'commercial_home_aftercare_not_released' USING ERRCODE='55000';END IF;
 IF TG_OP='DELETE' THEN RETURN OLD;END IF;RETURN NEW;
END $$;
CREATE TRIGGER commercial_home_return_boundary BEFORE INSERT OR UPDATE OR DELETE ON marketplace.returns FOR EACH ROW EXECUTE FUNCTION marketplace.guard_city_commercial_home_aftercare_boundary();
CREATE TRIGGER commercial_home_refund_boundary BEFORE INSERT OR UPDATE OR DELETE ON marketplace.refunds FOR EACH ROW EXECUTE FUNCTION marketplace.guard_city_commercial_home_aftercare_boundary();

-- Home exact delivered canonical evidence, original contract and actual
-- payment journal. Historical fulfilment proof does not depend on live sale
-- eligibility or a slot still being open. No refund/return obligation inferred.
CREATE FUNCTION marketplace.city_commercial_home_settlement_calculation(p_order uuid,p_fee bigint,p_fee_tax bigint)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,marketplace AS $$
DECLARE o marketplace.orders;h marketplace.city_commercial_home_checkout_orders;c marketplace.city_commercial_home_contracts;
 s marketplace.city_commercial_offer_scopes;q marketplace.city_commercial_home_quote_scopes;r marketplace.stock_reservations;
 i marketplace.commercial_payment_intents;p marketplace.payments;j marketplace.commercial_capture_journal;
 v_seller bigint;v_comm bigint;v_merchant bigint;v_tax bigint;v_delivery bigint;v_fee bigint;
BEGIN
 IF p_fee IS NULL OR p_fee_tax IS NULL OR p_fee<0 OR p_fee_tax<0 THEN RAISE EXCEPTION 'commercial_settlement_fee_invalid';END IF;
 SELECT * INTO STRICT o FROM marketplace.orders WHERE id=p_order FOR UPDATE;
 SELECT * INTO STRICT h FROM marketplace.city_commercial_home_checkout_orders WHERE order_id=o.id FOR SHARE;
 SELECT * INTO STRICT c FROM marketplace.city_commercial_home_contracts WHERE id=h.contract_id FOR SHARE;
 SELECT * INTO STRICT s FROM marketplace.city_commercial_offer_scopes WHERE id=h.source_offer_scope_id FOR SHARE;
 SELECT * INTO STRICT q FROM marketplace.city_commercial_home_quote_scopes WHERE id=h.home_scope_id FOR SHARE;
 SELECT * INTO STRICT r FROM marketplace.stock_reservations WHERE id=h.stock_reservation_id FOR SHARE;
 PERFORM 1 FROM marketplace.inventory_lots WHERE id=h.lot_id AND lot_status NOT IN('QUARANTINE','RECALLED') FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'commercial_home_settlement_lot_safety_hold' USING ERRCODE='55000';END IF;
 SELECT * INTO STRICT i FROM marketplace.commercial_payment_intents WHERE order_id=o.id FOR UPDATE;
 SELECT * INTO STRICT p FROM marketplace.payments WHERE id=i.payment_id AND order_id=o.id FOR UPDATE;
 SELECT * INTO STRICT j FROM marketplace.commercial_capture_journal WHERE payment_id=p.id AND credit_account='ORDER_FUNDS_PENDING_ALLOCATION' FOR SHARE;
 IF h.mode<>'test' OR c.mode<>'test' OR q.mode<>'test' OR s.mode<>'test' OR NOT marketplace.commercial_payment_mode_matches_database('test')
 OR o.order_status<>'DELIVERED' OR h.customer_profile_id<>o.customer_profile_id OR h.seller_org_id<>o.seller_organisation_id
 OR c.seller_org_id<>o.seller_organisation_id OR c.seller_org_id=c.delivery_org_id OR c.home_scope_id<>q.id OR c.slot_id<>h.slot_id OR c.merchant_scope_id<>h.merchant_scope_id OR c.merchant_scope_id<>s.merchant_scope_id
 OR c.sale_model<>s.sale_model OR c.home_terms_sha256<>q.home_terms_sha256 OR q.source_offer_scope_id<>s.id OR q.inventory_lot_id<>h.lot_id OR q.home_route_id<>h.route_id OR s.listing_id<>h.listing_id
 OR c.revoked_at IS NOT NULL OR c.approved_at>h.created_at OR c.valid_until<=h.created_at OR c.merchant_account_id<>i.merchant_account_id OR h.merchant_scope_id<>i.merchant_scope_id
 OR r.order_line_id<>h.order_line_id OR r.inventory_lot_id<>h.lot_id OR r.quantity<>h.quantity OR r.consumed_at IS NULL OR r.released_at IS NOT NULL
 OR NOT EXISTS(SELECT 1 FROM marketplace.fulfilment_slot_holds sh WHERE sh.stock_reservation_id=r.id AND sh.slot_id=h.slot_id AND sh.released_at IS NULL)
 OR NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_home_handovers hand
 JOIN marketplace.city_commercial_home_courier_receipts cr ON cr.order_id=hand.order_id AND cr.actor_user_id=hand.actor_user_id
 JOIN marketplace.city_commercial_home_dispatch_offers off ON off.order_id=hand.order_id
 JOIN marketplace.city_commercial_home_pack_evidence pack ON pack.order_id=hand.order_id AND pack.actor_user_id=off.actor_user_id AND pack.stock_reservation_id=r.id
 JOIN marketplace.city_commercial_home_dispatch_authorizations au ON au.id=pack.authorization_id AND au.contract_id=c.id
 JOIN marketplace.city_commercial_delivery_admissions ca ON ca.id=au.courier_admission_id AND ca.partner_profile_id=h.delivery_partner_id AND ca.organisation_id=c.delivery_org_id AND ca.actor_user_id=cr.actor_user_id
 JOIN marketplace.partner_assignments pa ON pa.id=cr.assignment_id AND pa.order_id=hand.order_id AND pa.partner_profile_id=h.delivery_partner_id AND pa.assignment_type='DELIVERY' AND pa.assignment_status='COMPLETED' AND pa.completed_at=hand.handed_over_at
 WHERE hand.order_id=o.id AND hand.stock_reservation_id=r.id AND hand.address_review_id=h.address_review_id AND hand.handed_over_at=r.consumed_at AND pack.quantity=h.quantity AND cr.quantity=pack.quantity AND cr.seal_sha256=pack.seal_sha256
 AND pack.actor_user_id<>cr.actor_user_id AND pack.packed_at>=h.created_at AND off.dispatched_at>=pack.packed_at AND cr.received_at>=off.dispatched_at AND hand.handed_over_at>=cr.received_at AND hand.handed_over_at<h.eligible_until)
 OR (SELECT count(*) FROM marketplace.inventory_movements m WHERE m.inventory_lot_id=h.lot_id AND m.reference_type='ORDER_LINE' AND m.reference_id=h.order_line_id AND m.movement_type='DISPATCH' AND m.quantity_delta= -h.quantity)<>1
 OR EXISTS(SELECT 1 FROM marketplace.city_commercial_checkout_orders WHERE order_id=o.id)
 OR EXISTS(SELECT 1 FROM marketplace.city_commercial_home_test_orders WHERE order_id=o.id)
 OR EXISTS(SELECT 1 FROM marketplace.city_commercial_home_unpaid_cancellations WHERE order_id=o.id)
 OR p.payment_provider<>'RAZORPAY' OR p.payment_status<>'CAPTURED' OR p.amount<>o.grand_total OR p.currency<>'INR' OR o.currency<>'INR'
 OR j.currency<>'INR' OR j.amount_minor<>p.amount*100 OR j.amount_minor<>h.amount_minor OR j.merchant_account_id<>c.merchant_account_id OR p.provider_payment_reference IS DISTINCT FROM j.provider_payment_id
 OR (SELECT count(*) FROM marketplace.payments WHERE order_id=o.id)<>1 OR (SELECT count(*) FROM marketplace.commercial_capture_journal WHERE payment_id=p.id)<>1
 OR EXISTS(SELECT 1 FROM marketplace.returns WHERE order_id=o.id)
 OR EXISTS(SELECT 1 FROM marketplace.refunds WHERE order_id=o.id OR payment_id=p.id)
 OR EXISTS(SELECT 1 FROM marketplace.commercial_refund_journal WHERE capture_event_id=j.payment_event_id)
 OR EXISTS(SELECT 1 FROM marketplace.commercial_provider_evidence e WHERE e.payment_id=p.id AND (e.result='REVIEW' OR COALESCE((e.evidence->>'amountRefundedMinor')::bigint,0)>0))
 OR EXISTS(SELECT 1 FROM marketplace.commercial_provider_evidence e WHERE e.merchant_account_id=c.merchant_account_id AND e.payment_id IS NULL AND e.evidence->>'event' LIKE 'payment.dispute.%')
 OR EXISTS(SELECT 1 FROM marketplace.support_tickets t WHERE t.order_id=o.id) -- until independently released home aftercare exists
 OR EXISTS(SELECT 1 FROM marketplace.inventory_lots lot WHERE lot.id=h.lot_id AND lot.lot_status IN('QUARANTINE','RECALLED'))
 OR NOT EXISTS(SELECT 1 FROM marketplace.commercial_merchant_accounts a WHERE a.id=c.merchant_account_id AND a.mode='test' AND marketplace.commercial_merchant_account_is_current(a.id,a.mode,false))
 OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=c.finance_reviewer_id AND platform_role='FINANCE' AND revoked_at IS NULL AND granted_at<=c.approved_at)
 OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=c.ops_approver_id AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL AND granted_at<=c.approved_at)
 THEN RAISE EXCEPTION 'commercial_home_settlement_source_not_eligible' USING ERRCODE='55000';END IF;
 IF c.sale_model='FRANCHISE_RETAIL_OWNED' AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_retail_offer_bindings b JOIN marketplace.city_commercial_wholesale_title_conversions t ON t.purchase_id=b.title_purchase_id AND t.destination_lot_id=b.title_lot_id
 WHERE b.offer_scope_id=s.id AND b.title_lot_id=r.inventory_lot_id AND b.seller_of_record_id=o.seller_organisation_id AND b.invoice_issuer_id=o.seller_organisation_id AND b.merchandise_beneficiary_id=o.seller_organisation_id AND b.refund_owner_id=o.seller_organisation_id)
 THEN RAISE EXCEPTION 'commercial_home_settlement_title_beneficiary_mismatch';END IF;
 IF s.unit_price_minor<>c.seller_per_unit_minor+c.commission_per_unit_minor+c.merchant_per_unit_minor OR s.tax_per_unit_minor<>c.tax_per_unit_minor
 OR q.delivery_fee_minor<>c.delivery_partner_fee_minor+c.merchant_delivery_fee_minor
 OR o.subtotal*100<>s.unit_price_minor*h.quantity OR o.tax_total*100<>c.tax_per_unit_minor*h.quantity OR o.delivery_fee*100<>q.delivery_fee_minor
 OR o.subtotal+o.tax_total+o.delivery_fee<>o.grand_total THEN RAISE EXCEPTION 'commercial_home_settlement_contract_amount_mismatch';END IF;
 v_seller:=c.seller_per_unit_minor*h.quantity;v_comm:=c.commission_per_unit_minor*h.quantity;
 v_merchant:=c.merchant_per_unit_minor*h.quantity+c.merchant_delivery_fee_minor;v_tax:=c.tax_per_unit_minor*h.quantity;v_delivery:=c.delivery_partner_fee_minor;v_fee:=p_fee+p_fee_tax;
 IF c.provider_fee_bearer='MERCHANT' THEN v_merchant:=v_merchant-v_fee;ELSE v_comm:=v_comm-v_fee;END IF;
 IF v_merchant<0 OR v_comm<0 OR v_seller+v_comm+v_merchant+v_tax+v_delivery+v_fee<>j.amount_minor OR j.amount_minor<=v_fee
 THEN RAISE EXCEPTION 'commercial_home_settlement_net_or_contract_fee_invalid';END IF;
 RETURN jsonb_build_object('orderId',o.id,'contractId',NULL,'homeContractId',c.id,'paymentId',p.id,'captureEventId',j.payment_event_id,
 'merchantAccountId',c.merchant_account_id,'merchantReceivingOrgId',c.merchant_receiving_org_id,'bankAccountSha256',c.bank_binding_sha256,
 'providerPaymentId',j.provider_payment_id,'capturedMinor',j.amount_minor,'refundedMinor',0,'providerFeeMinor',p_fee,'providerFeeTaxMinor',p_fee_tax,
 'sellerPayableMinor',v_seller,'commissionPayableMinor',v_comm,'merchantServicePayableMinor',v_merchant,'taxLiabilityMinor',v_tax,'counterPayableMinor',0,'deliveryPayableMinor',v_delivery,'currency','INR');
END $$;

CREATE OR REPLACE FUNCTION marketplace.city_commercial_settlement_calculation(p_order uuid,p_fee bigint,p_fee_tax bigint)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,marketplace AS $$
DECLARE o marketplace.orders;co marketplace.city_commercial_checkout_orders;ct marketplace.city_commercial_settlement_contracts;
 s marketplace.city_commercial_offer_scopes;h marketplace.stock_reservations;p marketplace.payments;i marketplace.commercial_payment_intents;j marketplace.commercial_capture_journal;
 v_refunds bigint;v_returned numeric;v_refunded_pickup bigint;v_remaining numeric;v_seller bigint;v_comm bigint;v_merchant bigint;v_tax bigint;v_counter bigint;v_fee bigint;
BEGIN
 IF EXISTS(SELECT 1 FROM marketplace.city_commercial_home_checkout_orders WHERE order_id=p_order) THEN
 RETURN marketplace.city_commercial_home_settlement_calculation(p_order,p_fee,p_fee_tax);
 END IF;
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

CREATE OR REPLACE FUNCTION marketplace.city_commercial_settlement_actor(p_actor uuid,p_role text,p_order uuid) RETURNS boolean LANGUAGE plpgsql SET search_path=pg_catalog,marketplace AS $$
BEGIN
 IF p_actor IS NULL OR p_role IS NULL OR p_role NOT IN('FINANCE','OPERATIONS_ADMIN') THEN RETURN false; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=p_actor AND platform_role=p_role AND revoked_at IS NULL FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 IF EXISTS(SELECT 1 FROM marketplace.city_commercial_home_checkout_orders WHERE order_id=p_order) THEN
 RETURN EXISTS(SELECT 1 FROM marketplace.city_commercial_home_checkout_orders h JOIN marketplace.city_commercial_home_contracts ct ON ct.id=h.contract_id JOIN marketplace.customer_profiles buyer ON buyer.id=h.customer_profile_id
 WHERE h.order_id=p_order AND h.mode='test' AND marketplace.commercial_payment_mode_matches_database('test') AND buyer.user_id<>p_actor
  AND NOT EXISTS(SELECT 1 FROM marketplace.organisation_members m WHERE m.user_id=p_actor AND m.membership_status='ACTIVE' AND m.organisation_id IN(ct.seller_org_id,ct.delivery_org_id,ct.commission_org_id,ct.merchant_service_org_id,ct.merchant_receiving_org_id,ct.tax_liability_org_id))
  AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_home_courier_receipts WHERE order_id=p_order AND actor_user_id=p_actor)
  AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_home_pack_evidence WHERE order_id=p_order AND actor_user_id=p_actor));
 END IF;
 RETURN EXISTS(SELECT 1 FROM marketplace.orders o JOIN marketplace.city_commercial_checkout_orders c ON c.order_id=o.id
 JOIN marketplace.city_commercial_settlement_contracts ct ON ct.offer_scope_id=c.offer_scope_id JOIN marketplace.customer_profiles b ON b.id=o.customer_profile_id
 WHERE o.id=p_order AND b.user_id<>p_actor AND NOT EXISTS(SELECT 1 FROM marketplace.organisation_members m WHERE m.user_id=p_actor AND m.membership_status='ACTIVE' AND m.organisation_id IN(ct.seller_org_id,ct.counter_org_id)));
END $$;

CREATE OR REPLACE FUNCTION marketplace.prepare_city_commercial_settlement(p_request uuid,p_merchant uuid,p_provider_ref text,p_bank_account_sha text,p_report_sha text,p_bank_sha text,p_bank_line_sha text,p_provider_utr_sha text,p_bank_utr_sha text,p_expected_net bigint,p_bank_credit bigint,p_closed_at timestamptz,p_bank_credit_at timestamptz,p_lines jsonb,p_evidence_sha text,p_confirmed boolean)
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
  INSERT INTO marketplace.city_commercial_settlement_allocations(order_id,batch_id,contract_id,home_contract_id,capture_event_id,payment_id,captured_minor,refunded_minor,provider_fee_minor,provider_fee_tax_minor,seller_payable_minor,commission_payable_minor,merchant_service_payable_minor,tax_liability_minor,counter_payable_minor,delivery_payable_minor,calculation)
  VALUES((q->>'orderId')::uuid,v_batch,(q->>'contractId')::uuid,(q->>'homeContractId')::uuid,(q->>'captureEventId')::uuid,(q->>'paymentId')::uuid,(q->>'capturedMinor')::bigint,(q->>'refundedMinor')::bigint,(q->>'providerFeeMinor')::bigint,(q->>'providerFeeTaxMinor')::bigint,(q->>'sellerPayableMinor')::bigint,(q->>'commissionPayableMinor')::bigint,(q->>'merchantServicePayableMinor')::bigint,(q->>'taxLiabilityMinor')::bigint,(q->>'counterPayableMinor')::bigint,COALESCE((q->>'deliveryPayableMinor')::bigint,0),q);
 END LOOP;
 RETURN v_batch;
END $$;

CREATE OR REPLACE VIEW marketplace.city_commercial_settlement_postings AS
SELECT a.batch_id,a.order_id,COALESCE(c.currency,'INR'::char(3)) AS currency,x.account,x.side,x.org_id,x.amount_minor
FROM marketplace.city_commercial_settlement_allocations a JOIN marketplace.city_commercial_settlement_confirmations ok ON ok.batch_id=a.batch_id
 LEFT JOIN marketplace.city_commercial_settlement_contracts c ON c.id=a.contract_id
 LEFT JOIN marketplace.city_commercial_home_contracts home ON home.id=a.home_contract_id
CROSS JOIN LATERAL (VALUES
 ('ORDER_FUNDS_PENDING_ALLOCATION','DEBIT',NULL::uuid,a.captured_minor-a.refunded_minor),
 ('SELLER_PAYABLE','CREDIT',COALESCE(c.seller_org_id,home.seller_org_id),a.seller_payable_minor),
 ('PLATFORM_COMMISSION_PAYABLE','CREDIT',COALESCE(c.commission_org_id,home.commission_org_id),a.commission_payable_minor),
 ('MERCHANT_SERVICE_PAYABLE','CREDIT',COALESCE(c.merchant_service_org_id,home.merchant_service_org_id),a.merchant_service_payable_minor),
 ('TAX_LIABILITY','CREDIT',COALESCE(c.tax_liability_org_id,home.tax_liability_org_id),a.tax_liability_minor),
 ('COUNTER_PAYABLE','CREDIT',c.counter_org_id,a.counter_payable_minor),
 ('DELIVERY_PARTNER_PAYABLE','CREDIT',home.delivery_org_id,a.delivery_payable_minor),
 ('PSP_FEE_CLEARING','CREDIT',NULL::uuid,a.provider_fee_minor+a.provider_fee_tax_minor),
 ('MERCHANT_BANK_REVIEWED_CLEARING','DEBIT',COALESCE(c.merchant_receiving_org_id,home.merchant_receiving_org_id),a.captured_minor-a.refunded_minor-a.provider_fee_minor-a.provider_fee_tax_minor),
 ('PSP_FEE_CLEARING','DEBIT',NULL::uuid,a.provider_fee_minor+a.provider_fee_tax_minor),
 ('PSP_CLEARING','CREDIT',NULL::uuid,a.captured_minor-a.refunded_minor)
) x(account,side,org_id,amount_minor)
WHERE x.amount_minor>0;


CREATE OR REPLACE FUNCTION marketplace.read_city_commercial_settlement_batch(p_batch uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor uuid:=marketplace.current_auth_user_id();result jsonb;
BEGIN
 IF actor IS NULL OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=actor AND platform_role IN('FINANCE','OPERATIONS_ADMIN') AND revoked_at IS NULL)
 THEN RAISE EXCEPTION 'commercial_settlement_finance_ops_required' USING ERRCODE='42501'; END IF;
 IF EXISTS(SELECT 1 FROM marketplace.city_commercial_settlement_allocations a JOIN marketplace.city_commercial_settlement_contracts ct ON ct.id=a.contract_id
 JOIN marketplace.organisation_members m ON m.organisation_id IN(ct.seller_org_id,ct.counter_org_id) WHERE a.batch_id=p_batch AND m.user_id=actor AND m.membership_status='ACTIVE')
 OR EXISTS(SELECT 1 FROM marketplace.city_commercial_settlement_allocations a JOIN marketplace.city_commercial_home_contracts ct ON ct.id=a.home_contract_id
 JOIN marketplace.organisation_members m ON m.organisation_id IN(ct.seller_org_id,ct.delivery_org_id,ct.commission_org_id,ct.merchant_service_org_id,ct.merchant_receiving_org_id,ct.tax_liability_org_id) WHERE a.batch_id=p_batch AND m.user_id=actor AND m.membership_status='ACTIVE')
 THEN RAISE EXCEPTION 'commercial_settlement_related_party_scope_denied' USING ERRCODE='42501'; END IF;
 SELECT jsonb_build_object('batchId',b.id,'status',CASE WHEN confirmation.batch_id IS NULL THEN 'AWAITING_OPS_CONFIRMATION' ELSE 'REVIEWED_STATEMENT_MATCH' END,
 'payoutStatus','NOT_PAID_BY_THIS_SYSTEM','merchantAccountId',b.merchant_account_id,'providerSettlementRef',b.provider_settlement_ref,
 'grossAfterRefundsMinor',b.gross_after_refunds_minor,'providerFeeMinor',b.provider_fee_minor,'providerFeeTaxMinor',b.provider_fee_tax_minor,
 'providerNetMinor',b.provider_net_minor,'bankCreditMinor',b.bank_credit_minor,'currency',b.currency,'periodClosedAt',b.period_closed_at,'bankCreditAt',b.bank_credit_at,
 'providerReportSha256',b.provider_report_sha256,'bankStatementSha256',b.bank_statement_sha256,'bankStatementLineSha256',b.bank_statement_line_sha256,'utrBindingSha256',b.utr_binding_sha256,
 'lines',(SELECT jsonb_agg(jsonb_build_object('orderId',a.order_id,'capturedMinor',a.captured_minor,'refundedMinor',a.refunded_minor,'sellerPayableMinor',a.seller_payable_minor,'commissionPayableMinor',a.commission_payable_minor,'merchantServicePayableMinor',a.merchant_service_payable_minor,'taxLiabilityMinor',a.tax_liability_minor,'counterPayableMinor',a.counter_payable_minor,'deliveryPayableMinor',a.delivery_payable_minor,'providerFeeMinor',a.provider_fee_minor,'providerFeeTaxMinor',a.provider_fee_tax_minor) ORDER BY a.order_id) FROM marketplace.city_commercial_settlement_allocations a WHERE a.batch_id=b.id))
 INTO result FROM marketplace.city_commercial_settlement_batches b LEFT JOIN marketplace.city_commercial_settlement_confirmations confirmation ON confirmation.batch_id=b.id WHERE b.id=p_batch;
 RETURN result;
END $$;

CREATE OR REPLACE FUNCTION marketplace.lock_city_commercial_settlement_review_actor(p_packet uuid,p_actor uuid,p_role text)
RETURNS boolean LANGUAGE plpgsql SET search_path=pg_catalog,marketplace AS $$
DECLARE packet marketplace.city_commercial_settlement_review_packets; line jsonb;
BEGIN
 IF p_role IS NULL OR p_role NOT IN('FINANCE','OPERATIONS_ADMIN') OR p_actor IS NULL THEN RETURN false; END IF;
 SELECT * INTO packet FROM marketplace.city_commercial_settlement_review_packets WHERE id=p_packet FOR UPDATE;
 IF NOT FOUND OR packet.reviewed_at>clock_timestamp()
 OR p_actor IS DISTINCT FROM (CASE WHEN p_role='FINANCE' THEN packet.finance_actor ELSE packet.ops_actor END)
 OR EXISTS(SELECT 1 FROM marketplace.city_commercial_settlement_review_packet_revocations WHERE packet_id=p_packet)
 OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=packet.finance_actor AND platform_role='FINANCE' AND revoked_at IS NULL AND granted_at<=packet.reviewed_at)
 OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=packet.ops_actor AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL AND granted_at<=packet.reviewed_at)
 THEN RETURN false; END IF;
 FOR line IN SELECT value FROM jsonb_array_elements(packet.lines) ORDER BY value->>'orderId' LOOP
  IF jsonb_typeof(line) IS DISTINCT FROM 'object' OR COALESCE(line->>'orderId','')!~'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
   OR NOT marketplace.city_commercial_settlement_actor(packet.finance_actor,'FINANCE',(line->>'orderId')::uuid)
   OR NOT marketplace.city_commercial_settlement_actor(packet.ops_actor,'OPERATIONS_ADMIN',(line->>'orderId')::uuid)
   OR (NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_checkout_orders c JOIN marketplace.city_commercial_settlement_contracts ct ON ct.offer_scope_id=c.offer_scope_id
     WHERE c.order_id=(line->>'orderId')::uuid AND ct.merchant_account_id=packet.merchant_account_id AND ct.bank_account_binding_sha256=packet.bank_account_sha)
     AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_home_checkout_orders h JOIN marketplace.city_commercial_home_contracts ct ON ct.id=h.contract_id WHERE h.order_id=(line->>'orderId')::uuid AND h.mode='test' AND ct.mode='test' AND ct.merchant_account_id=packet.merchant_account_id AND ct.bank_binding_sha256=packet.bank_account_sha AND marketplace.commercial_payment_mode_matches_database('test')))
   THEN RETURN false; END IF;
 END LOOP;
 RETURN true;
EXCEPTION WHEN invalid_text_representation THEN RETURN false;
END $$;
REVOKE ALL ON FUNCTION marketplace.guard_commercial_settlement_order_contract(),marketplace.guard_city_commercial_home_aftercare_boundary(),marketplace.city_commercial_home_settlement_calculation(uuid,bigint,bigint),marketplace.city_commercial_settlement_calculation(uuid,bigint,bigint),marketplace.city_commercial_settlement_actor(uuid,text,uuid),marketplace.prepare_city_commercial_settlement(uuid,uuid,text,text,text,text,text,text,text,bigint,bigint,timestamptz,timestamptz,jsonb,text,boolean),marketplace.read_city_commercial_settlement_batch(uuid),marketplace.lock_city_commercial_settlement_review_actor(uuid,uuid,text) FROM PUBLIC,anonymous,authenticated;
REVOKE ALL ON marketplace.city_commercial_settlement_postings FROM PUBLIC,anonymous,authenticated;
COMMIT;
