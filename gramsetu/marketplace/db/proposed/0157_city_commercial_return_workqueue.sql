-- Exact private aftercare read queues. 0152 owns all returns mutations, 0153
-- owns Finance/refund actions. Historical purchase rights are independent of sales.
BEGIN;
-- Private buyer display only. Missing Finance bridge or incomplete/uncertain
-- evidence never becomes "refunded". No provider identifiers leave the server.
CREATE FUNCTION marketplace.city_commercial_return_refund_display(p_return_id uuid,p_return_status text)
RETURNS text LANGUAGE plpgsql STABLE SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE verified boolean:=false; intent_state text;
BEGIN
 IF to_regclass('marketplace.city_commercial_refund_intents') IS NOT NULL THEN
  EXECUTE $q$SELECT ri.state,EXISTS(
    SELECT 1 FROM marketplace.refunds r
    JOIN marketplace.commercial_refund_journal j ON j.refund_id=r.id
    JOIN marketplace.commercial_refund_bindings binding ON binding.refund_id=r.id
    WHERE r.id=ri.refund_id AND r.refund_status='REFUNDED'
      AND j.capture_event_id=ri.capture_event_id AND binding.capture_event_id=ri.capture_event_id
      AND j.amount_minor=ri.amount_minor AND r.amount*100=ri.amount_minor AND j.currency='INR'
      AND binding.merchant_account_id=ri.merchant_account_id)
   FROM marketplace.city_commercial_refund_intents ri WHERE ri.return_id=$1$q$
   INTO intent_state,verified USING p_return_id;
  IF p_return_status='CLOSED' AND verified IS TRUE THEN RETURN 'REFUNDED_VERIFIED'; END IF;
  IF intent_state='REVIEW' THEN RETURN 'REFUND_REVIEW_REQUIRED'; END IF;
  IF intent_state IN ('APPROVED','CLAIMED','BOUND') THEN RETURN 'FINANCE_CONFIRMATION_PENDING'; END IF;
 END IF;
 RETURN CASE WHEN p_return_status='CLOSED' THEN 'RETURN_CLOSED_CHECK_FINANCE_STATEMENT'
   WHEN p_return_status='REFUND_PENDING' THEN 'FINANCE_CONFIRMATION_PENDING' ELSE 'SEPARATE_FINANCE_REVIEW_REQUIRED' END;
END $$;
REVOKE ALL ON FUNCTION marketplace.city_commercial_return_refund_display(uuid,text) FROM PUBLIC,anonymous,authenticated;
CREATE FUNCTION marketplace.list_my_city_commercial_return_work(p_operation text,p_limit integer DEFAULT 20)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=marketplace.current_auth_user_id();
 v_mode text:=CASE WHEN current_database()~'^gramsetu_stock_test_[0-9a-f]{12}$' THEN 'test' ELSE 'live' END;
 candidate record; v record; result jsonb:='[]'::jsonb; cases jsonb; remaining numeric; blocked boolean;
BEGIN
 IF actor IS NULL OR p_operation IS NULL OR p_operation NOT IN ('BUYER','REVIEW','RECEIVE') THEN
  RAISE EXCEPTION 'commercial_return_scope_required' USING ERRCODE='42501'; END IF;
 IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 20 THEN RAISE EXCEPTION 'invalid_commercial_return_work_limit' USING ERRCODE='22023'; END IF;
 IF p_operation='BUYER' THEN
  FOR candidate IN
   SELECT o.id order_id,o.order_number,line.product_name_snapshot,loc.location_name
   FROM marketplace.city_commercial_checkout_orders checkout
   JOIN marketplace.orders o ON o.id=checkout.order_id AND o.customer_profile_id=checkout.customer_profile_id
   JOIN marketplace.customer_profiles buyer ON buyer.id=o.customer_profile_id AND buyer.user_id=actor
   JOIN marketplace.order_lines line ON line.order_id=o.id AND line.seller_listing_id=checkout.listing_id AND line.quantity=checkout.quantity
   JOIN marketplace.inventory_locations loc ON loc.id=checkout.pickup_location_id
   WHERE checkout.mode=v_mode AND o.order_status IN ('DELIVERED','RETURN_REQUESTED','RETURNED','REFUND_PENDING','REFUNDED','DISPUTED')
   ORDER BY o.id LIMIT p_limit
  LOOP
   BEGIN SELECT * INTO STRICT v FROM marketplace.lock_city_commercial_delivered_return_context(candidate.order_id);
   EXCEPTION WHEN insufficient_privilege THEN CONTINUE; END;
   IF v.buyer_id<>actor THEN CONTINUE; END IF;
   SELECT v.delivered_quantity-COALESCE(sum(q.requested_quantity),0) INTO remaining
   FROM marketplace.returns r JOIN marketplace.city_commercial_return_requests q ON q.return_id=r.id
   WHERE r.order_id=candidate.order_id AND r.return_status<>'REJECTED';
   blocked:=EXISTS(SELECT 1 FROM marketplace.returns r WHERE r.order_id=candidate.order_id AND r.return_status IN ('REQUESTED','UNDER_REVIEW','APPROVED','PICKUP_PENDING'));
   SELECT COALESCE(jsonb_agg(case_row ORDER BY case_row->>'return_id'),'[]'::jsonb) INTO cases FROM (
    SELECT jsonb_build_object('return_id',r.id,'status',r.return_status,'requested_quantity',q.requested_quantity,
     'reason_code',q.reason_code,'approved_quantity',r.approved_receipt_quantity,'received_quantity',receipt.quantity,
     'refund_state',marketplace.city_commercial_return_refund_display(r.id,r.return_status)) AS case_row
    FROM marketplace.returns r JOIN marketplace.city_commercial_return_requests q ON q.return_id=r.id AND q.actor_user_id=actor
    LEFT JOIN marketplace.return_receipts receipt ON receipt.return_id=r.id
    WHERE r.order_id=candidate.order_id AND r.customer_profile_id=v.customer_profile_id
   ) visible;
   result:=result||jsonb_build_array(to_jsonb(candidate)||jsonb_build_object(
    'delivered_quantity',v.delivered_quantity,'remaining_quantity',greatest(0,remaining),'delivered_at',v.delivered_at,
    'general_until',v.delivered_at+make_interval(days=>v.general_days),'wrong_damaged_until',v.delivered_at+make_interval(days=>v.wrong_damaged_days),
    'can_request_general',remaining>0 AND NOT blocked AND v.order_status IN ('DELIVERED','RETURN_REQUESTED') AND clock_timestamp()<=v.delivered_at+make_interval(days=>v.general_days),
    'can_request_wrong_damaged',remaining>0 AND NOT blocked AND v.order_status IN ('DELIVERED','RETURN_REQUESTED') AND clock_timestamp()<=v.delivered_at+make_interval(days=>v.wrong_damaged_days),
    'returns',cases));
  END LOOP;
 ELSE
  FOR candidate IN
   SELECT o.id order_id,o.order_number,r.id return_id,r.return_status status,line.product_name_snapshot,
     q.requested_quantity,q.reason_code,loc.location_name
   FROM marketplace.city_commercial_checkout_orders checkout
   JOIN marketplace.orders o ON o.id=checkout.order_id AND o.customer_profile_id=checkout.customer_profile_id
   JOIN marketplace.returns r ON r.order_id=o.id AND r.customer_profile_id=o.customer_profile_id
   JOIN marketplace.city_commercial_return_requests q ON q.return_id=r.id
   JOIN marketplace.order_lines line ON line.id=r.order_line_id AND line.order_id=o.id
   JOIN marketplace.partner_pickup_site_approvals approval ON approval.id=checkout.pickup_approval_id
   JOIN marketplace.inventory_locations loc ON loc.id=approval.pickup_location_id
   JOIN marketplace.partner_profiles partner ON partner.id=approval.pickup_partner_id
   JOIN marketplace.city_commercial_return_staff_authorizations grant_row ON grant_row.pickup_approval_id=approval.id AND grant_row.operation=p_operation
   JOIN marketplace.organisation_members member ON member.id=grant_row.organisation_member_id AND member.user_id=actor
   JOIN marketplace.organisations org ON org.id=member.organisation_id
   LEFT JOIN marketplace.city_commercial_return_reviews review ON review.return_id=r.id
   WHERE checkout.mode=v_mode AND o.order_status='RETURN_REQUESTED' AND grant_row.revoked_at IS NULL AND grant_row.valid_until>clock_timestamp()
   AND member.membership_status='ACTIVE' AND q.actor_user_id<>actor
   AND ((p_operation='REVIEW' AND r.return_status='REQUESTED' AND member.organisation_id=approval.seller_organisation_id
      AND org.organisation_status IN ('VERIFIED','ACTIVE','SUSPENDED') AND member.member_role IN ('OWNER','ADMIN','SELLER_OPERATOR'))
   OR (p_operation='RECEIVE' AND r.return_status='APPROVED' AND review.reviewer_user_id<>actor
      AND member.organisation_id=partner.organisation_id AND member.organisation_id=loc.organisation_id
      AND org.organisation_status IN ('VERIFIED','ACTIVE') AND loc.location_status='ACTIVE' AND partner.capability_status='ACTIVE'
      AND member.member_role IN ('OWNER','ADMIN','PARTNER_OPERATOR','INVENTORY_OPERATOR')))
   ORDER BY o.id,r.id LIMIT p_limit
  LOOP
   BEGIN SELECT * INTO STRICT v FROM marketplace.lock_city_commercial_delivered_return_context(candidate.order_id);
   EXCEPTION WHEN insufficient_privilege THEN CONTINUE; END;
   PERFORM marketplace.lock_city_commercial_return_staff(v.approval_id,p_operation);
   IF actor=v.buyer_id THEN CONTINUE; END IF;
   result:=result||jsonb_build_array(to_jsonb(candidate));
  END LOOP;
 END IF;
 RETURN jsonb_build_object('actor_id',actor,'mode',v_mode,'operation',p_operation,'rows',result);
END $$;
REVOKE ALL ON FUNCTION marketplace.list_my_city_commercial_return_work(text,integer) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.list_my_city_commercial_return_work(text,integer) TO authenticated;
COMMIT;
