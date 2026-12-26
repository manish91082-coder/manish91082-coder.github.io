CREATE FUNCTION marketplace.list_return_custody_support_assignees(
  p_limit integer DEFAULT 50,p_after_user_id uuid DEFAULT NULL
) RETURNS TABLE (user_id uuid)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp
AS $$
BEGIN
  IF NOT (marketplace.has_platform_role('OPERATIONS_ADMIN') OR marketplace.has_platform_role('SUPER_ADMIN')) THEN
    RAISE EXCEPTION 'return_custody_handoff_not_authorised' USING ERRCODE='42501';
  END IF;
  IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION 'invalid_return_custody_roster_request' USING ERRCODE='22023';
  END IF;

  RETURN QUERY SELECT assignment.user_id
    FROM marketplace.platform_roles assignment
   WHERE assignment.platform_role='SUPPORT' AND assignment.revoked_at IS NULL
     AND (p_after_user_id IS NULL OR assignment.user_id>p_after_user_id)
   ORDER BY assignment.user_id
   LIMIT p_limit;
END;
$$;

REVOKE ALL ON FUNCTION marketplace.list_return_custody_support_assignees(integer,uuid)
  FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.list_return_custody_support_assignees(integer,uuid) TO authenticated;
