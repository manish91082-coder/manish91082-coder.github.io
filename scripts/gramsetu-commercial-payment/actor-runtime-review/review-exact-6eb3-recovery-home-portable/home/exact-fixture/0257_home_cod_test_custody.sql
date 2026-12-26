-- Detached TEST-only canonical HOME COD evidence lifecycle; no grant or public
-- activation, no provider payment/capture or actual settlement.
BEGIN;
DO $$ BEGIN IF current_database() !~ '^gramsetu_stock_test_[a-f0-9]{12}$' THEN RAISE EXCEPTION 'home_cod_test_disposable_only' USING ERRCODE='42501'; END IF; END $$;
CREATE TABLE marketplace.home_cod_test_action_packets(
 id uuid PRIMARY KEY, order_id uuid NOT NULL REFERENCES marketplace.home_cod_test_intent_reviews(order_id),
 operation text NOT NULL CHECK(operation IN('PACK','OFFER','CUSTODY','COLLECT_HANDOVER','DEPOSIT','COUNT','FINANCE')),
 actor_id uuid NOT NULL REFERENCES neon_auth."user"(id), reviewer_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 amount_minor bigint CHECK(amount_minor BETWEEN 0 AND 999999999),
 quantity integer CHECK(quantity BETWEEN 1 AND 100), seal_sha256 text CHECK(seal_sha256~'^[a-f0-9]{64}$'),
 evidence_sha256 text NOT NULL CHECK(evidence_sha256~'^[a-f0-9]{64}$'), evidence_reference uuid NOT NULL UNIQUE,
 reviewed_at timestamptz NOT NULL DEFAULT clock_timestamp(), expires_at timestamptz NOT NULL,
 CHECK(actor_id<>reviewer_id AND isfinite(reviewed_at) AND isfinite(expires_at) AND reviewed_at<expires_at AND expires_at<=reviewed_at+interval '5 minutes'),
 CHECK((operation IN('PACK','CUSTODY') AND quantity IS NOT NULL AND seal_sha256 IS NOT NULL) OR (operation NOT IN('PACK','CUSTODY') AND quantity IS NULL AND seal_sha256 IS NULL)),
 CHECK((operation IN('COLLECT_HANDOVER','DEPOSIT','COUNT'))=(amount_minor IS NOT NULL))
);
CREATE TABLE marketplace.home_cod_test_action_revocations(
 packet_id uuid PRIMARY KEY REFERENCES marketplace.home_cod_test_action_packets(id),
 revoked_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 reason_sha256 text NOT NULL CHECK(reason_sha256~'^[a-f0-9]{64}$')
);
CREATE TABLE marketplace.home_cod_test_action_events(
 order_id uuid NOT NULL REFERENCES marketplace.home_cod_test_intent_reviews(order_id), operation text NOT NULL,
 packet_id uuid NOT NULL UNIQUE REFERENCES marketplace.home_cod_test_action_packets(id),
 actor_id uuid NOT NULL REFERENCES neon_auth."user"(id), request_id uuid NOT NULL UNIQUE,
 amount_minor bigint, observed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(order_id,operation)
);
CREATE TABLE marketplace.home_cod_test_customer_receipts(
 order_id uuid PRIMARY KEY REFERENCES marketplace.home_cod_test_intent_reviews(order_id),
 receipt_id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(), buyer_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 amount_minor bigint NOT NULL CHECK(amount_minor>0), currency char(3) NOT NULL CHECK(currency='INR'),
 collection_packet_id uuid NOT NULL UNIQUE REFERENCES marketplace.home_cod_test_action_packets(id),
 recorded_at timestamptz NOT NULL
);
CREATE TABLE marketplace.home_cod_test_finance_reviews(
 order_id uuid PRIMARY KEY REFERENCES marketplace.home_cod_test_intent_reviews(order_id),
 packet_id uuid NOT NULL UNIQUE REFERENCES marketplace.home_cod_test_action_packets(id),
 expected_minor bigint NOT NULL CHECK(expected_minor>0), collected_minor bigint NOT NULL CHECK(collected_minor>=0),
 deposited_minor bigint NOT NULL CHECK(deposited_minor>=0), counted_minor bigint NOT NULL CHECK(counted_minor>=0),
 result text NOT NULL CHECK(result IN('TEST_MATCHED_NOT_SETTLED','TEST_DISCREPANCY_OPEN')),
 recorded_at timestamptz NOT NULL,
 CHECK((result='TEST_MATCHED_NOT_SETTLED')=(expected_minor=collected_minor AND collected_minor=deposited_minor AND deposited_minor=counted_minor))
);
CREATE VIEW marketplace.home_cod_test_custody_postings AS
 SELECT e.order_id,e.operation,e.packet_id,e.amount_minor,p.account,p.side
 FROM marketplace.home_cod_test_action_events e CROSS JOIN LATERAL (VALUES
 (CASE WHEN e.operation='COLLECT_HANDOVER' THEN 'TEST_COURIER_CASH_CUSTODY' ELSE 'TEST_DEPOT_CASH_CUSTODY' END,'DEBIT'),
 (CASE WHEN e.operation='COLLECT_HANDOVER' THEN 'TEST_COD_UNRECONCILED_LIABILITY' ELSE 'TEST_COURIER_CASH_CUSTODY' END,'CREDIT')
 ) p(account,side) WHERE e.operation IN('COLLECT_HANDOVER','DEPOSIT') AND e.amount_minor>0;
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['home_cod_test_action_packets','home_cod_test_action_revocations','home_cod_test_action_events','home_cod_test_customer_receipts','home_cod_test_finance_reviews'] LOOP
 EXECUTE format('ALTER TABLE marketplace.%I ENABLE ROW LEVEL SECURITY',t);EXECUTE format('ALTER TABLE marketplace.%I FORCE ROW LEVEL SECURITY',t);
 EXECUTE format('REVOKE ALL ON marketplace.%I FROM PUBLIC,anonymous,authenticated',t);
 EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.%I FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite()',t||'_immutable',t);
 END LOOP;
END $$;
REVOKE ALL ON marketplace.home_cod_test_custody_postings FROM PUBLIC,anonymous,authenticated;
CREATE FUNCTION marketplace.lock_home_cod_test_action_revocation() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
BEGIN PERFORM 1 FROM marketplace.home_cod_test_action_packets WHERE id=NEW.packet_id FOR UPDATE; RETURN NEW; END $$;
CREATE TRIGGER home_cod_test_action_revocation_lock BEFORE INSERT ON marketplace.home_cod_test_action_revocations FOR EACH ROW EXECUTE FUNCTION marketplace.lock_home_cod_test_action_revocation();
CREATE FUNCTION marketplace.apply_home_cod_test_action(p_packet uuid,p_request uuid,p_build_sha text,p_raw_proof text,p_confirmed boolean) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE u uuid:=marketplace.current_auth_user_id(); p marketplace.home_cod_test_action_packets; i marketplace.home_cod_test_intent_reviews; k marketplace.home_cod_test_intent_packets; c marketplace.city_commercial_cash_channel_reviews; h marketplace.city_commercial_home_checkout_orders; o marketplace.orders; g marketplace.city_commercial_home_dispatch_authorizations; pk marketplace.city_commercial_home_pack_evidence; receipt marketplace.city_commercial_home_courier_receipts; prior marketplace.home_cod_test_action_events; depot marketplace.organisation_members; observed timestamptz; assignment uuid; verdict jsonb; collect bigint; deposited bigint; counted bigint; result text;
BEGIN
 IF current_database() !~ '^gramsetu_stock_test_[a-f0-9]{12}$' OR u IS NULL OR p_packet IS NULL OR p_request IS NULL OR p_confirmed IS DISTINCT FROM true OR p_build_sha IS NULL OR p_build_sha!~'^[a-f0-9]{40}$' OR current_setting('transaction_isolation')<>'read committed' THEN RAISE EXCEPTION 'home_cod_test_action_closed' USING ERRCODE='42501'; END IF;
 SELECT * INTO p FROM marketplace.home_cod_test_action_packets WHERE id=p_packet FOR SHARE;
 IF p.id IS NULL OR p.actor_id<>u OR p.reviewed_at>clock_timestamp() OR p.expires_at<=clock_timestamp() OR EXISTS(SELECT 1 FROM marketplace.home_cod_test_action_revocations WHERE packet_id=p.id) THEN RAISE EXCEPTION 'home_cod_test_action_closed' USING ERRCODE='42501'; END IF;
 SELECT * INTO o FROM marketplace.orders WHERE id=p.order_id FOR UPDATE;
 SELECT * INTO i FROM marketplace.home_cod_test_intent_reviews WHERE order_id=p.order_id FOR SHARE;
 SELECT * INTO k FROM marketplace.home_cod_test_intent_packets WHERE id=i.packet_id FOR SHARE;
 SELECT * INTO c FROM marketplace.city_commercial_cash_channel_reviews WHERE id=i.cash_review_id FOR SHARE;
 SELECT * INTO h FROM marketplace.city_commercial_home_checkout_orders WHERE order_id=p.order_id FOR SHARE;
 SELECT * INTO g FROM marketplace.city_commercial_home_dispatch_authorizations WHERE id=(SELECT dispatch_authorization_id FROM marketplace.city_commercial_home_release_reviews WHERE id=c.home_review_id) FOR SHARE;
 IF o.id IS NULL OR i.order_id IS NULL OR k.id IS NULL OR c.id IS NULL OR h.order_id IS NULL OR g.id IS NULL OR h.mode<>'test' OR c.mode<>'test' OR c.channel<>'HOME_COD' OR k.expires_at<=clock_timestamp() OR c.shift_opens_at>clock_timestamp() OR c.shift_closes_at<=clock_timestamp() OR i.amount_minor<>h.amount_minor OR o.grand_total*100<>i.amount_minor OR o.currency<>'INR'
 OR EXISTS(SELECT 1 FROM marketplace.home_cod_test_intent_revocations WHERE packet_id=k.id)
 OR EXISTS(SELECT 1 FROM marketplace.payments WHERE order_id=o.id)
 OR p.reviewer_id NOT IN(c.tech_reviewer_id,c.ops_approver_id)
 OR (p.operation='FINANCE' AND p.reviewer_id<>c.ops_approver_id)
 THEN RAISE EXCEPTION 'home_cod_test_action_closed' USING ERRCODE='42501'; END IF;
 verdict:=marketplace.assess_city_commercial_cash_channel_foundation(c.id,p_build_sha);
 IF verdict->>'release_status' IS DISTINCT FROM 'HOME_COD_REVIEWED_RUNTIME_NOT_AUTHORIZED' OR verdict->>'allowed' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'home_cod_test_action_closed' USING ERRCODE='42501'; END IF;
 IF p.operation IN('PACK','OFFER') THEN
  IF NOT marketplace.lock_city_commercial_home_dispatch_authorization(o.id,g.id,'PACK') THEN RAISE EXCEPTION 'home_cod_test_action_closed' USING ERRCODE='42501'; END IF;
 ELSIF p.operation IN('CUSTODY','COLLECT_HANDOVER') THEN
  IF NOT marketplace.lock_city_commercial_home_dispatch_authorization(o.id,g.id,'COURIER') OR NOT EXISTS(SELECT 1 FROM marketplace.organisation_members WHERE id=c.collector_member_id AND user_id=u AND membership_status='ACTIVE') THEN RAISE EXCEPTION 'home_cod_test_action_closed' USING ERRCODE='42501'; END IF;
 ELSIF p.operation IN('DEPOSIT','COUNT') THEN
  SELECT * INTO depot FROM marketplace.organisation_members WHERE id=c.cash_receiver_member_id AND user_id=u AND membership_status='ACTIVE' FOR SHARE;
  IF depot.id IS NULL THEN RAISE EXCEPTION 'home_cod_test_action_closed' USING ERRCODE='42501'; END IF;
 ELSE
  IF u<>c.finance_reviewer_id OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=u AND platform_role='FINANCE' AND revoked_at IS NULL) THEN RAISE EXCEPTION 'home_cod_test_action_closed' USING ERRCODE='42501'; END IF;
 END IF;
 IF p.operation='COLLECT_HANDOVER' THEN
  IF p_raw_proof IS NULL OR p_raw_proof!~'^[a-f0-9]{64}$' OR encode(sha256(convert_to(p_raw_proof,'UTF8')),'hex')<>h.proof_sha256 THEN RAISE EXCEPTION 'home_cod_test_proof_denied' USING ERRCODE='42501'; END IF;
 ELSIF p_raw_proof IS NOT NULL THEN RAISE EXCEPTION 'home_cod_test_action_closed' USING ERRCODE='42501'; END IF;
 SELECT * INTO prior FROM marketplace.home_cod_test_action_events WHERE order_id=o.id AND operation=p.operation;
 IF FOUND THEN
  IF (prior.packet_id,prior.actor_id,prior.request_id,prior.amount_minor) IS DISTINCT FROM(p.id,u,p_request,p.amount_minor) THEN RAISE EXCEPTION 'home_cod_test_action_conflict' USING ERRCODE='22023'; END IF;
  RETURN jsonb_build_object('status','TEST_REPLAY','test_only',true,'real_cash_enabled',false,'settlement_enabled',false);
 END IF;
 observed:=clock_timestamp();
 IF p.operation IN('PACK','OFFER','CUSTODY','COLLECT_HANDOVER') AND NOT marketplace.city_commercial_home_order_fulfilment_eligible(o.id) THEN RAISE EXCEPTION 'home_cod_test_action_closed' USING ERRCODE='42501'; END IF;
 IF p.operation='PACK' THEN
  IF o.order_status<>'SELLER_ACCEPTED' OR p.quantity<>h.quantity OR EXISTS(SELECT 1 FROM marketplace.city_commercial_home_pack_evidence WHERE order_id=o.id) THEN RAISE EXCEPTION 'home_cod_test_stage_denied' USING ERRCODE='55000'; END IF;
  -- Distinct COD liability intent; PAYMENT_PENDING means cash obligation, not
  -- paid/captured. Existing canonical transition guard unchanged.
  UPDATE marketplace.orders SET order_status='PAYMENT_PENDING',updated_at=observed WHERE id=o.id;
  INSERT INTO marketplace.order_events(order_id,previous_status,next_status,actor_user_id,event_note) VALUES(o.id,'SELLER_ACCEPTED','PAYMENT_PENDING',u,'TEST_HOME_COD_UNPAID_COLLECTION_INTENT');
  INSERT INTO marketplace.city_commercial_home_pack_evidence(order_id,authorization_id,actor_user_id,request_id,stock_reservation_id,quantity,seal_sha256,evidence_sha256) VALUES(o.id,g.id,u,p_request,h.stock_reservation_id,p.quantity,p.seal_sha256,p.evidence_sha256);
  UPDATE marketplace.orders SET order_status='PACKED',updated_at=observed WHERE id=o.id;
  INSERT INTO marketplace.order_events(order_id,previous_status,next_status,actor_user_id,event_note) VALUES(o.id,'PAYMENT_PENDING','PACKED',u,'TEST_HOME_COD_PACKED');
 ELSIF p.operation='OFFER' THEN
  SELECT * INTO pk FROM marketplace.city_commercial_home_pack_evidence WHERE order_id=o.id;
  IF o.order_status<>'PACKED' OR pk.order_id IS NULL OR pk.actor_user_id<>u OR NOT EXISTS(SELECT 1 FROM marketplace.home_cod_test_action_events WHERE order_id=o.id AND operation='PACK') THEN RAISE EXCEPTION 'home_cod_test_stage_denied' USING ERRCODE='55000'; END IF;
  INSERT INTO marketplace.city_commercial_home_dispatch_offers(order_id,actor_user_id,request_id,evidence_sha256) VALUES(o.id,u,p_request,p.evidence_sha256);
 ELSIF p.operation='CUSTODY' THEN
  SELECT * INTO pk FROM marketplace.city_commercial_home_pack_evidence WHERE order_id=o.id;
  IF o.order_status<>'PACKED' OR pk.order_id IS NULL OR pk.actor_user_id=u OR p.quantity<>pk.quantity OR p.seal_sha256<>pk.seal_sha256 OR NOT EXISTS(SELECT 1 FROM marketplace.home_cod_test_action_events WHERE order_id=o.id AND operation='OFFER') THEN RAISE EXCEPTION 'home_cod_test_stage_denied' USING ERRCODE='55000'; END IF;
  assignment:=gen_random_uuid();
  INSERT INTO marketplace.city_commercial_home_courier_receipts(order_id,actor_user_id,request_id,assignment_id,quantity,seal_sha256,evidence_sha256) VALUES(o.id,u,p_request,assignment,p.quantity,p.seal_sha256,p.evidence_sha256);
  INSERT INTO marketplace.partner_assignments(id,partner_profile_id,order_id,assignment_type,assignment_status) VALUES(assignment,h.delivery_partner_id,o.id,'DELIVERY','IN_PROGRESS');
 ELSIF p.operation='COLLECT_HANDOVER' THEN
  SELECT * INTO receipt FROM marketplace.city_commercial_home_courier_receipts WHERE order_id=o.id AND actor_user_id=u;
  IF o.order_status<>'PACKED' OR receipt.order_id IS NULL OR p.amount_minor<>i.amount_minor OR NOT EXISTS(SELECT 1 FROM marketplace.home_cod_test_action_events WHERE order_id=o.id AND operation='CUSTODY') OR h.eligible_until<=observed OR NOT EXISTS(SELECT 1 FROM marketplace.fulfilment_slot_capacity WHERE id=h.slot_id AND opens_at<=observed AND closes_at>observed) THEN RAISE EXCEPTION 'home_cod_test_stage_denied' USING ERRCODE='55000'; END IF;
  -- One transaction: receipt/cash evidence and exact canonical handover/stock
  -- consumption/assignment. No payment table insert or provider capture.
  INSERT INTO marketplace.home_cod_test_customer_receipts(order_id,buyer_id,amount_minor,currency,collection_packet_id,recorded_at) VALUES(o.id,i.buyer_id,i.amount_minor,'INR',p.id,observed);
  INSERT INTO marketplace.city_commercial_home_handovers(order_id,actor_user_id,request_id,stock_reservation_id,address_review_id,evidence_sha256,handed_over_at) VALUES(o.id,u,p_request,h.stock_reservation_id,h.address_review_id,p.evidence_sha256,observed);
  UPDATE marketplace.stock_reservations SET consumed_at=observed WHERE id=h.stock_reservation_id AND released_at IS NULL AND consumed_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'home_cod_test_stage_denied' USING ERRCODE='55000'; END IF;
  INSERT INTO marketplace.inventory_movements(inventory_lot_id,movement_type,quantity_delta,reference_type,reference_id,actor_user_id) VALUES(h.lot_id,'RELEASE',h.quantity,'STOCK_RESERVATION',h.stock_reservation_id,u),(h.lot_id,'DISPATCH',-h.quantity,'ORDER_LINE',h.order_line_id,u);
  UPDATE marketplace.partner_assignments SET assignment_status='COMPLETED',completed_at=observed WHERE id=receipt.assignment_id AND order_id=o.id AND partner_profile_id=h.delivery_partner_id AND assignment_status='IN_PROGRESS';
  IF NOT FOUND THEN RAISE EXCEPTION 'home_cod_test_stage_denied' USING ERRCODE='55000'; END IF;
  UPDATE marketplace.orders SET order_status='DELIVERED',updated_at=observed WHERE id=o.id;
  INSERT INTO marketplace.order_events(order_id,previous_status,next_status,actor_user_id,event_note) VALUES(o.id,'PACKED','DELIVERED',u,'TEST_HOME_COD_DELIVERED_SYNTHETIC_RECEIPT');
 ELSIF p.operation='DEPOSIT' THEN
  IF o.order_status<>'DELIVERED' OR NOT EXISTS(SELECT 1 FROM marketplace.home_cod_test_customer_receipts WHERE order_id=o.id) OR NOT EXISTS(SELECT 1 FROM marketplace.home_cod_test_action_events WHERE order_id=o.id AND operation='COLLECT_HANDOVER') THEN RAISE EXCEPTION 'home_cod_test_stage_denied' USING ERRCODE='55000'; END IF;
 ELSIF p.operation='COUNT' THEN
  IF o.order_status<>'DELIVERED' OR NOT EXISTS(SELECT 1 FROM marketplace.home_cod_test_action_events WHERE order_id=o.id AND operation='DEPOSIT') THEN RAISE EXCEPTION 'home_cod_test_stage_denied' USING ERRCODE='55000'; END IF;
 ELSE
  SELECT amount_minor INTO collect FROM marketplace.home_cod_test_action_events WHERE order_id=o.id AND operation='COLLECT_HANDOVER';
  SELECT amount_minor INTO deposited FROM marketplace.home_cod_test_action_events WHERE order_id=o.id AND operation='DEPOSIT';
  SELECT amount_minor INTO counted FROM marketplace.home_cod_test_action_events WHERE order_id=o.id AND operation='COUNT';
  IF o.order_status<>'DELIVERED' OR num_nonnulls(collect,deposited,counted)<>3 THEN RAISE EXCEPTION 'home_cod_test_stage_denied' USING ERRCODE='55000'; END IF;
  result:=CASE WHEN i.amount_minor=collect AND collect=deposited AND deposited=counted THEN 'TEST_MATCHED_NOT_SETTLED' ELSE 'TEST_DISCREPANCY_OPEN' END;
  INSERT INTO marketplace.home_cod_test_finance_reviews VALUES(o.id,p.id,i.amount_minor,collect,deposited,counted,result,observed);
 END IF;
 INSERT INTO marketplace.home_cod_test_action_events VALUES(o.id,p.operation,p.id,u,p_request,p.amount_minor,observed);
 RETURN jsonb_build_object('status',coalesce(result,'TEST_APPLIED'),'test_only',true,'real_cash_enabled',false,'settlement_enabled',false);
END $$;
CREATE FUNCTION marketplace.read_home_cod_test_receipt(p_order uuid) RETURNS jsonb
 LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE u uuid:=marketplace.current_auth_user_id(); owner_profile uuid; result jsonb;
BEGIN
 IF current_database() !~ '^gramsetu_stock_test_[a-f0-9]{12}$' OR u IS NULL THEN RETURN NULL; END IF;
 SELECT h.customer_profile_id INTO owner_profile FROM marketplace.city_commercial_home_checkout_orders h JOIN marketplace.home_cod_test_customer_receipts r ON r.order_id=h.order_id JOIN marketplace.customer_profiles b ON b.id=h.customer_profile_id AND b.user_id=u WHERE h.order_id=p_order AND r.buyer_id=u FOR SHARE OF h,r,b;
 IF owner_profile IS NULL OR NOT marketplace.lock_city_commercial_buyer_current(owner_profile) THEN RETURN NULL; END IF;
 SELECT jsonb_build_object('test_only',true,'receipt_id',r.receipt_id,'amount_minor',r.amount_minor,'currency',r.currency,'status','TEST_SYNTHETIC_CASH_RECEIPT_NOT_FISCAL') INTO result FROM marketplace.home_cod_test_customer_receipts r WHERE order_id=p_order AND buyer_id=u;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION marketplace.lock_home_cod_test_action_revocation(),marketplace.apply_home_cod_test_action(uuid,uuid,text,text,boolean),marketplace.read_home_cod_test_receipt(uuid) FROM PUBLIC,anonymous,authenticated;
COMMIT;
