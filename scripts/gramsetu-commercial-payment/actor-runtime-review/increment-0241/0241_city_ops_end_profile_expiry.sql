-- 0241 detached review-only candidate. Strict profile expiry at final Ops read; no role/grant/data changes.
BEGIN;
DO $pin$ DECLARE r record; BEGIN
 IF EXISTS(SELECT 1 FROM gramsetu_test_private.profiles) OR gramsetu_actor_private.reviewed_actor_wiring() OR gramsetu_ops_private.reviewed_wiring() OR gramsetu_actor_private.live_core_cutover_enabled() THEN RAISE EXCEPTION '0241 closed baseline required';END IF;
 FOR r IN SELECT * FROM (VALUES
('gramsetu_ops_health_runtime.read_health(uuid,text,text,text,integer,bigint,text)','ec305517ce8ae81c9f7e9300674aa389bc89ab0e847866b89d1298373e205f4a','{postgres=X/postgres,gs_test_commercial_ops_health=X/postgres}','postgres'),
('gramsetu_ops_work_private.project(uuid,text,text,integer,bigint,text)','f825a17968d2e187477a3183050f316afd8828edd80b7d970d66489f583aefd4','{postgres=X/postgres}','postgres')
 ) v(sig,sha,acl,owner) LOOP
  IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure(r.sig) AND encode(sha256(convert_to(pg_get_functiondef(oid),'UTF8')),'hex')=r.sha AND proacl::text IS NOT DISTINCT FROM r.acl AND pg_get_userbyid(proowner)=r.owner) THEN RAISE EXCEPTION '0241 exact prior source/ACL mismatch %',r.sig;END IF;
 END LOOP; END $pin$;
CREATE OR REPLACE FUNCTION gramsetu_ops_health_runtime.read_health(p_actor uuid, p_session text, p_mode text, p_role text, p_limit integer, p_expiry bigint, p_mac text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
 SET "TimeZone" TO 'UTC'
AS $function$
DECLARE m jsonb:=gramsetu_ops_health_private.binding();l jsonb:=m->'lanes'->session_user;k bytea;now_s bigint:=floor(extract(epoch FROM clock_timestamp()));msg text;expected bytea;
 assignment_row gramsetu_ops_health_private.assignments; policy marketplace.city_commercial_ops_health_policies; observed timestamptz:=clock_timestamp(); result jsonb;
 offer uuid:=(m->>'offer_scope_id')::uuid;slot uuid:=(m->>'pickup_slot_id')::uuid;merchant uuid:=(m->>'merchant_account_id')::uuid;u uuid:=p_actor;
BEGIN
 IF p_actor IS NULL OR coalesce(p_session,'')!~'^[a-f0-9]{64}$' OR coalesce(p_mac,'')!~'^[a-f0-9]{64}$' OR p_mode IS DISTINCT FROM 'test' OR p_role IS DISTINCT FROM 'OPERATIONS_ADMIN' OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 50 OR p_expiry IS NULL OR p_expiry<=now_s OR p_expiry>now_s+20 THEN RAISE EXCEPTION '0236 proof denied' USING ERRCODE='42501';END IF;
 SELECT key_material INTO STRICT k FROM gramsetu_ops_health_private.keys WHERE profile_id=(m->>'profile_id')::uuid FOR SHARE;
 msg:='GS-OPS-HEALTH-TEST-v1|'||(m->>'profile_sha256')||'|'||(m->>'deployment_id')||'|'||(m->>'project')||'|'||(m->>'branch')||'|'||(m->>'database')||'|'||session_user||'|'||(l->>'key_id')||'|'||(l->>'transport_review_sha256')||'|'||(l->>'role_review_sha256')||'|'||(l->>'allowlist_sha256')||'|'||pg_current_xact_id()::text||'|'||pg_backend_pid()::text||'|'||p_session||'|'||p_actor::text||'|'||p_mode||'|'||p_role||'|'||p_limit::text||'|'||p_expiry::text;
 expected:=gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),k,'sha256');
 IF gramsetu_actor_crypto.digest(expected,'sha256')<>gramsetu_actor_crypto.digest(decode(p_mac,'hex'),'sha256') OR gramsetu_test_private.actor_allowed(session_user,p_actor) IS DISTINCT FROM true THEN RAISE EXCEPTION '0236 actor proof denied' USING ERRCODE='42501';END IF;
 SELECT * INTO assignment_row FROM gramsetu_ops_health_private.assignments WHERE profile_id=(m->>'profile_id')::uuid AND actor_id=p_actor AND offer_scope_id=offer AND pickup_slot_id=slot AND merchant_id=merchant AND valid_from<=observed AND valid_until>observed FOR SHARE;
 IF NOT FOUND OR EXISTS(SELECT 1 FROM gramsetu_ops_health_private.revocations WHERE assignment_id=assignment_row.id) OR gramsetu_test_private.synthetic_actor_current(assignment_row.reviewer_id) IS DISTINCT FROM true OR gramsetu_test_private.synthetic_actor_current(assignment_row.approver_id) IS DISTINCT FROM true THEN RAISE EXCEPTION '0236 assigned scope denied' USING ERRCODE='42501';END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=p_actor AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL AND granted_at<=assignment_row.valid_from FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION '0236 operator role denied' USING ERRCODE='42501';END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=assignment_row.reviewer_id AND platform_role='VERIFIER' AND revoked_at IS NULL AND granted_at<=assignment_row.valid_from FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION '0236 reviewer role denied' USING ERRCODE='42501';END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=assignment_row.approver_id AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL AND granted_at<=assignment_row.valid_from FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION '0236 approver role denied' USING ERRCODE='42501';END IF;
 -- Scope must have exact TEST offer, slot and merchant (not necessarily sales open; historical aftercare).
 IF NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_offer_scopes s JOIN marketplace.commercial_merchant_seller_scopes ms ON ms.id=s.merchant_scope_id JOIN marketplace.commercial_merchant_accounts ma ON ma.id=ms.merchant_account_id JOIN marketplace.partner_pickup_site_approvals pa ON pa.id=s.pickup_approval_id JOIN marketplace.assisted_pickup_slots ps ON ps.id=slot AND ps.pickup_location_id=pa.pickup_location_id WHERE s.id=offer AND s.mode='test' AND ma.id=merchant AND ma.mode='test' AND ma.provider_account_id=m->>'provider_account_id') THEN RAISE EXCEPTION '0236 exact TEST scope denied' USING ERRCODE='42501';END IF;
 -- Independent operator/reviewer/approver cannot serve this producer/seller/counter.
 IF EXISTS(SELECT 1 FROM marketplace.city_commercial_offer_scopes s JOIN marketplace.seller_listings li ON li.id=s.listing_id JOIN marketplace.city_commercial_origin_supply_links su ON su.id=s.origin_supply_link_id JOIN marketplace.organisation_members cm ON cm.id=s.counter_member_id JOIN marketplace.organisation_members member ON member.organisation_id IN(li.organisation_id,su.producer_organisation_id,cm.organisation_id) WHERE s.id=offer AND member.user_id IN(p_actor,assignment_row.reviewer_id,assignment_row.approver_id) AND member.membership_status='ACTIVE') THEN RAISE EXCEPTION '0236 operator not independent' USING ERRCODE='42501';END IF;
 SELECT * INTO policy FROM marketplace.city_commercial_ops_health_policies WHERE mode='test' FOR SHARE;
 IF NOT FOUND OR NOT policy.enabled OR policy.revoked_at IS NOT NULL OR policy.reviewed_at>observed OR policy.valid_until<=observed OR p_actor IN(policy.verifier_id,policy.ops_id) OR gramsetu_test_private.synthetic_actor_current(policy.verifier_id) IS DISTINCT FROM true OR gramsetu_test_private.synthetic_actor_current(policy.ops_id) IS DISTINCT FROM true THEN RAISE EXCEPTION '0236 current health policy required' USING ERRCODE='42501';END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=policy.verifier_id AND platform_role='VERIFIER' AND revoked_at IS NULL AND granted_at<=policy.reviewed_at FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION '0236 policy reviewer denied' USING ERRCODE='42501';END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=policy.ops_id AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL AND granted_at<=policy.reviewed_at FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION '0236 policy approver denied' USING ERRCODE='42501';END IF;
 WITH scoped AS MATERIALIZED(
 SELECT c.order_id,c.customer_profile_id,c.seller_organisation_id AS seller,c.stock_reservation_id,c.eligible_until,loc.organisation_id AS related_org,'PICKUP'::text AS journey,o.order_status,o.created_at,o.updated_at,h.held_until,h.released_at,h.consumed_at,h.inventory_lot_id
 FROM marketplace.city_commercial_checkout_orders c
 JOIN marketplace.orders o ON o.id=c.order_id AND o.customer_profile_id=c.customer_profile_id AND o.seller_organisation_id=c.seller_organisation_id
 JOIN marketplace.customer_profiles buyer ON buyer.id=c.customer_profile_id
 JOIN marketplace.inventory_locations loc ON loc.id=c.pickup_location_id
 JOIN marketplace.stock_reservations h ON h.id=c.stock_reservation_id
 JOIN marketplace.city_commercial_offer_scopes os ON os.id=c.offer_scope_id AND os.mode='test' AND os.merchant_scope_id=c.merchant_scope_id AND os.listing_id=c.listing_id AND os.pickup_approval_id=c.pickup_approval_id
 JOIN marketplace.commercial_merchant_seller_scopes ms ON ms.id=c.merchant_scope_id AND ms.merchant_account_id=merchant AND ms.seller_organisation_id=c.seller_organisation_id
 WHERE c.mode='test' AND c.offer_scope_id=offer AND c.pickup_slot_id=slot AND c.quantity=1
 AND buyer.user_id NOT IN(p_actor,assignment_row.reviewer_id,assignment_row.approver_id)
 AND gramsetu_test_private.synthetic_actor_current(buyer.user_id)
 AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_home_checkout_orders hx WHERE hx.order_id=c.order_id)
 AND NOT EXISTS(SELECT 1 FROM marketplace.organisation_members member WHERE member.user_id IN(p_actor,assignment_row.reviewer_id,assignment_row.approver_id) AND member.membership_status='ACTIVE' AND member.organisation_id IN(c.seller_organisation_id,loc.organisation_id))
 ),signals AS (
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
 JOIN marketplace.commercial_payment_intents i ON i.order_id=s.order_id AND i.merchant_account_id=merchant JOIN marketplace.commercial_merchant_accounts a ON a.id=i.merchant_account_id AND a.mode='test' AND a.id=merchant
 JOIN marketplace.payments p ON p.id=i.payment_id AND p.order_id=s.order_id
 WHERE i.state='REVIEW'
 UNION ALL
 SELECT 'PROVIDER_CLAIM_OVERDUE',1,i.payment_id,s.order_id,s.journey,i.created_at,true FROM scoped s
 JOIN marketplace.commercial_payment_intents i ON i.order_id=s.order_id AND i.merchant_account_id=merchant JOIN marketplace.commercial_merchant_accounts a ON a.id=i.merchant_account_id AND a.mode='test' AND a.id=merchant
 WHERE i.state='CLAIMED' AND i.created_at<=observed-make_interval(mins=>policy.intent_wait_minutes)
 UNION ALL
 SELECT 'PROVIDER_PAYMENT_OPEN_OVERDUE',2,i.payment_id,s.order_id,s.journey,i.created_at,true FROM scoped s
 JOIN marketplace.commercial_payment_intents i ON i.order_id=s.order_id AND i.merchant_account_id=merchant JOIN marketplace.commercial_merchant_accounts a ON a.id=i.merchant_account_id AND a.mode='test' AND a.id=merchant
 JOIN marketplace.payments p ON p.id=i.payment_id AND p.order_id=s.order_id
 WHERE i.state='OPEN' AND p.payment_status IN('PENDING','AUTHORIZED') AND i.created_at<=observed-make_interval(mins=>policy.intent_wait_minutes)
 UNION ALL
 SELECT 'PROVIDER_CAPTURE_SUSPENSE',1,j.payment_event_id,s.order_id,s.journey,j.posted_at,true FROM scoped s
 JOIN marketplace.commercial_payment_intents i ON i.order_id=s.order_id AND i.merchant_account_id=merchant JOIN marketplace.commercial_capture_journal j ON j.payment_id=i.payment_id AND j.credit_account='PAYMENT_REVIEW_SUSPENSE'
 UNION ALL
 SELECT 'PROVIDER_BOUND_REVIEW_EVIDENCE',1,e.id,s.order_id,s.journey,e.received_at,true FROM scoped s JOIN marketplace.commercial_provider_evidence e ON e.order_id=s.order_id AND e.result='REVIEW'
 JOIN marketplace.commercial_merchant_accounts a ON a.id=e.merchant_account_id AND a.mode='test' AND a.id=merchant
 WHERE NOT EXISTS(SELECT 1 FROM marketplace.commercial_refund_bindings rb JOIN marketplace.commercial_refund_journal rj ON rj.refund_id=rb.refund_id AND rj.capture_event_id=rb.capture_event_id
 WHERE rb.merchant_account_id=e.merchant_account_id AND rb.provider_refund_id=e.evidence->>'providerRefundId' AND e.capture_disposition='DUPLICATE' AND e.refund_disposition='REVIEW' AND e.evidence->>'refundMinor'=rj.amount_minor::text)
 UNION ALL
 SELECT 'REFUND_PROVIDER_REVIEW',1,rf.id,s.order_id,s.journey,rf.created_at,true FROM scoped s JOIN marketplace.refunds rf ON rf.order_id=s.order_id JOIN marketplace.city_commercial_refund_intents ri ON ri.refund_id=rf.id AND ri.merchant_account_id=merchant
 WHERE ri.state='REVIEW'
 UNION ALL
 SELECT 'REFUND_OVERDUE',2,rf.id,s.order_id,s.journey,rf.created_at,true FROM scoped s JOIN marketplace.refunds rf ON rf.order_id=s.order_id WHERE rf.refund_status IN('REQUESTED','APPROVED','PROCESSING') AND rf.created_at<=observed-make_interval(mins=>policy.refund_wait_minutes)
 UNION ALL
 SELECT 'REFUND_JOURNAL_RETURN_NOT_CLOSED',2,rf.id,s.order_id,s.journey,rf.created_at,true FROM scoped s JOIN marketplace.refunds rf ON rf.order_id=s.order_id AND rf.refund_status='REFUNDED'
 JOIN marketplace.commercial_refund_journal j ON j.refund_id=rf.id JOIN marketplace.city_commercial_refund_intents i ON i.refund_id=rf.id AND i.merchant_account_id=merchant JOIN marketplace.returns r ON r.id=i.return_id WHERE r.return_status<>'CLOSED'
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
 ),visible AS MATERIALIZED(
 SELECT DISTINCT code,priority,reference_id,order_id,journey,since_at FROM signals
 ),grouped AS(SELECT code,min(priority) AS priority,count(*) AS n FROM visible GROUP BY code),
 page AS(SELECT * FROM grouped ORDER BY priority,code LIMIT p_limit)
 SELECT jsonb_build_object('testOnly',true,'scope','SIGNED_PICKUP_ONLY','readOnly',true,'asOf',to_char(observed,'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),'totalSignals',(SELECT count(*) FROM visible),'truncated',(SELECT count(*) FROM grouped)>p_limit,'counts',coalesce((SELECT jsonb_agg(jsonb_build_object('code',code,'priority',priority,'count',n) ORDER BY priority,code) FROM page),'[]'::jsonb)) INTO result;
 IF floor(extract(epoch FROM clock_timestamp()))>=p_expiry OR floor(extract(epoch FROM clock_timestamp()))>=(m->>'valid_until')::bigint OR clock_timestamp()>=assignment_row.valid_until OR clock_timestamp()>=policy.valid_until THEN RAISE EXCEPTION '0236 elapsed authority' USING ERRCODE='42501';END IF;
 RETURN jsonb_build_object('authorized',true,'userId',p_actor,'sessionSha256',p_session,'result',result);
END $function$;
CREATE OR REPLACE FUNCTION gramsetu_ops_work_private.project(p_actor uuid, p_session text, p_action text, p_limit integer, p_expiry bigint, p_mac text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
 SET "TimeZone" TO 'UTC'
AS $function$
DECLARE m jsonb:=gramsetu_ops_work_private.binding();l jsonb:=m->'lanes'->session_user;k bytea;now_s bigint:=floor(extract(epoch FROM clock_timestamp()));msg text;expected bytea;
 assignment_row gramsetu_ops_health_private.assignments; observed timestamptz:=clock_timestamp(); result jsonb;
 offer uuid:=(m->>'offer_scope_id')::uuid;slot uuid:=(m->>'pickup_slot_id')::uuid;merchant uuid:=(m->>'merchant_account_id')::uuid;u uuid:=p_actor;
BEGIN
 IF p_actor IS NULL OR coalesce(p_session,'')!~'^[a-f0-9]{64}$' OR coalesce(p_mac,'')!~'^[a-f0-9]{64}$' OR p_action IS NULL OR p_action NOT IN('ORDERS','LOGISTICS') OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 50 OR p_expiry IS NULL OR p_expiry<=now_s OR p_expiry>now_s+20 THEN RAISE EXCEPTION '0238 proof denied' USING ERRCODE='42501';END IF;
 SELECT key_material INTO STRICT k FROM gramsetu_ops_work_private.keys WHERE profile_id=(m->>'profile_id')::uuid FOR SHARE;
 msg:='GS-OPS-WORK-TEST-v1|'||(m->>'profile_sha256')||'|'||(m->>'deployment_id')||'|'||(m->>'project')||'|'||(m->>'branch')||'|'||(m->>'database')||'|'||session_user||'|'||(l->>'key_id')||'|'||(l->>'transport_review_sha256')||'|'||(l->>'role_review_sha256')||'|'||(l->>'allowlist_sha256')||'|'||pg_current_xact_id()::text||'|'||pg_backend_pid()::text||'|'||p_session||'|'||p_actor::text||'|'||p_action||'|'||p_limit::text||'|'||p_expiry::text;
 expected:=gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),k,'sha256');
 IF gramsetu_actor_crypto.digest(expected,'sha256')<>gramsetu_actor_crypto.digest(decode(p_mac,'hex'),'sha256') OR gramsetu_test_private.actor_allowed(session_user,p_actor) IS DISTINCT FROM true OR gramsetu_test_private.actor_allowed('gs_test_commercial_ops_health',p_actor) IS DISTINCT FROM true THEN RAISE EXCEPTION '0238 actor proof denied' USING ERRCODE='42501';END IF;
 SELECT * INTO assignment_row FROM gramsetu_ops_health_private.assignments WHERE profile_id=(m->>'profile_id')::uuid AND actor_id=p_actor AND offer_scope_id=offer AND pickup_slot_id=slot AND merchant_id=merchant AND valid_from<=observed AND valid_until>observed FOR SHARE;
 IF NOT FOUND OR EXISTS(SELECT 1 FROM gramsetu_ops_health_private.revocations WHERE assignment_id=assignment_row.id) OR gramsetu_test_private.synthetic_actor_current(assignment_row.reviewer_id) IS DISTINCT FROM true OR gramsetu_test_private.synthetic_actor_current(assignment_row.approver_id) IS DISTINCT FROM true THEN RAISE EXCEPTION '0238 assigned scope denied' USING ERRCODE='42501';END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=p_actor AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL AND granted_at<=assignment_row.valid_from FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION '0238 operator role denied' USING ERRCODE='42501';END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=assignment_row.reviewer_id AND platform_role='VERIFIER' AND revoked_at IS NULL AND granted_at<=assignment_row.valid_from FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION '0238 reviewer role denied' USING ERRCODE='42501';END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=assignment_row.approver_id AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL AND granted_at<=assignment_row.valid_from FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION '0238 approver role denied' USING ERRCODE='42501';END IF;
 -- Scope must have exact TEST offer, slot and merchant (not necessarily sales open; historical aftercare).
 IF NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_offer_scopes s JOIN marketplace.commercial_merchant_seller_scopes ms ON ms.id=s.merchant_scope_id JOIN marketplace.commercial_merchant_accounts ma ON ma.id=ms.merchant_account_id JOIN marketplace.partner_pickup_site_approvals pa ON pa.id=s.pickup_approval_id JOIN marketplace.assisted_pickup_slots ps ON ps.id=slot AND ps.pickup_location_id=pa.pickup_location_id WHERE s.id=offer AND s.mode='test' AND ma.id=merchant AND ma.mode='test' AND ma.provider_account_id=m->>'provider_account_id') THEN RAISE EXCEPTION '0238 exact TEST scope denied' USING ERRCODE='42501';END IF;
 -- Independent operator/reviewer/approver cannot serve this producer/seller/counter.
 IF EXISTS(SELECT 1 FROM marketplace.city_commercial_offer_scopes s JOIN marketplace.seller_listings li ON li.id=s.listing_id JOIN marketplace.city_commercial_origin_supply_links su ON su.id=s.origin_supply_link_id JOIN marketplace.organisation_members cm ON cm.id=s.counter_member_id JOIN marketplace.organisation_members member ON member.organisation_id IN(li.organisation_id,su.producer_organisation_id,cm.organisation_id) WHERE s.id=offer AND member.user_id IN(p_actor,assignment_row.reviewer_id,assignment_row.approver_id) AND member.membership_status='ACTIVE') THEN RAISE EXCEPTION '0238 operator not independent' USING ERRCODE='42501';END IF;
 -- No canonical operations-work call (it grants physical work semantics and raw refs). Actual read-only projection over exact current scope.
 WITH scoped AS MATERIALIZED(
 SELECT c.order_id,o.order_status,o.created_at,h.held_until,h.released_at,h.consumed_at,lot.lot_status,
 EXISTS(SELECT 1 FROM marketplace.city_commercial_seller_acceptances sa WHERE sa.order_id=c.order_id) AS accepted,
 EXISTS(SELECT 1 FROM marketplace.city_commercial_pickup_pack_evidence pe WHERE pe.order_id=c.order_id AND pe.stock_reservation_id=c.stock_reservation_id) AS packed,
 EXISTS(SELECT 1 FROM marketplace.assisted_pickup_handovers hh WHERE hh.stock_reservation_id=c.stock_reservation_id) AS handed
 FROM marketplace.city_commercial_checkout_orders c
 JOIN marketplace.orders o ON o.id=c.order_id AND o.customer_profile_id=c.customer_profile_id AND o.seller_organisation_id=c.seller_organisation_id
 JOIN marketplace.customer_profiles buyer ON buyer.id=c.customer_profile_id
 JOIN marketplace.inventory_locations loc ON loc.id=c.pickup_location_id
 JOIN marketplace.stock_reservations h ON h.id=c.stock_reservation_id
 JOIN marketplace.order_lines ol ON ol.id=h.order_line_id AND ol.order_id=c.order_id AND ol.seller_listing_id=c.listing_id
 JOIN marketplace.inventory_lots lot ON lot.id=h.inventory_lot_id AND lot.product_sku_id=ol.product_sku_id
 JOIN marketplace.city_commercial_offer_scopes os ON os.id=c.offer_scope_id AND os.mode='test' AND os.merchant_scope_id=c.merchant_scope_id AND os.listing_id=c.listing_id AND os.pickup_approval_id=c.pickup_approval_id
 JOIN marketplace.commercial_merchant_seller_scopes ms ON ms.id=c.merchant_scope_id AND ms.merchant_account_id=merchant AND ms.seller_organisation_id=c.seller_organisation_id
 WHERE c.mode='test' AND c.offer_scope_id=offer AND c.pickup_slot_id=slot AND c.quantity=1
 AND buyer.user_id NOT IN(p_actor,assignment_row.reviewer_id,assignment_row.approver_id)
 AND gramsetu_test_private.synthetic_actor_current(buyer.user_id)
 AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_home_checkout_orders hx WHERE hx.order_id=c.order_id)
 AND NOT EXISTS(SELECT 1 FROM marketplace.organisation_members member WHERE member.user_id IN(p_actor,assignment_row.reviewer_id,assignment_row.approver_id) AND member.membership_status='ACTIVE' AND member.organisation_id IN(c.seller_organisation_id,loc.organisation_id))
 ),page AS(SELECT * FROM scoped ORDER BY created_at DESC,order_id LIMIT p_limit),
 public_rows AS(
 SELECT created_at,order_id,
 jsonb_build_object('workRef','GS-OPS-'||upper(substr(encode(gramsetu_actor_crypto.hmac(convert_to('GS-OPS-WORK-LABEL-v1|'||(m->>'profile_sha256')||'|'||p_actor::text||'|'||p_session||'|'||order_id::text,'UTF8'),k,'sha256'),'hex'),1,24)),
 'orderState',order_status) ||
 CASE WHEN p_action='LOGISTICS' THEN jsonb_build_object('reservationState',CASE WHEN consumed_at IS NOT NULL THEN 'CONSUMED' WHEN released_at IS NOT NULL THEN 'RELEASED' WHEN held_until<=observed THEN 'EXPIRED' ELSE 'HELD' END,
 'lotState',lot_status,'sellerAccepted',accepted,'packedRecorded',packed,'handoverRecorded',handed) ELSE '{}'::jsonb END AS row FROM page
 )
 SELECT jsonb_build_object('testOnly',true,'scope','SIGNED_PICKUP_ONLY','readOnly',true,'asOf',to_char(observed,'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),'totalOrders',(SELECT count(*) FROM scoped),'truncated',(SELECT count(*) FROM scoped)>p_limit,'rows',coalesce((SELECT jsonb_agg(row ORDER BY created_at DESC,order_id) FROM public_rows),'[]'::jsonb)) INTO result;
 IF floor(extract(epoch FROM clock_timestamp()))>=p_expiry OR floor(extract(epoch FROM clock_timestamp()))>=(m->>'valid_until')::bigint OR clock_timestamp()>=assignment_row.valid_until THEN RAISE EXCEPTION '0238 elapsed authority' USING ERRCODE='42501';END IF;
 RETURN jsonb_build_object('authorized',true,'userId',p_actor,'sessionSha256',p_session,'action',p_action,'result',result);
END $function$;
COMMIT;
