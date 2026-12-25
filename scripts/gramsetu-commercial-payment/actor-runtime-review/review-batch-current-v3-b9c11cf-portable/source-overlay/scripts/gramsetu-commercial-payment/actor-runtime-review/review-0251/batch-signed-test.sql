-- Independently scoped, detached TEST batch buyer and seller ACCEPT/read.
BEGIN;
DO $$BEGIN IF current_database()!~'^gramsetu_stock_test_[a-f0-9]{12}$' OR gramsetu_actor_private.reviewed_actor_wiring() OR gramsetu_ops_private.reviewed_wiring() THEN RAISE EXCEPTION 'closed disposable only';END IF;END$$;
CREATE ROLE gs_test_batch_buyer NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE ROLE gs_test_batch_seller NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE ROLE gs_test_batch_worker NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE ROLE gs_test_batch_counter NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE ROLE gs_test_batch_finance NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE ROLE gs_test_batch_support NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE ROLE gs_test_batch_ops NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE ROLE gs_test_batch_quality_inspector NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE ROLE gs_test_batch_quality_reviewer NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE SCHEMA gramsetu_batch_test_private;
CREATE SCHEMA gramsetu_batch_test_runtime;
REVOKE ALL ON SCHEMA gramsetu_batch_test_private,gramsetu_batch_test_runtime FROM PUBLIC,anonymous,authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA gramsetu_batch_test_private REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA gramsetu_batch_test_runtime REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
CREATE TABLE gramsetu_batch_test_private.profile(id uuid PRIMARY KEY,body jsonb NOT NULL,key bytea NOT NULL CHECK(octet_length(key)=32),rk bytea NOT NULL CHECK(octet_length(rk)=32),ak bytea NOT NULL CHECK(octet_length(ak)=32),rm text NOT NULL,am text NOT NULL,CHECK(key<>rk AND key<>ak AND rk<>ak));
CREATE TABLE gramsetu_batch_test_private.revocation(profile_id uuid PRIMARY KEY REFERENCES gramsetu_batch_test_private.profile(id));
CREATE TABLE gramsetu_batch_test_private.v3_dispatch(order_id uuid NOT NULL,return_id uuid NOT NULL,operation text NOT NULL CHECK(operation IN('RETURN_REQUEST','RETURN_REVIEW','RETURN_RECEIVE','REFUND_FINANCE','SUPPORT_OPEN','SUPPORT_ASSIGN','SUPPORT_START','SUPPORT_RESOLVE','SUPPORT_CLOSE')),actor uuid NOT NULL,profile_id uuid NOT NULL REFERENCES gramsetu_batch_test_private.profile(id),request_id uuid NOT NULL UNIQUE,args_sha256 text NOT NULL CHECK(args_sha256~'^[a-f0-9]{64}$'),PRIMARY KEY(order_id,return_id,operation));
ALTER TABLE gramsetu_batch_test_private.v3_dispatch ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON gramsetu_batch_test_private.v3_dispatch FROM PUBLIC,anonymous,authenticated;
CREATE TRIGGER immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON gramsetu_batch_test_private.v3_dispatch FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();
CREATE TABLE gramsetu_batch_test_private.used_nonce(profile_id uuid NOT NULL REFERENCES gramsetu_batch_test_private.profile(id),nonce uuid NOT NULL,PRIMARY KEY(profile_id,nonce));
CREATE TABLE gramsetu_batch_test_private.payment_confirmation(order_id uuid PRIMARY KEY,batch_request uuid NOT NULL,buyer uuid NOT NULL,profile_id uuid NOT NULL REFERENCES gramsetu_batch_test_private.profile(id),amount_minor integer NOT NULL CHECK(amount_minor=3000));
CREATE TABLE gramsetu_batch_test_private.recovery_binding(profile_id uuid NOT NULL REFERENCES gramsetu_batch_test_private.profile(id),order_id uuid NOT NULL,request_id uuid NOT NULL,session_sha text NOT NULL CHECK(session_sha~'^[a-f0-9]{64}$'),evidence_sha text NOT NULL CHECK(evidence_sha~'^[a-f0-9]{64}$'),PRIMARY KEY(order_id,request_id),UNIQUE(evidence_sha));
DO $$DECLARE n text;BEGIN FOREACH n IN ARRAY ARRAY['profile','revocation','used_nonce','payment_confirmation','recovery_binding'] LOOP EXECUTE format('ALTER TABLE gramsetu_batch_test_private.%I ENABLE ROW LEVEL SECURITY',n);EXECUTE format('REVOKE ALL ON gramsetu_batch_test_private.%I FROM PUBLIC,anonymous,authenticated,gs_test_batch_buyer,gs_test_batch_seller,gs_test_batch_worker,gs_test_batch_counter,gs_test_batch_finance,gs_test_batch_support,gs_test_batch_ops,gs_test_batch_quality_inspector,gs_test_batch_quality_reviewer',n);EXECUTE format('CREATE TRIGGER immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON gramsetu_batch_test_private.%I FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite()',n);END LOOP;END$$;
CREATE FUNCTION gramsetu_batch_test_private.revoke_lock() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$BEGIN PERFORM 1 FROM gramsetu_batch_test_private.profile WHERE id=NEW.profile_id FOR UPDATE;RETURN NEW;END$$;
CREATE TRIGGER lock_revoke BEFORE INSERT ON gramsetu_batch_test_private.revocation FOR EACH ROW EXECUTE FUNCTION gramsetu_batch_test_private.revoke_lock();
CREATE FUNCTION gramsetu_batch_test_private.binding(p_id uuid) RETURNS gramsetu_batch_test_private.profile LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE p gramsetu_batch_test_private.profile;b jsonb;msg text;act uuid;rv uuid;ap uuid;n bigint:=floor(extract(epoch FROM clock_timestamp()));
BEGIN
 IF session_user NOT IN('gs_test_batch_buyer','gs_test_batch_seller','gs_test_batch_worker','gs_test_batch_counter','gs_test_batch_finance','gs_test_batch_support','gs_test_batch_ops','gs_test_batch_quality_inspector','gs_test_batch_quality_reviewer') OR current_database()!~'^gramsetu_stock_test_[a-f0-9]{12}$' THEN RAISE EXCEPTION 'BATCH lane denied' USING ERRCODE='42501';END IF;
 SELECT * INTO p FROM gramsetu_batch_test_private.profile WHERE id=p_id FOR SHARE;b:=p.body;
 IF p.id IS NULL OR jsonb_typeof(b) IS DISTINCT FROM 'object' OR (SELECT count(*) FROM jsonb_object_keys(b))<>24 OR NOT b ?& ARRAY['id','actor','session','role','operation','batchRequest','scopeA','slotA','scopeB','slotB','order','returnId','ticketId','supportRequest','assignee','source','archive','runtime','manifest','origin','db','reviewer','approver','expiry'] OR b->>'id' IS DISTINCT FROM p.id::text OR coalesce(b->>'session','')!~'^[a-f0-9]{64}$' OR b->>'source' IS DISTINCT FROM 'b9c11cf26ae57739cb928cbacc5754c87ca0b3be' OR b->>'archive' IS DISTINCT FROM '94683e2b7876dd2fcfadfebe2118165d0e7246670d8ba4d3e388e9b3f05f14d9' OR b->>'runtime' IS DISTINCT FROM 'e492a99d12318a7df1da931169fd393259e648dfc61e32ec70d7d9e8e4b64993' OR b->>'manifest' IS DISTINCT FROM '84835d37d8525e68ee1eba8cec16c8dd02e32ed7b14953b3c0df1e3fdcb9f409' OR b->>'origin' IS DISTINCT FROM 'https://gs-batch-review.invalid' OR b->>'db' IS DISTINCT FROM current_database() OR b->>'expiry' IS NULL OR (b->>'expiry')::bigint<=n OR (b->>'expiry')::bigint>n+900 OR EXISTS(SELECT 1 FROM gramsetu_batch_test_private.revocation WHERE profile_id=p.id)
 OR NOT coalesce((session_user='gs_test_batch_buyer' AND b->>'role'='BUYER' AND b->>'operation' IN('SUBMIT','STATUS','PAY_CONFIRM','RECEIPT','RECOVER','RETURN_REQUEST','RETURN_STATUS','SUPPORT_OPEN','SUPPORT_CLOSE','SUPPORT_STATUS')) OR (session_user='gs_test_batch_seller' AND b->>'role'='SELLER' AND b->>'operation' IN('ACCEPT','DECLINE_READ','PACK','RETURN_REVIEW')) OR (session_user='gs_test_batch_worker' AND b->>'role'='WORKER' AND b->>'operation' IN('CAPTURE','REFUND_WORKER')) OR (session_user='gs_test_batch_counter' AND b->>'role'='COUNTER' AND b->>'operation' IN('HANDOVER','RETURN_RECEIVE')) OR (session_user='gs_test_batch_finance' AND b->>'role'='FINANCE' AND b->>'operation'='REFUND_FINANCE') OR (session_user='gs_test_batch_ops' AND b->>'role'='OPS' AND b->>'operation'='SUPPORT_ASSIGN') OR (session_user='gs_test_batch_support' AND b->>'role'='SUPPORT' AND b->>'operation' IN('SUPPORT_START','SUPPORT_RESOLVE')) OR (session_user='gs_test_batch_quality_inspector' AND b->>'role'='QUALITY_INSPECTOR' AND b->>'operation'='QUALITY_INSPECT') OR (session_user='gs_test_batch_quality_reviewer' AND b->>'role'='QUALITY_REVIEWER' AND b->>'operation'='QUALITY_HOLD'),false) THEN RAISE EXCEPTION 'BATCH scope denied' USING ERRCODE='42501';END IF;
 act:=(b->>'actor')::uuid;rv:=(b->>'reviewer')::uuid;ap:=(b->>'approver')::uuid;
 IF act IS NULL OR rv IS NULL OR ap IS NULL OR act IN(rv,ap) OR rv=ap
 OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=rv AND platform_role='VERIFIER' AND revoked_at IS NULL FOR SHARE)
 OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=ap AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL FOR SHARE)
 OR NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_offer_scopes a JOIN marketplace.seller_listings al ON al.id=a.listing_id JOIN marketplace.city_commercial_offer_scopes z ON z.id=(b->>'scopeB')::uuid JOIN marketplace.seller_listings zl ON zl.id=z.listing_id WHERE a.id=(b->>'scopeA')::uuid AND a.mode='test' AND z.mode='test' AND a.pincode='456001' AND z.pincode='456001' AND al.organisation_id<>zl.organisation_id AND a.merchant_scope_id<>z.merchant_scope_id FOR SHARE OF a,z,al,zl)
 THEN RAISE EXCEPTION 'BATCH exact reviewers/scope denied' USING ERRCODE='42501';END IF;
 IF b->>'operation'<>'SUBMIT' AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_pickup_batches ba JOIN marketplace.city_commercial_pickup_batch_orders a ON a.batch_id=ba.id JOIN marketplace.city_commercial_pickup_batch_orders z ON z.batch_id=ba.id WHERE ba.request_id=(b->>'batchRequest')::uuid AND ba.mode='test' AND ba.order_count=2 AND a.offer_scope_id=(b->>'scopeA')::uuid AND a.pickup_slot_id=(b->>'slotA')::uuid AND z.offer_scope_id=(b->>'scopeB')::uuid AND z.pickup_slot_id=(b->>'slotB')::uuid AND a.order_id<>z.order_id AND a.seller_organisation_id<>z.seller_organisation_id AND a.merchant_scope_id<>z.merchant_scope_id AND (b->>'role'<>'BUYER' OR ba.buyer_user_id=act) FOR SHARE OF ba,a,z)
 THEN RAISE EXCEPTION 'BATCH exact existing scope/slot denied' USING ERRCODE='42501';END IF;
 IF b->>'role'='SELLER' AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_pickup_batch_orders bo JOIN marketplace.city_commercial_pickup_batches ba ON ba.id=bo.batch_id JOIN marketplace.organisation_members m ON m.organisation_id=bo.seller_organisation_id WHERE bo.order_id=(b->>'order')::uuid AND ba.request_id=(b->>'batchRequest')::uuid AND bo.offer_scope_id IN((b->>'scopeA')::uuid,(b->>'scopeB')::uuid) AND m.user_id=act AND m.membership_status='ACTIVE' AND m.member_role IN('OWNER','ADMIN','SELLER_OPERATOR') FOR SHARE OF bo,ba,m) THEN RAISE EXCEPTION 'BATCH seller current order denied' USING ERRCODE='42501';END IF;
 IF b->>'role' IN('WORKER','FINANCE') AND NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=act AND platform_role='FINANCE' AND revoked_at IS NULL FOR SHARE) THEN RAISE EXCEPTION 'BATCH worker current denied' USING ERRCODE='42501';END IF;
 IF b->>'operation' IN('PAY_CONFIRM','RECEIPT','CAPTURE','RECOVER','PACK','HANDOVER','RETURN_REQUEST','RETURN_REVIEW','RETURN_RECEIVE','RETURN_STATUS','REFUND_FINANCE','REFUND_WORKER','QUALITY_INSPECT','QUALITY_HOLD','SUPPORT_OPEN','SUPPORT_ASSIGN','SUPPORT_START','SUPPORT_RESOLVE','SUPPORT_CLOSE','SUPPORT_STATUS') AND NOT EXISTS(
  SELECT 1 FROM marketplace.city_commercial_pickup_batches ba JOIN marketplace.city_commercial_pickup_batch_orders bo ON bo.batch_id=ba.id
  JOIN marketplace.city_commercial_pickup_batch_orders bz ON bz.batch_id=ba.id
  JOIN marketplace.orders o ON o.id=bo.order_id JOIN marketplace.orders z ON z.id=bz.order_id
  JOIN marketplace.city_commercial_checkout_orders c ON c.order_id=o.id JOIN marketplace.city_commercial_checkout_orders cz ON cz.order_id=z.id
  WHERE ba.request_id=(b->>'batchRequest')::uuid AND bo.order_id=(b->>'order')::uuid AND bo.offer_scope_id=(b->>'scopeA')::uuid AND bz.offer_scope_id=(b->>'scopeB')::uuid
  AND c.amount_minor=3000 AND cz.amount_minor=3000 AND c.mode='test' AND cz.mode='test' AND z.order_status='SELLER_REJECTED'
  AND o.order_status IN('SELLER_ACCEPTED','PAYMENT_PENDING','PAID','PAYMENT_CONFIRMED','PACKED','DELIVERED','RETURN_REQUESTED') AND NOT EXISTS(SELECT FROM marketplace.payments p0 WHERE p0.order_id=z.id)
  FOR SHARE OF ba,bo,bz,o,z,c,cz) THEN RAISE EXCEPTION 'BATCH accepted-only order scope denied' USING ERRCODE='42501';END IF;
 IF b->>'role'='COUNTER' AND NOT EXISTS(SELECT FROM marketplace.city_commercial_checkout_orders c JOIN marketplace.city_commercial_offer_scopes s ON s.id=c.offer_scope_id JOIN marketplace.organisation_members m ON m.id=s.counter_member_id WHERE c.order_id=(b->>'order')::uuid AND m.user_id=act AND m.membership_status='ACTIVE' AND m.member_role IN('OWNER','ADMIN','PARTNER_OPERATOR') FOR SHARE OF c,s,m) THEN RAISE EXCEPTION 'BATCH exact current counter denied' USING ERRCODE='42501';END IF;
 IF b->>'operation' IN('RETURN_REQUEST','RETURN_REVIEW','RETURN_RECEIVE','RETURN_STATUS','REFUND_FINANCE','REFUND_WORKER','QUALITY_INSPECT','QUALITY_HOLD','SUPPORT_OPEN','SUPPORT_ASSIGN','SUPPORT_START','SUPPORT_RESOLVE','SUPPORT_CLOSE','SUPPORT_STATUS') THEN
  IF NOT EXISTS(SELECT FROM marketplace.city_commercial_return_policies pol JOIN marketplace.city_commercial_checkout_orders co ON co.offer_scope_id=pol.offer_scope_id WHERE co.order_id=(b->>'order')::uuid AND pol.terms_sha256=co.reviewed_quote->>'terms_sha256' AND pol.return_collection_fee_minor=0 AND pol.pickup_fee_refund_rule='ON_FULL_ORDER_RETURN' AND pol.recorded_at<=co.created_at AND pol.approved_at<=co.created_at AND pol.valid_until>=co.created_at FOR SHARE OF pol,co) THEN RAISE EXCEPTION 'BATCH proposed full original fee policy required before purchase' USING ERRCODE='42501';END IF;
  IF b->>'returnId' IS NULL OR (b->>'operation'<>'RETURN_REQUEST' AND NOT EXISTS(SELECT FROM marketplace.returns r WHERE r.id=(b->>'returnId')::uuid AND r.order_id=(b->>'order')::uuid FOR SHARE)) THEN RAISE EXCEPTION 'BATCH exact return denied' USING ERRCODE='42501';END IF;
 ELSIF b->>'returnId' IS NOT NULL THEN RAISE EXCEPTION 'BATCH unexpected return scope' USING ERRCODE='42501';END IF;
 IF b->>'role' IN('OPS','SUPPORT') AND NOT EXISTS(SELECT FROM marketplace.platform_roles WHERE user_id=act AND platform_role=CASE WHEN b->>'role'='OPS' THEN 'OPERATIONS_ADMIN' ELSE 'SUPPORT' END AND revoked_at IS NULL FOR SHARE) THEN RAISE EXCEPTION 'BATCH support current role denied' USING ERRCODE='42501';END IF;
 IF b->>'operation' LIKE 'SUPPORT_%' THEN
  IF b->>'supportRequest' IS NULL OR (b->>'operation'='SUPPORT_OPEN')<>(b->>'ticketId' IS NULL) OR (b->>'operation'='SUPPORT_ASSIGN')<>(b->>'assignee' IS NOT NULL) THEN RAISE EXCEPTION 'BATCH support exact packet denied' USING ERRCODE='42501';END IF;
  IF b->>'operation'<>'SUPPORT_OPEN' AND NOT EXISTS(SELECT FROM marketplace.city_commercial_support_cases c JOIN marketplace.support_tickets t ON t.id=c.ticket_id JOIN marketplace.city_commercial_pickup_batches ba ON ba.request_id=(b->>'batchRequest')::uuid WHERE c.ticket_id=(b->>'ticketId')::uuid AND c.request_id=(b->>'supportRequest')::uuid AND c.order_id=(b->>'order')::uuid AND c.owner_user_id=ba.buyer_user_id AND c.category='RETURN' AND c.mode='test' AND (b->>'role'<>'SUPPORT' OR t.assigned_to=act) FOR SHARE OF c,t,ba) THEN RAISE EXCEPTION 'BATCH support case denied' USING ERRCODE='42501';END IF;
 ELSIF b->>'ticketId' IS NOT NULL OR b->>'supportRequest' IS NOT NULL OR b->>'assignee' IS NOT NULL THEN RAISE EXCEPTION 'BATCH unexpected support scope' USING ERRCODE='42501';END IF;
 IF b->>'role' IN('QUALITY_INSPECTOR','QUALITY_REVIEWER') AND EXISTS(SELECT FROM marketplace.city_commercial_return_requests q JOIN marketplace.city_commercial_return_reviews v ON v.return_id=q.return_id JOIN marketplace.city_commercial_return_receipt_attestations t ON t.return_id=q.return_id WHERE q.return_id=(b->>'returnId')::uuid AND act IN(q.actor_user_id,v.reviewer_user_id,t.receiver_user_id) FOR SHARE OF q,v,t) THEN RAISE EXCEPTION 'BATCH quality independence denied' USING ERRCODE='42501';END IF;
 msg:='GS-TEST-PICKUP-BATCH-PROFILE-v1|'||gramsetu_actor_private.canonical_arg(b)||'|'||encode(sha256(p.key),'hex');
 IF encode(gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),p.rk,'sha256'),'hex') IS DISTINCT FROM p.rm OR encode(gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),p.ak,'sha256'),'hex') IS DISTINCT FROM p.am THEN RAISE EXCEPTION 'BATCH independent review denied' USING ERRCODE='42501';END IF;
 RETURN p;
END$$;
CREATE FUNCTION gramsetu_batch_test_runtime.challenge(p_profile uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$DECLARE p gramsetu_batch_test_private.profile:=gramsetu_batch_test_private.binding(p_profile);BEGIN RETURN (p.body-ARRAY['reviewer','approver'])||jsonb_build_object('xid',pg_current_xact_id()::text,'pid',pg_backend_pid());END$$;
CREATE FUNCTION gramsetu_batch_test_runtime.execute(p_profile uuid,p_actor uuid,p_session text,p_op text,p_args jsonb,p_nonce uuid,p_expiry bigint,p_mac text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE p gramsetu_batch_test_private.profile:=gramsetu_batch_test_private.binding(p_profile);b jsonb:=p.body;n bigint:=floor(extract(epoch FROM clock_timestamp()));h text;msg text;prev text;v jsonb;receipt jsonb;rows jsonb;ord uuid:=(b->>'order')::uuid;batchreq uuid:=(b->>'batchRequest')::uuid;sa uuid:=(b->>'scopeA')::uuid;sb uuid:=(b->>'scopeB')::uuid;slota uuid:=(b->>'slotA')::uuid;slotb uuid:=(b->>'slotB')::uuid;pay_owner uuid;acc text;pid uuid;claimid uuid;providerord text;providerpay text;idem text;pay_result jsonb;conf gramsetu_batch_test_private.payment_confirmation;ret uuid:=(b->>'returnId')::uuid;refundid uuid;refund_ref text;refund_receipt text;rquote jsonb;worker_view jsonb;ref_evidence jsonb;workqueue jsonb;ticket uuid:=(b->>'ticketId')::uuid;supportreq uuid:=(b->>'supportRequest')::uuid;supportassignee uuid:=(b->>'assignee')::uuid;history jsonb;supportstate jsonb;remedy jsonb;inspection marketplace.return_inspections;disposition marketplace.return_dispositions;
BEGIN
 IF p_actor::text IS DISTINCT FROM b->>'actor' OR p_session IS DISTINCT FROM b->>'session' OR p_nonce IS NULL OR p_expiry IS NULL OR p_expiry<=n OR p_expiry>least(n+20,(b->>'expiry')::bigint) OR coalesce(p_mac,'')!~'^[0-9a-f]{64}$' OR jsonb_typeof(p_args) IS DISTINCT FROM 'object' OR octet_length(gramsetu_actor_private.canonical_arg(p_args))>16384 THEN RAISE EXCEPTION 'BATCH actor proof denied' USING ERRCODE='42501';END IF;
 h:=encode(sha256(convert_to(gramsetu_actor_private.canonical_arg(p_args),'UTF8')),'hex');msg:=concat_ws('|','GS-TEST-PICKUP-BATCH-CALL-v1',p.id,b->>'actor',b->>'session',b->>'source',b->>'archive',b->>'runtime',b->>'manifest',b->>'origin',b->>'db',pg_current_xact_id()::text,pg_backend_pid(),p_op,h,p_nonce,p_expiry);
 IF gramsetu_actor_crypto.digest(gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),p.key,'sha256'),'sha256') IS DISTINCT FROM gramsetu_actor_crypto.digest(decode(p_mac,'hex'),'sha256') THEN RAISE EXCEPTION 'BATCH MAC denied' USING ERRCODE='42501';END IF;
 INSERT INTO gramsetu_batch_test_private.used_nonce VALUES(p.id,p_nonce) ON CONFLICT DO NOTHING;IF NOT FOUND THEN RAISE EXCEPTION 'BATCH nonce consumed' USING ERRCODE='42501';END IF;
 prev:=current_setting('request.jwt.claim.sub',true);PERFORM set_config('request.jwt.claim.sub',p_actor::text,true);
 IF b->>'operation' LIKE 'SUPPORT_%' THEN
  IF b->>'operation' IN('SUPPORT_RESOLVE','SUPPORT_CLOSE','SUPPORT_STATUS') THEN
   SELECT jsonb_build_object('refundMinor',j.amount_minor,'captureMinor',c.amount_minor,'originalPickupRefundMinor',i.pickup_fee_minor,'returnCollectionFeeMinor',pol.return_collection_fee_minor,'quarantine',d.decision) INTO remedy FROM marketplace.returns r JOIN marketplace.return_receipts rr ON rr.return_id=r.id JOIN marketplace.inventory_lots l ON l.id=rr.quarantine_lot_id JOIN marketplace.return_inspections n ON n.return_id=r.id JOIN marketplace.return_dispositions d ON d.return_id=r.id JOIN marketplace.city_commercial_return_requests rq ON rq.return_id=r.id JOIN marketplace.city_commercial_return_policies pol ON pol.id=rq.policy_id JOIN marketplace.city_commercial_refund_intents i ON i.return_id=r.id JOIN marketplace.refunds f ON f.id=i.refund_id JOIN marketplace.commercial_refund_journal j ON j.refund_id=f.id AND j.capture_event_id=i.capture_event_id JOIN marketplace.commercial_capture_journal c ON c.payment_event_id=i.capture_event_id AND c.payment_id=f.payment_id WHERE r.id=ret AND r.order_id=ord AND r.return_status='CLOSED' AND f.refund_status='REFUNDED' AND j.amount_minor=3000 AND c.amount_minor=3000 AND i.pickup_fee_minor=500 AND pol.return_collection_fee_minor=0 AND n.condition_result='FAIL' AND d.decision='HOLD' AND l.quantity_available=0 AND l.lot_status='QUARANTINE' FOR SHARE OF r,rr,l,n,d,rq,pol,i,f,j,c;
   IF remedy IS NULL THEN RAISE EXCEPTION 'BATCH support remedy not reconciled' USING ERRCODE='42501';END IF;
  END IF;
  IF p_op='READ' AND p_args='{}'::jsonb THEN
   IF b->>'operation'='SUPPORT_OPEN' THEN
    IF NOT EXISTS(SELECT FROM marketplace.returns r JOIN marketplace.customer_profiles cp ON cp.id=r.customer_profile_id WHERE r.id=ret AND r.order_id=ord AND cp.user_id=p_actor AND r.return_status='RECEIVED' FOR SHARE OF r,cp) THEN RAISE EXCEPTION 'BATCH support owner return denied' USING ERRCODE='42501';END IF;
    v:=jsonb_build_object('order',ord,'returnId',ret,'ticketId',NULL,'status','RECEIVED');
   ELSIF b->>'operation'='SUPPORT_ASSIGN' THEN
    SELECT x INTO supportstate FROM jsonb_array_elements(marketplace.list_my_city_commercial_support(20)) x WHERE x->>'ticket_id'=ticket::text AND x->'can_assign'='true'::jsonb;
    IF supportstate IS NULL OR NOT EXISTS(SELECT FROM jsonb_array_elements(marketplace.list_city_commercial_support_assignees(ticket)) x WHERE x->>'assignee_id'=supportassignee::text) THEN RAISE EXCEPTION 'BATCH support assignment unavailable' USING ERRCODE='42501';END IF;
    v:=jsonb_build_object('order',ord,'returnId',ret,'ticketId',ticket,'status',supportstate->>'ticket_status','revision',supportstate->'revision');
   ELSE
    supportstate:=marketplace.read_my_city_commercial_support_case(ticket);
    IF supportstate IS NULL OR supportstate->>'order_id' IS DISTINCT FROM ord::text THEN RAISE EXCEPTION 'BATCH support assigned read denied' USING ERRCODE='42501';END IF;
    v:=jsonb_build_object('order',ord,'returnId',ret,'ticketId',ticket,'status',supportstate->>'ticket_status','revision',supportstate->'revision')||coalesce(remedy,'{}'::jsonb);
   END IF;
  ELSIF p_op='SUPPORT_OPEN' AND b->>'operation'='SUPPORT_OPEN' AND p_args=jsonb_build_object('request',supportreq,'message','QA wrong item returned; review original remedy and quarantine.','confirmed',true) THEN
   ticket:=marketplace.open_my_city_commercial_support(supportreq,ord,'RETURN',p_args->>'message',true);v:=jsonb_build_object('ticketId',ticket,'status','OPEN');
  ELSIF p_op=b->>'operation' AND p_op IN('SUPPORT_ASSIGN','SUPPORT_START','SUPPORT_RESOLVE','SUPPORT_CLOSE') AND p_args->>'ticketId'=ticket::text AND p_args->'confirmed'='true'::jsonb THEN
   IF p_op='SUPPORT_ASSIGN' AND p_args=jsonb_build_object('ticketId',ticket,'request',(p_args->>'request')::uuid,'revision',0,'confirmed',true,'assignee',supportassignee) THEN
    history:=marketplace.act_my_city_commercial_support(ticket,(p_args->>'request')::uuid,0,'ASSIGN',NULL,supportassignee,true);
   ELSIF p_op='SUPPORT_START' AND p_args=jsonb_build_object('ticketId',ticket,'request',(p_args->>'request')::uuid,'revision',1,'confirmed',true) THEN
    history:=marketplace.act_my_city_commercial_support(ticket,(p_args->>'request')::uuid,1,'START',NULL,NULL,true);
   ELSIF p_op='SUPPORT_RESOLVE' AND p_args=jsonb_build_object('ticketId',ticket,'request',(p_args->>'request')::uuid,'revision',2,'confirmed',true,'message','QA original-method simulated INR30 refund verified; INR25 goods and INR5 original pickup fee; zero reverse fee; wrong item on HOLD.') THEN
    history:=marketplace.act_my_city_commercial_support(ticket,(p_args->>'request')::uuid,2,'RESOLVE',p_args->>'message',NULL,true);
   ELSIF p_op='SUPPORT_CLOSE' AND p_args=jsonb_build_object('ticketId',ticket,'request',(p_args->>'request')::uuid,'revision',3,'confirmed',true) THEN
    history:=marketplace.act_my_city_commercial_support(ticket,(p_args->>'request')::uuid,3,'CLOSE',NULL,NULL,true);
   ELSE RAISE EXCEPTION 'BATCH support action binding denied' USING ERRCODE='42501';END IF;
   v:=jsonb_build_object('ticketId',ticket,'status',history->>'status','revision',history->'revision');
  ELSE RAISE EXCEPTION 'BATCH support route denied' USING ERRCODE='42501';END IF;
 ELSIF b->>'role'='QUALITY_INSPECTOR' THEN
  IF p_op<>'QUALITY_INSPECT' OR p_args<>jsonb_build_object('condition','FAIL','evidence',p_args->>'evidence') OR coalesce(p_args->>'evidence','')!~'^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'BATCH quality inspection scope denied' USING ERRCODE='42501';END IF;
  inspection:=marketplace.record_return_inspection(ret,p_actor,'FAIL',p_args->>'evidence');
  v:=jsonb_build_object('returnId',inspection.return_id,'condition',inspection.condition_result);
 ELSIF b->>'role'='QUALITY_REVIEWER' THEN
  IF p_op<>'QUALITY_HOLD' OR p_args<>jsonb_build_object('decision','HOLD','evidence',p_args->>'evidence') OR coalesce(p_args->>'evidence','')!~'^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'BATCH quality hold scope denied' USING ERRCODE='42501';END IF;
  IF NOT EXISTS(SELECT FROM marketplace.return_inspections WHERE return_id=ret AND condition_result='FAIL' FOR SHARE) THEN RAISE EXCEPTION 'BATCH failed inspection required' USING ERRCODE='42501';END IF;
  disposition:=marketplace.record_return_disposition(ret,p_actor,'HOLD',p_args->>'evidence');
  v:=jsonb_build_object('returnId',disposition.return_id,'decision',disposition.decision);
 ELSIF b->>'role'='BUYER' THEN
  IF NOT EXISTS(SELECT 1 FROM marketplace.customer_profiles cp WHERE cp.user_id=p_actor AND marketplace.lock_city_commercial_buyer_current(cp.id)) THEN RAISE EXCEPTION 'BATCH buyer current denied' USING ERRCODE='42501';END IF;
  IF p_op='QUOTE' AND b->>'operation'='SUBMIT' AND p_args='{}'::jsonb THEN
   v:=jsonb_build_array(marketplace.read_my_city_commercial_pickup_quote(sa,slota,1),marketplace.read_my_city_commercial_pickup_quote(sb,slotb,1));
  ELSIF p_op='SUBMIT' AND b->>'operation'='SUBMIT' THEN
   IF NOT p_args ?& ARRAY['batchRequest','entries','confirmed'] OR (SELECT count(*) FROM jsonb_object_keys(p_args))<>3 OR p_args->>'batchRequest' IS DISTINCT FROM batchreq::text OR p_args->'confirmed' IS DISTINCT FROM 'true'::jsonb OR jsonb_typeof(p_args->'entries') IS DISTINCT FROM 'array' OR jsonb_array_length(p_args->'entries')<>2
   OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(p_args->'entries') x WHERE x->>'offer_scope_id'=sa::text AND x->>'pickup_slot_id'=slota::text AND x->'quantity'='1'::jsonb)
   OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(p_args->'entries') x WHERE x->>'offer_scope_id'=sb::text AND x->>'pickup_slot_id'=slotb::text AND x->'quantity'='1'::jsonb)
   THEN RAISE EXCEPTION 'BATCH exact entries denied' USING ERRCODE='42501';END IF;
   v:=marketplace.submit_my_city_commercial_pickup_batch(batchreq,p_args->'entries',true);
  ELSIF p_op='CONFIRM_PAYMENT' AND b->>'operation'='PAY_CONFIRM' AND p_args=jsonb_build_object('confirmed',true,'order',ord,'amountMinor',3000) THEN
   IF NOT EXISTS(SELECT FROM marketplace.orders WHERE id=ord AND order_status='SELLER_ACCEPTED' FOR UPDATE) OR EXISTS(SELECT FROM marketplace.payments WHERE order_id=ord) THEN RAISE EXCEPTION 'BATCH payment state denied' USING ERRCODE='42501';END IF;
   INSERT INTO gramsetu_batch_test_private.payment_confirmation VALUES(ord,batchreq,p_actor,p.id,3000) ON CONFLICT DO NOTHING;
   IF NOT FOUND THEN RAISE EXCEPTION 'BATCH payment confirmation consumed' USING ERRCODE='42501';END IF;
   v:=jsonb_build_object('order',ord,'amountMinor',3000,'status','CONFIRMED_TEST_ONLY');
  ELSIF p_op='READ' AND b->>'operation' IN('RETURN_REQUEST','RETURN_STATUS') AND p_args='{}'::jsonb THEN
   workqueue:=marketplace.list_my_city_commercial_return_work('BUYER',20);
   IF workqueue->>'actor_id' IS DISTINCT FROM p_actor::text OR workqueue->>'mode' IS DISTINCT FROM 'test' OR workqueue->>'operation' IS DISTINCT FROM 'BUYER' OR jsonb_typeof(workqueue->'rows') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'BATCH return queue binding denied' USING ERRCODE='42501';END IF;
   SELECT x INTO v FROM jsonb_array_elements(workqueue->'rows') x WHERE x->>'order_id'=ord::text;
   IF v IS NULL THEN RAISE EXCEPTION 'BATCH owner return unavailable' USING ERRCODE='42501';END IF;
   IF b->>'operation'='RETURN_REQUEST' THEN
    IF v->'can_request_wrong_damaged' IS DISTINCT FROM 'true'::jsonb OR v->'remaining_quantity' IS DISTINCT FROM '1'::jsonb THEN RAISE EXCEPTION 'BATCH return not eligible' USING ERRCODE='42501';END IF;
    v:=jsonb_build_object('order',ord,'returnId',ret,'quantity',1,'status','DELIVERED','returnCollectionFeeMinor',0);
   ELSE
    SELECT x INTO v FROM jsonb_array_elements(v->'returns') x WHERE x->>'return_id'=ret::text;
    IF v IS NULL THEN RAISE EXCEPTION 'BATCH return owner status unavailable' USING ERRCODE='42501';END IF;
    v:=jsonb_build_object('order',ord,'returnId',ret,'quantity',1,'status',v->>'status','refundState',v->>'refund_state','refundMinor',(SELECT j.amount_minor FROM marketplace.commercial_refund_journal j JOIN marketplace.city_commercial_refund_intents i ON i.refund_id=j.refund_id WHERE i.return_id=ret),'captureMinor',(SELECT j.amount_minor FROM marketplace.commercial_capture_journal j JOIN marketplace.payments p0 ON p0.id=j.payment_id WHERE p0.order_id=ord),'originalPickupRefundMinor',(SELECT i.pickup_fee_minor FROM marketplace.city_commercial_refund_intents i WHERE i.return_id=ret),'returnCollectionFeeMinor',(SELECT pol.return_collection_fee_minor FROM marketplace.city_commercial_return_requests rq JOIN marketplace.city_commercial_return_policies pol ON pol.id=rq.policy_id WHERE rq.return_id=ret));
   END IF;
  ELSIF p_op='RETURN_REQUEST' AND b->>'operation'='RETURN_REQUEST' AND p_args=jsonb_build_object('returnId',ret,'quantity',1,'reason','WRONG_ITEM','confirmed',true) THEN
   IF marketplace.request_my_city_commercial_return(ord,ret,1,'WRONG_ITEM',NULL,true)<>ret THEN RAISE EXCEPTION 'BATCH return mismatch' USING ERRCODE='42501';END IF;
   v:=jsonb_build_object('returnId',ret,'status','REQUESTED');
  ELSIF p_op='READ' AND b->>'operation'='RECOVER' AND p_args='{}'::jsonb THEN
   SELECT x INTO v FROM jsonb_array_elements(marketplace.list_my_city_commercial_orders(20)) x WHERE x->>'order_id'=ord::text;
   IF v IS NULL OR v->>'order_status'<>'PACKED' OR v->>'payment_status'<>'CAPTURED' OR v->'proof_reissue_possible'<>'true'::jsonb THEN RAISE EXCEPTION 'BATCH recovery unavailable' USING ERRCODE='42501';END IF;
  ELSIF p_op='REISSUE' AND b->>'operation'='RECOVER' AND p_args ?& ARRAY['request','hash','confirmed'] AND (SELECT count(*) FROM jsonb_object_keys(p_args))=3 AND p_args->'confirmed'='true'::jsonb THEN
   IF NOT EXISTS(SELECT FROM marketplace.city_commercial_pickup_reissue_authorizations a JOIN gramsetu_batch_test_private.recovery_binding z ON z.order_id=a.order_id AND z.request_id=a.request_id AND z.evidence_sha=a.session_evidence_sha256 WHERE a.order_id=ord AND a.request_id=(p_args->>'request')::uuid AND a.buyer_user_id=p_actor AND a.expires_at>clock_timestamp() AND z.profile_id=p.id AND z.session_sha=b->>'session' FOR SHARE OF a,z) THEN RAISE EXCEPTION 'BATCH fresh reauth required' USING ERRCODE='42501';END IF;
   v:=to_jsonb(marketplace.reissue_my_city_commercial_pickup_proof(ord,(p_args->>'request')::uuid,p_args->>'hash',true));
  ELSIF p_op='RECEIPT' AND b->>'operation'='RECEIPT' AND p_args='{}'::jsonb THEN
   v:=marketplace.read_my_city_commercial_customer_receipt(ord);
   IF v IS NULL OR v->>'orderId' IS DISTINCT FROM ord::text OR v->'captureMinor' IS DISTINCT FROM '3000'::jsonb OR v->'testOnly' IS DISTINCT FROM 'true'::jsonb THEN RAISE EXCEPTION 'BATCH receipt denied' USING ERRCODE='42501';END IF;
  ELSIF p_op='READ' AND p_args='{}'::jsonb AND b->>'operation' IN('STATUS','PAY_CONFIRM') THEN
   IF NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_pickup_batches ba JOIN marketplace.city_commercial_pickup_batch_orders a ON a.batch_id=ba.id JOIN marketplace.city_commercial_pickup_batch_orders z ON z.batch_id=ba.id WHERE ba.request_id=batchreq AND ba.buyer_user_id=p_actor AND ba.mode='test' AND ba.order_count=2 AND a.offer_scope_id=sa AND a.pickup_slot_id=slota AND z.offer_scope_id=sb AND z.pickup_slot_id=slotb AND a.order_id<>z.order_id FOR SHARE OF ba,a,z) THEN RAISE EXCEPTION 'BATCH exact receipt scope denied' USING ERRCODE='42501';END IF;
   receipt:=marketplace.read_my_city_commercial_pickup_batch(batchreq);
   IF receipt IS NULL OR receipt->>'batch_request_id' IS DISTINCT FROM batchreq::text OR receipt->>'mode' IS DISTINCT FROM 'test' OR jsonb_array_length(receipt->'orders')<>2 THEN RAISE EXCEPTION 'BATCH owner read denied' USING ERRCODE='42501';END IF;
   SELECT coalesce(jsonb_agg(x),'[]') INTO rows FROM jsonb_array_elements(marketplace.list_my_city_commercial_orders(20)) x WHERE EXISTS(SELECT 1 FROM jsonb_array_elements(receipt->'orders') r WHERE r->>'order_id'=x->>'order_id');
   IF jsonb_array_length(rows)<>2 THEN RAISE EXCEPTION 'BATCH complete status required' USING ERRCODE='42501';END IF;
   v:=jsonb_build_object('receipt',receipt,'orders',rows);
  ELSE RAISE EXCEPTION 'BATCH buyer route denied' USING ERRCODE='42501';END IF;
 ELSIF b->>'role'='FINANCE' THEN
  IF p_op='READ' AND p_args='{}'::jsonb THEN
   rquote:=marketplace.quote_my_city_commercial_refund(ret);
   IF rquote->>'orderId' IS DISTINCT FROM ord::text OR rquote->'amountMinor' IS DISTINCT FROM '3000'::jsonb OR rquote->'pickupFeeMinor' IS DISTINCT FROM '500'::jsonb THEN RAISE EXCEPTION 'BATCH refund quote mismatch' USING ERRCODE='42501';END IF;
   v:=jsonb_build_object('order',ord,'returnId',ret,'quantity',1,'status','RECEIVED','amountMinor',3000,'pickupFeeMinor',500,'returnCollectionFeeMinor',0);
  ELSIF p_op='REFUND_FINANCE' AND p_args ?& ARRAY['returnId','request','evidence','confirmed','amountMinor'] AND (SELECT count(*) FROM jsonb_object_keys(p_args))=5 AND p_args->>'returnId'=ret::text AND p_args->'confirmed'='true'::jsonb AND p_args->'amountMinor'='3000'::jsonb THEN
   refundid:=marketplace.approve_my_city_commercial_refund(ret,(p_args->>'request')::uuid,3000,p_args->>'evidence');
   IF NOT EXISTS(SELECT FROM marketplace.refunds WHERE id=refundid AND order_id=ord AND amount=30) THEN RAISE EXCEPTION 'BATCH refund approval mismatch' USING ERRCODE='42501';END IF;
   v:=jsonb_build_object('returnId',ret,'status','APPROVED_TEST_ONLY');
  ELSE RAISE EXCEPTION 'BATCH finance route denied' USING ERRCODE='42501';END IF;
 ELSIF b->>'role'='WORKER' AND b->>'operation'='REFUND_WORKER' THEN
  IF p_op<>'REFUND_WORKER' OR p_args<>'{}'::jsonb THEN RAISE EXCEPTION 'BATCH refund worker route denied' USING ERRCODE='42501';END IF;
  SELECT i.refund_id,ma.provider_account_id INTO refundid,acc FROM marketplace.city_commercial_refund_intents i JOIN marketplace.refunds f ON f.id=i.refund_id JOIN marketplace.commercial_merchant_accounts ma ON ma.id=i.merchant_account_id WHERE i.return_id=ret AND f.order_id=ord AND f.amount=30 AND i.amount_minor=3000 AND i.approved_by<>p_actor AND f.refund_status='APPROVED' AND i.state='APPROVED' AND ma.mode='test' AND ma.provider_account_id LIKE 'acc_QA%' FOR UPDATE OF i,f;
  IF NOT FOUND THEN RAISE EXCEPTION 'BATCH independent refund approval required' USING ERRCODE='42501';END IF;
  worker_view:=gramsetu_refund_runtime.claim(refundid,acc,'test');
  IF worker_view->>'state'<>'CLAIMED' OR worker_view->'amountMinor'<>'3000'::jsonb OR worker_view->'paymentAmountMinor'<>'3000'::jsonb OR worker_view->>'orderId'<>ord::text THEN RAISE EXCEPTION 'BATCH refund worker claim mismatch' USING ERRCODE='42501';END IF;
  claimid:=(worker_view->>'claimId')::uuid;refund_ref:='rfnd_QA'||replace(refundid::text,'-','');refund_receipt:='gr_'||left(encode(sha256(convert_to(refundid::text,'UTF8')),'hex'),36);
  worker_view:=gramsetu_refund_runtime.bind(refundid,claimid,acc,'test',refund_ref,3000,refund_receipt);
  IF worker_view->>'state'<>'BOUND' OR gramsetu_refund_runtime.finalize(refundid,acc,'test') IS DISTINCT FROM false THEN RAISE EXCEPTION 'BATCH refund evidence not yet confirmed' USING ERRCODE='42501';END IF;
  ref_evidence:=jsonb_build_object('providerPaymentId',worker_view->>'providerPaymentId','providerOrderId',worker_view->>'providerOrderId','amountMinor',3000,'currency','INR','providerState','refunded','captured',true,'amountRefundedMinor',3000,'captureCandidate',false,'providerRefundId',refund_ref,'refundId',refundid,'refundMinor',3000,'refundCurrency','INR','refundState','processed','refundCandidate',true);
  pay_result:=gramsetu_refund_runtime.record_evidence(refundid,acc,'test','refund_'||replace(refundid::text,'-',''),encode(sha256(convert_to('LOCAL_SIMULATED_TEST_REFUND|'||refundid::text,'UTF8')),'hex'),ref_evidence);
  IF pay_result->>'result'<>'COMMITTED' OR gramsetu_refund_runtime.finalize(refundid,acc,'test') IS DISTINCT FROM true THEN RAISE EXCEPTION 'BATCH refund journal unconfirmed' USING ERRCODE='42501';END IF;
  IF gramsetu_refund_runtime.record_evidence(refundid,acc,'test','refund_'||replace(refundid::text,'-',''),encode(sha256(convert_to('LOCAL_SIMULATED_TEST_REFUND|'||refundid::text,'UTF8')),'hex'),ref_evidence)->>'result'<>'DUPLICATE' THEN RAISE EXCEPTION 'BATCH duplicate refund evidence' USING ERRCODE='42501';END IF;
  v:=jsonb_build_object('returnId',ret,'status','REFUNDED_SIMULATED_TEST_ONLY','amountMinor',3000);
 ELSIF b->>'role'='WORKER' THEN
  IF p_op<>'CAPTURE' OR p_args<>'{}'::jsonb THEN RAISE EXCEPTION 'BATCH worker route denied' USING ERRCODE='42501';END IF;
  SELECT * INTO conf FROM gramsetu_batch_test_private.payment_confirmation WHERE order_id=ord AND batch_request=batchreq FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'BATCH explicit confirmation required' USING ERRCODE='42501';END IF;
  SELECT ba.buyer_user_id,ma.provider_account_id INTO pay_owner,acc FROM marketplace.city_commercial_pickup_batches ba JOIN marketplace.city_commercial_pickup_batch_orders bo ON bo.batch_id=ba.id JOIN marketplace.commercial_merchant_seller_scopes ms ON ms.id=bo.merchant_scope_id JOIN marketplace.commercial_merchant_accounts ma ON ma.id=ms.merchant_account_id WHERE ba.request_id=batchreq AND bo.order_id=ord AND ma.mode='test' AND ma.provider_account_id LIKE 'acc_QA%' FOR SHARE OF ba,bo,ms,ma;
  IF pay_owner IS DISTINCT FROM conf.buyer OR acc IS NULL THEN RAISE EXCEPTION 'BATCH worker confirmation binding denied' USING ERRCODE='42501';END IF;
  IF EXISTS(SELECT FROM marketplace.payments WHERE order_id=ord) THEN RAISE EXCEPTION 'BATCH worker repeats closed; read receipt only' USING ERRCODE='42501';END IF;
  pay_result:=marketplace.commercial_gateway_claim_intent(pay_owner,ord,acc,'test');
  IF pay_result->'amountMinor' IS DISTINCT FROM '3000'::jsonb OR pay_result->>'state' IS DISTINCT FROM 'CLAIMED' THEN RAISE EXCEPTION 'BATCH accepted amount mismatch' USING ERRCODE='42501';END IF;
  pid:=(pay_result->>'paymentId')::uuid;claimid:=(pay_result->>'claimId')::uuid;providerord:='order_QA'||replace(pid::text,'-','');providerpay:='pay_QA'||replace(pid::text,'-','');idem:='gs_'||left(encode(sha256(convert_to(pid::text,'UTF8')),'hex'),36);
  PERFORM marketplace.commercial_gateway_complete_intent(pid,claimid,acc,'test',providerord,'created',idem);
  pay_result:=marketplace.commercial_gateway_record_evidence(acc,'test','PAYMENT_FETCH','evt_'||replace(pid::text,'-',''),encode(sha256(convert_to('LOCAL_SIMULATED_TEST_ONLY|'||pid::text,'UTF8')),'hex'),pid,ord,jsonb_build_object('providerPaymentId',providerpay,'providerOrderId',providerord,'amountMinor',3000,'currency','INR','providerState','captured','captured',true,'amountRefundedMinor',0,'captureCandidate',false));
  IF pay_result->>'result' IS DISTINCT FROM 'COMMITTED' THEN RAISE EXCEPTION 'BATCH simulated capture unconfirmed' USING ERRCODE='42501';END IF;
  v:=jsonb_build_object('order',ord,'amountMinor',3000,'status','CAPTURED_SIMULATED_TEST_ONLY');
 ELSIF b->>'role'='COUNTER' AND b->>'operation'='RETURN_RECEIVE' THEN
  PERFORM marketplace.lock_city_commercial_return_staff((SELECT pickup_approval_id FROM marketplace.city_commercial_checkout_orders WHERE order_id=ord),'RECEIVE');
  IF p_op='READ' AND p_args='{}'::jsonb THEN
   workqueue:=marketplace.list_my_city_commercial_return_work('RECEIVE',20);
   IF workqueue->>'actor_id' IS DISTINCT FROM p_actor::text OR workqueue->>'mode' IS DISTINCT FROM 'test' OR workqueue->>'operation' IS DISTINCT FROM 'RECEIVE' OR jsonb_typeof(workqueue->'rows') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'BATCH return queue binding denied' USING ERRCODE='42501';END IF;
   SELECT x INTO v FROM jsonb_array_elements(workqueue->'rows') x WHERE x->>'return_id'=ret::text AND x->>'order_id'=ord::text;
   IF v IS NULL THEN RAISE EXCEPTION 'BATCH return receiver unavailable' USING ERRCODE='42501';END IF;
   v:=jsonb_build_object('order',ord,'returnId',ret,'quantity',1,'status',v->>'status');
  ELSIF p_op='RETURN_RECEIVE' AND p_args ?& ARRAY['returnId','request','evidence','confirmed','quantity','condition'] AND (SELECT count(*) FROM jsonb_object_keys(p_args))=6 AND p_args->>'returnId'=ret::text AND p_args->'confirmed'='true'::jsonb AND p_args->'quantity'='1'::jsonb AND p_args->>'condition'='WRONG_ITEM' THEN
   IF marketplace.receive_city_commercial_return(ord,ret,(p_args->>'request')::uuid,1,'WRONG_ITEM',p_args->>'evidence',true)<>ret THEN RAISE EXCEPTION 'BATCH return receipt mismatch' USING ERRCODE='42501';END IF;
   v:=jsonb_build_object('returnId',ret,'status','RECEIVED');
  ELSE RAISE EXCEPTION 'BATCH return receiver route denied' USING ERRCODE='42501';END IF;
 ELSIF b->>'role'='COUNTER' THEN
  PERFORM marketplace.lock_city_commercial_pickup_staff((SELECT pickup_approval_id FROM marketplace.city_commercial_checkout_orders WHERE order_id=ord),'HANDOVER');
  IF NOT marketplace.lock_city_commercial_franchise_current((SELECT pickup_partner_id FROM marketplace.city_commercial_checkout_orders WHERE order_id=ord),(SELECT pickup_location_id FROM marketplace.city_commercial_checkout_orders WHERE order_id=ord)) THEN RAISE EXCEPTION 'BATCH counter current denied' USING ERRCODE='42501';END IF;
  IF p_op='READ' AND p_args='{}'::jsonb THEN
   SELECT jsonb_build_object('order',o.id,'status',o.order_status,'amount_minor',c.amount_minor,'quantity',c.quantity,'mode',c.mode) INTO v FROM marketplace.orders o JOIN marketplace.city_commercial_checkout_orders c ON c.order_id=o.id WHERE o.id=ord;
  ELSIF p_op='HANDOVER' AND p_args ?& ARRAY['request','rawProof','confirmed'] AND (SELECT count(*) FROM jsonb_object_keys(p_args))=3 AND p_args->'confirmed'='true'::jsonb THEN
   v:=marketplace.handover_city_commercial_pickup(ord,(p_args->>'request')::uuid,p_args->>'rawProof',true);
  ELSE RAISE EXCEPTION 'BATCH counter route denied' USING ERRCODE='42501';END IF;
 ELSIF b->>'role'='SELLER' AND b->>'operation'='RETURN_REVIEW' THEN
  PERFORM marketplace.lock_city_commercial_return_staff((SELECT pickup_approval_id FROM marketplace.city_commercial_checkout_orders WHERE order_id=ord),'REVIEW');
  IF p_op='READ' AND p_args='{}'::jsonb THEN
   workqueue:=marketplace.list_my_city_commercial_return_work('REVIEW',20);
   IF workqueue->>'actor_id' IS DISTINCT FROM p_actor::text OR workqueue->>'mode' IS DISTINCT FROM 'test' OR workqueue->>'operation' IS DISTINCT FROM 'REVIEW' OR jsonb_typeof(workqueue->'rows') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'BATCH return queue binding denied' USING ERRCODE='42501';END IF;
   SELECT x INTO v FROM jsonb_array_elements(workqueue->'rows') x WHERE x->>'return_id'=ret::text AND x->>'order_id'=ord::text;
   IF v IS NULL THEN RAISE EXCEPTION 'BATCH return reviewer unavailable' USING ERRCODE='42501';END IF;
   v:=jsonb_build_object('order',ord,'returnId',ret,'quantity',1,'status',v->>'status');
  ELSIF p_op='RETURN_REVIEW' AND p_args ?& ARRAY['returnId','request','evidence','confirmed','quantity'] AND (SELECT count(*) FROM jsonb_object_keys(p_args))=5 AND p_args->>'returnId'=ret::text AND p_args->'confirmed'='true'::jsonb AND p_args->'quantity'='1'::jsonb THEN
   IF marketplace.approve_city_commercial_return(ord,ret,(p_args->>'request')::uuid,1,p_args->>'evidence',true)<>ret THEN RAISE EXCEPTION 'BATCH return review mismatch' USING ERRCODE='42501';END IF;
   v:=jsonb_build_object('returnId',ret,'status','APPROVED');
  ELSE RAISE EXCEPTION 'BATCH return reviewer route denied' USING ERRCODE='42501';END IF;
 ELSE
  IF NOT marketplace.lock_city_commercial_seller_current((SELECT seller_organisation_id FROM marketplace.city_commercial_checkout_orders WHERE order_id=ord)) THEN RAISE EXCEPTION 'BATCH current seller denied' USING ERRCODE='42501';END IF;
  IF p_op='READ' AND p_args='{}'::jsonb THEN
   SELECT jsonb_build_object('order',o.id,'status',o.order_status,'amount_minor',c.amount_minor,'quantity',c.quantity,'mode',c.mode) INTO v FROM marketplace.orders o JOIN marketplace.city_commercial_checkout_orders c ON c.order_id=o.id WHERE o.id=ord;
  ELSIF p_op='PACK' AND b->>'operation'='PACK' AND p_args ?& ARRAY['request','evidence','confirmed'] AND (SELECT count(*) FROM jsonb_object_keys(p_args))=3 AND p_args->'confirmed'='true'::jsonb THEN
   v:=marketplace.pack_city_commercial_pickup(ord,(p_args->>'request')::uuid,p_args->>'evidence',true);
  ELSIF p_op='ACCEPT' AND b->>'operation'='ACCEPT' AND p_args ?& ARRAY['request','confirmed'] AND (SELECT count(*) FROM jsonb_object_keys(p_args))=2 AND p_args->'confirmed'='true'::jsonb THEN
   v:=to_jsonb(marketplace.accept_city_commercial_pickup_order(ord,(p_args->>'request')::uuid,true));
  ELSE RAISE EXCEPTION 'BATCH seller route denied' USING ERRCODE='42501';END IF;
 END IF;
 PERFORM set_config('request.jwt.claim.sub',coalesce(prev,''),true);RETURN v;
END$$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA gramsetu_batch_test_private,gramsetu_batch_test_runtime FROM PUBLIC,anonymous,authenticated;
GRANT USAGE ON SCHEMA gramsetu_batch_test_runtime TO gs_test_batch_buyer,gs_test_batch_seller,gs_test_batch_worker,gs_test_batch_counter,gs_test_batch_finance,gs_test_batch_support,gs_test_batch_ops,gs_test_batch_quality_inspector,gs_test_batch_quality_reviewer;
GRANT EXECUTE ON FUNCTION gramsetu_batch_test_runtime.challenge(uuid),gramsetu_batch_test_runtime.execute(uuid,uuid,text,text,jsonb,uuid,bigint,text) TO gs_test_batch_buyer,gs_test_batch_seller,gs_test_batch_worker,gs_test_batch_counter,gs_test_batch_finance,gs_test_batch_support,gs_test_batch_ops,gs_test_batch_quality_inspector,gs_test_batch_quality_reviewer;
COMMIT;
