-- An owner-only preference on a disposable unpaid supplies order. It does not hold capacity.
BEGIN;
DO $$
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'gaon_waitlist_requires_disposable_database' USING ERRCODE='42501';
  END IF;
END;
$$;

CREATE TABLE marketplace.gaon_saathi_test_pickup_waitlist (
  order_id uuid PRIMARY KEY REFERENCES marketplace.gaon_saathi_sandbox_order_submissions(order_id),
  slot_id uuid REFERENCES marketplace.assisted_pickup_slots(id),
  revision integer NOT NULL CHECK (revision>0),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE marketplace.gaon_saathi_test_pickup_waitlist ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.gaon_saathi_test_pickup_waitlist FROM PUBLIC,anonymous,authenticated;

CREATE FUNCTION marketplace.gaon_test_waitlist_choices(p_stock_id uuid)
RETURNS TABLE (slot_id uuid,opens_at timestamptz,closes_at timestamptz,available boolean)
LANGUAGE sql STABLE SET search_path=pg_catalog,marketplace,pg_temp AS $$
  SELECT slot.id,slot.opens_at,slot.closes_at,slot.slot_status='OPEN' AND marketplace.pickup_public_remaining(slot)>0
  FROM marketplace.stock_reservations stock
  JOIN marketplace.inventory_lots lot ON lot.id=stock.inventory_lot_id
  JOIN marketplace.assisted_pickup_plans plan ON plan.stock_reservation_id=stock.id
  JOIN marketplace.assisted_pickup_slot_holds held ON held.stock_reservation_id=plan.stock_reservation_id
  JOIN marketplace.assisted_pickup_slots slot ON slot.pickup_location_id=plan.pickup_location_id
  WHERE stock.id=p_stock_id AND slot.id<>held.slot_id AND slot.slot_status IN ('OPEN','SUSPENDED')
    AND slot.closes_at>statement_timestamp() AND slot.closes_at<=least(stock.held_until,plan.proof_expires_at)
    AND (lot.expires_on IS NULL OR lot.expires_on>
      (greatest(slot.opens_at,statement_timestamp()) AT TIME ZONE 'Asia/Kolkata')::date);
$$;

CREATE FUNCTION marketplace.read_my_gaon_test_pickup_waitlist(p_order_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE
  v_order record;
  v_wait marketplace.gaon_saathi_test_pickup_waitlist;
  v_status text := 'NONE';
  v_options jsonb := '[]'::jsonb;
  v_preferred jsonb;
BEGIN
  SELECT * INTO STRICT v_order FROM marketplace.lock_gaon_saathi_sandbox_order_context(p_order_id);
  IF v_order.buyer_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'gaon_saathi_sandbox_order_unavailable' USING ERRCODE='42501';
  END IF;
  SELECT * INTO v_wait FROM marketplace.gaon_saathi_test_pickup_waitlist WHERE order_id=p_order_id;
  IF v_wait.slot_id IS NOT NULL THEN v_status := 'UNAVAILABLE'; END IF;
  IF marketplace.sandbox_pickup_window_can_change(p_order_id,v_order.order_status) THEN
    PERFORM marketplace.require_gaon_pickup_replacement_operator(v_order.pickup_location_id);
    PERFORM marketplace.require_gaon_saathi_sandbox_stock_hold(v_order.stock_id);
    SELECT to_jsonb(choice),CASE WHEN choice.available THEN 'AVAILABLE' ELSE 'WAITING' END
      INTO v_preferred,v_status
      FROM marketplace.gaon_test_waitlist_choices(v_order.stock_id) choice WHERE choice.slot_id=v_wait.slot_id;
    IF NOT FOUND THEN v_status := CASE WHEN v_wait.slot_id IS NULL THEN 'NONE' ELSE 'UNAVAILABLE' END; END IF;
    SELECT coalesce(jsonb_agg(to_jsonb(choice) ORDER BY choice.opens_at,choice.slot_id),'[]'::jsonb) INTO v_options
      FROM (SELECT * FROM marketplace.gaon_test_waitlist_choices(v_order.stock_id)
             WHERE NOT available ORDER BY opens_at,slot_id LIMIT 20) choice;
  END IF;
  RETURN jsonb_build_object('revision',coalesce(v_wait.revision,0),'slot_id',v_wait.slot_id,
    'preferred',v_preferred,'status',v_status,'options',v_options);
END;
$$;

CREATE FUNCTION marketplace.set_my_gaon_test_pickup_waitlist(p_order_id uuid,p_slot_id uuid,p_expected_revision integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE
  v_order record;
  v_wait marketplace.gaon_saathi_test_pickup_waitlist;
BEGIN
  SELECT * INTO STRICT v_order FROM marketplace.lock_gaon_saathi_sandbox_order_context(p_order_id);
  IF v_order.buyer_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'gaon_saathi_sandbox_order_unavailable' USING ERRCODE='42501';
  END IF;
  SELECT * INTO v_wait FROM marketplace.gaon_saathi_test_pickup_waitlist WHERE order_id=p_order_id FOR UPDATE;
  IF p_expected_revision IS DISTINCT FROM coalesce(v_wait.revision,0) THEN
    RAISE EXCEPTION 'gaon_waitlist_preference_changed' USING ERRCODE='55000';
  END IF;
  IF p_slot_id IS NOT NULL AND p_slot_id IS DISTINCT FROM v_wait.slot_id THEN
    IF NOT marketplace.sandbox_pickup_window_can_change(p_order_id,v_order.order_status) THEN
      RAISE EXCEPTION 'gaon_waitlist_order_not_eligible' USING ERRCODE='55000';
    END IF;
    PERFORM marketplace.require_gaon_pickup_replacement_operator(v_order.pickup_location_id);
    PERFORM marketplace.require_gaon_saathi_sandbox_stock_hold(v_order.stock_id);
    IF NOT EXISTS (SELECT 1 FROM marketplace.gaon_test_waitlist_choices(v_order.stock_id) c
        WHERE c.slot_id=p_slot_id AND NOT c.available) THEN
      RAISE EXCEPTION 'gaon_waitlist_slot_not_eligible' USING ERRCODE='55000';
    END IF;
  END IF;
  IF p_slot_id IS DISTINCT FROM v_wait.slot_id THEN
    INSERT INTO marketplace.gaon_saathi_test_pickup_waitlist(order_id,slot_id,revision)
      VALUES (p_order_id,p_slot_id,1)
      ON CONFLICT (order_id) DO UPDATE SET slot_id=excluded.slot_id,
        revision=gaon_saathi_test_pickup_waitlist.revision+1,updated_at=clock_timestamp();
  END IF;
  RETURN jsonb_build_object('revision',coalesce(v_wait.revision,0)+(p_slot_id IS DISTINCT FROM v_wait.slot_id)::integer);
END;
$$;

REVOKE ALL ON FUNCTION marketplace.gaon_test_waitlist_choices(uuid),marketplace.read_my_gaon_test_pickup_waitlist(uuid),
  marketplace.set_my_gaon_test_pickup_waitlist(uuid,uuid,integer) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.read_my_gaon_test_pickup_waitlist(uuid),
  marketplace.set_my_gaon_test_pickup_waitlist(uuid,uuid,integer) TO authenticated;
COMMIT;
