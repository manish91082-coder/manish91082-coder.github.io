-- Extend the existing role-scoped queue with a requirement flag only.
BEGIN;
CREATE OR REPLACE FUNCTION marketplace.list_my_city_commercial_operations_work(p_operation text,p_limit integer DEFAULT 20)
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
       'parcel_check_required',EXISTS(SELECT 1 FROM marketplace.city_test_pickup_parcel_requirements r WHERE r.order_id=v_order),
       'verification_status',CASE WHEN v_ready IS TRUE THEN 'PAYMENT_AND_SCOPE_VERIFIED' ELSE 'PAYMENT_OR_SCOPE_REVIEW_REQUIRED' END));
   END LOOP;
 END IF;
 RETURN jsonb_build_object('actor_id',actor,'mode',v_mode,'operation',p_operation,'rows',rows);
END;
$$;
COMMIT;
