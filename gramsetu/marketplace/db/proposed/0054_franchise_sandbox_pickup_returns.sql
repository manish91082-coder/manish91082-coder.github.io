-- Role-scoped partial return to the original franchise counter in disposable QA.
BEGIN;

CREATE TABLE marketplace.franchise_sandbox_pickup_return_requests (
  return_id uuid PRIMARY KEY REFERENCES marketplace.returns(id),
  requested_quantity numeric(12,3) NOT NULL CHECK (requested_quantity>0)
);
ALTER TABLE marketplace.franchise_sandbox_pickup_return_requests ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER franchise_sandbox_pickup_return_requests_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.franchise_sandbox_pickup_return_requests
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();

CREATE FUNCTION marketplace.request_my_franchise_sandbox_return(
  p_order_id uuid,p_return_id uuid,p_quantity numeric,p_reason text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp
AS $$
DECLARE
  v_order record;
  v_line uuid;
  v_dispatched numeric;
  v_reason text := btrim(p_reason);
  v_existing record;
BEGIN
  SELECT * INTO STRICT v_order FROM marketplace.lock_franchise_sandbox_pickup_context(p_order_id);
  IF v_order.buyer_id<>auth.uid() THEN
    RAISE EXCEPTION 'franchise_sandbox_order_unavailable' USING ERRCODE='42501';
  END IF;
  SELECT order_line_id,quantity INTO v_line,v_dispatched
    FROM marketplace.stock_reservations WHERE id=v_order.stock_id AND consumed_at IS NOT NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'franchise_sandbox_return_not_delivered' USING ERRCODE='55000';
  END IF;
  IF p_return_id IS NULL OR p_quantity IS NULL OR p_quantity<=0 OR p_quantity>v_dispatched
     OR p_quantity<>round(p_quantity,3) OR v_reason IS NULL OR length(v_reason) NOT BETWEEN 1 AND 240 THEN
    RAISE EXCEPTION 'franchise_sandbox_invalid_return' USING ERRCODE='22023';
  END IF;
  SELECT item.order_id,item.order_line_id,item.customer_profile_id,item.return_reason,request.requested_quantity
    INTO v_existing FROM marketplace.returns item
    LEFT JOIN marketplace.franchise_sandbox_pickup_return_requests request ON request.return_id=item.id
   WHERE item.id=p_return_id;
  IF FOUND THEN
    IF (v_existing.order_id,v_existing.order_line_id,v_existing.customer_profile_id,
        v_existing.requested_quantity,v_existing.return_reason)
        IS DISTINCT FROM (p_order_id,v_line,v_order.customer_profile_id,p_quantity,v_reason) THEN
      RAISE EXCEPTION 'franchise_sandbox_conflicting_return' USING ERRCODE='22023';
    END IF;
    RETURN p_return_id;
  END IF;
  PERFORM marketplace.transition_gaon_saathi_sandbox_order(p_order_id,'DELIVERED','RETURN_REQUESTED');
  INSERT INTO marketplace.returns(id,order_id,order_line_id,customer_profile_id,return_reason)
  VALUES (p_return_id,p_order_id,v_line,v_order.customer_profile_id,v_reason);
  INSERT INTO marketplace.franchise_sandbox_pickup_return_requests(return_id,requested_quantity)
  VALUES (p_return_id,p_quantity);
  RETURN p_return_id;
END;
$$;

CREATE FUNCTION marketplace.approve_franchise_sandbox_return(p_order_id uuid,p_return_id uuid)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp
AS $$
DECLARE
  v_order record;
  v_quantity numeric;
  v_state text;
BEGIN
  SELECT * INTO STRICT v_order FROM marketplace.lock_franchise_sandbox_pickup_context(p_order_id);
  PERFORM marketplace.require_gaon_saathi_sandbox_seller(v_order.seller_id);
  SELECT item.return_status,request.requested_quantity INTO v_state,v_quantity
    FROM marketplace.returns item
    JOIN marketplace.franchise_sandbox_pickup_return_requests request ON request.return_id=item.id
    JOIN marketplace.stock_reservations stock ON stock.order_line_id=item.order_line_id
   WHERE item.id=p_return_id AND item.order_id=p_order_id AND stock.id=v_order.stock_id
   FOR UPDATE OF item;
  IF v_state IN ('APPROVED','RECEIVED') THEN
    RETURN p_return_id;
  END IF;
  IF v_state IS DISTINCT FROM 'REQUESTED' OR v_order.order_status<>'RETURN_REQUESTED' THEN
    RAISE EXCEPTION 'franchise_sandbox_return_not_requested' USING ERRCODE='55000';
  END IF;
  PERFORM marketplace.require_franchise_sandbox_pickup_counter(v_order.approval_id,v_order.site_id,NULL);
  UPDATE marketplace.returns
     SET return_status='APPROVED',approved_receipt_quantity=v_quantity,
         approved_receipt_assignment_id=v_order.assignment_id,approved_receipt_location_id=v_order.site_id
   WHERE id=p_return_id;
  RETURN p_return_id;
END;
$$;

CREATE FUNCTION marketplace.receive_franchise_sandbox_return(
  p_order_id uuid,p_return_id uuid,p_quantity numeric,p_evidence_sha256 text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp
AS $$
DECLARE
  v_order record;
  v_dispatch uuid;
  v_receipt marketplace.return_receipts;
BEGIN
  SELECT * INTO STRICT v_order FROM marketplace.lock_franchise_sandbox_pickup_context(p_order_id);
  PERFORM marketplace.require_franchise_sandbox_pickup_counter(v_order.approval_id,v_order.site_id,auth.uid());
  PERFORM 1 FROM marketplace.returns item
    JOIN marketplace.franchise_sandbox_pickup_return_requests request ON request.return_id=item.id
    JOIN marketplace.stock_reservations stock ON stock.order_line_id=item.order_line_id
   WHERE item.id=p_return_id AND item.order_id=p_order_id AND stock.id=v_order.stock_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'franchise_sandbox_return_unavailable' USING ERRCODE='42501';
  END IF;
  SELECT movement.id INTO STRICT v_dispatch
    FROM marketplace.inventory_movements movement
    JOIN marketplace.stock_reservations stock ON stock.inventory_lot_id=movement.inventory_lot_id
   WHERE stock.id=v_order.stock_id AND movement.movement_type='DISPATCH'
     AND movement.reference_type='ORDER_LINE' AND movement.reference_id=stock.order_line_id;
  v_receipt := marketplace.receive_return_into_quarantine(
    p_return_id,v_dispatch,v_order.assignment_id,v_order.site_id,p_quantity,p_evidence_sha256
  );
  RETURN v_receipt.return_id;
END;
$$;

CREATE FUNCTION marketplace.read_my_franchise_sandbox_return(p_order_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp
AS $$
DECLARE
  v_return jsonb;
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'franchise_sandbox_only' USING ERRCODE='42501';
  END IF;
  SELECT CASE WHEN buyer_return.id IS NULL THEN NULL ELSE jsonb_build_object(
           'return_id',buyer_return.id,'status',buyer_return.return_status,
           'requested_quantity',buyer_return.requested_quantity,
           'approved_quantity',buyer_return.approved_receipt_quantity,
           'received_quantity',buyer_return.received_quantity) END
    INTO v_return
    FROM marketplace.franchise_sandbox_pickup_submissions submission
    JOIN marketplace.customer_profiles customer ON customer.id=submission.customer_profile_id
    LEFT JOIN LATERAL (
      SELECT item.id,item.return_status,item.approved_receipt_quantity,
             request.requested_quantity,receipt.quantity AS received_quantity
        FROM marketplace.franchise_sandbox_pickup_return_requests request
        JOIN marketplace.returns item ON item.id=request.return_id
        LEFT JOIN marketplace.return_receipts receipt ON receipt.return_id=item.id
       WHERE item.order_id=submission.order_id AND item.customer_profile_id=customer.id
       ORDER BY item.created_at DESC,item.id DESC LIMIT 1
    ) buyer_return ON true
   WHERE submission.order_id=p_order_id AND customer.user_id=auth.uid();
  IF NOT FOUND THEN
    RAISE EXCEPTION 'franchise_sandbox_order_unavailable' USING ERRCODE='42501';
  END IF;
  RETURN v_return;
END;
$$;

REVOKE ALL ON marketplace.franchise_sandbox_pickup_return_requests FROM PUBLIC,anonymous,authenticated;
REVOKE ALL ON FUNCTION marketplace.request_my_franchise_sandbox_return(uuid,uuid,numeric,text),
  marketplace.approve_franchise_sandbox_return(uuid,uuid),
  marketplace.receive_franchise_sandbox_return(uuid,uuid,numeric,text),
  marketplace.read_my_franchise_sandbox_return(uuid) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.request_my_franchise_sandbox_return(uuid,uuid,numeric,text),
  marketplace.approve_franchise_sandbox_return(uuid,uuid),
  marketplace.receive_franchise_sandbox_return(uuid,uuid,numeric,text),
  marketplace.read_my_franchise_sandbox_return(uuid) TO authenticated;

COMMIT;
