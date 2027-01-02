-- Private, read-only receipt-template coverage for the exact LIVE release.
-- No new role, public grant, receipt issuance, live record, or fiscal claim.
BEGIN;
CREATE FUNCTION marketplace.read_city_commercial_launch_receipt_template(p_scope uuid,p_mode text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE s marketplace.city_commercial_offer_scopes;t marketplace.city_commercial_receipt_templates;d uuid;issuer uuid;
BEGIN
 IF p_scope IS NULL OR p_mode NOT IN('live','test') OR NOT marketplace.commercial_payment_mode_matches_database(p_mode) THEN RETURN NULL; END IF;
 SELECT * INTO s FROM marketplace.city_commercial_offer_scopes WHERE id=p_scope AND mode=p_mode FOR SHARE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT organisation_id INTO issuer FROM marketplace.seller_listings WHERE id=s.listing_id FOR SHARE;
 d:=marketplace.lock_city_commercial_public_offer_disclosure(s.id);
 IF d IS NULL OR issuer IS NULL THEN RETURN NULL; END IF;
 SELECT t0.* INTO t FROM marketplace.city_commercial_receipt_templates t0
 WHERE t0.offer_scope_id=s.id AND t0.issuer_org_id=issuer AND t0.disclosure_id=d AND t0.mode=p_mode
 AND t0.reviewed_at<=clock_timestamp() AND t0.expires_at>clock_timestamp()
 AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_receipt_template_revocations r WHERE r.template_id=t0.id)
 ORDER BY t0.version DESC LIMIT 1 FOR SHARE;
 IF NOT FOUND OR NOT marketplace.lock_city_public_disclosure_staff(t.verifier_id,t.ops_id,issuer) OR EXISTS(SELECT 1 FROM marketplace.organisation_members WHERE organisation_id=issuer AND user_id=t.finance_id AND membership_status='ACTIVE') THEN RETURN NULL; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=t.finance_id AND platform_role='FINANCE' AND revoked_at IS NULL AND granted_at<=t.reviewed_at FOR SHARE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=t.verifier_id AND platform_role='VERIFIER' AND revoked_at IS NULL AND granted_at<=t.reviewed_at FOR SHARE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=t.ops_id AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL AND granted_at<=t.reviewed_at FOR SHARE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 RETURN jsonb_build_object('offer_scope_id',t.offer_scope_id,'template_id',t.id,'issuer_org_id',t.issuer_org_id,'disclosure_id',t.disclosure_id,'template_sha256',t.template_sha256,'fiscal_policy_review_sha256',t.fiscal_policy_review_sha256,'reviewed_at',t.reviewed_at,'expires_at',t.expires_at,'verifier_id',t.verifier_id,'finance_id',t.finance_id,'ops_id',t.ops_id);
END $$;
REVOKE ALL ON FUNCTION marketplace.read_city_commercial_launch_receipt_template(uuid,text) FROM PUBLIC,anonymous,authenticated;
CREATE OR REPLACE FUNCTION gramsetu_live_launch_runtime.read_release(p_release uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE e jsonb;templates jsonb;
BEGIN
 e:=marketplace.city_commercial_live_launch_gate_evidence(p_release);
 IF e->>'scope_count' IS NULL THEN
  RETURN e||jsonb_build_object('receipt_templates','[]'::jsonb);
 END IF;
 SELECT COALESCE(jsonb_agg(v ORDER BY v->>'offer_scope_id') FILTER(WHERE v IS NOT NULL),'[]'::jsonb)
 INTO templates FROM marketplace.city_commercial_live_launch_offer_scopes b
 CROSS JOIN LATERAL (SELECT marketplace.read_city_commercial_launch_receipt_template(b.offer_scope_id,'live') AS v OFFSET 0) x
 WHERE b.release_id=p_release;
 IF COALESCE((e->>'current')::boolean,false) AND jsonb_array_length(templates)<>(e->>'scope_count')::integer THEN
  RETURN e||jsonb_build_object('current',false,'status','RELEASE_RECEIPT_TEMPLATE_NOT_CURRENT','receipt_templates',templates);
 END IF;
 RETURN e||jsonb_build_object('receipt_templates',templates);
END $$;
REVOKE ALL ON FUNCTION gramsetu_live_launch_runtime.read_release(uuid) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION gramsetu_live_launch_runtime.read_release(uuid) TO gramsetu_live_launch_evidence_runtime;
-- Exact existing canonical predicates, with receipt checks only at LIVE new
-- admission and START. Keep the last accepted order payable at a consumed
-- new-order quota; retain independent VERIFY and historical aftercare.
CREATE OR REPLACE FUNCTION marketplace.city_commercial_live_launch_scope_current(p_scope uuid,p_new boolean,p_quantity integer DEFAULT NULL,p_amount bigint DEFAULT NULL) RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE r marketplace.city_commercial_live_launch_releases; b marketplace.city_commercial_live_launch_offer_scopes; s marketplace.city_commercial_offer_scopes; seller uuid; counter_org uuid; cnt bigint; total numeric;
BEGIN
 IF current_database()~'^gramsetu_stock_test_[0-9a-f]{12}$' OR p_scope IS NULL OR p_new IS NULL THEN RETURN false; END IF;
 SELECT * INTO r FROM marketplace.city_commercial_live_launch_releases WHERE activated_at IS NOT NULL AND revoked_at IS NULL FOR SHARE;
 IF NOT FOUND OR r.database_name<>current_database() OR NOT marketplace.city_commercial_live_launch_metadata_current(r.id) THEN RETURN false; END IF;
 SELECT * INTO b FROM marketplace.city_commercial_live_launch_offer_scopes WHERE release_id=r.id AND offer_scope_id=p_scope FOR SHARE;
 SELECT * INTO s FROM marketplace.city_commercial_offer_scopes WHERE id=p_scope FOR SHARE;
 SELECT organisation_id INTO seller FROM marketplace.seller_listings WHERE id=s.listing_id FOR SHARE;
 SELECT organisation_id INTO counter_org FROM marketplace.organisation_members WHERE id=s.counter_member_id FOR SHARE;
 IF b.release_id IS NULL OR s.id IS NULL OR s.mode<>'live' OR s.revoked_at IS NOT NULL OR s.valid_until<=clock_timestamp() OR NOT s.fulfilment_enabled OR (p_new AND NOT s.sales_enabled) OR (b.seller_organisation_id,b.merchant_scope_id,b.pickup_approval_id,b.pincode,b.category_class) IS DISTINCT FROM(seller,s.merchant_scope_id,s.pickup_approval_id,s.pincode,s.category_class) OR NOT marketplace.lock_commercial_merchant_scope_current(b.merchant_scope_id,seller,'live',p_new) OR NOT EXISTS(SELECT 1 FROM marketplace.commercial_merchant_seller_scopes m WHERE m.id=b.merchant_scope_id AND m.merchant_account_id=r.merchant_account_id) OR EXISTS(SELECT 1 FROM marketplace.organisation_members WHERE organisation_id IN(seller,counter_org) AND user_id IN(r.technical_reviewer_id,r.operations_approver_id) AND membership_status='ACTIVE') THEN RETURN false; END IF;
 IF p_new THEN
 -- Current template required only for new live admission, never historical recovery.
 IF marketplace.read_city_commercial_launch_receipt_template(p_scope,'live') IS NULL THEN RETURN false; END IF;
 IF p_quantity IS NOT NULL AND (p_quantity<1 OR p_quantity>b.max_quantity) THEN RETURN false; END IF;
 IF p_amount IS NOT NULL AND (p_amount<100 OR p_amount>b.max_order_amount_minor) THEN RETURN false; END IF;
 SELECT count(*),coalesce(sum(amount_minor),0) INTO cnt,total FROM marketplace.city_commercial_live_launch_orders WHERE release_id=r.id;
 IF cnt>=r.max_orders OR total>=r.max_total_minor OR (p_amount IS NOT NULL AND total+p_amount>r.max_total_minor) THEN RETURN false; END IF;
 IF (SELECT count(*) FROM marketplace.city_commercial_live_launch_orders WHERE release_id=r.id AND offer_scope_id=p_scope)>=b.max_orders OR (SELECT count(*) FROM marketplace.city_commercial_live_launch_orders lo JOIN marketplace.city_commercial_live_launch_offer_scopes bs ON bs.release_id=lo.release_id AND bs.offer_scope_id=lo.offer_scope_id WHERE lo.release_id=r.id AND bs.pincode=b.pincode AND bs.category_class=b.category_class AND (lo.bound_at AT TIME ZONE 'Asia/Kolkata')::date=(clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::date)>=b.daily_limit THEN RETURN false; END IF;
 END IF;
 RETURN true;
END $$;
CREATE OR REPLACE FUNCTION marketplace.city_commercial_order_payment_eligible(p_order_id uuid) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE c marketplace.city_commercial_checkout_orders;
BEGIN
 IF NOT marketplace.city_commercial_order_fulfilment_eligible(p_order_id) OR NOT EXISTS(SELECT 1 FROM marketplace.orders WHERE id=p_order_id AND order_status='SELLER_ACCEPTED') THEN RETURN false; END IF;
 SELECT * INTO c FROM marketplace.city_commercial_checkout_orders WHERE order_id=p_order_id;
 IF c.mode='live' AND (NOT marketplace.city_commercial_live_launch_order_current(p_order_id) OR marketplace.lock_city_commercial_public_offer_disclosure(c.offer_scope_id) IS NULL OR marketplace.read_city_commercial_launch_receipt_template(c.offer_scope_id,'live') IS NULL) THEN RETURN false; END IF;
 IF NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_offer_scopes s JOIN marketplace.seller_listings l ON l.id=s.listing_id WHERE s.id=c.offer_scope_id AND s.sales_enabled AND l.unit_price*100=s.unit_price_minor AND l.listing_status IN ('PUBLISHED','SOLD_OUT') AND (l.price_valid_from IS NULL OR l.price_valid_from<=clock_timestamp()) AND (l.price_valid_until IS NULL OR l.price_valid_until>clock_timestamp())) THEN RETURN false; END IF;
 RETURN marketplace.lock_commercial_merchant_scope_current(c.merchant_scope_id,c.seller_organisation_id,c.mode,true);
END $$;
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
 IF p_mode='live' AND p_operation='START' THEN v_launch:=EXISTS(SELECT 1 FROM marketplace.city_commercial_live_launch_releases r JOIN marketplace.city_commercial_live_launch_offer_scopes b ON b.release_id=r.id JOIN marketplace.city_commercial_offer_scopes s ON s.id=b.offer_scope_id WHERE r.provider_account_id=p_provider_account_id AND r.activated_at IS NOT NULL AND r.revoked_at IS NULL AND marketplace.city_commercial_live_launch_scope_current(b.offer_scope_id,false,NULL,NULL) AND s.sales_enabled AND marketplace.lock_commercial_merchant_scope_current(b.merchant_scope_id,b.seller_organisation_id,'live',true) AND marketplace.lock_city_commercial_public_offer_disclosure(b.offer_scope_id) IS NOT NULL AND marketplace.read_city_commercial_launch_receipt_template(b.offer_scope_id,'live') IS NOT NULL); IF p_operation='START' THEN v_current:=COALESCE(v_current,false) AND v_launch; END IF; END IF;
 RETURN jsonb_build_object('allowed',COALESCE(v_current,false),'provider','RAZORPAY','mode',p_mode,'accountId',p_provider_account_id,
  'durable',true,'canonicalLedger',true,'merchantVerified',COALESCE(v_current,false),
  'salesEnabled',COALESCE(a.sales_enabled AND v_current AND (p_mode<>'live' OR v_launch),false),'liveLaunchApproved',COALESCE(p_mode='live' AND a.sales_enabled AND v_current AND v_launch,false),
  'liveVerificationApproved',COALESCE(p_mode='live' AND a.verification_enabled AND v_current,false));
END $$;
CREATE OR REPLACE FUNCTION marketplace.commercial_gateway_claim_intent(p_user_id uuid,p_order_id uuid,p_provider_account_id text,p_mode text)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,marketplace
AS $$
DECLARE o marketplace.orders; i marketplace.commercial_payment_intents; a marketplace.commercial_merchant_accounts;
 s marketplace.commercial_merchant_seller_scopes; v_scope uuid; v_mode text; v_minor bigint; v_payment uuid:=gen_random_uuid(); v_receipt text;
BEGIN
 SELECT * INTO STRICT o FROM marketplace.orders WHERE id=p_order_id FOR UPDATE;
 IF NOT EXISTS(SELECT 1 FROM marketplace.customer_profiles c WHERE c.id=o.customer_profile_id AND c.user_id=p_user_id)
 THEN RAISE EXCEPTION 'commercial_order_owner_required' USING ERRCODE='42501'; END IF;
 IF to_regclass('marketplace.city_commercial_checkout_orders') IS NULL THEN RAISE EXCEPTION 'commercial_checkout_not_installed'; END IF;
 SELECT merchant_scope_id,mode,amount_minor INTO STRICT v_scope,v_mode,v_minor
 FROM marketplace.commercial_gateway_order_context(o.id);
 IF v_mode<>p_mode OR v_minor<>o.grand_total*100 OR o.currency<>'INR' OR v_minor<100
 THEN RAISE EXCEPTION 'commercial_order_terms_changed'; END IF;
 SELECT * INTO STRICT s FROM marketplace.commercial_merchant_seller_scopes WHERE id=v_scope FOR SHARE;
 SELECT * INTO STRICT a FROM marketplace.commercial_merchant_accounts WHERE id=s.merchant_account_id FOR SHARE;
 IF a.mode<>p_mode OR a.provider_account_id<>p_provider_account_id
   OR NOT marketplace.lock_commercial_merchant_scope_current(s.id,o.seller_organisation_id,p_mode,true)
 THEN RAISE EXCEPTION 'commercial_merchant_scope_denied' USING ERRCODE='42501'; END IF;
 -- Both first claim and replay of an OPEN provider checkout are START.
 -- LIVE currently admits pickup only; no home/other service entry here.
 IF p_mode='live' AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_checkout_orders c WHERE c.order_id=o.id AND marketplace.read_city_commercial_launch_receipt_template(c.offer_scope_id,'live') IS NOT NULL) THEN
  RAISE EXCEPTION 'commercial_receipt_template_not_current' USING ERRCODE='55000';
 END IF;
 SELECT * INTO i FROM marketplace.commercial_payment_intents WHERE order_id=o.id FOR UPDATE;
 IF FOUND THEN
   IF i.buyer_user_id<>p_user_id OR i.merchant_scope_id<>s.id OR i.merchant_account_id<>a.id
    THEN RAISE EXCEPTION 'commercial_intent_scope_changed'; END IF;
   IF i.state='OPEN' AND (o.order_status<>'PAYMENT_PENDING' OR NOT marketplace.commercial_order_is_current(o.id,false)
    OR NOT EXISTS(SELECT 1 FROM marketplace.payments p WHERE p.id=i.payment_id AND p.payment_status='PENDING')
    OR EXISTS(SELECT 1 FROM marketplace.commercial_capture_journal j WHERE j.payment_id=i.payment_id))
     THEN RAISE EXCEPTION 'commercial_existing_payment_not_open'; END IF;
   RETURN marketplace.commercial_gateway_binding(i.payment_id);
 END IF;
 IF o.order_status<>'SELLER_ACCEPTED' OR NOT marketplace.commercial_order_is_current(o.id,true)
  OR EXISTS(SELECT 1 FROM marketplace.payments p WHERE p.order_id=o.id)
 THEN RAISE EXCEPTION 'commercial_payment_not_eligible' USING ERRCODE='55000'; END IF;
 v_receipt:='gs_'||left(encode(sha256(convert_to(v_payment::text,'UTF8')),'hex'),36);
 INSERT INTO marketplace.payments(id,order_id,payment_provider,amount,currency,payment_status,idempotency_key)
 VALUES(v_payment,o.id,'RAZORPAY',o.grand_total,o.currency,'PENDING','commercial-razorpay:'||o.id);
 INSERT INTO marketplace.commercial_payment_intents(payment_id,order_id,merchant_scope_id,merchant_account_id,buyer_user_id,receipt)
 VALUES(v_payment,o.id,s.id,a.id,p_user_id,v_receipt);
 UPDATE marketplace.orders SET order_status='PAYMENT_PENDING',updated_at=clock_timestamp() WHERE id=o.id AND order_status='SELLER_ACCEPTED';
 INSERT INTO marketplace.order_events(order_id,previous_status,next_status,actor_user_id,event_note)
 VALUES(o.id,'SELLER_ACCEPTED','PAYMENT_PENDING',p_user_id,'COMMERCIAL_PROVIDER_INTENT_CLAIMED');
 RETURN marketplace.commercial_gateway_binding(v_payment) || jsonb_build_object('state','CLAIMED');
END $$;
REVOKE ALL ON FUNCTION marketplace.city_commercial_live_launch_scope_current(uuid,boolean,integer,bigint),marketplace.city_commercial_order_payment_eligible(uuid),marketplace.commercial_gateway_authorize(text,text,text),marketplace.commercial_gateway_claim_intent(uuid,uuid,text,text) FROM PUBLIC,anonymous,authenticated;
COMMIT;
