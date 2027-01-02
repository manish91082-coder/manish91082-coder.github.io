-- M6 isolated prototype. Decisions document evidence without releasing stock or sending money.
BEGIN;

CREATE TABLE marketplace.return_restock_policies (
  product_sku_id uuid PRIMARY KEY REFERENCES marketplace.product_skus(id),
  policy_version text NOT NULL CHECK (btrim(policy_version) <> ''),
  non_food_restock_allowed boolean NOT NULL DEFAULT false,
  verification_status text NOT NULL DEFAULT 'PENDING' CHECK (verification_status IN ('PENDING','VERIFIED','SUSPENDED'))
);

CREATE TABLE marketplace.return_inspector_site_assignments (
  location_id uuid NOT NULL REFERENCES marketplace.inventory_locations(id),
  organisation_member_id uuid NOT NULL REFERENCES marketplace.organisation_members(id),
  assigned_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  revoked_at timestamptz,
  PRIMARY KEY (location_id, organisation_member_id),
  CHECK (revoked_at IS NULL OR revoked_at >= assigned_at)
);

CREATE TABLE marketplace.return_inspections (
  return_id uuid PRIMARY KEY REFERENCES marketplace.return_receipts(return_id),
  inspector_user_id uuid NOT NULL REFERENCES neon_auth."user"(id),
  condition_result text NOT NULL CHECK (condition_result IN ('PASS','FAIL')),
  evidence_sha256 text NOT NULL CHECK (evidence_sha256 ~ '^[0-9a-f]{64}$'),
  inspected_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE TABLE marketplace.return_dispositions (
  return_id uuid PRIMARY KEY REFERENCES marketplace.return_inspections(return_id),
  reviewer_user_id uuid NOT NULL REFERENCES neon_auth."user"(id),
  decision text NOT NULL CHECK (decision IN ('HOLD','RESTOCK_ELIGIBLE','REFUND_REVIEW')),
  policy_version text CHECK ((policy_version IS NOT NULL) = (decision = 'RESTOCK_ELIGIBLE')),
  evidence_sha256 text NOT NULL CHECK (evidence_sha256 ~ '^[0-9a-f]{64}$'),
  decided_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

ALTER TABLE marketplace.return_restock_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.return_inspector_site_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.return_inspections ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.return_dispositions ENABLE ROW LEVEL SECURITY;

CREATE TRIGGER return_inspections_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.return_inspections
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();

CREATE TRIGGER return_dispositions_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.return_dispositions
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();

CREATE FUNCTION marketplace.record_return_inspection(
  p_return_id uuid, p_inspector_user_id uuid, p_condition_result text, p_evidence_sha256 text
) RETURNS marketplace.return_inspections
LANGUAGE plpgsql SET search_path = pg_catalog, marketplace
AS $$
DECLARE
  v_status text;
  v_receipt marketplace.return_receipts;
  v_inspection marketplace.return_inspections;
BEGIN
  IF p_return_id IS NULL OR p_inspector_user_id IS NULL
     OR p_condition_result IS NULL OR p_condition_result NOT IN ('PASS','FAIL')
     OR p_evidence_sha256 IS NULL OR p_evidence_sha256 !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'invalid_return_inspection' USING ERRCODE = '22023';
  END IF;

  SELECT return_status INTO STRICT v_status FROM marketplace.returns WHERE id = p_return_id FOR UPDATE;
  SELECT * INTO STRICT v_receipt FROM marketplace.return_receipts WHERE return_id = p_return_id;

  PERFORM 1 FROM marketplace.inventory_locations location
    JOIN marketplace.organisation_members member ON member.organisation_id = location.organisation_id
    JOIN marketplace.return_inspector_site_assignments assignment
      ON assignment.location_id = location.id AND assignment.organisation_member_id = member.id
   WHERE location.id = v_receipt.receiving_location_id AND location.location_status = 'ACTIVE'
     AND member.user_id = p_inspector_user_id AND member.membership_status = 'ACTIVE'
     AND member.member_role IN ('OWNER','ADMIN','INVENTORY_OPERATOR')
     AND assignment.revoked_at IS NULL
   FOR SHARE OF location, member, assignment;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'return_inspector_not_authorised' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_inspection FROM marketplace.return_inspections WHERE return_id = p_return_id;
  IF FOUND THEN
    IF (v_inspection.inspector_user_id, v_inspection.condition_result, v_inspection.evidence_sha256)
       IS DISTINCT FROM (p_inspector_user_id, p_condition_result, p_evidence_sha256) THEN
      RAISE EXCEPTION 'conflicting_return_inspection_replay' USING ERRCODE = '22023';
    END IF;
    RETURN v_inspection;
  END IF;
  IF v_status <> 'RECEIVED' THEN
    RAISE EXCEPTION 'return_not_ready_for_inspection' USING ERRCODE = '55000';
  END IF;

  PERFORM 1 FROM marketplace.inventory_lots
   WHERE id = v_receipt.quarantine_lot_id AND inventory_location_id = v_receipt.receiving_location_id
     AND lot_status IN ('QUARANTINE','RECALLED','EXPIRED')
     AND quantity_available = 0 AND quantity_received = v_receipt.quantity FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'return_quarantine_not_intact' USING ERRCODE = '55000';
  END IF;

  INSERT INTO marketplace.return_inspections (return_id, inspector_user_id, condition_result, evidence_sha256)
  VALUES (p_return_id, p_inspector_user_id, p_condition_result, p_evidence_sha256)
  RETURNING * INTO v_inspection;
  RETURN v_inspection;
END;
$$;

CREATE FUNCTION marketplace.record_return_disposition(
  p_return_id uuid, p_reviewer_user_id uuid, p_decision text, p_evidence_sha256 text
) RETURNS marketplace.return_dispositions
LANGUAGE plpgsql SET search_path = pg_catalog, marketplace
AS $$
DECLARE
  v_status text;
  v_receipt marketplace.return_receipts;
  v_inspection marketplace.return_inspections;
  v_lot marketplace.inventory_lots;
  v_source marketplace.inventory_lots;
  v_seller_org uuid;
  v_policy_version text;
  v_disposition marketplace.return_dispositions;
BEGIN
  IF p_return_id IS NULL OR p_reviewer_user_id IS NULL
     OR p_decision IS NULL OR p_decision NOT IN ('HOLD','RESTOCK_ELIGIBLE','REFUND_REVIEW')
     OR p_evidence_sha256 IS NULL OR p_evidence_sha256 !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'invalid_return_disposition' USING ERRCODE = '22023';
  END IF;

  SELECT return_status INTO STRICT v_status FROM marketplace.returns WHERE id = p_return_id FOR UPDATE;
  SELECT * INTO STRICT v_receipt FROM marketplace.return_receipts WHERE return_id = p_return_id;
  SELECT customer_order.seller_organisation_id INTO STRICT v_seller_org
    FROM marketplace.orders customer_order JOIN marketplace.order_lines line ON line.order_id = customer_order.id
   WHERE line.id = v_receipt.order_line_id;
  PERFORM 1 FROM marketplace.organisation_members
   WHERE organisation_id = v_seller_org AND user_id = p_reviewer_user_id
     AND membership_status = 'ACTIVE' AND member_role IN ('OWNER','ADMIN') FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'return_reviewer_not_authorised' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_disposition FROM marketplace.return_dispositions WHERE return_id = p_return_id;
  IF FOUND THEN
    IF (v_disposition.reviewer_user_id, v_disposition.decision, v_disposition.evidence_sha256)
       IS DISTINCT FROM (p_reviewer_user_id, p_decision, p_evidence_sha256) THEN
      RAISE EXCEPTION 'conflicting_return_disposition_replay' USING ERRCODE = '22023';
    END IF;
    RETURN v_disposition;
  END IF;

  SELECT * INTO v_inspection FROM marketplace.return_inspections WHERE return_id = p_return_id;
  IF NOT FOUND OR v_status <> 'RECEIVED' THEN
    RAISE EXCEPTION 'return_inspection_required' USING ERRCODE = '55000';
  END IF;
  IF v_inspection.inspector_user_id = p_reviewer_user_id THEN
    RAISE EXCEPTION 'return_disposition_requires_independent_review' USING ERRCODE = '42501';
  END IF;

  IF p_decision = 'RESTOCK_ELIGIBLE' THEN
    PERFORM 1 FROM marketplace.organisations
     WHERE id = v_seller_org AND organisation_status IN ('VERIFIED','ACTIVE') FOR SHARE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'return_restock_policy_denied' USING ERRCODE = '55000';
    END IF;

    -- Source recall locks the dispatch lot before propagating to the return lot.
    SELECT source.* INTO STRICT v_source FROM marketplace.inventory_lots source
      JOIN marketplace.inventory_movements dispatch ON dispatch.inventory_lot_id = source.id
     WHERE dispatch.id = v_receipt.dispatch_movement_id FOR SHARE OF source, dispatch;
    SELECT * INTO STRICT v_lot FROM marketplace.inventory_lots WHERE id = v_receipt.quarantine_lot_id FOR SHARE;

    SELECT policy.policy_version INTO v_policy_version FROM marketplace.return_restock_policies policy
      JOIN marketplace.product_skus sku ON sku.id = policy.product_sku_id
      JOIN marketplace.fulfilment_handling_policies handling ON handling.product_sku_id = sku.id
      JOIN marketplace.inventory_locations location ON location.id = v_receipt.receiving_location_id
     WHERE sku.id = v_lot.product_sku_id AND sku.product_status = 'ACTIVE'
       AND policy.non_food_restock_allowed AND policy.verification_status = 'VERIFIED'
       AND handling.verification_status = 'VERIFIED' AND handling.handling_class IN ('AMBIENT','FRAGILE')
       AND v_inspection.condition_result = 'PASS'
       AND v_lot.lot_status = 'QUARANTINE' AND v_lot.quantity_available = 0 AND v_lot.quantity_received = v_receipt.quantity
       AND v_lot.inventory_location_id = location.id AND location.location_status = 'ACTIVE'
       AND (NOT handling.requires_lot_expiry OR v_lot.expires_on IS NOT NULL)
       AND (v_lot.expires_on IS NULL OR v_lot.expires_on > current_date)
       AND v_lot.organisation_id = v_seller_org AND v_source.organisation_id = v_seller_org
       AND v_source.product_sku_id = sku.id
       AND v_source.lot_status NOT IN ('RECALLED','EXPIRED')
       AND (v_source.expires_on IS NULL OR v_source.expires_on > current_date)
     FOR SHARE OF policy, sku, handling, location;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'return_restock_policy_denied' USING ERRCODE = '55000';
    END IF;
  END IF;

  INSERT INTO marketplace.return_dispositions (return_id, reviewer_user_id, decision, policy_version, evidence_sha256)
  VALUES (p_return_id, p_reviewer_user_id, p_decision, v_policy_version, p_evidence_sha256)
  RETURNING * INTO v_disposition;
  RETURN v_disposition;
END;
$$;

REVOKE ALL ON marketplace.return_restock_policies, marketplace.return_inspector_site_assignments,
  marketplace.return_inspections, marketplace.return_dispositions
  FROM PUBLIC, anonymous, authenticated;
REVOKE ALL ON FUNCTION marketplace.record_return_inspection(uuid,uuid,text,text),
  marketplace.record_return_disposition(uuid,uuid,text,text) FROM PUBLIC, anonymous, authenticated;

COMMIT;
