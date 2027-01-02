-- REVIEW ONLY. Exact externally verified isolated clone br-spring-snow-bi727x8j
-- endpoint ep-small-bar-bi9uc1ef.c-5.ap-southeast-1.aws.neon.tech
-- New checkout generation gs-ujjain-checkout-20261224-v1. Existing retired canary
-- role/schema untouched; no business records/ACL mutations. Role stays NOLOGIN.
BEGIN;
DO $verify$ BEGIN
 IF current_database()<>'gramsetu_stock_test_72fa50c13be8' OR EXISTS(SELECT 1 FROM pg_catalog.pg_namespace WHERE nspname='gs_qa_checkout_rate') OR EXISTS(SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='gs_qa_checkout_rate') THEN RAISE EXCEPTION 'checkout rate clone prerequisites not satisfied'; END IF;
END $verify$;
CREATE ROLE gs_qa_checkout_rate NOLOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
CREATE SCHEMA gs_qa_checkout_rate;
REVOKE ALL ON SCHEMA gs_qa_checkout_rate FROM PUBLIC;
CREATE TABLE gs_qa_checkout_rate.windows (
 scope text NOT NULL, subject_hash text NOT NULL, minute bigint NOT NULL, used integer NOT NULL CHECK(used BETWEEN 1 AND 60),
 PRIMARY KEY(scope,subject_hash,minute)
);
REVOKE ALL ON gs_qa_checkout_rate.windows FROM PUBLIC;
CREATE FUNCTION gs_qa_checkout_rate.consume(p_scope text,p_subject text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE budget integer; w bigint:=floor(extract(epoch FROM clock_timestamp())/60); n integer;
BEGIN
 IF session_user<>'gs_qa_checkout_rate' OR current_database()<>'gramsetu_stock_test_72fa50c13be8' THEN RETURN false; END IF;
 budget:=CASE p_scope WHEN 'auth_signin_global' THEN 12 WHEN 'auth_signin_subject' THEN 4 WHEN 'auth_session_global' THEN 32 WHEN 'auth_logout_global' THEN 12 WHEN 'qa_rpc_global' THEN 60 WHEN 'qa_rpc_actor' THEN 30 ELSE NULL END;
 IF budget IS NULL OR p_subject IS NULL OR (p_scope IN ('auth_signin_subject','qa_rpc_actor') AND p_subject!~'^[a-f0-9]{64}$') OR (p_scope NOT IN ('auth_signin_subject','qa_rpc_actor') AND p_subject<>'shared') THEN RETURN false; END IF;
 DELETE FROM gs_qa_checkout_rate.windows WHERE minute<w-2;
 INSERT INTO gs_qa_checkout_rate.windows(scope,subject_hash,minute,used) VALUES(p_scope,p_subject,w,1)
 ON CONFLICT(scope,subject_hash,minute) DO UPDATE SET used=gs_qa_checkout_rate.windows.used+1 WHERE gs_qa_checkout_rate.windows.used<budget RETURNING used INTO n;
 RETURN n IS NOT NULL AND n<=budget;
END $fn$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA gs_qa_checkout_rate FROM PUBLIC;
GRANT USAGE ON SCHEMA gs_qa_checkout_rate TO gs_qa_checkout_rate;
GRANT EXECUTE ON FUNCTION gs_qa_checkout_rate.consume(text,text) TO gs_qa_checkout_rate;
DO $audit$ DECLARE r text; BEGIN
 FOREACH r IN ARRAY ARRAY['gs_qa_checkout_rate'] LOOP
  IF pg_catalog.has_database_privilege(r,current_database(),'CREATE') OR EXISTS(SELECT 1 FROM pg_catalog.pg_namespace n WHERE n.nspname !~ '^pg_(toast_)?temp_[0-9]+$' AND pg_catalog.has_schema_privilege(r,n.oid,'CREATE')) OR EXISTS(SELECT 1 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname NOT LIKE 'pg_%' AND n.nspname<>'information_schema' AND c.relkind IN ('r','p','v','m','f') AND pg_catalog.has_table_privilege(r,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')) THEN RAISE EXCEPTION 'inherited role privileges denied'; END IF;
  IF EXISTS(SELECT 1 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname NOT LIKE 'pg_%' AND n.nspname<>'information_schema' AND c.relkind IN ('r','p','v','m','f') AND pg_catalog.has_any_column_privilege(r,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')) OR EXISTS(SELECT 1 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname NOT LIKE 'pg_%' AND n.nspname<>'information_schema' AND CASE WHEN c.relkind='S' THEN pg_catalog.has_sequence_privilege(r,c.oid,'USAGE,SELECT,UPDATE') ELSE false END) THEN RAISE EXCEPTION 'inherited column or sequence privileges denied'; END IF;
  IF EXISTS(SELECT 1 FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname NOT LIKE 'pg_%' AND n.nspname<>'information_schema' AND p.prosecdef AND pg_catalog.has_schema_privilege(r,n.oid,'USAGE') AND pg_catalog.has_function_privilege(r,p.oid,'EXECUTE') AND NOT (r='gs_qa_checkout_rate' AND n.nspname='gs_qa_checkout_rate' AND p.proname='consume')) THEN RAISE EXCEPTION 'inherited security-definer execute denied'; END IF;
 END LOOP;
END $audit$;
COMMIT;
