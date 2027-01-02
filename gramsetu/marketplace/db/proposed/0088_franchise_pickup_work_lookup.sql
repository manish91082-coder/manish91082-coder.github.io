-- Scoped staff summary for packing and handover in the disposable city workspace.
BEGIN;

CREATE FUNCTION marketplace.read_franchise_sandbox_pickup_work(p_order_id uuid,p_workspace text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
DECLARE
  v_order record;
  v_summary jsonb;
  v_seller boolean;
BEGIN
  IF p_workspace IS NULL OR p_workspace NOT IN ('SELLER','COUNTER') THEN
    RAISE EXCEPTION 'franchise_sandbox_invalid_workspace' USING ERRCODE='22023';
  END IF;
  v_seller := p_workspace='SELLER';
  SELECT * INTO STRICT v_order FROM marketplace.lock_franchise_sandbox_pickup_context(p_order_id);
  IF v_seller THEN
    PERFORM marketplace.require_gaon_saathi_sandbox_seller(v_order.seller_id);
  ELSE
    PERFORM marketplace.require_franchise_sandbox_pickup_counter(v_order.approval_id,v_order.site_id,auth.uid());
  END IF;
  SELECT jsonb_build_object(
    'order_id',p_order_id,'status',v_order.order_status,'product_name',line.product_name_snapshot,
    'quantity',line.quantity,'pickup_site',site.location_name,
    'can_pack',v_seller AND v_order.order_status='PAYMENT_PENDING' AND stock.released_at IS NULL
      AND stock.consumed_at IS NULL AND stock.quantity=line.quantity AND stock.held_until>statement_timestamp()
      AND marketplace.sandbox_fulfilment_hold_is_current(v_order.stock_id,statement_timestamp()) AND EXISTS (
      SELECT 1 FROM marketplace.payments payment
      JOIN marketplace.sandbox_capture_journal capture ON capture.payment_id=payment.id
      WHERE payment.order_id=p_order_id AND payment.idempotency_key='franchise-sandbox-payment:'||p_order_id
        AND payment.payment_provider='GRAMSETU_SANDBOX' AND payment.payment_status='CAPTURED'
        AND capture.credit_account='ORDER_FUNDS_PENDING_ALLOCATION'
        AND capture.amount_minor=v_order.amount*100 AND capture.currency=v_order.currency
    ),
    'can_handover',NOT v_seller AND v_order.order_status='PACKED' AND stock.released_at IS NULL
      AND stock.consumed_at IS NULL AND stock.quantity=line.quantity AND stock.held_until>statement_timestamp()
      AND slot.opens_at<=statement_timestamp() AND slot.closes_at>statement_timestamp() AND slot.slot_status='OPEN'
      AND plan.proof_expires_at>statement_timestamp()
      AND marketplace.sandbox_fulfilment_hold_is_current(v_order.stock_id,statement_timestamp()))
    INTO STRICT v_summary FROM marketplace.stock_reservations stock
    JOIN marketplace.order_lines line ON line.id=stock.order_line_id
    JOIN marketplace.inventory_locations site ON site.id=v_order.site_id
    JOIN marketplace.assisted_pickup_plans plan ON plan.stock_reservation_id=stock.id
    JOIN marketplace.assisted_pickup_slot_holds slot_hold ON slot_hold.stock_reservation_id=stock.id
    JOIN marketplace.assisted_pickup_slots slot ON slot.id=slot_hold.slot_id
    WHERE stock.id=v_order.stock_id;
  RETURN v_summary;
END;
$$;

REVOKE ALL ON FUNCTION marketplace.read_franchise_sandbox_pickup_work(uuid,text) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.read_franchise_sandbox_pickup_work(uuid,text) TO authenticated;

COMMIT;
