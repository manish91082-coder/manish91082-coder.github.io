-- Disposable 0144 provider bridge contract regression. Test-only stand-ins for
-- forthcoming 0149 real checkout tables/functions, NOT proof of actual offer,
-- actor or checkout gates. Run after 0144, before actual 0149, in disposable QA.
BEGIN;
DO $$ BEGIN
 IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$'
 OR to_regclass('marketplace.city_commercial_checkout_orders') IS NOT NULL
 THEN RAISE EXCEPTION '0144_contract_fixture_requires_disposable_pre_0149_database'; END IF;
 IF (marketplace.commercial_gateway_authorize('acc_QA','test','START')->>'allowed')::boolean
 THEN RAISE EXCEPTION 'default gate unexpectedly open'; END IF;
END $$;

CREATE TABLE marketplace.city_commercial_checkout_orders(
 order_id uuid PRIMARY KEY REFERENCES marketplace.orders(id),
 customer_profile_id uuid NOT NULL REFERENCES marketplace.customer_profiles(id),
 seller_organisation_id uuid NOT NULL REFERENCES marketplace.organisations(id),
 merchant_scope_id uuid NOT NULL REFERENCES marketplace.commercial_merchant_seller_scopes(id),
 mode text NOT NULL, amount_minor bigint NOT NULL, eligible_until timestamptz NOT NULL,
 stock_reservation_id uuid NOT NULL REFERENCES marketplace.stock_reservations(id)
);
CREATE TABLE marketplace.city_commercial_seller_acceptances(order_id uuid PRIMARY KEY REFERENCES marketplace.orders(id),actor_user_id uuid NOT NULL REFERENCES neon_auth."user"(id));
CREATE FUNCTION marketplace.city_commercial_order_payment_eligible(p_order_id uuid)
RETURNS boolean LANGUAGE sql SET search_path=pg_catalog,marketplace
AS $$ SELECT EXISTS(SELECT 1 FROM marketplace.city_commercial_checkout_orders q
 JOIN marketplace.city_commercial_seller_acceptances a ON a.order_id=q.order_id
 JOIN marketplace.orders o ON o.id=q.order_id
 JOIN marketplace.stock_reservations h ON h.id=q.stock_reservation_id
 WHERE q.order_id=p_order_id AND q.eligible_until>clock_timestamp()
 AND o.order_status='SELLER_ACCEPTED' AND h.held_until>clock_timestamp() AND h.released_at IS NULL AND h.consumed_at IS NULL); $$;
CREATE FUNCTION marketplace.city_commercial_order_fulfilment_eligible(p_order_id uuid)
RETURNS boolean LANGUAGE sql SET search_path=pg_catalog,marketplace
AS $$ SELECT EXISTS(SELECT 1 FROM marketplace.city_commercial_checkout_orders q
 JOIN marketplace.city_commercial_seller_acceptances a ON a.order_id=q.order_id
 JOIN marketplace.orders o ON o.id=q.order_id
 JOIN marketplace.stock_reservations h ON h.id=q.stock_reservation_id
 WHERE q.order_id=p_order_id AND q.eligible_until>clock_timestamp()
 AND o.order_status IN('PAYMENT_PENDING','PACKED') AND h.held_until>clock_timestamp() AND h.released_at IS NULL AND h.consumed_at IS NULL); $$;

DO $$
DECLARE
 seller uuid:=gen_random_uuid(); buyer uuid:=gen_random_uuid(); foreign_user uuid:=gen_random_uuid();
 verifier uuid:=gen_random_uuid(); ops uuid:=gen_random_uuid();
 org uuid; customer uuid; site uuid; source uuid; sku uuid; origin uuid; listing uuid; lot uuid;
 merchant uuid; scope_id uuid; o uuid; line_id uuid; hold_id uuid;
 os uuid[]:=ARRAY[]::uuid[]; hs uuid[]:=ARRAY[]::uuid[]; ps uuid[]:=ARRAY[]::uuid[];
 n integer; b jsonb; c jsonb; result jsonb; claim uuid; pid uuid; ref text; receipt text; evidence jsonb;
 rid uuid; refund_event uuid; capture_event uuid; count_before integer; v_digest text:=repeat('a',64);
BEGIN
 INSERT INTO neon_auth."user"(id) VALUES(seller),(buyer),(foreign_user),(verifier),(ops);
 INSERT INTO marketplace.platform_roles(user_id,platform_role) VALUES(verifier,'VERIFIER'),(ops,'OPERATIONS_ADMIN');
 INSERT INTO marketplace.organisations(organisation_type,public_name,organisation_status,created_by)
 VALUES('SELLER','0144 synthetic contract seller','ACTIVE',seller) RETURNING id INTO org;
 INSERT INTO marketplace.organisation_members(organisation_id,user_id,member_role,membership_status) VALUES(org,seller,'OWNER','ACTIVE');
 INSERT INTO marketplace.seller_profiles(organisation_id,verification_status,verified_at) VALUES(org,'VERIFIED',clock_timestamp());
 INSERT INTO marketplace.customer_profiles(user_id) VALUES(buyer) RETURNING id INTO customer;
 INSERT INTO marketplace.inventory_locations(organisation_id,location_name,district,location_status)
 VALUES(org,'0144 synthetic lot','Ujjain','ACTIVE') RETURNING id INTO site;
 INSERT INTO marketplace.producer_sites(organisation_id,village,district,site_status) VALUES(org,'fixture','Ujjain','VERIFIED') RETURNING id INTO source;
 INSERT INTO marketplace.product_skus(sku_code,product_name,category_code,product_status)
 VALUES('0144-TEST-'||org,'Synthetic stock','ART','DRAFT') RETURNING id INTO sku;
 INSERT INTO marketplace.origin_claims(organisation_id,producer_site_id,product_sku_id,activity_claim,village,district,claim_status)
 VALUES(org,source,sku,'MADE','fixture','Ujjain','VERIFIED') RETURNING id INTO origin;
 INSERT INTO marketplace.seller_listings(organisation_id,product_sku_id,origin_claim_id,unit_price,listing_status)
 VALUES(org,sku,origin,25,'DRAFT') RETURNING id INTO listing;
 INSERT INTO marketplace.inventory_lots(organisation_id,product_sku_id,inventory_location_id,lot_code,quantity_received,quantity_available,lot_status)
 VALUES(org,sku,site,'0144-fixture',50,44,'AVAILABLE') RETURNING id INTO lot;

 INSERT INTO marketplace.commercial_merchant_accounts(provider,mode,provider_account_id,agreement_sha256,verified_by,approved_by,verified_at,approved_at,sales_enabled,verification_enabled)
 VALUES('RAZORPAY','test','acc_QA',v_digest,verifier,ops,clock_timestamp(),clock_timestamp(),true,true) RETURNING id INTO merchant;
 INSERT INTO marketplace.commercial_merchant_seller_scopes(merchant_account_id,seller_organisation_id,agreement_sha256,verified_by,approved_by,verified_at,approved_at,active)
 VALUES(merchant,org,v_digest,verifier,ops,clock_timestamp(),clock_timestamp(),true) RETURNING id INTO scope_id;
 IF NOT marketplace.commercial_merchant_scope_is_current(scope_id,org,'test',true)
  OR marketplace.commercial_merchant_scope_is_current(scope_id,org,'live',true)
  OR NOT (marketplace.commercial_gateway_authorize('acc_QA','test','START')->>'allowed')::boolean
 THEN RAISE EXCEPTION 'merchant scope/test mode gate mismatch'; END IF;
 IF has_function_privilege('authenticated','marketplace.commercial_gateway_claim_intent(uuid,uuid,text,text)','EXECUTE')
 OR has_function_privilege('anonymous','marketplace.commercial_gateway_record_evidence(text,text,text,text,text,uuid,uuid,jsonb)','EXECUTE')
 OR has_table_privilege('authenticated','marketplace.commercial_capture_journal','SELECT')
 THEN RAISE EXCEPTION 'commercial client ACL leak'; END IF;

 FOR n IN 1..6 LOOP
  INSERT INTO marketplace.orders(order_number,customer_profile_id,seller_organisation_id,delivery_address_snapshot,subtotal,tax_total,delivery_fee,grand_total,order_status,idempotency_key)
  VALUES(CASE WHEN n=6 THEN 'GS-FRANCHISE-QA-' ELSE 'GS-COMMERCIAL-QA-' END||org||'-'||n,customer,org,'{}',25,0,5,30,'SELLER_ACCEPTED','0144-contract:'||org||':'||n)
  RETURNING id INTO o;
  INSERT INTO marketplace.order_lines(order_id,product_sku_id,seller_listing_id,product_name_snapshot,sku_code_snapshot,quantity,unit_price_snapshot,line_total)
  VALUES(o,sku,listing,'fixture','fixture',1,25,25) RETURNING id INTO line_id;
  INSERT INTO marketplace.stock_reservations(order_line_id,inventory_lot_id,quantity,held_until)
  VALUES(line_id,lot,1,clock_timestamp()+interval '10 minutes') RETURNING id INTO hold_id;
  INSERT INTO marketplace.city_commercial_checkout_orders VALUES(o,customer,org,scope_id,'test',3000,clock_timestamp()+interval '10 minutes',hold_id);
  INSERT INTO marketplace.city_commercial_seller_acceptances VALUES(o,seller);
  os:=array_append(os,o); hs:=array_append(hs,hold_id);
 END LOOP;

 -- wrong owner, sandbox prefix and no duplicate canonical payment.
 BEGIN PERFORM marketplace.commercial_gateway_claim_intent(foreign_user,os[1],'acc_QA','test');
  RAISE EXCEPTION 'wrong buyer accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM marketplace.commercial_gateway_claim_intent(buyer,os[6],'acc_QA','test');
  RAISE EXCEPTION 'sandbox promotion accepted'; EXCEPTION WHEN object_not_in_prerequisite_state THEN NULL; END;
 FOR n IN 1..5 LOOP
   b:=marketplace.commercial_gateway_claim_intent(buyer,os[n],'acc_QA','test');
   IF b->>'state' IS DISTINCT FROM 'CLAIMED' OR (b->>'amountMinor')::bigint<>3000 THEN RAISE EXCEPTION 'unexpected claim %',b; END IF;
   pid:=(b->>'paymentId')::uuid; claim:=(b->>'claimId')::uuid;
   ps:=array_append(ps,pid);
   c:=marketplace.commercial_gateway_claim_intent(buyer,os[n],'acc_QA','test');
   IF c->>'state' IS DISTINCT FROM 'WORKING' OR c->>'paymentId' IS DISTINCT FROM b->>'paymentId'
      OR (SELECT count(*) FROM marketplace.payments WHERE order_id=os[n])<>1 THEN RAISE EXCEPTION 'duplicate claim %',c; END IF;
   receipt:='gs_'||left(encode(sha256(convert_to(pid::text,'UTF8')),'hex'),36);
   ref:='order_QA'||n;
   IF n=2 THEN
     PERFORM marketplace.commercial_gateway_mark_ambiguous(pid,claim,'acc_QA','test',ref);
     IF marketplace.commercial_gateway_claim_intent(buyer,os[n],'acc_QA','test')->>'state'<>'REVIEW' THEN RAISE EXCEPTION 'ambiguous claim retried'; END IF;
     BEGIN UPDATE marketplace.stock_reservations SET released_at=clock_timestamp(),release_reason='EXPIRED' WHERE id=hs[n];
       RAISE EXCEPTION 'ambiguous payment allowed stock release';
       EXCEPTION WHEN object_not_in_prerequisite_state THEN NULL; END;
   ELSE
     c:=marketplace.commercial_gateway_complete_intent(pid,claim,'acc_QA','test',ref,'created',receipt);
     IF c->>'state' IS DISTINCT FROM 'OPEN' OR c->>'providerOrderId' IS DISTINCT FROM ref
       OR marketplace.commercial_gateway_claim_intent(buyer,os[n],'acc_QA','test')->>'paymentId' IS DISTINCT FROM b->>'paymentId'
       THEN RAISE EXCEPTION 'canonical binding failure %',c; END IF;
   END IF;
 END LOOP;
 IF (SELECT count(*) FROM marketplace.payments WHERE order_id=ANY(os))<>5 THEN RAISE EXCEPTION 'duplicate canonical payments'; END IF;
 IF marketplace.commercial_gateway_find_buyer_intent(foreign_user,os[1],'acc_QA','test') IS NOT NULL
 THEN RAISE EXCEPTION 'foreign payment binding visible'; END IF;

 -- Verified exact capture becomes one canonical journal and pack-eligible; retries
 -- or forged header aliases do not create a second posting. Canonical paid state
 -- is set only by this private trusted evidence transaction.
 evidence:=jsonb_build_object('providerPaymentId','pay_QA1','providerOrderId','order_QA1','amountMinor',3000,'currency','INR',
  'providerState','captured','captured',true,'amountRefundedMinor',0,'captureCandidate',false);
 result:=marketplace.commercial_gateway_record_evidence('acc_QA','test','PAYMENT_FETCH','evt1',repeat('1',64),ps[1],os[1],evidence);
 IF result->>'result'<>'COMMITTED' OR NOT marketplace.commercial_payment_ready_for_fulfilment(os[1]) THEN RAISE EXCEPTION 'exact capture not eligible %',result; END IF;
 IF (SELECT payment_status FROM marketplace.payments WHERE id=ps[1])<>'CAPTURED' THEN RAISE EXCEPTION 'canonical paid state missing'; END IF;
 IF marketplace.commercial_gateway_record_evidence('acc_QA','test','PAYMENT_FETCH','evt1',repeat('1',64),ps[1],os[1],evidence)->>'result'<>'DUPLICATE'
 OR marketplace.commercial_gateway_record_evidence('acc_QA','test','PAYMENT_FETCH','different_header',repeat('1',64),ps[1],os[1],evidence)->>'result'<>'DUPLICATE'
 THEN RAISE EXCEPTION 'provider event replay not deduped'; END IF;
 BEGIN PERFORM marketplace.commercial_gateway_record_evidence('acc_QA','test','PAYMENT_FETCH','evt1',repeat('2',64),ps[1],os[1],evidence);
   RAISE EXCEPTION 'event id digest conflict accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 PERFORM marketplace.commercial_gateway_record_evidence('acc_QA','test','CHECKOUT_FETCH','callback_1',repeat('3',64),ps[1],os[1],evidence);
 IF (SELECT count(*) FROM marketplace.commercial_capture_journal WHERE payment_id=ps[1])<>1 THEN RAISE EXCEPTION 'capture double posted'; END IF;
 UPDATE marketplace.orders SET order_status='PACKED' WHERE id=os[1];
 IF NOT marketplace.commercial_payment_ready_for_fulfilment(os[1]) THEN RAISE EXCEPTION 'valid packed order not recheckable'; END IF;
 -- Additional actual capture is suspense, blocks handover without making another order.
 result:=marketplace.commercial_gateway_record_evidence('acc_QA','test','PAYMENT_FETCH','evt_extra',repeat('4',64),ps[1],os[1],
  evidence||jsonb_build_object('providerPaymentId','pay_QA1EXTRA'));
 IF result->>'result'<>'REVIEW' OR marketplace.commercial_payment_ready_for_fulfilment(os[1])
  OR (SELECT count(*) FROM marketplace.commercial_capture_journal WHERE payment_id=ps[1])<>2
  OR (SELECT count(*) FROM marketplace.commercial_capture_journal WHERE payment_id=ps[1] AND credit_account='PAYMENT_REVIEW_SUSPENSE')<>1
 THEN RAISE EXCEPTION 'additional capture not guarded'; END IF;

 -- Ambiguous intent capture is suspense. OPEN unpaid expired hold may release,
 -- but verified late capture cannot authorize fulfilment.
 FOR n IN 2..3 LOOP
   IF n=3 THEN
     UPDATE marketplace.stock_reservations SET held_until=clock_timestamp()-interval '1 minute' WHERE id=hs[n];
     UPDATE marketplace.city_commercial_checkout_orders SET eligible_until=clock_timestamp()-interval '1 minute' WHERE order_id=os[n];
     SELECT order_line_id INTO line_id FROM marketplace.stock_reservations WHERE id=hs[n];
     PERFORM marketplace.release_order_line_stock(line_id);
     IF NOT EXISTS(SELECT 1 FROM marketplace.stock_reservations WHERE id=hs[n] AND released_at IS NOT NULL) THEN RAISE EXCEPTION 'expired unpaid hold not released'; END IF;
   END IF;
   result:=marketplace.commercial_gateway_record_evidence('acc_QA','test','PAYMENT_FETCH','evt_late'||n,repeat(n::text,64),ps[n],os[n],
   evidence||jsonb_build_object('providerPaymentId','pay_QA'||n,'providerOrderId','order_QA'||n));
   IF result->>'result'<>'REVIEW' OR marketplace.commercial_payment_ready_for_fulfilment(os[n])
     OR NOT EXISTS(SELECT 1 FROM marketplace.commercial_capture_journal WHERE payment_id=ps[n] AND credit_account='PAYMENT_REVIEW_SUSPENSE')
   THEN RAISE EXCEPTION 'late/ambiguous capture not suspense'; END IF;
 END LOOP;

 -- Real-compatible refund journal only for an already approved canonical binding.
 evidence:=evidence||jsonb_build_object('providerPaymentId','pay_QA4','providerOrderId','order_QA4');
 PERFORM marketplace.commercial_gateway_record_evidence('acc_QA','test','PAYMENT_FETCH','evt_pay4',repeat('5',64),ps[4],os[4],evidence);
 SELECT payment_event_id INTO STRICT capture_event FROM marketplace.commercial_capture_journal WHERE payment_id=ps[4];
 INSERT INTO marketplace.refunds(payment_id,order_id,amount,refund_status,provider_refund_reference,idempotency_key)
  VALUES(ps[4],os[4],25,'PROCESSING','rfnd_QA4','0144-refund-1') RETURNING id INTO rid;
 INSERT INTO marketplace.commercial_refund_bindings(refund_id,capture_event_id,merchant_account_id,provider_refund_id,approved_by,approved_at,approval_sha256)
  VALUES(rid,capture_event,merchant,'rfnd_QA4',ops,clock_timestamp(),v_digest);
 IF marketplace.commercial_gateway_find_refund_binding(ps[4],rid,NULL,'acc_QA','test')->>'refundId'<>rid::text THEN RAISE EXCEPTION 'approved refund binding not read'; END IF;
 evidence:=evidence||jsonb_build_object('amountRefundedMinor',2500,'providerRefundId','rfnd_QA4','refundId',rid,
  'refundMinor',2500,'refundCurrency','INR','refundState','processed','refundCandidate',false);
 PERFORM marketplace.commercial_gateway_record_evidence('acc_QA','test','REFUND_FETCH','evt_ref4',repeat('6',64),ps[4],os[4],evidence);
 IF (SELECT payment_status FROM marketplace.payments WHERE id=ps[4])<>'PARTIALLY_REFUNDED'
 OR (SELECT refund_status FROM marketplace.refunds WHERE id=rid)<>'REFUNDED'
 OR (SELECT sum(amount_minor) FROM marketplace.commercial_refund_journal j WHERE j.refund_id=rid) IS DISTINCT FROM 2500::numeric
 OR marketplace.commercial_payment_ready_for_fulfilment(os[4])
 THEN RAISE EXCEPTION 'canonical refund journal mismatch'; END IF;

 -- Authenticated provider amount mismatch is recorded, never paid/fulfilled.
 result:=marketplace.commercial_gateway_record_evidence('acc_QA','test','PAYMENT_FETCH','evt_amount_mismatch',repeat('7',64),ps[5],os[5],
 jsonb_build_object('providerPaymentId','pay_QA5','providerOrderId','order_QA5','amountMinor',3100,'currency','INR','providerState','captured','captured',true,'amountRefundedMinor',0));
 IF result->>'result'<>'REVIEW' OR marketplace.commercial_payment_ready_for_fulfilment(os[5])
 OR NOT EXISTS(SELECT 1 FROM marketplace.commercial_capture_journal WHERE payment_id=ps[5] AND amount_minor=3100 AND credit_account='PAYMENT_REVIEW_SUSPENSE')
 THEN RAISE EXCEPTION 'amount mismatch incorrectly allocated'; END IF;
 BEGIN UPDATE marketplace.commercial_capture_journal SET amount_minor=1 WHERE payment_id=ps[5];
   RAISE EXCEPTION 'immutable capture rewritten'; EXCEPTION WHEN object_not_in_prerequisite_state THEN NULL; END;

 UPDATE marketplace.commercial_merchant_accounts SET sales_enabled=false WHERE id=merchant;
 IF (marketplace.commercial_gateway_authorize('acc_QA','test','START')->>'allowed')::boolean
 OR NOT (marketplace.commercial_gateway_authorize('acc_QA','test','VERIFY')->>'allowed')::boolean
 THEN RAISE EXCEPTION 'sales stop blocked verification or enabled checkout'; END IF;
 RAISE NOTICE 'PASS 0144 disposable provider ledger contract: durable binding, no sandbox upgrade, ACL, capture/replay, suspense, expiry guard, partial refund and merchant stop';
END $$;
ROLLBACK;
