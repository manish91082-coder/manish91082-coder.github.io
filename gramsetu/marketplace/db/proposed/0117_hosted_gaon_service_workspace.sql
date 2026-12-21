-- Hosted synthetic repair support and rental custody workspace discovery only.
BEGIN;

DO $$
BEGIN
  IF current_database() <> 'gramsetu_stock_test_6f58d39e210c' THEN
    RAISE EXCEPTION 'hosted_gaon_database_required' USING ERRCODE='42501';
  END IF;
END;
$$;

CREATE FUNCTION marketplace.read_my_gaon_hosted_service_role()
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
BEGIN
  IF current_database() <> 'gramsetu_stock_test_6f58d39e210c' OR auth.uid() IS NULL THEN
    RAISE EXCEPTION 'hosted_gaon_service_role_unavailable' USING ERRCODE='42501';
  END IF;

  RETURN (
    SELECT platform_role
    FROM marketplace.platform_roles
    WHERE user_id=auth.uid() AND revoked_at IS NULL AND platform_role IN ('SUPPORT','OPERATIONS_ADMIN')
    ORDER BY CASE WHEN platform_role='SUPPORT' THEN 0 ELSE 1 END
    LIMIT 1
  );
END;
$$;

REVOKE ALL ON FUNCTION marketplace.read_my_gaon_hosted_service_role() FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.read_my_gaon_hosted_service_role() TO authenticated;

COMMIT;
