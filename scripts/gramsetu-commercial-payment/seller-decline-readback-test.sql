-- Local review companion for the existing isolated 0246 seller decline journal.
-- This read does not rely on an order disappearing from the current worklist.
BEGIN;
CREATE FUNCTION gramsetu_decline_runtime.read_my_test_seller_decline(
 p_order uuid,p_request uuid
) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER
SET search_path=pg_catalog,pg_temp AS $$
 SELECT jsonb_build_object(
  'orderId',d.order_id,
  'requestId',d.request_id,
  'status',o.order_status,
  'releasedQuantity',d.quantity
 )
 FROM gramsetu_decline_private.decisions d
 JOIN gramsetu_decline_private.grants g
   ON g.id=d.grant_id AND g.order_id=d.order_id AND g.actor_id=d.actor_id
 JOIN marketplace.organisation_members m
   ON m.id=g.member_id AND m.user_id=d.actor_id AND m.organisation_id=g.seller_id
 JOIN marketplace.city_commercial_checkout_orders c
   ON c.order_id=d.order_id AND c.seller_organisation_id=g.seller_id AND c.mode='test'
   AND c.quantity=d.quantity AND c.offer_scope_id=g.scope_id
   AND c.stock_reservation_id=d.hold_id AND c.pickup_slot_id=d.slot_id
 JOIN marketplace.stock_reservations h
   ON h.id=d.hold_id AND h.released_at IS NOT NULL AND h.consumed_at IS NULL
 JOIN marketplace.orders o
   ON o.id=d.order_id AND o.seller_organisation_id=g.seller_id AND o.order_status='SELLER_REJECTED'
 WHERE d.order_id=p_order AND d.request_id=p_request AND d.actor_id=auth.uid()
   AND g.hold_id=d.hold_id AND g.slot_id=d.slot_id
   AND m.membership_status='ACTIVE' AND m.member_role IN ('OWNER','ADMIN','SELLER_OPERATOR')
   AND gramsetu_test_private.synthetic_actor_current(d.actor_id)
   AND NOT EXISTS (
    SELECT 1 FROM gramsetu_decline_private.revocations r WHERE r.grant_id=g.id
   )
   AND marketplace.commercial_payment_mode_matches_database('test')
   AND NOT gramsetu_actor_private.reviewed_actor_wiring()
   AND NOT gramsetu_ops_private.reviewed_wiring()
   AND NOT gramsetu_actor_private.live_core_cutover_enabled()
   AND NOT EXISTS (
    SELECT 1 FROM marketplace.city_commercial_live_launch_releases WHERE mode='live'
   )
$$;
REVOKE ALL ON FUNCTION gramsetu_decline_runtime.read_my_test_seller_decline(uuid,uuid)
 FROM PUBLIC,anonymous,authenticated;
COMMIT;
