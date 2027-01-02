-- Disposable TEST review only. Never writes canonical refunds or payment status.
-- All functions private, subject to independent real signed runtime commissioning.
DO $$ BEGIN IF current_database()!~'^gramsetu_stock_test_[0-9a-f]{12}$' THEN RAISE EXCEPTION 'disposable_required'; END IF; END $$;
CREATE SCHEMA gs_cash_refund_review;
REVOKE ALL ON SCHEMA gs_cash_refund_review FROM PUBLIC,anonymous,authenticated;
CREATE TABLE gs_cash_refund_review.identity_review(
 return_id uuid PRIMARY KEY REFERENCES marketplace.city_commercial_return_receipt_attestations(return_id),
 receipt_id uuid NOT NULL UNIQUE REFERENCES marketplace.city_commercial_center_cash_liability_receipts(id),
 buyer uuid NOT NULL REFERENCES neon_auth."user"(id),
 disburser_member uuid NOT NULL REFERENCES marketplace.organisation_members(id),
 ops_actor uuid NOT NULL REFERENCES neon_auth."user"(id),
 evidence_sha256 text NOT NULL UNIQUE CHECK(evidence_sha256~'^[0-9a-f]{64}$'),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 valid_until timestamptz NOT NULL CHECK(isfinite(valid_until)),
 CHECK(valid_until>created_at AND valid_until<=created_at+interval '15 minutes' AND buyer<>ops_actor)
);
CREATE TABLE gs_cash_refund_review.claim(
 return_id uuid PRIMARY KEY REFERENCES marketplace.city_commercial_return_receipt_attestations(return_id),
 receipt_id uuid NOT NULL UNIQUE REFERENCES marketplace.city_commercial_center_cash_liability_receipts(id),
 buyer uuid NOT NULL REFERENCES neon_auth."user"(id),
 disburser_member uuid NOT NULL REFERENCES marketplace.organisation_members(id),
 finance uuid NOT NULL REFERENCES neon_auth."user"(id),
 identity_review_sha256 text NOT NULL UNIQUE REFERENCES gs_cash_refund_review.identity_review(evidence_sha256) CHECK(identity_review_sha256~'^[0-9a-f]{64}$'),
 approval_sha256 text NOT NULL CHECK(approval_sha256~'^[0-9a-f]{64}$'),
 amount_minor bigint NOT NULL CHECK(amount_minor>0),
 valid_until timestamptz NOT NULL CHECK(isfinite(valid_until)),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK(valid_until>created_at AND valid_until<=created_at+interval '15 minutes' AND buyer<>finance)
);
CREATE TABLE gs_cash_refund_review.disbursement(
 return_id uuid PRIMARY KEY REFERENCES gs_cash_refund_review.claim(return_id),
 request_id uuid NOT NULL UNIQUE,
 actor uuid NOT NULL REFERENCES neon_auth."user"(id),
 evidence_sha256 text NOT NULL UNIQUE CHECK(evidence_sha256~'^[0-9a-f]{64}$'),
 amount_minor bigint NOT NULL CHECK(amount_minor>0),
 receipt_number uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE gs_cash_refund_review.revocation(return_id uuid PRIMARY KEY REFERENCES gs_cash_refund_review.claim(return_id),reason_sha256 text NOT NULL CHECK(reason_sha256~'^[0-9a-f]{64}$'));
ALTER TABLE gs_cash_refund_review.identity_review ENABLE ROW LEVEL SECURITY;
ALTER TABLE gs_cash_refund_review.claim ENABLE ROW LEVEL SECURITY;
ALTER TABLE gs_cash_refund_review.disbursement ENABLE ROW LEVEL SECURITY;
ALTER TABLE gs_cash_refund_review.revocation ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA gs_cash_refund_review FROM PUBLIC,anonymous,authenticated;
CREATE TRIGGER immutable_identity BEFORE UPDATE OR DELETE OR TRUNCATE ON gs_cash_refund_review.identity_review FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();
CREATE TRIGGER immutable_claim BEFORE UPDATE OR DELETE OR TRUNCATE ON gs_cash_refund_review.claim FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();
CREATE TRIGGER immutable_disbursement BEFORE UPDATE OR DELETE OR TRUNCATE ON gs_cash_refund_review.disbursement FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();
CREATE TRIGGER immutable_revocation BEFORE UPDATE OR DELETE OR TRUNCATE ON gs_cash_refund_review.revocation FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();
-- Canonical original order, liability receipt, exact received return and NONE fee policy.
-- This narrow review covers one full nonfood return only. No partial or fee exceptions.
CREATE FUNCTION gs_cash_refund_review.expected(p_return uuid,p_receipt uuid)
RETURNS bigint LANGUAGE sql VOLATILE SET search_path=pg_catalog,marketplace,pg_temp AS $$
 SELECT ((o.subtotal+o.tax_total)*100)::bigint
 FROM marketplace.city_commercial_center_cash_liability_receipts r
 JOIN marketplace.orders o ON o.id=r.order_id
 JOIN marketplace.payments p ON p.id=r.payment_id AND p.order_id=o.id
 JOIN marketplace.city_commercial_checkout_orders co ON co.order_id=o.id
 JOIN marketplace.returns ret ON ret.id=p_return AND ret.order_id=o.id
 JOIN marketplace.city_commercial_return_requests rr ON rr.return_id=ret.id AND rr.requested_quantity=co.quantity
 JOIN marketplace.city_commercial_return_policies rp ON rp.id=rr.policy_id AND rp.pickup_fee_refund_rule='NONE'
 JOIN marketplace.city_commercial_return_receipt_attestations ra ON ra.return_id=ret.id AND ra.received_quantity=co.quantity
 JOIN marketplace.return_receipts rc ON rc.return_id=ret.id
 JOIN marketplace.inventory_lots q ON q.id=rc.quarantine_lot_id AND q.lot_status='QUARANTINE' AND q.quantity_available=0
 JOIN marketplace.city_commercial_center_cash_policies cp ON cp.id=r.policy_id AND cp.refund_liability_org_id=o.seller_organisation_id
 WHERE r.id=p_receipt AND r.mode='test' AND co.mode='test' AND r.currency='INR'
 AND p.payment_provider='GRAMSETU_TEST_CASH_CENTER' AND p.payment_status='CAPTURED' AND p.provider_payment_reference IS NULL
 AND p.amount*100=r.amount_minor AND (o.subtotal+o.tax_total)*100 BETWEEN 1 AND r.amount_minor
 AND marketplace.city_commercial_return_received_is_current(p_return)
 AND NOT EXISTS(SELECT 1 FROM marketplace.refunds f WHERE f.order_id=o.id OR f.payment_id=p.id)
 AND current_database()~'^gramsetu_stock_test_[0-9a-f]{12}$'
$$;
-- Trusted isolated identity-review event. A digest alone is not proof of physical identity.
-- This private typed fixture verifies assigned roles and records exact scope, never raw OTP/ID.
CREATE FUNCTION gs_cash_refund_review.record_identity(p_return uuid,p_receipt uuid,p_buyer uuid,p_member uuid,p_evidence text,p_seconds integer,p_confirmed boolean)
RETURNS uuid LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE r marketplace.city_commercial_center_cash_liability_receipts; pol marketplace.city_commercial_center_cash_policies; uid uuid:=marketplace.current_auth_user_id(); person uuid;
BEGIN
 IF current_database()!~'^gramsetu_stock_test_[0-9a-f]{12}$' OR uid IS NULL OR p_confirmed IS DISTINCT FROM true OR p_seconds IS NULL OR p_seconds NOT BETWEEN 1 AND 900 OR p_evidence IS NULL OR p_evidence!~'^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'cash_refund_identity_denied' USING ERRCODE='42501'; END IF;
 SELECT * INTO r FROM marketplace.city_commercial_center_cash_liability_receipts WHERE id=p_receipt FOR SHARE;
 SELECT * INTO pol FROM marketplace.city_commercial_center_cash_policies WHERE id=r.policy_id FOR SHARE;
 SELECT user_id INTO person FROM marketplace.organisation_members WHERE id=p_member AND id=pol.receiver_member_id AND organisation_id=pol.cash_receiving_org_id AND membership_status='ACTIVE' AND member_role IN ('OWNER','ADMIN','PARTNER_OPERATOR') FOR SHARE;
 IF pol.id IS NULL OR person IS NULL OR p_buyer IS NULL OR uid<>pol.ops_approver_id OR uid IN(person,p_buyer,pol.finance_reviewer_id) OR p_buyer IN(person,pol.finance_reviewer_id) OR person=pol.finance_reviewer_id OR NOT pol.enabled OR pol.revoked_at IS NOT NULL OR pol.valid_until<=clock_timestamp()
 OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=uid AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL)
 OR NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_checkout_orders co JOIN marketplace.customer_profiles p ON p.id=co.customer_profile_id WHERE co.order_id=r.order_id AND p.user_id=p_buyer)
 OR gs_cash_refund_review.expected(p_return,p_receipt) IS NULL THEN RAISE EXCEPTION 'cash_refund_identity_denied' USING ERRCODE='42501'; END IF;
 INSERT INTO gs_cash_refund_review.identity_review(return_id,receipt_id,buyer,disburser_member,ops_actor,evidence_sha256,valid_until) VALUES(p_return,p_receipt,p_buyer,p_member,uid,p_evidence,clock_timestamp()+make_interval(secs=>p_seconds));
 RETURN p_return;
END $$;
CREATE FUNCTION gs_cash_refund_review.prepare(p_return uuid,p_identity text,p_approval text,p_minor bigint,p_confirmed boolean)
RETURNS uuid LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE i gs_cash_refund_review.identity_review; r marketplace.city_commercial_center_cash_liability_receipts; pol marketplace.city_commercial_center_cash_policies; uid uuid:=marketplace.current_auth_user_id(); person uuid;
BEGIN
 IF current_database()!~'^gramsetu_stock_test_[0-9a-f]{12}$' OR uid IS NULL OR p_confirmed IS DISTINCT FROM true OR p_approval IS NULL OR p_approval!~'^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'cash_refund_prepare_denied' USING ERRCODE='42501'; END IF;
 SELECT * INTO i FROM gs_cash_refund_review.identity_review WHERE return_id=p_return AND evidence_sha256=p_identity FOR UPDATE;
 SELECT * INTO r FROM marketplace.city_commercial_center_cash_liability_receipts WHERE id=i.receipt_id FOR SHARE;
 SELECT * INTO pol FROM marketplace.city_commercial_center_cash_policies WHERE id=r.policy_id FOR SHARE;
 SELECT user_id INTO person FROM marketplace.organisation_members WHERE id=i.disburser_member AND id=pol.receiver_member_id AND organisation_id=pol.cash_receiving_org_id AND membership_status='ACTIVE' FOR SHARE;
 IF i.return_id IS NULL OR person IS NULL OR uid<>pol.finance_reviewer_id OR uid IN(i.buyer,i.ops_actor,person) OR i.valid_until<=clock_timestamp() OR NOT pol.enabled OR pol.revoked_at IS NOT NULL OR pol.valid_until<=clock_timestamp()
 OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=uid AND platform_role='FINANCE' AND revoked_at IS NULL)
 OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=i.ops_actor AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL)
 OR gs_cash_refund_review.expected(p_return,i.receipt_id) IS DISTINCT FROM p_minor OR p_minor IS NULL THEN RAISE EXCEPTION 'cash_refund_prepare_denied' USING ERRCODE='42501'; END IF;
 INSERT INTO gs_cash_refund_review.claim(return_id,receipt_id,buyer,disburser_member,finance,identity_review_sha256,approval_sha256,amount_minor,valid_until) VALUES(p_return,i.receipt_id,i.buyer,i.disburser_member,uid,p_identity,p_approval,p_minor,i.valid_until);
 RETURN p_return;
END $$;
CREATE FUNCTION gs_cash_refund_review.apply(p_return uuid,p_request uuid,p_minor bigint,p_evidence text,p_confirmed boolean)
RETURNS uuid LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE c gs_cash_refund_review.claim; i gs_cash_refund_review.identity_review; prior gs_cash_refund_review.disbursement; r marketplace.city_commercial_center_cash_liability_receipts; pol marketplace.city_commercial_center_cash_policies; uid uuid:=marketplace.current_auth_user_id(); actual uuid; result uuid;
BEGIN
 IF current_database()!~'^gramsetu_stock_test_[0-9a-f]{12}$' OR uid IS NULL OR p_request IS NULL OR p_confirmed IS DISTINCT FROM true OR p_evidence IS NULL OR p_evidence!~'^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'cash_refund_review_denied' USING ERRCODE='42501'; END IF;
 SELECT * INTO c FROM gs_cash_refund_review.claim WHERE return_id=p_return FOR UPDATE;
 SELECT * INTO i FROM gs_cash_refund_review.identity_review WHERE return_id=c.return_id AND receipt_id=c.receipt_id AND buyer=c.buyer AND disburser_member=c.disburser_member AND evidence_sha256=c.identity_review_sha256 FOR SHARE;
 SELECT * INTO r FROM marketplace.city_commercial_center_cash_liability_receipts WHERE id=c.receipt_id FOR SHARE;
 SELECT * INTO pol FROM marketplace.city_commercial_center_cash_policies WHERE id=r.policy_id FOR SHARE;
 SELECT m.user_id INTO actual FROM marketplace.organisation_members m WHERE m.id=c.disburser_member AND m.id=pol.receiver_member_id AND m.membership_status='ACTIVE' AND m.organisation_id=pol.cash_receiving_org_id AND m.member_role IN ('OWNER','ADMIN','PARTNER_OPERATOR') FOR SHARE;
 IF c.return_id IS NULL OR uid IS DISTINCT FROM actual OR uid=c.finance OR uid=c.buyer OR c.finance<>pol.finance_reviewer_id OR c.valid_until<=clock_timestamp() OR c.created_at>clock_timestamp() OR i.return_id IS NULL OR i.valid_until<=clock_timestamp() OR i.ops_actor IN(uid,c.finance,c.buyer) OR NOT pol.enabled OR pol.revoked_at IS NOT NULL OR pol.valid_until<=clock_timestamp()
 OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=i.ops_actor AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL)
 OR EXISTS(SELECT 1 FROM gs_cash_refund_review.revocation rv WHERE rv.return_id=p_return)
 OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=c.finance AND platform_role='FINANCE' AND revoked_at IS NULL)
 OR NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_checkout_orders co JOIN marketplace.customer_profiles p ON p.id=co.customer_profile_id WHERE co.order_id=r.order_id AND p.user_id=c.buyer)
 OR gs_cash_refund_review.expected(p_return,r.id) IS DISTINCT FROM c.amount_minor THEN RAISE EXCEPTION 'cash_refund_review_denied' USING ERRCODE='42501'; END IF;
 IF p_minor IS DISTINCT FROM c.amount_minor THEN RAISE EXCEPTION 'cash_refund_amount_conflict' USING ERRCODE='22023'; END IF;
 SELECT * INTO prior FROM gs_cash_refund_review.disbursement WHERE return_id=p_return;
 IF FOUND THEN IF (prior.request_id,prior.actor,prior.amount_minor,prior.evidence_sha256) IS DISTINCT FROM(p_request,uid,p_minor,p_evidence) THEN RAISE EXCEPTION 'cash_refund_replay_conflict' USING ERRCODE='22023'; END IF; RETURN prior.receipt_number; END IF;
 INSERT INTO gs_cash_refund_review.disbursement(return_id,request_id,actor,evidence_sha256,amount_minor) VALUES(p_return,p_request,uid,p_evidence,p_minor) RETURNING receipt_number INTO result;
 RETURN result;
END $$;
-- Historical owner-only read independent of mutation authority; no public grant.
CREATE FUNCTION gs_cash_refund_review.read_receipt(p_return uuid) RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog,marketplace,pg_temp AS $$
 SELECT jsonb_build_object('return_id',c.return_id,'receipt_number',d.receipt_number,'amount_minor',d.amount_minor,'currency','INR','test_only',true,'status','SYNTHETIC_DISBURSEMENT_RECORDED','real_cash',false)
 FROM gs_cash_refund_review.claim c JOIN gs_cash_refund_review.disbursement d ON d.return_id=c.return_id
 WHERE c.return_id=p_return AND c.buyer=marketplace.current_auth_user_id() AND current_database()~'^gramsetu_stock_test_[0-9a-f]{12}$'
$$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA gs_cash_refund_review FROM PUBLIC,anonymous,authenticated;
CREATE VIEW gs_cash_refund_review.postings AS SELECT d.return_id,'TEST_CASH_REFUND_LIABILITY' account,'DEBIT' side,d.amount_minor FROM gs_cash_refund_review.disbursement d UNION ALL SELECT d.return_id,'TEST_CASH_CUSTODY_DISBURSEMENT','CREDIT',d.amount_minor FROM gs_cash_refund_review.disbursement d;
REVOKE ALL ON gs_cash_refund_review.postings FROM PUBLIC,anonymous,authenticated;
