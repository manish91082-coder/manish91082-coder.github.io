-- Existing accepted order already consumed launch quota. Account START is a
-- preflight for exact order claim, not admission of a new checkout. Preserve
-- live release, exact seller/merchant/disclosure and sale authorization; only
-- canonical checkout uses new-order cap. VERIFY remains independent for aftercare.
BEGIN;
CREATE OR REPLACE FUNCTION marketplace.commercial_gateway_authorize(p_provider_account_id text,p_mode text,p_operation text)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,marketplace
AS $$
DECLARE a marketplace.commercial_merchant_accounts; v_current boolean; v_launch boolean:=false;
BEGIN
 IF p_operation NOT IN('START','VERIFY') THEN RAISE EXCEPTION 'commercial_invalid_operation'; END IF;
 SELECT * INTO a FROM marketplace.commercial_merchant_accounts WHERE provider='RAZORPAY'
  AND mode=p_mode AND provider_account_id=p_provider_account_id;
 v_current:=FOUND AND marketplace.commercial_merchant_account_is_current(a.id,p_mode,p_operation='START')
  AND to_regclass('marketplace.city_commercial_checkout_orders') IS NOT NULL
  AND to_regprocedure('marketplace.city_commercial_order_payment_eligible(uuid)') IS NOT NULL
  AND to_regprocedure('marketplace.city_commercial_order_fulfilment_eligible(uuid)') IS NOT NULL;
 IF p_mode='live' THEN v_launch:=EXISTS(SELECT 1 FROM marketplace.city_commercial_live_launch_releases r JOIN marketplace.city_commercial_live_launch_offer_scopes b ON b.release_id=r.id JOIN marketplace.city_commercial_offer_scopes s ON s.id=b.offer_scope_id WHERE r.provider_account_id=p_provider_account_id AND r.activated_at IS NOT NULL AND r.revoked_at IS NULL AND marketplace.city_commercial_live_launch_scope_current(b.offer_scope_id,false,NULL,NULL) AND s.sales_enabled AND marketplace.lock_commercial_merchant_scope_current(b.merchant_scope_id,b.seller_organisation_id,'live',true) AND marketplace.lock_city_commercial_public_offer_disclosure(b.offer_scope_id) IS NOT NULL); IF p_operation='START' THEN v_current:=COALESCE(v_current,false) AND v_launch; END IF; END IF;
 RETURN jsonb_build_object('allowed',COALESCE(v_current,false),'provider','RAZORPAY','mode',p_mode,'accountId',p_provider_account_id,
  'durable',true,'canonicalLedger',true,'merchantVerified',COALESCE(v_current,false),
  'salesEnabled',COALESCE(a.sales_enabled AND v_current AND (p_mode<>'live' OR v_launch),false),'liveLaunchApproved',COALESCE(p_mode='live' AND a.sales_enabled AND v_current AND v_launch,false),
  'liveVerificationApproved',COALESCE(p_mode='live' AND a.verification_enabled AND v_current,false));
END $$;
CREATE OR REPLACE FUNCTION marketplace.city_commercial_live_launch_gate_evidence(p_release uuid) RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE r marketplace.city_commercial_live_launch_releases; current_scope boolean:=false; scope_rows jsonb; scope_count integer; count_orders bigint; total numeric;
BEGIN
 SELECT * INTO r FROM marketplace.city_commercial_live_launch_releases WHERE id=p_release FOR SHARE;
 IF NOT FOUND THEN RETURN jsonb_build_object('release_id',p_release,'current',false,'status','RELEASE_ABSENT'); END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('offer_scope_id',b.offer_scope_id,'seller_organisation_id',b.seller_organisation_id,'merchant_scope_id',b.merchant_scope_id,'pickup_approval_id',b.pickup_approval_id,'pincode',b.pincode,'category_class',b.category_class,'max_quantity',b.max_quantity,'max_orders',b.max_orders,'daily_limit',b.daily_limit,'max_order_amount_minor',b.max_order_amount_minor,'scope_evidence_sha256',b.scope_evidence_sha256) ORDER BY b.offer_scope_id),'[]'::jsonb),count(*) INTO scope_rows,scope_count FROM marketplace.city_commercial_live_launch_offer_scopes b WHERE b.release_id=r.id;
 IF NOT current_database()~'^gramsetu_stock_test_[0-9a-f]{12}$' AND r.database_name=current_database() AND marketplace.city_commercial_live_launch_metadata_current(r.id) AND scope_count>0 THEN
 SELECT NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_live_launch_offer_scopes b WHERE b.release_id=r.id AND (NOT marketplace.city_commercial_live_launch_scope_current(b.offer_scope_id,false,NULL,NULL) OR marketplace.lock_city_commercial_public_offer_disclosure(b.offer_scope_id) IS NULL)) INTO current_scope;
 END IF;
 SELECT count(*),coalesce(sum(amount_minor),0) INTO count_orders,total FROM marketplace.city_commercial_live_launch_orders WHERE release_id=r.id;
 RETURN jsonb_build_object('release_id',r.id,'current',current_scope,'status',CASE WHEN current_scope THEN 'LIVE_ONLINE_PICKUP_CURRENT' ELSE 'RELEASE_NOT_CURRENT' END,'mode',r.mode,'service',r.service,'payment_method',r.payment_method,'source_sha',r.source_sha,'deployment_provider',r.deployment_provider,'deployment_id',r.deployment_id,'hostname',r.hostname,'backend_binding_sha256',r.backend_binding_sha256,'evidence_sha256',r.evidence_sha256,'scope_evidence_sha256',r.scope_evidence_sha256,'valid_until',r.valid_until,'provider_account_id',r.provider_account_id,'merchant_account_id',r.merchant_account_id,'technical_reviewer_id',r.technical_reviewer_id,'operations_approver_id',r.operations_approver_id,'technical_review_sha256',r.technical_review_sha256,'operations_review_sha256',r.operations_review_sha256,'approved_at',r.approved_at,'database_name',r.database_name,'neon_project_id',r.neon_project_id,'neon_branch_id',r.neon_branch_id,'activated_at',r.activated_at,'revoked_at',r.revoked_at,'scope_rows',scope_rows,'scope_count',scope_count,'max_orders',r.max_orders,'max_total_minor',r.max_total_minor,'used_orders',count_orders,'used_total_minor',total);
END $$;
REVOKE ALL ON FUNCTION marketplace.commercial_gateway_authorize(text,text,text),marketplace.city_commercial_live_launch_gate_evidence(uuid) FROM PUBLIC,anonymous,authenticated;
COMMIT;
