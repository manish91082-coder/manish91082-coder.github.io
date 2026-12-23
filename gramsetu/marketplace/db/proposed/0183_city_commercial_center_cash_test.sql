-- Center cash-at-pickup controlled test; canonical payment and events, no
-- RAZORPAY impersonation, real cash, home COD, payout or cash refund.
BEGIN;
CREATE TABLE marketplace.city_commercial_center_cash_authorizations(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), offer_scope_id uuid NOT NULL REFERENCES marketplace.city_commercial_offer_scopes(id),
 pickup_approval_id uuid NOT NULL REFERENCES marketplace.partner_pickup_site_approvals(id), collector_member_id uuid NOT NULL REFERENCES marketplace.organisation_members(id), receiver_member_id uuid NOT NULL REFERENCES marketplace.organisation_members(id),
 finance_reviewer_id uuid NOT NULL REFERENCES neon_auth."user"(id), ops_approver_id uuid NOT NULL REFERENCES neon_auth."user"(id), cash_policy_sha256 text NOT NULL CHECK(cash_policy_sha256~'^[0-9a-f]{64}$'),
 max_amount_minor bigint NOT NULL CHECK(max_amount_minor BETWEEN 100 AND 999999999), approved_at timestamptz NOT NULL CHECK(isfinite(approved_at)), valid_until timestamptz NOT NULL CHECK(isfinite(valid_until)), enabled boolean NOT NULL DEFAULT false, revoked_at timestamptz,
 CHECK(collector_member_id<>receiver_member_id AND finance_reviewer_id<>ops_approver_id AND approved_at<valid_until),CHECK(revoked_at IS NULL OR NOT enabled),UNIQUE(offer_scope_id,pickup_approval_id)
);
CREATE TABLE marketplace.city_commercial_center_cash_orders(
 order_id uuid PRIMARY KEY REFERENCES marketplace.city_commercial_checkout_orders(order_id), payment_id uuid NOT NULL UNIQUE REFERENCES marketplace.payments(id) DEFERRABLE INITIALLY DEFERRED,
 authorization_id uuid NOT NULL REFERENCES marketplace.city_commercial_center_cash_authorizations(id), buyer_user_id uuid NOT NULL REFERENCES neon_auth."user"(id), request_id uuid NOT NULL, expected_minor bigint NOT NULL CHECK(expected_minor BETWEEN 100 AND 999999999), currency char(3) NOT NULL CHECK(currency='INR'), selected_at timestamptz NOT NULL DEFAULT clock_timestamp(),UNIQUE(buyer_user_id,request_id)
);
CREATE TABLE marketplace.city_commercial_center_cash_journal(
 payment_event_id uuid PRIMARY KEY REFERENCES marketplace.payment_events(id), order_id uuid NOT NULL REFERENCES marketplace.city_commercial_center_cash_orders(order_id),
 event_type text NOT NULL CHECK(event_type IN('COLLECTED','COUNTED','FINANCE_MATCHED','FINANCE_DISCREPANCY')),
 actor_user_id uuid NOT NULL REFERENCES neon_auth."user"(id), request_id uuid NOT NULL UNIQUE,
 expected_minor bigint NOT NULL CHECK(expected_minor>0), observed_minor bigint NOT NULL CHECK(observed_minor>=0), currency char(3) NOT NULL CHECK(currency='INR'), evidence_sha256 text NOT NULL CHECK(evidence_sha256~'^[0-9a-f]{64}$'), recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(), UNIQUE(order_id,event_type)
);
CREATE UNIQUE INDEX commercial_center_cash_one_finance ON marketplace.city_commercial_center_cash_journal(order_id) WHERE event_type IN('FINANCE_MATCHED','FINANCE_DISCREPANCY');
DO $$ DECLARE t text;BEGIN FOREACH t IN ARRAY ARRAY['city_commercial_center_cash_authorizations','city_commercial_center_cash_orders','city_commercial_center_cash_journal'] LOOP
 EXECUTE format('ALTER TABLE marketplace.%I ENABLE ROW LEVEL SECURITY',t);EXECUTE format('REVOKE ALL ON TABLE marketplace.%I FROM PUBLIC,anonymous,authenticated',t);
 IF t<>'city_commercial_center_cash_authorizations' THEN EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.%I FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite()',t||'_immutable',t); END IF;END LOOP;END $$;
CREATE TRIGGER center_cash_auth_guard BEFORE UPDATE OR DELETE ON marketplace.city_commercial_center_cash_authorizations FOR EACH ROW EXECUTE FUNCTION marketplace.guard_home_test_bookability();
CREATE TRIGGER center_cash_auth_no_truncate BEFORE TRUNCATE ON marketplace.city_commercial_center_cash_authorizations FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();
-- Balanced *test* cash custody postings from canonical event-linked journal.
CREATE VIEW marketplace.city_commercial_center_cash_postings AS
SELECT j.payment_event_id,j.order_id,j.event_type,j.currency,j.observed_minor,p.account,p.side FROM marketplace.city_commercial_center_cash_journal j CROSS JOIN LATERAL(VALUES
(CASE j.event_type WHEN 'COLLECTED' THEN 'TEST_COUNTER_CASH_CUSTODY' WHEN 'COUNTED' THEN 'TEST_RECONCILIATION_CASH_CUSTODY' WHEN 'FINANCE_MATCHED' THEN 'TEST_CASH_PENDING_RECONCILIATION' ELSE 'TEST_CASH_DISCREPANCY_REVIEW' END,'DEBIT'),
(CASE j.event_type WHEN 'COLLECTED' THEN 'TEST_CASH_PENDING_RECONCILIATION' WHEN 'COUNTED' THEN 'TEST_COUNTER_CASH_CUSTODY' WHEN 'FINANCE_MATCHED' THEN 'TEST_CENTER_CASH_MATCHED_NOT_SETTLED' ELSE 'TEST_RECONCILIATION_CASH_CUSTODY' END,'CREDIT'))p(account,side) WHERE j.observed_minor>0 AND j.event_type<>'FINANCE_DISCREPANCY';
REVOKE ALL ON marketplace.city_commercial_center_cash_postings FROM PUBLIC,anonymous,authenticated;
CREATE FUNCTION marketplace.city_commercial_center_cash_scope(p_order uuid,p_authorization uuid,p_for_sale boolean) RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE co marketplace.city_commercial_checkout_orders; g marketplace.city_commercial_center_cash_authorizations; collector marketplace.organisation_members; receiver marketplace.organisation_members; c marketplace.customer_profiles; center marketplace.partner_profiles;
BEGIN
 IF current_database()!~'^gramsetu_stock_test_[0-9a-f]{12}$' THEN RETURN false; END IF;
 SELECT * INTO co FROM marketplace.city_commercial_checkout_orders WHERE order_id=p_order FOR SHARE;
 SELECT * INTO g FROM marketplace.city_commercial_center_cash_authorizations WHERE id=p_authorization AND offer_scope_id=co.offer_scope_id AND pickup_approval_id=co.pickup_approval_id FOR SHARE;
 IF g.id IS NULL OR co.mode<>'test' OR NOT g.enabled OR g.revoked_at IS NOT NULL OR g.approved_at>clock_timestamp() OR g.valid_until<=clock_timestamp() OR co.amount_minor>g.max_amount_minor OR NOT marketplace.city_commercial_checkout_is_current(p_order) OR NOT marketplace.city_commercial_order_fulfilment_eligible(p_order) THEN RETURN false; END IF;
 IF p_for_sale AND NOT marketplace.city_commercial_order_payment_eligible(p_order) THEN RETURN false; END IF;
 SELECT * INTO center FROM marketplace.partner_profiles WHERE id=co.pickup_partner_id AND partner_type='LOCAL_STORE' AND capability_status='ACTIVE' FOR SHARE;
 SELECT * INTO collector FROM marketplace.organisation_members WHERE id=g.collector_member_id AND organisation_id=center.organisation_id AND membership_status='ACTIVE' AND member_role IN('OWNER','ADMIN','PARTNER_OPERATOR') FOR SHARE;
 SELECT * INTO receiver FROM marketplace.organisation_members WHERE id=g.receiver_member_id AND organisation_id=center.organisation_id AND membership_status='ACTIVE' AND member_role IN('OWNER','ADMIN','PARTNER_OPERATOR') FOR SHARE;
 SELECT * INTO c FROM marketplace.customer_profiles WHERE id=co.customer_profile_id FOR SHARE;
 IF center.id IS NULL OR collector.id IS NULL OR receiver.id IS NULL OR collector.user_id=receiver.user_id OR center.organisation_id<> (SELECT organisation_id FROM marketplace.inventory_locations WHERE id=co.pickup_location_id) OR NOT marketplace.lock_city_commercial_franchise_current(co.pickup_partner_id,co.pickup_location_id) OR c.user_id IN(collector.user_id,receiver.user_id,g.finance_reviewer_id,g.ops_approver_id) OR collector.user_id IN(g.finance_reviewer_id,g.ops_approver_id) OR receiver.user_id IN(g.finance_reviewer_id,g.ops_approver_id) THEN RETURN false; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=g.finance_reviewer_id AND platform_role='FINANCE' AND revoked_at IS NULL FOR SHARE; IF NOT FOUND THEN RETURN false; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=g.ops_approver_id AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL FOR SHARE; IF NOT FOUND THEN RETURN false; END IF;
 IF EXISTS(SELECT 1 FROM marketplace.organisation_members WHERE organisation_id IN(co.seller_organisation_id,center.organisation_id) AND user_id IN(g.finance_reviewer_id,g.ops_approver_id) AND membership_status='ACTIVE') THEN RETURN false; END IF;
 RETURN true;
END $$;
CREATE FUNCTION marketplace.choose_my_city_commercial_center_cash(p_order uuid,p_authorization uuid,p_request uuid,p_confirmed boolean) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE u uuid:=marketplace.current_auth_user_id(); o marketplace.orders; co marketplace.city_commercial_checkout_orders; prior marketplace.city_commercial_center_cash_orders; pid uuid:=gen_random_uuid();
BEGIN
 IF u IS NULL OR p_request IS NULL OR p_confirmed IS DISTINCT FROM true THEN RAISE EXCEPTION 'center_cash_confirmation_required' USING ERRCODE='22023'; END IF;
 SELECT * INTO o FROM marketplace.orders WHERE id=p_order FOR UPDATE;
 SELECT * INTO co FROM marketplace.city_commercial_checkout_orders WHERE order_id=p_order FOR SHARE;
 IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM marketplace.customer_profiles WHERE id=co.customer_profile_id AND user_id=u) THEN RAISE EXCEPTION 'center_cash_buyer_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO prior FROM marketplace.city_commercial_center_cash_orders WHERE order_id=p_order;
 IF FOUND THEN IF (prior.buyer_user_id,prior.authorization_id,prior.request_id) IS DISTINCT FROM (u,p_authorization,p_request) THEN RAISE EXCEPTION 'center_cash_choice_conflict' USING ERRCODE='22023'; END IF; RETURN prior.payment_id; END IF;
 IF o.order_status<>'SELLER_ACCEPTED' OR NOT marketplace.city_commercial_center_cash_scope(p_order,p_authorization,true) OR EXISTS(SELECT 1 FROM marketplace.payments WHERE order_id=p_order) OR EXISTS(SELECT 1 FROM marketplace.commercial_payment_intents WHERE order_id=p_order) THEN RAISE EXCEPTION 'center_cash_not_eligible' USING ERRCODE='55000'; END IF;
 INSERT INTO marketplace.city_commercial_center_cash_orders(order_id,payment_id,authorization_id,buyer_user_id,request_id,expected_minor,currency) VALUES(p_order,pid,p_authorization,u,p_request,co.amount_minor,'INR');
 INSERT INTO marketplace.payments(id,order_id,payment_provider,amount,currency,payment_status,idempotency_key) VALUES(pid,p_order,'GRAMSETU_TEST_CASH_CENTER',o.grand_total,'INR','PENDING','commercial-test-center-cash:'||p_order);
 UPDATE marketplace.orders SET order_status='PAYMENT_PENDING',updated_at=clock_timestamp() WHERE id=p_order;
 INSERT INTO marketplace.order_events(order_id,previous_status,next_status,actor_user_id,event_note) VALUES(p_order,'SELLER_ACCEPTED','PAYMENT_PENDING',u,'COMMERCIAL_TEST_CENTER_CASH_SELECTED');
 RETURN pid;
END $$;
-- One independently observed amount at each stage; discrepancy is durable,
-- never silently corrected or converted to success. Physical evidence only.
CREATE FUNCTION marketplace.record_city_commercial_center_cash(p_order uuid,p_request uuid,p_stage text,p_observed_minor bigint,p_evidence text,p_confirmed boolean) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE u uuid:=marketplace.current_auth_user_id(); o marketplace.orders; co marketplace.city_commercial_center_cash_orders; g marketplace.city_commercial_center_cash_authorizations; p marketplace.payments; prior marketplace.city_commercial_center_cash_journal; collected marketplace.city_commercial_center_cash_journal; counted marketplace.city_commercial_center_cash_journal; kind text; event_id uuid; allowed boolean;
BEGIN
 IF u IS NULL OR p_request IS NULL OR p_stage IS NULL OR p_stage NOT IN('COLLECTED','COUNTED','FINANCE') OR p_observed_minor IS NULL OR p_observed_minor NOT BETWEEN 0 AND 999999999 OR p_evidence IS NULL OR p_evidence!~'^[0-9a-f]{64}$' OR p_confirmed IS DISTINCT FROM true THEN RAISE EXCEPTION 'center_cash_evidence_required' USING ERRCODE='22023'; END IF;
 SELECT * INTO o FROM marketplace.orders WHERE id=p_order FOR UPDATE;
 SELECT * INTO co FROM marketplace.city_commercial_center_cash_orders WHERE order_id=p_order FOR SHARE;
 SELECT * INTO g FROM marketplace.city_commercial_center_cash_authorizations WHERE id=co.authorization_id FOR SHARE;
 IF co.order_id IS NULL OR g.id IS NULL THEN RAISE EXCEPTION 'center_cash_scope_required' USING ERRCODE='42501'; END IF;
 allowed:=CASE p_stage WHEN 'COLLECTED' THEN EXISTS(SELECT 1 FROM marketplace.organisation_members WHERE id=g.collector_member_id AND user_id=u AND membership_status='ACTIVE') WHEN 'COUNTED' THEN EXISTS(SELECT 1 FROM marketplace.organisation_members WHERE id=g.receiver_member_id AND user_id=u AND membership_status='ACTIVE') ELSE u=g.finance_reviewer_id AND EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=u AND platform_role='FINANCE' AND revoked_at IS NULL) END;
 IF NOT allowed THEN RAISE EXCEPTION 'center_cash_actor_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO prior FROM marketplace.city_commercial_center_cash_journal WHERE order_id=p_order AND (event_type=p_stage OR (p_stage='FINANCE' AND event_type IN('FINANCE_MATCHED','FINANCE_DISCREPANCY')));
 IF FOUND THEN IF (prior.actor_user_id,prior.request_id,prior.observed_minor,prior.evidence_sha256) IS DISTINCT FROM (u,p_request,p_observed_minor,p_evidence) THEN RAISE EXCEPTION 'center_cash_replay_conflict' USING ERRCODE='22023'; END IF;RETURN jsonb_build_object('order_id',p_order,'stage',prior.event_type,'test_only',true); END IF;
 SELECT * INTO p FROM marketplace.payments WHERE id=co.payment_id AND order_id=p_order FOR UPDATE;
 IF o.order_status<>'PAYMENT_PENDING' OR p.payment_provider<>'GRAMSETU_TEST_CASH_CENTER' OR p.payment_status<>'PENDING' OR p.amount*100<>co.expected_minor OR p.currency<>'INR' OR NOT marketplace.city_commercial_center_cash_scope(p_order,g.id,false) OR EXISTS(SELECT 1 FROM marketplace.commercial_payment_intents WHERE order_id=p_order) THEN RAISE EXCEPTION 'center_cash_review_required' USING ERRCODE='55000'; END IF;
 SELECT * INTO collected FROM marketplace.city_commercial_center_cash_journal WHERE order_id=p_order AND event_type='COLLECTED';
 SELECT * INTO counted FROM marketplace.city_commercial_center_cash_journal WHERE order_id=p_order AND event_type='COUNTED';
 IF p_stage='COUNTED' AND (collected.payment_event_id IS NULL OR collected.actor_user_id=u) THEN RAISE EXCEPTION 'center_cash_independent_collection_required' USING ERRCODE='55000'; END IF;
 IF p_stage='FINANCE' AND (collected.payment_event_id IS NULL OR counted.payment_event_id IS NULL OR u IN(collected.actor_user_id,counted.actor_user_id)) THEN RAISE EXCEPTION 'center_cash_independent_count_required' USING ERRCODE='55000'; END IF;
 kind:=CASE WHEN p_stage='FINANCE' THEN CASE WHEN p_observed_minor=co.expected_minor AND collected.observed_minor=co.expected_minor AND counted.observed_minor=co.expected_minor THEN 'FINANCE_MATCHED' ELSE 'FINANCE_DISCREPANCY' END ELSE p_stage END;
 INSERT INTO marketplace.payment_events(payment_id,provider_event_id,event_type,signature_verified,raw_event_hash) VALUES(p.id,'TEST_CENTER_CASH:'||p_request,'TEST_CENTER_CASH_'||kind,false,p_evidence) RETURNING id INTO event_id;
 INSERT INTO marketplace.city_commercial_center_cash_journal(payment_event_id,order_id,event_type,actor_user_id,request_id,expected_minor,observed_minor,currency,evidence_sha256) VALUES(event_id,p_order,kind,u,p_request,co.expected_minor,p_observed_minor,'INR',p_evidence);
 IF kind='FINANCE_MATCHED' THEN UPDATE marketplace.payments SET payment_status='CAPTURED' WHERE id=p.id; END IF;
 RETURN jsonb_build_object('order_id',p_order,'stage',kind,'test_only',true);
END $$;
CREATE FUNCTION marketplace.center_cash_ready_for_fulfilment(p_order uuid) RETURNS boolean LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE o marketplace.orders; co marketplace.city_commercial_center_cash_orders; p marketplace.payments; g marketplace.city_commercial_center_cash_authorizations; coll marketplace.city_commercial_center_cash_journal; counted marketplace.city_commercial_center_cash_journal; matched marketplace.city_commercial_center_cash_journal;
BEGIN
 SELECT * INTO o FROM marketplace.orders WHERE id=p_order FOR UPDATE;
 IF NOT FOUND OR o.order_status NOT IN('PAYMENT_PENDING','PACKED') THEN RETURN false; END IF;
 SELECT * INTO co FROM marketplace.city_commercial_center_cash_orders WHERE order_id=p_order FOR SHARE;
 SELECT * INTO p FROM marketplace.payments WHERE id=co.payment_id AND order_id=p_order FOR UPDATE;
 SELECT * INTO g FROM marketplace.city_commercial_center_cash_authorizations WHERE id=co.authorization_id FOR SHARE;
 IF co.order_id IS NULL OR p.id IS NULL OR g.id IS NULL OR p.payment_provider<>'GRAMSETU_TEST_CASH_CENTER' OR p.payment_status<>'CAPTURED' OR p.amount*100<>co.expected_minor OR o.grand_total*100<>co.expected_minor OR p.currency<>'INR' OR p.provider_payment_reference IS NOT NULL OR NOT marketplace.city_commercial_center_cash_scope(p_order,g.id,false) OR EXISTS(SELECT 1 FROM marketplace.commercial_payment_intents WHERE order_id=p_order) OR EXISTS(SELECT 1 FROM marketplace.commercial_capture_journal WHERE payment_id=p.id) OR EXISTS(SELECT 1 FROM marketplace.refunds WHERE order_id=p_order) OR (SELECT count(*) FROM marketplace.payments WHERE order_id=p_order)<>1 THEN RETURN false; END IF;
 SELECT * INTO coll FROM marketplace.city_commercial_center_cash_journal WHERE order_id=p_order AND event_type='COLLECTED' FOR SHARE;
 SELECT * INTO counted FROM marketplace.city_commercial_center_cash_journal WHERE order_id=p_order AND event_type='COUNTED' FOR SHARE;
 SELECT * INTO matched FROM marketplace.city_commercial_center_cash_journal WHERE order_id=p_order AND event_type='FINANCE_MATCHED' FOR SHARE;
 IF coll.payment_event_id IS NULL OR counted.payment_event_id IS NULL OR matched.payment_event_id IS NULL OR coll.observed_minor<>co.expected_minor OR counted.observed_minor<>co.expected_minor OR matched.observed_minor<>co.expected_minor OR matched.actor_user_id<>g.finance_reviewer_id OR coll.actor_user_id=counted.actor_user_id OR matched.actor_user_id IN(coll.actor_user_id,counted.actor_user_id) OR EXISTS(SELECT 1 FROM marketplace.city_commercial_center_cash_journal WHERE order_id=p_order AND event_type='FINANCE_DISCREPANCY') THEN RETURN false; END IF;
 RETURN (SELECT count(*) FROM marketplace.city_commercial_center_cash_journal j JOIN marketplace.payment_events e ON e.id=j.payment_event_id AND e.payment_id=p.id AND e.event_type='TEST_CENTER_CASH_'||j.event_type AND NOT e.signature_verified AND e.raw_event_hash=j.evidence_sha256 WHERE j.order_id=p_order AND j.expected_minor=co.expected_minor AND j.currency='INR')=3;
END $$;
-- Protect unresolved cash (even PENDING) from generic expiry/cancellation,
-- provider duplication and unsupported refund. Exact controlled pickup can
-- consume only after independent matched cash evidence.
CREATE FUNCTION marketplace.guard_city_commercial_center_cash_payment() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE co marketplace.city_commercial_center_cash_orders;
BEGIN
 IF TG_TABLE_NAME='payments' THEN
 IF TG_OP='DELETE' THEN IF EXISTS(SELECT 1 FROM marketplace.city_commercial_center_cash_orders WHERE payment_id=OLD.id) THEN RAISE EXCEPTION 'center_cash_payment_immutable' USING ERRCODE='55000'; END IF; RETURN OLD; END IF;
 SELECT * INTO co FROM marketplace.city_commercial_center_cash_orders WHERE order_id=NEW.order_id;
 IF NEW.payment_provider='GRAMSETU_TEST_CASH_CENTER' OR co.order_id IS NOT NULL THEN
 IF co.order_id IS NULL OR NEW.id<>co.payment_id OR NEW.payment_provider<>'GRAMSETU_TEST_CASH_CENTER' OR NEW.currency<>'INR' OR NEW.amount*100<>co.expected_minor OR NEW.provider_payment_reference IS NOT NULL OR (TG_OP='INSERT' AND NEW.payment_status<>'PENDING') OR (TG_OP='UPDATE' AND (OLD.id,OLD.order_id,OLD.payment_provider,OLD.amount,OLD.currency,OLD.idempotency_key) IS DISTINCT FROM (NEW.id,NEW.order_id,NEW.payment_provider,NEW.amount,NEW.currency,NEW.idempotency_key)) OR (TG_OP='UPDATE' AND OLD.payment_status IS DISTINCT FROM NEW.payment_status AND NOT(OLD.payment_status='PENDING' AND NEW.payment_status='CAPTURED' AND EXISTS(SELECT 1 FROM marketplace.city_commercial_center_cash_journal WHERE order_id=NEW.order_id AND event_type='FINANCE_MATCHED'))) THEN RAISE EXCEPTION 'center_cash_payment_scope_denied' USING ERRCODE='55000'; END IF;
 END IF;
 IF TG_OP='UPDATE' AND EXISTS(SELECT 1 FROM marketplace.city_commercial_center_cash_orders WHERE payment_id=OLD.id) AND OLD.order_id<>NEW.order_id THEN RAISE EXCEPTION 'center_cash_payment_immutable' USING ERRCODE='55000'; END IF;
 ELSIF TG_TABLE_NAME='stock_reservations' THEN
 SELECT c.* INTO co FROM marketplace.city_commercial_center_cash_orders c JOIN marketplace.order_lines l ON l.order_id=c.order_id WHERE l.id=OLD.order_line_id;
 IF FOUND AND (OLD.released_at IS DISTINCT FROM NEW.released_at OR (OLD.consumed_at IS DISTINCT FROM NEW.consumed_at AND NOT(OLD.consumed_at IS NULL AND NEW.consumed_at IS NOT NULL AND marketplace.center_cash_ready_for_fulfilment(co.order_id) AND EXISTS(SELECT 1 FROM marketplace.assisted_pickup_handovers WHERE stock_reservation_id=OLD.id)))) THEN RAISE EXCEPTION 'center_cash_stock_review_required' USING ERRCODE='55000'; END IF;
 ELSIF TG_TABLE_NAME='refunds' THEN
 IF EXISTS(SELECT 1 FROM marketplace.city_commercial_center_cash_orders WHERE order_id=NEW.order_id OR payment_id=NEW.payment_id) THEN RAISE EXCEPTION 'center_cash_refund_not_enabled' USING ERRCODE='55000'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER center_cash_payment_guard BEFORE INSERT OR UPDATE OR DELETE ON marketplace.payments FOR EACH ROW EXECUTE FUNCTION marketplace.guard_city_commercial_center_cash_payment();
CREATE TRIGGER center_cash_stock_guard BEFORE UPDATE OF released_at,consumed_at ON marketplace.stock_reservations FOR EACH ROW EXECUTE FUNCTION marketplace.guard_city_commercial_center_cash_payment();
CREATE TRIGGER center_cash_refund_guard BEFORE INSERT OR UPDATE ON marketplace.refunds FOR EACH ROW EXECUTE FUNCTION marketplace.guard_city_commercial_center_cash_payment();
-- Preserve existing digital predicate exactly; cash branch is separate and
-- test-only. Provider readiness cannot be impersonated by cash journal rows.
CREATE OR REPLACE FUNCTION marketplace.commercial_payment_ready_for_fulfilment(p_order_id uuid)
RETURNS boolean LANGUAGE plpgsql SET search_path=pg_catalog,marketplace
AS $$
DECLARE o marketplace.orders; i marketplace.commercial_payment_intents; p marketplace.payments;
 a marketplace.commercial_merchant_accounts; j marketplace.commercial_capture_journal;
BEGIN
 IF EXISTS(SELECT 1 FROM marketplace.city_commercial_center_cash_orders WHERE order_id=p_order_id) THEN RETURN marketplace.center_cash_ready_for_fulfilment(p_order_id); END IF;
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


CREATE OR REPLACE FUNCTION marketplace.stock_expiry_requires_payment_review(p_order_id uuid) RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,marketplace AS $$
 SELECT EXISTS(SELECT 1 FROM marketplace.commercial_payment_intents WHERE order_id=p_order_id) OR EXISTS(SELECT 1 FROM marketplace.city_commercial_center_cash_orders WHERE order_id=p_order_id) OR EXISTS(SELECT 1 FROM marketplace.payments WHERE order_id=p_order_id AND payment_status IN('AUTHORIZED','CAPTURED','PARTIALLY_REFUNDED'));
$$;
REVOKE ALL ON FUNCTION marketplace.city_commercial_center_cash_scope(uuid,uuid,boolean),marketplace.choose_my_city_commercial_center_cash(uuid,uuid,uuid,boolean),marketplace.record_city_commercial_center_cash(uuid,uuid,text,bigint,text,boolean),marketplace.center_cash_ready_for_fulfilment(uuid),marketplace.guard_city_commercial_center_cash_payment(),marketplace.commercial_payment_ready_for_fulfilment(uuid),marketplace.stock_expiry_requires_payment_review(uuid) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.choose_my_city_commercial_center_cash(uuid,uuid,uuid,boolean),marketplace.record_city_commercial_center_cash(uuid,uuid,text,bigint,text,boolean) TO authenticated;
COMMIT;
