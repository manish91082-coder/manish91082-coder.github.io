-- Disposable-only HOME seller refusal, never buyer cancellation or live.
BEGIN;
DO $$ BEGIN IF current_database()!~'^gramsetu_stock_test_[a-f0-9]{12}$' OR gramsetu_actor_private.reviewed_actor_wiring() OR gramsetu_ops_private.reviewed_wiring() OR to_regclass('marketplace.home_cod_test_intent_reviews') IS NOT NULL THEN RAISE EXCEPTION 'home_decline_disposable_online_only' USING ERRCODE='42501';END IF;END$$;
CREATE ROLE gs_test_home_seller_decline NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE SCHEMA gs_home_decline_private;CREATE SCHEMA gs_home_decline_runtime;
REVOKE ALL ON SCHEMA gs_home_decline_private,gs_home_decline_runtime FROM PUBLIC,anonymous,authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA gs_home_decline_private REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA gs_home_decline_runtime REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
CREATE TABLE gs_home_decline_private.profile(
 id uuid PRIMARY KEY,actor uuid NOT NULL,session_sha text NOT NULL CHECK(session_sha~'^[a-f0-9]{64}$'),operation text NOT NULL CHECK(operation IN('DECLINE','READ')),
 order_id uuid NOT NULL REFERENCES marketplace.city_commercial_home_checkout_orders(order_id),seller_id uuid NOT NULL,
 member_id uuid,hold_id uuid NOT NULL,slot_id uuid NOT NULL,lot_id uuid NOT NULL,
 source_sha text NOT NULL CHECK(source_sha='ccbef46f28315c0eec73a9c640e77781ff9c5298'),
 archive_sha text NOT NULL CHECK(archive_sha='52e4f31ff26a4d84c00378307ee0266de28376d8b2216eabccbee9535fc47ae1'),
 database_name text NOT NULL,reviewer uuid NOT NULL,approver uuid NOT NULL,valid_until bigint NOT NULL,
 transport_key bytea NOT NULL CHECK(octet_length(transport_key)=32),reviewer_key bytea NOT NULL CHECK(octet_length(reviewer_key)=32),approver_key bytea NOT NULL CHECK(octet_length(approver_key)=32),
 reviewer_mac text NOT NULL CHECK(reviewer_mac~'^[a-f0-9]{64}$'),approver_mac text NOT NULL CHECK(approver_mac~'^[a-f0-9]{64}$'),
 CHECK((operation='DECLINE')=(member_id IS NOT NULL)),CHECK(actor<>reviewer AND actor<>approver AND reviewer<>approver AND transport_key<>reviewer_key AND transport_key<>approver_key AND reviewer_key<>approver_key)
);
CREATE TABLE gs_home_decline_private.revocations(profile_id uuid PRIMARY KEY REFERENCES gs_home_decline_private.profile(id));
CREATE TABLE gs_home_decline_private.used_nonce(profile_id uuid NOT NULL REFERENCES gs_home_decline_private.profile(id),nonce uuid NOT NULL,PRIMARY KEY(profile_id,nonce));
CREATE TABLE gs_home_decline_private.decisions(
 order_id uuid PRIMARY KEY REFERENCES marketplace.city_commercial_home_checkout_orders(order_id),profile_id uuid NOT NULL UNIQUE REFERENCES gs_home_decline_private.profile(id),
 actor_user_id uuid NOT NULL,request_id uuid NOT NULL UNIQUE,reason_code text NOT NULL CHECK(reason_code IN('STOCK_UNAVAILABLE','UNABLE_TO_FULFILL')),
 seller_id uuid NOT NULL,hold_id uuid NOT NULL UNIQUE,slot_id uuid NOT NULL,lot_id uuid NOT NULL,quantity integer NOT NULL CHECK(quantity BETWEEN 1 AND 100),decided_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
DO $$ DECLARE v text;BEGIN FOREACH v IN ARRAY ARRAY['profile','revocations','used_nonce','decisions'] LOOP
 EXECUTE format('ALTER TABLE gs_home_decline_private.%I ENABLE ROW LEVEL SECURITY',v);
 EXECUTE format('REVOKE ALL ON TABLE gs_home_decline_private.%I FROM PUBLIC,anonymous,authenticated,gs_test_home_seller_decline',v);
 EXECUTE format('CREATE TRIGGER immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON gs_home_decline_private.%I FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite()',v);
 END LOOP;END $$;
CREATE FUNCTION gs_home_decline_private.revoke_lock() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$BEGIN PERFORM 1 FROM gs_home_decline_private.profile WHERE id=NEW.profile_id FOR UPDATE;RETURN NEW;END$$;
CREATE TRIGGER lock_revoke BEFORE INSERT ON gs_home_decline_private.revocations FOR EACH ROW EXECUTE FUNCTION gs_home_decline_private.revoke_lock();
-- This is called ONLY by the exact disposable trigger derivative. It cannot
-- authorize consumption, unrelated stock/slot, accepted/paid order or a live mode.
CREATE FUNCTION gs_home_decline_private.valid_decision(p_order uuid,p_hold uuid,p_slot uuid,p_release boolean) RETURNS boolean
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT current_database()~'^gramsetu_stock_test_[a-f0-9]{12}$'
 AND to_regclass('marketplace.home_cod_test_intent_reviews') IS NULL
 AND EXISTS(SELECT 1 FROM gs_home_decline_private.decisions d JOIN marketplace.city_commercial_home_checkout_orders h ON h.order_id=d.order_id
 JOIN marketplace.orders o ON o.id=h.order_id
 WHERE d.order_id=p_order AND d.hold_id=p_hold AND d.slot_id=p_slot AND h.mode='test' AND h.stock_reservation_id=d.hold_id AND h.slot_id=d.slot_id AND h.lot_id=d.lot_id AND h.seller_org_id=d.seller_id AND h.quantity=d.quantity
 AND o.order_status=CASE WHEN p_release THEN 'SELLER_REJECTED' ELSE 'ORDER_CREATED' END
 AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_home_seller_acceptances a WHERE a.order_id=o.id)
 AND NOT EXISTS(SELECT 1 FROM marketplace.payments p WHERE p.order_id=o.id)
 AND NOT EXISTS(SELECT 1 FROM marketplace.commercial_payment_intents p WHERE p.order_id=o.id)
 AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_home_unpaid_cancellations c WHERE c.order_id=o.id))
$$;
CREATE FUNCTION gs_home_decline_private.binding(p_id uuid) RETURNS gs_home_decline_private.profile LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE p gs_home_decline_private.profile;h marketplace.city_commercial_home_checkout_orders;buyer uuid;msg text;now_s bigint:=floor(extract(epoch FROM clock_timestamp()));
BEGIN
 IF session_user<>'gs_test_home_seller_decline' OR current_database()!~'^gramsetu_stock_test_[a-f0-9]{12}$' OR gramsetu_actor_private.reviewed_actor_wiring() OR gramsetu_ops_private.reviewed_wiring() OR to_regclass('marketplace.home_cod_test_intent_reviews') IS NOT NULL THEN RAISE EXCEPTION 'home_decline_test_closed' USING ERRCODE='42501';END IF;
 SELECT * INTO p FROM gs_home_decline_private.profile WHERE id=p_id FOR SHARE;
 IF p.id IS NULL OR p.database_name<>current_database() OR p.valid_until<=now_s OR p.valid_until>now_s+900 OR EXISTS(SELECT 1 FROM gs_home_decline_private.revocations WHERE profile_id=p.id) THEN RAISE EXCEPTION 'home_decline_profile_denied' USING ERRCODE='42501';END IF;
 SELECT * INTO h FROM marketplace.city_commercial_home_checkout_orders WHERE order_id=p.order_id AND seller_org_id=p.seller_id AND stock_reservation_id=p.hold_id AND slot_id=p.slot_id AND lot_id=p.lot_id AND mode='test' FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'home_decline_exact_scope_denied' USING ERRCODE='42501';END IF;
 SELECT user_id INTO buyer FROM marketplace.customer_profiles WHERE id=h.customer_profile_id FOR SHARE;
 IF buyer IS NULL OR buyer IN(p.reviewer,p.approver) OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=p.reviewer AND platform_role='VERIFIER' AND revoked_at IS NULL FOR SHARE)
 OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=p.approver AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL FOR SHARE)
 OR EXISTS(SELECT 1 FROM marketplace.city_commercial_home_contracts c JOIN marketplace.organisation_members m ON m.organisation_id IN(c.seller_org_id,c.delivery_org_id) WHERE c.id=h.contract_id AND m.user_id IN(p.reviewer,p.approver) AND m.membership_status='ACTIVE')
 THEN RAISE EXCEPTION 'home_decline_review_scope_denied' USING ERRCODE='42501';END IF;
 IF p.operation='DECLINE' THEN
  IF p.actor=buyer OR NOT marketplace.lock_city_commercial_seller_current(h.seller_org_id)
  OR NOT EXISTS(SELECT 1 FROM marketplace.organisation_members m WHERE m.id=p.member_id AND m.organisation_id=h.seller_org_id AND m.user_id=p.actor AND m.membership_status='ACTIVE' AND m.member_role IN('OWNER','ADMIN','SELLER_OPERATOR') FOR SHARE)
  THEN RAISE EXCEPTION 'home_decline_seller_denied' USING ERRCODE='42501';END IF;
 ELSE
  IF p.operation<>'READ' OR p.actor<>buyer OR marketplace.lock_city_commercial_buyer_current(h.customer_profile_id) IS DISTINCT FROM true THEN RAISE EXCEPTION 'home_decline_owner_denied' USING ERRCODE='42501';END IF;
 END IF;
 msg:=concat_ws('|','GS-HOME-DECLINE-PROFILE-v1',p.id,p.actor,p.session_sha,p.operation,p.order_id,p.seller_id,coalesce(p.member_id::text,'-'),p.hold_id,p.slot_id,p.lot_id,p.source_sha,p.archive_sha,p.database_name,p.reviewer,p.approver,p.valid_until,encode(sha256(p.transport_key),'hex'));
 IF encode(gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),p.reviewer_key,'sha256'),'hex') IS DISTINCT FROM p.reviewer_mac OR encode(gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),p.approver_key,'sha256'),'hex') IS DISTINCT FROM p.approver_mac THEN RAISE EXCEPTION 'home_decline_independent_review_denied' USING ERRCODE='42501';END IF;
 RETURN p;
END$$;
CREATE FUNCTION gs_home_decline_private.read_decision(p_order uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT jsonb_build_object('orderId',order_id,'status','SELLER_REJECTED','reasonCode',reason_code,'releasedQuantity',quantity,'mode','test','paymentInitiated',false,'decidedAt',decided_at)
 FROM gs_home_decline_private.decisions WHERE order_id=p_order
$$;
CREATE FUNCTION gs_home_decline_runtime.challenge(p_id uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE p gs_home_decline_private.profile:=gs_home_decline_private.binding(p_id);
BEGIN RETURN jsonb_build_object('profile',p.id,'actor',p.actor,'session',p.session_sha,'operation',p.operation,'order',p.order_id,'source',p.source_sha,'archive',p.archive_sha,'database',p.database_name,'xid',pg_current_xact_id()::text,'pid',pg_backend_pid());END$$;
CREATE FUNCTION gs_home_decline_runtime.execute(p_id uuid,p_actor uuid,p_session text,p_op text,p_args jsonb,p_nonce uuid,p_expiry bigint,p_mac text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE p gs_home_decline_private.profile;h marketplace.city_commercial_home_checkout_orders;o marketplace.orders;prior gs_home_decline_private.decisions;
 stock marketplace.stock_reservations;slot_hold marketplace.fulfilment_slot_holds;cap marketplace.fulfilment_slot_capacity;review marketplace.city_commercial_home_slot_reviews;
 line marketplace.order_lines;req uuid;code text;hash text;msg text;now_s bigint:=floor(extract(epoch FROM clock_timestamp()));prev text;
BEGIN
 p:=gs_home_decline_private.binding(p_id);
 IF p_actor IS DISTINCT FROM p.actor OR p_session IS DISTINCT FROM p.session_sha OR p_op IS DISTINCT FROM p.operation OR p_nonce IS NULL OR p_expiry IS NULL OR p_expiry<=now_s OR p_expiry>least(now_s+20,p.valid_until) OR coalesce(p_mac,'')!~'^[a-f0-9]{64}$' OR jsonb_typeof(p_args) IS DISTINCT FROM 'object'
 THEN RAISE EXCEPTION 'home_decline_transport_denied' USING ERRCODE='42501';END IF;
 IF octet_length(gramsetu_actor_private.canonical_arg(p_args))>4096 THEN RAISE EXCEPTION 'home_decline_body_denied' USING ERRCODE='42501';END IF;
 hash:=encode(sha256(convert_to(gramsetu_actor_private.canonical_arg(p_args),'UTF8')),'hex');
 msg:=concat_ws('|','GS-HOME-DECLINE-CALL-v1',p.id,p.actor,p.session_sha,p.source_sha,p.archive_sha,p.database_name,pg_current_xact_id()::text,pg_backend_pid(),p_op,hash,p_nonce,p_expiry);
 IF gramsetu_actor_crypto.digest(gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),p.transport_key,'sha256'),'sha256') IS DISTINCT FROM gramsetu_actor_crypto.digest(decode(p_mac,'hex'),'sha256') THEN RAISE EXCEPTION 'home_decline_mac_denied' USING ERRCODE='42501';END IF;
 INSERT INTO gs_home_decline_private.used_nonce VALUES(p.id,p_nonce) ON CONFLICT DO NOTHING;IF NOT FOUND THEN RAISE EXCEPTION 'home_decline_nonce_consumed' USING ERRCODE='42501';END IF;
 IF p_op='READ' THEN
  IF p_args IS DISTINCT FROM jsonb_build_object('orderId',p.order_id) THEN RAISE EXCEPTION 'home_decline_read_denied' USING ERRCODE='42501';END IF;
  RETURN coalesce(gs_home_decline_private.read_decision(p.order_id),jsonb_build_object('orderId',p.order_id,'status','NO_MATCH','retryAllowed',false));
 END IF;
 IF (SELECT count(*) FROM jsonb_object_keys(p_args))<>4 OR NOT(p_args ?& ARRAY['orderId','requestId','reasonCode','confirmed'])
 OR p_args->>'orderId' IS DISTINCT FROM p.order_id::text OR coalesce(p_args->>'requestId','')!~'^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
 OR p_args->'confirmed' IS DISTINCT FROM 'true'::jsonb OR coalesce(p_args->>'reasonCode','') NOT IN('STOCK_UNAVAILABLE','UNABLE_TO_FULFILL')
 THEN RAISE EXCEPTION 'home_decline_confirmation_required' USING ERRCODE='42501';END IF;
 req:=(p_args->>'requestId')::uuid;code:=p_args->>'reasonCode';
 SELECT * INTO o FROM marketplace.orders WHERE id=p.order_id AND seller_organisation_id=p.seller_id FOR UPDATE NOWAIT;
 SELECT * INTO h FROM marketplace.city_commercial_home_checkout_orders WHERE order_id=p.order_id AND mode='test' FOR SHARE;
 IF o.id IS NULL OR h.order_id IS NULL THEN RAISE EXCEPTION 'home_decline_order_scope_denied' USING ERRCODE='42501';END IF;
 SELECT * INTO prior FROM gs_home_decline_private.decisions WHERE order_id=p.order_id;
 IF FOUND THEN
  IF prior.actor_user_id<>p.actor OR prior.request_id<>req OR prior.reason_code<>code OR o.order_status<>'SELLER_REJECTED'
   OR NOT EXISTS(SELECT 1 FROM marketplace.stock_reservations r JOIN marketplace.fulfilment_slot_holds sh ON sh.stock_reservation_id=r.id WHERE r.id=h.stock_reservation_id AND r.released_at IS NOT NULL AND r.consumed_at IS NULL AND sh.slot_id=h.slot_id AND sh.released_at=r.released_at)
  THEN RAISE EXCEPTION 'home_decline_conflict' USING ERRCODE='22023';END IF;
  RETURN gs_home_decline_private.read_decision(p.order_id);
 END IF;
 IF o.order_status<>'ORDER_CREATED' OR h.eligible_until<=clock_timestamp() OR EXISTS(SELECT 1 FROM marketplace.city_commercial_home_seller_acceptances WHERE order_id=p.order_id)
 OR EXISTS(SELECT 1 FROM marketplace.city_commercial_home_unpaid_cancellations WHERE order_id=p.order_id) OR EXISTS(SELECT 1 FROM marketplace.payments WHERE order_id=p.order_id)
 OR EXISTS(SELECT 1 FROM marketplace.commercial_payment_intents WHERE order_id=p.order_id) OR EXISTS(SELECT 1 FROM marketplace.partner_assignments WHERE order_id=p.order_id)
 OR EXISTS(SELECT 1 FROM marketplace.city_commercial_home_pack_evidence WHERE order_id=p.order_id) OR EXISTS(SELECT 1 FROM marketplace.city_commercial_home_courier_receipts WHERE order_id=p.order_id)
 OR EXISTS(SELECT 1 FROM marketplace.city_commercial_home_handovers WHERE order_id=p.order_id) OR EXISTS(SELECT 1 FROM marketplace.returns WHERE order_id=p.order_id)
 THEN RAISE EXCEPTION 'home_decline_unpaid_pending_only' USING ERRCODE='55000';END IF;
 SELECT * INTO line FROM marketplace.order_lines WHERE id=h.order_line_id AND order_id=o.id AND seller_listing_id=h.listing_id FOR UPDATE NOWAIT;
 SELECT * INTO stock FROM marketplace.stock_reservations WHERE id=h.stock_reservation_id AND order_line_id=line.id AND inventory_lot_id=h.lot_id FOR UPDATE NOWAIT;
 SELECT * INTO slot_hold FROM marketplace.fulfilment_slot_holds WHERE stock_reservation_id=stock.id AND slot_id=h.slot_id FOR UPDATE NOWAIT;
 SELECT * INTO cap FROM marketplace.fulfilment_slot_capacity WHERE id=h.slot_id FOR UPDATE NOWAIT;
 SELECT * INTO review FROM marketplace.city_commercial_home_slot_reviews WHERE slot_id=h.slot_id FOR SHARE;
 IF line.id IS NULL OR stock.id IS NULL OR slot_hold.stock_reservation_id IS NULL OR cap.id IS NULL OR review.slot_id IS NULL OR stock.released_at IS NOT NULL OR stock.consumed_at IS NOT NULL OR slot_hold.released_at IS NOT NULL OR stock.held_until<=clock_timestamp() OR line.quantity<>h.quantity OR stock.quantity<>h.quantity OR cap.remaining_quantity<0 OR cap.remaining_quantity='NaN'::numeric OR cap.remaining_quantity+stock.quantity>review.unit_capacity
 THEN RAISE EXCEPTION 'home_decline_exact_hold_required' USING ERRCODE='55000';END IF;
 PERFORM 1 FROM marketplace.inventory_lots l WHERE l.id=h.lot_id AND l.organisation_id=h.seller_org_id AND l.product_sku_id=line.product_sku_id FOR UPDATE NOWAIT;
 IF NOT FOUND THEN RAISE EXCEPTION 'home_decline_lot_denied' USING ERRCODE='55000';END IF;
 PERFORM gs_home_decline_private.binding(p_id);IF floor(extract(epoch FROM clock_timestamp()))>=p_expiry THEN RAISE EXCEPTION 'home_decline_expired' USING ERRCODE='42501';END IF;
 prev:=current_setting('request.jwt.claim.sub',true);PERFORM set_config('request.jwt.claim.sub',p.actor::text,true);
 INSERT INTO gs_home_decline_private.decisions(order_id,profile_id,actor_user_id,request_id,reason_code,seller_id,hold_id,slot_id,lot_id,quantity)
 VALUES(o.id,p.id,p.actor,req,code,h.seller_org_id,h.stock_reservation_id,h.slot_id,h.lot_id,h.quantity);
 UPDATE marketplace.orders SET order_status='SELLER_REJECTED',updated_at=clock_timestamp() WHERE id=o.id AND order_status='ORDER_CREATED';
 IF NOT FOUND THEN RAISE EXCEPTION 'home_decline_order_changed' USING ERRCODE='55000';END IF;
 PERFORM marketplace.release_order_line_fulfilment(h.order_line_id);
 INSERT INTO marketplace.order_events(order_id,previous_status,next_status,actor_user_id,event_note) VALUES(o.id,'ORDER_CREATED','SELLER_REJECTED',p.actor,'CITY_COMMERCIAL_HOME_SELLER_DECLINED');
 IF NOT EXISTS(SELECT 1 FROM marketplace.stock_reservations r JOIN marketplace.fulfilment_slot_holds sh ON sh.stock_reservation_id=r.id WHERE r.id=h.stock_reservation_id AND r.released_at IS NOT NULL AND r.consumed_at IS NULL AND sh.slot_id=h.slot_id AND sh.released_at=r.released_at)
 THEN RAISE EXCEPTION 'home_decline_release_readback_failed' USING ERRCODE='55000';END IF;
 PERFORM set_config('request.jwt.claim.sub',coalesce(prev,''),true);
 RETURN gs_home_decline_private.read_decision(p.order_id);
END$$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA gs_home_decline_private,gs_home_decline_runtime FROM PUBLIC,anonymous,authenticated;
GRANT USAGE ON SCHEMA gs_home_decline_runtime TO gs_test_home_seller_decline;
GRANT EXECUTE ON FUNCTION gs_home_decline_runtime.challenge(uuid),gs_home_decline_runtime.execute(uuid,uuid,text,text,jsonb,uuid,bigint,text) TO gs_test_home_seller_decline;
COMMIT;
