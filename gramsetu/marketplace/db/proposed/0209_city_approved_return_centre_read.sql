-- Decision 43: project only the return centre bound to the original City
-- pickup and approved receipt. Historical pickup is not a new return approval.
BEGIN;

CREATE FUNCTION marketplace.city_commercial_approved_return_centre(
 p_return marketplace.returns,p_checkout marketplace.city_commercial_checkout_orders
) RETURNS text
LANGUAGE sql STABLE SET search_path=pg_catalog,marketplace,pg_temp AS $$
 SELECT loc.location_name
 FROM marketplace.assisted_pickup_plans plan
 JOIN marketplace.partner_pickup_site_approvals approval ON approval.id=p_checkout.pickup_approval_id
   AND approval.pickup_location_id=p_checkout.pickup_location_id AND approval.pickup_partner_id=p_checkout.pickup_partner_id
 JOIN marketplace.inventory_locations loc ON loc.id=approval.pickup_location_id AND loc.location_status='ACTIVE'
 JOIN marketplace.partner_profiles partner ON partner.id=approval.pickup_partner_id
   AND partner.organisation_id=loc.organisation_id AND partner.capability_status='ACTIVE'
 JOIN marketplace.organisations centre ON centre.id=loc.organisation_id AND centre.organisation_status IN ('VERIFIED','ACTIVE')
 WHERE p_return.return_status IN ('APPROVED','PICKUP_PENDING')
   AND p_return.order_id=p_checkout.order_id AND p_return.customer_profile_id=p_checkout.customer_profile_id
   AND p_return.approved_receipt_location_id=loc.id AND p_return.approved_receipt_quantity>0
   AND plan.stock_reservation_id=p_checkout.stock_reservation_id AND plan.customer_profile_id=p_checkout.customer_profile_id
   AND plan.pickup_location_id=loc.id AND plan.partner_site_approval_id=approval.id
   AND plan.pickup_assignment_id=p_return.approved_receipt_assignment_id
$$;
REVOKE ALL ON FUNCTION marketplace.city_commercial_approved_return_centre(marketplace.returns,marketplace.city_commercial_checkout_orders) FROM PUBLIC,anonymous,authenticated;

CREATE OR REPLACE FUNCTION marketplace.read_my_city_commercial_return(p_return_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=marketplace.current_auth_user_id(); result jsonb;
BEGIN
 IF actor IS NULL THEN RAISE EXCEPTION 'commercial_return_unavailable' USING ERRCODE='42501'; END IF;
 SELECT jsonb_build_object('return_id',r.id,'order_id',r.order_id,'status',r.return_status,
  'requested_quantity',q.requested_quantity,'reason_code',q.reason_code,'approved_quantity',r.approved_receipt_quantity,
  'received_quantity',receipt.quantity,'approved_return_centre',marketplace.city_commercial_approved_return_centre(r,checkout),'refund_state',CASE WHEN r.return_status='CLOSED' THEN 'RETURN_CLOSED_CHECK_FINANCE_STATEMENT' WHEN r.return_status='REFUND_PENDING' THEN 'FINANCE_CONFIRMATION_PENDING' ELSE 'SEPARATE_FINANCE_REVIEW_REQUIRED' END)
 INTO result FROM marketplace.returns r
 JOIN marketplace.city_commercial_return_requests q ON q.return_id=r.id
 JOIN marketplace.customer_profiles buyer ON buyer.id=r.customer_profile_id AND buyer.user_id=actor
 JOIN marketplace.city_commercial_checkout_orders checkout ON checkout.order_id=r.order_id
 LEFT JOIN marketplace.return_receipts receipt ON receipt.return_id=r.id
 WHERE r.id=p_return_id AND q.actor_user_id=actor;
 IF NOT FOUND THEN RAISE EXCEPTION 'commercial_return_unavailable' USING ERRCODE='42501'; END IF;
 RETURN result;
END $$;

CREATE OR REPLACE FUNCTION marketplace.list_my_city_commercial_return_work(p_operation text,p_limit integer DEFAULT 20)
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
     'approved_return_centre',marketplace.city_commercial_approved_return_centre(r,checkout),
     'refund_state',marketplace.city_commercial_return_refund_display(r.id,r.return_status)) AS case_row
    FROM marketplace.returns r JOIN marketplace.city_commercial_return_requests q ON q.return_id=r.id AND q.actor_user_id=actor
    JOIN marketplace.city_commercial_checkout_orders checkout ON checkout.order_id=r.order_id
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
      AND marketplace.city_commercial_approved_return_centre(r,checkout) IS NOT NULL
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

COMMIT;
