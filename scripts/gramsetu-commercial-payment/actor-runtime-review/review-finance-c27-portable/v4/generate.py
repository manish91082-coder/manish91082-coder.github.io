from pathlib import Path
import hashlib
p=Path('../gs-settlement-e11-e12-review/candidate-core.sql')
s=p.read_text()
a=s.index('CREATE FUNCTION gs_settlement_candidate_runtime.apply_exact(')
b=s.index('REVOKE ALL ON ALL FUNCTIONS IN SCHEMA',a)
f=s[a:b].replace('CREATE FUNCTION','CREATE OR REPLACE FUNCTION',1)
f=f.replace('DECLARE q gs_settlement_candidate_private.scope;', 'DECLARE replacement gs_settlement_candidate_private.recovery_session; recovery_base text; q gs_settlement_candidate_private.scope;')
# Select successor before old key acceptance; both revocation and recovery insertion serialize on original scope.
start=f.index(" IF session_user='gs_test_settle_finance' THEN")
end=f.index(" base:=",start)
f=f[:start]+''' SELECT * INTO replacement FROM gs_settlement_candidate_private.recovery_session WHERE packet=p_packet AND lane=session_user;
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
'''+f[end:]
marker=" msg:=base||"
f=f.replace(marker, """ IF replacement.packet IS NOT NULL THEN
  recovery_base:=base||'|RECOVERY-READ-ONLY-v1|'||session_user||'|'||p_actor||'|'||replacement.generation||'|'||encode(sha256(replacement.recovery_key),'hex')||'|'||replacement.expires_epoch;
  IF encode(gramsetu_actor_crypto.hmac(convert_to(recovery_base,'UTF8'),q.reviewer_key,'sha256'),'hex') IS DISTINCT FROM replacement.reviewer_mac OR encode(gramsetu_actor_crypto.hmac(convert_to(recovery_base,'UTF8'),q.approver_key,'sha256'),'hex') IS DISTINCT FROM replacement.approver_mac THEN RAISE EXCEPTION 'recovery dual approval denied' USING ERRCODE='42501';END IF;
  base:=recovery_base;
 END IF;
"""+marker)
pre="""-- Detached additive recovery review, no issuer or widened API.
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
"""
# Pin original function body before replace.
body=s[a:b].split('AS $$',1)[1].rsplit('$$;',1)[0]
pre+="DO $$BEGIN IF encode(sha256(convert_to((SELECT prosrc FROM pg_proc WHERE oid='gs_settlement_candidate_runtime.apply_exact(uuid,uuid,uuid,text,text,boolean,bigint,text)'::regprocedure),'UTF8')),'hex') <> '"+hashlib.sha256(body.encode()).hexdigest()+"' THEN RAISE EXCEPTION 'candidate body changed';END IF;END$$;\n"
Path('recovery.sql').write_text(pre+f+'COMMIT;\n')
