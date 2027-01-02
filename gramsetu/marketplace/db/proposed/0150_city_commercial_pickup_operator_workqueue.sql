-- Read-only operational queue, current sales and staff scope only.
-- Builds on 0147/0149; no proof hash, customer PII, provider IDs or money mutation.
BEGIN;
CREATE FUNCTION marketplace.list_my_city_commercial_pickup_acceptance_work(p_limit integer DEFAULT 20)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=marketplace.current_auth_user_id(); rows jsonb; candidate record; v_ready boolean; v_seller uuid;
BEGIN
 IF actor IS NULL THEN RAISE EXCEPTION 'commercial_seller_scope_required' USING ERRCODE='42501'; END IF;
 IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 20 THEN RAISE EXCEPTION 'invalid_commercial_pickup_work_limit' USING ERRCODE='22023'; END IF;
 rows:='[]'::jsonb;
 FOR candidate IN
  SELECT o.id order_id,o.order_number,o.order_status,line.product_name_snapshot,line.quantity,
     loc.location_name,slot.opens_at,slot.closes_at,checkout.mode
  FROM marketplace.city_commercial_checkout_orders checkout
  JOIN marketplace.orders o ON o.id=checkout.order_id AND o.customer_profile_id=checkout.customer_profile_id
   AND o.seller_organisation_id=checkout.seller_organisation_id
  JOIN marketplace.order_lines line ON line.order_id=o.id AND line.seller_listing_id=checkout.listing_id AND line.quantity=checkout.quantity
  JOIN marketplace.customer_profiles buyer ON buyer.id=o.customer_profile_id
  JOIN marketplace.organisation_members member ON member.organisation_id=o.seller_organisation_id AND member.user_id=actor
  JOIN marketplace.inventory_locations loc ON loc.id=checkout.pickup_location_id
  JOIN marketplace.assisted_pickup_slots slot ON slot.id=checkout.pickup_slot_id AND slot.pickup_location_id=loc.id
  WHERE o.order_status='ORDER_CREATED' AND buyer.user_id<>actor AND member.membership_status='ACTIVE'
   AND member.member_role IN ('OWNER','ADMIN','SELLER_OPERATOR')
   AND marketplace.city_commercial_seller_is_current(o.seller_organisation_id)
   AND checkout.mode=(CASE WHEN current_database()~'^gramsetu_stock_test_[0-9a-f]{12}$' THEN 'test' ELSE 'live' END)
   AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_seller_acceptances a WHERE a.order_id=o.id)
  ORDER BY o.id LIMIT p_limit
 LOOP
  -- Existing transactional predicate verifies exact canonical stock/slot/current approvals.
  v_ready:=marketplace.city_commercial_checkout_is_current(candidate.order_id);
  SELECT seller_organisation_id INTO v_seller FROM marketplace.city_commercial_checkout_orders WHERE order_id=candidate.order_id;
  IF marketplace.lock_city_commercial_seller_current(v_seller) IS DISTINCT FROM true THEN CONTINUE; END IF;
  PERFORM 1 FROM marketplace.organisation_members
   WHERE organisation_id=v_seller AND user_id=actor AND membership_status='ACTIVE' AND member_role IN ('OWNER','ADMIN','SELLER_OPERATOR')
   FOR SHARE;
  IF NOT FOUND THEN CONTINUE; END IF;
  -- A no-longer-current order remains a review candidate, not a valid acceptance.
  rows:=rows||jsonb_build_array((to_jsonb(candidate)-'mode')||jsonb_build_object('verification_status',CASE WHEN v_ready IS TRUE THEN 'CHECKOUT_VERIFIED' ELSE 'CHECKOUT_REVIEW_REQUIRED' END));
 END LOOP;
 RETURN rows;
END;
$$;
REVOKE ALL ON FUNCTION marketplace.list_my_city_commercial_pickup_acceptance_work(integer) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.list_my_city_commercial_pickup_acceptance_work(integer) TO authenticated;

-- Existing staff queue is still the authorization boundary for PACK/HANDOVER.
-- Enrich only its order IDs with actual canonical capture + current hold checks.
-- The display state is not a new payment ledger, and no response can authorize a mutation.
CREATE FUNCTION marketplace.list_my_city_commercial_operations_work(p_operation text,p_limit integer DEFAULT 20)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=marketplace.current_auth_user_id(); candidates jsonb; entry jsonb; rows jsonb:='[]'::jsonb;
 v_mode text:=CASE WHEN current_database()~'^gramsetu_stock_test_[0-9a-f]{12}$' THEN 'test' ELSE 'live' END;
 v_order uuid; v_ready boolean; v_approval uuid;
BEGIN
 IF actor IS NULL OR p_operation IS NULL OR p_operation NOT IN ('ACCEPT','PACK','HANDOVER') THEN
   RAISE EXCEPTION 'commercial_pickup_staff_scope_required' USING ERRCODE='42501'; END IF;
 IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 20 THEN RAISE EXCEPTION 'invalid_commercial_pickup_work_limit' USING ERRCODE='22023'; END IF;
 IF p_operation='ACCEPT' THEN
   rows:=marketplace.list_my_city_commercial_pickup_acceptance_work(p_limit);
 ELSE
   candidates:=marketplace.list_my_city_commercial_pickup_work(p_operation,p_limit);
   -- Order-first locks in a globally deterministic order. No raw provider data.
   FOR entry IN SELECT value FROM jsonb_array_elements(candidates) ORDER BY value->>'order_id' LOOP
     v_order:=(entry->>'order_id')::uuid;
     IF NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_checkout_orders c WHERE c.order_id=v_order AND c.mode=v_mode) THEN CONTINUE; END IF;
     v_ready:=marketplace.commercial_payment_ready_for_fulfilment(v_order);
     SELECT pickup_approval_id INTO v_approval FROM marketplace.city_commercial_checkout_orders WHERE order_id=v_order;
     PERFORM marketplace.lock_city_commercial_pickup_staff(v_approval,p_operation);
     rows:=rows||jsonb_build_array((entry-'verification_status')||jsonb_build_object(
       'verification_status',CASE WHEN v_ready IS TRUE THEN 'PAYMENT_AND_SCOPE_VERIFIED' ELSE 'PAYMENT_OR_SCOPE_REVIEW_REQUIRED' END));
   END LOOP;
 END IF;
 RETURN jsonb_build_object('actor_id',actor,'mode',v_mode,'operation',p_operation,'rows',rows);
END;
$$;
REVOKE ALL ON FUNCTION marketplace.list_my_city_commercial_operations_work(text,integer) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.list_my_city_commercial_operations_work(text,integer) TO authenticated;
COMMIT;
