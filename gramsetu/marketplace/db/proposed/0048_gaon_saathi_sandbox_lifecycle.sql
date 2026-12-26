-- Scoped actions for submitted Gaon Saathi orders in disposable QA databases.
BEGIN;

CREATE TABLE marketplace.gaon_saathi_sandbox_return_requests (
  return_id uuid PRIMARY KEY REFERENCES marketplace.returns(id),
  requested_quantity numeric(12,3) NOT NULL CHECK (requested_quantity>0)
);
ALTER TABLE marketplace.gaon_saathi_sandbox_return_requests ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER gaon_saathi_sandbox_return_requests_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.gaon_saathi_sandbox_return_requests
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();
REVOKE ALL ON marketplace.gaon_saathi_sandbox_return_requests FROM PUBLIC,anonymous,authenticated;

CREATE FUNCTION marketplace.lock_gaon_saathi_sandbox_order_context(p_order_id uuid)
RETURNS TABLE (
  order_id uuid,order_status text,seller_id uuid,customer_profile_id uuid,buyer_id uuid,
  amount numeric,currency char(3),line_id uuid,stock_id uuid,pickup_location_id uuid,
  pickup_assignment_id uuid,quantity numeric
)
LANGUAGE plpgsql SET search_path = pg_catalog, marketplace
AS $$
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'gaon_saathi_sandbox_only' USING ERRCODE='42501';
  END IF;
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'gaon_saathi_auth_required' USING ERRCODE='28000';
  END IF;
  RETURN QUERY
    SELECT customer_order.id,customer_order.order_status,customer_order.seller_organisation_id,
           customer_order.customer_profile_id,customer.user_id,customer_order.grand_total,customer_order.currency,
           line.id,stock.id,plan.pickup_location_id,plan.pickup_assignment_id,line.quantity
      FROM marketplace.gaon_saathi_sandbox_order_submissions submission
      JOIN marketplace.orders customer_order ON customer_order.id=submission.order_id
      JOIN marketplace.customer_profiles customer ON customer.id=customer_order.customer_profile_id
      JOIN marketplace.order_lines line ON line.order_id=customer_order.id
      JOIN marketplace.stock_reservations stock ON stock.order_line_id=line.id
      JOIN marketplace.assisted_pickup_plans plan ON plan.stock_reservation_id=stock.id
     WHERE customer_order.id=p_order_id FOR UPDATE OF customer_order;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'gaon_saathi_sandbox_order_unavailable' USING ERRCODE='42501';
  END IF;
END;
$$;

CREATE FUNCTION marketplace.require_gaon_saathi_sandbox_seller(p_seller_id uuid)
RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog, marketplace
AS $$
BEGIN
  PERFORM 1 FROM marketplace.organisation_members member
    JOIN marketplace.organisations organisation ON organisation.id=member.organisation_id
   WHERE member.organisation_id=p_seller_id AND member.user_id=auth.uid()
     AND member.member_role IN ('OWNER','ADMIN') AND member.membership_status='ACTIVE'
     AND organisation.organisation_status IN ('ACTIVE','VERIFIED') FOR SHARE OF member,organisation;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'gaon_saathi_sandbox_seller_required' USING ERRCODE='42501';
  END IF;
END;
$$;

CREATE FUNCTION marketplace.require_gaon_saathi_sandbox_counter(p_site_id uuid)
RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog, marketplace
AS $$
BEGIN
  PERFORM 1 FROM marketplace.gaon_saathi_operator_site_assignments scope
    JOIN marketplace.inventory_locations site ON site.id=scope.site_location_id
    JOIN marketplace.organisation_members member ON member.id=scope.organisation_member_id
    JOIN marketplace.organisations organisation ON organisation.id=member.organisation_id
   WHERE site.id=p_site_id AND scope.revoked_at IS NULL AND site.location_status='ACTIVE'
     AND member.organisation_id=site.organisation_id AND member.user_id=auth.uid()
     AND member.member_role='PARTNER_OPERATOR' AND member.membership_status='ACTIVE'
     AND organisation.organisation_status IN ('ACTIVE','VERIFIED') FOR SHARE OF scope,site,member,organisation;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'gaon_saathi_sandbox_counter_required' USING ERRCODE='42501';
  END IF;
END;
$$;

CREATE FUNCTION marketplace.require_gaon_saathi_sandbox_stock_hold(p_stock_id uuid)
RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog, marketplace
AS $$
DECLARE
  v_now timestamptz := clock_timestamp();
BEGIN
  PERFORM 1 FROM marketplace.stock_reservations stock
    JOIN marketplace.order_lines line ON line.id=stock.order_line_id
   WHERE stock.id=p_stock_id AND stock.quantity=line.quantity AND stock.held_until>v_now
     AND stock.released_at IS NULL AND stock.consumed_at IS NULL
     AND marketplace.sandbox_fulfilment_hold_is_current(stock.id,v_now) FOR SHARE OF stock;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'gaon_saathi_sandbox_hold_unavailable' USING ERRCODE='55000';
  END IF;
END;
$$;

CREATE FUNCTION marketplace.transition_gaon_saathi_sandbox_order(p_order_id uuid,p_previous text,p_next text)
RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog, marketplace
AS $$
BEGIN
  UPDATE marketplace.orders SET order_status=p_next,updated_at=clock_timestamp()
   WHERE id=p_order_id AND order_status=p_previous;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'gaon_saathi_sandbox_order_state_changed' USING ERRCODE='55000';
  END IF;
  INSERT INTO marketplace.order_events(order_id,previous_status,next_status,actor_user_id)
  VALUES (p_order_id,p_previous,p_next,auth.uid());
END;
$$;

CREATE FUNCTION marketplace.start_my_gaon_saathi_sandbox_payment(p_order_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp
AS $$
DECLARE
  v_context record;
  v_payment_id uuid;
  v_reference text := 'gaon-sandbox-payment:'||p_order_id;
BEGIN
  SELECT * INTO STRICT v_context FROM marketplace.lock_gaon_saathi_sandbox_order_context(p_order_id);
  IF v_context.buyer_id<>auth.uid() THEN
    RAISE EXCEPTION 'gaon_saathi_sandbox_order_unavailable' USING ERRCODE='42501';
  END IF;

  SELECT id INTO v_payment_id FROM marketplace.payments WHERE order_id=p_order_id AND idempotency_key=v_reference;
  IF FOUND THEN
    RETURN v_payment_id;
  END IF;
  IF v_context.order_status<>'ORDER_CREATED' OR v_context.amount<=0 THEN
    RAISE EXCEPTION 'gaon_saathi_sandbox_order_state_changed' USING ERRCODE='55000';
  END IF;
  PERFORM marketplace.require_gaon_saathi_sandbox_stock_hold(v_context.stock_id);
  INSERT INTO marketplace.payments (
    order_id,payment_provider,provider_payment_reference,amount,currency,payment_status,idempotency_key
  ) VALUES (p_order_id,'GRAMSETU_SANDBOX',v_reference,v_context.amount,v_context.currency,'PENDING',v_reference)
  RETURNING id INTO v_payment_id;
  PERFORM marketplace.transition_gaon_saathi_sandbox_order(p_order_id,'ORDER_CREATED','PAYMENT_PENDING');
  RETURN v_payment_id;
END;
$$;

CREATE FUNCTION marketplace.pack_gaon_saathi_sandbox_order(p_order_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp
AS $$
DECLARE
  v_context record;
BEGIN
  SELECT * INTO STRICT v_context FROM marketplace.lock_gaon_saathi_sandbox_order_context(p_order_id);
  PERFORM marketplace.require_gaon_saathi_sandbox_seller(v_context.seller_id);
  IF EXISTS (SELECT 1 FROM marketplace.order_events WHERE order_id=p_order_id AND next_status='PACKED') THEN
    RETURN p_order_id;
  END IF;
  PERFORM 1 FROM marketplace.payments payment
    JOIN marketplace.sandbox_capture_journal capture ON capture.payment_id=payment.id
   WHERE payment.order_id=p_order_id AND payment.idempotency_key='gaon-sandbox-payment:'||p_order_id
     AND payment.payment_provider='GRAMSETU_SANDBOX' AND payment.payment_status='CAPTURED'
     AND capture.credit_account='ORDER_FUNDS_PENDING_ALLOCATION'
     AND capture.amount_minor=v_context.amount*100 AND capture.currency=v_context.currency
   FOR SHARE OF payment,capture;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'gaon_saathi_sandbox_capture_required' USING ERRCODE='55000';
  END IF;
  PERFORM marketplace.require_gaon_saathi_sandbox_stock_hold(v_context.stock_id);
  PERFORM marketplace.transition_gaon_saathi_sandbox_order(p_order_id,'PAYMENT_PENDING','PACKED');
  RETURN p_order_id;
END;
$$;

CREATE FUNCTION marketplace.handover_gaon_saathi_sandbox_order(
  p_order_id uuid,p_handover_id uuid,p_proof_sha256 text
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp
AS $$
DECLARE
  v_context record;
  v_handover marketplace.assisted_pickup_handovers;
BEGIN
  SELECT * INTO STRICT v_context FROM marketplace.lock_gaon_saathi_sandbox_order_context(p_order_id);
  PERFORM marketplace.require_gaon_saathi_sandbox_counter(v_context.pickup_location_id);
  IF v_context.order_status NOT IN ('PACKED','DELIVERED','RETURN_REQUESTED') THEN
    RAISE EXCEPTION 'gaon_saathi_sandbox_order_state_changed' USING ERRCODE='55000';
  END IF;
  v_handover := marketplace.complete_assisted_pickup(
    p_handover_id,v_context.stock_id,v_context.pickup_location_id,v_context.customer_profile_id,auth.uid(),p_proof_sha256
  );
  IF v_context.order_status='PACKED' THEN
    UPDATE marketplace.partner_assignments SET assignment_status='COMPLETED',completed_at=clock_timestamp()
     WHERE id=v_context.pickup_assignment_id AND order_id=p_order_id;
    PERFORM marketplace.transition_gaon_saathi_sandbox_order(p_order_id,'PACKED','DELIVERED');
  END IF;
  RETURN v_handover.handover_id;
END;
$$;

CREATE FUNCTION marketplace.request_my_gaon_saathi_sandbox_return(
  p_order_id uuid,p_return_id uuid,p_quantity numeric,p_reason text
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp
AS $$
DECLARE
  v_context record;
  v_existing record;
  v_reason text := btrim(p_reason);
BEGIN
  SELECT * INTO STRICT v_context FROM marketplace.lock_gaon_saathi_sandbox_order_context(p_order_id);
  IF v_context.buyer_id<>auth.uid() THEN
    RAISE EXCEPTION 'gaon_saathi_sandbox_order_unavailable' USING ERRCODE='42501';
  END IF;
  IF p_return_id IS NULL OR p_quantity IS NULL OR p_quantity<=0 OR p_quantity>v_context.quantity
     OR p_quantity<>round(p_quantity,3) OR v_reason IS NULL OR length(v_reason) NOT BETWEEN 1 AND 240 THEN
    RAISE EXCEPTION 'invalid_gaon_saathi_sandbox_return' USING ERRCODE='22023';
  END IF;
  SELECT item.order_id,item.order_line_id,item.customer_profile_id,item.return_reason,request.requested_quantity
    INTO v_existing FROM marketplace.returns item
    LEFT JOIN marketplace.gaon_saathi_sandbox_return_requests request ON request.return_id=item.id
   WHERE item.id=p_return_id;
  IF FOUND THEN
    IF (v_existing.order_id,v_existing.order_line_id,v_existing.customer_profile_id,
        v_existing.requested_quantity,v_existing.return_reason)
        IS DISTINCT FROM (p_order_id,v_context.line_id,v_context.customer_profile_id,p_quantity,v_reason) THEN
      RAISE EXCEPTION 'conflicting_gaon_saathi_sandbox_return' USING ERRCODE='22023';
    END IF;
    RETURN p_return_id;
  END IF;
  PERFORM marketplace.transition_gaon_saathi_sandbox_order(p_order_id,'DELIVERED','RETURN_REQUESTED');
  INSERT INTO marketplace.returns (id,order_id,order_line_id,customer_profile_id,return_reason)
  VALUES (p_return_id,p_order_id,v_context.line_id,v_context.customer_profile_id,v_reason);
  INSERT INTO marketplace.gaon_saathi_sandbox_return_requests (return_id,requested_quantity)
  VALUES (p_return_id,p_quantity);
  RETURN p_return_id;
END;
$$;

CREATE FUNCTION marketplace.approve_gaon_saathi_sandbox_return(p_order_id uuid,p_return_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp
AS $$
DECLARE
  v_context record;
  v_state text;
  v_quantity numeric;
BEGIN
  SELECT * INTO STRICT v_context FROM marketplace.lock_gaon_saathi_sandbox_order_context(p_order_id);
  PERFORM marketplace.require_gaon_saathi_sandbox_seller(v_context.seller_id);
  SELECT item.return_status,request.requested_quantity INTO v_state,v_quantity
    FROM marketplace.returns item
    JOIN marketplace.gaon_saathi_sandbox_return_requests request ON request.return_id=item.id
   WHERE item.id=p_return_id AND item.order_id=p_order_id AND item.order_line_id=v_context.line_id FOR UPDATE OF item;
  IF v_state IN ('APPROVED','RECEIVED') THEN
    RETURN p_return_id;
  END IF;
  IF v_state IS DISTINCT FROM 'REQUESTED' OR v_context.order_status<>'RETURN_REQUESTED' THEN
    RAISE EXCEPTION 'gaon_saathi_sandbox_return_not_requested' USING ERRCODE='55000';
  END IF;
  UPDATE marketplace.returns
     SET return_status='APPROVED',approved_receipt_quantity=v_quantity,
         approved_receipt_assignment_id=v_context.pickup_assignment_id,approved_receipt_location_id=v_context.pickup_location_id
   WHERE id=p_return_id;
  RETURN p_return_id;
END;
$$;

CREATE FUNCTION marketplace.receive_gaon_saathi_sandbox_return(
  p_order_id uuid,p_return_id uuid,p_quantity numeric,p_evidence_sha256 text
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp
AS $$
DECLARE
  v_context record;
  v_dispatch_id uuid;
  v_receipt marketplace.return_receipts;
BEGIN
  SELECT * INTO STRICT v_context FROM marketplace.lock_gaon_saathi_sandbox_order_context(p_order_id);
  PERFORM marketplace.require_gaon_saathi_sandbox_counter(v_context.pickup_location_id);
  PERFORM 1 FROM marketplace.returns item
    JOIN marketplace.gaon_saathi_sandbox_return_requests request ON request.return_id=item.id
   WHERE item.id=p_return_id AND item.order_id=p_order_id AND item.order_line_id=v_context.line_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'gaon_saathi_sandbox_return_unavailable' USING ERRCODE='42501';
  END IF;
  SELECT movement.id INTO STRICT v_dispatch_id FROM marketplace.inventory_movements movement
    JOIN marketplace.stock_reservations stock ON stock.inventory_lot_id=movement.inventory_lot_id
   WHERE stock.id=v_context.stock_id AND movement.movement_type='DISPATCH'
     AND movement.reference_type='ORDER_LINE' AND movement.reference_id=v_context.line_id;
  v_receipt := marketplace.receive_return_into_quarantine(
    p_return_id,v_dispatch_id,v_context.pickup_assignment_id,v_context.pickup_location_id,p_quantity,p_evidence_sha256
  );
  RETURN v_receipt.return_id;
END;
$$;

REVOKE ALL ON FUNCTION marketplace.lock_gaon_saathi_sandbox_order_context(uuid),
  marketplace.require_gaon_saathi_sandbox_seller(uuid),marketplace.require_gaon_saathi_sandbox_counter(uuid),
  marketplace.require_gaon_saathi_sandbox_stock_hold(uuid),marketplace.transition_gaon_saathi_sandbox_order(uuid,text,text)
  FROM PUBLIC,anonymous,authenticated;
REVOKE ALL ON FUNCTION marketplace.start_my_gaon_saathi_sandbox_payment(uuid),
  marketplace.pack_gaon_saathi_sandbox_order(uuid),marketplace.handover_gaon_saathi_sandbox_order(uuid,uuid,text),
  marketplace.request_my_gaon_saathi_sandbox_return(uuid,uuid,numeric,text),
  marketplace.approve_gaon_saathi_sandbox_return(uuid,uuid),
  marketplace.receive_gaon_saathi_sandbox_return(uuid,uuid,numeric,text) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.start_my_gaon_saathi_sandbox_payment(uuid),
  marketplace.pack_gaon_saathi_sandbox_order(uuid),marketplace.handover_gaon_saathi_sandbox_order(uuid,uuid,text),
  marketplace.request_my_gaon_saathi_sandbox_return(uuid,uuid,numeric,text),
  marketplace.approve_gaon_saathi_sandbox_return(uuid,uuid),
  marketplace.receive_gaon_saathi_sandbox_return(uuid,uuid,numeric,text) TO authenticated;

COMMIT;
