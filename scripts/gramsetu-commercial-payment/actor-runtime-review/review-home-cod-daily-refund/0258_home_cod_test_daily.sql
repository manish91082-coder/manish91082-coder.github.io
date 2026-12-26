-- Isolated TEST-only collector-day reconciliation and affected-lane freeze.
-- No real cash/bank/settlement, no role grant, no production activation.
BEGIN;
DO $$ BEGIN IF current_database() !~ '^gramsetu_stock_test_[a-f0-9]{12}$' THEN RAISE EXCEPTION 'home_cod_daily_test_only' USING ERRCODE='42501'; END IF; END $$;
CREATE TABLE marketplace.home_cod_test_daily_packets(
 id uuid PRIMARY KEY, cash_review_id uuid NOT NULL REFERENCES marketplace.city_commercial_cash_channel_reviews(id),
 finance_id uuid NOT NULL REFERENCES neon_auth."user"(id), tech_id uuid NOT NULL REFERENCES neon_auth."user"(id), ops_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 snapshot_sha256 text NOT NULL CHECK(snapshot_sha256~'^[a-f0-9]{64}$'), counted_minor bigint NOT NULL CHECK(counted_minor>=0),
 synthetic_bank_evidence_sha256 text NOT NULL CHECK(synthetic_bank_evidence_sha256~'^[a-f0-9]{64}$'), evidence_reference uuid NOT NULL UNIQUE,
 reviewed_at timestamptz NOT NULL DEFAULT clock_timestamp(), expires_at timestamptz NOT NULL,
 CHECK(finance_id<>tech_id AND finance_id<>ops_id AND tech_id<>ops_id),CHECK(isfinite(reviewed_at) AND isfinite(expires_at) AND reviewed_at<expires_at AND expires_at<=reviewed_at+interval '5 minutes')
);
CREATE TABLE marketplace.home_cod_test_daily_closes(
 cash_review_id uuid PRIMARY KEY REFERENCES marketplace.city_commercial_cash_channel_reviews(id),
 packet_id uuid NOT NULL UNIQUE REFERENCES marketplace.home_cod_test_daily_packets(id), request_id uuid NOT NULL UNIQUE,
 snapshot jsonb NOT NULL CHECK(jsonb_typeof(snapshot)='object'), counted_minor bigint NOT NULL CHECK(counted_minor>=0),
 result text NOT NULL CHECK(result IN('TEST_DAY_MATCHED_NOT_SETTLED','TEST_DAY_DISCREPANCY_OPEN')),
 closed_by uuid NOT NULL REFERENCES neon_auth."user"(id), closed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
-- Correct only a proven short deposit/count (no excess/missing/multiple
-- unmatched fields handled here). Immutable past receipt and cash observations
-- remain unchanged. This is synthetic evidence, not payment or refund.
CREATE TABLE marketplace.home_cod_test_daily_corrections(
 order_id uuid PRIMARY KEY REFERENCES marketplace.home_cod_test_finance_reviews(order_id),
 cash_review_id uuid NOT NULL REFERENCES marketplace.home_cod_test_daily_closes(cash_review_id),
 received_minor bigint NOT NULL CHECK(received_minor>0), counted_minor bigint NOT NULL CHECK(counted_minor>0),
 receiver_id uuid NOT NULL REFERENCES neon_auth."user"(id), finance_id uuid NOT NULL REFERENCES neon_auth."user"(id), ops_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 correction_evidence_sha256 text NOT NULL CHECK(correction_evidence_sha256~'^[a-f0-9]{64}$'), synthetic_bank_evidence_sha256 text NOT NULL CHECK(synthetic_bank_evidence_sha256~'^[a-f0-9]{64}$'),
 reference uuid NOT NULL UNIQUE, recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK(receiver_id<>finance_id AND receiver_id<>ops_id AND finance_id<>ops_id),CHECK(received_minor=counted_minor)
);
CREATE TABLE marketplace.home_cod_test_daily_retests(
 cash_review_id uuid PRIMARY KEY REFERENCES marketplace.home_cod_test_daily_closes(cash_review_id),
 finance_id uuid NOT NULL REFERENCES neon_auth."user"(id), tech_id uuid NOT NULL REFERENCES neon_auth."user"(id), ops_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 correction_bundle_sha256 text NOT NULL CHECK(correction_bundle_sha256~'^[a-f0-9]{64}$'), scoped_retest_sha256 text NOT NULL CHECK(scoped_retest_sha256~'^[a-f0-9]{64}$'),
 reference uuid NOT NULL UNIQUE, recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK(finance_id<>tech_id AND finance_id<>ops_id AND tech_id<>ops_id)
);
DO $$ DECLARE t text; BEGIN FOREACH t IN ARRAY ARRAY['home_cod_test_daily_packets','home_cod_test_daily_closes','home_cod_test_daily_corrections','home_cod_test_daily_retests'] LOOP
 EXECUTE format('ALTER TABLE marketplace.%I ENABLE ROW LEVEL SECURITY',t);EXECUTE format('ALTER TABLE marketplace.%I FORCE ROW LEVEL SECURITY',t);
 EXECUTE format('REVOKE ALL ON marketplace.%I FROM PUBLIC,anonymous,authenticated',t);
 EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.%I FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite()',t||'_immutable',t);
END LOOP;END $$;
CREATE FUNCTION marketplace.home_cod_test_lane_lock(p_review uuid) RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE c marketplace.city_commercial_cash_channel_reviews;
BEGIN
 SELECT * INTO c FROM marketplace.city_commercial_cash_channel_reviews WHERE id=p_review;
 IF c.id IS NULL OR c.mode<>'test' OR c.channel<>'HOME_COD' OR current_database()!~'^gramsetu_stock_test_[a-f0-9]{12}$' THEN RAISE EXCEPTION 'home_cod_daily_closed' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('gs-home-cod-lane:'||c.cash_collecting_org_id||':'||c.reconciliation_location_id||':'||c.pincode,0));
END $$;
CREATE FUNCTION marketplace.home_cod_test_lane_review_current(p_review uuid) RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE c marketplace.city_commercial_cash_channel_reviews;
BEGIN
 PERFORM marketplace.home_cod_test_lane_lock(p_review);
 SELECT * INTO c FROM marketplace.city_commercial_cash_channel_reviews WHERE id=p_review;
 -- A retest packet is evidence only; it does not erase the historical
 -- discrepancy or automatically reopen a lane. Future signed release
 -- authorization must be a separate independently reviewed gate.
 RETURN NOT EXISTS(
  SELECT 1 FROM marketplace.home_cod_test_finance_reviews f JOIN marketplace.home_cod_test_intent_reviews i ON i.order_id=f.order_id JOIN marketplace.city_commercial_cash_channel_reviews r ON r.id=i.cash_review_id
  WHERE f.result='TEST_DISCREPANCY_OPEN' AND (r.cash_collecting_org_id,r.reconciliation_location_id,r.pincode)=(c.cash_collecting_org_id,c.reconciliation_location_id,c.pincode))
 AND NOT EXISTS(
  SELECT 1 FROM marketplace.home_cod_test_daily_closes d JOIN marketplace.city_commercial_cash_channel_reviews r ON r.id=d.cash_review_id
  WHERE d.result='TEST_DAY_DISCREPANCY_OPEN' AND (r.cash_collecting_org_id,r.reconciliation_location_id,r.pincode)=(c.cash_collecting_org_id,c.reconciliation_location_id,c.pincode));
END $$;
CREATE FUNCTION marketplace.guard_home_cod_test_lane_review() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
BEGIN IF NOT marketplace.home_cod_test_lane_review_current(NEW.cash_review_id) THEN RAISE EXCEPTION 'home_cod_test_affected_lane_frozen' USING ERRCODE='55000'; END IF; RETURN NEW; END $$;
CREATE TRIGGER home_cod_test_affected_lane_guard BEFORE INSERT ON marketplace.home_cod_test_intent_reviews FOR EACH ROW EXECUTE FUNCTION marketplace.guard_home_cod_test_lane_review();
CREATE FUNCTION marketplace.lock_home_cod_daily_finance_entry() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
BEGIN PERFORM marketplace.home_cod_test_lane_lock((SELECT cash_review_id FROM marketplace.home_cod_test_intent_reviews WHERE order_id=NEW.order_id)); RETURN NEW; END $$;
CREATE TRIGGER home_cod_test_finance_lane_lock BEFORE INSERT ON marketplace.home_cod_test_finance_reviews FOR EACH ROW EXECUTE FUNCTION marketplace.lock_home_cod_daily_finance_entry();
CREATE FUNCTION marketplace.home_cod_test_daily_snapshot(p_review uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
 WITH x AS (SELECT i.order_id,i.amount_minor AS expected,o.order_status,
   r.amount_minor AS receipt,e.amount_minor AS collected,d.amount_minor AS deposited,n.amount_minor AS counted,f.result AS finance,
   (o.order_status='DELIVERED' AND r.amount_minor=i.amount_minor AND e.amount_minor=i.amount_minor AND d.amount_minor IS NOT NULL AND n.amount_minor IS NOT NULL AND f.result IS NOT NULL) AS complete
  FROM marketplace.home_cod_test_intent_reviews i JOIN marketplace.orders o ON o.id=i.order_id
  LEFT JOIN marketplace.home_cod_test_customer_receipts r ON r.order_id=i.order_id
  LEFT JOIN marketplace.home_cod_test_action_events e ON e.order_id=i.order_id AND e.operation='COLLECT_HANDOVER'
  LEFT JOIN marketplace.home_cod_test_action_events d ON d.order_id=i.order_id AND d.operation='DEPOSIT'
  LEFT JOIN marketplace.home_cod_test_action_events n ON n.order_id=i.order_id AND n.operation='COUNT'
  LEFT JOIN marketplace.home_cod_test_finance_reviews f ON f.order_id=i.order_id
  WHERE i.cash_review_id=p_review)
 SELECT jsonb_build_object('orders',count(*),'expected_minor',coalesce(sum(expected),0),'receipt_minor',coalesce(sum(receipt),0),'collected_minor',coalesce(sum(collected),0),'deposited_minor',coalesce(sum(deposited),0),'counted_minor',coalesce(sum(counted),0),
  'complete_count',count(*) FILTER(WHERE complete IS TRUE),'discrepant_count',count(*) FILTER(WHERE complete IS NOT TRUE OR finance IS DISTINCT FROM 'TEST_MATCHED_NOT_SETTLED' OR collected IS DISTINCT FROM deposited OR deposited IS DISTINCT FROM counted),
  'order_bundle_sha256',encode(sha256(convert_to(coalesce(jsonb_agg(to_jsonb(x) ORDER BY order_id),'[]'::jsonb)::text,'UTF8')),'hex')) FROM x
$$;
CREATE FUNCTION marketplace.close_home_cod_test_day(p_packet uuid,p_request uuid,p_build text,p_confirmed boolean) RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE u uuid:=marketplace.current_auth_user_id(); p marketplace.home_cod_test_daily_packets;c marketplace.city_commercial_cash_channel_reviews;old marketplace.home_cod_test_daily_closes;s jsonb;result text;
BEGIN
 IF current_database()!~'^gramsetu_stock_test_[a-f0-9]{12}$' OR u IS NULL OR p_packet IS NULL OR p_request IS NULL OR p_confirmed IS DISTINCT FROM true OR current_setting('transaction_isolation')<>'read committed' THEN RAISE EXCEPTION 'home_cod_daily_closed' USING ERRCODE='42501'; END IF;
 SELECT * INTO p FROM marketplace.home_cod_test_daily_packets WHERE id=p_packet FOR SHARE;
 SELECT * INTO c FROM marketplace.city_commercial_cash_channel_reviews WHERE id=p.cash_review_id FOR UPDATE;
 IF p.id IS NULL OR c.id IS NULL OR p.finance_id<>u OR c.finance_reviewer_id<>u OR c.tech_reviewer_id<>p.tech_id OR c.ops_approver_id<>p.ops_id OR c.mode<>'test' OR c.channel<>'HOME_COD' OR c.build_sha IS DISTINCT FROM p_build OR c.shift_closes_at>clock_timestamp() OR c.valid_until<=clock_timestamp() OR p.reviewed_at<c.shift_closes_at OR p.reviewed_at>clock_timestamp() OR p.expires_at<=clock_timestamp()
 OR EXISTS(SELECT 1 FROM marketplace.city_commercial_cash_channel_revocations WHERE review_id=c.id)
 OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=u AND platform_role='FINANCE' AND revoked_at IS NULL)
 OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=p.tech_id AND platform_role='SUPER_ADMIN' AND revoked_at IS NULL)
 OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=p.ops_id AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL) THEN RAISE EXCEPTION 'home_cod_daily_closed' USING ERRCODE='42501'; END IF;
 PERFORM marketplace.home_cod_test_lane_lock(c.id);
 s:=marketplace.home_cod_test_daily_snapshot(c.id);
 IF (s->>'orders')::int=0 OR encode(sha256(convert_to(s::text,'UTF8')),'hex')<>p.snapshot_sha256 THEN RAISE EXCEPTION 'home_cod_daily_snapshot_changed' USING ERRCODE='55000'; END IF;
 SELECT * INTO old FROM marketplace.home_cod_test_daily_closes WHERE cash_review_id=c.id;
 IF FOUND THEN IF (old.packet_id,old.request_id,old.closed_by,old.snapshot,old.counted_minor) IS DISTINCT FROM(p.id,p_request,u,s,p.counted_minor) THEN RAISE EXCEPTION 'home_cod_daily_conflict' USING ERRCODE='22023'; END IF;RETURN jsonb_build_object('status',old.result,'test_only',true,'settled',false); END IF;
 result:=CASE WHEN (s->>'discrepant_count')::integer=0 AND (s->>'expected_minor')::bigint=(s->>'collected_minor')::bigint AND (s->>'collected_minor')::bigint=(s->>'deposited_minor')::bigint AND (s->>'deposited_minor')::bigint=p.counted_minor AND p.counted_minor=(s->>'counted_minor')::bigint THEN 'TEST_DAY_MATCHED_NOT_SETTLED' ELSE 'TEST_DAY_DISCREPANCY_OPEN' END;
 INSERT INTO marketplace.home_cod_test_daily_closes(cash_review_id,packet_id,request_id,snapshot,counted_minor,result,closed_by) VALUES(c.id,p.id,p_request,s,p.counted_minor,result,u);
 RETURN jsonb_build_object('status',result,'test_only',true,'settled',false);
END $$;
-- Narrow append-only correction and retest evidence: no actual cash movement
-- or automatic lane reopening. Current function is owner-private, no grants.
CREATE FUNCTION marketplace.review_home_cod_test_daily_recovery(p_review uuid,p_build text) RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE c marketplace.city_commercial_cash_channel_reviews; d marketplace.home_cod_test_daily_closes; r marketplace.home_cod_test_daily_retests; h text; remaining integer;
BEGIN
 IF current_database()!~'^gramsetu_stock_test_[a-f0-9]{12}$' THEN RAISE EXCEPTION 'home_cod_daily_closed' USING ERRCODE='42501'; END IF;
 SELECT * INTO c FROM marketplace.city_commercial_cash_channel_reviews WHERE id=p_review;
 SELECT * INTO d FROM marketplace.home_cod_test_daily_closes WHERE cash_review_id=p_review;
 IF c.id IS NULL OR d.cash_review_id IS NULL OR d.result<>'TEST_DAY_DISCREPANCY_OPEN' OR c.build_sha IS DISTINCT FROM p_build OR marketplace.current_auth_user_id() IS DISTINCT FROM c.finance_reviewer_id OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=c.finance_reviewer_id AND platform_role='FINANCE' AND revoked_at IS NULL) THEN RAISE EXCEPTION 'home_cod_daily_closed' USING ERRCODE='42501'; END IF;
 PERFORM marketplace.home_cod_test_lane_lock(c.id);
 IF (d.snapshot->>'orders')::int<>(d.snapshot->>'complete_count')::int THEN RETURN jsonb_build_object('status','TEST_RECOVERY_INCOMPLETE','reopen_allowed',false); END IF;
 SELECT count(*) INTO remaining FROM marketplace.home_cod_test_finance_reviews f JOIN marketplace.home_cod_test_intent_reviews i ON i.order_id=f.order_id
 LEFT JOIN marketplace.home_cod_test_daily_corrections x ON x.order_id=f.order_id AND x.cash_review_id=c.id
 WHERE i.cash_review_id=c.id AND f.result='TEST_DISCREPANCY_OPEN' AND (x.order_id IS NULL OR f.expected_minor<>f.collected_minor OR f.deposited_minor<>f.counted_minor OR f.deposited_minor>=f.expected_minor OR x.received_minor<>f.expected_minor-f.deposited_minor OR x.finance_id<>c.finance_reviewer_id OR x.ops_id<>c.ops_approver_id OR NOT EXISTS(SELECT 1 FROM marketplace.organisation_members m WHERE id=c.cash_receiver_member_id AND user_id=x.receiver_id AND membership_status='ACTIVE'));
 IF remaining>0 THEN RETURN jsonb_build_object('status','TEST_RECOVERY_INCOMPLETE','reopen_allowed',false); END IF;
 SELECT encode(sha256(convert_to(coalesce(jsonb_agg(to_jsonb(x) ORDER BY order_id),'[]'::jsonb)::text,'UTF8')),'hex') INTO h FROM marketplace.home_cod_test_daily_corrections x WHERE x.cash_review_id=c.id;
 SELECT * INTO r FROM marketplace.home_cod_test_daily_retests WHERE cash_review_id=c.id;
 IF r.cash_review_id IS NULL OR r.correction_bundle_sha256<>h OR r.finance_id<>c.finance_reviewer_id OR r.tech_id<>c.tech_reviewer_id OR r.ops_id<>c.ops_approver_id OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=r.tech_id AND platform_role='SUPER_ADMIN' AND revoked_at IS NULL) OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=r.ops_id AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL) THEN RETURN jsonb_build_object('status','TEST_RETEST_REQUIRED','reopen_allowed',false); END IF;
 RETURN jsonb_build_object('status','TEST_CORRECTION_RETEST_EVIDENCE_ONLY','reopen_allowed',false);
END $$;
REVOKE ALL ON FUNCTION marketplace.home_cod_test_lane_lock(uuid),marketplace.home_cod_test_lane_review_current(uuid),marketplace.guard_home_cod_test_lane_review(),marketplace.lock_home_cod_daily_finance_entry(),marketplace.home_cod_test_daily_snapshot(uuid),marketplace.close_home_cod_test_day(uuid,uuid,text,boolean),marketplace.review_home_cod_test_daily_recovery(uuid,text) FROM PUBLIC,anonymous,authenticated;
COMMIT;
