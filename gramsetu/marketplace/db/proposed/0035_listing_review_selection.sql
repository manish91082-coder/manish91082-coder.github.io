-- M3 disposable verifier selection binds a queue row to its exact submitted revision.
BEGIN;

CREATE FUNCTION marketplace.read_listing_review_revision(p_location uuid, p_draft uuid, p_revision integer)
RETURNS TABLE (draft_id uuid, revision integer, specifications text, evidence_reference text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp
AS $$
DECLARE
  v_user uuid := marketplace.current_auth_user_id();
  v_organisation uuid;
BEGIN
  IF p_location IS NULL OR p_draft IS NULL OR p_revision IS NULL OR p_revision<1 THEN
    RAISE EXCEPTION 'invalid_listing_review_selection' USING ERRCODE='22023';
  END IF;
  v_organisation := marketplace.listing_draft_site_organisation(p_location,'REVIEWER');
  IF v_organisation IS NULL THEN
    RAISE EXCEPTION 'listing_draft_unavailable' USING ERRCODE='42501';
  END IF;

  RETURN QUERY SELECT draft.id,latest.revision,latest.specifications,latest.evidence_reference
    FROM marketplace.listing_drafts draft
    JOIN marketplace.listing_draft_revisions latest ON latest.draft_id=draft.id AND latest.revision=draft.latest_revision
   WHERE draft.id=p_draft AND draft.location_id=p_location AND draft.organisation_id=v_organisation
     AND latest.revision=p_revision AND latest.submitted
     AND NOT EXISTS (SELECT 1 FROM marketplace.listing_draft_reviews review
                      WHERE review.draft_id=draft.id AND review.revision=latest.revision)
     AND NOT EXISTS (SELECT 1 FROM marketplace.listing_draft_revisions authored
                      WHERE authored.draft_id=draft.id AND authored.author_user_id=v_user);
END;
$$;

REVOKE ALL ON FUNCTION marketplace.read_listing_review_revision(uuid,uuid,integer)
  FROM PUBLIC, anonymous, authenticated;
GRANT EXECUTE ON FUNCTION marketplace.read_listing_review_revision(uuid,uuid,integer) TO authenticated;

COMMIT;
