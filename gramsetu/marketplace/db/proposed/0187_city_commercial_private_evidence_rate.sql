-- Dedicated default-empty private upload ingress and actor rate budget.
BEGIN;
ALTER TABLE gramsetu_runtime_security.budgets DROP CONSTRAINT budgets_scope_check;
ALTER TABLE gramsetu_runtime_security.budgets ADD CONSTRAINT budgets_scope_check CHECK(scope IN('buyer_auth','buyer_payment','webhook_ingress','webhook_verified','auth_signin_global','auth_signin_subject','auth_otp_global','auth_otp_subject','auth_session_global','auth_logout_global','public_media_global','private_evidence_ingress','private_evidence_actor'));
CREATE OR REPLACE FUNCTION gramsetu_runtime_security.consume(p_scope text,p_subject_hash text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE b gramsetu_runtime_security.budgets; w timestamptz:=date_trunc('minute',clock_timestamp(),'UTC'); n integer;
BEGIN
 IF p_scope IS NULL OR p_subject_hash IS NULL OR
  (p_scope IN ('buyer_auth','webhook_ingress','auth_signin_global','auth_otp_global','auth_session_global','auth_logout_global','public_media_global','private_evidence_ingress') AND p_subject_hash<>'shared') OR
  (p_scope IN ('buyer_payment','webhook_verified','auth_signin_subject','auth_otp_subject','private_evidence_actor') AND p_subject_hash!~'^[0-9a-f]{64}$')
 THEN RETURN false; END IF;
 SELECT * INTO b FROM gramsetu_runtime_security.budgets WHERE scope=p_scope FOR SHARE;
 IF NOT FOUND OR NOT b.enabled THEN RETURN false; END IF;
 INSERT INTO gramsetu_runtime_security.windows(scope,subject_hash,window_start,used) VALUES(p_scope,p_subject_hash,w,1)
 ON CONFLICT(scope,subject_hash,window_start) DO UPDATE SET used=gramsetu_runtime_security.windows.used+1
 WHERE gramsetu_runtime_security.windows.used<b.requests_per_minute
 RETURNING used INTO n;
 RETURN n IS NOT NULL AND n<=b.requests_per_minute;
END $$;
COMMIT;
