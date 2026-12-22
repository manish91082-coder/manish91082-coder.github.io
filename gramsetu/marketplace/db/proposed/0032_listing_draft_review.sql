-- M3 disposable prototype. A draft references discovery and has no offer or SKU authority.
BEGIN;

CREATE TABLE marketplace.listing_draft_site_access (
  location_id uuid NOT NULL REFERENCES marketplace.inventory_locations(id),
  user_id uuid NOT NULL REFERENCES neon_auth."user"(id),
  capability text NOT NULL CHECK (capability IN ('AUTHOR','REVIEWER')),
  revoked_at timestamptz,
  PRIMARY KEY (location_id,user_id,capability)
);

CREATE TABLE marketplace.listing_drafts (
  id uuid PRIMARY KEY,
  organisation_id uuid NOT NULL REFERENCES marketplace.organisations(id),
  location_id uuid NOT NULL REFERENCES marketplace.inventory_locations(id),
  catalogue_family_id uuid NOT NULL REFERENCES marketplace.catalogue_families(id),
  latest_revision integer NOT NULL DEFAULT 0 CHECK (latest_revision >= 0)
);

CREATE TABLE marketplace.listing_draft_revisions (
  draft_id uuid NOT NULL REFERENCES marketplace.listing_drafts(id),
  revision integer NOT NULL CHECK (revision > 0),
  author_user_id uuid NOT NULL REFERENCES neon_auth."user"(id),
  specifications text NOT NULL CHECK (length(btrim(specifications)) BETWEEN 1 AND 500),
  evidence_reference text CHECK (evidence_reference ~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,95}$'),
  submitted boolean NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (draft_id,revision),
  CHECK (NOT submitted OR evidence_reference IS NOT NULL)
);

CREATE TABLE marketplace.listing_draft_reviews (
  draft_id uuid NOT NULL,
  revision integer NOT NULL,
  reviewer_user_id uuid NOT NULL REFERENCES neon_auth."user"(id),
  decision text NOT NULL CHECK (decision IN ('NEEDS_INFORMATION','REVIEWED')),
  note text CHECK (length(btrim(note)) BETWEEN 1 AND 360),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (draft_id,revision),
  FOREIGN KEY (draft_id,revision) REFERENCES marketplace.listing_draft_revisions(draft_id,revision),
  CHECK (decision <> 'NEEDS_INFORMATION' OR note IS NOT NULL)
);

ALTER TABLE marketplace.listing_draft_site_access ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.listing_drafts ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.listing_draft_revisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.listing_draft_reviews ENABLE ROW LEVEL SECURITY;

CREATE TRIGGER listing_draft_revisions_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.listing_draft_revisions
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();
CREATE TRIGGER listing_draft_reviews_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.listing_draft_reviews
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();

-- Keep site eligibility and grants stable through each RPC transaction.
CREATE FUNCTION marketplace.listing_draft_site_organisation(p_location uuid, p_capability text)
RETURNS uuid LANGUAGE plpgsql SET search_path = pg_catalog, marketplace, pg_temp
AS $$
DECLARE
  v_user uuid := marketplace.current_auth_user_id();
  v_org uuid;
BEGIN
  SELECT location.organisation_id INTO v_org
    FROM marketplace.listing_draft_site_access access
    JOIN marketplace.inventory_locations location ON location.id=access.location_id
    JOIN marketplace.organisations organisation ON organisation.id=location.organisation_id
    JOIN marketplace.seller_profiles seller ON seller.organisation_id=organisation.id
   WHERE access.location_id=p_location AND access.user_id=v_user
     AND access.capability=p_capability AND access.revoked_at IS NULL
     AND location.location_status='ACTIVE' AND organisation.organisation_status IN ('VERIFIED','ACTIVE')
     AND seller.verification_status='VERIFIED'
   FOR SHARE OF access,location,organisation,seller;
  IF NOT FOUND THEN RETURN NULL; END IF;

  IF p_capability='AUTHOR' THEN
    PERFORM 1 FROM marketplace.organisation_members
     WHERE organisation_id=v_org AND user_id=v_user AND membership_status='ACTIVE'
       AND member_role IN ('OWNER','ADMIN','SELLER_OPERATOR')
     FOR SHARE;
  ELSE
    PERFORM 1 FROM marketplace.platform_roles
     WHERE user_id=v_user AND platform_role='VERIFIER' AND revoked_at IS NULL FOR SHARE;
  END IF;
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN v_org;
END;
$$;

CREATE FUNCTION marketplace.save_listing_draft_revision(
  p_draft uuid, p_location uuid, p_family uuid, p_expected_revision integer,
  p_specifications text, p_evidence_reference text, p_submit boolean
) RETURNS marketplace.listing_draft_revisions
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp
AS $$
DECLARE
  v_user uuid := marketplace.current_auth_user_id();
  v_org uuid := marketplace.listing_draft_site_organisation(p_location,'AUTHOR');
  v_draft marketplace.listing_drafts;
  v_revision marketplace.listing_draft_revisions;
BEGIN
  IF v_org IS NULL THEN RAISE EXCEPTION 'listing_draft_unavailable' USING ERRCODE='42501'; END IF;
  IF p_draft IS NULL OR p_family IS NULL OR p_expected_revision IS NULL
     OR p_expected_revision NOT BETWEEN 0 AND 2147483646 OR p_submit IS NULL
     OR p_specifications IS NULL OR length(btrim(p_specifications)) NOT BETWEEN 1 AND 500
     OR (p_evidence_reference IS NOT NULL AND p_evidence_reference !~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,95}$')
     OR (p_submit AND p_evidence_reference IS NULL) THEN
    RAISE EXCEPTION 'invalid_listing_draft_revision' USING ERRCODE='22023';
  END IF;

  PERFORM 1 FROM marketplace.catalogue_families
   WHERE id=p_family AND family_status<>'ARCHIVED' AND category_code<>'services'
     AND category_group IS DISTINCT FROM 'services'
   FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'listing_draft_reference_unavailable' USING ERRCODE='55000'; END IF;

  IF p_expected_revision=0 THEN
    INSERT INTO marketplace.listing_drafts(id,organisation_id,location_id,catalogue_family_id)
    VALUES (p_draft,v_org,p_location,p_family) ON CONFLICT (id) DO NOTHING;
  END IF;
  SELECT * INTO v_draft FROM marketplace.listing_drafts WHERE id=p_draft FOR UPDATE;
  IF NOT FOUND OR (v_draft.organisation_id,v_draft.location_id,v_draft.catalogue_family_id)
     IS DISTINCT FROM (v_org,p_location,p_family) THEN
    RAISE EXCEPTION 'listing_draft_unavailable' USING ERRCODE='42501';
  END IF;

  SELECT * INTO v_revision FROM marketplace.listing_draft_revisions
   WHERE draft_id=p_draft AND revision=p_expected_revision+1;
  IF FOUND AND (v_revision.author_user_id,v_revision.specifications,v_revision.evidence_reference,v_revision.submitted)
     IS NOT DISTINCT FROM (v_user,btrim(p_specifications),p_evidence_reference,p_submit) THEN
    RETURN v_revision;
  END IF;
  IF v_draft.latest_revision<>p_expected_revision THEN
    RAISE EXCEPTION 'stale_listing_draft_revision' USING ERRCODE='55000';
  END IF;
  IF EXISTS (SELECT 1 FROM marketplace.listing_draft_revisions revision
              WHERE revision.draft_id=p_draft AND revision.revision=p_expected_revision AND revision.submitted
                AND NOT EXISTS (SELECT 1 FROM marketplace.listing_draft_reviews review
                                 WHERE review.draft_id=p_draft AND review.revision=p_expected_revision)) THEN
    RAISE EXCEPTION 'listing_draft_review_pending' USING ERRCODE='55000';
  END IF;

  INSERT INTO marketplace.listing_draft_revisions(draft_id,revision,author_user_id,specifications,evidence_reference,submitted)
  VALUES (p_draft,p_expected_revision+1,v_user,btrim(p_specifications),p_evidence_reference,p_submit)
  RETURNING * INTO v_revision;
  UPDATE marketplace.listing_drafts SET latest_revision=v_revision.revision WHERE id=p_draft;
  RETURN v_revision;
END;
$$;

CREATE FUNCTION marketplace.review_listing_draft_revision(
  p_draft uuid, p_revision integer, p_decision text, p_note text
) RETURNS marketplace.listing_draft_reviews
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp
AS $$
DECLARE
  v_user uuid := marketplace.current_auth_user_id();
  v_draft marketplace.listing_drafts;
  v_review marketplace.listing_draft_reviews;
BEGIN
  SELECT * INTO v_draft FROM marketplace.listing_drafts WHERE id=p_draft;
  IF NOT FOUND OR marketplace.listing_draft_site_organisation(v_draft.location_id,'REVIEWER')
       IS DISTINCT FROM v_draft.organisation_id THEN
    RAISE EXCEPTION 'listing_draft_unavailable' USING ERRCODE='42501';
  END IF;
  IF p_revision IS NULL OR p_revision<1 OR p_decision IS NULL OR p_decision NOT IN ('NEEDS_INFORMATION','REVIEWED')
     OR (p_note IS NOT NULL AND length(btrim(p_note)) NOT BETWEEN 1 AND 360)
     OR (p_decision='NEEDS_INFORMATION' AND p_note IS NULL) THEN
    RAISE EXCEPTION 'invalid_listing_draft_review' USING ERRCODE='22023';
  END IF;

  SELECT * INTO STRICT v_draft FROM marketplace.listing_drafts WHERE id=p_draft FOR UPDATE;
  IF EXISTS (SELECT 1 FROM marketplace.listing_draft_revisions WHERE draft_id=p_draft AND author_user_id=v_user) THEN
    RAISE EXCEPTION 'independent_listing_reviewer_required' USING ERRCODE='42501';
  END IF;
  SELECT * INTO v_review FROM marketplace.listing_draft_reviews WHERE draft_id=p_draft AND revision=p_revision;
  IF FOUND THEN
    IF (v_review.reviewer_user_id,v_review.decision,v_review.note)
       IS NOT DISTINCT FROM (v_user,p_decision,btrim(p_note)) THEN
      RETURN v_review;
    END IF;
    RAISE EXCEPTION 'listing_draft_already_reviewed' USING ERRCODE='55000';
  END IF;
  IF v_draft.latest_revision<>p_revision OR NOT EXISTS (
    SELECT 1 FROM marketplace.listing_draft_revisions WHERE draft_id=p_draft AND revision=p_revision AND submitted
  ) THEN
    RAISE EXCEPTION 'listing_draft_not_currently_submitted' USING ERRCODE='55000';
  END IF;

  INSERT INTO marketplace.listing_draft_reviews(draft_id,revision,reviewer_user_id,decision,note)
  VALUES (p_draft,p_revision,v_user,p_decision,btrim(p_note)) RETURNING * INTO v_review;
  RETURN v_review;
END;
$$;

CREATE FUNCTION marketplace.read_current_listing_draft(p_draft uuid)
RETURNS TABLE (revision integer, specifications text, evidence_reference text, submitted boolean,
               review_decision text, review_note text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp
AS $$
DECLARE
  v_draft marketplace.listing_drafts;
  v_author boolean;
BEGIN
  SELECT * INTO v_draft FROM marketplace.listing_drafts WHERE id=p_draft;
  IF NOT FOUND THEN RETURN; END IF;
  v_author := marketplace.listing_draft_site_organisation(v_draft.location_id,'AUTHOR') = v_draft.organisation_id;
  IF v_author IS NOT TRUE AND marketplace.listing_draft_site_organisation(v_draft.location_id,'REVIEWER')
       IS DISTINCT FROM v_draft.organisation_id THEN RETURN; END IF;

  RETURN QUERY SELECT versions.revision,versions.specifications,versions.evidence_reference,versions.submitted,
                      review.decision,review.note
    FROM marketplace.listing_drafts draft
    JOIN marketplace.listing_draft_revisions versions ON versions.draft_id=draft.id AND versions.revision=draft.latest_revision
    LEFT JOIN marketplace.listing_draft_reviews review ON review.draft_id=versions.draft_id AND review.revision=versions.revision
   WHERE draft.id=p_draft AND (v_author OR versions.submitted);
END;
$$;

REVOKE ALL ON marketplace.listing_draft_site_access, marketplace.listing_drafts,
  marketplace.listing_draft_revisions, marketplace.listing_draft_reviews FROM PUBLIC, anonymous, authenticated;
REVOKE ALL ON FUNCTION marketplace.listing_draft_site_organisation(uuid,text),
  marketplace.save_listing_draft_revision(uuid,uuid,uuid,integer,text,text,boolean),
  marketplace.review_listing_draft_revision(uuid,integer,text,text),
  marketplace.read_current_listing_draft(uuid) FROM PUBLIC, anonymous, authenticated;
GRANT EXECUTE ON FUNCTION marketplace.save_listing_draft_revision(uuid,uuid,uuid,integer,text,text,boolean),
  marketplace.review_listing_draft_revision(uuid,integer,text,text),
  marketplace.read_current_listing_draft(uuid) TO authenticated;

COMMIT;
