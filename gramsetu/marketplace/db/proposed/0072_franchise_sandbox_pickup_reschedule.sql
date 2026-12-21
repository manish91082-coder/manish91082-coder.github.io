-- Replace a buyer's existing city pickup window before payment on disposable databases.
BEGIN;

CREATE TABLE marketplace.franchise_pickup_slot_changes (
  order_id uuid NOT NULL REFERENCES marketplace.franchise_sandbox_pickup_submissions(order_id),
  request_id uuid NOT NULL,
  stock_reservation_id uuid NOT NULL REFERENCES marketplace.assisted_pickup_slot_holds(stock_reservation_id),
  actor_user_id uuid NOT NULL REFERENCES neon_auth."user"(id),
  old_slot_id uuid NOT NULL REFERENCES marketplace.assisted_pickup_slots(id),
  new_slot_id uuid NOT NULL REFERENCES marketplace.assisted_pickup_slots(id),
  reviewed_option jsonb NOT NULL,
  changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (old_slot_id <> new_slot_id),
  PRIMARY KEY (order_id,request_id)
);
ALTER TABLE marketplace.franchise_pickup_slot_changes ENABLE ROW LEVEL SECURITY;

CREATE TRIGGER franchise_pickup_slot_changes_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.franchise_pickup_slot_changes
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();

CREATE FUNCTION marketplace.guard_pickup_hold_replacement()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, marketplace AS $$
BEGIN
  IF pg_trigger_depth() <> 2 OR NEW.stock_reservation_id <> OLD.stock_reservation_id THEN
    RAISE EXCEPTION 'sandbox_journal_is_immutable' USING ERRCODE='55000';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER assisted_pickup_slot_holds_append_only ON marketplace.assisted_pickup_slot_holds;
CREATE TRIGGER assisted_pickup_slot_holds_append_only
BEFORE DELETE OR TRUNCATE ON marketplace.assisted_pickup_slot_holds
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();
CREATE TRIGGER assisted_pickup_slot_hold_update_guard
BEFORE UPDATE ON marketplace.assisted_pickup_slot_holds
FOR EACH ROW EXECUTE FUNCTION marketplace.guard_pickup_hold_replacement();

CREATE FUNCTION marketplace.apply_sandbox_pickup_slot_change()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, marketplace AS $$
BEGIN
  UPDATE marketplace.assisted_pickup_slots slot SET remaining_capacity=remaining_capacity-1
   WHERE slot.id=NEW.new_slot_id AND slot.slot_status='OPEN' AND marketplace.pickup_public_remaining(slot)>0;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'franchise_pickup_slot_unavailable' USING ERRCODE='55000';
  END IF;
  UPDATE marketplace.assisted_pickup_slot_holds SET slot_id=NEW.new_slot_id
   WHERE stock_reservation_id=NEW.stock_reservation_id AND slot_id=NEW.old_slot_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'franchise_pickup_booking_changed' USING ERRCODE='55000';
  END IF;
  IF NOT marketplace.sandbox_pickup_hold_is_current(NEW.stock_reservation_id,clock_timestamp()) THEN
    RAISE EXCEPTION 'sandbox_pickup_replacement_hold_unavailable' USING ERRCODE='55000';
  END IF;
  UPDATE marketplace.assisted_pickup_slots SET remaining_capacity=remaining_capacity+1
   WHERE id=NEW.old_slot_id;
  RETURN NEW;
END;
$$;
CREATE TRIGGER apply_franchise_pickup_slot_change
AFTER INSERT ON marketplace.franchise_pickup_slot_changes
FOR EACH ROW EXECUTE FUNCTION marketplace.apply_sandbox_pickup_slot_change();

CREATE FUNCTION marketplace.sandbox_pickup_window_can_change(p_order_id uuid,p_status text)
RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog, marketplace AS $$
  SELECT p_status='ORDER_CREATED' AND NOT EXISTS (
    SELECT 1 FROM marketplace.payments WHERE order_id=p_order_id
  );
$$;

CREATE FUNCTION marketplace.sandbox_pickup_window_options(p_order_id uuid,p_stock_id uuid)
RETURNS jsonb LANGUAGE sql SET search_path = pg_catalog, marketplace AS $$
  SELECT COALESCE(jsonb_agg(option ORDER BY opens_at,id),'[]'::jsonb)
    FROM (
      SELECT slot.id,slot.opens_at,jsonb_build_object(
        'current_slot_id',hold.slot_id,'slot_id',slot.id,
        'current_opens_at',current_slot.opens_at,'current_closes_at',current_slot.closes_at,
        'opens_at',slot.opens_at,'closes_at',slot.closes_at,
        'pickup_fee',o.delivery_fee,'total',o.grand_total,'currency',o.currency
      ) AS option
        FROM marketplace.orders o
        JOIN marketplace.stock_reservations stock ON stock.id=p_stock_id
        JOIN marketplace.inventory_lots lot ON lot.id=stock.inventory_lot_id
        JOIN marketplace.assisted_pickup_plans plan ON plan.stock_reservation_id=stock.id
        JOIN marketplace.assisted_pickup_slot_holds hold ON hold.stock_reservation_id=stock.id
        JOIN marketplace.assisted_pickup_slots current_slot ON current_slot.id=hold.slot_id
        JOIN marketplace.assisted_pickup_slots slot ON slot.pickup_location_id=plan.pickup_location_id
       WHERE o.id=p_order_id AND slot.id<>hold.slot_id AND slot.slot_status='OPEN' AND marketplace.pickup_public_remaining(slot)>0
         AND slot.closes_at>clock_timestamp()
         AND slot.closes_at<=LEAST(stock.held_until,plan.proof_expires_at)
         AND (lot.expires_on IS NULL OR lot.expires_on>
           (GREATEST(slot.opens_at,clock_timestamp()) AT TIME ZONE 'Asia/Kolkata')::date)
       ORDER BY slot.opens_at,slot.id LIMIT 20
    ) options;
$$;

CREATE FUNCTION marketplace.list_my_franchise_pickup_slot_changes(p_order_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp AS $$
DECLARE
  v_order record;
BEGIN
  SELECT * INTO STRICT v_order FROM marketplace.lock_franchise_sandbox_pickup_context(p_order_id);
  IF v_order.buyer_id <> auth.uid() THEN
    RAISE EXCEPTION 'franchise_sandbox_order_unavailable' USING ERRCODE='42501';
  END IF;
  IF NOT marketplace.sandbox_pickup_window_can_change(p_order_id,v_order.order_status) THEN
    RETURN '[]'::jsonb;
  END IF;
  PERFORM marketplace.require_franchise_sandbox_pickup_counter(v_order.approval_id,v_order.site_id,NULL);
  PERFORM marketplace.require_gaon_saathi_sandbox_stock_hold(v_order.stock_id);

  RETURN marketplace.sandbox_pickup_window_options(p_order_id,v_order.stock_id);
END;
$$;

CREATE FUNCTION marketplace.replace_my_franchise_pickup_slot(
  p_order_id uuid,p_request_id uuid,p_reviewed_option jsonb
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp AS $$
DECLARE
  v_order record;
  v_change marketplace.franchise_pickup_slot_changes;
  v_old_slot uuid;
  v_new_slot uuid;
BEGIN
  SELECT * INTO STRICT v_order FROM marketplace.lock_franchise_sandbox_pickup_context(p_order_id);
  IF v_order.buyer_id <> auth.uid() THEN
    RAISE EXCEPTION 'franchise_sandbox_order_unavailable' USING ERRCODE='42501';
  END IF;
  IF p_request_id IS NULL OR jsonb_typeof(p_reviewed_option) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'franchise_pickup_review_required' USING ERRCODE='22023';
  END IF;
  SELECT * INTO v_change FROM marketplace.franchise_pickup_slot_changes
   WHERE order_id=p_order_id AND request_id=p_request_id;
  IF FOUND THEN
    IF v_change.reviewed_option IS DISTINCT FROM p_reviewed_option THEN
      RAISE EXCEPTION 'franchise_pickup_conflicting_replay' USING ERRCODE='22023';
    END IF;
    RETURN v_change.new_slot_id;
  END IF;
  IF NOT marketplace.sandbox_pickup_window_can_change(p_order_id,v_order.order_status) THEN
    RAISE EXCEPTION 'franchise_sandbox_order_state_changed' USING ERRCODE='55000';
  END IF;

  PERFORM marketplace.require_franchise_sandbox_pickup_counter(v_order.approval_id,v_order.site_id,NULL);
  PERFORM marketplace.require_gaon_saathi_sandbox_stock_hold(v_order.stock_id);
  v_old_slot := (p_reviewed_option->>'current_slot_id')::uuid;
  v_new_slot := (p_reviewed_option->>'slot_id')::uuid;
  -- All replacements take slot locks in ID order, after the order and stock locks.
  PERFORM id FROM marketplace.assisted_pickup_slots
   WHERE id IN (v_old_slot,v_new_slot) AND pickup_location_id=v_order.site_id ORDER BY id FOR UPDATE;
  IF NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(marketplace.list_my_franchise_pickup_slot_changes(p_order_id)) AS options(option)
     WHERE option=p_reviewed_option
  ) THEN
    RAISE EXCEPTION 'franchise_pickup_option_changed' USING ERRCODE='55000';
  END IF;
  INSERT INTO marketplace.franchise_pickup_slot_changes
    (order_id,request_id,stock_reservation_id,actor_user_id,old_slot_id,new_slot_id,reviewed_option)
  VALUES (p_order_id,p_request_id,v_order.stock_id,auth.uid(),v_old_slot,v_new_slot,p_reviewed_option);
  RETURN v_new_slot;
END;
$$;

REVOKE ALL ON marketplace.franchise_pickup_slot_changes FROM PUBLIC,anonymous,authenticated;
REVOKE ALL ON FUNCTION marketplace.guard_pickup_hold_replacement(),marketplace.apply_sandbox_pickup_slot_change(),
  marketplace.sandbox_pickup_window_options(uuid,uuid),
  marketplace.sandbox_pickup_window_can_change(uuid,text),
  marketplace.list_my_franchise_pickup_slot_changes(uuid),
  marketplace.replace_my_franchise_pickup_slot(uuid,uuid,jsonb) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.list_my_franchise_pickup_slot_changes(uuid),
  marketplace.replace_my_franchise_pickup_slot(uuid,uuid,jsonb) TO authenticated;

COMMIT;
