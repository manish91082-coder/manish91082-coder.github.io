-- Private disposable TEST only, exact two-lane reservation. One statement;
-- no provider, payment/settlement, live or production capability.
BEGIN;
DO $$ BEGIN IF current_database()!~'^gramsetu_stock_test_[a-f0-9]{12}$' OR gramsetu_actor_private.reviewed_actor_wiring() OR gramsetu_ops_private.reviewed_wiring() THEN RAISE EXCEPTION 'mixed_test_closed_disposable_only' USING ERRCODE='42501'; END IF; END $$;
CREATE ROLE gs_test_mixed_checkout NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE SCHEMA gs_mixed_atomic_private;
CREATE SCHEMA gs_mixed_atomic_runtime;
REVOKE ALL ON SCHEMA gs_mixed_atomic_private,gs_mixed_atomic_runtime FROM PUBLIC,anonymous,authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA gs_mixed_atomic_private REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA gs_mixed_atomic_runtime REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
CREATE TABLE gs_mixed_atomic_private.profile(
 id uuid PRIMARY KEY, actor uuid NOT NULL, session_sha text NOT NULL CHECK(session_sha~'^[a-f0-9]{64}$'),
 operation text NOT NULL CHECK(operation IN ('SUBMIT','READ')), group_request uuid NOT NULL,
 pickup_batch_request uuid NOT NULL, pickup_scope uuid NOT NULL, pickup_slot uuid NOT NULL,
 home_scope uuid NOT NULL, home_slot uuid NOT NULL, home_contract uuid NOT NULL, home_address uuid NOT NULL,
 consent_sha text NOT NULL CHECK(consent_sha~'^[a-f0-9]{64}$'),
 source_sha text NOT NULL CHECK(source_sha='ccbef46f28315c0eec73a9c640e77781ff9c5298'),
 archive_sha text NOT NULL CHECK(archive_sha='52e4f31ff26a4d84c00378307ee0266de28376d8b2216eabccbee9535fc47ae1'),
 manifest_sha text NOT NULL CHECK(manifest_sha='30d559e0a9fb780142e922dd046021737f5f72f54ee3e9431f6f665702d52915'),
 origin text NOT NULL CHECK(origin='https://gs-mixed-atomic.invalid'),database_name text NOT NULL,
 reviewer uuid NOT NULL,approver uuid NOT NULL,valid_until bigint NOT NULL,
 transport_key bytea NOT NULL CHECK(octet_length(transport_key)=32),reviewer_key bytea NOT NULL CHECK(octet_length(reviewer_key)=32),approver_key bytea NOT NULL CHECK(octet_length(approver_key)=32),
 reviewer_mac text NOT NULL CHECK(reviewer_mac~'^[a-f0-9]{64}$'),approver_mac text NOT NULL CHECK(approver_mac~'^[a-f0-9]{64}$'),
 CHECK(group_request<>pickup_batch_request AND actor<>reviewer AND actor<>approver AND reviewer<>approver AND transport_key<>reviewer_key AND transport_key<>approver_key AND reviewer_key<>approver_key)
);
CREATE TABLE gs_mixed_atomic_private.revocations(profile_id uuid PRIMARY KEY REFERENCES gs_mixed_atomic_private.profile(id));
CREATE TABLE gs_mixed_atomic_private.used_nonce(profile_id uuid NOT NULL REFERENCES gs_mixed_atomic_private.profile(id),nonce uuid NOT NULL,PRIMARY KEY(profile_id,nonce));
CREATE TABLE gs_mixed_atomic_private.groups(
 group_request uuid NOT NULL, customer_profile_id uuid NOT NULL REFERENCES marketplace.customer_profiles(id), buyer_actor uuid NOT NULL,
 submit_profile uuid NOT NULL UNIQUE REFERENCES gs_mixed_atomic_private.profile(id),consent_sha text NOT NULL,
 pickup_batch_id uuid NOT NULL UNIQUE REFERENCES marketplace.city_commercial_pickup_batches(id),
 pickup_order_id uuid NOT NULL UNIQUE REFERENCES marketplace.city_commercial_checkout_orders(order_id),
 home_order_id uuid NOT NULL UNIQUE REFERENCES marketplace.city_commercial_home_checkout_orders(order_id),
 pickup_minor bigint NOT NULL CHECK(pickup_minor BETWEEN 100 AND 999999999999),home_minor bigint NOT NULL CHECK(home_minor BETWEEN 100 AND 999999999999),
 pickup_fee bigint NOT NULL CHECK(pickup_fee BETWEEN 0 AND pickup_minor),home_fee bigint NOT NULL CHECK(home_fee BETWEEN 0 AND home_minor),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(customer_profile_id,group_request),CHECK(pickup_order_id<>home_order_id)
);
DO $$ DECLARE v text;BEGIN FOREACH v IN ARRAY ARRAY['profile','revocations','used_nonce','groups'] LOOP
 EXECUTE format('ALTER TABLE gs_mixed_atomic_private.%I ENABLE ROW LEVEL SECURITY',v);
 EXECUTE format('REVOKE ALL ON TABLE gs_mixed_atomic_private.%I FROM PUBLIC,anonymous,authenticated,gs_test_mixed_checkout',v);
 EXECUTE format('CREATE TRIGGER immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON gs_mixed_atomic_private.%I FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite()',v);
 END LOOP;END $$;
CREATE FUNCTION gs_mixed_atomic_private.lock_revoke() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$BEGIN PERFORM 1 FROM gs_mixed_atomic_private.profile WHERE id=NEW.profile_id FOR UPDATE;RETURN NEW;END$$;
CREATE TRIGGER lock_revoke BEFORE INSERT ON gs_mixed_atomic_private.revocations FOR EACH ROW EXECUTE FUNCTION gs_mixed_atomic_private.lock_revoke();
CREATE FUNCTION gs_mixed_atomic_private.binding(p_id uuid) RETURNS gs_mixed_atomic_private.profile LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE p gs_mixed_atomic_private.profile;msg text;n bigint:=floor(extract(epoch FROM clock_timestamp()));
BEGIN
 IF session_user<>'gs_test_mixed_checkout' OR current_database()!~'^gramsetu_stock_test_[a-f0-9]{12}$' OR gramsetu_actor_private.reviewed_actor_wiring() OR gramsetu_ops_private.reviewed_wiring() THEN RAISE EXCEPTION 'mixed_test_lane_closed' USING ERRCODE='42501';END IF;
 SELECT * INTO p FROM gs_mixed_atomic_private.profile WHERE id=p_id FOR SHARE;
 IF p.id IS NULL OR p.database_name<>current_database() OR p.valid_until<=n OR p.valid_until>n+900 OR EXISTS(SELECT 1 FROM gs_mixed_atomic_private.revocations WHERE profile_id=p.id)
 THEN RAISE EXCEPTION 'mixed_test_profile_denied' USING ERRCODE='42501';END IF;
 IF NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=p.reviewer AND platform_role='VERIFIER' AND revoked_at IS NULL FOR SHARE)
 OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=p.approver AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL FOR SHARE)
 THEN RAISE EXCEPTION 'mixed_test_review_roles_denied' USING ERRCODE='42501';END IF;
 msg:=concat_ws('|','GS-MIXED-ATOMIC-PROFILE-v1',p.id,p.actor,p.session_sha,p.operation,p.group_request,p.pickup_batch_request,p.pickup_scope,p.pickup_slot,p.home_scope,p.home_slot,p.home_contract,p.home_address,p.consent_sha,p.source_sha,p.archive_sha,p.manifest_sha,p.origin,p.database_name,p.reviewer,p.approver,p.valid_until,encode(sha256(p.transport_key),'hex'));
 IF encode(gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),p.reviewer_key,'sha256'),'hex') IS DISTINCT FROM p.reviewer_mac
 OR encode(gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),p.approver_key,'sha256'),'hex') IS DISTINCT FROM p.approver_mac
 THEN RAISE EXCEPTION 'mixed_test_independent_approval_denied' USING ERRCODE='42501';END IF;
 RETURN p;
END$$;
-- Receipts are immutable creation facts, not current status or payment proof.
CREATE FUNCTION gs_mixed_atomic_private.receipt(p gs_mixed_atomic_private.profile,p_customer uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT jsonb_build_object('groupRequest',g.group_request,'mode','test','currency','INR','status','TWO_CANONICAL_ORDERS_RECORDED','paymentInitiated',false,'separatePaymentsRequired',true,
  'pickupOrderId',g.pickup_order_id,'homeOrderId',g.home_order_id,'pickupMinor',g.pickup_minor,'homeMinor',g.home_minor,
  'pickupFeeMinor',g.pickup_fee,'homeFeeMinor',g.home_fee,'totalMinor',g.pickup_minor+g.home_minor)
 FROM gs_mixed_atomic_private.groups g
 JOIN marketplace.city_commercial_pickup_batches pb ON pb.id=g.pickup_batch_id AND pb.request_id=p.pickup_batch_request AND pb.customer_profile_id=p_customer AND pb.mode='test'
 JOIN marketplace.city_commercial_checkout_orders pc ON pc.order_id=g.pickup_order_id AND pc.offer_scope_id=p.pickup_scope AND pc.pickup_slot_id=p.pickup_slot AND pc.customer_profile_id=p_customer AND pc.mode='test'
 JOIN marketplace.city_commercial_home_checkout_orders hc ON hc.order_id=g.home_order_id AND hc.home_scope_id=p.home_scope AND hc.slot_id=p.home_slot AND hc.contract_id=p.home_contract AND hc.address_review_id=p.home_address AND hc.customer_profile_id=p_customer AND hc.mode='test'
 WHERE g.customer_profile_id=p_customer AND g.group_request=p.group_request AND g.buyer_actor=p.actor AND g.consent_sha=p.consent_sha
$$;
CREATE FUNCTION gs_mixed_atomic_runtime.challenge(p_id uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE p gs_mixed_atomic_private.profile:=gs_mixed_atomic_private.binding(p_id);
BEGIN RETURN jsonb_build_object('profile',p.id,'actor',p.actor,'session',p.session_sha,'operation',p.operation,'source',p.source_sha,'archive',p.archive_sha,'manifest',p.manifest_sha,'origin',p.origin,'database',p.database_name,'group',p.group_request,'xid',pg_current_xact_id()::text,'pid',pg_backend_pid());END$$;
CREATE FUNCTION gs_mixed_atomic_runtime.execute(p_id uuid,p_actor uuid,p_session text,p_op text,p_args jsonb,p_nonce uuid,p_expiry bigint,p_mac text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE p gs_mixed_atomic_private.profile; n bigint:=floor(extract(epoch FROM clock_timestamp())); h text;msg text;prev text;old_timeout text;
 customer uuid; existing jsonb; pa jsonb; ha jsonb; pq jsonb; hq jsonb; pb jsonb;
 pickup_req uuid;home_req uuid;pickup_id uuid;home_id uuid;batch_id uuid;pickup_lot_id uuid;home_lot_id uuid;lot_lock uuid;lot_count integer;
 s record;hs record;pc marketplace.city_commercial_checkout_orders;hc marketplace.city_commercial_home_checkout_orders;
BEGIN
 old_timeout:=current_setting('lock_timeout');PERFORM set_config('lock_timeout','1500ms',true);
 p:=gs_mixed_atomic_private.binding(p_id);
 IF p_actor IS DISTINCT FROM p.actor OR p_session IS DISTINCT FROM p.session_sha OR p_op IS DISTINCT FROM p.operation OR p_nonce IS NULL OR p_expiry IS NULL OR p_expiry<=n OR p_expiry>least(n+20,p.valid_until)
 OR coalesce(p_mac,'')!~'^[a-f0-9]{64}$' OR jsonb_typeof(p_args) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'mixed_test_transport_denied' USING ERRCODE='42501';END IF;
 IF octet_length(gramsetu_actor_private.canonical_arg(p_args))>32768 THEN RAISE EXCEPTION 'mixed_test_arg_budget' USING ERRCODE='42501';END IF;
 h:=encode(sha256(convert_to(gramsetu_actor_private.canonical_arg(p_args),'UTF8')),'hex');
 msg:=concat_ws('|','GS-MIXED-ATOMIC-CALL-v1',p.id,p.actor,p.session_sha,p.source_sha,p.archive_sha,p.manifest_sha,p.origin,p.database_name,pg_current_xact_id()::text,pg_backend_pid(),p_op,h,p_nonce,p_expiry);
 IF gramsetu_actor_crypto.digest(gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),p.transport_key,'sha256'),'sha256') IS DISTINCT FROM gramsetu_actor_crypto.digest(decode(p_mac,'hex'),'sha256')
 THEN RAISE EXCEPTION 'mixed_test_mac_denied' USING ERRCODE='42501';END IF;
 INSERT INTO gs_mixed_atomic_private.used_nonce VALUES(p.id,p_nonce) ON CONFLICT DO NOTHING;IF NOT FOUND THEN RAISE EXCEPTION 'mixed_test_nonce_consumed' USING ERRCODE='42501';END IF;
 prev:=current_setting('request.jwt.claim.sub',true);PERFORM set_config('request.jwt.claim.sub',p.actor::text,true);
 SELECT id INTO customer FROM marketplace.customer_profiles WHERE user_id=p.actor FOR UPDATE NOWAIT;
 IF customer IS NULL OR marketplace.lock_city_commercial_buyer_current(customer) IS DISTINCT FROM true THEN RAISE EXCEPTION 'mixed_test_current_buyer_denied' USING ERRCODE='42501';END IF;
 IF p_op='READ' THEN
  IF p_args IS DISTINCT FROM jsonb_build_object('groupRequest',p.group_request) THEN RAISE EXCEPTION 'mixed_test_read_scope_denied' USING ERRCODE='42501';END IF;
  existing:=gs_mixed_atomic_private.receipt(p,customer);
  PERFORM set_config('request.jwt.claim.sub',coalesce(prev,''),true);PERFORM set_config('lock_timeout',old_timeout,true);
  RETURN coalesce(existing,jsonb_build_object('groupRequest',p.group_request,'status','NO_MATCH','retryAllowed',false));
 END IF;
 IF p_op<>'SUBMIT' OR h IS DISTINCT FROM p.consent_sha OR NOT (p_args ?& ARRAY['groupRequest','pickupBatchRequest','pickup','home','confirmed']) OR (SELECT count(*) FROM jsonb_object_keys(p_args))<>5
 OR p_args->>'groupRequest' IS DISTINCT FROM p.group_request::text OR p_args->>'pickupBatchRequest' IS DISTINCT FROM p.pickup_batch_request::text OR p_args->'confirmed' IS DISTINCT FROM 'true'::jsonb
 THEN RAISE EXCEPTION 'mixed_test_exact_consent_denied' USING ERRCODE='42501';END IF;
 existing:=gs_mixed_atomic_private.receipt(p,customer);
 IF existing IS NOT NULL THEN PERFORM set_config('request.jwt.claim.sub',coalesce(prev,''),true);PERFORM set_config('lock_timeout',old_timeout,true);RETURN existing;END IF;
 IF EXISTS(SELECT 1 FROM gs_mixed_atomic_private.groups g WHERE g.customer_profile_id=customer AND g.group_request=p.group_request)
 THEN RAISE EXCEPTION 'mixed_test_conflicting_group' USING ERRCODE='22023';END IF;
 pa:=p_args->'pickup';ha:=p_args->'home';
 IF jsonb_typeof(pa) IS DISTINCT FROM 'object' OR jsonb_typeof(ha) IS DISTINCT FROM 'object'
 OR (SELECT count(*) FROM jsonb_object_keys(pa))<>7 OR NOT (pa ?& ARRAY['request_id','offer_scope_id','pickup_slot_id','quantity','reviewed_quote','proof_sha256','confirmed'])
 OR (SELECT count(*) FROM jsonb_object_keys(ha))<>9 OR NOT (ha ?& ARRAY['request_id','scope_id','slot_id','contract_id','address_review_id','quantity','reviewed_quote','proof_sha256','confirmed'])
 THEN RAISE EXCEPTION 'mixed_test_entry_shape' USING ERRCODE='22023'; END IF;
 IF pa->>'offer_scope_id' IS DISTINCT FROM p.pickup_scope::text OR pa->>'pickup_slot_id' IS DISTINCT FROM p.pickup_slot::text
 OR ha->>'scope_id' IS DISTINCT FROM p.home_scope::text OR ha->>'slot_id' IS DISTINCT FROM p.home_slot::text
 OR ha->>'contract_id' IS DISTINCT FROM p.home_contract::text OR ha->>'address_review_id' IS DISTINCT FROM p.home_address::text
 OR pa->'quantity' IS DISTINCT FROM '1'::jsonb OR ha->'quantity' IS DISTINCT FROM '1'::jsonb
 OR pa->'confirmed' IS DISTINCT FROM 'true'::jsonb OR ha->'confirmed' IS DISTINCT FROM 'true'::jsonb
 OR coalesce(pa->>'request_id','')!~'^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' OR coalesce(ha->>'request_id','')!~'^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
 OR coalesce(pa->>'proof_sha256','')!~'^[a-f0-9]{64}$' OR coalesce(ha->>'proof_sha256','')!~'^[a-f0-9]{64}$' OR pa->>'proof_sha256'=ha->>'proof_sha256'
 OR jsonb_typeof(pa->'reviewed_quote') IS DISTINCT FROM 'object' OR jsonb_typeof(ha->'reviewed_quote') IS DISTINCT FROM 'object'
 THEN RAISE EXCEPTION 'mixed_test_per_lane_consent_denied' USING ERRCODE='42501';END IF;
 pickup_req:=(pa->>'request_id')::uuid;home_req:=(ha->>'request_id')::uuid;
 IF pickup_req=home_req OR pickup_req IN(p.group_request,p.pickup_batch_request) OR home_req IN(p.group_request,p.pickup_batch_request)
 OR EXISTS(SELECT 1 FROM marketplace.city_commercial_pickup_batches b WHERE b.customer_profile_id=customer AND b.request_id=p.pickup_batch_request)
 OR EXISTS(SELECT 1 FROM marketplace.city_commercial_checkout_orders x WHERE x.customer_profile_id=customer AND x.request_id IN(pickup_req,home_req))
 OR EXISTS(SELECT 1 FROM marketplace.city_commercial_home_checkout_orders x WHERE x.customer_profile_id=customer AND x.request_id IN(pickup_req,home_req))
 THEN RAISE EXCEPTION 'mixed_test_duplicate_entry' USING ERRCODE='22023';END IF;
 SELECT o.mode,l.organisation_id,l.product_sku_id,a.pickup_location_id INTO s FROM marketplace.city_commercial_offer_scopes o
 JOIN marketplace.seller_listings l ON l.id=o.listing_id JOIN marketplace.partner_pickup_site_approvals a ON a.id=o.pickup_approval_id WHERE o.id=p.pickup_scope FOR SHARE OF o,l,a NOWAIT;
 SELECT h.mode,o.mode AS source_mode,l.organisation_id,l.product_sku_id,h.inventory_lot_id,lot.inventory_location_id,c.delivery_org_id,c.merchant_scope_id
 INTO hs FROM marketplace.city_commercial_home_quote_scopes h JOIN marketplace.city_commercial_offer_scopes o ON o.id=h.source_offer_scope_id
 JOIN marketplace.seller_listings l ON l.id=o.listing_id JOIN marketplace.inventory_lots lot ON lot.id=h.inventory_lot_id
 JOIN marketplace.city_commercial_home_contracts c ON c.home_scope_id=h.id AND c.slot_id=p.home_slot AND c.id=p.home_contract
 WHERE h.id=p.home_scope FOR SHARE OF h,o,l,c NOWAIT;
 IF s.mode IS DISTINCT FROM 'test' OR hs.mode IS DISTINCT FROM 'test' OR hs.source_mode IS DISTINCT FROM 'test'
 OR s.organisation_id IS NOT DISTINCT FROM hs.organisation_id
 OR marketplace.city_commercial_home_contract_is_current(p.home_contract,true) IS DISTINCT FROM true
 OR EXISTS(SELECT 1 FROM marketplace.organisation_members m WHERE m.user_id IN(p.reviewer,p.approver) AND m.membership_status='ACTIVE' AND m.organisation_id IN(s.organisation_id,hs.organisation_id,hs.delivery_org_id))
 THEN RAISE EXCEPTION 'mixed_test_distinct_scope_required' USING ERRCODE='42501';END IF;
 -- Existing pickup batch and HOME callers lock their own slot before stock.
 -- This deliberately one-line-per-mode lane locks both exact slots first, then
 -- both distinct physical lots in deterministic UUID order. Never wait blindly.
 PERFORM 1 FROM marketplace.assisted_pickup_slots WHERE id=p.pickup_slot FOR UPDATE NOWAIT;
 IF NOT FOUND THEN RAISE EXCEPTION 'mixed_test_pickup_slot_missing' USING ERRCODE='55000';END IF;
 PERFORM 1 FROM marketplace.fulfilment_slot_capacity WHERE id=p.home_slot FOR UPDATE NOWAIT;
 IF NOT FOUND THEN RAISE EXCEPTION 'mixed_test_home_slot_missing' USING ERRCODE='55000';END IF;
 SELECT count(*),min(lot.id::text)::uuid INTO lot_count,pickup_lot_id FROM marketplace.inventory_lots lot
 JOIN marketplace.fulfilment_handling_policies hp ON hp.product_sku_id=lot.product_sku_id
 WHERE lot.organisation_id=s.organisation_id AND lot.product_sku_id=s.product_sku_id AND lot.inventory_location_id=s.pickup_location_id AND lot.lot_status='AVAILABLE'
 AND lot.quantity_available>=1 AND lot.quantity_available<>'NaN'::numeric AND marketplace.city_commercial_lot_is_current(lot.id,p.pickup_scope,1)
 AND hp.verification_status='VERIFIED' AND hp.handling_class='AMBIENT' AND (NOT hp.requires_lot_expiry OR lot.expires_on IS NOT NULL)
 AND (lot.expires_on IS NULL OR lot.expires_on>((clock_timestamp()+interval '30 minutes') AT TIME ZONE 'Asia/Kolkata')::date);
 home_lot_id:=hs.inventory_lot_id;
 IF lot_count<>1 OR pickup_lot_id IS NULL OR home_lot_id IS NULL OR pickup_lot_id=home_lot_id
 THEN RAISE EXCEPTION 'mixed_test_one_exact_distinct_lot_required' USING ERRCODE='55000';END IF;
 FOR lot_lock IN SELECT id FROM marketplace.inventory_lots WHERE id IN(pickup_lot_id,home_lot_id) ORDER BY id FOR UPDATE NOWAIT LOOP NULL;END LOOP;
 pq:=marketplace.read_my_city_commercial_pickup_quote(p.pickup_scope,p.pickup_slot,1);
 hq:=marketplace.read_my_city_commercial_home_quote(p.home_scope,p.home_slot,p.home_address,1);
 IF pq IS DISTINCT FROM pa->'reviewed_quote' OR hq-'review_until' IS DISTINCT FROM (ha->'reviewed_quote')-'review_until'
 OR (ha->'reviewed_quote'->>'review_until')::timestamptz IS NULL
 OR (ha->'reviewed_quote'->>'review_until')::timestamptz<=clock_timestamp()+interval '1 minute'
 OR (ha->'reviewed_quote'->>'review_until')::timestamptz>(hq->>'review_until')::timestamptz
 THEN RAISE EXCEPTION 'mixed_test_stale_quote' USING ERRCODE='55000';END IF;
 -- These are function calls in ONE PostgreSQL statement, not sequential HTTP
 -- callbacks. No exception handler: any failure (including second HOME line)
 -- aborts the entire operation and all prior canonical reservations.
 pb:=marketplace.submit_my_city_commercial_pickup_batch(p.pickup_batch_request,jsonb_build_array(pa-'confirmed'),true);
 batch_id:=(pb->>'batch_id')::uuid;pickup_id:=(pb->'orders'->0->>'order_id')::uuid;
 IF pb->>'mode' IS DISTINCT FROM 'test' OR pb->>'payment_model' IS DISTINCT FROM 'SEPARATE_CANONICAL_ORDER_PAYMENTS' OR (pb->>'order_count')::integer IS DISTINCT FROM 1
 OR pb->>'batch_request_id' IS DISTINCT FROM p.pickup_batch_request::text OR pickup_id IS NULL OR batch_id IS NULL THEN RAISE EXCEPTION 'mixed_test_pickup_readback_failed' USING ERRCODE='55000';END IF;
 home_id:=marketplace.submit_my_city_commercial_home_checkout(home_req,p.home_contract,p.home_address,1,ha->'reviewed_quote',ha->>'proof_sha256',true);
 SELECT * INTO pc FROM marketplace.city_commercial_checkout_orders WHERE order_id=pickup_id AND customer_profile_id=customer AND request_id=pickup_req AND offer_scope_id=p.pickup_scope AND pickup_slot_id=p.pickup_slot AND mode='test';
 SELECT * INTO hc FROM marketplace.city_commercial_home_checkout_orders WHERE order_id=home_id AND customer_profile_id=customer AND request_id=home_req AND home_scope_id=p.home_scope AND slot_id=p.home_slot AND contract_id=p.home_contract AND address_review_id=p.home_address AND mode='test';
 IF pc.order_id IS NULL OR hc.order_id IS NULL OR pc.order_id=hc.order_id
 OR pc.reviewed_quote IS DISTINCT FROM pa->'reviewed_quote' OR hc.reviewed_quote IS DISTINCT FROM ha->'reviewed_quote'
 OR pc.amount_minor IS DISTINCT FROM (pq->>'total_minor')::bigint OR hc.amount_minor IS DISTINCT FROM (hq->>'total_minor')::bigint
 OR NOT EXISTS(SELECT 1 FROM marketplace.stock_reservations r WHERE r.id=pc.stock_reservation_id AND r.inventory_lot_id=pickup_lot_id AND r.released_at IS NULL AND r.consumed_at IS NULL)
 OR NOT EXISTS(SELECT 1 FROM marketplace.stock_reservations r WHERE r.id=hc.stock_reservation_id AND r.inventory_lot_id=home_lot_id AND r.released_at IS NULL AND r.consumed_at IS NULL)
 OR EXISTS(SELECT 1 FROM marketplace.orders o WHERE o.id IN(pickup_id,home_id) AND o.order_status<>'ORDER_CREATED')
 OR EXISTS(SELECT 1 FROM marketplace.payments WHERE order_id IN(pickup_id,home_id))
 THEN RAISE EXCEPTION 'mixed_test_canonical_readback_failed' USING ERRCODE='55000';END IF;
 INSERT INTO gs_mixed_atomic_private.groups(group_request,customer_profile_id,buyer_actor,submit_profile,consent_sha,pickup_batch_id,pickup_order_id,home_order_id,pickup_minor,home_minor,pickup_fee,home_fee)
 VALUES(p.group_request,customer,p.actor,p.id,p.consent_sha,batch_id,pickup_id,home_id,pc.amount_minor,hc.amount_minor,(pq->>'pickup_fee_minor')::bigint,(hq->>'delivery_fee_minor')::bigint);
 existing:=gs_mixed_atomic_private.receipt(p,customer);IF existing IS NULL THEN RAISE EXCEPTION 'mixed_test_group_readback_failed' USING ERRCODE='55000';END IF;
 PERFORM set_config('request.jwt.claim.sub',coalesce(prev,''),true);PERFORM set_config('lock_timeout',old_timeout,true);
 RETURN existing;
END$$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA gs_mixed_atomic_private,gs_mixed_atomic_runtime FROM PUBLIC,anonymous,authenticated;
GRANT USAGE ON SCHEMA gs_mixed_atomic_runtime TO gs_test_mixed_checkout;
GRANT EXECUTE ON FUNCTION gs_mixed_atomic_runtime.challenge(uuid),gs_mixed_atomic_runtime.execute(uuid,uuid,text,text,jsonb,uuid,bigint,text) TO gs_test_mixed_checkout;
COMMIT;
