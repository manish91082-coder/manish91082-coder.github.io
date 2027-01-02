-- M6 disposable prototype for an inspected return received at its original seller site.
BEGIN;

CREATE TABLE marketplace.return_restock_events (
  return_id uuid PRIMARY KEY REFERENCES marketplace.return_dispositions(return_id),
  inventory_lot_id uuid NOT NULL UNIQUE REFERENCES marketplace.inventory_lots(id),
  released_by uuid NOT NULL REFERENCES neon_auth."user"(id),
  quantity numeric(14,3) NOT NULL CHECK (quantity > 0),
  policy_version text NOT NULL CHECK (btrim(policy_version) <> ''),
  evidence_sha256 text NOT NULL CHECK (evidence_sha256 ~ '^[0-9a-f]{64}$'),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

ALTER TABLE marketplace.return_restock_events ENABLE ROW LEVEL SECURITY;

CREATE TRIGGER return_restock_events_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.return_restock_events
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();

CREATE FUNCTION marketplace.restock_seller_return(p_return_id uuid, p_actor_user_id uuid, p_evidence_sha256 text)
RETURNS marketplace.return_restock_events
LANGUAGE plpgsql SET search_path = pg_catalog, marketplace, pg_temp
AS $$
DECLARE
  v_status text;
  v_seller uuid;
  v_receipt marketplace.return_receipts;
  v_disposition marketplace.return_dispositions;
  v_source marketplace.inventory_lots;
  v_lot marketplace.inventory_lots;
  v_event marketplace.return_restock_events;
  v_day date;
BEGIN
  IF p_return_id IS NULL OR p_actor_user_id IS NULL
     OR p_evidence_sha256 IS NULL OR p_evidence_sha256 !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'invalid_return_restock' USING ERRCODE='22023';
  END IF;

  SELECT return_status INTO STRICT v_status FROM marketplace.returns WHERE id=p_return_id FOR UPDATE;
  SELECT * INTO v_receipt FROM marketplace.return_receipts WHERE return_id=p_return_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'return_restock_not_approved' USING ERRCODE='55000'; END IF;
  SELECT customer_order.seller_organisation_id INTO STRICT v_seller
    FROM marketplace.orders customer_order JOIN marketplace.order_lines line ON line.order_id=customer_order.id
   WHERE line.id=v_receipt.order_line_id;

  PERFORM 1 FROM marketplace.organisation_members
   WHERE organisation_id=v_seller AND user_id=p_actor_user_id AND membership_status='ACTIVE'
     AND member_role IN ('OWNER','ADMIN') FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'return_restock_not_authorised' USING ERRCODE='42501'; END IF;

  SELECT * INTO v_event FROM marketplace.return_restock_events WHERE return_id=p_return_id;
  IF FOUND THEN
    IF (v_event.released_by,v_event.evidence_sha256)
       IS DISTINCT FROM (p_actor_user_id,p_evidence_sha256) THEN
      RAISE EXCEPTION 'conflicting_return_restock_replay' USING ERRCODE='22023';
    END IF;
    RETURN v_event;
  END IF;

  SELECT * INTO v_disposition FROM marketplace.return_dispositions WHERE return_id=p_return_id;
  IF NOT FOUND OR v_status<>'RECEIVED' OR v_disposition.decision<>'RESTOCK_ELIGIBLE' THEN
    RAISE EXCEPTION 'return_restock_not_approved' USING ERRCODE='55000';
  END IF;

  -- Use the same lock order as source recall propagation.
  SELECT source.* INTO STRICT v_source FROM marketplace.inventory_lots source
    JOIN marketplace.inventory_movements dispatch ON dispatch.inventory_lot_id=source.id
   WHERE dispatch.id=v_receipt.dispatch_movement_id FOR SHARE OF source,dispatch;
  SELECT * INTO STRICT v_lot FROM marketplace.inventory_lots WHERE id=v_receipt.quarantine_lot_id FOR UPDATE;

  IF v_source.inventory_location_id<>v_receipt.receiving_location_id THEN
    RAISE EXCEPTION 'return_restock_requires_original_seller_site' USING ERRCODE='55000';
  END IF;

  PERFORM 1
    FROM marketplace.inventory_locations location
    JOIN marketplace.organisations seller ON seller.id=location.organisation_id
    JOIN marketplace.seller_profiles seller_profile ON seller_profile.organisation_id=seller.id
    JOIN marketplace.product_skus sku ON sku.id=v_lot.product_sku_id
    JOIN marketplace.return_restock_policies policy ON policy.product_sku_id=sku.id
    JOIN marketplace.fulfilment_handling_policies handling ON handling.product_sku_id=sku.id
   WHERE location.id=v_receipt.receiving_location_id AND location.organisation_id=v_seller
     AND location.location_status='ACTIVE' AND seller.organisation_status IN ('ACTIVE','VERIFIED')
     AND seller_profile.verification_status='VERIFIED' AND sku.product_status='ACTIVE'
     AND policy.policy_version=v_disposition.policy_version AND policy.verification_status='VERIFIED'
     AND policy.non_food_restock_allowed AND handling.verification_status='VERIFIED'
     AND handling.handling_class IN ('AMBIENT','FRAGILE')
     AND (NOT handling.requires_lot_expiry OR v_lot.expires_on IS NOT NULL)
   FOR SHARE OF location,seller,seller_profile,sku,policy,handling;
  IF NOT FOUND THEN RAISE EXCEPTION 'return_restock_policy_denied' USING ERRCODE='55000'; END IF;

  v_day := (clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::date;
  IF v_source.organisation_id<>v_seller OR v_lot.organisation_id<>v_seller
     OR v_source.product_sku_id<>v_lot.product_sku_id OR v_lot.inventory_location_id<>v_receipt.receiving_location_id
     OR (v_source.manufactured_on,v_source.expires_on) IS DISTINCT FROM (v_lot.manufactured_on,v_lot.expires_on)
     OR v_source.lot_status NOT IN ('AVAILABLE','RESERVED','CLOSED')
     OR (v_source.expires_on IS NOT NULL AND v_source.expires_on<=v_day)
     OR v_lot.lot_status<>'QUARANTINE' OR v_lot.quantity_available<>0 OR v_lot.quantity_received<>v_receipt.quantity THEN
    RAISE EXCEPTION 'return_restock_lot_ineligible' USING ERRCODE='55000';
  END IF;

  -- The original RETURN movement already records the physical quantity.
  INSERT INTO marketplace.return_restock_events(return_id,inventory_lot_id,released_by,quantity,policy_version,evidence_sha256)
  VALUES (p_return_id,v_lot.id,p_actor_user_id,v_receipt.quantity,v_disposition.policy_version,p_evidence_sha256)
  RETURNING * INTO v_event;
  UPDATE marketplace.inventory_lots SET lot_status='AVAILABLE',quantity_available=v_receipt.quantity WHERE id=v_lot.id;
  RETURN v_event;
END;
$$;

REVOKE ALL ON marketplace.return_restock_events FROM PUBLIC, anonymous, authenticated;
REVOKE ALL ON FUNCTION marketplace.restock_seller_return(uuid,uuid,text) FROM PUBLIC, anonymous, authenticated;

COMMIT;
