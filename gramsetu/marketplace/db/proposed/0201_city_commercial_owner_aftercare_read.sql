-- Historical owner-only pickup view, no role, new write, checkout or provider.
BEGIN;
CREATE FUNCTION marketplace.read_my_city_pickup_aftercare(p_binding jsonb,p_order uuid DEFAULT NULL,p_limit integer DEFAULT 20)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=auth.uid(); rel marketplace.city_commercial_live_launch_releases; result jsonb;
BEGIN
 IF actor IS NULL OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 50 OR jsonb_typeof(p_binding) IS DISTINCT FROM 'object' OR (SELECT count(*) FROM jsonb_object_keys(p_binding))<>10
 OR coalesce(p_binding->>'releaseId','')!~'^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
 THEN RAISE EXCEPTION 'aftercare_owner_scope_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO rel FROM marketplace.city_commercial_live_launch_releases WHERE id=(p_binding->>'releaseId')::uuid AND mode='live' AND service='PICKUP' AND payment_method='ONLINE';
 IF NOT FOUND OR rel.activated_at IS NULL OR rel.activated_at>statement_timestamp() OR rel.database_name<>current_database()
 OR rel.evidence_sha256 IS DISTINCT FROM p_binding->>'releasePacketSha256' OR rel.source_sha IS DISTINCT FROM p_binding->>'sourceSha'
 OR rel.deployment_provider IS DISTINCT FROM p_binding->>'deploymentProvider' OR rel.deployment_id IS DISTINCT FROM p_binding->>'originalDeploymentId'
 OR rel.hostname IS DISTINCT FROM p_binding->>'hostname' OR rel.backend_binding_sha256 IS DISTINCT FROM p_binding->>'backendBindingSha256'
 OR rel.neon_project_id IS DISTINCT FROM p_binding->>'neonProjectId' OR rel.neon_branch_id IS DISTINCT FROM p_binding->>'neonBranchId'
 OR rel.provider_account_id IS DISTINCT FROM p_binding->>'merchantAccountId'
 THEN RAISE EXCEPTION 'aftercare_historical_release_binding_required' USING ERRCODE='42501'; END IF;
 -- Sales revocation must not erase historical owner readback.
 SELECT coalesce(jsonb_agg(to_jsonb(w) ORDER BY w.created_at DESC,w.order_id),'[]'::jsonb) INTO result FROM (
 SELECT o.id AS order_id,o.order_number,o.order_status,o.created_at,o.currency,c.amount_minor,c.quantity,
 c.reviewed_quote->>'product_name' AS product_name,c.reviewed_quote->>'seller_name' AS seller_name,c.reviewed_quote->>'pickup_site_name' AS pickup_site_name,
 coalesce(pay.payment_status,'NOT_STARTED') AS payment_status,
 CASE WHEN j.payment_event_id IS NULL THEN NULL ELSE jsonb_build_object('receipt_kind','CANONICAL_PAYMENT_CAPTURE_RECORD','captured_minor',j.amount_minor,'currency',j.currency,'recorded_at',j.posted_at,'refunded_minor',coalesce((SELECT sum(rj.amount_minor) FROM marketplace.commercial_refund_journal rj WHERE rj.capture_event_id=j.payment_event_id),0)) END AS payment_receipt,
 EXISTS(SELECT 1 FROM marketplace.commercial_capture_journal sj WHERE sj.payment_id=pay.id AND sj.merchant_account_id=rel.merchant_account_id AND sj.credit_account='PAYMENT_REVIEW_SUSPENSE') AS payment_review_pending,
 CASE WHEN p_order IS NULL THEN NULL ELSE
  (SELECT coalesce(jsonb_agg(jsonb_build_object('return_id',r.id,'status',r.return_status,'requested_quantity',q.requested_quantity,'approved_quantity',r.approved_receipt_quantity,'received_quantity',rr.quantity) ORDER BY r.id),'[]'::jsonb)
   FROM marketplace.returns r JOIN marketplace.city_commercial_return_requests q ON q.return_id=r.id AND q.actor_user_id=actor LEFT JOIN marketplace.return_receipts rr ON rr.return_id=r.id WHERE r.order_id=o.id AND r.customer_profile_id=b.id) END AS returns,
 CASE WHEN p_order IS NULL THEN NULL ELSE
  (SELECT coalesce(jsonb_agg(jsonb_build_object('ticket_id',t.ticket_id,'category',t.category,'created_at',t.created_at,'status',t.ticket_status,'receipt',marketplace.read_my_city_commercial_complaint_copy(t.ticket_id),'history',t.history,'history_truncated',t.history_truncated) ORDER BY t.created_at DESC,t.ticket_id),'[]'::jsonb)
   FROM (SELECT sc.ticket_id,sc.category,sc.created_at,st.ticket_status,
    (SELECT coalesce(jsonb_agg(jsonb_build_object('revision',ev.revision,'action',ev.action,'message',ev.message,'status',ev.next_status,'created_at',ev.created_at) ORDER BY ev.revision),'[]'::jsonb)
     FROM (SELECT e.revision,e.action,e.message,e.next_status,e.created_at FROM marketplace.city_commercial_support_events e WHERE e.ticket_id=sc.ticket_id ORDER BY e.revision DESC LIMIT 30) ev) history,
    (SELECT count(*)>30 FROM marketplace.city_commercial_support_events e WHERE e.ticket_id=sc.ticket_id) history_truncated
    FROM marketplace.city_commercial_support_cases sc JOIN marketplace.support_tickets st ON st.id=sc.ticket_id WHERE sc.order_id=o.id AND sc.owner_user_id=actor AND sc.customer_profile_id=b.id AND sc.mode='live'
    ORDER BY sc.created_at DESC,sc.ticket_id LIMIT 20) t) END AS complaints,
 CASE WHEN p_order IS NULL THEN NULL ELSE
  (SELECT count(*)>20 FROM marketplace.city_commercial_support_cases sc WHERE sc.order_id=o.id AND sc.owner_user_id=actor AND sc.customer_profile_id=b.id AND sc.mode='live') END AS complaints_truncated
 FROM marketplace.city_commercial_live_launch_orders lo
 JOIN marketplace.city_commercial_live_launch_offer_scopes s ON s.release_id=lo.release_id AND s.offer_scope_id=lo.offer_scope_id
 JOIN marketplace.city_commercial_checkout_orders c ON c.order_id=lo.order_id AND c.offer_scope_id=lo.offer_scope_id AND c.quantity=lo.quantity AND c.amount_minor=lo.amount_minor AND c.merchant_scope_id=s.merchant_scope_id AND c.seller_organisation_id=s.seller_organisation_id AND c.pickup_approval_id=s.pickup_approval_id AND c.mode='live'
 JOIN marketplace.commercial_merchant_seller_scopes ms ON ms.id=c.merchant_scope_id AND ms.merchant_account_id=rel.merchant_account_id
 JOIN marketplace.orders o ON o.id=c.order_id AND o.customer_profile_id=c.customer_profile_id AND o.seller_organisation_id=c.seller_organisation_id
 JOIN marketplace.customer_profiles b ON b.id=c.customer_profile_id AND b.user_id=actor
 LEFT JOIN LATERAL(SELECT p.id,p.payment_status FROM marketplace.payments p JOIN marketplace.commercial_payment_intents i ON i.payment_id=p.id AND i.order_id=o.id AND i.merchant_account_id=rel.merchant_account_id WHERE p.order_id=o.id AND p.payment_provider='RAZORPAY' ORDER BY p.created_at DESC,p.id LIMIT 1) pay ON true
 LEFT JOIN LATERAL(SELECT cj.payment_event_id,cj.amount_minor,cj.currency,cj.posted_at FROM marketplace.commercial_capture_journal cj WHERE cj.payment_id=pay.id AND cj.merchant_account_id=rel.merchant_account_id AND cj.credit_account='ORDER_FUNDS_PENDING_ALLOCATION' AND cj.amount_minor=c.amount_minor AND cj.currency=o.currency LIMIT 1) j ON true
 WHERE lo.release_id=rel.id AND (p_order IS NULL OR o.id=p_order) AND lo.bound_at>=rel.activated_at AND lo.bound_at<rel.valid_until AND lo.bound_at<=coalesce(rel.revoked_at,'infinity'::timestamptz)
 ORDER BY o.created_at DESC,o.id LIMIT p_limit) w;
 RETURN jsonb_build_object('read_only',true,'orders',result);
END $$;
REVOKE ALL ON FUNCTION marketplace.read_my_city_pickup_aftercare(jsonb,uuid,integer) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.read_my_city_pickup_aftercare(jsonb,uuid,integer) TO authenticated;
COMMIT;
