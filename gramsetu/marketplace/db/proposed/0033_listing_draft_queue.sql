-- M3 disposable seller and verifier work queues for the listing draft contract.
BEGIN;

CREATE INDEX listing_drafts_site_organisation_idx
  ON marketplace.listing_drafts (location_id,organisation_id);

CREATE FUNCTION marketplace.list_listing_draft_queue(
  p_location uuid, p_capability text, p_limit integer DEFAULT 20,
  p_after_created_at timestamptz DEFAULT NULL, p_after_draft uuid DEFAULT NULL
) RETURNS TABLE (
  draft_id uuid, catalogue_family_id uuid, revision integer, draft_status text, revision_created_at timestamptz
)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp
AS $$
DECLARE
  v_user uuid := marketplace.current_auth_user_id();
  v_organisation uuid;
BEGIN
  IF p_location IS NULL OR p_capability IS NULL OR p_capability NOT IN ('AUTHOR','REVIEWER')
     OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100
     OR (p_after_created_at IS NULL) <> (p_after_draft IS NULL) THEN
    RAISE EXCEPTION 'invalid_listing_draft_queue_request' USING ERRCODE='22023';
  END IF;
  v_organisation := marketplace.listing_draft_site_organisation(p_location,p_capability);
  IF v_organisation IS NULL THEN
    RAISE EXCEPTION 'listing_draft_unavailable' USING ERRCODE='42501';
  END IF;

  RETURN QUERY SELECT draft.id,draft.catalogue_family_id,latest.revision,
                      coalesce(review.decision, CASE WHEN latest.submitted THEN 'SUBMITTED' ELSE 'DRAFT' END),
                      latest.created_at
    FROM marketplace.listing_drafts draft
    JOIN marketplace.listing_draft_revisions latest ON latest.draft_id=draft.id AND latest.revision=draft.latest_revision
    LEFT JOIN marketplace.listing_draft_reviews review ON review.draft_id=draft.id AND review.revision=latest.revision
   WHERE draft.location_id=p_location AND draft.organisation_id=v_organisation
     AND (p_after_created_at IS NULL OR (latest.created_at,draft.id)>(p_after_created_at,p_after_draft))
     AND (p_capability='AUTHOR' OR (
       latest.submitted AND review.draft_id IS NULL AND NOT EXISTS (
         SELECT 1 FROM marketplace.listing_draft_revisions authored
          WHERE authored.draft_id=draft.id AND authored.author_user_id=v_user
       )
     ))
   ORDER BY latest.created_at,draft.id
   LIMIT p_limit;
END;
$$;

REVOKE ALL ON FUNCTION marketplace.list_listing_draft_queue(uuid,text,integer,timestamptz,uuid)
  FROM PUBLIC, anonymous, authenticated;
GRANT EXECUTE ON FUNCTION marketplace.list_listing_draft_queue(uuid,text,integer,timestamptz,uuid)
  TO authenticated;

COMMIT;
