-- Dormant commercial runtime boundary. Apply only after 0144–0150 review.
-- Operator creates no login or credentials here. Runtime role must never be
-- assigned to Neon/browser user roles, migrator or shared application account.
BEGIN;
DO $$
BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='gramsetu_commercial_payment_runtime') THEN
   RAISE EXCEPTION 'preexisting_payment_runtime_role_requires_manual_review';
 END IF;
 CREATE ROLE gramsetu_commercial_payment_runtime NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
END $$;
CREATE SCHEMA gramsetu_payment_runtime;
REVOKE ALL ON SCHEMA gramsetu_payment_runtime FROM PUBLIC,anonymous,authenticated;
GRANT USAGE ON SCHEMA gramsetu_payment_runtime TO gramsetu_commercial_payment_runtime;
ALTER DEFAULT PRIVILEGES IN SCHEMA gramsetu_payment_runtime REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
CREATE FUNCTION gramsetu_payment_runtime.authorize(text,text,text) RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,pg_temp
AS $$ SELECT marketplace.commercial_gateway_authorize($1,$2,$3) $$;
REVOKE ALL ON FUNCTION gramsetu_payment_runtime.authorize(text,text,text) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION gramsetu_payment_runtime.authorize(text,text,text) TO gramsetu_commercial_payment_runtime;
CREATE FUNCTION gramsetu_payment_runtime.claim_intent(uuid,uuid,text,text) RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,pg_temp
AS $$ SELECT marketplace.commercial_gateway_claim_intent($1,$2,$3,$4) $$;
REVOKE ALL ON FUNCTION gramsetu_payment_runtime.claim_intent(uuid,uuid,text,text) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION gramsetu_payment_runtime.claim_intent(uuid,uuid,text,text) TO gramsetu_commercial_payment_runtime;
CREATE FUNCTION gramsetu_payment_runtime.complete_intent(uuid,uuid,text,text,text,text,text) RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,pg_temp
AS $$ SELECT marketplace.commercial_gateway_complete_intent($1,$2,$3,$4,$5,$6,$7) $$;
REVOKE ALL ON FUNCTION gramsetu_payment_runtime.complete_intent(uuid,uuid,text,text,text,text,text) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION gramsetu_payment_runtime.complete_intent(uuid,uuid,text,text,text,text,text) TO gramsetu_commercial_payment_runtime;
CREATE FUNCTION gramsetu_payment_runtime.mark_ambiguous(uuid,uuid,text,text,text) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,pg_temp
AS $$ SELECT marketplace.commercial_gateway_mark_ambiguous($1,$2,$3,$4,$5) $$;
REVOKE ALL ON FUNCTION gramsetu_payment_runtime.mark_ambiguous(uuid,uuid,text,text,text) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION gramsetu_payment_runtime.mark_ambiguous(uuid,uuid,text,text,text) TO gramsetu_commercial_payment_runtime;
CREATE FUNCTION gramsetu_payment_runtime.find_buyer_intent(uuid,uuid,text,text) RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,pg_temp
AS $$ SELECT marketplace.commercial_gateway_find_buyer_intent($1,$2,$3,$4) $$;
REVOKE ALL ON FUNCTION gramsetu_payment_runtime.find_buyer_intent(uuid,uuid,text,text) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION gramsetu_payment_runtime.find_buyer_intent(uuid,uuid,text,text) TO gramsetu_commercial_payment_runtime;
CREATE FUNCTION gramsetu_payment_runtime.find_provider_intent(text,text,text) RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,pg_temp
AS $$ SELECT marketplace.commercial_gateway_find_provider_intent($1,$2,$3) $$;
REVOKE ALL ON FUNCTION gramsetu_payment_runtime.find_provider_intent(text,text,text) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION gramsetu_payment_runtime.find_provider_intent(text,text,text) TO gramsetu_commercial_payment_runtime;
CREATE FUNCTION gramsetu_payment_runtime.find_refund_binding(uuid,uuid,text,text,text) RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,pg_temp
AS $$ SELECT marketplace.commercial_gateway_find_refund_binding($1,$2,$3,$4,$5) $$;
REVOKE ALL ON FUNCTION gramsetu_payment_runtime.find_refund_binding(uuid,uuid,text,text,text) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION gramsetu_payment_runtime.find_refund_binding(uuid,uuid,text,text,text) TO gramsetu_commercial_payment_runtime;
CREATE FUNCTION gramsetu_payment_runtime.record_evidence(text,text,text,text,text,uuid,uuid,jsonb) RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,pg_temp
AS $$ SELECT marketplace.commercial_gateway_record_evidence($1,$2,$3,$4,$5,$6,$7,$8) $$;
REVOKE ALL ON FUNCTION gramsetu_payment_runtime.record_evidence(text,text,text,text,text,uuid,uuid,jsonb) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION gramsetu_payment_runtime.record_evidence(text,text,text,text,text,uuid,uuid,jsonb) TO gramsetu_commercial_payment_runtime;
-- Canonical owner-bound projection; merchant and order references must match.
-- No claim, provider secret, bank or buyer contact information ever returned.
CREATE FUNCTION gramsetu_payment_runtime.buyer_status(p_user_id uuid,p_order_id uuid,p_account_id text,p_mode text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp
AS $$
 SELECT jsonb_build_object('orderId',o.id,'buyerUserId',i.buyer_user_id,
  'amountMinor',(p.amount*100)::bigint,'currency',p.currency,
  'status',CASE WHEN i.state='REVIEW' OR EXISTS(
    SELECT 1 FROM marketplace.commercial_provider_evidence e
    WHERE e.payment_id=p.id AND e.result='REVIEW')
   OR EXISTS(SELECT 1 FROM marketplace.commercial_provider_evidence e
    WHERE e.merchant_account_id=a.id AND e.payment_id IS NULL AND e.evidence->>'event' LIKE 'payment.dispute.%')
   THEN 'REVIEW' WHEN p.payment_status='CREATED' THEN 'PENDING' ELSE p.payment_status END)
 FROM marketplace.commercial_payment_intents i
 JOIN marketplace.commercial_merchant_accounts a ON a.id=i.merchant_account_id
 JOIN marketplace.orders o ON o.id=i.order_id
 JOIN marketplace.customer_profiles c ON c.id=o.customer_profile_id AND c.user_id=i.buyer_user_id
 JOIN marketplace.payments p ON p.id=i.payment_id AND p.order_id=o.id
 WHERE i.order_id=p_order_id AND i.buyer_user_id=p_user_id AND a.provider_account_id=p_account_id
  AND a.mode=p_mode AND p.payment_provider='RAZORPAY';
$$;
REVOKE ALL ON FUNCTION gramsetu_payment_runtime.buyer_status(uuid,uuid,text,text) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION gramsetu_payment_runtime.buyer_status(uuid,uuid,text,text) TO gramsetu_commercial_payment_runtime;
-- Do not grant this role access to marketplace or underlying tables. No
-- application login is created, and no role memberships are issued.
DO $$
BEGIN
 IF has_schema_privilege('gramsetu_commercial_payment_runtime','marketplace','USAGE')
  OR has_schema_privilege('anonymous','gramsetu_payment_runtime','USAGE')
  OR has_schema_privilege('authenticated','gramsetu_payment_runtime','USAGE')
 THEN RAISE EXCEPTION 'commercial_runtime_schema_privilege_invalid'; END IF;
END $$;
COMMIT;
