BEGIN;
DO $$ BEGIN
 IF has_function_privilege('anonymous','gramsetu_runtime_security.consume(text,text)','EXECUTE') OR has_function_privilege('authenticated','gramsetu_runtime_security.consume(text,text)','EXECUTE')
 OR has_schema_privilege('gramsetu_commercial_rate_runtime','marketplace','USAGE') OR has_function_privilege('gramsetu_commercial_rate_runtime','gramsetu_runtime_security.prune()','EXECUTE')
 THEN RAISE EXCEPTION 'rate role leak'; END IF;
END $$;
SET LOCAL ROLE gramsetu_commercial_rate_runtime;
DO $$ BEGIN IF gramsetu_runtime_security.consume('buyer_auth','shared') THEN RAISE EXCEPTION 'default enabled'; END IF; END $$;
RESET ROLE;
INSERT INTO gramsetu_runtime_security.budgets(scope,requests_per_minute,enabled,reviewed_evidence_sha256)
VALUES('buyer_auth',2,true,repeat('a',64)),('buyer_payment',1,true,repeat('a',64));
SET LOCAL ROLE gramsetu_commercial_rate_runtime;
DO $$ BEGIN
 IF NOT gramsetu_runtime_security.consume('buyer_auth','shared') OR NOT gramsetu_runtime_security.consume('buyer_auth','shared') OR gramsetu_runtime_security.consume('buyer_auth','shared') THEN RAISE EXCEPTION 'rate cap incorrect'; END IF;
 IF gramsetu_runtime_security.consume('buyer_auth',repeat('a',64)) OR gramsetu_runtime_security.consume('buyer_payment','shared') OR gramsetu_runtime_security.consume('bad','shared') THEN RAISE EXCEPTION 'invalid scope/subject accepted'; END IF;
 IF NOT gramsetu_runtime_security.consume('buyer_payment',repeat('a',64)) OR gramsetu_runtime_security.consume('buyer_payment',repeat('a',64)) OR NOT gramsetu_runtime_security.consume('buyer_payment',repeat('b',64)) THEN RAISE EXCEPTION 'per subject cap invalid'; END IF;
 BEGIN PERFORM 1 FROM gramsetu_runtime_security.windows;RAISE EXCEPTION 'direct read accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF (SELECT count(*) FROM gramsetu_runtime_security.windows)<>3 OR (SELECT sum(used) FROM gramsetu_runtime_security.windows)<>4 THEN RAISE EXCEPTION 'durable counters mismatch'; END IF;
END $$;
UPDATE gramsetu_runtime_security.budgets SET enabled=false WHERE scope='buyer_payment';
SET LOCAL ROLE gramsetu_commercial_rate_runtime;
DO $$ BEGIN IF gramsetu_runtime_security.consume('buyer_payment',repeat('c',64)) THEN RAISE EXCEPTION 'revoked budget allowed'; END IF; END $$;
RESET ROLE;
INSERT INTO gramsetu_runtime_security.windows(scope,subject_hash,window_start,used) VALUES('buyer_auth','shared',clock_timestamp()-interval '3 hours',1);
DO $$ BEGIN IF gramsetu_runtime_security.prune()<>1 THEN RAISE EXCEPTION 'expiry cleanup mismatch'; END IF; END $$;
ROLLBACK;
