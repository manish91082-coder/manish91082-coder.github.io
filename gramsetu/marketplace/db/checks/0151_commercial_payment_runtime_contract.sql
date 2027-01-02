-- Run against exact disposable PostgreSQL replay after 0151. No durable records.
BEGIN;
DO $$
DECLARE r record; n integer;
BEGIN
 SELECT * INTO STRICT r FROM pg_roles WHERE rolname='gramsetu_commercial_payment_runtime';
 IF r.rolcanlogin OR r.rolsuper OR r.rolinherit OR r.rolcreaterole OR r.rolcreatedb OR r.rolreplication OR r.rolbypassrls THEN RAISE EXCEPTION 'runtime_role_attributes_invalid'; END IF;
 IF EXISTS(SELECT 1 FROM pg_auth_members WHERE member=r.oid OR roleid=r.oid) THEN RAISE EXCEPTION 'runtime_role_has_memberships'; END IF;
 IF has_schema_privilege(r.rolname,'marketplace','USAGE') OR NOT has_schema_privilege(r.rolname,'gramsetu_payment_runtime','USAGE') THEN RAISE EXCEPTION 'runtime_schema_acl_invalid'; END IF;
 IF EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace ns ON ns.oid=c.relnamespace WHERE ns.nspname='marketplace' AND c.relkind IN('r','p','v','m','f') AND has_table_privilege(r.rolname,c.oid,'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')) THEN RAISE EXCEPTION 'runtime_table_acl_invalid'; END IF;
 SELECT count(*) INTO n FROM pg_proc WHERE pronamespace='gramsetu_payment_runtime'::regnamespace;
 IF n<>9 THEN RAISE EXCEPTION 'runtime_callable_count_invalid'; END IF;
 IF EXISTS(SELECT 1 FROM pg_proc f WHERE f.pronamespace='gramsetu_payment_runtime'::regnamespace AND (
  NOT f.prosecdef OR NOT (f.proconfig @> ARRAY['search_path=pg_catalog, pg_temp'])
  OR NOT has_function_privilege(r.rolname,f.oid,'EXECUTE')
  OR has_function_privilege('anonymous',f.oid,'EXECUTE')
  OR has_function_privilege('authenticated',f.oid,'EXECUTE')
  OR EXISTS(SELECT 1 FROM aclexplode(coalesce(f.proacl,acldefault('f',f.proowner))) a WHERE a.grantee=0 AND a.privilege_type='EXECUTE')
 )) THEN RAISE EXCEPTION 'runtime_function_acl_invalid'; END IF;
END $$;
SET LOCAL ROLE gramsetu_commercial_payment_runtime;
DO $$
BEGIN
 IF (gramsetu_payment_runtime.authorize('acc_ABSENT','test','START')->>'allowed')::boolean THEN RAISE EXCEPTION 'absent_merchant_activated'; END IF;
 IF gramsetu_payment_runtime.buyer_status('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222','acc_ABSENT','test') IS NOT NULL THEN RAISE EXCEPTION 'nonexistent_private_data_visible'; END IF;
 BEGIN
  PERFORM marketplace.commercial_gateway_authorize('acc_ABSENT','test','START');
  RAISE EXCEPTION 'direct_private_rpc_access_unexpected';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  PERFORM 1 FROM marketplace.commercial_payment_intents;
  RAISE EXCEPTION 'direct_table_access_unexpected';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
SET LOCAL ROLE authenticated;
DO $$ BEGIN
 BEGIN
  PERFORM gramsetu_payment_runtime.authorize('acc_ABSENT','test','START');
  RAISE EXCEPTION 'client_runtime_access_unexpected';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
ROLLBACK;
