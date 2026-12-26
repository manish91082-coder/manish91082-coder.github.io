-- Disposable City operational catalogue: read-only discovery of actual reviewed
-- admitted ART handoffs alongside unchanged fixed samples. No new grants,
-- no stock/listing writes, no additional commercial activation.
BEGIN;
DO $$ BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'franchise_sandbox_only' USING ERRCODE='42501';
  END IF;
END $$;
CREATE OR REPLACE FUNCTION marketplace.list_franchise_p0_catalogue()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE
  v_sample marketplace.franchise_p0_catalogue;
  v_pack jsonb;
  v_variants jsonb;
  v_cards jsonb := '[]'::jsonb;
  v_auto jsonb;
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'franchise_sandbox_only' USING ERRCODE='42501';
  END IF;
  FOR v_sample IN SELECT * FROM marketplace.franchise_p0_catalogue ORDER BY division LOOP
    v_pack := marketplace.franchise_p0_catalogue_pack(v_sample.handoff_id,v_sample.safety_label);
    IF v_pack IS NULL THEN CONTINUE; END IF;
    SELECT coalesce(jsonb_agg(variant_pack.pack ORDER BY variant.position),'[]'::jsonb) INTO v_variants
      FROM marketplace.franchise_p0_catalogue_variants variant
      JOIN marketplace.franchise_reviewed_listing_handoffs base ON base.id=v_sample.handoff_id
      JOIN marketplace.franchise_reviewed_listing_handoffs reviewed ON reviewed.id=variant.handoff_id
        AND reviewed.sku_id<>base.sku_id AND reviewed.pickup_site_id=base.pickup_site_id
        AND reviewed.pickup_partner_id=base.pickup_partner_id
        AND reviewed.sku_snapshot->>'catalogue_family_id'=base.sku_snapshot->>'catalogue_family_id'
      JOIN marketplace.seller_listings base_listing ON base_listing.id=base.listing_id
      JOIN marketplace.seller_listings variant_listing ON variant_listing.id=reviewed.listing_id
        AND variant_listing.organisation_id=base_listing.organisation_id
      CROSS JOIN LATERAL marketplace.franchise_p0_catalogue_pack(variant.handoff_id,variant.safety_label) AS variant_pack(pack)
      WHERE variant.division=v_sample.division AND variant_pack.pack IS NOT NULL;
    v_cards := v_cards || jsonb_build_array(v_pack || jsonb_build_object('division',v_sample.division,'variants',v_variants));
  END LOOP;
  -- Dynamic ART only: require a reviewed admitted City variant, canonical
  -- eligibility at its assigned counter, a current pickup offer, and active
  -- independent Operations approver. Explicit legacy/sample bindings remain
  -- unchanged and cannot reappear through the dynamic path.
  WITH candidates AS MATERIALIZED (
    SELECT h.id,h.draft_id,h.revision,d.catalogue_family_id,d.organisation_id,
      h.pickup_site_id,h.pickup_partner_id,h.approved_at
    FROM marketplace.franchise_reviewed_listing_handoffs h
    JOIN marketplace.city_p0_reviewed_variant_drafts v ON v.listing_id=h.city_variant_listing_id
      AND v.draft_id=h.draft_id AND v.revision=h.revision AND v.sku_id=h.sku_id
    JOIN marketplace.listing_drafts d ON d.id=h.draft_id AND d.latest_revision=h.revision
    JOIN marketplace.product_skus s ON s.id=h.sku_id AND s.catalogue_family_id=d.catalogue_family_id
      AND s.category_code='ART' AND s.product_status='ACTIVE'
    WHERE EXISTS (SELECT 1 FROM marketplace.platform_roles r WHERE r.user_id=h.approved_by
      AND r.platform_role='OPERATIONS_ADMIN' AND r.revoked_at IS NULL)
      AND NOT EXISTS (SELECT 1 FROM marketplace.franchise_p0_catalogue c WHERE c.handoff_id=h.id)
      AND NOT EXISTS (SELECT 1 FROM marketplace.franchise_p0_catalogue_variants c WHERE c.handoff_id=h.id)
      AND marketplace.city_p0_test_variant_evidence_is_current(h.listing_id)
      AND marketplace.city_p0_test_variant_has_current_pickup_stock(h.listing_id,h.pickup_approval_id)
    ORDER BY h.approved_at,h.id LIMIT 60
  ), packs AS MATERIALIZED (
    SELECT c.*, marketplace.franchise_p0_catalogue_pack(c.id,'Synthetic QA non-food') AS pack
    FROM candidates c
  ), ranked AS (
    SELECT p.*, row_number() OVER (
      PARTITION BY draft_id,revision,catalogue_family_id,organisation_id,pickup_site_id,pickup_partner_id
      ORDER BY approved_at,id) AS position
    FROM packs p
    WHERE pack IS NOT NULL AND jsonb_typeof(pack->'unit_price')='number'
      AND (pack->>'unit_price')::numeric>0 AND nullif(btrim(pack->>'pickup_site'),'') IS NOT NULL
  ), grouped AS (
    SELECT draft_id,revision,catalogue_family_id,organisation_id,pickup_site_id,pickup_partner_id,
      (position-1)/5 AS pack_group, min(approved_at) AS first_approved,
      jsonb_agg(pack ORDER BY position) AS pack_list
    FROM ranked
    GROUP BY draft_id,revision,catalogue_family_id,organisation_id,pickup_site_id,pickup_partner_id,(position-1)/5
  ), limited AS (
    SELECT * FROM grouped
    ORDER BY first_approved,draft_id,revision,catalogue_family_id,organisation_id,pickup_site_id,pickup_partner_id,pack_group
    LIMIT 9
  )
  SELECT coalesce(jsonb_agg((pack_list->0) || jsonb_build_object(
      'division','arts-crafts','variants',pack_list-0)
      ORDER BY first_approved,draft_id,revision,catalogue_family_id,organisation_id,pickup_site_id,pickup_partner_id,pack_group),'[]'::jsonb)
    INTO v_auto FROM limited;
  RETURN v_cards || v_auto;
END;
$$;
COMMIT;
