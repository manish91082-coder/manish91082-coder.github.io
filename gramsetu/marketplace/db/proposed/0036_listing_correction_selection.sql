-- M3 disposable author correction editor for one selected listing revision.
BEGIN;

CREATE FUNCTION marketplace.read_listing_correction_revision(p_location uuid, p_draft uuid, p_revision integer)
RETURNS TABLE (
  draft_id uuid, catalogue_family_id uuid, revision integer, specifications text, evidence_reference text,
  requested_revision integer, review_note text
)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp
AS $$
DECLARE
  v_organisation uuid;
BEGIN
  IF p_location IS NULL OR p_draft IS NULL OR p_revision IS NULL OR p_revision<1 THEN
    RAISE EXCEPTION 'invalid_listing_correction_selection' USING ERRCODE='22023';
  END IF;
  v_organisation := marketplace.listing_draft_site_organisation(p_location,'AUTHOR');
  IF v_organisation IS NULL THEN
    RAISE EXCEPTION 'listing_draft_unavailable' USING ERRCODE='42501';
  END IF;

  RETURN QUERY SELECT draft.id,draft.catalogue_family_id,latest.revision,latest.specifications,latest.evidence_reference,
                      request.revision,request.note
    FROM marketplace.listing_drafts draft
    JOIN marketplace.listing_draft_revisions latest ON latest.draft_id=draft.id AND latest.revision=draft.latest_revision
    LEFT JOIN LATERAL (
      SELECT review.revision,review.note
        FROM marketplace.listing_draft_reviews review
       WHERE review.draft_id=draft.id AND review.revision<=latest.revision AND review.decision='NEEDS_INFORMATION'
       ORDER BY review.revision DESC LIMIT 1
    ) request ON true
   WHERE draft.id=p_draft AND draft.location_id=p_location AND draft.organisation_id=v_organisation
     AND latest.revision=p_revision AND (NOT latest.submitted OR request.revision=latest.revision);
END;
$$;

REVOKE ALL ON FUNCTION marketplace.read_listing_correction_revision(uuid,uuid,integer)
  FROM PUBLIC, anonymous, authenticated;
GRANT EXECUTE ON FUNCTION marketplace.read_listing_correction_revision(uuid,uuid,integer) TO authenticated;

COMMIT;
