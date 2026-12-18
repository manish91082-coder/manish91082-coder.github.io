-- GramSetu marketplace migration 0010
-- Route user identity access in Marketplace RLS through a narrow SECURITY DEFINER
-- helper owned by marketplace's trusted migration owner.
--
-- Neon owns the auth schema with cloud_admin. The authenticated/anonymous Data API
-- roles cannot use that schema directly on some managed branches even though
-- auth.uid() has EXECUTE. This migration does NOT grant access to cloud_admin's
-- schema. It creates one safe Marketplace wrapper which returns only the caller's
-- UUID from the request JWT, then updates RLS policy expressions to call it.
--
-- The Data API still switches to authenticated/anonymous based on JWT role, and
-- PostgreSQL continues to enforce the table GRANTs and RLS expressions.

BEGIN;

CREATE OR REPLACE FUNCTION marketplace.current_auth_user_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = marketplace, auth, pg_temp
AS $function$
  SELECT auth.uid()
$function$;

REVOKE ALL ON FUNCTION marketplace.current_auth_user_id() FROM PUBLIC, anonymous;
GRANT EXECUTE ON FUNCTION marketplace.current_auth_user_id() TO authenticated;

COMMENT ON FUNCTION marketplace.current_auth_user_id() IS
  'Returns only the current Data API JWT subject UUID. SECURITY DEFINER runs under the trusted Marketplace owner so policies do not require end-user USAGE on Neon-owned auth schema. It does not accept a caller-supplied identity.';

DO $migration$
DECLARE
  policy_row record;
  role_list text;
  using_expression text;
  check_expression text;
  create_statement text;
  converted_count integer := 0;
BEGIN
  FOR policy_row IN
    SELECT schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
    FROM pg_policies
    WHERE schemaname = 'marketplace'
      AND (
        coalesce(qual, '') ILIKE '%auth.uid()%'
        OR coalesce(with_check, '') ILIKE '%auth.uid()%'
      )
    ORDER BY tablename, policyname
  LOOP
    role_list := array_to_string(policy_row.roles, ', ');
    using_expression := CASE
      WHEN policy_row.qual IS NULL THEN NULL
      ELSE replace(policy_row.qual, 'auth.uid()', 'marketplace.current_auth_user_id()')
    END;
    check_expression := CASE
      WHEN policy_row.with_check IS NULL THEN NULL
      ELSE replace(policy_row.with_check, 'auth.uid()', 'marketplace.current_auth_user_id()')
    END;

    EXECUTE format('DROP POLICY %I ON %I.%I',
      policy_row.policyname, policy_row.schemaname, policy_row.tablename);

    create_statement := format(
      'CREATE POLICY %I ON %I.%I AS %s FOR %s TO %s',
      policy_row.policyname,
      policy_row.schemaname,
      policy_row.tablename,
      policy_row.permissive,
      policy_row.cmd,
      role_list
    );

    IF using_expression IS NOT NULL THEN
      create_statement := create_statement || format(' USING (%s)', using_expression);
    END IF;
    IF check_expression IS NOT NULL THEN
      create_statement := create_statement || format(' WITH CHECK (%s)', check_expression);
    END IF;

    EXECUTE create_statement;
    converted_count := converted_count + 1;
  END LOOP;

  IF converted_count < 1 THEN
    RAISE EXCEPTION 'EXPECTED_AUTH_IDENTITY_POLICIES_NOT_FOUND';
  END IF;

  RAISE NOTICE 'Converted % Marketplace RLS policies to current_auth_user_id()', converted_count;
END
$migration$;

INSERT INTO marketplace.schema_migrations(version, description, repository_path, git_blob_sha)
VALUES (
  '0010',
  'Use a SECURITY DEFINER identity helper for Marketplace RLS policies',
  'gramsetu/marketplace/db/migrations/0010_rls_auth_identity_helper.sql',
  'PENDING_GIT_BLOB_SHA'
)
ON CONFLICT (version) DO NOTHING;

COMMIT;
