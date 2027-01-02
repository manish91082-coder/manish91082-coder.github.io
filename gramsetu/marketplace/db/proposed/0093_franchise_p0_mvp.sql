-- P0 village-to-city order approval and proof in the disposable marketplace.
BEGIN;

DO $$
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'franchise_sandbox_only' USING ERRCODE='42501';
  END IF;
END;
$$;

CREATE TABLE marketplace.franchise_p0_buyer_terms (
  customer_profile_id uuid PRIMARY KEY REFERENCES marketplace.customer_profiles(id),
  id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  version text NOT NULL CHECK (version='P0-BUYER-1'),
  accepted_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE TABLE marketplace.franchise_p0_catalogue (
  division text PRIMARY KEY CHECK (division IN ('village-origin','local-food','arts-crafts')),
  handoff_id uuid NOT NULL UNIQUE REFERENCES marketplace.franchise_reviewed_listing_handoffs(id),
  safety_label text CHECK (safety_label IS NULL OR length(btrim(safety_label)) BETWEEN 1 AND 240)
);
ALTER TABLE marketplace.franchise_p0_catalogue ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.franchise_p0_catalogue FROM PUBLIC,anonymous,authenticated;

CREATE FUNCTION marketplace.list_franchise_p0_catalogue()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
DECLARE
  v_sample record;
  v_review marketplace.franchise_reviewed_listing_handoffs;
  v_offer jsonb;
  v_cards jsonb := '[]'::jsonb;
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'franchise_sandbox_only' USING ERRCODE='42501';
  END IF;
  FOR v_sample IN SELECT division,handoff_id,safety_label FROM marketplace.franchise_p0_catalogue ORDER BY division LOOP
    BEGIN
      v_review := marketplace.current_franchise_reviewed_listing(v_sample.handoff_id);
    EXCEPTION WHEN object_not_in_prerequisite_state THEN
      CONTINUE;
    END;
    SELECT quote INTO v_offer FROM marketplace.assisted_pickup_slots slot
      CROSS JOIN LATERAL marketplace.franchise_sandbox_pickup_quote(v_review.listing_id,v_review.pickup_approval_id,slot.id,1) AS quote
      WHERE slot.pickup_location_id=v_review.pickup_site_id AND slot.slot_status='OPEN'
        AND slot.remaining_capacity>0 AND slot.closes_at>statement_timestamp() AND quote IS NOT NULL
      ORDER BY slot.opens_at,slot.id LIMIT 1;
    v_cards := v_cards || jsonb_build_array(jsonb_build_object(
      'division',v_sample.division,'handoff_id',v_sample.handoff_id,
      'sku_code',v_review.sku_snapshot->>'sku_code','product_name',v_review.sku_snapshot->>'product_name',
      'net_quantity',v_review.sku_snapshot->'net_quantity','quantity_unit',v_review.sku_snapshot->>'quantity_unit',
      'safety_label',v_sample.safety_label,'unit_price',v_offer->'unit_price','pickup_site',v_offer->>'pickup_site_name'
    ));
  END LOOP;
  RETURN v_cards;
END;
$$;

REVOKE ALL ON FUNCTION marketplace.list_franchise_p0_catalogue() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION marketplace.list_franchise_p0_catalogue() TO anonymous,authenticated;

CREATE TABLE marketplace.franchise_p0_orders (
  order_id uuid PRIMARY KEY REFERENCES marketplace.franchise_reviewed_listing_orders(order_id),
  reviewed_pack jsonb NOT NULL CHECK (jsonb_typeof(reviewed_pack)='object')
);

CREATE TABLE marketplace.franchise_p0_order_decisions (
  order_id uuid NOT NULL REFERENCES marketplace.franchise_p0_orders(order_id),
  decision text NOT NULL CHECK (decision IN ('ACCEPT','DECLINE','CANCEL')),
  actor_user_id uuid NOT NULL REFERENCES neon_auth."user"(id),
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (order_id,decision)
);

ALTER TABLE marketplace.franchise_p0_buyer_terms ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.franchise_p0_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.franchise_p0_order_decisions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.franchise_p0_buyer_terms,marketplace.franchise_p0_orders,marketplace.franchise_p0_order_decisions
  FROM PUBLIC,anonymous,authenticated;
CREATE TRIGGER franchise_p0_buyer_terms_append_only BEFORE UPDATE OR DELETE OR TRUNCATE
ON marketplace.franchise_p0_buyer_terms FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();
CREATE TRIGGER franchise_p0_orders_append_only BEFORE UPDATE OR DELETE OR TRUNCATE
ON marketplace.franchise_p0_orders FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();
CREATE TRIGGER franchise_p0_order_decisions_append_only BEFORE UPDATE OR DELETE OR TRUNCATE
ON marketplace.franchise_p0_order_decisions FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();

CREATE FUNCTION marketplace.read_my_franchise_p0_buyer()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
  SELECT jsonb_build_object('profile_id',buyer.id,'owner_id',buyer.user_id,'card_id',terms.id,
    'version',terms.version,'accepted_at',terms.accepted_at)
  FROM marketplace.customer_profiles buyer
  JOIN marketplace.franchise_p0_buyer_terms terms ON terms.customer_profile_id=buyer.id
  WHERE current_database() ~ '^gramsetu_stock_test_[0-9a-f]{12}$' AND buyer.user_id=auth.uid();
$$;

CREATE FUNCTION marketplace.register_my_franchise_p0_buyer(p_version text,p_confirmed boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
DECLARE v_profile uuid;
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' OR auth.uid() IS NULL THEN
    RAISE EXCEPTION 'franchise_sandbox_customer_required' USING ERRCODE='42501';
  END IF;
  IF p_version IS DISTINCT FROM 'P0-BUYER-1' OR p_confirmed IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'franchise_p0_terms_required' USING ERRCODE='22023';
  END IF;
  INSERT INTO marketplace.customer_profiles(user_id) VALUES (auth.uid()) ON CONFLICT (user_id) DO NOTHING;
  SELECT id INTO STRICT v_profile FROM marketplace.customer_profiles WHERE user_id=auth.uid() FOR UPDATE;
  INSERT INTO marketplace.franchise_p0_buyer_terms(customer_profile_id,version)
  VALUES (v_profile,p_version) ON CONFLICT (customer_profile_id) DO NOTHING;
  RETURN marketplace.read_my_franchise_p0_buyer();
END;
$$;

CREATE FUNCTION marketplace.read_franchise_p0_pack(p_handoff_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
DECLARE
  v_handoff marketplace.franchise_reviewed_listing_handoffs;
  v_pack jsonb;
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' OR auth.uid() IS NULL THEN
    RAISE EXCEPTION 'franchise_sandbox_customer_required' USING ERRCODE='42501';
  END IF;
  v_handoff := marketplace.current_franchise_reviewed_listing(p_handoff_id);
  SELECT jsonb_build_object('sku_code',sku.sku_code,'name',sku.product_name,
    'net_quantity',sku.net_quantity,'quantity_unit',sku.quantity_unit)
    INTO STRICT v_pack FROM marketplace.product_skus sku WHERE sku.id=v_handoff.sku_id FOR SHARE;
  RETURN v_pack;
END;
$$;

CREATE FUNCTION marketplace.submit_my_franchise_p0_pickup(
  p_handoff_id uuid,p_request_id uuid,p_pickup_approval_id uuid,p_reviewed_quote jsonb,
  p_reviewed_pack jsonb,p_confirmed boolean
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
DECLARE
  v_customer uuid;
  v_order uuid;
  v_pack jsonb;
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'franchise_sandbox_only' USING ERRCODE='42501';
  END IF;
  SELECT buyer.id INTO v_customer FROM marketplace.customer_profiles buyer
    JOIN marketplace.franchise_p0_buyer_terms terms ON terms.customer_profile_id=buyer.id
    WHERE buyer.user_id=auth.uid() FOR UPDATE OF buyer;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'franchise_p0_terms_required' USING ERRCODE='42501';
  END IF;
  SELECT submission.order_id,p0.reviewed_pack INTO v_order,v_pack
    FROM marketplace.franchise_sandbox_pickup_submissions submission
    LEFT JOIN marketplace.franchise_p0_orders p0 ON p0.order_id=submission.order_id
    WHERE submission.customer_profile_id=v_customer AND submission.request_id=p_request_id;
  IF FOUND THEN
    IF v_pack IS NULL OR v_pack IS DISTINCT FROM p_reviewed_pack THEN
      RAISE EXCEPTION 'franchise_sandbox_conflicting_confirmation' USING ERRCODE='22023';
    END IF;
    RETURN marketplace.submit_my_reviewed_franchise_pickup(
      p_handoff_id,p_request_id,p_pickup_approval_id,p_reviewed_quote,p_confirmed);
  END IF;
  v_pack := marketplace.read_franchise_p0_pack(p_handoff_id);
  IF v_pack IS DISTINCT FROM p_reviewed_pack THEN
    RAISE EXCEPTION 'franchise_p0_pack_changed' USING ERRCODE='55000';
  END IF;
  v_order := marketplace.submit_my_reviewed_franchise_pickup(
    p_handoff_id,p_request_id,p_pickup_approval_id,p_reviewed_quote,p_confirmed);
  INSERT INTO marketplace.franchise_p0_orders(order_id,reviewed_pack) VALUES (v_order,v_pack);
  RETURN v_order;
END;
$$;

CREATE FUNCTION marketplace.decide_franchise_p0_order(p_order_id uuid,p_decision text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
DECLARE
  v_order record;
  v_actor uuid := auth.uid();
  v_prior uuid;
  v_line uuid;
BEGIN
  IF p_decision IS NULL OR p_decision NOT IN ('ACCEPT','DECLINE','CANCEL') THEN
    RAISE EXCEPTION 'franchise_p0_decision_invalid' USING ERRCODE='22023';
  END IF;
  SELECT * INTO STRICT v_order FROM marketplace.lock_franchise_sandbox_pickup_context(p_order_id);
  IF NOT EXISTS (SELECT 1 FROM marketplace.franchise_p0_orders WHERE order_id=p_order_id)
      OR (p_decision='CANCEL' AND v_actor<>v_order.buyer_id)
      OR (p_decision<>'CANCEL' AND v_actor=v_order.buyer_id) THEN
    RAISE EXCEPTION 'franchise_sandbox_order_unavailable' USING ERRCODE='42501';
  END IF;
  IF p_decision<>'CANCEL' THEN
    PERFORM marketplace.require_gaon_saathi_sandbox_seller(v_order.seller_id);
  END IF;
  SELECT actor_user_id INTO v_prior FROM marketplace.franchise_p0_order_decisions
  WHERE order_id=p_order_id AND decision=p_decision;
  IF FOUND THEN
    IF v_prior=v_actor THEN RETURN p_order_id; END IF;
    RAISE EXCEPTION 'franchise_p0_decision_already_recorded' USING ERRCODE='55000';
  END IF;
  IF v_order.order_status<>'ORDER_CREATED'
      OR EXISTS (SELECT 1 FROM marketplace.payments WHERE order_id=p_order_id)
      OR (p_decision<>'CANCEL' AND EXISTS (
        SELECT 1 FROM marketplace.franchise_p0_order_decisions WHERE order_id=p_order_id
      )) THEN
    RAISE EXCEPTION 'franchise_p0_order_state_changed' USING ERRCODE='55000';
  END IF;
  PERFORM marketplace.require_gaon_saathi_sandbox_stock_hold(v_order.stock_id);
  IF p_decision='ACCEPT' THEN
    PERFORM marketplace.require_franchise_sandbox_pickup_counter(v_order.approval_id,v_order.site_id,NULL);
  ELSE
    SELECT stock.order_line_id INTO STRICT v_line FROM marketplace.stock_reservations stock WHERE stock.id=v_order.stock_id;
    -- Checkout and expiry acquire the slot before changing the lot.
    PERFORM slot.id FROM marketplace.assisted_pickup_slots slot
      JOIN marketplace.assisted_pickup_slot_holds hold ON hold.slot_id=slot.id
      WHERE hold.stock_reservation_id=v_order.stock_id FOR UPDATE OF slot;
    PERFORM marketplace.transition_gaon_saathi_sandbox_order(p_order_id,'ORDER_CREATED',
      CASE p_decision WHEN 'DECLINE' THEN 'SELLER_REJECTED' ELSE 'CANCELLED' END);
    UPDATE marketplace.partner_assignments SET assignment_status='CANCELLED'
    WHERE id=v_order.assignment_id AND order_id=p_order_id AND assignment_status='ACCEPTED';
    IF NOT FOUND THEN RAISE EXCEPTION 'franchise_pickup_assignment_changed' USING ERRCODE='55000'; END IF;
    PERFORM marketplace.release_order_line_stock(v_line);
  END IF;
  INSERT INTO marketplace.franchise_p0_order_decisions(order_id,decision,actor_user_id)
  VALUES (p_order_id,p_decision,v_actor);
  RETURN p_order_id;
END;
$$;

CREATE FUNCTION marketplace.require_franchise_p0_approval_on_payment()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM marketplace.franchise_p0_orders WHERE order_id=NEW.order_id)
      AND NOT EXISTS (SELECT 1 FROM marketplace.franchise_p0_order_decisions
                      WHERE order_id=NEW.order_id AND decision='ACCEPT') THEN
    RAISE EXCEPTION 'franchise_p0_seller_approval_required' USING ERRCODE='55000';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER franchise_p0_approval_before_payment BEFORE INSERT ON marketplace.payments
FOR EACH ROW EXECUTE FUNCTION marketplace.require_franchise_p0_approval_on_payment();

CREATE FUNCTION marketplace.list_my_franchise_p0_orders(p_limit integer DEFAULT 10)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
BEGIN
  RETURN (SELECT COALESCE(jsonb_agg(summary || jsonb_build_object(
    'approval',CASE WHEN summary->>'status'='CANCELLED' THEN 'CANCELLED'
                    WHEN summary->>'status'='SELLER_REJECTED' THEN 'DECLINED'
                    WHEN accepted.order_id IS NOT NULL THEN 'ACCEPTED' ELSE 'PENDING' END,
    'can_start_payment',(summary->>'can_start_payment')::boolean AND accepted.order_id IS NOT NULL,
    'can_cancel',summary->>'status'='ORDER_CREATED' AND summary->>'payment_status'='NOT_STARTED'
      AND (summary->>'can_start_payment')::boolean,
    'pack',p0.reviewed_pack) ORDER BY ordinal),'[]'::jsonb)
    FROM jsonb_array_elements(marketplace.list_my_franchise_sandbox_pickup_orders(p_limit))
      WITH ORDINALITY AS item(summary,ordinal)
    JOIN marketplace.franchise_p0_orders p0 ON p0.order_id=(summary->>'order_id')::uuid
    LEFT JOIN marketplace.franchise_p0_order_decisions accepted ON accepted.order_id=p0.order_id AND accepted.decision='ACCEPT');
END;
$$;

CREATE FUNCTION marketplace.read_franchise_p0_seller_work(p_order_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
DECLARE v_work jsonb;
BEGIN
  v_work := marketplace.read_franchise_sandbox_pickup_work(p_order_id,'SELLER');
  IF NOT EXISTS (SELECT 1 FROM marketplace.franchise_p0_orders WHERE order_id=p_order_id) THEN RETURN NULL; END IF;
  RETURN v_work || jsonb_build_object('can_decide',
    v_work->>'status'='ORDER_CREATED' AND NOT EXISTS (
      SELECT 1 FROM marketplace.franchise_p0_order_decisions WHERE order_id=p_order_id),
    'accepted',EXISTS (SELECT 1 FROM marketplace.franchise_p0_order_decisions
                       WHERE order_id=p_order_id AND decision='ACCEPT'));
END;
$$;

CREATE FUNCTION marketplace.read_my_franchise_p0_receipt(p_order_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' OR auth.uid() IS NULL THEN
    RAISE EXCEPTION 'franchise_sandbox_customer_required' USING ERRCODE='42501';
  END IF;
  RETURN (SELECT jsonb_build_object('order_id',o.id,'status',o.order_status,'product_name',line.product_name_snapshot,
    'quantity',line.quantity,'pack',p0.reviewed_pack,'grand_total',o.grand_total,'currency',o.currency,
    'pickup_site',site.location_name,'handed_over_at',handover.handed_over_at)
    FROM marketplace.franchise_p0_orders p0
    JOIN marketplace.orders o ON o.id=p0.order_id
    JOIN marketplace.customer_profiles buyer ON buyer.id=o.customer_profile_id
    JOIN marketplace.order_lines line ON line.order_id=o.id
    JOIN marketplace.stock_reservations stock ON stock.order_line_id=line.id
    JOIN marketplace.assisted_pickup_handovers handover ON handover.stock_reservation_id=stock.id
    JOIN marketplace.assisted_pickup_plans plan ON plan.stock_reservation_id=stock.id
    JOIN marketplace.inventory_locations site ON site.id=plan.pickup_location_id
    WHERE o.id=p_order_id AND buyer.user_id=auth.uid() AND stock.consumed_at IS NOT NULL);
END;
$$;

REVOKE ALL ON FUNCTION marketplace.read_my_franchise_p0_buyer(),
  marketplace.register_my_franchise_p0_buyer(text,boolean),marketplace.read_franchise_p0_pack(uuid),
  marketplace.submit_my_franchise_p0_pickup(uuid,uuid,uuid,jsonb,jsonb,boolean),
  marketplace.decide_franchise_p0_order(uuid,text),marketplace.require_franchise_p0_approval_on_payment(),
  marketplace.list_my_franchise_p0_orders(integer),marketplace.read_franchise_p0_seller_work(uuid),
  marketplace.read_my_franchise_p0_receipt(uuid) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.read_my_franchise_p0_buyer(),
  marketplace.register_my_franchise_p0_buyer(text,boolean),marketplace.read_franchise_p0_pack(uuid),
  marketplace.submit_my_franchise_p0_pickup(uuid,uuid,uuid,jsonb,jsonb,boolean),
  marketplace.decide_franchise_p0_order(uuid,text),marketplace.list_my_franchise_p0_orders(integer),
  marketplace.read_franchise_p0_seller_work(uuid),marketplace.read_my_franchise_p0_receipt(uuid) TO authenticated;

COMMIT;
