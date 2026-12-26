-- REVIEW ONLY: isolated synthetic database; no runtime role or route admission.
-- Q98/Q101: buyer collection fee remains zero; independently reviewed cost responsibility.
BEGIN;
DO $$ BEGIN IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN RAISE EXCEPTION 'disposable_database_required' USING ERRCODE='42501'; END IF; END $$;
CREATE SCHEMA gs_reverse_cost_review;
REVOKE ALL ON SCHEMA gs_reverse_cost_review FROM PUBLIC,anonymous,authenticated;
CREATE TABLE gs_reverse_cost_review.reviews(
 request_id uuid PRIMARY KEY, return_id uuid NOT NULL REFERENCES marketplace.returns(id),
 order_id uuid NOT NULL REFERENCES marketplace.orders(id), supplier_id uuid NOT NULL REFERENCES marketplace.organisations(id),
 lane text NOT NULL CHECK(lane IN ('PICKUP','HOME')), reason text NOT NULL CHECK(reason IN('CHANGE_OF_MIND','WRONG_ITEM','DAMAGED')),
 receipt_hash text NOT NULL CHECK(receipt_hash~'^[0-9a-f]{64}$'),
 fault text NOT NULL CHECK(fault IN('CHANGE_OF_MIND','SUPPLIER_CONFIRMED','DISPUTED','TRANSIT','UNKNOWN')),
 amount_minor bigint, cost_hash text, fault_hash text NOT NULL CHECK(fault_hash~'^[0-9a-f]{64}$'),
 evidence_ref uuid NOT NULL, support_ticket_id uuid REFERENCES marketplace.support_tickets(id), support_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 reviewed_at timestamptz NOT NULL DEFAULT clock_timestamp(), expires_at timestamptz NOT NULL,
 CHECK(expires_at>reviewed_at),
 CHECK((fault IN('DISPUTED','TRANSIT','UNKNOWN') AND amount_minor IS NULL AND cost_hash IS NULL)
 OR (fault IN('CHANGE_OF_MIND','SUPPLIER_CONFIRMED') AND amount_minor IS NOT NULL AND cost_hash IS NOT NULL AND amount_minor BETWEEN 0 AND 999999999999 AND cost_hash~'^[0-9a-f]{64}$')),
 UNIQUE(evidence_ref)
);
CREATE TABLE gs_reverse_cost_review.liabilities(
 request_id uuid PRIMARY KEY REFERENCES gs_reverse_cost_review.reviews(request_id),
 return_id uuid NOT NULL REFERENCES marketplace.returns(id),
 order_id uuid NOT NULL REFERENCES marketplace.orders(id), supplier_id uuid NOT NULL REFERENCES marketplace.organisations(id),
 responsibility text NOT NULL CHECK(responsibility IN('HOLD','GRAMSETU','SUPPLIER')),
 amount_minor bigint, cost_hash text, currency text NOT NULL CHECK(currency='INR'),
 buyer_fee_minor bigint NOT NULL CHECK(buyer_fee_minor=0),
 approved_by uuid NOT NULL REFERENCES neon_auth."user"(id), approved_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK((responsibility='HOLD' AND amount_minor IS NULL AND cost_hash IS NULL) OR (responsibility<>'HOLD' AND cost_hash IS NOT NULL AND cost_hash~'^[0-9a-f]{64}$' AND amount_minor IS NOT NULL AND amount_minor BETWEEN 0 AND 999999999999))
);
CREATE UNIQUE INDEX one_final_reverse_cost ON gs_reverse_cost_review.liabilities(return_id) WHERE responsibility<>'HOLD';
CREATE UNIQUE INDEX one_exact_cost_evidence ON gs_reverse_cost_review.liabilities(cost_hash) WHERE responsibility<>'HOLD';
CREATE UNIQUE INDEX one_initial_reverse_cost_hold ON gs_reverse_cost_review.liabilities(return_id) WHERE responsibility='HOLD';
DO $$ DECLARE t text; BEGIN FOR t IN SELECT unnest(ARRAY['reviews','liabilities']) LOOP 
 EXECUTE format('ALTER TABLE gs_reverse_cost_review.%I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('REVOKE ALL ON gs_reverse_cost_review.%I FROM PUBLIC,anonymous,authenticated',t);
 EXECUTE format('CREATE TRIGGER immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON gs_reverse_cost_review.%I FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite()',t);
 END LOOP; END $$;
-- Derive exact existing historical return, order, owner and receipt. Do not
-- infer supplier fault from observation or producer identity. Home has its own
-- provenance, never fabricate a pickup record or charge a customer.
CREATE FUNCTION gs_reverse_cost_review.context(p_return uuid)
RETURNS TABLE(order_id uuid,supplier_id uuid,buyer_id uuid,lane text,reason text,receipt_hash text,condition text,receiver_id uuid,reviewer_id uuid)
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,marketplace,gs_reverse_cost_review,pg_temp AS $$
DECLARE o uuid; pick boolean; home boolean;
BEGIN
 IF NOT marketplace.commercial_payment_mode_matches_database('test') THEN RAISE EXCEPTION 'test_only' USING ERRCODE='42501'; END IF;
 SELECT r.order_id INTO o FROM marketplace.returns r WHERE r.id=p_return;
 PERFORM 1 FROM marketplace.orders x WHERE x.id=o FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'return_scope_required' USING ERRCODE='42501'; END IF;
 SELECT EXISTS(SELECT 1 FROM marketplace.city_commercial_return_requests q WHERE q.return_id=p_return),
 EXISTS(SELECT 1 FROM marketplace.city_commercial_home_return_requests q WHERE q.return_id=p_return) INTO pick,home;
 IF pick AND NOT home AND marketplace.city_commercial_return_received_is_current(p_return) THEN
 RETURN QUERY SELECT x.id,x.seller_organisation_id,q.actor_user_id,'PICKUP'::text,q.reason_code,a.evidence_sha256,a.physical_condition,a.receiver_user_id,v.reviewer_user_id
 FROM marketplace.returns r JOIN marketplace.orders x ON x.id=r.order_id
 JOIN marketplace.city_commercial_checkout_orders c ON c.order_id=x.id AND c.seller_organisation_id=x.seller_organisation_id AND c.mode='test'
 JOIN marketplace.city_commercial_return_requests q ON q.return_id=r.id
 JOIN marketplace.city_commercial_return_policies p ON p.id=q.policy_id AND p.return_collection_fee_minor=0
 JOIN marketplace.city_commercial_return_reviews v ON v.return_id=r.id
 JOIN marketplace.city_commercial_return_receipt_attestations a ON a.return_id=r.id
 WHERE r.id=p_return AND x.currency='INR';
 ELSIF home AND NOT pick AND marketplace.city_commercial_home_return_received_current(p_return) THEN
 RETURN QUERY SELECT x.id,x.seller_organisation_id,q.buyer_user_id,'HOME'::text,q.reason,a.evidence_sha256,a.condition,a.receiver_id,v.reviewer_id
 FROM marketplace.returns r JOIN marketplace.orders x ON x.id=r.order_id
 JOIN marketplace.city_commercial_home_checkout_orders c ON c.order_id=x.id AND c.seller_org_id=x.seller_organisation_id AND c.mode='test'
 JOIN marketplace.city_commercial_home_return_requests q ON q.return_id=r.id AND q.order_id=x.id
 JOIN marketplace.city_commercial_home_return_policies p ON p.id=q.policy_id AND p.collection_fee_minor=0
 JOIN marketplace.city_commercial_home_return_reviews v ON v.return_id=r.id
 JOIN marketplace.city_commercial_home_return_attestations a ON a.return_id=r.id
 WHERE r.id=p_return AND x.currency='INR';
 END IF;
 IF NOT FOUND THEN RAISE EXCEPTION 'return_scope_required' USING ERRCODE='42501'; END IF;
END $$;
CREATE FUNCTION gs_reverse_cost_review.current_independent(p_actor uuid,p_role text,p_order uuid,p_supplier uuid,p_buyer uuid,p_receiver uuid,p_reviewer uuid)
RETURNS boolean LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,marketplace,pg_temp AS $$
BEGIN
 IF p_actor IS NULL OR p_actor IN(p_buyer,p_receiver,p_reviewer) THEN RETURN false; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=p_actor AND platform_role=p_role AND revoked_at IS NULL AND granted_at<=clock_timestamp() FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 RETURN NOT EXISTS(SELECT 1 FROM marketplace.organisation_members m WHERE m.user_id=p_actor AND m.membership_status='ACTIVE' AND
 (m.organisation_id=p_supplier OR m.organisation_id IN(SELECT p.organisation_id FROM marketplace.partner_assignments a JOIN marketplace.partner_profiles p ON p.id=a.partner_profile_id WHERE a.order_id=p_order)));
END $$;
-- Private trusted input only, no grant. Separate authenticated support actor;
-- evidence_ref is a reviewed private artifact reference, not a client upload.
CREATE FUNCTION gs_reverse_cost_review.record_review(p_request uuid,p_return uuid,p_order uuid,p_supplier uuid,p_fault text,p_amount bigint,p_cost_hash text,p_fault_hash text,p_evidence_ref uuid,p_ticket uuid,p_ttl integer)
RETURNS uuid LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,marketplace,gs_reverse_cost_review,pg_temp AS $$
DECLARE c record; old gs_reverse_cost_review.reviews; u uuid:=auth.uid(); t timestamptz:=clock_timestamp();
BEGIN
 SELECT * INTO STRICT c FROM gs_reverse_cost_review.context(p_return);
 IF p_order IS DISTINCT FROM c.order_id OR p_supplier IS DISTINCT FROM c.supplier_id OR NOT gs_reverse_cost_review.current_independent(u,'SUPPORT',c.order_id,c.supplier_id,c.buyer_id,c.receiver_id,c.reviewer_id)
 THEN RAISE EXCEPTION 'independent_return_support_required' USING ERRCODE='42501'; END IF;
 IF (c.lane='HOME' AND p_ticket IS NOT NULL) OR (c.lane='PICKUP' AND p_fault='SUPPLIER_CONFIRMED' AND p_ticket IS NULL)
 OR (p_ticket IS NOT NULL AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_support_cases a JOIN marketplace.support_tickets t ON t.id=a.ticket_id
 WHERE a.ticket_id=p_ticket AND a.order_id=c.order_id AND a.owner_user_id=c.buyer_id AND a.mode='test' AND a.category IN('PRODUCT','RETURN','DELIVERY')
 AND t.ticket_status IN('RESOLVED','CLOSED') AND EXISTS(SELECT 1 FROM marketplace.city_commercial_support_events e WHERE e.ticket_id=a.ticket_id AND e.action='RESOLVE' AND e.actor_user_id=u
 AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_support_events newer WHERE newer.ticket_id=e.ticket_id AND newer.revision>e.revision AND newer.action IN('RESOLVE','REOPEN','ESCALATE')))))
 THEN RAISE EXCEPTION 'exact_support_decision_required' USING ERRCODE='42501'; END IF;
 IF p_request IS NULL OR p_evidence_ref IS NULL OR p_fault_hash IS NULL OR p_fault_hash!~'^[0-9a-f]{64}$' OR p_fault_hash=c.receipt_hash OR p_fault IS NULL OR p_ttl IS NULL OR p_ttl NOT BETWEEN 1 AND 900
 OR (p_fault IN('CHANGE_OF_MIND','SUPPLIER_CONFIRMED') AND (p_amount IS NULL OR p_amount NOT BETWEEN 0 AND 999999999999 OR p_cost_hash IS NULL OR p_cost_hash!~'^[0-9a-f]{64}$' OR p_cost_hash IN(p_fault_hash,c.receipt_hash)))
 OR (p_fault='CHANGE_OF_MIND' AND (c.reason<>'CHANGE_OF_MIND' OR c.condition<>'INTACT'))
 OR (p_fault='SUPPLIER_CONFIRMED' AND NOT ((c.reason='WRONG_ITEM' AND c.condition='WRONG_ITEM') OR (c.reason='DAMAGED' AND c.condition='DAMAGED')))
 OR (p_fault IN('DISPUTED','TRANSIT','UNKNOWN') AND (p_amount IS NOT NULL OR p_cost_hash IS NOT NULL))
 OR p_fault NOT IN('CHANGE_OF_MIND','SUPPLIER_CONFIRMED','DISPUTED','TRANSIT','UNKNOWN')
 THEN RAISE EXCEPTION 'independent_fault_cost_evidence_required' USING ERRCODE='22023'; END IF;
 SELECT * INTO old FROM gs_reverse_cost_review.reviews WHERE request_id=p_request;
 IF FOUND THEN
 IF (old.return_id,old.order_id,old.supplier_id,old.fault,old.amount_minor,old.cost_hash,old.fault_hash,old.evidence_ref,old.support_ticket_id,old.support_id) IS DISTINCT FROM
 (p_return,p_order,p_supplier,p_fault,p_amount,p_cost_hash,p_fault_hash,p_evidence_ref,p_ticket,u) THEN RAISE EXCEPTION 'review_replay_conflict' USING ERRCODE='22023'; END IF;
 RETURN p_request;
 END IF;
 IF EXISTS(SELECT 1 FROM gs_reverse_cost_review.liabilities l WHERE l.return_id=p_return AND l.responsibility<>'HOLD') THEN RAISE EXCEPTION 'final_allocation_immutable' USING ERRCODE='55000'; END IF;
 INSERT INTO gs_reverse_cost_review.reviews VALUES(p_request,p_return,p_order,p_supplier,c.lane,c.reason,c.receipt_hash,p_fault,p_amount,p_cost_hash,p_fault_hash,p_evidence_ref,p_ticket,u,t,t+make_interval(secs=>p_ttl));
 RETURN p_request;
END $$;
-- Separate independent Operations actor consumes exact review. Unknown,
-- disputed, transit fault never creates money liability. No settlement action.
CREATE FUNCTION gs_reverse_cost_review.approve(p_request uuid,p_return uuid,p_expected_amount bigint,p_confirmed boolean)
RETURNS text LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,marketplace,gs_reverse_cost_review,pg_temp AS $$
DECLARE c record; v gs_reverse_cost_review.reviews; old gs_reverse_cost_review.liabilities; u uuid:=auth.uid(); party text;
BEGIN
 SELECT * INTO STRICT c FROM gs_reverse_cost_review.context(p_return);
 SELECT * INTO v FROM gs_reverse_cost_review.reviews WHERE request_id=p_request AND return_id=p_return FOR SHARE;
 IF NOT FOUND OR p_confirmed IS DISTINCT FROM true OR NOT gs_reverse_cost_review.current_independent(u,'OPERATIONS_ADMIN',c.order_id,c.supplier_id,c.buyer_id,c.receiver_id,c.reviewer_id)
 OR v.support_id=u OR NOT gs_reverse_cost_review.current_independent(v.support_id,'SUPPORT',c.order_id,c.supplier_id,c.buyer_id,c.receiver_id,c.reviewer_id)
 OR v.order_id<>c.order_id OR v.supplier_id<>c.supplier_id OR v.receipt_hash<>c.receipt_hash OR v.reason<>c.reason
 THEN RAISE EXCEPTION 'separate_current_ops_approval_required' USING ERRCODE='42501'; END IF;
 IF v.amount_minor IS DISTINCT FROM p_expected_amount THEN RAISE EXCEPTION 'exact_cost_review_required' USING ERRCODE='22023'; END IF;
 SELECT * INTO old FROM gs_reverse_cost_review.liabilities WHERE request_id=p_request;
 IF FOUND THEN IF old.approved_by<>u THEN RAISE EXCEPTION 'approval_replay_conflict' USING ERRCODE='42501'; END IF; RETURN old.responsibility; END IF;
 IF v.support_ticket_id IS NOT NULL THEN
 PERFORM 1 FROM marketplace.support_tickets t WHERE t.id=v.support_ticket_id AND t.order_id=c.order_id AND t.ticket_status IN('RESOLVED','CLOSED') FOR SHARE;
 IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_support_events e WHERE e.ticket_id=v.support_ticket_id AND e.action='RESOLVE' AND e.actor_user_id=v.support_id
 AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_support_events newer WHERE newer.ticket_id=e.ticket_id AND newer.revision>e.revision AND newer.action IN('RESOLVE','REOPEN','ESCALATE')))
 THEN RAISE EXCEPTION 'support_decision_no_longer_current' USING ERRCODE='42501'; END IF;
 END IF;
 IF v.expires_at<=clock_timestamp() THEN RAISE EXCEPTION 'review_expired' USING ERRCODE='42501'; END IF;
 party:=CASE v.fault WHEN 'CHANGE_OF_MIND' THEN 'GRAMSETU' WHEN 'SUPPLIER_CONFIRMED' THEN 'SUPPLIER' ELSE 'HOLD' END;
 IF EXISTS(SELECT 1 FROM gs_reverse_cost_review.liabilities l WHERE l.return_id=p_return AND (l.responsibility<>'HOLD' OR party='HOLD')) THEN RAISE EXCEPTION 'allocation_already_recorded' USING ERRCODE='55000'; END IF;
 INSERT INTO gs_reverse_cost_review.liabilities(request_id,return_id,order_id,supplier_id,responsibility,amount_minor,cost_hash,currency,buyer_fee_minor,approved_by)
 VALUES(p_request,p_return,c.order_id,c.supplier_id,party,v.amount_minor,v.cost_hash,'INR',0,u);
 RETURN party;
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA gs_reverse_cost_review FROM PUBLIC,anonymous,authenticated;
COMMIT;
