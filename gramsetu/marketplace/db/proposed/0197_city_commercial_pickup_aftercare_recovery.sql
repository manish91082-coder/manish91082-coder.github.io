-- Private pickup aftercare: only an existing, already initiated refund with exact
-- known provider reference. No current sales gate, no claim/issue, no payout/release.
BEGIN;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='gramsetu_commercial_aftercare_recovery') THEN RAISE EXCEPTION 'existing_aftercare_role_requires_review'; END IF;
 CREATE ROLE gramsetu_commercial_aftercare_recovery NOLOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS;
END $$;
CREATE SCHEMA gramsetu_aftercare_runtime;
REVOKE ALL ON SCHEMA gramsetu_aftercare_runtime FROM PUBLIC,anonymous,authenticated;
GRANT USAGE ON SCHEMA gramsetu_aftercare_runtime TO gramsetu_commercial_aftercare_recovery;
ALTER DEFAULT PRIVILEGES IN SCHEMA gramsetu_aftercare_runtime REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
-- Only historical existing canonical review identities become a packet. Packet
-- fingerprint deliberately excludes mutable processing status; each operation
-- recomputes and matches every immutable claim, amount and provider reference.
CREATE FUNCTION marketplace.city_pickup_aftercare_recovery_packet(p_refund uuid,p_account text,p_mode text)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path=pg_catalog,marketplace AS $$
DECLARE v marketplace.city_commercial_refund_intents; fin marketplace.city_commercial_cancel_refund_reviews; ops marketplace.city_commercial_cancel_refund_reviews; policy marketplace.city_commercial_refund_release_policies; w jsonb; proof jsonb; digest text; kind text;
BEGIN
 w:=marketplace.commercial_refund_worker_view(p_refund,p_account,p_mode);
 IF w IS NULL OR w->>'state' NOT IN('WORKING','REVIEW','BOUND','REFUNDED') OR coalesce(w->>'providerRefundId','')!~'^rfnd_[A-Za-z0-9]{1,100}$' THEN RETURN NULL; END IF;
 SELECT * INTO v FROM marketplace.city_commercial_refund_intents WHERE refund_id=p_refund;
 -- Require original pickup checkout, not home/cash or fabricated return.
 IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_checkout_orders WHERE order_id=(w->>'orderId')::uuid)
 THEN RETURN NULL; END IF;
 IF v.cancellation_order_id IS NOT NULL THEN
  SELECT * INTO fin FROM marketplace.city_commercial_cancel_refund_reviews WHERE order_id=v.cancellation_order_id AND review_role='FINANCE';
  SELECT * INTO ops FROM marketplace.city_commercial_cancel_refund_reviews WHERE order_id=v.cancellation_order_id AND review_role='OPERATIONS_ADMIN';
  IF fin.order_id IS NULL OR ops.order_id IS NULL OR fin.reviewer_user_id=ops.reviewer_user_id OR fin.reviewer_user_id<>v.approved_by OR fin.request_id<>v.request_id
   OR fin.amount_minor<>v.amount_minor OR ops.amount_minor<>v.amount_minor OR fin.capture_event_id<>v.capture_event_id OR ops.capture_event_id<>v.capture_event_id
   OR fin.merchant_account_id<>v.merchant_account_id OR ops.merchant_account_id<>v.merchant_account_id OR fin.policy_sha256<>v.policy_sha256 OR ops.policy_sha256<>v.policy_sha256
   OR encode(sha256(convert_to(fin.approval_sha256||':'||ops.approval_sha256||':'||fin.request_id||':'||ops.request_id,'UTF8')),'hex')<>v.approval_sha256
   THEN RETURN NULL; END IF;
  kind:='CANCELLATION';
  proof:=jsonb_build_object('finance',fin.reviewer_user_id,'ops',ops.reviewer_user_id,'financeRequest',fin.request_id,'opsRequest',ops.request_id,'financeEvidence',fin.approval_sha256,'opsEvidence',ops.approval_sha256);
 ELSE
  SELECT * INTO policy FROM marketplace.city_commercial_refund_release_policies WHERE merchant_account_id=v.merchant_account_id;
  IF NOT FOUND OR policy.evidence_sha256<>v.policy_sha256 OR policy.finance_reviewer_id=policy.ops_approver_id
   OR policy.approved_at>v.approved_at OR policy.valid_until<=v.approved_at OR v.return_id IS NULL
   OR NOT EXISTS(SELECT 1 FROM marketplace.returns WHERE id=v.return_id AND order_id=(w->>'orderId')::uuid)
  THEN RETURN NULL; END IF;
  kind:='RETURN';
  proof:=jsonb_build_object('finance',policy.finance_reviewer_id,'ops',policy.ops_approver_id,'returnFinance',v.approved_by,'return',v.return_id,'policyApprovedAt',policy.approved_at,'policyValidUntil',policy.valid_until);
 END IF;
 -- Existing roles were checked at canonical claim. Do not re-open sales or
 -- demand current release-policy enablement to classify already issued funds.
 digest:=encode(sha256(convert_to((jsonb_build_object('binding',w-'state','kind',kind,'policy',v.policy_sha256,'approvedEvidence',v.approval_sha256,'request',v.request_id,'proof',proof))::text,'UTF8')),'hex');
 RETURN w||jsonb_build_object('packetSha256',digest,'kind',kind);
END $$;
REVOKE ALL ON FUNCTION marketplace.city_pickup_aftercare_recovery_packet(uuid,text,text) FROM PUBLIC,anonymous,authenticated;
CREATE FUNCTION marketplace.require_pickup_aftercare_recovery_packet(p_refund uuid,p_account text,p_mode text,p_packet text)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path=pg_catalog,marketplace AS $$
DECLARE from_db jsonb;
BEGIN
 from_db:=marketplace.city_pickup_aftercare_recovery_packet(p_refund,p_account,p_mode);
 IF p_packet IS NULL OR p_packet!~'^[0-9a-f]{64}$' OR from_db IS NULL OR from_db->>'packetSha256' IS DISTINCT FROM p_packet
 THEN RAISE EXCEPTION 'aftercare_exact_existing_packet_required' USING ERRCODE='42501'; END IF;
 RETURN from_db;
END $$;
REVOKE ALL ON FUNCTION marketplace.require_pickup_aftercare_recovery_packet(uuid,text,text,text) FROM PUBLIC,anonymous,authenticated;
CREATE FUNCTION gramsetu_aftercare_runtime.view(uuid,text,text,text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT marketplace.require_pickup_aftercare_recovery_packet($1,$2,$3,$4)
$$;
CREATE FUNCTION gramsetu_aftercare_runtime.bind(p_refund uuid,p_account text,p_mode text,p_packet text,p_claim uuid,p_ref text,p_amount bigint,p_receipt text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE w jsonb;
BEGIN
 w:=marketplace.require_pickup_aftercare_recovery_packet(p_refund,p_account,p_mode,p_packet);
 IF w->>'claimId' IS DISTINCT FROM p_claim::text OR w->>'providerRefundId' IS DISTINCT FROM p_ref OR w->>'amountMinor' IS DISTINCT FROM p_amount::text THEN RAISE EXCEPTION 'aftercare_known_binding_required' USING ERRCODE='42501'; END IF;
 RETURN marketplace.commercial_refund_worker_bind(p_refund,p_claim,p_account,p_mode,p_ref,p_amount,p_receipt);
END $$;
CREATE FUNCTION gramsetu_aftercare_runtime.record_evidence(p_refund uuid,p_account text,p_mode text,p_packet text,p_event text,p_digest text,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 PERFORM marketplace.require_pickup_aftercare_recovery_packet(p_refund,p_account,p_mode,p_packet);
 IF p_data->>'captureCandidate' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'aftercare_capture_denied' USING ERRCODE='42501'; END IF;
 RETURN gramsetu_refund_runtime.record_evidence(p_refund,p_account,p_mode,p_event,p_digest,p_data);
END $$;
CREATE FUNCTION gramsetu_aftercare_runtime.finalize(p_refund uuid,p_account text,p_mode text,p_packet text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 PERFORM marketplace.require_pickup_aftercare_recovery_packet(p_refund,p_account,p_mode,p_packet);
 RETURN marketplace.commercial_refund_worker_finalize(p_refund,p_account,p_mode);
END $$;
CREATE FUNCTION gramsetu_aftercare_runtime.observe(p_refund uuid,p_account text,p_mode text,p_packet text,p_order uuid,p_evidence jsonb,p_digest text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE w jsonb;
BEGIN
 w:=marketplace.require_pickup_aftercare_recovery_packet(p_refund,p_account,p_mode,p_packet);
 IF w->>'kind' IS DISTINCT FROM 'CANCELLATION' OR w->>'state' IS DISTINCT FROM 'REFUNDED' OR w->>'orderId' IS DISTINCT FROM p_order::text
 OR w->>'providerOrderId' IS DISTINCT FROM p_evidence->>'providerOrderId' THEN RAISE EXCEPTION 'aftercare_cancellation_scope_mismatch' USING ERRCODE='42501'; END IF;
 RETURN marketplace.record_city_commercial_cancel_observation(p_order,p_account,p_mode,p_evidence,p_digest);
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA gramsetu_aftercare_runtime FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION gramsetu_aftercare_runtime.view(uuid,text,text,text),gramsetu_aftercare_runtime.bind(uuid,text,text,text,uuid,text,bigint,text),gramsetu_aftercare_runtime.record_evidence(uuid,text,text,text,text,text,jsonb),gramsetu_aftercare_runtime.finalize(uuid,text,text,text),gramsetu_aftercare_runtime.observe(uuid,text,text,text,uuid,jsonb,text) TO gramsetu_commercial_aftercare_recovery;
DO $$ BEGIN
 IF has_schema_privilege('gramsetu_commercial_aftercare_recovery','marketplace','USAGE')
 OR has_schema_privilege('gramsetu_commercial_aftercare_recovery','gramsetu_refund_runtime','USAGE')
 OR has_schema_privilege('gramsetu_commercial_aftercare_recovery','gramsetu_payment_runtime','USAGE')
 OR has_schema_privilege('authenticated','gramsetu_aftercare_runtime','USAGE')
 OR has_schema_privilege('anonymous','gramsetu_aftercare_runtime','USAGE')
 THEN RAISE EXCEPTION 'aftercare_acl_invalid'; END IF;
END $$;
COMMIT;
