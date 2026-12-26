-- Detached disposable TEST-only initial COD intent review. No runtime grant,
-- no cash receipt, capture, delivery, settlement, or live admission.
BEGIN;
DO $$ BEGIN IF current_database() !~ '^gramsetu_stock_test_[a-f0-9]{12}$' THEN RAISE EXCEPTION 'home_cod_review_disposable_only' USING ERRCODE='42501'; END IF; END $$;
CREATE TABLE marketplace.home_cod_test_intent_packets(
 id uuid PRIMARY KEY,
 order_id uuid NOT NULL REFERENCES marketplace.city_commercial_home_checkout_orders(order_id),
 cash_review_id uuid NOT NULL REFERENCES marketplace.city_commercial_cash_channel_reviews(id),
 buyer_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 expected_minor bigint NOT NULL CHECK(expected_minor BETWEEN 100 AND 999999999),
 receipt_control_sha256 text NOT NULL CHECK(receipt_control_sha256~'^[a-f0-9]{64}$'),
 depot_control_sha256 text NOT NULL CHECK(depot_control_sha256~'^[a-f0-9]{64}$'),
 daily_control_sha256 text NOT NULL CHECK(daily_control_sha256~'^[a-f0-9]{64}$'),
 tech_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 ops_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 created_at timestamptz NOT NULL, expires_at timestamptz NOT NULL,
 CHECK(tech_id<>ops_id AND buyer_id NOT IN(tech_id,ops_id)),
 CHECK(isfinite(created_at) AND isfinite(expires_at) AND created_at<expires_at AND expires_at<=created_at+interval '10 minutes'),
 CHECK(num_nonnulls(receipt_control_sha256,depot_control_sha256,daily_control_sha256)=3 AND receipt_control_sha256<>depot_control_sha256 AND receipt_control_sha256<>daily_control_sha256 AND depot_control_sha256<>daily_control_sha256)
);
CREATE TABLE marketplace.home_cod_test_intent_revocations(
 packet_id uuid PRIMARY KEY REFERENCES marketplace.home_cod_test_intent_packets(id),
 revoked_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 reason_sha256 text NOT NULL CHECK(reason_sha256~'^[a-f0-9]{64}$')
);
CREATE TABLE marketplace.home_cod_test_intent_reviews(
 order_id uuid PRIMARY KEY REFERENCES marketplace.city_commercial_home_checkout_orders(order_id),
 packet_id uuid NOT NULL UNIQUE REFERENCES marketplace.home_cod_test_intent_packets(id),
 cash_review_id uuid NOT NULL REFERENCES marketplace.city_commercial_cash_channel_reviews(id),
 buyer_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 request_id uuid NOT NULL UNIQUE, amount_minor bigint NOT NULL CHECK(amount_minor>0),
 reviewed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['home_cod_test_intent_packets','home_cod_test_intent_revocations','home_cod_test_intent_reviews'] LOOP
 EXECUTE format('ALTER TABLE marketplace.%I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('ALTER TABLE marketplace.%I FORCE ROW LEVEL SECURITY',t);
 EXECUTE format('REVOKE ALL ON marketplace.%I FROM PUBLIC,anonymous,authenticated',t);
 EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.%I FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite()',t||'_immutable',t);
 END LOOP;
END $$;
CREATE FUNCTION marketplace.lock_home_cod_test_packet_revocation() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
BEGIN PERFORM 1 FROM marketplace.home_cod_test_intent_packets WHERE id=NEW.packet_id FOR UPDATE; RETURN NEW; END $$;
CREATE TRIGGER home_cod_test_intent_revoke_lock BEFORE INSERT ON marketplace.home_cod_test_intent_revocations FOR EACH ROW EXECUTE FUNCTION marketplace.lock_home_cod_test_packet_revocation();
-- This is a private candidate review reservation ONLY; its response explicitly
-- says not sale-ready or cash-enabled. An accepted row conservatively blocks
-- ANY payment insert/update for that exact disposable order. No automatic
-- transition to money, custody or delivery. Cancellation remains available;
-- budget stays held until a separately reviewed reconciliation/release lane.
CREATE FUNCTION marketplace.review_home_cod_test_intent(p_packet uuid,p_request uuid,p_amount_minor bigint,p_build_sha text,p_confirmed boolean) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE u uuid:=marketplace.current_auth_user_id(); k marketplace.home_cod_test_intent_packets; o marketplace.orders; h marketplace.city_commercial_home_checkout_orders; c marketplace.city_commercial_cash_channel_reviews; old marketplace.home_cod_test_intent_reviews; verdict jsonb; total bigint; n bigint;
BEGIN
 IF current_database() !~ '^gramsetu_stock_test_[a-f0-9]{12}$' OR p_confirmed IS DISTINCT FROM true OR p_packet IS NULL OR p_request IS NULL OR p_amount_minor IS NULL OR p_build_sha IS NULL OR p_build_sha!~'^[a-f0-9]{40}$' OR u IS NULL OR current_setting('transaction_isolation')<>'read committed' THEN RAISE EXCEPTION 'home_cod_review_closed' USING ERRCODE='42501'; END IF;
 SELECT * INTO k FROM marketplace.home_cod_test_intent_packets WHERE id=p_packet FOR SHARE;
 IF k.id IS NULL OR k.buyer_id<>u OR k.created_at>clock_timestamp() OR k.expires_at<=clock_timestamp() OR EXISTS(SELECT 1 FROM marketplace.home_cod_test_intent_revocations WHERE packet_id=k.id) THEN RAISE EXCEPTION 'home_cod_review_closed' USING ERRCODE='42501'; END IF;
 SELECT * INTO o FROM marketplace.orders WHERE id=k.order_id FOR UPDATE;
 SELECT * INTO h FROM marketplace.city_commercial_home_checkout_orders WHERE order_id=k.order_id FOR SHARE;
 SELECT * INTO c FROM marketplace.city_commercial_cash_channel_reviews WHERE id=k.cash_review_id FOR UPDATE;
 IF o.id IS NULL OR h.order_id IS NULL OR c.id IS NULL OR h.mode<>'test' OR c.mode<>'test' OR c.channel<>'HOME_COD' OR o.order_status<>'SELLER_ACCEPTED' OR h.amount_minor<>p_amount_minor OR k.expected_minor<>p_amount_minor OR o.grand_total*100<>p_amount_minor OR o.currency<>'INR'
 OR (c.home_contract_id,c.home_scope_id,c.offer_scope_id,c.home_route_id,c.home_slot_id,c.receipt_issuer_org_id,c.refund_liability_org_id,c.tech_reviewer_id,c.ops_approver_id) IS DISTINCT FROM(h.contract_id,h.home_scope_id,h.source_offer_scope_id,h.route_id,h.slot_id,h.seller_org_id,h.seller_org_id,k.tech_id,k.ops_id)
 OR (k.receipt_control_sha256,k.depot_control_sha256,k.daily_control_sha256) IS DISTINCT FROM(c.ledger_binding_sha256,c.cash_custody_sha256,c.bank_reconciliation_sha256)
 OR (c.shift_opens_at AT TIME ZONE 'Asia/Kolkata')::date<>(c.shift_closes_at AT TIME ZONE 'Asia/Kolkata')::date OR c.shift_opens_at>clock_timestamp() OR c.shift_closes_at<=clock_timestamp() OR p_amount_minor>c.max_order_minor
 OR NOT EXISTS(SELECT 1 FROM marketplace.customer_profiles WHERE id=h.customer_profile_id AND user_id=u)
 OR NOT marketplace.city_commercial_home_order_fulfilment_eligible(o.id)
 OR EXISTS(SELECT 1 FROM marketplace.payments WHERE order_id=o.id)
 OR EXISTS(SELECT 1 FROM marketplace.city_commercial_home_pack_evidence WHERE order_id=o.id)
 OR EXISTS(SELECT 1 FROM marketplace.partner_assignments WHERE order_id=o.id)
 THEN RAISE EXCEPTION 'home_cod_review_closed' USING ERRCODE='42501'; END IF;
 -- 0216 current-but-nonauthorizing result is an evidence prerequisite only.
 -- The reviewed synthetic receipt, depot and daily control packet, all
 -- current authority and exact order are additional independent constraints.
 verdict:=marketplace.assess_city_commercial_cash_channel_foundation(c.id,p_build_sha);
 IF verdict->>'release_status' IS DISTINCT FROM 'HOME_COD_REVIEWED_RUNTIME_NOT_AUTHORIZED' OR (verdict->>'allowed') IS DISTINCT FROM 'false' OR (verdict->>'home_cod_enabled') IS DISTINCT FROM 'false' OR (verdict->>'receipt_issuance_enabled') IS DISTINCT FROM 'false' OR (verdict->>'ledger_posting_enabled') IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'home_cod_review_closed' USING ERRCODE='42501'; END IF;
 SELECT * INTO old FROM marketplace.home_cod_test_intent_reviews WHERE order_id=o.id;
 IF FOUND THEN
  IF (old.packet_id,old.cash_review_id,old.buyer_id,old.request_id,old.amount_minor) IS DISTINCT FROM(k.id,c.id,u,p_request,p_amount_minor) THEN RAISE EXCEPTION 'home_cod_review_conflict' USING ERRCODE='22023'; END IF;
 ELSE
  -- Single review-level lock; all accepted reservations count conservatively
  -- even if later cancelled/expired until a genuine release review exists.
  PERFORM pg_advisory_xact_lock(hashtextextended('gs-home-cod-intent:'||c.cash_collecting_org_id||':'||(c.shift_opens_at AT TIME ZONE 'Asia/Kolkata')::date,0));
  IF EXISTS(SELECT 1 FROM marketplace.home_cod_test_intent_reviews r JOIN marketplace.city_commercial_cash_channel_reviews q ON q.id=r.cash_review_id WHERE q.id<>c.id AND q.cash_collecting_org_id=c.cash_collecting_org_id AND (q.shift_opens_at AT TIME ZONE 'Asia/Kolkata')::date=(c.shift_opens_at AT TIME ZONE 'Asia/Kolkata')::date) THEN RAISE EXCEPTION 'home_cod_review_capacity' USING ERRCODE='55000'; END IF;
  SELECT coalesce(sum(amount_minor),0),count(*) INTO total,n FROM marketplace.home_cod_test_intent_reviews WHERE cash_review_id=c.id;
  IF n>=c.max_shift_orders OR total+p_amount_minor>c.max_shift_minor THEN RAISE EXCEPTION 'home_cod_review_capacity' USING ERRCODE='55000'; END IF;
  INSERT INTO marketplace.home_cod_test_intent_reviews(order_id,packet_id,cash_review_id,buyer_id,request_id,amount_minor) VALUES(o.id,k.id,c.id,u,p_request,p_amount_minor);
 END IF;
 RETURN jsonb_build_object('status','TEST_INTENT_REVIEWED_NOT_PAYABLE','test_only',true,'sale_ready',false,'cash_enabled',false,'receipt_enabled',false,'delivery_enabled',false,'ledger_enabled',false);
END $$;
CREATE FUNCTION marketplace.guard_home_cod_test_intent_payment() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM marketplace.city_commercial_home_checkout_orders WHERE order_id=NEW.order_id) THEN
   PERFORM 1 FROM marketplace.orders WHERE id=NEW.order_id FOR UPDATE;
 END IF;
 IF EXISTS(SELECT 1 FROM marketplace.home_cod_test_intent_reviews WHERE order_id=NEW.order_id) THEN RAISE EXCEPTION 'home_cod_intent_not_payable' USING ERRCODE='55000'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER home_cod_test_intent_no_payment BEFORE INSERT OR UPDATE ON marketplace.payments FOR EACH ROW EXECUTE FUNCTION marketplace.guard_home_cod_test_intent_payment();
REVOKE ALL ON FUNCTION marketplace.review_home_cod_test_intent(uuid,uuid,bigint,text,boolean),marketplace.lock_home_cod_test_packet_revocation(),marketplace.guard_home_cod_test_intent_payment() FROM PUBLIC,anonymous,authenticated;
COMMIT;
