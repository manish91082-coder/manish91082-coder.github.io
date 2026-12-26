-- Disposable multi-variant handoff: preserve one handoff per legacy draft;
-- allow one exact handoff for each independently reviewed synthetic variant.
-- No new commercial grants, inventory writes, or public route changes.
BEGIN;
DO $$ BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'franchise_sandbox_only' USING ERRCODE='42501';
  END IF;
  -- Do not silently relabel immutable prior handoffs.
  IF EXISTS(SELECT 1 FROM marketplace.franchise_reviewed_listing_handoffs old
    JOIN marketplace.city_p0_reviewed_variant_drafts v ON v.listing_id=old.listing_id) THEN
    RAISE EXCEPTION 'city_variant_handoff_existing_binding_requires_review' USING ERRCODE='55000';
  END IF;
END $$;
ALTER TABLE marketplace.franchise_reviewed_listing_handoffs
  ADD COLUMN city_variant_listing_id uuid REFERENCES marketplace.city_p0_reviewed_variant_drafts(listing_id),
  ADD CONSTRAINT city_variant_handoff_listing_binding CHECK (city_variant_listing_id IS NULL OR city_variant_listing_id=listing_id),
  DROP CONSTRAINT franchise_reviewed_listing_handoffs_draft_id_revision_key;
CREATE UNIQUE INDEX franchise_reviewed_legacy_draft_revision_unique
  ON marketplace.franchise_reviewed_listing_handoffs(draft_id,revision) WHERE city_variant_listing_id IS NULL;
CREATE UNIQUE INDEX franchise_reviewed_city_variant_unique
  ON marketplace.franchise_reviewed_listing_handoffs(draft_id,revision,city_variant_listing_id) WHERE city_variant_listing_id IS NOT NULL;

-- Internal, target-specific gate on the existing canonical eligibility views.
-- It does not reserve stock; normal P0 checkout still performs atomic holds.
CREATE FUNCTION marketplace.city_p0_test_variant_has_current_pickup_stock(p_listing_id uuid,p_pickup_approval_id uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,marketplace,pg_temp AS $$
  SELECT current_database() ~ '^gramsetu_stock_test_[0-9a-f]{12}$' AND EXISTS(
    SELECT 1 FROM marketplace.eligible_catalogue_listings visible
    JOIN marketplace.partner_pickup_site_approvals pickup ON pickup.id=p_pickup_approval_id
      AND pickup.seller_organisation_id=visible.organisation_id AND pickup.product_sku_id=visible.product_sku_id
    JOIN marketplace.eligible_catalogue_routes eligible ON eligible.product_sku_id=visible.product_sku_id
      AND eligible.organisation_id=visible.organisation_id AND eligible.partner_type='LOCAL_STORE'
    JOIN marketplace.fulfilment_routes route ON route.id=eligible.route_id AND route.inventory_location_id=pickup.pickup_location_id
    JOIN marketplace.service_areas area ON area.id=route.service_area_id AND area.partner_profile_id=pickup.pickup_partner_id
    JOIN marketplace.inventory_locations site ON site.id=pickup.pickup_location_id
    JOIN marketplace.partner_profiles partner ON partner.id=pickup.pickup_partner_id AND partner.organisation_id=site.organisation_id
      AND partner.partner_type='LOCAL_STORE' AND partner.capability_status='ACTIVE'
    JOIN marketplace.organisations counter ON counter.id=partner.organisation_id AND counter.organisation_type='FRANCHISE_OPERATOR'
      AND counter.organisation_status IN ('VERIFIED','ACTIVE')
    JOIN marketplace.franchise_sandbox_pickup_counter_assignments assignment ON assignment.pickup_approval_id=pickup.id AND assignment.revoked_at IS NULL
    JOIN marketplace.organisation_members member ON member.id=assignment.organisation_member_id
      AND member.organisation_id=counter.id AND member.member_role='PARTNER_OPERATOR' AND member.membership_status='ACTIVE'
    JOIN marketplace.franchise_sandbox_pickup_terms terms ON terms.listing_id=visible.listing_id AND terms.pickup_approval_id=pickup.id AND terms.enabled
    WHERE visible.listing_id=p_listing_id AND pickup.approval_status='VERIFIED' AND site.location_status='ACTIVE'
      AND site.organisation_id<>visible.organisation_id AND eligible.quantity_available>0
  );
$$;

CREATE OR REPLACE FUNCTION marketplace.approve_franchise_reviewed_listing(
  p_draft_id uuid,p_revision integer,p_listing_id uuid,p_reviewed_sku_id uuid,p_pickup_approval_id uuid,p_confirmed boolean
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_draft marketplace.listing_drafts;
  v_reviewer uuid;
  v_match record;
  v_saved marketplace.franchise_reviewed_listing_handoffs;
  v_variant marketplace.city_p0_reviewed_variant_drafts;
  v_city_variant_listing_id uuid;
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'franchise_sandbox_only' USING ERRCODE='42501';
  END IF;
  PERFORM 1 FROM marketplace.platform_roles WHERE user_id=v_actor
    AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'franchise_listing_approval_role_required' USING ERRCODE='42501'; END IF;
  IF p_confirmed IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'franchise_listing_confirmation_required' USING ERRCODE='22023';
  END IF;
  -- New synthetic variants may each have a handoff, but only through
  -- their exact existing reviewed-variant binding. Legacy drafts may still
  -- have one handoff total; do not let either mode relabel the other.
  SELECT * INTO v_variant FROM marketplace.city_p0_reviewed_variant_drafts WHERE listing_id=p_listing_id;
  IF FOUND THEN
    IF (v_variant.draft_id,v_variant.revision,v_variant.sku_id) IS DISTINCT FROM
       (p_draft_id,p_revision,p_reviewed_sku_id) THEN
      RAISE EXCEPTION 'franchise_listing_variant_binding_required' USING ERRCODE='55000';
    END IF;
    v_city_variant_listing_id:=v_variant.listing_id;
    -- The canonical evidence writer locks intake before draft, so retain
    -- that order for this new path. Legacy path below is unchanged.
    PERFORM marketplace.lock_city_p0_test_variant_evidence_scope(p_listing_id);
    IF NOT marketplace.city_p0_test_variant_evidence_is_current(p_listing_id) THEN
      RAISE EXCEPTION 'franchise_listing_variant_evidence_not_current' USING ERRCODE='55000';
    END IF;
    IF EXISTS(SELECT 1 FROM marketplace.franchise_reviewed_listing_handoffs h
      WHERE h.draft_id=p_draft_id AND h.revision=p_revision AND h.city_variant_listing_id IS NULL) THEN
      RAISE EXCEPTION 'franchise_listing_handoff_already_bound' USING ERRCODE='55000';
    END IF;
  ELSIF EXISTS(SELECT 1 FROM marketplace.city_p0_reviewed_variant_drafts
        WHERE draft_id=p_draft_id AND revision=p_revision) THEN
    RAISE EXCEPTION 'franchise_listing_variant_binding_required' USING ERRCODE='55000';
  END IF;
  SELECT * INTO v_draft FROM marketplace.listing_drafts WHERE id=p_draft_id FOR UPDATE;
  IF NOT FOUND OR v_draft.latest_revision IS DISTINCT FROM p_revision THEN
    RAISE EXCEPTION 'franchise_listing_revision_changed' USING ERRCODE='55000';
  END IF;
  SELECT review.reviewer_user_id INTO v_reviewer
    FROM marketplace.listing_draft_reviews review
    JOIN marketplace.listing_draft_revisions authored USING (draft_id,revision)
   WHERE review.draft_id=p_draft_id AND review.revision=p_revision AND review.decision='REVIEWED'
     AND authored.submitted AND authored.evidence_reference IS NOT NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'franchise_listing_review_required' USING ERRCODE='55000'; END IF;
  IF v_actor=v_reviewer OR EXISTS (SELECT 1 FROM marketplace.listing_draft_revisions
                                    WHERE draft_id=p_draft_id AND author_user_id=v_actor) THEN
    RAISE EXCEPTION 'franchise_listing_independent_approval_required' USING ERRCODE='42501';
  END IF;
  SELECT sku.id AS sku_id,origin.id AS origin_id,to_jsonb(spec) AS specification,
         to_jsonb(sku) AS sku_snapshot,source.id AS source_id,pickup.pickup_location_id AS pickup_site,
         pickup.pickup_partner_id AS pickup_partner INTO v_match
    FROM marketplace.seller_listings listing
    JOIN marketplace.product_skus sku ON sku.id=listing.product_sku_id AND sku.id=p_reviewed_sku_id
    JOIN marketplace.inventory_locations author_site ON author_site.id=v_draft.location_id
      AND author_site.organisation_id=v_draft.organisation_id AND author_site.location_status='ACTIVE'
    JOIN marketplace.catalogue_families family ON family.id=sku.catalogue_family_id
    JOIN marketplace.product_specifications spec ON spec.product_sku_id=sku.id
    JOIN marketplace.origin_claims origin ON origin.id=listing.origin_claim_id
      AND origin.organisation_id=listing.organisation_id AND origin.product_sku_id=sku.id
    JOIN marketplace.producer_sites source ON source.id=origin.producer_site_id
      AND source.organisation_id=origin.organisation_id
    JOIN marketplace.franchise_sandbox_pickup_terms terms ON terms.listing_id=listing.id
    JOIN marketplace.partner_pickup_site_approvals pickup ON pickup.id=terms.pickup_approval_id
      AND pickup.product_sku_id=sku.id AND pickup.seller_organisation_id=listing.organisation_id
   WHERE listing.id=p_listing_id AND pickup.id=p_pickup_approval_id AND terms.enabled
     AND listing.organisation_id=v_draft.organisation_id AND family.id=v_draft.catalogue_family_id
     AND listing.listing_status='PUBLISHED' AND listing.published_at<=clock_timestamp()
     AND family.family_status<>'ARCHIVED' AND sku.product_status='ACTIVE'
     AND spec.reviewed_status='APPROVED' AND origin.claim_status='VERIFIED' AND source.site_status='VERIFIED'
     AND pickup.approval_status='VERIFIED'
   FOR SHARE OF listing,sku,author_site,family,spec,origin,source,terms,pickup;
  IF NOT FOUND THEN RAISE EXCEPTION 'franchise_listing_canonical_match_required' USING ERRCODE='55000'; END IF;
  IF v_city_variant_listing_id IS NOT NULL AND
       NOT marketplace.city_p0_test_variant_has_current_pickup_stock(p_listing_id,p_pickup_approval_id) THEN
    RAISE EXCEPTION 'franchise_listing_variant_pickup_stock_required' USING ERRCODE='55000';
  END IF;

  SELECT * INTO v_saved FROM marketplace.franchise_reviewed_listing_handoffs
   WHERE draft_id=p_draft_id AND revision=p_revision AND city_variant_listing_id IS NOT DISTINCT FROM v_city_variant_listing_id;
  IF FOUND THEN
    IF (v_saved.listing_id,v_saved.sku_id,v_saved.origin_claim_id,v_saved.pickup_approval_id,
        v_saved.source_site_id,v_saved.pickup_site_id,v_saved.pickup_partner_id,
        v_saved.sku_snapshot,v_saved.specification_snapshot)
       IS DISTINCT FROM (p_listing_id,v_match.sku_id,v_match.origin_id,p_pickup_approval_id,
                         v_match.source_id,v_match.pickup_site,v_match.pickup_partner,
                         v_match.sku_snapshot,v_match.specification) THEN
      RAISE EXCEPTION 'franchise_listing_handoff_already_bound' USING ERRCODE='55000';
    END IF;
    RETURN v_saved.id;
  END IF;
  INSERT INTO marketplace.franchise_reviewed_listing_handoffs
    (draft_id,revision,listing_id,sku_id,origin_claim_id,pickup_approval_id,source_site_id,pickup_site_id,
     pickup_partner_id,sku_snapshot,specification_snapshot,approved_by,city_variant_listing_id)
  VALUES (p_draft_id,p_revision,p_listing_id,v_match.sku_id,v_match.origin_id,p_pickup_approval_id,
    v_match.source_id,v_match.pickup_site,v_match.pickup_partner,v_match.sku_snapshot,v_match.specification,v_actor,v_city_variant_listing_id)
  RETURNING * INTO v_saved;
  RETURN v_saved.id;
END;
$$;

-- A newer draft, changed specification or relinked origin requires a fresh independent handoff.
CREATE OR REPLACE FUNCTION marketplace.current_franchise_reviewed_listing(p_handoff_id uuid)
RETURNS marketplace.franchise_reviewed_listing_handoffs LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp
AS $$
DECLARE
  v_handoff marketplace.franchise_reviewed_listing_handoffs;
BEGIN
  SELECT handoff.* INTO v_handoff
    FROM marketplace.franchise_reviewed_listing_handoffs handoff
    JOIN marketplace.listing_drafts draft ON draft.id=handoff.draft_id AND draft.latest_revision=handoff.revision
    JOIN marketplace.seller_listings listing ON listing.id=handoff.listing_id
      AND listing.organisation_id=draft.organisation_id AND listing.origin_claim_id=handoff.origin_claim_id
      AND listing.product_sku_id=handoff.sku_id
    JOIN marketplace.product_skus sku ON sku.id=handoff.sku_id AND sku.catalogue_family_id=draft.catalogue_family_id
    JOIN marketplace.inventory_locations author_site ON author_site.id=draft.location_id
      AND author_site.organisation_id=draft.organisation_id AND author_site.location_status='ACTIVE'
    JOIN marketplace.origin_claims origin ON origin.id=handoff.origin_claim_id AND origin.producer_site_id=handoff.source_site_id
    JOIN marketplace.partner_pickup_site_approvals pickup ON pickup.id=handoff.pickup_approval_id
      AND pickup.pickup_location_id=handoff.pickup_site_id AND pickup.pickup_partner_id=handoff.pickup_partner_id
    JOIN marketplace.catalogue_families family ON family.id=sku.catalogue_family_id AND family.family_status<>'ARCHIVED'
    JOIN marketplace.product_specifications spec ON spec.product_sku_id=handoff.sku_id
   WHERE handoff.id=p_handoff_id AND to_jsonb(spec)=handoff.specification_snapshot
     AND to_jsonb(sku)=handoff.sku_snapshot
   FOR SHARE OF draft,listing,sku,author_site,origin,pickup,family,spec;
  IF NOT FOUND THEN RAISE EXCEPTION 'franchise_listing_handoff_unavailable' USING ERRCODE='55000'; END IF;
  IF v_handoff.city_variant_listing_id IS NOT NULL AND
     (NOT marketplace.city_p0_test_variant_evidence_is_current(v_handoff.listing_id) OR
      NOT marketplace.city_p0_test_variant_has_current_pickup_stock(v_handoff.listing_id,v_handoff.pickup_approval_id)) THEN
    RAISE EXCEPTION 'franchise_listing_handoff_unavailable' USING ERRCODE='55000';
  END IF;
  RETURN v_handoff;
END;
$$;

REVOKE ALL ON FUNCTION marketplace.city_p0_test_variant_has_current_pickup_stock(uuid,uuid),
  marketplace.current_franchise_reviewed_listing(uuid) FROM PUBLIC,anonymous,authenticated;
REVOKE ALL ON FUNCTION marketplace.approve_franchise_reviewed_listing(uuid,integer,uuid,uuid,uuid,boolean) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.approve_franchise_reviewed_listing(uuid,integer,uuid,uuid,uuid,boolean) TO authenticated;
COMMIT;
