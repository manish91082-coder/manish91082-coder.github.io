-- Separate synthetic HOME COD refund evidence only after actual physical
-- return and exact original synthetic receipt/day match. No disbursement,
-- provider refund or canonical payment-state bypass.
BEGIN;
DO $$ BEGIN IF current_database()!~'^gramsetu_stock_test_[a-f0-9]{12}$' THEN RAISE EXCEPTION 'home_cod_refund_test_only' USING ERRCODE='42501'; END IF; END $$;
CREATE TABLE marketplace.home_cod_test_refund_packets(
 id uuid PRIMARY KEY, order_id uuid NOT NULL REFERENCES marketplace.home_cod_test_customer_receipts(order_id),
 return_id uuid NOT NULL REFERENCES marketplace.city_commercial_home_return_requests(return_id),
 buyer_id uuid NOT NULL REFERENCES neon_auth."user"(id), receiver_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 finance_id uuid NOT NULL REFERENCES neon_auth."user"(id), ops_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 amount_minor bigint NOT NULL CHECK(amount_minor>0), original_receipt_id uuid NOT NULL REFERENCES marketplace.home_cod_test_customer_receipts(receipt_id),
 identity_review_sha256 text NOT NULL CHECK(identity_review_sha256~'^[a-f0-9]{64}$'),
 disbursement_test_evidence_sha256 text NOT NULL CHECK(disbursement_test_evidence_sha256~'^[a-f0-9]{64}$'),
 evidence_reference uuid NOT NULL UNIQUE, reviewed_at timestamptz NOT NULL DEFAULT clock_timestamp(), expires_at timestamptz NOT NULL,
 CHECK(buyer_id NOT IN(receiver_id,finance_id,ops_id) AND receiver_id NOT IN(finance_id,ops_id) AND finance_id<>ops_id),
 CHECK(isfinite(reviewed_at) AND isfinite(expires_at) AND reviewed_at<expires_at AND expires_at<=reviewed_at+interval '5 minutes')
);
CREATE TABLE marketplace.home_cod_test_refund_receipts(
 order_id uuid PRIMARY KEY REFERENCES marketplace.home_cod_test_customer_receipts(order_id),
 return_id uuid NOT NULL UNIQUE REFERENCES marketplace.city_commercial_home_return_requests(return_id),
 packet_id uuid NOT NULL UNIQUE REFERENCES marketplace.home_cod_test_refund_packets(id), request_id uuid NOT NULL UNIQUE,
 receipt_id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(), original_receipt_id uuid NOT NULL REFERENCES marketplace.home_cod_test_customer_receipts(receipt_id),
 buyer_id uuid NOT NULL REFERENCES neon_auth."user"(id), receiver_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 amount_minor bigint NOT NULL CHECK(amount_minor>0), currency char(3) NOT NULL CHECK(currency='INR'),
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
DO $$ DECLARE t text;BEGIN FOREACH t IN ARRAY ARRAY['home_cod_test_refund_packets','home_cod_test_refund_receipts'] LOOP
 EXECUTE format('ALTER TABLE marketplace.%I ENABLE ROW LEVEL SECURITY',t);EXECUTE format('ALTER TABLE marketplace.%I FORCE ROW LEVEL SECURITY',t);EXECUTE format('REVOKE ALL ON marketplace.%I FROM PUBLIC,anonymous,authenticated',t);
 EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.%I FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite()',t||'_immutable',t); END LOOP;END $$;
CREATE FUNCTION marketplace.record_home_cod_test_refund_receipt(p_packet uuid,p_request uuid,p_build text,p_confirmed boolean) RETURNS jsonb
 LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE u uuid:=marketplace.current_auth_user_id(); p marketplace.home_cod_test_refund_packets; h marketplace.city_commercial_home_checkout_orders; i marketplace.home_cod_test_intent_reviews; c marketplace.city_commercial_cash_channel_reviews; r marketplace.home_cod_test_customer_receipts; old marketplace.home_cod_test_refund_receipts; ret marketplace.city_commercial_home_return_requests; pol marketplace.city_commercial_home_return_policies; contract marketplace.city_commercial_home_contracts; amount bigint; fee bigint:=0;
BEGIN
 IF current_database()!~'^gramsetu_stock_test_[a-f0-9]{12}$' OR u IS NULL OR p_packet IS NULL OR p_request IS NULL OR p_confirmed IS DISTINCT FROM true OR current_setting('transaction_isolation')<>'read committed' THEN RAISE EXCEPTION 'home_cod_refund_test_closed' USING ERRCODE='42501'; END IF;
 SELECT * INTO p FROM marketplace.home_cod_test_refund_packets WHERE id=p_packet FOR SHARE;
 PERFORM 1 FROM marketplace.orders WHERE id=p.order_id FOR UPDATE;
 SELECT * INTO h FROM marketplace.city_commercial_home_checkout_orders WHERE order_id=p.order_id FOR SHARE;
 SELECT * INTO i FROM marketplace.home_cod_test_intent_reviews WHERE order_id=p.order_id FOR SHARE;
 SELECT * INTO c FROM marketplace.city_commercial_cash_channel_reviews WHERE id=i.cash_review_id FOR SHARE;
 SELECT * INTO r FROM marketplace.home_cod_test_customer_receipts WHERE order_id=p.order_id FOR SHARE;
 SELECT * INTO ret FROM marketplace.city_commercial_home_return_requests WHERE return_id=p.return_id AND order_id=p.order_id FOR SHARE;
 SELECT * INTO pol FROM marketplace.city_commercial_home_return_policies WHERE id=ret.policy_id AND contract_id=h.contract_id FOR SHARE;
 SELECT * INTO contract FROM marketplace.city_commercial_home_contracts WHERE id=h.contract_id FOR SHARE;
 IF p.id IS NULL OR h.order_id IS NULL OR i.order_id IS NULL OR c.id IS NULL OR r.order_id IS NULL OR ret.return_id IS NULL OR pol.id IS NULL OR contract.id IS NULL OR c.mode<>'test' OR c.channel<>'HOME_COD' OR c.build_sha IS DISTINCT FROM p_build OR p.reviewed_at>clock_timestamp() OR p.expires_at<=clock_timestamp()
 OR p.receiver_id<>u OR p.buyer_id<>r.buyer_id OR p.original_receipt_id<>r.receipt_id OR p.finance_id<>c.finance_reviewer_id OR p.ops_id<>c.ops_approver_id OR r.amount_minor<>h.amount_minor OR r.currency<>'INR'
 OR NOT EXISTS(SELECT 1 FROM marketplace.organisation_members WHERE id=c.cash_receiver_member_id AND user_id=u AND membership_status='ACTIVE')
 OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=p.finance_id AND platform_role='FINANCE' AND revoked_at IS NULL)
 OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=p.ops_id AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL)
 OR NOT marketplace.lock_city_commercial_buyer_current(h.customer_profile_id)
 OR NOT EXISTS(SELECT 1 FROM marketplace.home_cod_test_finance_reviews WHERE order_id=p.order_id AND result='TEST_MATCHED_NOT_SETTLED')
 OR NOT EXISTS(SELECT 1 FROM marketplace.home_cod_test_daily_closes WHERE cash_review_id=c.id AND result='TEST_DAY_MATCHED_NOT_SETTLED')
 OR NOT EXISTS(SELECT 1 FROM marketplace.returns WHERE id=p.return_id AND order_id=p.order_id AND return_status='RECEIVED')
 OR NOT marketplace.city_commercial_home_return_received_current(p.return_id)
 OR EXISTS(SELECT 1 FROM marketplace.payments WHERE order_id=p.order_id)
 OR EXISTS(SELECT 1 FROM marketplace.refunds WHERE order_id=p.order_id)
 THEN RAISE EXCEPTION 'home_cod_refund_test_closed' USING ERRCODE='42501'; END IF;
 PERFORM marketplace.home_cod_test_lane_lock(c.id);
 IF pol.delivery_fee_refund_rule='REVIEW_REQUIRED' OR ret.quantity>h.quantity THEN RAISE EXCEPTION 'home_cod_refund_test_closed' USING ERRCODE='42501'; END IF;
 IF pol.delivery_fee_refund_rule='ON_FULL_ORDER_RETURN' AND ret.quantity=h.quantity THEN fee:=contract.delivery_partner_fee_minor+contract.merchant_delivery_fee_minor; END IF;
 amount:=(contract.seller_per_unit_minor+contract.commission_per_unit_minor+contract.merchant_per_unit_minor+contract.tax_per_unit_minor)*ret.quantity+fee;
 IF amount<=0 OR amount>r.amount_minor OR p.amount_minor<>amount THEN RAISE EXCEPTION 'home_cod_refund_test_amount' USING ERRCODE='55000'; END IF;
 SELECT * INTO old FROM marketplace.home_cod_test_refund_receipts WHERE order_id=p.order_id;
 IF FOUND THEN IF (old.packet_id,old.request_id,old.receiver_id,old.original_receipt_id,old.amount_minor) IS DISTINCT FROM(p.id,p_request,u,r.receipt_id,amount) THEN RAISE EXCEPTION 'home_cod_refund_test_conflict' USING ERRCODE='22023'; END IF; RETURN jsonb_build_object('status','TEST_REFUND_RECEIPT_ONLY','test_only',true,'disbursement_enabled',false,'amount_minor',amount); END IF;
 INSERT INTO marketplace.home_cod_test_refund_receipts(order_id,return_id,packet_id,request_id,original_receipt_id,buyer_id,receiver_id,amount_minor,currency) VALUES(p.order_id,p.return_id,p.id,p_request,r.receipt_id,r.buyer_id,u,amount,'INR');
 RETURN jsonb_build_object('status','TEST_REFUND_RECEIPT_ONLY','test_only',true,'disbursement_enabled',false,'amount_minor',amount);
END $$;
REVOKE ALL ON FUNCTION marketplace.record_home_cod_test_refund_receipt(uuid,uuid,text,boolean) FROM PUBLIC,anonymous,authenticated;
COMMIT;
