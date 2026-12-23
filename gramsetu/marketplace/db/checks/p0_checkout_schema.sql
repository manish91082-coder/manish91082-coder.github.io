-- Inventory the P0 city checkout contract using PostgreSQL metadata only.
-- The result covers schema readiness. It does not verify session, CORS or journey acceptance.
WITH required_rpc(signature, anonymous_allowed) AS (
  VALUES
    ('list_franchise_p0_catalogue()', true),
    ('read_my_franchise_p0_buyer()', false),
    ('register_my_franchise_p0_buyer(text,boolean)', false),
    ('list_my_reviewed_franchise_pickups(uuid,integer)', false),
    ('read_my_reviewed_franchise_pickup(uuid,uuid,integer)', false),
    ('read_franchise_p0_pack(uuid)', false),
    ('submit_my_franchise_p0_pickup(uuid,uuid,uuid,jsonb,jsonb,boolean)', false),
    ('list_my_franchise_p0_orders(integer)', false),
    ('list_franchise_p0_seller_queue()', false),
    ('read_franchise_p0_seller_work(uuid)', false),
    ('decide_franchise_p0_order(uuid,text)', false),
    ('start_my_franchise_sandbox_payment(uuid)', false),
    ('pack_franchise_sandbox_pickup(uuid)', false),
    ('read_franchise_sandbox_pickup_work(uuid,text)', false),
    ('handover_franchise_sandbox_pickup(uuid,uuid,text)', false),
    ('read_my_franchise_p0_receipt(uuid)', false),
    ('list_franchise_sandbox_return_work(text,integer)', false),
    ('read_my_franchise_p0_intake(text)', false),
    ('submit_my_franchise_p0_intake(text,uuid,boolean)', false),
    ('accept_my_franchise_p0_seller_agreement(uuid,text,boolean)', false),
    ('list_franchise_p0_intake_queue()', false),
    ('start_franchise_p0_intake_review(uuid,uuid)', false),
    ('read_my_city_p0_seller_admission()', false),
    ('admit_city_p0_test_seller(uuid,uuid,boolean)', false),
    ('review_city_p0_test_seller(uuid,uuid,text,boolean)', false)
),
application_roles AS (
  SELECT to_regrole('anonymous') AS anonymous, to_regrole('authenticated') AS authenticated
),
rpc_checks AS (
  SELECT 'rpc' AS kind, r.signature AS object_name,
    CASE
      WHEN p.oid IS NULL THEN 'MISSING'
      WHEN roles.anonymous IS NULL OR roles.authenticated IS NULL THEN 'ROLE_MISSING'
      WHEN EXISTS (
        SELECT 1 FROM aclexplode(coalesce(p.proacl, acldefault('f',p.proowner))) AS grant_row
        WHERE grant_row.grantee=0 AND grant_row.privilege_type='EXECUTE'
      ) THEN 'PUBLIC_EXECUTE'
      WHEN NOT has_function_privilege(roles.authenticated,p.oid,'EXECUTE')
        OR has_function_privilege(roles.anonymous,p.oid,'EXECUTE') IS DISTINCT FROM r.anonymous_allowed
        THEN 'UNEXPECTED_EXECUTE'
      ELSE 'OK'
    END AS status
  FROM required_rpc r
  CROSS JOIN application_roles roles
  LEFT JOIN pg_proc p ON p.oid=to_regprocedure('marketplace.'||r.signature)
),
required_table(name) AS (
  VALUES ('franchise_p0_catalogue'), ('franchise_p0_buyer_terms'),
    ('franchise_p0_orders'), ('franchise_p0_order_decisions'),
    ('franchise_p0_intake_documents'), ('franchise_p0_seller_agreements'),
    ('city_p0_seller_admissions')
),
table_checks AS (
  SELECT 'table' AS kind, t.name AS object_name,
    CASE
      WHEN c.oid IS NULL OR c.relkind NOT IN ('r','p') THEN 'MISSING'
      WHEN roles.anonymous IS NULL OR roles.authenticated IS NULL THEN 'ROLE_MISSING'
      WHEN NOT c.relrowsecurity THEN 'RLS_DISABLED'
      WHEN has_table_privilege(roles.anonymous,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
        OR has_table_privilege(roles.authenticated,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
        OR has_any_column_privilege(roles.anonymous,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')
        OR has_any_column_privilege(roles.authenticated,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')
        THEN 'DIRECT_CLIENT_GRANT'
      ELSE 'OK'
    END AS status
  FROM required_table t
  CROSS JOIN application_roles roles
  LEFT JOIN pg_class c ON c.oid=to_regclass('marketplace.'||t.name)
),
-- Several exposed RPCs use these internal routines for their environment boundary.
-- A known fixture-only contract remains ineligible on a hosted database even if all grants match.
guard_checks AS (
  SELECT 'fixture_guard' AS kind, signature AS object_name,
    CASE WHEN position('gramsetu_stock_test_' IN prosrc)>0 THEN 'DISPOSABLE_ONLY'
         ELSE 'NOT_DETECTED' END AS status
  FROM (
    SELECT signature FROM required_rpc
    UNION ALL SELECT 'lock_franchise_sandbox_pickup_context(uuid)'
    UNION ALL SELECT 'require_franchise_sandbox_pickup_counter(uuid,uuid,uuid)'
    UNION ALL SELECT 'current_franchise_reviewed_listing(uuid)'
  ) guarded
  JOIN pg_proc p ON p.oid=to_regprocedure('marketplace.'||guarded.signature)
),
payment_check AS (
  SELECT 'trigger' AS kind, expected.name AS object_name,
    CASE
      WHEN t.oid IS NULL THEN 'MISSING'
      WHEN t.tgenabled NOT IN ('O','A') THEN 'DISABLED_FOR_CLIENT_WRITES'
      WHEN t.tgfoid IS DISTINCT FROM to_regprocedure(expected.function_name)::oid
        THEN 'UNEXPECTED_TRIGGER_FUNCTION'
      ELSE 'OK'
    END AS status
  FROM (VALUES ('franchise_p0_approval_before_payment','marketplace.payments','marketplace.require_franchise_p0_approval_on_payment()'),
    ('suspend_rejected_city_p0_test_seller','marketplace.registration_intakes','marketplace.suspend_rejected_city_p0_test_seller()'),
    ('city_p0_seller_admissions_append_only','marketplace.city_p0_seller_admissions','marketplace.reject_sandbox_journal_rewrite()'))
    AS expected(name,table_name,function_name)
  LEFT JOIN pg_trigger t ON t.tgrelid=to_regclass(expected.table_name) AND t.tgname=expected.name
)
SELECT * FROM rpc_checks
UNION ALL SELECT * FROM table_checks
UNION ALL SELECT * FROM payment_check
UNION ALL SELECT * FROM guard_checks WHERE status='DISPOSABLE_ONLY'
ORDER BY kind,object_name;
