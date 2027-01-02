-- M3 disposable site picker for the seller and verifier draft queues.
BEGIN;

CREATE INDEX listing_draft_active_access_actor_idx
  ON marketplace.listing_draft_site_access (user_id,capability,location_id)
  WHERE revoked_at IS NULL;

CREATE FUNCTION marketplace.list_my_listing_draft_sites(p_capability text)
RETURNS TABLE (location_id uuid, location_name text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp
AS $$
DECLARE
  v_user uuid := marketplace.current_auth_user_id();
BEGIN
  IF p_capability IS NULL OR p_capability NOT IN ('AUTHOR','REVIEWER') THEN
    RAISE EXCEPTION 'invalid_listing_draft_site_capability' USING ERRCODE='22023';
  END IF;

  RETURN QUERY SELECT location.id,location.location_name
    FROM marketplace.listing_draft_site_access access
    JOIN marketplace.inventory_locations location ON location.id=access.location_id
   WHERE access.user_id=v_user AND access.capability=p_capability AND access.revoked_at IS NULL
     AND marketplace.listing_draft_site_organisation(location.id,p_capability)=location.organisation_id
   ORDER BY location.location_name,location.id;
END;
$$;

REVOKE ALL ON FUNCTION marketplace.list_my_listing_draft_sites(text) FROM PUBLIC, anonymous, authenticated;
GRANT EXECUTE ON FUNCTION marketplace.list_my_listing_draft_sites(text) TO authenticated;

COMMIT;
