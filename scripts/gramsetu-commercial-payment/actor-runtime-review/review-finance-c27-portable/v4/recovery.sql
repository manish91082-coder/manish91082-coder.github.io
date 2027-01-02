-- Detached additive recovery review, no issuer or widened API.
BEGIN;
DO $$BEGIN IF current_database()!~'^gramsetu_stock_test_[a-f0-9]{12}$' OR gramsetu_actor_private.reviewed_actor_wiring() OR gramsetu_ops_private.reviewed_wiring() OR gramsetu_actor_private.live_core_cutover_enabled() THEN RAISE EXCEPTION 'closed synthetic database required';END IF;END$$;
CREATE TABLE gs_settlement_candidate_private.recovery_session(
 packet uuid NOT NULL REFERENCES gs_settlement_candidate_private.scope(packet),
 lane name NOT NULL CHECK(lane IN('gs_test_settle_finance','gs_test_settle_ops')),
 generation text NOT NULL CHECK(generation~'^[a-f0-9]{64}$'),
 recovery_key bytea NOT NULL CHECK(octet_length(recovery_key)=32),
 expires_epoch bigint NOT NULL,
 reviewer_mac text NOT NULL CHECK(reviewer_mac~'^[a-f0-9]{64}$'),
 approver_mac text NOT NULL CHECK(approver_mac~'^[a-f0-9]{64}$'),
 PRIMARY KEY(packet,lane)
);
ALTER TABLE gs_settlement_candidate_private.recovery_session ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON gs_settlement_candidate_private.recovery_session FROM PUBLIC,anonymous,authenticated,gs_test_settle_finance,gs_test_settle_ops;
CREATE TRIGGER immutable_recovery BEFORE UPDATE OR DELETE OR TRUNCATE ON gs_settlement_candidate_private.recovery_session FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();
CREATE FUNCTION gs_settlement_candidate_private.lock_recovery_session() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$DECLARE q gs_settlement_candidate_private.scope;BEGIN
 SELECT * INTO STRICT q FROM gs_settlement_candidate_private.scope WHERE packet=NEW.packet FOR UPDATE;
 IF NEW.generation IN(q.finance_session,q.ops_session) OR NEW.expires_epoch>q.expires_epoch OR NEW.expires_epoch<=floor(extract(epoch from clock_timestamp())) OR EXISTS(SELECT 1 FROM gs_settlement_candidate_private.revocations WHERE packet=NEW.packet) OR NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_settlement_review_packet_bindings WHERE packet_id=NEW.packet) THEN RAISE EXCEPTION 'recovery issuance denied' USING ERRCODE='42501';END IF;
 RETURN NEW;END$$;
REVOKE ALL ON FUNCTION gs_settlement_candidate_private.lock_recovery_session() FROM PUBLIC,anonymous,authenticated,gs_test_settle_finance,gs_test_settle_ops;
CREATE TRIGGER lock_recovery BEFORE INSERT ON gs_settlement_candidate_private.recovery_session FOR EACH ROW EXECUTE FUNCTION gs_settlement_candidate_private.lock_recovery_session();
DO $$BEGIN IF encode(sha256(convert_to((SELECT prosrc FROM pg_proc WHERE oid='gs_settlement_candidate_runtime.apply_exact(uuid,uuid,uuid,text,text,boolean,bigint,text)'::regprocedure),'UTF8')),'hex') <> 'b55fefd0390317b6d88d7d43687a54aa506d835885935ebd308227e75e966780' THEN RAISE EXCEPTION 'candidate body changed';END IF;END$$;
CREATE OR REPLACE FUNCTION gs_settlement_candidate_runtime.apply_exact(p_packet uuid,p_order uuid,p_actor uuid,p_session text,p_op text,p_confirmed boolean,p_expiry bigint,p_mac text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE replacement gs_settlement_candidate_private.recovery_session; recovery_base text; q gs_settlement_candidate_private.scope; p marketplace.city_commercial_settlement_review_packets; k bytea; base text; msg text; epoch bigint:=floor(extract(epoch from clock_timestamp())); result uuid;
BEGIN
 IF NOT coalesce((session_user='gs_test_settle_finance' AND p_op IN('LIST','PREPARE')) OR (session_user='gs_test_settle_ops' AND p_op IN('LIST','CONFIRM')),false) OR p_confirmed IS DISTINCT FROM true OR p_packet IS NULL OR p_order IS NULL OR p_actor IS NULL OR coalesce(p_session,'')!~'^[0-9a-f]{64}$' OR coalesce(p_mac,'')!~'^[0-9a-f]{64}$' OR p_expiry IS NULL OR p_expiry<=epoch OR p_expiry>epoch+20 OR current_database()!~'^gramsetu_stock_test_[a-f0-9]{12}$' OR gramsetu_actor_private.reviewed_actor_wiring() OR gramsetu_ops_private.reviewed_wiring() OR gramsetu_actor_private.live_core_cutover_enabled() THEN RAISE EXCEPTION 'candidate request denied' USING ERRCODE='42501';END IF;
 SELECT * INTO q FROM gs_settlement_candidate_private.scope WHERE packet=p_packet AND order_id=p_order FOR SHARE;
 IF NOT FOUND OR q.expires_epoch<=epoch OR p_expiry>q.expires_epoch OR EXISTS(SELECT 1 FROM gs_settlement_candidate_private.revocations WHERE packet=p_packet) OR gramsetu_test_private.synthetic_actor_current(p_actor) IS DISTINCT FROM true THEN RAISE EXCEPTION 'candidate admission denied' USING ERRCODE='42501';END IF;
 SELECT * INTO replacement FROM gs_settlement_candidate_private.recovery_session WHERE packet=p_packet AND lane=session_user;
 IF session_user='gs_test_settle_finance' THEN
  IF p_actor IS DISTINCT FROM q.finance_actor THEN RAISE EXCEPTION 'candidate actor denied' USING ERRCODE='42501';END IF;k:=q.finance_key;
 ELSE
  IF p_actor IS DISTINCT FROM q.ops_actor THEN RAISE EXCEPTION 'candidate actor denied' USING ERRCODE='42501';END IF;k:=q.ops_key;
 END IF;
 IF replacement.packet IS NULL THEN
  IF p_session IS DISTINCT FROM (CASE WHEN session_user='gs_test_settle_finance' THEN q.finance_session ELSE q.ops_session END) THEN RAISE EXCEPTION 'candidate actor denied' USING ERRCODE='42501';END IF;
 ELSE
  IF p_op<>'LIST' OR p_session IS DISTINCT FROM replacement.generation OR p_expiry>replacement.expires_epoch OR replacement.expires_epoch<=epoch OR replacement.recovery_key IN(q.finance_key,q.ops_key,q.reviewer_key,q.approver_key) THEN RAISE EXCEPTION 'recovery read only denied' USING ERRCODE='42501'; END IF;
  k:=replacement.recovery_key;
 END IF;
 base:='GS-FINANCE-CANDIDATE-904-v1|'||current_database()||'|'||p_packet||'|'||p_order||'|'||q.finance_actor||'|'||q.ops_actor||'|'||q.finance_session||'|'||q.ops_session||'|'||encode(sha256(q.finance_key),'hex')||'|'||encode(sha256(q.ops_key),'hex')||'|'||q.expires_epoch;
 IF encode(gramsetu_actor_crypto.hmac(convert_to(base,'UTF8'),q.reviewer_key,'sha256'),'hex') IS DISTINCT FROM q.reviewer_mac OR encode(gramsetu_actor_crypto.hmac(convert_to(base,'UTF8'),q.approver_key,'sha256'),'hex') IS DISTINCT FROM q.approver_mac THEN RAISE EXCEPTION 'candidate dual approval denied' USING ERRCODE='42501';END IF;
 IF replacement.packet IS NOT NULL THEN
  recovery_base:=base||'|RECOVERY-READ-ONLY-v1|'||session_user||'|'||p_actor||'|'||replacement.generation||'|'||encode(sha256(replacement.recovery_key),'hex')||'|'||replacement.expires_epoch;
  IF encode(gramsetu_actor_crypto.hmac(convert_to(recovery_base,'UTF8'),q.reviewer_key,'sha256'),'hex') IS DISTINCT FROM replacement.reviewer_mac OR encode(gramsetu_actor_crypto.hmac(convert_to(recovery_base,'UTF8'),q.approver_key,'sha256'),'hex') IS DISTINCT FROM replacement.approver_mac THEN RAISE EXCEPTION 'recovery dual approval denied' USING ERRCODE='42501';END IF;
  base:=recovery_base;
 END IF;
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
COMMIT;
