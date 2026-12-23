-- 0170: private reviewed evidence intake is not a file upload, provider API, or bank confirmation.
BEGIN;
CREATE TABLE marketplace.city_commercial_settlement_review_packets(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 merchant_account_id uuid NOT NULL REFERENCES marketplace.commercial_merchant_accounts(id),
 provider_settlement_ref text NOT NULL CHECK(provider_settlement_ref~'^setl_[A-Za-z0-9]{1,100}$'),
 bank_account_sha text NOT NULL CHECK(bank_account_sha~'^[a-f0-9]{64}$'),
 provider_report_sha text NOT NULL CHECK(provider_report_sha~'^[a-f0-9]{64}$'),
 bank_statement_sha text NOT NULL CHECK(bank_statement_sha~'^[a-f0-9]{64}$'),
 bank_line_sha text NOT NULL CHECK(bank_line_sha~'^[a-f0-9]{64}$'),
 provider_utr_sha text NOT NULL CHECK(provider_utr_sha~'^[a-f0-9]{64}$'),
 bank_utr_sha text NOT NULL CHECK(bank_utr_sha=provider_utr_sha),
 net_minor bigint NOT NULL CHECK(net_minor>0),
 bank_credit_minor bigint NOT NULL CHECK(bank_credit_minor=net_minor),
 period_closed_at timestamptz NOT NULL CHECK(isfinite(period_closed_at)),
 bank_credit_at timestamptz NOT NULL CHECK(isfinite(bank_credit_at) AND bank_credit_at>=period_closed_at),
 lines jsonb NOT NULL CHECK(jsonb_typeof(lines)='array' AND jsonb_array_length(lines) BETWEEN 1 AND 100 AND octet_length(lines::text)<=65536),
 finance_actor uuid NOT NULL REFERENCES neon_auth."user"(id),
 ops_actor uuid NOT NULL REFERENCES neon_auth."user"(id),
 private_evidence_reference uuid NOT NULL UNIQUE,
 evidence_sha text NOT NULL CHECK(evidence_sha~'^[a-f0-9]{64}$'),
 reviewed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 valid_until timestamptz NOT NULL CHECK(isfinite(valid_until)),
 CHECK(finance_actor<>ops_actor AND valid_until>reviewed_at AND valid_until<=reviewed_at+interval '1 day' AND bank_credit_at<=reviewed_at)
);
CREATE TABLE marketplace.city_commercial_settlement_review_packet_bindings(
 packet_id uuid PRIMARY KEY REFERENCES marketplace.city_commercial_settlement_review_packets(id),
 batch_id uuid NOT NULL UNIQUE REFERENCES marketplace.city_commercial_settlement_batches(id)
);
CREATE TABLE marketplace.city_commercial_settlement_ops_review_packets(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 batch_id uuid NOT NULL UNIQUE REFERENCES marketplace.city_commercial_settlement_review_packet_bindings(batch_id),
 ops_actor uuid NOT NULL REFERENCES neon_auth."user"(id),
 private_evidence_reference uuid NOT NULL UNIQUE,
 independent_evidence_sha text NOT NULL CHECK(independent_evidence_sha~'^[a-f0-9]{64}$'),
 reviewed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 valid_until timestamptz NOT NULL CHECK(isfinite(valid_until)),
 CHECK(valid_until>reviewed_at AND valid_until<=reviewed_at+interval '1 day')
);
CREATE TABLE marketplace.city_commercial_settlement_review_packet_revocations(
 packet_id uuid PRIMARY KEY REFERENCES marketplace.city_commercial_settlement_review_packets(id),
 evidence_sha text NOT NULL CHECK(evidence_sha~'^[a-f0-9]{64}$'),
 revoked_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
DO $$ DECLARE n text;BEGIN
 FOREACH n IN ARRAY ARRAY['city_commercial_settlement_review_packets','city_commercial_settlement_review_packet_bindings','city_commercial_settlement_ops_review_packets','city_commercial_settlement_review_packet_revocations'] LOOP
 EXECUTE format('ALTER TABLE marketplace.%I ENABLE ROW LEVEL SECURITY',n);
 EXECUTE format('REVOKE ALL ON marketplace.%I FROM PUBLIC,anonymous,authenticated',n);
 EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.%I FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_checkout_rewrite()',n||'_immutable',n);
 END LOOP;
END $$;

-- Writers are deliberately not provisioned. Trusted private evidence-review
-- ingestion must independently verify source account and original files before
-- writing either packet. A valid SHA is an integrity binding, not verification.
CREATE FUNCTION marketplace.lock_city_commercial_settlement_review_actor(p_packet uuid,p_actor uuid,p_role text)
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
   OR NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_checkout_orders c JOIN marketplace.city_commercial_settlement_contracts ct ON ct.offer_scope_id=c.offer_scope_id
     WHERE c.order_id=(line->>'orderId')::uuid AND ct.merchant_account_id=packet.merchant_account_id AND ct.bank_account_binding_sha256=packet.bank_account_sha)
   THEN RETURN false; END IF;
 END LOOP;
 RETURN true;
EXCEPTION WHEN invalid_text_representation THEN RETURN false;
END $$;

-- Revocation must serialize with the payment review wrapper before commit.
CREATE FUNCTION marketplace.lock_city_commercial_settlement_packet_revocation() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,marketplace AS $$
BEGIN
 PERFORM 1 FROM marketplace.city_commercial_settlement_review_packets WHERE id=NEW.packet_id FOR UPDATE;
 RETURN NEW;
END $$;
CREATE TRIGGER city_commercial_settlement_packet_revocation_lock BEFORE INSERT ON marketplace.city_commercial_settlement_review_packet_revocations
 FOR EACH ROW EXECUTE FUNCTION marketplace.lock_city_commercial_settlement_packet_revocation();

CREATE FUNCTION marketplace.prepare_my_city_commercial_settlement_packet(p_packet_id uuid,p_mode text,p_confirmed boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor uuid:=marketplace.current_auth_user_id();p marketplace.city_commercial_settlement_review_packets;batch uuid;
BEGIN
 IF p_mode IS NULL OR p_mode NOT IN('test','live') OR p_confirmed IS DISTINCT FROM true OR NOT marketplace.lock_city_commercial_settlement_review_actor(p_packet_id,actor,'FINANCE')
 THEN RAISE EXCEPTION 'settlement_review_packet_denied' USING ERRCODE='42501';END IF;
 SELECT * INTO STRICT p FROM marketplace.city_commercial_settlement_review_packets WHERE id=p_packet_id FOR UPDATE;
 IF NOT EXISTS(SELECT 1 FROM marketplace.commercial_merchant_accounts WHERE id=p.merchant_account_id AND mode=p_mode) THEN RAISE EXCEPTION 'settlement_review_mode_denied' USING ERRCODE='42501';END IF;
 SELECT batch_id INTO batch FROM marketplace.city_commercial_settlement_review_packet_bindings WHERE packet_id=p.id;
 IF FOUND THEN RETURN batch;END IF;
 IF p.valid_until<=clock_timestamp() THEN RAISE EXCEPTION 'settlement_review_packet_expired' USING ERRCODE='55000';END IF;
 batch:=marketplace.prepare_city_commercial_settlement(p.id,p.merchant_account_id,p.provider_settlement_ref,p.bank_account_sha,p.provider_report_sha,p.bank_statement_sha,p.bank_line_sha,p.provider_utr_sha,p.bank_utr_sha,p.net_minor,p.bank_credit_minor,p.period_closed_at,p.bank_credit_at,p.lines,p.evidence_sha,true);
 INSERT INTO marketplace.city_commercial_settlement_review_packet_bindings(packet_id,batch_id) VALUES(p.id,batch);
 RETURN batch;
END $$;

CREATE FUNCTION marketplace.confirm_my_city_commercial_settlement_packet(p_packet_id uuid,p_mode text,p_confirmed boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor uuid:=marketplace.current_auth_user_id();p marketplace.city_commercial_settlement_review_packets;r marketplace.city_commercial_settlement_ops_review_packets;batch uuid;result uuid;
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
 result:=marketplace.confirm_city_commercial_settlement(batch,r.independent_evidence_sha,true);RETURN result;
END $$;

CREATE FUNCTION marketplace.list_my_city_commercial_settlement_packets(p_mode text,p_limit integer DEFAULT 30)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor uuid:=marketplace.current_auth_user_id();p marketplace.city_commercial_settlement_review_packets;result jsonb:='[]';b uuid;r marketplace.city_commercial_settlement_ops_review_packets;role_name text;state text;payload jsonb;
BEGIN
 IF actor IS NULL OR p_mode IS NULL OR p_mode NOT IN('test','live') OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=actor AND platform_role IN('FINANCE','OPERATIONS_ADMIN') AND revoked_at IS NULL)
 THEN RAISE EXCEPTION 'settlement_review_packet_denied' USING ERRCODE='42501';END IF;
 FOR p IN SELECT * FROM marketplace.city_commercial_settlement_review_packets WHERE actor IN(finance_actor,ops_actor) AND merchant_account_id IN(SELECT id FROM marketplace.commercial_merchant_accounts WHERE mode=p_mode) ORDER BY reviewed_at DESC LIMIT p_limit LOOP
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
  payload:=CASE WHEN b IS NOT NULL THEN marketplace.read_city_commercial_settlement_batch(b)-ARRAY['providerReportSha256','bankStatementSha256','bankStatementLineSha256','utrBindingSha256'] ELSE NULL END;
  result:=result||jsonb_build_array(jsonb_build_object('packetId',p.id,'role',role_name,'state',state,'batchId',b,'statementReference',p.provider_settlement_ref,'orderCount',jsonb_array_length(p.lines),'netMinor',p.net_minor,'currency','INR','periodClosedAt',p.period_closed_at,'bankCreditAt',p.bank_credit_at,'evidenceReviewedAt',p.reviewed_at,'validUntil',p.valid_until,'bankCreditMinor',p.bank_credit_minor,'payoutStatus','NOT_PAID_BY_THIS_SYSTEM','batch',payload));
 END LOOP;
 RETURN jsonb_build_object('mode',p_mode,'actorId',actor,'rows',result);
END $$;

REVOKE ALL ON FUNCTION marketplace.lock_city_commercial_settlement_review_actor(uuid,uuid,text),marketplace.lock_city_commercial_settlement_packet_revocation(),marketplace.prepare_my_city_commercial_settlement_packet(uuid,text,boolean),marketplace.confirm_my_city_commercial_settlement_packet(uuid,text,boolean),marketplace.list_my_city_commercial_settlement_packets(text,integer),marketplace.prepare_city_commercial_settlement(uuid,uuid,text,text,text,text,text,text,text,bigint,bigint,timestamptz,timestamptz,jsonb,text,boolean),marketplace.confirm_city_commercial_settlement(uuid,text,boolean),marketplace.read_city_commercial_settlement_batch(uuid) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.prepare_my_city_commercial_settlement_packet(uuid,text,boolean),marketplace.confirm_my_city_commercial_settlement_packet(uuid,text,boolean),marketplace.list_my_city_commercial_settlement_packets(text,integer) TO authenticated;
COMMIT;
