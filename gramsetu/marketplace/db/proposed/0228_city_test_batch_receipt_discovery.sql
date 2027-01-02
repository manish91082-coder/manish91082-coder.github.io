-- Review-only discovery from an order the buyer already owns.
-- Preserve 0173 as the source of the immutable batch receipt.
BEGIN;
CREATE FUNCTION marketplace.read_my_city_test_batch_receipt_by_order(p_order uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER
SET search_path=pg_catalog,marketplace,pg_temp AS $$
 WITH receipt AS (
  SELECT marketplace.read_my_city_commercial_pickup_batch(b.request_id) AS value
  FROM marketplace.city_commercial_pickup_batch_orders x
  JOIN marketplace.city_commercial_pickup_batches b ON b.id=x.batch_id AND b.mode='test'
  JOIN marketplace.city_commercial_checkout_orders c
    ON c.order_id=x.order_id AND c.customer_profile_id=b.customer_profile_id AND c.mode=b.mode
  JOIN marketplace.customer_profiles buyer ON buyer.id=b.customer_profile_id AND buyer.user_id=b.buyer_user_id
  WHERE x.order_id=p_order AND buyer.user_id=auth.uid()
    AND marketplace.commercial_payment_mode_matches_database('test')
    AND NOT EXISTS (
     SELECT 1
     FROM marketplace.city_commercial_pickup_batch_orders member
     JOIN marketplace.city_commercial_checkout_orders checkout ON checkout.order_id=member.order_id
     WHERE member.batch_id=b.id
       AND (checkout.customer_profile_id<>b.customer_profile_id OR checkout.mode<>b.mode)
    )
 )
 SELECT jsonb_build_object(
  'batch_id',value->'batch_id',
  'order_count',value->'order_count',
  'total_minor',value->'total_minor',
  'total_pickup_fee_minor',value->'total_pickup_fee_minor',
  'currency',value->'currency',
  'mode',value->'mode',
  'payment_model',value->'payment_model',
  'orders',(
   SELECT jsonb_agg(jsonb_build_object(
    'order_id',item->'order_id',
    'total_minor',item->'total_minor',
    'pickup_fee_minor',item->'pickup_fee_minor',
    'separate_payment_obligation',item->'separate_payment_obligation'
   ) ORDER BY ordinal)
   FROM jsonb_array_elements(value->'orders') WITH ORDINALITY AS entries(item,ordinal)
  )
 )
 FROM receipt
 WHERE value IS NOT NULL
$$;

-- No runtime grant. Exercise only with an explicit grant in a disposable test.
REVOKE ALL ON FUNCTION marketplace.read_my_city_test_batch_receipt_by_order(uuid)
 FROM PUBLIC,anonymous,authenticated;
COMMIT;
