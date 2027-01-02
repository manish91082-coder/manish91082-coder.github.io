-- Disposable TEST mixed current status + independent exact per-merchant claim.
-- Never a combined charge or new financial ledger. No provider network.
BEGIN;
DO $$BEGIN IF current_database()!~'^gramsetu_stock_test_[a-f0-9]{12}$' OR gramsetu_actor_private.reviewed_actor_wiring() OR gramsetu_ops_private.reviewed_wiring() OR to_regclass('marketplace.home_cod_test_intent_reviews') IS NOT NULL THEN RAISE EXCEPTION 'mixed_payment_disposable_test_only' USING ERRCODE='42501';END IF;END$$;
CREATE ROLE gs_test_mixed_payment NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE SCHEMA gs_mixed_payment_private;CREATE SCHEMA gs_mixed_payment_runtime;
REVOKE ALL ON SCHEMA gs_mixed_payment_private,gs_mixed_payment_runtime FROM PUBLIC,anonymous,authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA gs_mixed_payment_private REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA gs_mixed_payment_runtime REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
CREATE TABLE gs_mixed_payment_private.profile(
 id uuid PRIMARY KEY,actor uuid NOT NULL,session_sha text NOT NULL CHECK(session_sha~'^[a-f0-9]{64}$'),operation text NOT NULL CHECK(operation IN('READ','CLAIM')),
 group_request uuid NOT NULL,order_id uuid,merchant_scope uuid,merchant_account uuid,amount_minor bigint,
 source_sha text NOT NULL CHECK(source_sha='ccbef46f28315c0eec73a9c640e77781ff9c5298'),archive_sha text NOT NULL CHECK(archive_sha='52e4f31ff26a4d84c00378307ee0266de28376d8b2216eabccbee9535fc47ae1'),
 database_name text NOT NULL,reviewer uuid NOT NULL,approver uuid NOT NULL,valid_until bigint NOT NULL,
 transport_key bytea NOT NULL CHECK(octet_length(transport_key)=32),reviewer_key bytea NOT NULL CHECK(octet_length(reviewer_key)=32),approver_key bytea NOT NULL CHECK(octet_length(approver_key)=32),
 reviewer_mac text NOT NULL CHECK(reviewer_mac~'^[a-f0-9]{64}$'),approver_mac text NOT NULL CHECK(approver_mac~'^[a-f0-9]{64}$'),
 CHECK((operation='READ' AND order_id IS NULL AND merchant_scope IS NULL AND merchant_account IS NULL AND amount_minor IS NULL) OR (operation='CLAIM' AND order_id IS NOT NULL AND merchant_scope IS NOT NULL AND merchant_account IS NOT NULL AND amount_minor IS NOT NULL AND amount_minor BETWEEN 100 AND 999999999999)),
 CHECK(actor<>reviewer AND actor<>approver AND reviewer<>approver AND transport_key<>reviewer_key AND transport_key<>approver_key AND reviewer_key<>approver_key)
);
CREATE TABLE gs_mixed_payment_private.revocations(profile_id uuid PRIMARY KEY REFERENCES gs_mixed_payment_private.profile(id));
CREATE TABLE gs_mixed_payment_private.used_nonce(profile_id uuid NOT NULL REFERENCES gs_mixed_payment_private.profile(id),nonce uuid NOT NULL,PRIMARY KEY(profile_id,nonce));
-- Immutable proof of separate line confirmation/claim, not a financial journal.
CREATE TABLE gs_mixed_payment_private.consents(
 order_id uuid PRIMARY KEY REFERENCES marketplace.orders(id),profile_id uuid NOT NULL UNIQUE REFERENCES gs_mixed_payment_private.profile(id),
 actor uuid NOT NULL,group_request uuid NOT NULL,request_id uuid NOT NULL UNIQUE,merchant_scope uuid NOT NULL,merchant_account uuid NOT NULL,
 amount_minor bigint NOT NULL CHECK(amount_minor BETWEEN 100 AND 999999999999),payment_id uuid NOT NULL UNIQUE REFERENCES marketplace.payments(id),
 consent_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
DO $$DECLARE v text;BEGIN FOREACH v IN ARRAY ARRAY['profile','revocations','used_nonce','consents'] LOOP
 EXECUTE format('ALTER TABLE gs_mixed_payment_private.%I ENABLE ROW LEVEL SECURITY',v);
 EXECUTE format('REVOKE ALL ON TABLE gs_mixed_payment_private.%I FROM PUBLIC,anonymous,authenticated,gs_test_mixed_payment',v);
 EXECUTE format('CREATE TRIGGER immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON gs_mixed_payment_private.%I FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite()',v);
 END LOOP;END$$;
CREATE FUNCTION gs_mixed_payment_private.revoke_lock() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$BEGIN PERFORM 1 FROM gs_mixed_payment_private.profile WHERE id=NEW.profile_id FOR UPDATE;RETURN NEW;END$$;
CREATE TRIGGER lock_revoke BEFORE INSERT ON gs_mixed_payment_private.revocations FOR EACH ROW EXECUTE FUNCTION gs_mixed_payment_private.revoke_lock();
-- Current line state; immutable group receipt is not current money authority.
CREATE FUNCTION gs_mixed_payment_private.line_state(p_actor uuid,p_customer uuid,p_order uuid,p_journey text,p_minor bigint,p_fee bigint) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE o marketplace.orders;scope_id uuid;mode text;minor bigint;fee bigint;ms marketplace.commercial_merchant_seller_scopes;account marketplace.commercial_merchant_accounts;
 i marketplace.commercial_payment_intents;pay marketplace.payments;cnt integer;alloc integer;suspense integer;st text:='STATUS_ONLY_REVIEW';v_payable bigint:=0;
BEGIN
 SELECT * INTO o FROM marketplace.orders WHERE id=p_order AND customer_profile_id=p_customer FOR SHARE;
 IF o.id IS NULL OR o.currency<>'INR' OR o.grand_total*100<>p_minor THEN RAISE EXCEPTION 'mixed_payment_order_parity' USING ERRCODE='55000';END IF;
 IF p_journey='PICKUP' THEN
  SELECT q.merchant_scope_id,q.mode,q.amount_minor,(q.reviewed_quote->>'pickup_fee_minor')::bigint INTO scope_id,mode,minor,fee
  FROM marketplace.city_commercial_checkout_orders q WHERE q.order_id=o.id AND q.customer_profile_id=p_customer AND q.seller_organisation_id=o.seller_organisation_id;
 ELSIF p_journey='HOME' THEN
  SELECT q.merchant_scope_id,q.mode,q.amount_minor,(q.reviewed_quote->>'delivery_fee_minor')::bigint INTO scope_id,mode,minor,fee
  FROM marketplace.city_commercial_home_checkout_orders q WHERE q.order_id=o.id AND q.customer_profile_id=p_customer AND q.seller_org_id=o.seller_organisation_id;
 END IF;
 IF scope_id IS NULL OR mode IS DISTINCT FROM 'test' OR minor IS DISTINCT FROM p_minor OR fee IS DISTINCT FROM p_fee THEN RAISE EXCEPTION 'mixed_payment_canonical_line_parity' USING ERRCODE='55000';END IF;
 SELECT * INTO ms FROM marketplace.commercial_merchant_seller_scopes WHERE id=scope_id AND seller_organisation_id=o.seller_organisation_id;
 SELECT ma.* INTO account FROM marketplace.commercial_merchant_accounts ma WHERE ma.id=ms.merchant_account_id AND ma.mode='test';
 IF account.id IS NULL THEN RAISE EXCEPTION 'mixed_payment_merchant_parity' USING ERRCODE='55000';END IF;
 SELECT count(*) INTO cnt FROM marketplace.payments WHERE order_id=o.id;
 SELECT * INTO i FROM marketplace.commercial_payment_intents WHERE order_id=o.id;
 IF cnt=0 AND i.order_id IS NULL THEN
  IF o.order_status='ORDER_CREATED' THEN st:='PENDING_SELLER';
  ELSIF o.order_status='SELLER_REJECTED' AND ((p_journey='HOME' AND EXISTS(SELECT 1 FROM gs_home_decline_private.decisions d WHERE d.order_id=o.id)) OR (p_journey='PICKUP' AND EXISTS(SELECT 1 FROM gramsetu_decline_private.decisions d WHERE d.order_id=o.id))) THEN st:='SELLER_DECLINED';
  ELSIF o.order_status='CANCELLED' THEN st:='CANCELLED';
  ELSIF o.order_status='SELLER_ACCEPTED' AND marketplace.commercial_order_is_current(o.id,true) THEN st:='AWAITING_SEPARATE_CONFIRMATION';v_payable:=p_minor;
  END IF;
 ELSIF cnt=1 AND i.order_id IS NOT NULL AND i.buyer_user_id=p_actor AND i.merchant_scope_id=scope_id AND i.merchant_account_id=account.id THEN
  SELECT * INTO pay FROM marketplace.payments WHERE id=i.payment_id AND order_id=o.id AND payment_provider='RAZORPAY' AND currency='INR' AND amount*100=p_minor;
  IF pay.id IS NOT NULL THEN
   SELECT count(*) FILTER(WHERE j.credit_account='ORDER_FUNDS_PENDING_ALLOCATION' AND j.amount_minor=p_minor AND j.currency='INR' AND j.merchant_account_id=account.id),count(*) FILTER(WHERE j.credit_account='PAYMENT_REVIEW_SUSPENSE') INTO alloc,suspense
    FROM marketplace.commercial_capture_journal j WHERE j.payment_id=pay.id;
   IF pay.payment_status='CAPTURED' AND alloc=1 AND suspense=0 THEN st:='CAPTURED_TEST';
   ELSIF pay.payment_status='PENDING' AND i.state='OPEN' AND alloc=0 AND suspense=0 THEN st:='STATUS_ONLY_PENDING';
   ELSIF pay.payment_status='PENDING' AND i.state IN('CLAIMED','REVIEW') AND alloc=0 AND suspense=0 THEN st:='STATUS_ONLY_UNKNOWN';
   END IF;
  END IF;
 END IF;
 RETURN jsonb_build_object('orderId',o.id,'journey',p_journey,'state',st,'originalMinor',p_minor,'originalFeeMinor',p_fee,'payableMinor',v_payable,'capturedMinor',CASE WHEN st='CAPTURED_TEST' THEN p_minor ELSE 0 END,'newPaymentAllowed',v_payable>0);
END$$;
CREATE FUNCTION gs_mixed_payment_private.group_state(p_actor uuid,p_group uuid) RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE g gs_mixed_atomic_private.groups;c uuid;lines jsonb;p jsonb;h jsonb;pending bigint;declined bigint;cancelled bigint;unresolved bigint;payable bigint;captured bigint;orig bigint;
BEGIN
 SELECT id INTO c FROM marketplace.customer_profiles WHERE user_id=p_actor FOR SHARE;
 IF c IS NULL OR marketplace.lock_city_commercial_buyer_current(c) IS DISTINCT FROM true THEN RAISE EXCEPTION 'mixed_payment_owner_denied' USING ERRCODE='42501';END IF;
 SELECT * INTO g FROM gs_mixed_atomic_private.groups WHERE customer_profile_id=c AND buyer_actor=p_actor AND group_request=p_group FOR SHARE;
 IF NOT FOUND THEN RETURN jsonb_build_object('groupRequest',p_group,'status','NO_MATCH','retryAllowed',false);END IF;
 p:=gs_mixed_payment_private.line_state(p_actor,c,g.pickup_order_id,'PICKUP',g.pickup_minor,g.pickup_fee);h:=gs_mixed_payment_private.line_state(p_actor,c,g.home_order_id,'HOME',g.home_minor,g.home_fee);lines:=jsonb_build_array(p,h);orig:=g.pickup_minor+g.home_minor;
 SELECT coalesce(sum((x->>'originalMinor')::bigint) FILTER(WHERE x->>'state'='PENDING_SELLER'),0),coalesce(sum((x->>'originalMinor')::bigint) FILTER(WHERE x->>'state'='SELLER_DECLINED'),0),coalesce(sum((x->>'originalMinor')::bigint) FILTER(WHERE x->>'state'='CANCELLED'),0),coalesce(sum((x->>'originalMinor')::bigint) FILTER(WHERE x->>'state' LIKE 'STATUS_ONLY_%'),0),sum((x->>'payableMinor')::bigint),sum((x->>'capturedMinor')::bigint)
 INTO pending,declined,cancelled,unresolved,payable,captured FROM jsonb_array_elements(lines) x;
 IF pending+declined+cancelled+unresolved+payable+captured<>orig THEN RAISE EXCEPTION 'mixed_payment_bucket_parity' USING ERRCODE='55000';END IF;
 RETURN jsonb_build_object('groupRequest',g.group_request,'mode','test','currency','INR','status','SEPARATE_LINE_STATUS','originalMinor',orig,'originalFeeMinor',g.pickup_fee+g.home_fee,'pendingSellerMinor',pending,'declinedMinor',declined,'cancelledMinor',cancelled,'unresolvedMinor',unresolved,'payableMinor',payable,'capturedMinor',captured,'aggregateChargeAllowed',false,'lines',lines);
END$$;
CREATE FUNCTION gs_mixed_payment_private.binding(p_id uuid) RETURNS gs_mixed_payment_private.profile LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE p gs_mixed_payment_private.profile;msg text;n bigint:=floor(extract(epoch FROM clock_timestamp()));
BEGIN
 IF session_user<>'gs_test_mixed_payment' OR current_database()!~'^gramsetu_stock_test_[a-f0-9]{12}$' OR gramsetu_actor_private.reviewed_actor_wiring() OR gramsetu_ops_private.reviewed_wiring() OR to_regclass('marketplace.home_cod_test_intent_reviews') IS NOT NULL THEN RAISE EXCEPTION 'mixed_payment_test_closed' USING ERRCODE='42501';END IF;
 SELECT * INTO p FROM gs_mixed_payment_private.profile WHERE id=p_id FOR SHARE;
 IF p.id IS NULL OR p.database_name<>current_database() OR p.valid_until<=n OR p.valid_until>n+900 OR EXISTS(SELECT 1 FROM gs_mixed_payment_private.revocations WHERE profile_id=p.id)
 OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=p.reviewer AND platform_role='VERIFIER' AND revoked_at IS NULL FOR SHARE)
 OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=p.approver AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL FOR SHARE)
 THEN RAISE EXCEPTION 'mixed_payment_profile_denied' USING ERRCODE='42501';END IF;
 msg:=concat_ws('|','GS-MIXED-PAYMENT-PROFILE-v1',p.id,p.actor,p.session_sha,p.operation,p.group_request,coalesce(p.order_id::text,'-'),coalesce(p.merchant_scope::text,'-'),coalesce(p.merchant_account::text,'-'),coalesce(p.amount_minor::text,'-'),p.source_sha,p.archive_sha,p.database_name,p.reviewer,p.approver,p.valid_until,encode(sha256(p.transport_key),'hex'));
 IF encode(gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),p.reviewer_key,'sha256'),'hex') IS DISTINCT FROM p.reviewer_mac OR encode(gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),p.approver_key,'sha256'),'hex') IS DISTINCT FROM p.approver_mac THEN RAISE EXCEPTION 'mixed_payment_independent_review_denied' USING ERRCODE='42501';END IF;
 RETURN p;
END$$;
CREATE FUNCTION gs_mixed_payment_runtime.challenge(p_id uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE p gs_mixed_payment_private.profile:=gs_mixed_payment_private.binding(p_id);
BEGIN RETURN jsonb_build_object('profile',p.id,'actor',p.actor,'session',p.session_sha,'operation',p.operation,'groupRequest',p.group_request,'source',p.source_sha,'archive',p.archive_sha,'database',p.database_name,'xid',pg_current_xact_id()::text,'pid',pg_backend_pid());END$$;
CREATE FUNCTION gs_mixed_payment_runtime.execute(p_id uuid,p_actor uuid,p_session text,p_op text,p_args jsonb,p_nonce uuid,p_expiry bigint,p_mac text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE p gs_mixed_payment_private.profile;n bigint:=floor(extract(epoch FROM clock_timestamp()));h text;msg text;prev text;proj jsonb;line jsonb;g gs_mixed_atomic_private.groups;
 c uuid;req uuid;old_timeout text;ctx record;ms marketplace.commercial_merchant_seller_scopes;a marketplace.commercial_merchant_accounts;result jsonb;pay uuid;
BEGIN
 old_timeout:=current_setting('lock_timeout');PERFORM set_config('lock_timeout','1500ms',true);p:=gs_mixed_payment_private.binding(p_id);
 IF p_actor IS DISTINCT FROM p.actor OR p_session IS DISTINCT FROM p.session_sha OR p_op IS DISTINCT FROM p.operation OR p_nonce IS NULL OR p_expiry IS NULL OR p_expiry<=n OR p_expiry>least(n+20,p.valid_until) OR coalesce(p_mac,'')!~'^[a-f0-9]{64}$' OR jsonb_typeof(p_args) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'mixed_payment_transport_denied' USING ERRCODE='42501';END IF;
 IF octet_length(gramsetu_actor_private.canonical_arg(p_args))>4096 THEN RAISE EXCEPTION 'mixed_payment_body_denied' USING ERRCODE='42501';END IF;
 h:=encode(sha256(convert_to(gramsetu_actor_private.canonical_arg(p_args),'UTF8')),'hex');
 msg:=concat_ws('|','GS-MIXED-PAYMENT-CALL-v1',p.id,p.actor,p.session_sha,p.source_sha,p.archive_sha,p.database_name,pg_current_xact_id()::text,pg_backend_pid(),p_op,h,p_nonce,p_expiry);
 IF gramsetu_actor_crypto.digest(gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),p.transport_key,'sha256'),'sha256') IS DISTINCT FROM gramsetu_actor_crypto.digest(decode(p_mac,'hex'),'sha256') THEN RAISE EXCEPTION 'mixed_payment_mac_denied' USING ERRCODE='42501';END IF;
 INSERT INTO gs_mixed_payment_private.used_nonce VALUES(p.id,p_nonce) ON CONFLICT DO NOTHING;IF NOT FOUND THEN RAISE EXCEPTION 'mixed_payment_nonce_consumed' USING ERRCODE='42501';END IF;
 prev:=current_setting('request.jwt.claim.sub',true);PERFORM set_config('request.jwt.claim.sub',p.actor::text,true);
 IF p_op='READ' THEN
  IF p_args IS DISTINCT FROM jsonb_build_object('groupRequest',p.group_request) THEN RAISE EXCEPTION 'mixed_payment_read_scope_denied' USING ERRCODE='42501';END IF;
  result:=gs_mixed_payment_private.group_state(p.actor,p.group_request);PERFORM set_config('request.jwt.claim.sub',coalesce(prev,''),true);PERFORM set_config('lock_timeout',old_timeout,true);RETURN result;
 END IF;
 IF (SELECT count(*) FROM jsonb_object_keys(p_args))<>5 OR NOT(p_args ?& ARRAY['groupRequest','orderId','requestId','amountMinor','confirmed']) OR p_args->>'groupRequest' IS DISTINCT FROM p.group_request::text
 OR p_args->>'orderId' IS DISTINCT FROM p.order_id::text OR p_args->'amountMinor' IS DISTINCT FROM to_jsonb(p.amount_minor) OR p_args->'confirmed' IS DISTINCT FROM 'true'::jsonb
 OR coalesce(p_args->>'requestId','')!~'^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
 THEN RAISE EXCEPTION 'mixed_payment_separate_confirmation_denied' USING ERRCODE='42501';END IF;
 req:=(p_args->>'requestId')::uuid;
 SELECT id INTO c FROM marketplace.customer_profiles WHERE user_id=p.actor FOR SHARE;
 SELECT * INTO g FROM gs_mixed_atomic_private.groups WHERE customer_profile_id=c AND buyer_actor=p.actor AND group_request=p.group_request FOR SHARE;
 IF g.group_request IS NULL OR p.order_id NOT IN(g.pickup_order_id,g.home_order_id) THEN RAISE EXCEPTION 'mixed_payment_foreign_order_denied' USING ERRCODE='42501';END IF;
 -- Canonical payment routines lock exact order before merchant and intent.
 PERFORM 1 FROM marketplace.orders WHERE id=p.order_id FOR UPDATE NOWAIT;
 IF EXISTS(SELECT 1 FROM gs_mixed_payment_private.consents WHERE order_id=p.order_id)
 OR EXISTS(SELECT 1 FROM marketplace.payments WHERE order_id=p.order_id)
 OR EXISTS(SELECT 1 FROM marketplace.commercial_payment_intents WHERE order_id=p.order_id)
 THEN RAISE EXCEPTION 'mixed_payment_status_only_no_retry' USING ERRCODE='55000';END IF;
 proj:=gs_mixed_payment_private.group_state(p.actor,p.group_request);
 SELECT x INTO line FROM jsonb_array_elements(proj->'lines') x WHERE x->>'orderId'=p.order_id::text;
 IF line->>'state' IS DISTINCT FROM 'AWAITING_SEPARATE_CONFIRMATION' OR (line->>'payableMinor')::bigint IS DISTINCT FROM p.amount_minor THEN RAISE EXCEPTION 'mixed_payment_line_not_payable' USING ERRCODE='55000';END IF;
 SELECT * INTO ctx FROM marketplace.commercial_gateway_order_context(p.order_id);
 SELECT * INTO ms FROM marketplace.commercial_merchant_seller_scopes WHERE id=ctx.merchant_scope_id FOR SHARE;
 SELECT * INTO a FROM marketplace.commercial_merchant_accounts WHERE id=ms.merchant_account_id AND mode='test' FOR SHARE;
 IF a.id IS DISTINCT FROM p.merchant_account OR ms.id IS DISTINCT FROM p.merchant_scope OR ctx.mode IS DISTINCT FROM 'test' OR ctx.amount_minor IS DISTINCT FROM p.amount_minor
 OR EXISTS(SELECT 1 FROM marketplace.organisation_members m WHERE m.user_id IN(p.reviewer,p.approver) AND m.membership_status='ACTIVE' AND m.organisation_id=ms.seller_organisation_id)
 THEN RAISE EXCEPTION 'mixed_payment_merchant_scope_denied' USING ERRCODE='42501';END IF;
 result:=marketplace.commercial_gateway_claim_intent(p.actor,p.order_id,a.provider_account_id,'test');pay:=(result->>'paymentId')::uuid;
 IF result->>'state' IS DISTINCT FROM 'CLAIMED' OR result->>'orderId' IS DISTINCT FROM p.order_id::text OR (result->>'amountMinor')::bigint IS DISTINCT FROM p.amount_minor OR result->>'accountId' IS DISTINCT FROM a.provider_account_id
 THEN RAISE EXCEPTION 'mixed_payment_claim_readback_failed' USING ERRCODE='55000';END IF;
 INSERT INTO gs_mixed_payment_private.consents(order_id,profile_id,actor,group_request,request_id,merchant_scope,merchant_account,amount_minor,payment_id)
 VALUES(p.order_id,p.id,p.actor,p.group_request,req,p.merchant_scope,p.merchant_account,p.amount_minor,pay);
 PERFORM set_config('request.jwt.claim.sub',coalesce(prev,''),true);PERFORM set_config('lock_timeout',old_timeout,true);
 RETURN jsonb_build_object('status','TEST_CLAIM_RECORDED_STATUS_ONLY','orderId',p.order_id,'amountMinor',p.amount_minor,'mode','test','retryAllowed',false,'aggregateChargeAllowed',false);
END$$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA gs_mixed_payment_private,gs_mixed_payment_runtime FROM PUBLIC,anonymous,authenticated;
GRANT USAGE ON SCHEMA gs_mixed_payment_runtime TO gs_test_mixed_payment;
GRANT EXECUTE ON FUNCTION gs_mixed_payment_runtime.challenge(uuid),gs_mixed_payment_runtime.execute(uuid,uuid,text,text,jsonb,uuid,bigint,text) TO gs_test_mixed_payment;
COMMIT;
