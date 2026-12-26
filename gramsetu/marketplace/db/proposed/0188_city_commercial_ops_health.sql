-- 0188: independently reviewed commercial operations health. Read-only
-- signals, exact test/live context, no money, stock changes or retry jobs.
BEGIN;
CREATE TABLE marketplace.city_commercial_ops_health_policies(
 mode text PRIMARY KEY CHECK(mode IN('test','live')),enabled boolean NOT NULL DEFAULT false,
 verifier_id uuid NOT NULL REFERENCES neon_auth."user"(id),ops_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 reviewed_sha256 text NOT NULL CHECK(reviewed_sha256~'^[a-f0-9]{64}$'),
 reviewed_at timestamptz NOT NULL CHECK(isfinite(reviewed_at)),valid_until timestamptz NOT NULL CHECK(isfinite(valid_until)),
 order_wait_minutes integer NOT NULL CHECK(order_wait_minutes BETWEEN 5 AND 1440),
 intent_wait_minutes integer NOT NULL CHECK(intent_wait_minutes BETWEEN 1 AND 120),
 refund_wait_minutes integer NOT NULL CHECK(refund_wait_minutes BETWEEN 5 AND 1440),
 cash_wait_minutes integer NOT NULL CHECK(cash_wait_minutes BETWEEN 5 AND 1440),
 aftercare_wait_minutes integer NOT NULL CHECK(aftercare_wait_minutes BETWEEN 30 AND 10080),
 revoked_at timestamptz,
 CHECK(verifier_id<>ops_id AND valid_until>reviewed_at),CHECK(revoked_at IS NULL OR NOT enabled)
);
ALTER TABLE marketplace.city_commercial_ops_health_policies ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.city_commercial_ops_health_policies FROM PUBLIC,anonymous,authenticated;

CREATE FUNCTION marketplace.read_city_commercial_ops_health(p_mode text,p_role text,p_limit integer DEFAULT 30) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE u uuid:=marketplace.current_auth_user_id();policy marketplace.city_commercial_ops_health_policies;
 observed timestamptz:=statement_timestamp();result jsonb;
BEGIN
 IF u IS NULL OR p_mode IS NULL OR p_mode NOT IN('test','live') OR p_role IS NULL OR p_role NOT IN('OPERATIONS_ADMIN','FINANCE') OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 50 OR NOT marketplace.commercial_payment_mode_matches_database(p_mode)
 OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=u AND platform_role=p_role AND revoked_at IS NULL)
 THEN RAISE EXCEPTION 'commercial_health_scope_denied' USING ERRCODE='42501';END IF;
 SELECT * INTO policy FROM marketplace.city_commercial_ops_health_policies WHERE mode=p_mode;
 IF NOT FOUND OR NOT policy.enabled OR policy.revoked_at IS NOT NULL OR policy.reviewed_at>observed OR policy.valid_until<=observed
 OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=policy.verifier_id AND platform_role='VERIFIER' AND revoked_at IS NULL AND granted_at<=policy.reviewed_at)
 OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=policy.ops_id AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL AND granted_at<=policy.reviewed_at)
 THEN RETURN jsonb_build_object('enabled',false,'mode',p_mode,'role',p_role,'actorId',u,'asOf',observed,'totalSignals',0,'counts','[]'::jsonb,'items','[]'::jsonb,'truncated',false,'readOnly',true);END IF;

 WITH provenance AS MATERIALIZED(
  SELECT c.order_id,c.customer_profile_id,c.seller_organisation_id AS seller,c.stock_reservation_id,c.eligible_until,
    loc.organisation_id AS related_org,'PICKUP'::text AS journey
  FROM marketplace.city_commercial_checkout_orders c JOIN marketplace.inventory_locations loc ON loc.id=c.pickup_location_id
  WHERE c.mode=p_mode AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_home_checkout_orders h WHERE h.order_id=c.order_id)
  UNION ALL
  SELECT h.order_id,h.customer_profile_id,h.seller_org_id,h.stock_reservation_id,h.eligible_until,
    contract.delivery_org_id,'HOME'::text
  FROM marketplace.city_commercial_home_checkout_orders h JOIN marketplace.city_commercial_home_contracts contract ON contract.id=h.contract_id
  WHERE h.mode=p_mode AND p_mode='test' AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_checkout_orders c WHERE c.order_id=h.order_id)
 ), scoped AS MATERIALIZED(
 SELECT p.*,o.order_status,o.created_at,o.updated_at,h.held_until,h.released_at,h.consumed_at,h.inventory_lot_id
 FROM provenance p JOIN marketplace.orders o ON o.id=p.order_id AND o.customer_profile_id=p.customer_profile_id AND o.seller_organisation_id=p.seller
 JOIN marketplace.customer_profiles buyer ON buyer.id=p.customer_profile_id
 JOIN marketplace.stock_reservations h ON h.id=p.stock_reservation_id
 WHERE buyer.user_id<>u
 AND NOT EXISTS(SELECT 1 FROM marketplace.organisation_members m WHERE m.user_id=u AND m.membership_status='ACTIVE' AND m.organisation_id IN(p.seller,p.related_org))
 AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_home_checkout_orders hx JOIN marketplace.inventory_lots lot ON lot.id=hx.lot_id JOIN marketplace.inventory_locations loc ON loc.id=lot.inventory_location_id JOIN marketplace.organisation_members m ON m.organisation_id=loc.organisation_id WHERE hx.order_id=o.id AND m.user_id=u AND m.membership_status='ACTIVE')
 ), signals AS (
 SELECT 'EXPIRED_STOCK_HOLD'::text AS code,1 AS priority,s.order_id AS reference_id,s.order_id,s.journey,s.held_until AS since_at,false AS finance_only
 FROM scoped s WHERE s.released_at IS NULL AND s.consumed_at IS NULL AND s.held_until<=observed
 UNION ALL
 SELECT 'SELLER_DECISION_OVERDUE',2,s.order_id,s.order_id,s.journey,s.updated_at,false FROM scoped s
 WHERE s.order_status='ORDER_CREATED' AND s.updated_at<=observed-make_interval(mins=>policy.order_wait_minutes)
 UNION ALL
 SELECT 'FULFILMENT_OVERDUE',2,s.order_id,s.order_id,s.journey,s.eligible_until,false FROM scoped s
 WHERE s.order_status IN('SELLER_ACCEPTED','PAYMENT_PENDING','CONFIRMED','PICKING','PACKED','PARTNER_ACCEPTED','DISPATCHED') AND s.eligible_until<=observed
 UNION ALL
 SELECT 'PROVIDER_INTENT_REVIEW',1,i.payment_id,s.order_id,s.journey,i.created_at,true FROM scoped s
 JOIN marketplace.commercial_payment_intents i ON i.order_id=s.order_id JOIN marketplace.commercial_merchant_accounts a ON a.id=i.merchant_account_id AND a.mode=p_mode
 JOIN marketplace.payments p ON p.id=i.payment_id AND p.order_id=s.order_id
 WHERE i.state='REVIEW'
 UNION ALL
 SELECT 'PROVIDER_CLAIM_OVERDUE',1,i.payment_id,s.order_id,s.journey,i.created_at,true FROM scoped s
 JOIN marketplace.commercial_payment_intents i ON i.order_id=s.order_id JOIN marketplace.commercial_merchant_accounts a ON a.id=i.merchant_account_id AND a.mode=p_mode
 WHERE i.state='CLAIMED' AND i.created_at<=observed-make_interval(mins=>policy.intent_wait_minutes)
 UNION ALL
 SELECT 'PROVIDER_PAYMENT_OPEN_OVERDUE',2,i.payment_id,s.order_id,s.journey,i.created_at,true FROM scoped s
 JOIN marketplace.commercial_payment_intents i ON i.order_id=s.order_id JOIN marketplace.commercial_merchant_accounts a ON a.id=i.merchant_account_id AND a.mode=p_mode
 JOIN marketplace.payments p ON p.id=i.payment_id AND p.order_id=s.order_id
 WHERE i.state='OPEN' AND p.payment_status IN('PENDING','AUTHORIZED') AND i.created_at<=observed-make_interval(mins=>policy.intent_wait_minutes)
 UNION ALL
 SELECT 'PROVIDER_CAPTURE_SUSPENSE',1,j.payment_event_id,s.order_id,s.journey,j.posted_at,true FROM scoped s
 JOIN marketplace.commercial_payment_intents i ON i.order_id=s.order_id JOIN marketplace.commercial_capture_journal j ON j.payment_id=i.payment_id AND j.credit_account='PAYMENT_REVIEW_SUSPENSE'
 UNION ALL
 SELECT 'PROVIDER_BOUND_REVIEW_EVIDENCE',1,e.id,s.order_id,s.journey,e.received_at,true FROM scoped s JOIN marketplace.commercial_provider_evidence e ON e.order_id=s.order_id AND e.result='REVIEW'
 JOIN marketplace.commercial_merchant_accounts a ON a.id=e.merchant_account_id AND a.mode=p_mode
 WHERE NOT EXISTS(SELECT 1 FROM marketplace.commercial_refund_bindings rb JOIN marketplace.commercial_refund_journal rj ON rj.refund_id=rb.refund_id AND rj.capture_event_id=rb.capture_event_id
 WHERE rb.merchant_account_id=e.merchant_account_id AND rb.provider_refund_id=e.evidence->>'providerRefundId' AND e.capture_disposition='DUPLICATE' AND e.refund_disposition='REVIEW' AND e.evidence->>'refundMinor'=rj.amount_minor::text)
 UNION ALL
 SELECT 'PROVIDER_UNBOUND_REVIEW_EVIDENCE',1,e.id,NULL::uuid,'MERCHANT',e.received_at,true FROM marketplace.commercial_provider_evidence e JOIN marketplace.commercial_merchant_accounts a ON a.id=e.merchant_account_id AND a.mode=p_mode
 WHERE e.payment_id IS NULL AND e.result='REVIEW' AND NOT EXISTS(SELECT 1 FROM marketplace.commercial_merchant_seller_scopes ms JOIN marketplace.organisation_members m ON m.organisation_id=ms.seller_organisation_id WHERE ms.merchant_account_id=a.id AND m.user_id=u AND m.membership_status='ACTIVE')
 AND NOT EXISTS(SELECT 1 FROM marketplace.commercial_merchant_seller_scopes ms JOIN marketplace.city_commercial_offer_scopes sc ON sc.merchant_scope_id=ms.id JOIN marketplace.partner_pickup_site_approvals pa ON pa.id=sc.pickup_approval_id JOIN marketplace.inventory_locations loc ON loc.id=pa.pickup_location_id JOIN marketplace.organisation_members m ON m.organisation_id=loc.organisation_id WHERE ms.merchant_account_id=a.id AND m.user_id=u AND m.membership_status='ACTIVE')
 AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_home_contracts hc JOIN marketplace.organisation_members m ON m.organisation_id=hc.delivery_org_id WHERE hc.merchant_account_id=a.id AND m.user_id=u AND m.membership_status='ACTIVE')
 UNION ALL
 SELECT 'REFUND_PROVIDER_REVIEW',1,rf.id,s.order_id,s.journey,rf.created_at,true FROM scoped s JOIN marketplace.refunds rf ON rf.order_id=s.order_id JOIN marketplace.city_commercial_refund_intents ri ON ri.refund_id=rf.id
 WHERE ri.state='REVIEW'
 UNION ALL
 SELECT 'REFUND_OVERDUE',2,rf.id,s.order_id,s.journey,rf.created_at,true FROM scoped s JOIN marketplace.refunds rf ON rf.order_id=s.order_id WHERE rf.refund_status IN('REQUESTED','APPROVED','PROCESSING') AND rf.created_at<=observed-make_interval(mins=>policy.refund_wait_minutes)
 UNION ALL
 SELECT 'REFUND_JOURNAL_RETURN_NOT_CLOSED',2,rf.id,s.order_id,s.journey,rf.created_at,true FROM scoped s JOIN marketplace.refunds rf ON rf.order_id=s.order_id AND rf.refund_status='REFUNDED'
 JOIN marketplace.commercial_refund_journal j ON j.refund_id=rf.id JOIN marketplace.city_commercial_refund_intents i ON i.refund_id=rf.id JOIN marketplace.returns r ON r.id=i.return_id WHERE r.return_status<>'CLOSED'
 UNION ALL
 SELECT 'CANCELLATION_AWAITING_REVIEW',1,c.order_id,s.order_id,s.journey,c.requested_at,true FROM scoped s JOIN marketplace.city_commercial_cancellation_requests c ON c.order_id=s.order_id WHERE NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_cancellation_completions WHERE order_id=c.order_id)
 UNION ALL
 SELECT 'CASH_DISCREPANCY',1,j.payment_event_id,s.order_id,s.journey,j.recorded_at,true FROM scoped s JOIN marketplace.city_commercial_center_cash_journal j ON j.order_id=s.order_id AND j.event_type='FINANCE_DISCREPANCY' WHERE p_mode='test'
 UNION ALL
 SELECT 'CASH_UNMATCHED_OVERDUE',1,c.payment_id,s.order_id,s.journey,c.selected_at,true FROM scoped s JOIN marketplace.city_commercial_center_cash_orders c ON c.order_id=s.order_id
 WHERE p_mode='test' AND c.selected_at<=observed-make_interval(mins=>policy.cash_wait_minutes) AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_center_cash_journal j WHERE j.order_id=c.order_id AND j.event_type IN('FINANCE_MATCHED','FINANCE_DISCREPANCY'))
 UNION ALL
 SELECT 'RETURN_OVERDUE',2,r.id,s.order_id,s.journey,r.created_at,false FROM scoped s JOIN marketplace.returns r ON r.order_id=s.order_id
 WHERE r.return_status NOT IN('REJECTED','CLOSED') AND r.created_at<=observed-make_interval(mins=>policy.aftercare_wait_minutes)
 UNION ALL
 SELECT 'RETURN_QUARANTINE_RETAINED',3,rr.quarantine_lot_id,s.order_id,s.journey,rr.received_at,false FROM scoped s JOIN marketplace.returns r ON r.order_id=s.order_id JOIN marketplace.return_receipts rr ON rr.return_id=r.id
 JOIN marketplace.inventory_lots l ON l.id=rr.quarantine_lot_id AND l.lot_status IN('QUARANTINE','RECALLED','EXPIRED')
 UNION ALL
 SELECT 'ORDER_SOURCE_STOCK_SAFETY_HOLD',1,l.id,s.order_id,s.journey,s.created_at,false FROM scoped s JOIN marketplace.inventory_lots l ON l.id=s.inventory_lot_id AND l.lot_status IN('QUARANTINE','RECALLED','EXPIRED')
 UNION ALL
 SELECT 'HOME_SETTLEMENT_CORRECTION_REVIEW',1,r.return_id,s.order_id,s.journey,r.requested_at,true FROM scoped s JOIN marketplace.city_commercial_home_return_requests r ON r.order_id=s.order_id
 JOIN marketplace.city_commercial_settlement_allocations a ON a.order_id=s.order_id
 WHERE NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_home_refund_authorizations x WHERE x.return_id=r.return_id)
 UNION ALL
 SELECT 'SETTLEMENT_INDEPENDENT_CONFIRMATION_OVERDUE',2,a.batch_id,s.order_id,s.journey,b.prepared_at,true FROM scoped s JOIN marketplace.city_commercial_settlement_allocations a ON a.order_id=s.order_id
 JOIN marketplace.city_commercial_settlement_batches b ON b.id=a.batch_id
 WHERE b.prepared_at<=observed-make_interval(mins=>policy.aftercare_wait_minutes) AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_settlement_confirmations ok WHERE ok.batch_id=b.id)
 UNION ALL
 SELECT 'DELIVERED_SETTLEMENT_REVIEW_OVERDUE',2,s.order_id,s.order_id,s.journey,s.updated_at,true FROM scoped s WHERE s.order_status='DELIVERED' AND s.updated_at<=observed-make_interval(mins=>policy.aftercare_wait_minutes)
 AND EXISTS(SELECT 1 FROM marketplace.payments p JOIN marketplace.commercial_capture_journal j ON j.payment_id=p.id AND j.credit_account='ORDER_FUNDS_PENDING_ALLOCATION' WHERE p.order_id=s.order_id AND p.payment_status='CAPTURED')
 AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_settlement_allocations WHERE order_id=s.order_id)
 UNION ALL
 SELECT 'ORDER_SUPPORT_OVERDUE',2,t.id,s.order_id,s.journey,t.created_at,false FROM scoped s JOIN marketplace.support_tickets t ON t.order_id=s.order_id
 WHERE t.ticket_status NOT IN('RESOLVED','CLOSED') AND t.created_at<=observed-make_interval(mins=>policy.aftercare_wait_minutes)
 UNION ALL
 SELECT 'POS_STOCK_RECONCILIATION_OVERDUE',2,p.allotment_id,NULL::uuid,'POS',p.allocated_at,false
 FROM marketplace.city_commercial_pos_test_allocations p JOIN marketplace.city_commercial_pos_test_authorizations a ON a.id=p.authorization_id
 JOIN marketplace.city_commercial_offer_scopes s ON s.id=a.offer_scope_id AND s.mode='test' JOIN marketplace.seller_listings l ON l.id=p.listing_id
 WHERE p_mode='test' AND p.operator_user_id<>u AND p.allocated_at<=observed-make_interval(mins=>policy.aftercare_wait_minutes)
 AND NOT EXISTS(SELECT 1 FROM marketplace.organisation_members m WHERE m.user_id=u AND m.organisation_id=l.organisation_id AND m.membership_status='ACTIVE')
 AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_pos_test_reconciliations c WHERE c.allotment_id=p.allotment_id)
 UNION ALL
 SELECT 'POS_PHYSICAL_DISCREPANCY',1,p.allotment_id,NULL::uuid,'POS',c.recorded_at,false FROM marketplace.city_commercial_pos_test_allocations p JOIN marketplace.city_commercial_pos_test_reconciliations c ON c.allotment_id=p.allotment_id JOIN marketplace.seller_listings l ON l.id=p.listing_id
 WHERE p_mode='test' AND p.operator_user_id<>u AND c.recorded_quantity+c.counted_quantity<>p.quantity AND NOT EXISTS(SELECT 1 FROM marketplace.organisation_members m WHERE m.user_id=u AND m.organisation_id=l.organisation_id AND m.membership_status='ACTIVE')
 ), visible AS MATERIALIZED(
 SELECT DISTINCT code,priority,reference_id,order_id,journey,since_at FROM signals WHERE p_role='OPERATIONS_ADMIN' OR finance_only
 ), grouped AS(
 SELECT code,min(priority) AS priority,count(*) AS n FROM visible GROUP BY code
 ), page AS(
 SELECT * FROM visible ORDER BY priority,since_at,code,reference_id,order_id LIMIT p_limit
 )
 SELECT jsonb_build_object('enabled',true,'mode',p_mode,'role',p_role,'actorId',u,'asOf',observed,'readOnly',true,'totalSignals',(SELECT count(*) FROM visible),'truncated',(SELECT count(*) FROM visible)>p_limit,
 'counts',COALESCE((SELECT jsonb_agg(jsonb_build_object('code',code,'priority',priority,'count',n) ORDER BY priority,code) FROM grouped),'[]'::jsonb),
 'items',COALESCE((SELECT jsonb_agg(jsonb_build_object('code',code,'priority',priority,'referenceId',reference_id,'orderId',order_id,'journey',journey,'since',since_at,'action','MANUAL_REVIEW_ONLY') ORDER BY priority,since_at,code,reference_id,order_id) FROM page),'[]'::jsonb))
 INTO result;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION marketplace.read_city_commercial_ops_health(text,text,integer) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.read_city_commercial_ops_health(text,text,integer) TO authenticated;
COMMIT;
