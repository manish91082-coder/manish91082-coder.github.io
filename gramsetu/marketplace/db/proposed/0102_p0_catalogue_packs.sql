-- Reviewed variants on a disposable city catalogue card.
BEGIN;
DO $$
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'franchise_p0_catalogue_packs_require_disposable_database' USING ERRCODE='42501';
  END IF;
END;
$$;

CREATE TABLE marketplace.franchise_p0_catalogue_variants (
  division text NOT NULL REFERENCES marketplace.franchise_p0_catalogue(division),
  handoff_id uuid NOT NULL UNIQUE REFERENCES marketplace.franchise_reviewed_listing_handoffs(id),
  position smallint NOT NULL CHECK (position BETWEEN 1 AND 4),
  safety_label text CHECK (safety_label IS NULL OR length(btrim(safety_label)) BETWEEN 1 AND 240),
  PRIMARY KEY (division,position)
);
ALTER TABLE marketplace.franchise_p0_catalogue_variants ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.franchise_p0_catalogue_variants FROM PUBLIC,anonymous,authenticated;

CREATE FUNCTION marketplace.franchise_p0_catalogue_pack(p_handoff_id uuid,p_safety_label text)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE
  v_review marketplace.franchise_reviewed_listing_handoffs;
  v_offer jsonb;
BEGIN
  BEGIN
    v_review := marketplace.current_franchise_reviewed_listing(p_handoff_id);
  EXCEPTION WHEN object_not_in_prerequisite_state THEN
    RETURN NULL;
  END;
  SELECT quote INTO v_offer FROM marketplace.assisted_pickup_slots slot
    CROSS JOIN LATERAL marketplace.franchise_sandbox_pickup_quote(v_review.listing_id,v_review.pickup_approval_id,slot.id,1) AS quote
    WHERE slot.pickup_location_id=v_review.pickup_site_id AND slot.slot_status='OPEN'
      AND slot.remaining_capacity>0 AND slot.closes_at>statement_timestamp() AND quote IS NOT NULL
    ORDER BY slot.opens_at,slot.id LIMIT 1;
  RETURN jsonb_build_object('handoff_id',v_review.id,'sku_code',v_review.sku_snapshot->>'sku_code',
    'product_name',v_review.sku_snapshot->>'product_name','net_quantity',v_review.sku_snapshot->'net_quantity',
    'quantity_unit',v_review.sku_snapshot->>'quantity_unit','safety_label',p_safety_label,
    'unit_price',v_offer->'unit_price','pickup_site',v_offer->>'pickup_site_name');
END;
$$;
REVOKE ALL ON FUNCTION marketplace.franchise_p0_catalogue_pack(uuid,text) FROM PUBLIC,anonymous,authenticated;

CREATE OR REPLACE FUNCTION marketplace.list_franchise_p0_catalogue()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE
  v_sample marketplace.franchise_p0_catalogue;
  v_pack jsonb;
  v_variants jsonb;
  v_cards jsonb := '[]'::jsonb;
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
  RETURN v_cards;
END;
$$;
COMMIT;
