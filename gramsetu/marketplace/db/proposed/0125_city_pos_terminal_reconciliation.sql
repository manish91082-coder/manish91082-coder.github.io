-- Disposable Rule #27: terminal-bound allocation and explicit physical reconciliation.
-- These are trusted local test server primitives; no public/authenticated grants.
BEGIN;
DO $$ BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'city_pos_disposable_only' USING ERRCODE='42501';
  END IF;
END $$;
CREATE TABLE marketplace.city_pos_test_terminals (
  id uuid PRIMARY KEY,
  operator_user_id uuid NOT NULL REFERENCES neon_auth."user"(id),
  terminal_status text NOT NULL DEFAULT 'ACTIVE' CHECK (terminal_status IN ('ACTIVE','SUSPENDED')),
  queue_marker_id uuid UNIQUE,
  registered_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE marketplace.city_pos_test_terminal_allocations (
  allotment_id uuid PRIMARY KEY REFERENCES marketplace.city_pos_stock_allotments(id),
  terminal_id uuid NOT NULL REFERENCES marketplace.city_pos_test_terminals(id),
  bound_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE marketplace.city_pos_test_closures (
  id uuid PRIMARY KEY,
  allotment_id uuid NOT NULL UNIQUE REFERENCES marketplace.city_pos_test_terminal_allocations(allotment_id),
  operations_user_id uuid NOT NULL REFERENCES neon_auth."user"(id),
  physical_quantity integer NOT NULL CHECK (physical_quantity BETWEEN 0 AND 1000),
  receipt_quantity integer NOT NULL CHECK (receipt_quantity BETWEEN 0 AND 1000),
  evidence_ref uuid NOT NULL,
  closed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE marketplace.city_pos_test_terminals ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_pos_test_terminals FORCE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_pos_test_terminal_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_pos_test_terminal_allocations FORCE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_pos_test_closures ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_pos_test_closures FORCE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.city_pos_test_terminals,marketplace.city_pos_test_terminal_allocations,
 marketplace.city_pos_test_closures FROM PUBLIC,anonymous,authenticated;
CREATE INDEX city_pos_test_terminal_allocation_idx ON marketplace.city_pos_test_terminal_allocations(terminal_id);
CREATE TRIGGER city_pos_test_terminal_allocations_append_only
 BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.city_pos_test_terminal_allocations
 FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();
CREATE TRIGGER city_pos_test_closures_append_only 
 BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.city_pos_test_closures
 FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();

CREATE FUNCTION marketplace.require_city_pos_test_terminal(p_operator uuid,p_terminal uuid)
RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,marketplace AS $$
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' OR NOT EXISTS (
    SELECT 1 FROM marketplace.city_pos_test_terminals
    WHERE id=p_terminal AND operator_user_id=p_operator AND terminal_status='ACTIVE'
    FOR SHARE
  ) THEN
    RAISE EXCEPTION 'city_pos_terminal_not_authorised' USING ERRCODE='42501';
  END IF;
END $$;

-- Never rebind a terminal or erase/replace a previously enrolled queue marker.
CREATE FUNCTION marketplace.reject_city_pos_test_terminal_rebind()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,marketplace AS $$
BEGIN
  IF (OLD.id,OLD.operator_user_id) IS DISTINCT FROM (NEW.id,NEW.operator_user_id)
     OR (OLD.queue_marker_id IS NOT NULL AND OLD.queue_marker_id IS DISTINCT FROM NEW.queue_marker_id) THEN
    RAISE EXCEPTION 'city_pos_terminal_identity_immutable' USING ERRCODE='55000';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER city_pos_test_terminal_rebind_guard BEFORE UPDATE ON marketplace.city_pos_test_terminals
 FOR EACH ROW EXECUTE FUNCTION marketplace.reject_city_pos_test_terminal_rebind();

CREATE FUNCTION marketplace.read_city_pos_test_terminal_queue(p_operator uuid,p_terminal uuid)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,marketplace AS $$
DECLARE marker uuid;
BEGIN
  PERFORM marketplace.require_city_pos_test_terminal(p_operator,p_terminal);
  SELECT queue_marker_id INTO marker FROM marketplace.city_pos_test_terminals WHERE id=p_terminal;
  RETURN jsonb_build_object('queue_marker_id',marker,'queue_enrollment_allowed',
    marker IS NULL AND NOT EXISTS (
      SELECT 1 FROM marketplace.city_pos_test_terminal_allocations binding
      JOIN marketplace.city_pos_synthetic_receipts receipt USING(allotment_id)
      WHERE binding.terminal_id=p_terminal));
END $$;

-- The trusted service creates the random marker; the browser cannot choose it.
-- A lost response/cleared IDB must not be remedied by issuing another marker.
CREATE FUNCTION marketplace.enroll_city_pos_test_terminal_queue(p_operator uuid,p_terminal uuid,p_marker uuid)
RETURNS uuid LANGUAGE plpgsql SET search_path=pg_catalog,marketplace AS $$
DECLARE saved uuid;
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' OR p_marker IS NULL THEN
    RAISE EXCEPTION 'city_pos_terminal_not_authorised' USING ERRCODE='42501';
  END IF;
  SELECT queue_marker_id INTO saved FROM marketplace.city_pos_test_terminals
    WHERE id=p_terminal AND operator_user_id=p_operator AND terminal_status='ACTIVE' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'city_pos_terminal_not_authorised' USING ERRCODE='42501'; END IF;
  IF saved IS NOT NULL OR EXISTS (
      SELECT 1 FROM marketplace.city_pos_test_terminal_allocations binding
      JOIN marketplace.city_pos_synthetic_receipts receipt USING(allotment_id)
      WHERE binding.terminal_id=p_terminal
  ) THEN RAISE EXCEPTION 'city_pos_terminal_queue_recovery_required' USING ERRCODE='55000'; END IF;
  UPDATE marketplace.city_pos_test_terminals SET queue_marker_id=p_marker WHERE id=p_terminal;
  RETURN p_marker;
END $$;

CREATE FUNCTION marketplace.city_pos_test_allocated_operator_active(p_allotment uuid,p_operator uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,marketplace AS $$
  SELECT EXISTS (
    SELECT 1 FROM marketplace.city_pos_stock_allotments a
    JOIN marketplace.inventory_lots lot ON lot.id=a.inventory_lot_id
    JOIN marketplace.organisations org ON org.id=lot.organisation_id
    JOIN marketplace.seller_profiles sp ON sp.organisation_id=org.id
    JOIN marketplace.organisation_members m ON m.organisation_id=org.id AND m.user_id=p_operator
    WHERE a.id=p_allotment AND a.operator_user_id=p_operator
      AND org.organisation_status IN ('VERIFIED','ACTIVE') AND sp.verification_status='VERIFIED'
      AND m.membership_status='ACTIVE' AND m.member_role IN ('OWNER','ADMIN','SELLER_OPERATOR','INVENTORY_OPERATOR')
  )
$$;

CREATE FUNCTION marketplace.allocate_city_pos_test_terminal_stock(
 p_id uuid,p_lot uuid,p_listing uuid,p_operator uuid,p_terminal uuid,p_quantity integer
) RETURNS uuid LANGUAGE plpgsql SET search_path=pg_catalog,marketplace AS $$
DECLARE
  existing_terminal uuid;
  a marketplace.city_pos_stock_allotments;
BEGIN
  PERFORM marketplace.require_city_pos_test_terminal(p_operator,p_terminal);
  -- Serialize concurrent replays of the same ID across different terminals.
  IF p_id IS NULL THEN RAISE EXCEPTION 'invalid_city_pos_allotment' USING ERRCODE='22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_id::text,125));
  SELECT terminal_id INTO existing_terminal FROM marketplace.city_pos_test_terminal_allocations WHERE allotment_id=p_id;
  IF FOUND THEN
    IF existing_terminal<>p_terminal THEN
      RAISE EXCEPTION 'city_pos_terminal_binding_conflict' USING ERRCODE='42501';
    END IF;
    IF NOT marketplace.city_pos_test_allocated_operator_active(p_id,p_operator) OR EXISTS (
       SELECT 1 FROM marketplace.city_pos_test_closures WHERE allotment_id=p_id
    ) THEN
      RAISE EXCEPTION 'city_pos_terminal_allocation_closed' USING ERRCODE='55000';
    END IF;
    a := marketplace.allocate_city_pos_test_stock(p_id,p_lot,p_listing,p_operator,p_quantity);
    RETURN a.id;
  END IF;
  -- Never claim a legacy/unbound allocation after the fact.
  IF EXISTS (SELECT 1 FROM marketplace.city_pos_stock_allotments WHERE id=p_id) THEN
    RAISE EXCEPTION 'city_pos_unbound_allotment_review_required' USING ERRCODE='55000';
  END IF;
  a := marketplace.allocate_city_pos_test_stock(p_id,p_lot,p_listing,p_operator,p_quantity);
  INSERT INTO marketplace.city_pos_test_terminal_allocations(allotment_id,terminal_id) VALUES (a.id,p_terminal);
  RETURN a.id;
END $$;

CREATE FUNCTION marketplace.list_city_pos_test_terminal_allotments(p_operator uuid,p_terminal uuid)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,marketplace AS $$
BEGIN
  PERFORM marketplace.require_city_pos_test_terminal(p_operator,p_terminal);
  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object('id',a.id,'seller_listing_id',a.seller_listing_id,
      'operator_user_id',a.operator_user_id,'device_scope',b.terminal_id,'category_code','ART',
      'synthetic',true,'quantity',a.quantity,'unit_price_minor',(a.unit_price*100)::bigint,
      'receipts',coalesce((SELECT jsonb_agg(jsonb_build_object('id',r.id,'quantity',r.quantity) ORDER BY r.recorded_at,r.id)
          FROM marketplace.city_pos_synthetic_receipts r WHERE r.allotment_id=a.id),'[]'::jsonb))
      ORDER BY a.allocated_at,a.id)
    FROM marketplace.city_pos_test_terminal_allocations b
    JOIN marketplace.city_pos_stock_allotments a ON a.id=b.allotment_id
    WHERE b.terminal_id=p_terminal AND a.operator_user_id=p_operator
      AND marketplace.city_pos_test_allocated_operator_active(a.id,p_operator)
      AND NOT EXISTS (SELECT 1 FROM marketplace.city_pos_test_closures c WHERE c.allotment_id=a.id)
  ),'[]'::jsonb);
END $$;

CREATE FUNCTION marketplace.replay_city_pos_test_terminal_receipt(
 p_receipt uuid,p_allotment uuid,p_operator uuid,p_terminal uuid,p_quantity integer
) RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,marketplace AS $$
DECLARE r marketplace.city_pos_synthetic_receipts;
BEGIN
  PERFORM marketplace.require_city_pos_test_terminal(p_operator,p_terminal);
  -- Receipt and closure share this allocation row lock.
  PERFORM 1 FROM marketplace.city_pos_stock_allotments a
   JOIN marketplace.city_pos_test_terminal_allocations b ON b.allotment_id=a.id
   WHERE a.id=p_allotment AND a.operator_user_id=p_operator AND b.terminal_id=p_terminal
   FOR UPDATE OF a;
  IF NOT FOUND OR NOT marketplace.city_pos_test_allocated_operator_active(p_allotment,p_operator) THEN
    RAISE EXCEPTION 'city_pos_terminal_not_authorised' USING ERRCODE='42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM marketplace.city_pos_test_terminals WHERE id=p_terminal AND queue_marker_id IS NOT NULL) THEN
    RAISE EXCEPTION 'city_pos_terminal_queue_enrollment_required' USING ERRCODE='55000';
  END IF;
  IF EXISTS (SELECT 1 FROM marketplace.city_pos_test_closures WHERE allotment_id=p_allotment)
    AND NOT EXISTS (SELECT 1 FROM marketplace.city_pos_synthetic_receipts WHERE id=p_receipt AND allotment_id=p_allotment) THEN
    RAISE EXCEPTION 'city_pos_terminal_closed_review_required' USING ERRCODE='55000';
  END IF;
  r := marketplace.replay_city_pos_test_receipt(p_receipt,p_allotment,p_operator,p_quantity);
  RETURN jsonb_build_object('synthetic',true,'id',r.id,'allotment_id',r.allotment_id,
    'operator_user_id',r.operator_user_id,'quantity',r.quantity,'amount_minor',(r.amount*100)::bigint);
END $$;

CREATE FUNCTION marketplace.close_city_pos_test_terminal_allotment(
 p_close_id uuid,p_allotment uuid,p_operations uuid,p_counted integer,p_evidence_ref uuid,p_confirmed boolean
) RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,marketplace AS $$
DECLARE a marketplace.city_pos_stock_allotments; prior marketplace.city_pos_test_closures; sold integer;
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' OR NOT EXISTS (
    SELECT 1 FROM marketplace.platform_roles WHERE user_id=p_operations
      AND platform_role IN ('OPERATIONS_ADMIN','SUPER_ADMIN') AND revoked_at IS NULL
  ) THEN RAISE EXCEPTION 'city_pos_reconciliation_operations_required' USING ERRCODE='42501'; END IF;
  IF p_close_id IS NULL OR p_evidence_ref IS NULL OR p_counted IS NULL OR p_counted NOT BETWEEN 0 AND 1000
     OR p_confirmed IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'city_pos_reconciliation_confirmation_required' USING ERRCODE='22023';
  END IF;
  SELECT a0.* INTO a FROM marketplace.city_pos_stock_allotments a0
    JOIN marketplace.city_pos_test_terminal_allocations b ON b.allotment_id=a0.id
    WHERE a0.id=p_allotment FOR UPDATE OF a0;
  IF NOT FOUND OR a.operator_user_id=p_operations THEN
    RAISE EXCEPTION 'city_pos_reconciliation_independent_operations_required' USING ERRCODE='42501';
  END IF;
  SELECT * INTO prior FROM marketplace.city_pos_test_closures WHERE allotment_id=p_allotment;
  IF FOUND THEN
    IF (prior.id,prior.operations_user_id,prior.physical_quantity,prior.evidence_ref)
       IS DISTINCT FROM (p_close_id,p_operations,p_counted,p_evidence_ref) THEN
      RAISE EXCEPTION 'city_pos_reconciliation_replay_conflict' USING ERRCODE='22023';
    END IF;
    RETURN jsonb_build_object('synthetic',true,'id',prior.id,'returned_quantity',prior.physical_quantity,'receipt_quantity',prior.receipt_quantity);
  END IF;
  SELECT coalesce(sum(quantity),0)::integer INTO sold FROM marketplace.city_pos_synthetic_receipts WHERE allotment_id=p_allotment;
  -- Empty or erased local storage cannot prove absence of sales. A count short
  -- of the independently recorded receipts' remaining quantity stays unresolved.
  IF sold+p_counted<>a.quantity THEN
    RAISE EXCEPTION 'city_pos_reconciliation_count_or_receipt_missing' USING ERRCODE='55000';
  END IF;
  IF p_counted>0 THEN
    UPDATE marketplace.inventory_lots SET quantity_available=quantity_available+p_counted
      WHERE id=a.inventory_lot_id AND lot_status='AVAILABLE' AND expires_on IS NULL
        AND quantity_available+p_counted<=quantity_received;
    IF NOT FOUND THEN RAISE EXCEPTION 'city_pos_reconciliation_lot_unavailable' USING ERRCODE='55000'; END IF;
    INSERT INTO marketplace.inventory_movements(inventory_lot_id,movement_type,quantity_delta,reference_type,reference_id,actor_user_id)
      VALUES(a.inventory_lot_id,'RELEASE',p_counted,'CITY_POS_TEST_RECONCILIATION',p_close_id,p_operations);
  END IF;
  INSERT INTO marketplace.city_pos_test_closures(id,allotment_id,operations_user_id,physical_quantity,receipt_quantity,evidence_ref)
    VALUES(p_close_id,p_allotment,p_operations,p_counted,sold,p_evidence_ref);
  RETURN jsonb_build_object('synthetic',true,'id',p_close_id,'returned_quantity',p_counted,'receipt_quantity',sold);
END $$;
REVOKE ALL ON FUNCTION marketplace.require_city_pos_test_terminal(uuid,uuid),
 marketplace.reject_city_pos_test_terminal_rebind(),
 marketplace.read_city_pos_test_terminal_queue(uuid,uuid),
 marketplace.enroll_city_pos_test_terminal_queue(uuid,uuid,uuid),
 marketplace.city_pos_test_allocated_operator_active(uuid,uuid),
 marketplace.allocate_city_pos_test_terminal_stock(uuid,uuid,uuid,uuid,uuid,integer),
 marketplace.list_city_pos_test_terminal_allotments(uuid,uuid),
 marketplace.replay_city_pos_test_terminal_receipt(uuid,uuid,uuid,uuid,integer),
 marketplace.close_city_pos_test_terminal_allotment(uuid,uuid,uuid,integer,uuid,boolean)
 FROM PUBLIC,anonymous,authenticated;
COMMIT;
