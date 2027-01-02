-- Read the signed-in actor's sandbox workspace roles. Each order and draft RPC
-- still checks its own organisation, site, actor and resource.
BEGIN;

CREATE FUNCTION marketplace.read_my_gaon_saathi_workspace_roles()
RETURNS text[] LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path=pg_catalog,marketplace,pg_temp
AS $$
DECLARE
  v_actor uuid := auth.uid();
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'gaon_saathi_sandbox_only' USING ERRCODE='42501';
  END IF;
  IF v_actor IS NULL OR NOT EXISTS (SELECT 1 FROM neon_auth."user" WHERE id=v_actor) THEN
    RAISE EXCEPTION 'gaon_saathi_auth_required' USING ERRCODE='28000';
  END IF;

  RETURN (
    WITH memberships AS (
      SELECT member.id,member.organisation_id,member.member_role
      FROM marketplace.organisation_members member
      JOIN marketplace.organisations organisation ON organisation.id=member.organisation_id
      WHERE member.user_id=v_actor AND member.membership_status='ACTIVE'
        AND organisation.organisation_status IN ('ACTIVE','VERIFIED')
    ), assigned_sites AS (
      SELECT site.id,member.member_role
      FROM memberships member
      JOIN marketplace.gaon_saathi_operator_site_assignments assignment ON assignment.organisation_member_id=member.id
      JOIN marketplace.inventory_locations site ON site.id=assignment.site_location_id
        AND site.organisation_id=member.organisation_id
      WHERE assignment.revoked_at IS NULL AND site.location_status='ACTIVE'
    )
    SELECT array_remove(ARRAY[
      'customer',
      CASE WHEN EXISTS (
        SELECT 1 FROM marketplace.customer_profiles WHERE user_id=v_actor
      ) THEN 'buyer' END,
      CASE WHEN EXISTS (
        SELECT 1 FROM assigned_sites site
        JOIN marketplace.active_gaon_saathi_request_approvals approval ON approval.site_location_id=site.id
        WHERE site.member_role IN ('OWNER','ADMIN','PARTNER_OPERATOR')
      ) THEN 'operator' END,
      CASE WHEN EXISTS (
        SELECT 1 FROM assigned_sites WHERE member_role='PARTNER_OPERATOR'
      ) THEN 'counter' END,
      CASE WHEN EXISTS (
        SELECT 1 FROM memberships member
        JOIN marketplace.orders customer_order ON customer_order.seller_organisation_id=member.organisation_id
        JOIN marketplace.gaon_saathi_sandbox_order_submissions submission ON submission.order_id=customer_order.id
        WHERE member.member_role IN ('OWNER','ADMIN')
      ) THEN 'seller' END
    ],NULL)
  );
END;
$$;

REVOKE ALL ON FUNCTION marketplace.read_my_gaon_saathi_workspace_roles() FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.read_my_gaon_saathi_workspace_roles() TO authenticated;

COMMIT;
