-- Scoped workspace status. The mutation functions independently check every action.
BEGIN;

CREATE FUNCTION marketplace.read_gaon_saathi_sandbox_lifecycle(p_order_id uuid,p_workspace_role text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp
AS $$
DECLARE
  v_order record;
  v_can_use_hold boolean;
  v_payment_status text;
  v_actions text[];
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'gaon_saathi_sandbox_only' USING ERRCODE='42501';
  END IF;
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'gaon_saathi_auth_required' USING ERRCODE='28000';
  END IF;

  SELECT customer_order.order_status,customer_order.seller_organisation_id,customer.user_id AS buyer_id,
         customer_order.grand_total,customer_order.currency,line.product_name_snapshot,line.quantity,
         stock.id AS stock_id,stock.held_until,stock.released_at,stock.consumed_at,
         plan.pickup_location_id,site.location_name,slot.opens_at AS pickup_opens_at,slot.closes_at AS pickup_closes_at,
         return_case.return_id,return_case.return_status,
         return_case.requested_quantity,return_case.approved_receipt_quantity,return_case.return_reason,
         return_case.received_quantity
    INTO v_order
    FROM marketplace.gaon_saathi_sandbox_order_submissions submission
    JOIN marketplace.orders customer_order ON customer_order.id=submission.order_id
    JOIN marketplace.customer_profiles customer ON customer.id=customer_order.customer_profile_id
    JOIN marketplace.order_lines line ON line.order_id=customer_order.id
    JOIN marketplace.stock_reservations stock ON stock.order_line_id=line.id
    JOIN marketplace.assisted_pickup_plans plan ON plan.stock_reservation_id=stock.id
    JOIN marketplace.inventory_locations site ON site.id=plan.pickup_location_id
    LEFT JOIN marketplace.assisted_pickup_slot_holds hold ON hold.stock_reservation_id=stock.id
    LEFT JOIN marketplace.assisted_pickup_slots slot ON slot.id=hold.slot_id
    LEFT JOIN LATERAL (
      SELECT item.id AS return_id,item.return_status,item.approved_receipt_quantity,item.return_reason,
             request.requested_quantity,receipt.quantity AS received_quantity
        FROM marketplace.returns item
        JOIN marketplace.gaon_saathi_sandbox_return_requests request ON request.return_id=item.id
        LEFT JOIN marketplace.return_receipts receipt ON receipt.return_id=item.id
       WHERE item.order_id=customer_order.id AND item.order_line_id=line.id
       ORDER BY item.created_at DESC,item.id LIMIT 1
    ) return_case ON true
   WHERE submission.order_id=p_order_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'gaon_saathi_sandbox_order_unavailable' USING ERRCODE='42501';
  END IF;

  CASE p_workspace_role
    WHEN 'buyer' THEN
      IF v_order.buyer_id<>auth.uid() THEN
        RAISE EXCEPTION 'gaon_saathi_sandbox_order_unavailable' USING ERRCODE='42501';
      END IF;
    WHEN 'seller' THEN
      PERFORM marketplace.require_gaon_saathi_sandbox_seller(v_order.seller_organisation_id);
    WHEN 'counter' THEN
      PERFORM marketplace.require_gaon_saathi_sandbox_counter(v_order.pickup_location_id);
    ELSE
      RAISE EXCEPTION 'gaon_saathi_sandbox_order_unavailable' USING ERRCODE='42501';
  END CASE;

  v_can_use_hold := v_order.released_at IS NULL AND v_order.consumed_at IS NULL
    AND v_order.held_until>clock_timestamp()
    AND marketplace.sandbox_fulfilment_hold_is_current(v_order.stock_id,clock_timestamp());
  IF p_workspace_role<>'counter' THEN
    SELECT CASE WHEN capture.credit_account='PAYMENT_REVIEW_SUSPENSE' THEN 'CAPTURE_REVIEW'
                WHEN capture.amount_minor IS NULL AND payment.payment_status='CAPTURED' THEN 'CAPTURE_REVIEW'
                ELSE payment.payment_status END
      INTO v_payment_status FROM marketplace.payments payment
      LEFT JOIN marketplace.sandbox_capture_journal capture ON capture.payment_id=payment.id
     WHERE payment.order_id=p_order_id AND payment.idempotency_key='gaon-sandbox-payment:'||p_order_id
       AND payment.payment_provider='GRAMSETU_SANDBOX';
  END IF;

  v_actions := CASE p_workspace_role
    WHEN 'buyer' THEN CASE
      WHEN v_order.order_status='ORDER_CREATED' AND v_can_use_hold THEN ARRAY['start_payment']
      WHEN v_order.order_status='DELIVERED' THEN ARRAY['request_return']
    END
    WHEN 'seller' THEN CASE
      WHEN v_order.order_status='PAYMENT_PENDING' AND v_can_use_hold AND v_payment_status='CAPTURED'
        THEN ARRAY['pack']
      WHEN v_order.order_status='RETURN_REQUESTED' AND v_order.return_status='REQUESTED' THEN ARRAY['approve_return']
    END
    WHEN 'counter' THEN CASE
      WHEN v_order.order_status='PACKED' AND v_can_use_hold THEN ARRAY['handover']
      WHEN v_order.order_status='RETURN_REQUESTED' AND v_order.return_status='APPROVED' THEN ARRAY['receive_return']
    END
  END;

  RETURN jsonb_build_object(
    'order_id',p_order_id,'order_status',v_order.order_status,'product_name',v_order.product_name_snapshot,
    'quantity',v_order.quantity,'pickup_location',v_order.location_name,
    'pickup_opens_at',CASE WHEN p_workspace_role='buyer' THEN v_order.pickup_opens_at END,
    'pickup_closes_at',CASE WHEN p_workspace_role='buyer' THEN v_order.pickup_closes_at END,
    'grand_total',CASE WHEN p_workspace_role<>'counter' THEN v_order.grand_total END,
    'currency',CASE WHEN p_workspace_role<>'counter' THEN v_order.currency END,
    'payment_status',CASE WHEN p_workspace_role<>'counter' THEN COALESCE(v_payment_status,'NOT_STARTED') END,
    'return_id',v_order.return_id,'return_status',v_order.return_status,'requested_quantity',v_order.requested_quantity,
    'approved_quantity',v_order.approved_receipt_quantity,'received_quantity',v_order.received_quantity,
    'return_reason',CASE WHEN p_workspace_role<>'counter' THEN v_order.return_reason END,
    'actions',COALESCE(v_actions,ARRAY[]::text[])
  ) || CASE WHEN p_workspace_role='buyer' THEN jsonb_strip_nulls(jsonb_build_object(
    'replacement_order_id',(SELECT replacement_order_id FROM marketplace.gaon_saathi_pickup_centre_changes
                             WHERE original_order_id=p_order_id),
    'previous_order_id',(SELECT original_order_id FROM marketplace.gaon_saathi_pickup_centre_changes
                          WHERE replacement_order_id=p_order_id)
  )) ELSE '{}'::jsonb END;
END;
$$;

REVOKE ALL ON FUNCTION marketplace.read_gaon_saathi_sandbox_lifecycle(uuid,text) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.read_gaon_saathi_sandbox_lifecycle(uuid,text) TO authenticated;

COMMIT;
