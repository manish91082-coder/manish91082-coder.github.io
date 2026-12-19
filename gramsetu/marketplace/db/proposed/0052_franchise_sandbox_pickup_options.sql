-- List available franchise pickup quotes for disposable browser QA.
BEGIN;
CREATE FUNCTION marketplace.list_my_franchise_sandbox_pickup_options(p_quantity integer)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp
AS $$
DECLARE
  v_options jsonb;
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'franchise_sandbox_only' USING ERRCODE='42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM marketplace.customer_profiles profile WHERE profile.user_id=auth.uid()) THEN
    RAISE EXCEPTION 'franchise_sandbox_customer_required' USING ERRCODE='42501';
  END IF;
  IF p_quantity IS NULL OR p_quantity<=0 THEN
    RAISE EXCEPTION 'franchise_sandbox_quantity_required' USING ERRCODE='22023';
  END IF;

  SELECT COALESCE(jsonb_agg(available.quote ORDER BY available.opens_at,available.slot_id,available.listing_id,
                         available.pickup_approval_id),'[]'::jsonb)
    INTO v_options
    FROM (
      SELECT quote.terms AS quote, slot.opens_at, slot.id AS slot_id, terms.listing_id, terms.pickup_approval_id
        FROM marketplace.franchise_sandbox_pickup_terms terms
        JOIN marketplace.partner_pickup_site_approvals pickup ON pickup.id=terms.pickup_approval_id
        JOIN marketplace.assisted_pickup_slots slot ON slot.pickup_location_id=pickup.pickup_location_id
        CROSS JOIN LATERAL (
          SELECT marketplace.franchise_sandbox_pickup_quote(terms.listing_id,terms.pickup_approval_id,slot.id,p_quantity) AS terms
          OFFSET 0
        ) quote
       WHERE terms.enabled AND slot.slot_status='OPEN' AND slot.remaining_capacity>0 AND quote.terms IS NOT NULL
         AND EXISTS (
           SELECT 1 FROM marketplace.franchise_sandbox_pickup_counter_assignments assignment
             JOIN marketplace.organisation_members member ON member.id=assignment.organisation_member_id
             JOIN marketplace.inventory_locations site ON site.id=pickup.pickup_location_id
               AND site.organisation_id=member.organisation_id
            WHERE assignment.pickup_approval_id=pickup.id AND assignment.revoked_at IS NULL
              AND member.membership_status='ACTIVE' AND member.member_role='PARTNER_OPERATOR'
         )
       ORDER BY slot.opens_at,slot.id,terms.listing_id,terms.pickup_approval_id LIMIT 20
    ) available;
  RETURN v_options;
END;
$$;
REVOKE ALL ON FUNCTION marketplace.list_my_franchise_sandbox_pickup_options(integer) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.list_my_franchise_sandbox_pickup_options(integer) TO authenticated;
COMMIT;
