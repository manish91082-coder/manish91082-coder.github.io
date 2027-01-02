-- Decision 92, spelling only. Structural and batch changes use reviewed releases.
BEGIN;
CREATE TABLE marketplace.city_test_catalogue_spelling_corrections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  draft_id uuid NOT NULL REFERENCES marketplace.city_commercial_catalogue_publications(draft_id),
  actor_id uuid NOT NULL REFERENCES neon_auth."user"(id),
  request_id uuid NOT NULL,
  prior_name text NOT NULL CHECK (length(prior_name) BETWEEN 2 AND 160),
  corrected_name text NOT NULL CHECK (length(corrected_name) BETWEEN 2 AND 160),
  reviewed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE(actor_id,request_id),
  CHECK (prior_name<>corrected_name)
);
ALTER TABLE marketplace.city_test_catalogue_spelling_corrections ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_test_catalogue_spelling_corrections FORCE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.city_test_catalogue_spelling_corrections FROM PUBLIC,anonymous,authenticated;
CREATE TRIGGER city_test_catalogue_spelling_corrections_immutable
  BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.city_test_catalogue_spelling_corrections
  FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();

CREATE FUNCTION marketplace.correct_city_test_catalogue_spelling(
  p_draft uuid,p_request uuid,p_expected_name text,p_corrected_name text,p_confirmed boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE
  v_actor uuid:=marketplace.current_auth_user_id();
  v_draft marketplace.city_commercial_catalogue_submissions;
  v_publication marketplace.city_commercial_catalogue_publications;
  v_review marketplace.city_commercial_catalogue_reviews;
  v_prior marketplace.city_test_catalogue_spelling_corrections;
  v_name text;
BEGIN
  IF v_actor IS NULL OR current_database()!~'^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'city_test_catalogue_spelling_reviewer_required' USING ERRCODE='42501';
  END IF;
  IF p_draft IS NULL OR p_request IS NULL OR p_expected_name IS NULL OR p_corrected_name IS NULL
    OR length(p_expected_name) NOT BETWEEN 2 AND 160 OR length(p_corrected_name) NOT BETWEEN 2 AND 160
    OR p_corrected_name<>btrim(p_corrected_name) OR p_corrected_name~'[[:cntrl:]]'
    OR p_expected_name=p_corrected_name OR p_confirmed IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'city_test_catalogue_spelling_confirmation_required' USING ERRCODE='22023';
  END IF;

  SELECT * INTO v_draft FROM marketplace.city_commercial_catalogue_submissions WHERE draft_id=p_draft;
  IF NOT FOUND OR v_actor=v_draft.author_id
    OR marketplace.listing_draft_site_organisation(v_draft.seller_location_id,'REVIEWER') IS DISTINCT FROM v_draft.seller_id
    OR EXISTS(SELECT 1 FROM marketplace.organisation_members m WHERE m.user_id=v_actor
      AND m.organisation_id IN (v_draft.seller_id,v_draft.producer_id) AND m.membership_status='ACTIVE') THEN
    RAISE EXCEPTION 'city_test_catalogue_spelling_reviewer_required' USING ERRCODE='42501';
  END IF;
  SELECT * INTO v_review FROM marketplace.city_commercial_catalogue_reviews WHERE draft_id=p_draft FOR SHARE;
  IF NOT FOUND OR NOT marketplace.lock_city_commercial_catalogue_evidence(p_draft,v_review.evidence_manifest_id) THEN
    RAISE EXCEPTION 'city_test_catalogue_spelling_evidence_required' USING ERRCODE='55000';
  END IF;
  SELECT * INTO v_publication FROM marketplace.city_commercial_catalogue_publications WHERE draft_id=p_draft;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'city_test_catalogue_spelling_publication_required' USING ERRCODE='55000';
  END IF;
  SELECT sku.product_name INTO v_name FROM marketplace.product_skus sku
   JOIN marketplace.seller_listings listing ON listing.id=v_publication.listing_id AND listing.product_sku_id=sku.id
   JOIN marketplace.city_commercial_origin_supply_links supply ON supply.id=v_publication.source_link_id AND supply.product_sku_id=sku.id
   WHERE sku.id=v_publication.sku_id AND sku.product_status='ACTIVE'
     AND listing.listing_status IN ('PUBLISHED','SOLD_OUT') AND supply.revoked_at IS NULL
     AND supply.expires_at>clock_timestamp()
   FOR SHARE OF listing,supply FOR NO KEY UPDATE OF sku;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'city_test_catalogue_spelling_publication_required' USING ERRCODE='55000';
  END IF;

  SELECT * INTO v_prior FROM marketplace.city_test_catalogue_spelling_corrections
   WHERE actor_id=v_actor AND request_id=p_request;
  IF FOUND THEN
    IF (v_prior.draft_id,v_prior.prior_name,v_prior.corrected_name) IS DISTINCT FROM (p_draft,p_expected_name,p_corrected_name) THEN
      RAISE EXCEPTION 'city_test_catalogue_spelling_conflicting_replay' USING ERRCODE='22023';
    END IF;
  ELSE
    IF v_name IS DISTINCT FROM p_expected_name THEN
      RAISE EXCEPTION 'city_test_catalogue_spelling_name_changed' USING ERRCODE='55000';
    END IF;
    INSERT INTO marketplace.city_test_catalogue_spelling_corrections(draft_id,actor_id,request_id,prior_name,corrected_name)
    VALUES(p_draft,v_actor,p_request,p_expected_name,p_corrected_name) RETURNING * INTO v_prior;
    UPDATE marketplace.product_skus SET product_name=p_corrected_name WHERE id=v_publication.sku_id;
  END IF;
  RETURN jsonb_build_object('correction_id',v_prior.id,'sku_id',v_publication.sku_id,
                            'prior_name',v_prior.prior_name,'corrected_name',v_prior.corrected_name);
END;
$$;
REVOKE ALL ON FUNCTION marketplace.correct_city_test_catalogue_spelling(uuid,uuid,text,text,boolean)
  FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.correct_city_test_catalogue_spelling(uuid,uuid,text,text,boolean)
  TO authenticated;
COMMIT;
