-- Decision 60: publish only a readiness state in the existing scoped TEST queue.
BEGIN;
CREATE FUNCTION marketplace.city_test_pickup_training_status(p_scope uuid,p_grant uuid,p_actor uuid) RETURNS text
LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE version text; assessment marketplace.city_test_pickup_training_assessments;
BEGIN
 IF current_database()!~'^gramsetu_stock_test_[0-9a-f]{12}$' THEN RETURN 'NOT_REQUIRED'; END IF;
 SELECT assessment_version INTO version FROM marketplace.city_test_pickup_training_requirements WHERE pickup_approval_id=p_scope;
 IF NOT FOUND THEN RETURN 'NOT_REQUIRED'; END IF;
 SELECT a.* INTO assessment FROM marketplace.city_test_pickup_training_assessments a
 WHERE a.staff_authorization_id=p_grant AND a.assessed_user_id=p_actor AND a.assessment_version=version
  AND a.assessed_at<=clock_timestamp()
 ORDER BY a.assessed_at DESC LIMIT 1 FOR SHARE;
 IF NOT FOUND OR NOT assessment.passed OR assessment.revoked_at IS NOT NULL OR assessment.valid_until<=clock_timestamp() THEN
  RETURN 'REVIEW_REQUIRED'; END IF;
 PERFORM 1 FROM marketplace.platform_roles r
 WHERE r.user_id=assessment.assessed_by AND r.platform_role='VERIFIER' AND r.revoked_at IS NULL AND r.granted_at<=assessment.assessed_at
 FOR SHARE;
 IF NOT FOUND OR EXISTS(
  SELECT 1 FROM marketplace.city_commercial_pickup_staff_authorizations staff
  JOIN marketplace.organisation_members assignee ON assignee.id=staff.organisation_member_id
  JOIN marketplace.organisation_members peer ON peer.organisation_id=assignee.organisation_id
  WHERE staff.id=p_grant AND peer.user_id=assessment.assessed_by AND peer.membership_status='ACTIVE'
 ) THEN RETURN 'REVIEW_REQUIRED'; END IF;
 RETURN 'VERIFIED';
END $$;
REVOKE ALL ON FUNCTION marketplace.city_test_pickup_training_status(uuid,uuid,uuid) FROM PUBLIC,anonymous,authenticated;

CREATE OR REPLACE FUNCTION marketplace.guard_city_test_pickup_training() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE scope uuid; grant_id uuid;
BEGIN
 IF current_database()!~'^gramsetu_stock_test_[0-9a-f]{12}$' THEN RETURN NEW; END IF;
 SELECT c.pickup_approval_id INTO scope
 FROM marketplace.city_commercial_checkout_orders c
 JOIN marketplace.city_test_pickup_training_requirements policy ON policy.pickup_approval_id=c.pickup_approval_id
 WHERE c.stock_reservation_id=NEW.stock_reservation_id AND c.mode='test';
 IF NOT FOUND THEN RETURN NEW; END IF;
 IF marketplace.current_auth_user_id() IS DISTINCT FROM NEW.operator_user_id THEN
  RAISE EXCEPTION 'city_test_pickup_assessment_required' USING ERRCODE='42501'; END IF;
 grant_id:=marketplace.lock_city_commercial_pickup_staff(scope,'HANDOVER');
 IF marketplace.city_test_pickup_training_status(scope,grant_id,NEW.operator_user_id)<>'VERIFIED' THEN
  RAISE EXCEPTION 'city_test_pickup_assessment_required' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION marketplace.list_my_city_commercial_operations_work(p_operation text,p_limit integer DEFAULT 20)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=marketplace.current_auth_user_id(); candidates jsonb; entry jsonb; rows jsonb:='[]'::jsonb;
 v_mode text:=CASE WHEN current_database()~'^gramsetu_stock_test_[0-9a-f]{12}$' THEN 'test' ELSE 'live' END;
 v_order uuid; v_ready boolean; v_approval uuid; v_grant uuid;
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
     v_grant:=marketplace.lock_city_commercial_pickup_staff(v_approval,p_operation);
     IF p_operation='HANDOVER' AND v_mode='test' THEN
       entry:=entry||jsonb_build_object('training_status',marketplace.city_test_pickup_training_status(v_approval,v_grant,actor));
     END IF;
     rows:=rows||jsonb_build_array((entry-'verification_status')||jsonb_build_object(
       'parcel_check_required',EXISTS(SELECT 1 FROM marketplace.city_test_pickup_parcel_requirements r WHERE r.order_id=v_order),
       'verification_status',CASE WHEN v_ready IS TRUE THEN 'PAYMENT_AND_SCOPE_VERIFIED' ELSE 'PAYMENT_OR_SCOPE_REVIEW_REQUIRED' END));
   END LOOP;
 END IF;
 RETURN jsonb_build_object('actor_id',actor,'mode',v_mode,'operation',p_operation,'rows',rows);
END;
$$;
COMMIT;
