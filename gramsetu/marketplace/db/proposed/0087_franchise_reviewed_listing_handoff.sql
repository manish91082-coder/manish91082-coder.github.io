-- Link a reviewed producer-side draft to an existing synthetic offer and a city pickup centre.
BEGIN;

CREATE TABLE marketplace.franchise_reviewed_listing_handoffs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  draft_id uuid NOT NULL,
  revision integer NOT NULL,
  listing_id uuid NOT NULL REFERENCES marketplace.seller_listings(id),
  sku_id uuid NOT NULL REFERENCES marketplace.product_skus(id),
  origin_claim_id uuid NOT NULL REFERENCES marketplace.origin_claims(id),
  pickup_approval_id uuid NOT NULL REFERENCES marketplace.partner_pickup_site_approvals(id),
  source_site_id uuid NOT NULL REFERENCES marketplace.producer_sites(id),
  pickup_site_id uuid NOT NULL REFERENCES marketplace.inventory_locations(id),
  pickup_partner_id uuid NOT NULL REFERENCES marketplace.partner_profiles(id),
  sku_snapshot jsonb NOT NULL,
  specification_snapshot jsonb NOT NULL,
  approved_by uuid NOT NULL REFERENCES neon_auth."user"(id),
  approved_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (draft_id,revision) REFERENCES marketplace.listing_draft_reviews(draft_id,revision),
  UNIQUE (draft_id,revision)
);

CREATE TABLE marketplace.franchise_reviewed_listing_orders (
  order_id uuid PRIMARY KEY REFERENCES marketplace.franchise_sandbox_pickup_submissions(order_id),
  handoff_id uuid NOT NULL REFERENCES marketplace.franchise_reviewed_listing_handoffs(id)
);

ALTER TABLE marketplace.franchise_reviewed_listing_handoffs ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.franchise_reviewed_listing_orders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.franchise_reviewed_listing_handoffs,marketplace.franchise_reviewed_listing_orders
  FROM PUBLIC,anonymous,authenticated;
CREATE TRIGGER franchise_reviewed_listing_handoffs_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.franchise_reviewed_listing_handoffs
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();
CREATE TRIGGER franchise_reviewed_listing_orders_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.franchise_reviewed_listing_orders
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();

CREATE FUNCTION marketplace.approve_franchise_reviewed_listing(
  p_draft_id uuid,p_revision integer,p_listing_id uuid,p_reviewed_sku_id uuid,p_pickup_approval_id uuid,p_confirmed boolean
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_draft marketplace.listing_drafts;
  v_reviewer uuid;
  v_match record;
  v_saved marketplace.franchise_reviewed_listing_handoffs;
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

  SELECT * INTO v_saved FROM marketplace.franchise_reviewed_listing_handoffs
   WHERE draft_id=p_draft_id AND revision=p_revision;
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
     pickup_partner_id,sku_snapshot,specification_snapshot,approved_by)
  VALUES (p_draft_id,p_revision,p_listing_id,v_match.sku_id,v_match.origin_id,p_pickup_approval_id,
    v_match.source_id,v_match.pickup_site,v_match.pickup_partner,v_match.sku_snapshot,v_match.specification,v_actor)
  RETURNING * INTO v_saved;
  RETURN v_saved.id;
END;
$$;

-- A newer draft, changed specification or relinked origin requires a fresh independent handoff.
CREATE FUNCTION marketplace.current_franchise_reviewed_listing(p_handoff_id uuid)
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
  RETURN v_handoff;
END;
$$;

CREATE FUNCTION marketplace.list_my_reviewed_franchise_pickups(p_handoff_id uuid,p_quantity integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
DECLARE
  v_handoff marketplace.franchise_reviewed_listing_handoffs;
  v_options jsonb;
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'franchise_sandbox_only' USING ERRCODE='42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM marketplace.customer_profiles WHERE user_id=auth.uid()) THEN
    RAISE EXCEPTION 'franchise_sandbox_customer_required' USING ERRCODE='42501';
  END IF;
  IF p_quantity IS NULL OR p_quantity<=0 THEN
    RAISE EXCEPTION 'franchise_sandbox_quantity_required' USING ERRCODE='22023';
  END IF;
  v_handoff := marketplace.current_franchise_reviewed_listing(p_handoff_id);
  SELECT COALESCE(jsonb_agg(choices.quote ORDER BY choices.opens_at,choices.id),'[]'::jsonb)
    INTO v_options FROM (
      SELECT slot.opens_at,slot.id,option.quote
        FROM marketplace.partner_pickup_site_approvals pickup
        JOIN marketplace.assisted_pickup_slots slot ON slot.pickup_location_id=pickup.pickup_location_id
        JOIN marketplace.franchise_sandbox_pickup_counter_assignments assignment ON assignment.pickup_approval_id=pickup.id
        JOIN marketplace.organisation_members member ON member.id=assignment.organisation_member_id
        JOIN marketplace.inventory_locations centre ON centre.id=pickup.pickup_location_id
        CROSS JOIN LATERAL (
          SELECT marketplace.franchise_sandbox_pickup_quote(v_handoff.listing_id,pickup.id,slot.id,p_quantity) AS quote OFFSET 0
        ) option
       WHERE pickup.id=v_handoff.pickup_approval_id AND member.organisation_id=centre.organisation_id
         AND assignment.revoked_at IS NULL AND member.membership_status='ACTIVE' AND member.member_role='PARTNER_OPERATOR'
         AND option.quote IS NOT NULL
       ORDER BY slot.opens_at,slot.id LIMIT 20
    ) choices;
  RETURN v_options;
END;
$$;

CREATE FUNCTION marketplace.read_my_reviewed_franchise_pickup(
  p_handoff_id uuid,p_slot_id uuid,p_quantity integer
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
DECLARE
  v_quote jsonb;
BEGIN
  SELECT option INTO v_quote
    FROM jsonb_array_elements(marketplace.list_my_reviewed_franchise_pickups(p_handoff_id,p_quantity)) option
   WHERE option->>'pickup_slot_id'=p_slot_id::text;
  IF NOT FOUND THEN RAISE EXCEPTION 'franchise_listing_handoff_unavailable' USING ERRCODE='55000'; END IF;
  RETURN v_quote;
END;
$$;

CREATE FUNCTION marketplace.submit_my_reviewed_franchise_pickup(
  p_handoff_id uuid,p_request_id uuid,p_pickup_approval_id uuid,p_reviewed_quote jsonb,p_confirmed boolean
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
DECLARE
  v_customer uuid;
  v_order uuid;
  v_handoff marketplace.franchise_reviewed_listing_handoffs;
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'franchise_sandbox_only' USING ERRCODE='42501';
  END IF;
  IF p_handoff_id IS NULL OR p_request_id IS NULL OR p_confirmed IS DISTINCT FROM true
      OR jsonb_typeof(p_reviewed_quote) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'franchise_sandbox_confirmation_required' USING ERRCODE='22023';
  END IF;
  SELECT id INTO v_customer FROM marketplace.customer_profiles WHERE user_id=auth.uid() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'franchise_sandbox_customer_required' USING ERRCODE='42501'; END IF;
  SELECT order_id INTO v_order FROM marketplace.franchise_sandbox_pickup_submissions
   WHERE customer_profile_id=v_customer AND request_id=p_request_id;
  IF FOUND THEN
    IF NOT EXISTS (SELECT 1 FROM marketplace.franchise_reviewed_listing_orders
                   WHERE order_id=v_order AND handoff_id=p_handoff_id) THEN
      RAISE EXCEPTION 'franchise_sandbox_conflicting_confirmation' USING ERRCODE='22023';
    END IF;
    RETURN marketplace.submit_my_franchise_sandbox_pickup(p_request_id,p_pickup_approval_id,p_reviewed_quote,p_confirmed);
  END IF;
  v_handoff := marketplace.current_franchise_reviewed_listing(p_handoff_id);
  IF v_handoff.pickup_approval_id IS DISTINCT FROM p_pickup_approval_id
      OR v_handoff.listing_id::text IS DISTINCT FROM p_reviewed_quote->>'listing_id' THEN
    RAISE EXCEPTION 'franchise_listing_handoff_mismatch' USING ERRCODE='22023';
  END IF;
  v_order := marketplace.submit_my_franchise_sandbox_pickup(p_request_id,p_pickup_approval_id,p_reviewed_quote,p_confirmed);
  INSERT INTO marketplace.franchise_reviewed_listing_orders (order_id,handoff_id) VALUES (v_order,p_handoff_id);
  RETURN v_order;
END;
$$;

-- A linked order cannot move to a new counter before that destination is independently approved.
CREATE FUNCTION marketplace.keep_franchise_reviewed_pickup_centre()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM marketplace.franchise_reviewed_listing_orders WHERE order_id=NEW.original_order_id) THEN
    RAISE EXCEPTION 'franchise_reviewed_destination_approval_required' USING ERRCODE='55000';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER franchise_reviewed_pickup_centre_requires_approval
BEFORE INSERT ON marketplace.franchise_pickup_centre_changes
FOR EACH ROW EXECUTE FUNCTION marketplace.keep_franchise_reviewed_pickup_centre();

REVOKE ALL ON FUNCTION marketplace.approve_franchise_reviewed_listing(uuid,integer,uuid,uuid,uuid,boolean),
  marketplace.current_franchise_reviewed_listing(uuid),
  marketplace.keep_franchise_reviewed_pickup_centre(),
  marketplace.list_my_reviewed_franchise_pickups(uuid,integer),
  marketplace.read_my_reviewed_franchise_pickup(uuid,uuid,integer),
  marketplace.submit_my_reviewed_franchise_pickup(uuid,uuid,uuid,jsonb,boolean)
  FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.approve_franchise_reviewed_listing(uuid,integer,uuid,uuid,uuid,boolean),
  marketplace.list_my_reviewed_franchise_pickups(uuid,integer),
  marketplace.read_my_reviewed_franchise_pickup(uuid,uuid,integer),
  marketplace.submit_my_reviewed_franchise_pickup(uuid,uuid,uuid,jsonb,boolean)
  TO authenticated;

COMMIT;
