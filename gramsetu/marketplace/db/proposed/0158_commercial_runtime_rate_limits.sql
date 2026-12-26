-- 0158 durable security budgets, private and fail closed (no policy rows).
BEGIN;
CREATE SCHEMA gramsetu_runtime_security;
REVOKE ALL ON SCHEMA gramsetu_runtime_security FROM PUBLIC,anonymous,authenticated;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='gramsetu_commercial_rate_runtime') THEN RAISE EXCEPTION 'preexisting_rate_runtime_role_requires_review'; END IF;
 CREATE ROLE gramsetu_commercial_rate_runtime NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
END $$;
CREATE TABLE gramsetu_runtime_security.budgets(
 scope text PRIMARY KEY CHECK(scope IN('buyer_auth','buyer_payment','webhook_ingress','webhook_verified','auth_signin_global','auth_signin_subject','auth_otp_global','auth_otp_subject','auth_session_global','auth_logout_global')),
 requests_per_minute integer NOT NULL CHECK(requests_per_minute BETWEEN 1 AND 100000),
 enabled boolean NOT NULL DEFAULT false,
 reviewed_evidence_sha256 text NOT NULL CHECK(reviewed_evidence_sha256~'^[0-9a-f]{64}$')
);
CREATE TABLE gramsetu_runtime_security.windows(
 scope text NOT NULL REFERENCES gramsetu_runtime_security.budgets(scope),
 subject_hash text NOT NULL CHECK(subject_hash='shared' OR subject_hash~'^[0-9a-f]{64}$'),
 window_start timestamptz NOT NULL CHECK(isfinite(window_start)),
 used integer NOT NULL CHECK(used BETWEEN 1 AND 100000),
 PRIMARY KEY(scope,subject_hash,window_start)
);
CREATE INDEX gramsetu_rate_windows_cleanup ON gramsetu_runtime_security.windows(window_start);
ALTER TABLE gramsetu_runtime_security.budgets ENABLE ROW LEVEL SECURITY;
ALTER TABLE gramsetu_runtime_security.windows ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA gramsetu_runtime_security FROM PUBLIC,anonymous,authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA gramsetu_runtime_security REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
CREATE FUNCTION gramsetu_runtime_security.consume(p_scope text,p_subject_hash text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE b gramsetu_runtime_security.budgets; w timestamptz:=date_trunc('minute',clock_timestamp(),'UTC'); n integer;
BEGIN
 IF p_scope IS NULL OR p_subject_hash IS NULL OR
  (p_scope IN ('buyer_auth','webhook_ingress','auth_signin_global','auth_otp_global','auth_session_global','auth_logout_global') AND p_subject_hash<>'shared') OR
  (p_scope IN ('buyer_payment','webhook_verified','auth_signin_subject','auth_otp_subject') AND p_subject_hash!~'^[0-9a-f]{64}$')
 THEN RETURN false; END IF;
 SELECT * INTO b FROM gramsetu_runtime_security.budgets WHERE scope=p_scope FOR SHARE;
 IF NOT FOUND OR NOT b.enabled THEN RETURN false; END IF;
 INSERT INTO gramsetu_runtime_security.windows(scope,subject_hash,window_start,used) VALUES(p_scope,p_subject_hash,w,1)
 ON CONFLICT(scope,subject_hash,window_start) DO UPDATE SET used=gramsetu_runtime_security.windows.used+1
 WHERE gramsetu_runtime_security.windows.used<b.requests_per_minute
 RETURNING used INTO n;
 RETURN n IS NOT NULL AND n<=b.requests_per_minute;
END $$;
REVOKE ALL ON FUNCTION gramsetu_runtime_security.consume(text,text) FROM PUBLIC,anonymous,authenticated;
GRANT USAGE ON SCHEMA gramsetu_runtime_security TO gramsetu_commercial_rate_runtime;
GRANT EXECUTE ON FUNCTION gramsetu_runtime_security.consume(text,text) TO gramsetu_commercial_rate_runtime;
-- Privileged infrastructure maintenance only; bounded cleanup of hashed
-- ephemeral counters, no generic delete or runtime privilege. Run periodically.
CREATE FUNCTION gramsetu_runtime_security.prune() RETURNS integer
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE n integer;
BEGIN
 DELETE FROM gramsetu_runtime_security.windows a USING (
  SELECT scope,subject_hash,window_start FROM gramsetu_runtime_security.windows WHERE window_start<clock_timestamp()-interval '2 hours' ORDER BY window_start LIMIT 10000
 ) b WHERE (a.scope,a.subject_hash,a.window_start)=(b.scope,b.subject_hash,b.window_start);
 GET DIAGNOSTICS n=ROW_COUNT;RETURN n;
END $$;
REVOKE ALL ON FUNCTION gramsetu_runtime_security.prune() FROM PUBLIC,anonymous,authenticated,gramsetu_commercial_rate_runtime;
DO $$ BEGIN
 IF has_schema_privilege('gramsetu_commercial_rate_runtime','marketplace','USAGE') OR has_schema_privilege('authenticated','gramsetu_runtime_security','USAGE')
 OR has_schema_privilege('anonymous','gramsetu_runtime_security','USAGE')
 OR has_table_privilege('gramsetu_commercial_rate_runtime','gramsetu_runtime_security.windows','SELECT,INSERT,UPDATE,DELETE')
 THEN RAISE EXCEPTION 'commercial_rate_runtime_acl_invalid'; END IF;
END $$;
COMMIT;
