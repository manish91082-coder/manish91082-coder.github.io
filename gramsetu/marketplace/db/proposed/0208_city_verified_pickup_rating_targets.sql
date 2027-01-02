-- Decision 54: private verified purchase ratings for canonical TEST City pickups.
-- Reuses 0119 storage and writes. No new public reviews or payment mutation.
BEGIN;

CREATE OR REPLACE FUNCTION marketplace.my_verified_pickup_rating_targets(p_order_id uuid)
RETURNS TABLE (order_line_id uuid,product_name text,pickup_location_id uuid,pickup_name text)
LANGUAGE sql STABLE SET search_path=pg_catalog,marketplace,pg_temp
AS $$
  SELECT line.id,line.product_name_snapshot,plan.pickup_location_id,site.location_name
    FROM marketplace.order_lines line
    JOIN marketplace.orders purchase ON purchase.id=line.order_id
    JOIN marketplace.customer_profiles buyer ON buyer.id=purchase.customer_profile_id
    JOIN marketplace.stock_reservations hold ON hold.order_line_id=line.id
    JOIN marketplace.assisted_pickup_plans plan ON plan.stock_reservation_id=hold.id
    JOIN marketplace.assisted_pickup_handovers handover ON handover.stock_reservation_id=hold.id
    JOIN marketplace.inventory_locations site ON site.id=plan.pickup_location_id
   WHERE current_database() ~ '^gramsetu_stock_test_[0-9a-f]{12}$'
     AND purchase.id=p_order_id AND buyer.user_id=auth.uid()
     AND purchase.order_status IN ('DELIVERED','RETURN_REQUESTED','RETURNED','REFUND_PENDING','REFUNDED','DISPUTED')
     AND hold.consumed_at IS NOT NULL AND hold.released_at IS NULL
     AND (
       (
         NOT EXISTS (SELECT 1 FROM marketplace.city_commercial_checkout_orders checkout WHERE checkout.order_id=purchase.id)
         AND (
           EXISTS (SELECT 1 FROM marketplace.franchise_sandbox_pickup_submissions city WHERE city.order_id=purchase.id)
           OR EXISTS (SELECT 1 FROM marketplace.gaon_saathi_sandbox_order_submissions village WHERE village.order_id=purchase.id)
         )
         AND EXISTS (
           SELECT 1 FROM marketplace.payments payment
           JOIN marketplace.sandbox_capture_journal journal ON journal.payment_id=payment.id
           WHERE payment.order_id=purchase.id AND payment.payment_provider='GRAMSETU_SANDBOX'
             AND journal.credit_account='ORDER_FUNDS_PENDING_ALLOCATION'
         )
       )
       OR EXISTS (
         SELECT 1 FROM marketplace.city_commercial_checkout_orders checkout
         JOIN marketplace.city_commercial_pickup_pack_evidence pack
           ON pack.order_id=checkout.order_id AND pack.stock_reservation_id=hold.id
         JOIN marketplace.commercial_payment_intents intent
           ON intent.order_id=checkout.order_id AND intent.buyer_user_id=buyer.user_id
          AND intent.merchant_scope_id=checkout.merchant_scope_id
         JOIN marketplace.commercial_merchant_seller_scopes merchant
           ON merchant.id=checkout.merchant_scope_id AND merchant.merchant_account_id=intent.merchant_account_id
          AND merchant.seller_organisation_id=purchase.seller_organisation_id
         JOIN marketplace.city_commercial_customer_receipt_source(p_order_id) capture
           ON capture.payment_id=intent.payment_id AND capture.event_id IS NOT NULL AND capture.mode='test'
          AND capture.amount_minor=checkout.amount_minor AND capture.captured_at<=handover.handed_over_at
         WHERE checkout.order_id=purchase.id AND checkout.mode='test'
           AND checkout.customer_profile_id=buyer.id AND checkout.seller_organisation_id=purchase.seller_organisation_id
           AND checkout.listing_id=line.seller_listing_id AND checkout.quantity=line.quantity
           AND checkout.stock_reservation_id=hold.id AND checkout.pickup_location_id=plan.pickup_location_id
           AND plan.customer_profile_id=buyer.id AND pack.actor_user_id<>handover.operator_user_id
           AND purchase.currency='INR' AND purchase.grand_total*100=checkout.amount_minor
           AND (SELECT count(*) FROM marketplace.city_commercial_customer_receipt_source(p_order_id))=1
           AND EXISTS (
             SELECT 1 FROM marketplace.order_events delivery
             WHERE delivery.order_id=purchase.id AND delivery.next_status='DELIVERED'
               AND delivery.previous_status='PACKED' AND delivery.event_note='COMMERCIAL_PICKUP_DELIVERED'
               AND delivery.actor_user_id=handover.operator_user_id
           )
       )
     );
$$;

REVOKE ALL ON FUNCTION marketplace.my_verified_pickup_rating_targets(uuid) FROM PUBLIC,anonymous,authenticated;
COMMIT;
