-- Review-only isolated provider TEST claim store. Never apply to marketplace/production.
-- NOLOGIN roles; no runtime login or native provider permission is created here.
BEGIN;
CREATE ROLE gs_provider_only_test_owner NOLOGIN;
CREATE ROLE gs_provider_only_test_runner NOLOGIN;
CREATE SCHEMA gs_provider_only_test AUTHORIZATION gs_provider_only_test_owner;
REVOKE ALL ON SCHEMA gs_provider_only_test FROM PUBLIC;
SET LOCAL ROLE gs_provider_only_test_owner;
CREATE DOMAIN gs_provider_only_test.hex64 AS text CHECK(VALUE ~ '^[a-f0-9]{64}$');
CREATE TABLE gs_provider_only_test.approved_runs (
 run_sha gs_provider_only_test.hex64 PRIMARY KEY,
 source_sha text NOT NULL CHECK(source_sha ~ '^[a-f0-9]{40}$'),
 archive_sha gs_provider_only_test.hex64 NOT NULL,
 project_id text NOT NULL CHECK(project_id='prj_SYNTHETICCLAIM'),
 deployment_id text NOT NULL CHECK(deployment_id ~ '^dpl_[A-Za-z0-9]{1,100}$'),
 account_binding_sha gs_provider_only_test.hex64 NOT NULL,
 receipt text NOT NULL UNIQUE CHECK(receipt ~ '^gsqa_[a-f0-9]{32}$'),
 amount_minor integer NOT NULL CHECK(amount_minor=100),
 currency text NOT NULL CHECK(currency='INR'),
 scope_sha gs_provider_only_test.hex64 NOT NULL,
 nonce_sha gs_provider_only_test.hex64 NOT NULL UNIQUE,
 reviewer_evidence_sha gs_provider_only_test.hex64 NOT NULL,
 observer_evidence_sha gs_provider_only_test.hex64 NOT NULL,
 highwater_evidence_sha gs_provider_only_test.hex64 NOT NULL,
 claim_sha gs_provider_only_test.hex64 NOT NULL UNIQUE,
 issued_at timestamptz NOT NULL,
 expires_at timestamptz NOT NULL CHECK(expires_at>issued_at AND expires_at<=issued_at+interval '5 minutes'),
 UNIQUE(run_sha,receipt,claim_sha)
);
CREATE TABLE gs_provider_only_test.revocations(run_sha gs_provider_only_test.hex64 PRIMARY KEY REFERENCES gs_provider_only_test.approved_runs(run_sha),review_sha gs_provider_only_test.hex64 NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp());
CREATE TABLE gs_provider_only_test.claims(run_sha gs_provider_only_test.hex64 PRIMARY KEY,receipt text NOT NULL UNIQUE,claim_sha gs_provider_only_test.hex64 NOT NULL UNIQUE,claimed_at timestamptz NOT NULL DEFAULT clock_timestamp(),FOREIGN KEY(run_sha,receipt,claim_sha) REFERENCES gs_provider_only_test.approved_runs(run_sha,receipt,claim_sha),UNIQUE(run_sha,claim_sha));
CREATE TABLE gs_provider_only_test.outcomes(run_sha gs_provider_only_test.hex64 PRIMARY KEY,claim_sha gs_provider_only_test.hex64 NOT NULL,kind text NOT NULL CHECK(kind IN ('KNOWN','AMBIGUOUS')),provider_order_id text UNIQUE CHECK(provider_order_id IS NULL OR provider_order_id ~ '^order_[A-Za-z0-9]{1,100}$'),evidence_sha gs_provider_only_test.hex64 NOT NULL,recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),FOREIGN KEY(run_sha,claim_sha) REFERENCES gs_provider_only_test.claims(run_sha,claim_sha),CHECK((kind='KNOWN' AND provider_order_id IS NOT NULL) OR (kind='AMBIGUOUS' AND provider_order_id IS NULL)));
CREATE FUNCTION gs_provider_only_test.claim_once(p_run text,p_scope text,p_nonce text,p_observer text,p_highwater text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,gs_provider_only_test AS $$
DECLARE a gs_provider_only_test.approved_runs%ROWTYPE; n integer;
BEGIN
 SELECT * INTO a FROM gs_provider_only_test.approved_runs WHERE run_sha=p_run FOR UPDATE;
 IF NOT FOUND OR p_scope IS DISTINCT FROM a.scope_sha OR p_nonce IS DISTINCT FROM a.nonce_sha OR p_observer IS DISTINCT FROM a.observer_evidence_sha OR p_highwater IS DISTINCT FROM a.highwater_evidence_sha OR clock_timestamp()<a.issued_at OR clock_timestamp()>=a.expires_at OR EXISTS(SELECT 1 FROM gs_provider_only_test.revocations WHERE run_sha=a.run_sha) THEN RETURN jsonb_build_object('status','CLOSED','mayDispatch',false); END IF;
 INSERT INTO gs_provider_only_test.claims(run_sha,receipt,claim_sha) VALUES(a.run_sha,a.receipt,a.claim_sha) ON CONFLICT DO NOTHING;
 GET DIAGNOSTICS n=ROW_COUNT;
 IF n<>1 THEN RETURN jsonb_build_object('status','READBACK_ONLY','mayDispatch',false); END IF;
 -- Client must observe successful COMMIT before mayDispatch=true can be used. Lost/ambiguous COMMIT means never dispatch.
 RETURN jsonb_build_object('status','CLAIMED_UNKNOWN','mayDispatch',true,'claimSha256',a.claim_sha);
END;$$;
CREATE FUNCTION gs_provider_only_test.record_outcome(p_run text,p_claim text,p_kind text,p_order text,p_evidence text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,gs_provider_only_test AS $$
DECLARE n integer;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM gs_provider_only_test.claims WHERE run_sha=p_run AND claim_sha=p_claim) OR p_evidence IS NULL OR p_evidence !~ '^[a-f0-9]{64}$' OR NOT ((p_kind='KNOWN' AND p_order ~ '^order_[A-Za-z0-9]{1,100}$') OR (p_kind='AMBIGUOUS' AND p_order IS NULL)) THEN RETURN false; END IF;
 INSERT INTO gs_provider_only_test.outcomes(run_sha,claim_sha,kind,provider_order_id,evidence_sha) VALUES(p_run,p_claim,p_kind,p_order,p_evidence) ON CONFLICT DO NOTHING;
 GET DIAGNOSTICS n=ROW_COUNT; RETURN n=1;
EXCEPTION WHEN check_violation OR not_null_violation THEN RETURN false;
END;$$;
REVOKE ALL ON ALL TABLES IN SCHEMA gs_provider_only_test FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA gs_provider_only_test FROM PUBLIC;
RESET ROLE;
GRANT USAGE ON SCHEMA gs_provider_only_test TO gs_provider_only_test_runner;
GRANT EXECUTE ON FUNCTION gs_provider_only_test.claim_once(text,text,text,text,text),gs_provider_only_test.record_outcome(text,text,text,text,text) TO gs_provider_only_test_runner;
COMMIT;
