-- Read-only offer review against a current, independently reviewed city pickup quote.
BEGIN;
DO $$
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'p0_offer_review_requires_disposable_database' USING ERRCODE='42501';
  END IF;
END;
$$;

CREATE TABLE marketplace.franchise_p0_test_offers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  handoff_id uuid NOT NULL REFERENCES marketplace.franchise_reviewed_listing_handoffs(id),
  slot_id uuid REFERENCES marketplace.assisted_pickup_slots(id),
  position smallint NOT NULL CHECK (position BETWEEN 1 AND 8),
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 120),
  minimum_quantity integer NOT NULL CHECK (minimum_quantity > 0),
  discount_minor bigint NOT NULL CHECK (discount_minor > 0),
  starts_at timestamptz NOT NULL CHECK (isfinite(starts_at)),
  ends_at timestamptz NOT NULL CHECK (isfinite(ends_at) AND ends_at > starts_at),
  review_status text NOT NULL CHECK (review_status IN ('PENDING','APPROVED','WITHDRAWN')),
  UNIQUE (handoff_id,position)
);
ALTER TABLE marketplace.franchise_p0_test_offers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.franchise_p0_test_offers FROM PUBLIC,anonymous,authenticated;

CREATE FUNCTION marketplace.review_my_franchise_p0_offers(
  p_handoff_id uuid,p_slot_id uuid,p_quantity integer,p_reviewed_quote jsonb,p_selected_offer jsonb DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
DECLARE
  v_quote jsonb;
  v_base_minor bigint;
  v_subtotal_minor bigint;
  v_offers jsonb;
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'p0_offer_review_requires_disposable_database' USING ERRCODE='42501';
  END IF;
  IF marketplace.read_my_franchise_p0_buyer() IS NULL THEN
    RAISE EXCEPTION 'franchise_p0_terms_required' USING ERRCODE='42501';
  END IF;
  v_quote := marketplace.read_my_reviewed_franchise_pickup(p_handoff_id,p_slot_id,p_quantity);
  IF v_quote IS NULL OR v_quote IS DISTINCT FROM p_reviewed_quote THEN
    RAISE EXCEPTION 'franchise_p0_offer_quote_changed' USING ERRCODE='55000';
  END IF;
  v_base_minor := ((v_quote->>'grand_total')::numeric * 100)::bigint;
  v_subtotal_minor := ((v_quote->>'subtotal')::numeric * 100)::bigint;
  SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id',offer.id,'title',offer.title,'minimum_quantity',offer.minimum_quantity,
      'discount_minor',offer.discount_minor,'payable_minor',v_base_minor-offer.discount_minor,
      'valid_until',offer.ends_at,'combinable',false
    ) ORDER BY offer.discount_minor DESC,offer.id),'[]'::jsonb)
    INTO v_offers FROM marketplace.franchise_p0_test_offers offer
   WHERE offer.handoff_id=p_handoff_id AND (offer.slot_id IS NULL OR offer.slot_id=p_slot_id)
     AND offer.review_status='APPROVED' AND offer.minimum_quantity<=p_quantity
     AND offer.starts_at<=statement_timestamp() AND offer.ends_at>statement_timestamp()
     AND offer.discount_minor<=v_subtotal_minor AND offer.discount_minor<v_base_minor;
  IF p_selected_offer IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_offers) AS available(snapshot) WHERE snapshot=p_selected_offer
  ) THEN
    RAISE EXCEPTION 'franchise_p0_offer_changed' USING ERRCODE='55000';
  END IF;

  RETURN jsonb_build_object(
    'base_total_minor',v_base_minor,'currency','INR','offers',v_offers,'selected',p_selected_offer
  );
END;
$$;
REVOKE ALL ON FUNCTION marketplace.review_my_franchise_p0_offers(uuid,uuid,integer,jsonb,jsonb) FROM PUBLIC,anonymous;
GRANT EXECUTE ON FUNCTION marketplace.review_my_franchise_p0_offers(uuid,uuid,integer,jsonb,jsonb) TO authenticated;
COMMIT;
