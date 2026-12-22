-- Independently reviewed portions of a disposable city pickup plan.
BEGIN;
DO $$
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'split_pickup_requires_disposable_database' USING ERRCODE='42501';
  END IF;
END;
$$;

CREATE TABLE marketplace.franchise_p0_split_pickup_plans (
  id uuid PRIMARY KEY,
  customer_profile_id uuid NOT NULL REFERENCES marketplace.customer_profiles(id)
);

CREATE TABLE marketplace.franchise_p0_split_pickup_parts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id uuid NOT NULL REFERENCES marketplace.franchise_p0_split_pickup_plans(id),
  position smallint NOT NULL CHECK (position BETWEEN 1 AND 4),
  handoff_id uuid NOT NULL REFERENCES marketplace.franchise_reviewed_listing_handoffs(id),
  slot_id uuid NOT NULL REFERENCES marketplace.assisted_pickup_slots(id),
  quantity integer NOT NULL CHECK (quantity>0),
  request_id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  UNIQUE (plan_id,position),
  UNIQUE (plan_id,handoff_id)
);

CREATE TABLE marketplace.franchise_p0_split_pickup_confirmations (
  part_id uuid PRIMARY KEY REFERENCES marketplace.franchise_p0_split_pickup_parts(id),
  order_id uuid NOT NULL UNIQUE REFERENCES marketplace.franchise_p0_orders(order_id),
  reviewed jsonb NOT NULL,
  confirmed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

ALTER TABLE marketplace.franchise_p0_split_pickup_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.franchise_p0_split_pickup_parts ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.franchise_p0_split_pickup_confirmations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.franchise_p0_split_pickup_plans,marketplace.franchise_p0_split_pickup_parts,
  marketplace.franchise_p0_split_pickup_confirmations FROM PUBLIC,anonymous,authenticated;
CREATE TRIGGER franchise_p0_split_pickup_confirmations_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.franchise_p0_split_pickup_confirmations
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();

CREATE FUNCTION marketplace.franchise_p0_split_pickup_owner(p_plan_id uuid)
RETURNS void LANGUAGE plpgsql STABLE SET search_path=pg_catalog,marketplace,pg_temp AS $$
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' OR NOT EXISTS (
    SELECT 1 FROM marketplace.franchise_p0_split_pickup_plans plan
    JOIN marketplace.customer_profiles customer ON customer.id=plan.customer_profile_id AND customer.user_id=auth.uid()
    JOIN marketplace.franchise_p0_buyer_terms terms ON terms.customer_profile_id=customer.id
    WHERE plan.id=p_plan_id
  ) THEN RAISE EXCEPTION 'split_pickup_plan_unavailable' USING ERRCODE='42501'; END IF;
END;
$$;

CREATE FUNCTION marketplace.franchise_p0_split_pickup_terms(p_part marketplace.franchise_p0_split_pickup_parts)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE
  v_handoff marketplace.franchise_reviewed_listing_handoffs;
  v_estimate jsonb;
  v_quote jsonb;
  v_pack jsonb;
BEGIN
  BEGIN
    v_handoff := marketplace.current_franchise_reviewed_listing(p_part.handoff_id);
  EXCEPTION WHEN object_not_in_prerequisite_state THEN
    RETURN jsonb_build_object('part_id',p_part.id,'quantity',p_part.quantity,'status','PENDING');
  END;

  SELECT jsonb_build_object('product_name',v_handoff.sku_snapshot->'product_name','site',site.location_name,
    'opens_at',slot.opens_at,'closes_at',slot.closes_at,
    'total',listing.unit_price*p_part.quantity+terms.tax_total+terms.pickup_fee,'currency',listing.currency)
    INTO v_estimate
    FROM marketplace.seller_listings listing
    JOIN marketplace.franchise_sandbox_pickup_terms terms ON terms.listing_id=listing.id
      AND terms.pickup_approval_id=v_handoff.pickup_approval_id AND terms.enabled
    JOIN marketplace.inventory_locations site ON site.id=v_handoff.pickup_site_id
    JOIN marketplace.assisted_pickup_slots slot ON slot.pickup_location_id=site.id
   WHERE listing.id=v_handoff.listing_id AND slot.id=p_part.slot_id AND listing.listing_status='PUBLISHED'
     AND listing.unit_price>0 AND listing.currency='INR' AND slot.closes_at>statement_timestamp()
     AND listing.unit_price*p_part.quantity+terms.tax_total+terms.pickup_fee<=9999999999.99
     AND (listing.price_valid_from IS NULL OR listing.price_valid_from<=statement_timestamp())
     AND (listing.price_valid_until IS NULL OR listing.price_valid_until>statement_timestamp());

  BEGIN
    v_quote := marketplace.read_my_reviewed_franchise_pickup(p_part.handoff_id,p_part.slot_id,p_part.quantity);
    v_pack := marketplace.read_franchise_p0_pack(p_part.handoff_id);
  EXCEPTION WHEN object_not_in_prerequisite_state THEN
    RETURN jsonb_build_object('part_id',p_part.id,'quantity',p_part.quantity,'status','PENDING',
      'product_name',v_handoff.sku_snapshot->'product_name','estimate',v_estimate);
  END;

  RETURN jsonb_build_object('part_id',p_part.id,'quantity',p_part.quantity,'status','READY',
    'product_name',v_pack->'name','quote',v_quote,'pack',v_pack);
END;
$$;

CREATE FUNCTION marketplace.read_my_franchise_p0_split_pickup(p_plan_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
BEGIN
  PERFORM marketplace.franchise_p0_split_pickup_owner(p_plan_id);
  RETURN (SELECT coalesce(jsonb_agg(CASE WHEN confirmation.part_id IS NULL THEN marketplace.franchise_p0_split_pickup_terms(part)
    ELSE confirmation.reviewed || jsonb_build_object('status','SUBMITTED','order_id',confirmation.order_id) END
      ORDER BY part.position),'[]'::jsonb)
    FROM marketplace.franchise_p0_split_pickup_parts part
    LEFT JOIN marketplace.franchise_p0_split_pickup_confirmations confirmation ON confirmation.part_id=part.id
    WHERE part.plan_id=p_plan_id);
END;
$$;

CREATE FUNCTION marketplace.submit_my_franchise_p0_split_part(p_plan_id uuid,p_part_id uuid,p_reviewed jsonb,p_confirmed boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE
  v_part marketplace.franchise_p0_split_pickup_parts;
  v_saved marketplace.franchise_p0_split_pickup_confirmations;
  v_current jsonb;
  v_order uuid;
BEGIN
  PERFORM marketplace.franchise_p0_split_pickup_owner(p_plan_id);
  IF p_confirmed IS DISTINCT FROM true OR jsonb_typeof(p_reviewed) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'split_pickup_confirmation_required' USING ERRCODE='22023';
  END IF;
  SELECT * INTO v_part FROM marketplace.franchise_p0_split_pickup_parts WHERE id=p_part_id AND plan_id=p_plan_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'split_pickup_plan_unavailable' USING ERRCODE='42501'; END IF;
  SELECT * INTO v_saved FROM marketplace.franchise_p0_split_pickup_confirmations WHERE part_id=p_part_id;
  IF FOUND THEN
    IF v_saved.reviewed IS DISTINCT FROM p_reviewed THEN
      RAISE EXCEPTION 'split_pickup_conflicting_confirmation' USING ERRCODE='22023';
    END IF;
    RETURN v_saved.order_id;
  END IF;
  v_current := marketplace.franchise_p0_split_pickup_terms(v_part);
  IF v_current->>'status' IS DISTINCT FROM 'READY' OR v_current IS DISTINCT FROM p_reviewed THEN
    RAISE EXCEPTION 'split_pickup_terms_changed' USING ERRCODE='55000';
  END IF;
  v_order := marketplace.submit_my_franchise_p0_pickup(v_part.handoff_id,v_part.request_id,
    (v_current->'quote'->>'pickup_approval_id')::uuid,v_current->'quote',v_current->'pack',true);
  INSERT INTO marketplace.franchise_p0_split_pickup_confirmations (part_id,order_id,reviewed)
    VALUES (v_part.id,v_order,v_current);
  RETURN v_order;
END;
$$;

REVOKE ALL ON FUNCTION marketplace.franchise_p0_split_pickup_owner(uuid),
  marketplace.franchise_p0_split_pickup_terms(marketplace.franchise_p0_split_pickup_parts),
  marketplace.read_my_franchise_p0_split_pickup(uuid),marketplace.submit_my_franchise_p0_split_part(uuid,uuid,jsonb,boolean)
  FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.read_my_franchise_p0_split_pickup(uuid),
  marketplace.submit_my_franchise_p0_split_part(uuid,uuid,jsonb,boolean) TO authenticated;
COMMIT;
