-- REVIEW-ONLY candidate, not a production or root migration.
BEGIN;
DO $g$ BEGIN
 IF current_database()!~'^gramsetu_stock_test_[a-f0-9]{12}$' OR gramsetu_actor_private.reviewed_actor_wiring() OR gramsetu_ops_private.reviewed_wiring() OR gramsetu_actor_private.live_core_cutover_enabled() OR EXISTS(SELECT 1 FROM marketplace.city_commercial_live_launch_releases WHERE mode='live') THEN RAISE EXCEPTION 'settlement candidate disposable closed DB required'; END IF;
END $g$;
DO $pin$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='marketplace' AND p.proname='prepare_city_commercial_settlement' AND encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')='066475c0ebf591dfcd11e5d0bfdfda8429295ee6e20bc0e0aaedad5a3f922ca4' AND pg_get_userbyid(p.proowner)='postgres') THEN RAISE EXCEPTION 'settlement predecessor body mismatch: prepare_city_commercial_settlement';END IF;
END $pin$;
DO $pin$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='marketplace' AND p.proname='confirm_city_commercial_settlement' AND encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')='c29b5e115e65a976e043899071f788fe4361c7468c77c90f5c5db65b08825fd5' AND pg_get_userbyid(p.proowner)='postgres') THEN RAISE EXCEPTION 'settlement predecessor body mismatch: confirm_city_commercial_settlement';END IF;
END $pin$;
DO $pin$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='marketplace' AND p.proname='read_city_commercial_settlement_batch' AND encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')='8be94083088836b4c243dc18c424ee43e8b1adb72a7c0ff86fa7a67c8840d04d' AND pg_get_userbyid(p.proowner)='postgres') THEN RAISE EXCEPTION 'settlement predecessor body mismatch: read_city_commercial_settlement_batch';END IF;
END $pin$;
DO $pin$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='marketplace' AND p.proname='prepare_my_city_commercial_settlement_packet' AND encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')='beacfc6e351ee56957180b85a6a94c674e48242d0a84686a9440ecd95f6ec8f2' AND pg_get_userbyid(p.proowner)='postgres') THEN RAISE EXCEPTION 'settlement predecessor body mismatch: prepare_my_city_commercial_settlement_packet';END IF;
END $pin$;
DO $pin$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='marketplace' AND p.proname='confirm_my_city_commercial_settlement_packet' AND encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')='d074e38a111bf8f03ff1d9786784e85b3cf14f046e9097ff3156c8a69ff4e799' AND pg_get_userbyid(p.proowner)='postgres') THEN RAISE EXCEPTION 'settlement predecessor body mismatch: confirm_my_city_commercial_settlement_packet';END IF;
END $pin$;
DO $pin$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='marketplace' AND p.proname='list_my_city_commercial_settlement_packets' AND encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')='4765b2c95781fb3d05c46715f9d92fd69ebf1010a7506643765c75f620c2e956' AND pg_get_userbyid(p.proowner)='postgres') THEN RAISE EXCEPTION 'settlement predecessor body mismatch: list_my_city_commercial_settlement_packets';END IF;
END $pin$;
CREATE ROLE gs_test_settle_finance NOLOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS;
CREATE ROLE gs_test_settle_ops NOLOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS;
CREATE SCHEMA gs_settlement_candidate_private;
CREATE SCHEMA gs_settlement_candidate_runtime;
REVOKE ALL ON SCHEMA gs_settlement_candidate_private,gs_settlement_candidate_runtime FROM PUBLIC,anonymous,authenticated;
CREATE FUNCTION gs_settlement_candidate_private.prepare_core(actor uuid,p_request uuid,p_merchant uuid,p_provider_ref text,p_bank_account_sha text,p_report_sha text,p_bank_sha text,p_bank_line_sha text,p_provider_utr_sha text,p_bank_utr_sha text,p_expected_net bigint,p_bank_credit bigint,p_closed_at timestamptz,p_bank_credit_at timestamptz,p_lines jsonb,p_evidence_sha text,p_confirmed boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE v_batch uuid:=gen_random_uuid();prior marketplace.city_commercial_settlement_batches;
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

CREATE FUNCTION gs_settlement_candidate_private.confirm_core(actor uuid,p_batch uuid,p_review_sha text,p_confirmed boolean) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE b marketplace.city_commercial_settlement_batches;a marketplace.city_commercial_settlement_allocations;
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

CREATE FUNCTION gs_settlement_candidate_private.read_core(actor uuid,p_batch uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE result jsonb;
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

CREATE FUNCTION gs_settlement_candidate_private.prepare_packet(actor uuid,p_packet_id uuid,p_mode text,p_confirmed boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE p marketplace.city_commercial_settlement_review_packets;batch uuid;
BEGIN
 IF p_mode IS NULL OR p_mode NOT IN('test','live') OR p_confirmed IS DISTINCT FROM true OR NOT marketplace.lock_city_commercial_settlement_review_actor(p_packet_id,actor,'FINANCE')
 THEN RAISE EXCEPTION 'settlement_review_packet_denied' USING ERRCODE='42501';END IF;
 SELECT * INTO STRICT p FROM marketplace.city_commercial_settlement_review_packets WHERE id=p_packet_id FOR UPDATE;
 IF NOT EXISTS(SELECT 1 FROM marketplace.commercial_merchant_accounts WHERE id=p.merchant_account_id AND mode=p_mode) THEN RAISE EXCEPTION 'settlement_review_mode_denied' USING ERRCODE='42501';END IF;
 SELECT batch_id INTO batch FROM marketplace.city_commercial_settlement_review_packet_bindings WHERE packet_id=p.id;
 IF FOUND THEN RETURN batch;END IF;
 IF p.valid_until<=clock_timestamp() THEN RAISE EXCEPTION 'settlement_review_packet_expired' USING ERRCODE='55000';END IF;
 batch:=gs_settlement_candidate_private.prepare_core(actor,p.id,p.merchant_account_id,p.provider_settlement_ref,p.bank_account_sha,p.provider_report_sha,p.bank_statement_sha,p.bank_line_sha,p.provider_utr_sha,p.bank_utr_sha,p.net_minor,p.bank_credit_minor,p.period_closed_at,p.bank_credit_at,p.lines,p.evidence_sha,true);
 INSERT INTO marketplace.city_commercial_settlement_review_packet_bindings(packet_id,batch_id) VALUES(p.id,batch);
 RETURN batch;
END $$;

CREATE FUNCTION gs_settlement_candidate_private.confirm_packet(actor uuid,p_packet_id uuid,p_mode text,p_confirmed boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE p marketplace.city_commercial_settlement_review_packets;r marketplace.city_commercial_settlement_ops_review_packets;batch uuid;result uuid;
BEGIN
 IF p_mode IS NULL OR p_mode NOT IN('test','live') OR p_confirmed IS DISTINCT FROM true OR NOT marketplace.lock_city_commercial_settlement_review_actor(p_packet_id,actor,'OPERATIONS_ADMIN')
 THEN RAISE EXCEPTION 'settlement_review_packet_denied' USING ERRCODE='42501';END IF;
 SELECT * INTO STRICT p FROM marketplace.city_commercial_settlement_review_packets WHERE id=p_packet_id FOR UPDATE;
 IF NOT EXISTS(SELECT 1 FROM marketplace.commercial_merchant_accounts WHERE id=p.merchant_account_id AND mode=p_mode) THEN RAISE EXCEPTION 'settlement_review_mode_denied' USING ERRCODE='42501';END IF;
 SELECT batch_id INTO batch FROM marketplace.city_commercial_settlement_review_packet_bindings WHERE packet_id=p.id;
 IF NOT FOUND THEN RAISE EXCEPTION 'settlement_finance_prepare_required' USING ERRCODE='55000';END IF;
 SELECT * INTO r FROM marketplace.city_commercial_settlement_ops_review_packets WHERE batch_id=batch AND ops_actor=actor FOR SHARE;
 IF NOT FOUND OR r.reviewed_at>clock_timestamp() OR r.reviewed_at<(SELECT prepared_at FROM marketplace.city_commercial_settlement_batches WHERE id=batch)
 OR r.private_evidence_reference=p.private_evidence_reference OR r.independent_evidence_sha=p.evidence_sha
 THEN RAISE EXCEPTION 'settlement_independent_review_packet_required' USING ERRCODE='55000';END IF;
 IF NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_settlement_confirmations WHERE batch_id=batch) AND (r.valid_until<=clock_timestamp() OR p.valid_until<=clock_timestamp())
 THEN RAISE EXCEPTION 'settlement_review_packet_expired' USING ERRCODE='55000';END IF;
 result:=gs_settlement_candidate_private.confirm_core(actor,batch,r.independent_evidence_sha,true);RETURN result;
END $$;

CREATE FUNCTION gs_settlement_candidate_private.list_packet(actor uuid,p_exact_packet uuid,p_mode text,p_limit integer DEFAULT 30)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE p marketplace.city_commercial_settlement_review_packets;result jsonb:='[]';b uuid;r marketplace.city_commercial_settlement_ops_review_packets;role_name text;state text;payload jsonb;
BEGIN
 IF actor IS NULL OR p_mode IS NULL OR p_mode NOT IN('test','live') OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=actor AND platform_role IN('FINANCE','OPERATIONS_ADMIN') AND revoked_at IS NULL)
 THEN RAISE EXCEPTION 'settlement_review_packet_denied' USING ERRCODE='42501';END IF;
 FOR p IN SELECT * FROM marketplace.city_commercial_settlement_review_packets WHERE id=p_exact_packet AND actor IN(finance_actor,ops_actor) AND merchant_account_id IN(SELECT id FROM marketplace.commercial_merchant_accounts WHERE mode=p_mode) ORDER BY reviewed_at DESC LIMIT p_limit LOOP
  role_name:=CASE WHEN actor=p.finance_actor THEN 'FINANCE' ELSE 'OPERATIONS_ADMIN' END;
  IF NOT marketplace.lock_city_commercial_settlement_review_actor(p.id,actor,role_name) THEN CONTINUE;END IF;
  SELECT batch_id INTO b FROM marketplace.city_commercial_settlement_review_packet_bindings WHERE packet_id=p.id;
  SELECT * INTO r FROM marketplace.city_commercial_settlement_ops_review_packets WHERE batch_id=b AND ops_actor=p.ops_actor;
  state:=CASE WHEN EXISTS(SELECT 1 FROM marketplace.city_commercial_settlement_confirmations WHERE batch_id=b) THEN 'REVIEWED_STATEMENT_MATCH'
  WHEN p.valid_until<=clock_timestamp() THEN 'REVIEW_EXPIRED'
  WHEN b IS NULL AND role_name='FINANCE' THEN 'READY_FOR_FINANCE'
  WHEN b IS NULL THEN 'AWAITING_FINANCE'
  WHEN role_name='OPERATIONS_ADMIN' AND r.id IS NOT NULL AND r.valid_until>clock_timestamp() AND r.reviewed_at<=clock_timestamp() AND r.reviewed_at>=(SELECT prepared_at FROM marketplace.city_commercial_settlement_batches WHERE id=b) AND r.private_evidence_reference<>p.private_evidence_reference AND r.independent_evidence_sha<>p.evidence_sha THEN 'READY_FOR_OPS'
  ELSE 'AWAITING_INDEPENDENT_REVIEW' END;
  payload:=CASE WHEN b IS NOT NULL THEN gs_settlement_candidate_private.read_core(actor,b)-ARRAY['providerReportSha256','bankStatementSha256','bankStatementLineSha256','utrBindingSha256'] ELSE NULL END;
  result:=result||jsonb_build_array(jsonb_build_object('packetId',p.id,'role',role_name,'state',state,'batchId',b,'statementReference',p.provider_settlement_ref,'orderCount',jsonb_array_length(p.lines),'netMinor',p.net_minor,'currency','INR','periodClosedAt',p.period_closed_at,'bankCreditAt',p.bank_credit_at,'evidenceReviewedAt',p.reviewed_at,'validUntil',p.valid_until,'bankCreditMinor',p.bank_credit_minor,'payoutStatus','NOT_PAID_BY_THIS_SYSTEM','batch',payload));
 END LOOP;
 RETURN jsonb_build_object('mode',p_mode,'actorId',actor,'rows',result);
END $$;
-- Deliberately no INSERT/UPDATE/DELETE permission for runtime roles. The
-- separately reviewed synthetic fixture must provision profile and 0170 packet;
-- this candidate does not pretend to implement trusted evidence ingestion.
CREATE TABLE gs_settlement_candidate_private.scope(
 packet uuid PRIMARY KEY REFERENCES marketplace.city_commercial_settlement_review_packets(id),
 order_id uuid NOT NULL UNIQUE REFERENCES marketplace.orders(id),
 finance_actor uuid NOT NULL REFERENCES neon_auth."user"(id),
 ops_actor uuid NOT NULL REFERENCES neon_auth."user"(id),
 CHECK(finance_actor<>ops_actor),
 finance_session text NOT NULL CHECK(finance_session~'^[0-9a-f]{64}$'),
 ops_session text NOT NULL CHECK(ops_session~'^[0-9a-f]{64}$'),
 finance_key bytea NOT NULL CHECK(octet_length(finance_key)=32),
 ops_key bytea NOT NULL CHECK(octet_length(ops_key)=32),
 reviewer_key bytea NOT NULL CHECK(octet_length(reviewer_key)=32),
 approver_key bytea NOT NULL CHECK(octet_length(approver_key)=32),
 CHECK(reviewer_key<>approver_key AND finance_key<>ops_key AND finance_key NOT IN(reviewer_key,approver_key) AND ops_key NOT IN(reviewer_key,approver_key)),
 reviewer_mac text NOT NULL CHECK(reviewer_mac~'^[0-9a-f]{64}$'),
 approver_mac text NOT NULL CHECK(approver_mac~'^[0-9a-f]{64}$'),
 expires_epoch bigint NOT NULL
);
CREATE TABLE gs_settlement_candidate_private.revocations(packet uuid PRIMARY KEY REFERENCES gs_settlement_candidate_private.scope(packet));
ALTER TABLE gs_settlement_candidate_private.scope ENABLE ROW LEVEL SECURITY;
ALTER TABLE gs_settlement_candidate_private.revocations ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER scope_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON gs_settlement_candidate_private.scope FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();
CREATE TRIGGER revocation_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON gs_settlement_candidate_private.revocations FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();
REVOKE ALL ON ALL TABLES IN SCHEMA gs_settlement_candidate_private FROM PUBLIC,anonymous,authenticated,gs_test_settle_finance,gs_test_settle_ops;
CREATE FUNCTION gs_settlement_candidate_private.lock_revocation() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$BEGIN
 PERFORM 1 FROM gs_settlement_candidate_private.scope WHERE packet=NEW.packet FOR UPDATE;RETURN NEW;
END $$;
CREATE TRIGGER lock_revocation BEFORE INSERT ON gs_settlement_candidate_private.revocations FOR EACH ROW EXECUTE FUNCTION gs_settlement_candidate_private.lock_revocation();
CREATE FUNCTION gs_settlement_candidate_runtime.challenge() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF session_user NOT IN('gs_test_settle_finance','gs_test_settle_ops') OR current_database()!~'^gramsetu_stock_test_[a-f0-9]{12}$' THEN RAISE EXCEPTION 'candidate denied' USING ERRCODE='42501';END IF;
 RETURN jsonb_build_object('source','904507184a9e7e62ed56741269e3828c036eaabf','db',current_database(),'lane',session_user,'xid',pg_current_xact_id()::text,'pid',pg_backend_pid());
END $$;
CREATE FUNCTION gs_settlement_candidate_runtime.apply_exact(p_packet uuid,p_order uuid,p_actor uuid,p_session text,p_op text,p_confirmed boolean,p_expiry bigint,p_mac text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE q gs_settlement_candidate_private.scope; p marketplace.city_commercial_settlement_review_packets; k bytea; base text; msg text; epoch bigint:=floor(extract(epoch from clock_timestamp())); result uuid;
BEGIN
 IF NOT coalesce((session_user='gs_test_settle_finance' AND p_op IN('LIST','PREPARE')) OR (session_user='gs_test_settle_ops' AND p_op IN('LIST','CONFIRM')),false) OR p_confirmed IS DISTINCT FROM true OR p_packet IS NULL OR p_order IS NULL OR p_actor IS NULL OR coalesce(p_session,'')!~'^[0-9a-f]{64}$' OR coalesce(p_mac,'')!~'^[0-9a-f]{64}$' OR p_expiry IS NULL OR p_expiry<=epoch OR p_expiry>epoch+20 OR current_database()!~'^gramsetu_stock_test_[a-f0-9]{12}$' OR gramsetu_actor_private.reviewed_actor_wiring() OR gramsetu_ops_private.reviewed_wiring() OR gramsetu_actor_private.live_core_cutover_enabled() THEN RAISE EXCEPTION 'candidate request denied' USING ERRCODE='42501';END IF;
 SELECT * INTO q FROM gs_settlement_candidate_private.scope WHERE packet=p_packet AND order_id=p_order FOR SHARE;
 IF NOT FOUND OR q.expires_epoch<=epoch OR p_expiry>q.expires_epoch OR EXISTS(SELECT 1 FROM gs_settlement_candidate_private.revocations WHERE packet=p_packet) OR gramsetu_test_private.synthetic_actor_current(p_actor) IS DISTINCT FROM true THEN RAISE EXCEPTION 'candidate admission denied' USING ERRCODE='42501';END IF;
 IF session_user='gs_test_settle_finance' THEN
  IF p_actor IS DISTINCT FROM q.finance_actor OR p_session IS DISTINCT FROM q.finance_session THEN RAISE EXCEPTION 'candidate actor denied' USING ERRCODE='42501';END IF;k:=q.finance_key;
 ELSE
  IF p_actor IS DISTINCT FROM q.ops_actor OR p_session IS DISTINCT FROM q.ops_session THEN RAISE EXCEPTION 'candidate actor denied' USING ERRCODE='42501';END IF;k:=q.ops_key;
 END IF;
 base:='GS-FINANCE-CANDIDATE-904-v1|'||current_database()||'|'||p_packet||'|'||p_order||'|'||q.finance_actor||'|'||q.ops_actor||'|'||q.finance_session||'|'||q.ops_session||'|'||encode(sha256(q.finance_key),'hex')||'|'||encode(sha256(q.ops_key),'hex')||'|'||q.expires_epoch;
 IF encode(gramsetu_actor_crypto.hmac(convert_to(base,'UTF8'),q.reviewer_key,'sha256'),'hex') IS DISTINCT FROM q.reviewer_mac OR encode(gramsetu_actor_crypto.hmac(convert_to(base,'UTF8'),q.approver_key,'sha256'),'hex') IS DISTINCT FROM q.approver_mac THEN RAISE EXCEPTION 'candidate dual approval denied' USING ERRCODE='42501';END IF;
 msg:=base||'|'||session_user||'|'||pg_current_xact_id()||'|'||pg_backend_pid()||'|'||p_actor||'|'||p_session||'|'||p_op||'|true|'||p_expiry;
 IF gramsetu_actor_crypto.digest(gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),k,'sha256'),'sha256') IS DISTINCT FROM gramsetu_actor_crypto.digest(decode(p_mac,'hex'),'sha256') THEN RAISE EXCEPTION 'candidate proof denied' USING ERRCODE='42501';END IF;
 SELECT * INTO p FROM marketplace.city_commercial_settlement_review_packets WHERE id=p_packet FOR UPDATE;
 IF NOT FOUND OR p.finance_actor IS DISTINCT FROM q.finance_actor OR p.ops_actor IS DISTINCT FROM q.ops_actor OR jsonb_array_length(p.lines)<>1 OR p.lines->0->>'orderId' IS DISTINCT FROM p_order::text OR NOT EXISTS(SELECT 1 FROM marketplace.commercial_merchant_accounts a WHERE a.id=p.merchant_account_id AND a.mode='test') OR EXISTS(SELECT 1 FROM marketplace.city_commercial_live_launch_releases WHERE mode='live') THEN RAISE EXCEPTION 'candidate packet denied' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM marketplace.orders WHERE id=p_order AND order_status='DELIVERED' FOR UPDATE;
 IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_checkout_orders WHERE order_id=p_order AND mode='test') OR NOT EXISTS(SELECT 1 FROM marketplace.payments WHERE order_id=p_order AND payment_status='CAPTURED') OR EXISTS(SELECT 1 FROM marketplace.returns WHERE order_id=p_order) OR EXISTS(SELECT 1 FROM marketplace.refunds r JOIN marketplace.payments m ON m.id=r.payment_id WHERE m.order_id=p_order) THEN RAISE EXCEPTION 'candidate completed nonrefunded order required' USING ERRCODE='42501';END IF;
 IF p_op='LIST' THEN RETURN gs_settlement_candidate_private.list_packet(p_actor,p_packet,'test',1); END IF;
 IF p_op='PREPARE' THEN result:=gs_settlement_candidate_private.prepare_packet(p_actor,p_packet,'test',true); ELSE result:=gs_settlement_candidate_private.confirm_packet(p_actor,p_packet,'test',true); END IF;
 RETURN to_jsonb(result);
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA gs_settlement_candidate_private,gs_settlement_candidate_runtime FROM PUBLIC,anonymous,authenticated,gs_test_settle_finance,gs_test_settle_ops;
GRANT USAGE ON SCHEMA gs_settlement_candidate_runtime TO gs_test_settle_finance,gs_test_settle_ops;
GRANT EXECUTE ON FUNCTION gs_settlement_candidate_runtime.challenge(),gs_settlement_candidate_runtime.apply_exact(uuid,uuid,uuid,text,text,boolean,bigint,text) TO gs_test_settle_finance,gs_test_settle_ops;
COMMIT;
