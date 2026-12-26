-- Scope city pickup actions to the submitted disposable order and its assigned counter.
BEGIN;

CREATE FUNCTION marketplace.lock_franchise_sandbox_pickup_context(p_order_id uuid)
RETURNS TABLE (
  order_status text,seller_id uuid,customer_profile_id uuid,buyer_id uuid,amount numeric,currency char(3),
  stock_id uuid,site_id uuid,approval_id uuid,assignment_id uuid
)
LANGUAGE plpgsql SET search_path = pg_catalog, marketplace
AS $$
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'franchise_sandbox_only' USING ERRCODE='42501';
  END IF;
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'franchise_sandbox_order_unavailable' USING ERRCODE='42501';
  END IF;
  RETURN QUERY
    SELECT o.order_status,o.seller_organisation_id,o.customer_profile_id,customer.user_id,o.grand_total,o.currency,
           stock.id,plan.pickup_location_id,submission.pickup_approval_id,plan.pickup_assignment_id
      FROM marketplace.franchise_sandbox_pickup_submissions submission
      JOIN marketplace.orders o ON o.id=submission.order_id AND o.customer_profile_id=submission.customer_profile_id
      JOIN marketplace.customer_profiles customer ON customer.id=o.customer_profile_id
      JOIN marketplace.order_lines line ON line.order_id=o.id
      JOIN marketplace.stock_reservations stock ON stock.order_line_id=line.id
      JOIN marketplace.assisted_pickup_plans plan ON plan.stock_reservation_id=stock.id
        AND plan.customer_profile_id=customer.id AND plan.partner_site_approval_id=submission.pickup_approval_id
     WHERE o.id=p_order_id FOR UPDATE OF o;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'franchise_sandbox_order_unavailable' USING ERRCODE='42501';
  END IF;
END;
$$;

CREATE FUNCTION marketplace.require_franchise_sandbox_pickup_counter(p_approval_id uuid,p_site_id uuid,p_user_id uuid)
RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, marketplace
AS $$
BEGIN
  PERFORM 1
    FROM marketplace.franchise_sandbox_pickup_counter_assignments scope
    JOIN marketplace.organisation_members member ON member.id=scope.organisation_member_id
    JOIN marketplace.inventory_locations site ON site.organisation_id=member.organisation_id
    JOIN marketplace.organisations counter ON counter.id=member.organisation_id
    JOIN marketplace.partner_pickup_site_approvals approval ON approval.id=scope.pickup_approval_id
      AND approval.pickup_location_id=site.id
   WHERE scope.pickup_approval_id=p_approval_id AND scope.revoked_at IS NULL
     AND (p_user_id IS NULL OR member.user_id=p_user_id) AND member.member_role='PARTNER_OPERATOR' AND member.membership_status='ACTIVE'
     AND site.id=p_site_id AND site.location_status='ACTIVE'
     AND counter.organisation_type='FRANCHISE_OPERATOR' AND counter.organisation_status IN ('ACTIVE','VERIFIED')
     AND approval.approval_status='VERIFIED'
   FOR SHARE OF scope,member,site,counter,approval;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'franchise_sandbox_counter_required' USING ERRCODE='42501';
  END IF;
END;
$$;

CREATE FUNCTION marketplace.start_my_franchise_sandbox_payment(p_order_id uuid)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp
AS $$
DECLARE
  v_order record;
  v_payment uuid;
  v_reference text := 'franchise-sandbox-payment:'||p_order_id;
BEGIN
  SELECT * INTO STRICT v_order FROM marketplace.lock_franchise_sandbox_pickup_context(p_order_id);
  IF v_order.buyer_id<>auth.uid() THEN
    RAISE EXCEPTION 'franchise_sandbox_order_unavailable' USING ERRCODE='42501';
  END IF;
  SELECT id INTO v_payment FROM marketplace.payments WHERE order_id=p_order_id AND idempotency_key=v_reference;
  IF FOUND THEN
    RETURN v_payment;
  END IF;
  IF v_order.order_status<>'ORDER_CREATED' OR v_order.amount<=0 THEN
    RAISE EXCEPTION 'franchise_sandbox_order_state_changed' USING ERRCODE='55000';
  END IF;
  PERFORM marketplace.require_franchise_sandbox_pickup_counter(v_order.approval_id,v_order.site_id,NULL);
  PERFORM marketplace.require_gaon_saathi_sandbox_stock_hold(v_order.stock_id);
  INSERT INTO marketplace.payments (
    order_id,payment_provider,provider_payment_reference,amount,currency,payment_status,idempotency_key
  ) VALUES (p_order_id,'GRAMSETU_SANDBOX',v_reference,v_order.amount,v_order.currency,'PENDING',v_reference)
  RETURNING id INTO v_payment;
  PERFORM marketplace.transition_gaon_saathi_sandbox_order(p_order_id,'ORDER_CREATED','PAYMENT_PENDING');
  RETURN v_payment;
END;
$$;

CREATE FUNCTION marketplace.pack_franchise_sandbox_pickup(p_order_id uuid)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp
AS $$
DECLARE
  v_order record;
BEGIN
  SELECT * INTO STRICT v_order FROM marketplace.lock_franchise_sandbox_pickup_context(p_order_id);
  PERFORM marketplace.require_gaon_saathi_sandbox_seller(v_order.seller_id);
  IF EXISTS (SELECT 1 FROM marketplace.order_events WHERE order_id=p_order_id AND next_status='PACKED') THEN
    RETURN p_order_id;
  END IF;
  IF v_order.order_status<>'PAYMENT_PENDING' THEN
    RAISE EXCEPTION 'franchise_sandbox_order_state_changed' USING ERRCODE='55000';
  END IF;
  PERFORM 1 FROM marketplace.payments payment
    JOIN marketplace.sandbox_capture_journal capture ON capture.payment_id=payment.id
   WHERE payment.order_id=p_order_id AND payment.idempotency_key='franchise-sandbox-payment:'||p_order_id
     AND payment.payment_provider='GRAMSETU_SANDBOX' AND payment.payment_status='CAPTURED'
     AND capture.credit_account='ORDER_FUNDS_PENDING_ALLOCATION'
     AND capture.amount_minor=v_order.amount*100 AND capture.currency=v_order.currency
   FOR SHARE OF payment,capture;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'franchise_sandbox_capture_required' USING ERRCODE='55000';
  END IF;
  PERFORM marketplace.require_franchise_sandbox_pickup_counter(v_order.approval_id,v_order.site_id,NULL);
  PERFORM marketplace.require_gaon_saathi_sandbox_stock_hold(v_order.stock_id);
  PERFORM marketplace.transition_gaon_saathi_sandbox_order(p_order_id,'PAYMENT_PENDING','PACKED');
  RETURN p_order_id;
END;
$$;

CREATE FUNCTION marketplace.handover_franchise_sandbox_pickup(
  p_order_id uuid,p_handover_id uuid,p_proof_sha256 text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp
AS $$
DECLARE
  v_order record;
  v_handover marketplace.assisted_pickup_handovers;
BEGIN
  SELECT * INTO STRICT v_order FROM marketplace.lock_franchise_sandbox_pickup_context(p_order_id);
  PERFORM marketplace.require_franchise_sandbox_pickup_counter(v_order.approval_id,v_order.site_id,auth.uid());
  IF v_order.order_status NOT IN ('PACKED','DELIVERED','RETURN_REQUESTED') THEN
    RAISE EXCEPTION 'franchise_sandbox_order_state_changed' USING ERRCODE='55000';
  END IF;
  v_handover := marketplace.complete_assisted_pickup(
    p_handover_id,v_order.stock_id,v_order.site_id,v_order.customer_profile_id,auth.uid(),p_proof_sha256
  );
  IF v_order.order_status='PACKED' THEN
    UPDATE marketplace.partner_assignments SET assignment_status='COMPLETED',completed_at=clock_timestamp()
     WHERE id=v_order.assignment_id AND order_id=p_order_id;
    PERFORM marketplace.transition_gaon_saathi_sandbox_order(p_order_id,'PACKED','DELIVERED');
  END IF;
  RETURN v_handover.handover_id;
END;
$$;

CREATE FUNCTION marketplace.list_my_franchise_sandbox_pickup_orders(p_limit integer DEFAULT 10)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp
AS $$
DECLARE
  v_customer uuid;
  v_orders jsonb;
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'franchise_sandbox_only' USING ERRCODE='42501';
  END IF;
  SELECT id INTO v_customer FROM marketplace.customer_profiles WHERE user_id=auth.uid();
  IF NOT FOUND THEN
    RAISE EXCEPTION 'franchise_sandbox_customer_required' USING ERRCODE='42501';
  END IF;
  IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 20 THEN
    RAISE EXCEPTION 'franchise_sandbox_invalid_order_limit' USING ERRCODE='22023';
  END IF;

  SELECT COALESCE(jsonb_agg(recent.summary ORDER BY recent.created_at DESC,recent.id DESC),'[]'::jsonb)
    INTO v_orders
    FROM (
      SELECT o.id,o.created_at,jsonb_build_object(
        'order_id',o.id,'status',o.order_status,'product_name',line.product_name_snapshot,'quantity',line.quantity,
        'pickup_site',site.location_name,'opens_at',slot.opens_at AT TIME ZONE 'UTC',
        'closes_at',slot.closes_at AT TIME ZONE 'UTC',
        'grand_total',o.grand_total,'currency',o.currency,
        'payment_status',COALESCE(payment.payment_status,'NOT_STARTED'),
        'can_start_payment',o.order_status='ORDER_CREATED' AND o.grand_total>0
          AND stock.released_at IS NULL AND stock.consumed_at IS NULL
          AND stock.held_until>statement_timestamp() AND stock.quantity=line.quantity
          AND marketplace.sandbox_fulfilment_hold_is_current(stock.id,statement_timestamp())
          AND EXISTS (
            SELECT 1 FROM marketplace.franchise_sandbox_pickup_counter_assignments assignment
              JOIN marketplace.organisation_members member ON member.id=assignment.organisation_member_id
             WHERE assignment.pickup_approval_id=submission.pickup_approval_id AND assignment.revoked_at IS NULL
               AND member.organisation_id=site.organisation_id AND member.membership_status='ACTIVE'
               AND member.member_role='PARTNER_OPERATOR'
          )
      ) || jsonb_strip_nulls(jsonb_build_object('previous_order_id',replacement.original_order_id)) AS summary
      FROM marketplace.franchise_sandbox_pickup_submissions submission
      LEFT JOIN marketplace.franchise_pickup_centre_changes replacement ON replacement.replacement_order_id=submission.order_id
      JOIN marketplace.orders o ON o.id=submission.order_id AND o.customer_profile_id=v_customer
      JOIN marketplace.order_lines line ON line.order_id=o.id
      JOIN marketplace.stock_reservations stock ON stock.order_line_id=line.id
      JOIN marketplace.assisted_pickup_plans plan ON plan.stock_reservation_id=stock.id
      JOIN marketplace.inventory_locations site ON site.id=plan.pickup_location_id
      JOIN marketplace.assisted_pickup_slot_holds hold ON hold.stock_reservation_id=stock.id
      JOIN marketplace.assisted_pickup_slots slot ON slot.id=hold.slot_id
      LEFT JOIN marketplace.payments payment ON payment.order_id=o.id
        AND payment.idempotency_key='franchise-sandbox-payment:'||o.id AND payment.payment_provider='GRAMSETU_SANDBOX'
      WHERE submission.customer_profile_id=v_customer AND NOT EXISTS (
        SELECT 1 FROM marketplace.franchise_pickup_centre_changes change WHERE change.original_order_id=o.id
      )
      ORDER BY o.created_at DESC,o.id DESC LIMIT p_limit
    ) recent;
  RETURN v_orders;
END;
$$;

REVOKE ALL ON FUNCTION marketplace.lock_franchise_sandbox_pickup_context(uuid),
  marketplace.require_franchise_sandbox_pickup_counter(uuid,uuid,uuid),
  marketplace.start_my_franchise_sandbox_payment(uuid),marketplace.pack_franchise_sandbox_pickup(uuid),
  marketplace.handover_franchise_sandbox_pickup(uuid,uuid,text),
  marketplace.list_my_franchise_sandbox_pickup_orders(integer) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.start_my_franchise_sandbox_payment(uuid),
  marketplace.pack_franchise_sandbox_pickup(uuid),marketplace.handover_franchise_sandbox_pickup(uuid,uuid,text),
  marketplace.list_my_franchise_sandbox_pickup_orders(integer) TO authenticated;

COMMIT;
