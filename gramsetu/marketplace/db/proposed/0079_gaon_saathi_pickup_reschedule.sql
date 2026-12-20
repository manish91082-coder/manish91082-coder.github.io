-- Reuse the same atomic slot transfer for unpaid Gaon Saathi orders at their original centre.
BEGIN;

CREATE TABLE marketplace.gaon_saathi_pickup_slot_changes (
  order_id uuid NOT NULL REFERENCES marketplace.gaon_saathi_sandbox_order_submissions(order_id),
  request_id uuid NOT NULL,
  stock_reservation_id uuid NOT NULL REFERENCES marketplace.assisted_pickup_slot_holds(stock_reservation_id),
  actor_user_id uuid NOT NULL REFERENCES neon_auth."user"(id),
  old_slot_id uuid NOT NULL REFERENCES marketplace.assisted_pickup_slots(id),
  new_slot_id uuid NOT NULL REFERENCES marketplace.assisted_pickup_slots(id),
  reviewed_option jsonb NOT NULL,
  changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (old_slot_id<>new_slot_id),
  PRIMARY KEY (order_id,request_id)
);

ALTER TABLE marketplace.gaon_saathi_pickup_slot_changes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.gaon_saathi_pickup_slot_changes FROM PUBLIC,anonymous,authenticated;

CREATE TRIGGER gaon_saathi_pickup_slot_changes_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.gaon_saathi_pickup_slot_changes
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();

CREATE TRIGGER apply_gaon_saathi_pickup_slot_change
AFTER INSERT ON marketplace.gaon_saathi_pickup_slot_changes
FOR EACH ROW EXECUTE FUNCTION marketplace.apply_sandbox_pickup_slot_change();

CREATE FUNCTION marketplace.require_gaon_pickup_replacement_operator(p_site_id uuid)
RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog, marketplace AS $$
BEGIN
  PERFORM 1 FROM marketplace.gaon_saathi_operator_site_assignments scope
    JOIN marketplace.inventory_locations site ON site.id=scope.site_location_id
    JOIN marketplace.organisation_members member ON member.id=scope.organisation_member_id
    JOIN marketplace.organisations organisation ON organisation.id=member.organisation_id
   WHERE site.id=p_site_id AND scope.revoked_at IS NULL AND site.location_status='ACTIVE'
     AND member.organisation_id=site.organisation_id AND member.member_role='PARTNER_OPERATOR'
     AND member.membership_status='ACTIVE' AND organisation.organisation_status IN ('ACTIVE','VERIFIED')
   FOR SHARE OF scope,site,member,organisation;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'gaon_saathi_pickup_operator_unavailable' USING ERRCODE='55000';
  END IF;
END;
$$;

CREATE FUNCTION marketplace.list_my_gaon_saathi_pickup_slot_changes(p_order_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp AS $$
DECLARE
  v_order record;
BEGIN
  SELECT * INTO STRICT v_order FROM marketplace.lock_gaon_saathi_sandbox_order_context(p_order_id);
  IF v_order.buyer_id<>auth.uid() THEN
    RAISE EXCEPTION 'gaon_saathi_sandbox_order_unavailable' USING ERRCODE='42501';
  END IF;
  IF NOT marketplace.sandbox_pickup_window_can_change(p_order_id,v_order.order_status) THEN
    RETURN '[]'::jsonb;
  END IF;
  PERFORM marketplace.require_gaon_pickup_replacement_operator(v_order.pickup_location_id);
  PERFORM marketplace.require_gaon_saathi_sandbox_stock_hold(v_order.stock_id);
  RETURN marketplace.sandbox_pickup_window_options(p_order_id,v_order.stock_id);
END;
$$;

CREATE FUNCTION marketplace.replace_my_gaon_saathi_pickup_slot(
  p_order_id uuid,p_request_id uuid,p_reviewed_option jsonb
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp AS $$
DECLARE
  v_order record;
  v_saved marketplace.gaon_saathi_pickup_slot_changes;
  v_old_slot uuid;
  v_new_slot uuid;
BEGIN
  SELECT * INTO STRICT v_order FROM marketplace.lock_gaon_saathi_sandbox_order_context(p_order_id);
  IF v_order.buyer_id<>auth.uid() THEN
    RAISE EXCEPTION 'gaon_saathi_sandbox_order_unavailable' USING ERRCODE='42501';
  END IF;
  IF p_request_id IS NULL OR jsonb_typeof(p_reviewed_option) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'gaon_saathi_pickup_review_required' USING ERRCODE='22023';
  END IF;

  SELECT * INTO v_saved FROM marketplace.gaon_saathi_pickup_slot_changes
   WHERE order_id=p_order_id AND request_id=p_request_id;
  IF FOUND THEN
    IF v_saved.reviewed_option IS DISTINCT FROM p_reviewed_option THEN
      RAISE EXCEPTION 'gaon_saathi_pickup_conflicting_replay' USING ERRCODE='22023';
    END IF;
    RETURN v_saved.new_slot_id;
  END IF;
  IF NOT marketplace.sandbox_pickup_window_can_change(p_order_id,v_order.order_status) THEN
    RAISE EXCEPTION 'gaon_saathi_sandbox_order_state_changed' USING ERRCODE='55000';
  END IF;

  PERFORM marketplace.require_gaon_pickup_replacement_operator(v_order.pickup_location_id);
  PERFORM marketplace.require_gaon_saathi_sandbox_stock_hold(v_order.stock_id);
  v_old_slot := (p_reviewed_option->>'current_slot_id')::uuid;
  v_new_slot := (p_reviewed_option->>'slot_id')::uuid;
  PERFORM id FROM marketplace.assisted_pickup_slots
   WHERE id IN (v_old_slot,v_new_slot) AND pickup_location_id=v_order.pickup_location_id
   ORDER BY id FOR UPDATE;
  IF NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(marketplace.list_my_gaon_saathi_pickup_slot_changes(p_order_id)) AS options(option)
     WHERE option=p_reviewed_option
  ) THEN
    RAISE EXCEPTION 'gaon_saathi_pickup_option_changed' USING ERRCODE='55000';
  END IF;
  INSERT INTO marketplace.gaon_saathi_pickup_slot_changes
    (order_id,request_id,stock_reservation_id,actor_user_id,old_slot_id,new_slot_id,reviewed_option)
  VALUES (p_order_id,p_request_id,v_order.stock_id,auth.uid(),v_old_slot,v_new_slot,p_reviewed_option);
  RETURN v_new_slot;
END;
$$;

REVOKE ALL ON FUNCTION marketplace.require_gaon_pickup_replacement_operator(uuid),
  marketplace.list_my_gaon_saathi_pickup_slot_changes(uuid),
  marketplace.replace_my_gaon_saathi_pickup_slot(uuid,uuid,jsonb) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.list_my_gaon_saathi_pickup_slot_changes(uuid),
  marketplace.replace_my_gaon_saathi_pickup_slot(uuid,uuid,jsonb) TO authenticated;

COMMIT;
