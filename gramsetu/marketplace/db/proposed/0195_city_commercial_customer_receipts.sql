-- 0195: owner-only non-fiscal payment receipt, immutable canonical snapshot.
-- No tax invoice, GST representation, real sale, merchant action or payout.
BEGIN;
CREATE TABLE marketplace.city_commercial_receipt_templates(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 offer_scope_id uuid NOT NULL REFERENCES marketplace.city_commercial_offer_scopes(id),
 issuer_org_id uuid NOT NULL REFERENCES marketplace.organisations(id),
 disclosure_id uuid NOT NULL REFERENCES marketplace.city_commercial_public_offer_disclosures(id),
 mode text NOT NULL CHECK(mode IN('test','live')), version integer NOT NULL CHECK(version>0),
 template_sha256 text NOT NULL CHECK(template_sha256~'^[a-f0-9]{64}$'),
 fiscal_policy_review_sha256 text NOT NULL CHECK(fiscal_policy_review_sha256~'^[a-f0-9]{64}$'),
 private_review_reference uuid NOT NULL UNIQUE,
 verifier_id uuid NOT NULL REFERENCES neon_auth."user"(id),finance_id uuid NOT NULL REFERENCES neon_auth."user"(id),ops_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 reviewed_at timestamptz NOT NULL CHECK(isfinite(reviewed_at)),expires_at timestamptz NOT NULL CHECK(isfinite(expires_at)),
 CHECK(reviewed_at<expires_at AND verifier_id<>finance_id AND verifier_id<>ops_id AND finance_id<>ops_id),
 UNIQUE(offer_scope_id,mode,version)
);
CREATE TABLE marketplace.city_commercial_receipt_template_revocations(
 template_id uuid PRIMARY KEY REFERENCES marketplace.city_commercial_receipt_templates(id),
 reason_sha256 text NOT NULL CHECK(reason_sha256~'^[a-f0-9]{64}$'),revoked_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE marketplace.city_commercial_customer_receipts(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 order_id uuid NOT NULL UNIQUE REFERENCES marketplace.orders(id),
 payment_id uuid NOT NULL UNIQUE REFERENCES marketplace.payments(id),
 capture_event_id uuid UNIQUE REFERENCES marketplace.commercial_capture_journal(payment_event_id),
 cash_receipt_id uuid UNIQUE REFERENCES marketplace.city_commercial_center_cash_liability_receipts(id),
 customer_profile_id uuid NOT NULL REFERENCES marketplace.customer_profiles(id),
 offer_scope_id uuid NOT NULL REFERENCES marketplace.city_commercial_offer_scopes(id),
 issuer_org_id uuid NOT NULL REFERENCES marketplace.organisations(id),
 template_id uuid REFERENCES marketplace.city_commercial_receipt_templates(id),
 mode text NOT NULL CHECK(mode IN('test','live')), journey text NOT NULL CHECK(journey IN('PICKUP','HOME')),
 document_number text NOT NULL UNIQUE,
 order_number text NOT NULL, product_name text NOT NULL, sku_code text NOT NULL, seller_name text NOT NULL,
 quantity integer NOT NULL CHECK(quantity BETWEEN 1 AND 100),
 unit_minor bigint NOT NULL CHECK(unit_minor>=0), subtotal_minor bigint NOT NULL CHECK(subtotal_minor>=0),
 tax_minor bigint NOT NULL CHECK(tax_minor>=0), fulfilment_minor bigint NOT NULL CHECK(fulfilment_minor>=0),
 capture_minor bigint NOT NULL CHECK(capture_minor>0), currency char(3) NOT NULL CHECK(currency='INR'),
 captured_at timestamptz NOT NULL,issued_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK((capture_event_id IS NOT NULL)<>(cash_receipt_id IS NOT NULL)),
 CHECK(cash_receipt_id IS NULL OR (mode='test' AND journey='PICKUP')),
 CHECK(mode='test' OR template_id IS NOT NULL),
 CHECK(unit_minor*quantity=subtotal_minor AND subtotal_minor+tax_minor+fulfilment_minor=capture_minor),
 CHECK(length(product_name) BETWEEN 1 AND 300 AND length(sku_code) BETWEEN 1 AND 100 AND length(seller_name) BETWEEN 1 AND 200 AND length(order_number) BETWEEN 1 AND 100),
 CHECK((mode='test' AND document_number LIKE 'QA-RECEIPT-%') OR (mode='live' AND document_number LIKE 'PAYMENT-RECEIPT-%'))
);
DO $$ DECLARE t text;BEGIN
 FOREACH t IN ARRAY ARRAY['city_commercial_receipt_templates','city_commercial_receipt_template_revocations','city_commercial_customer_receipts'] LOOP
 EXECUTE format('ALTER TABLE marketplace.%I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('REVOKE ALL ON TABLE marketplace.%I FROM PUBLIC,anonymous,authenticated',t);
 EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.%I FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite()',t||'_immutable',t);
 END LOOP;
END $$;
-- Exact captured payment proof, not a mutable payment_status label. Only owner
-- RPCs may call this private helper. No order-wide mixed financial movements.
CREATE FUNCTION marketplace.city_commercial_customer_receipt_source(p_order uuid)
RETURNS TABLE(payment_id uuid,event_id uuid,cash_id uuid,amount_minor bigint,captured_at timestamptz,mode text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
 SELECT p.id,j.payment_event_id,NULL::uuid,j.amount_minor,j.posted_at,a.mode
 FROM marketplace.commercial_capture_journal j
 JOIN marketplace.payments p ON p.id=j.payment_id AND p.order_id=p_order AND p.payment_provider='RAZORPAY' AND p.payment_status IN('CAPTURED','PARTIALLY_REFUNDED','REFUNDED')
 JOIN marketplace.commercial_payment_intents i ON i.payment_id=p.id AND i.order_id=p.order_id AND i.merchant_account_id=j.merchant_account_id
 JOIN marketplace.commercial_merchant_accounts a ON a.id=j.merchant_account_id
 JOIN marketplace.commercial_provider_evidence e ON e.payment_event_id=j.payment_event_id AND e.payment_id=p.id AND e.order_id=p.order_id AND e.capture_disposition='ALLOCATE' AND e.result='COMMITTED'
 JOIN marketplace.payment_events pe ON pe.id=j.payment_event_id AND pe.payment_id=p.id AND pe.signature_verified
 WHERE j.credit_account='ORDER_FUNDS_PENDING_ALLOCATION' AND j.currency='INR' AND p.currency='INR' AND p.amount*100=j.amount_minor
 UNION ALL
 SELECT p.id,NULL::uuid,r.id,r.amount_minor,j.recorded_at,'test'
 FROM marketplace.city_commercial_center_cash_liability_receipts r
 JOIN marketplace.payments p ON p.id=r.payment_id AND p.order_id=r.order_id AND p.payment_provider='GRAMSETU_TEST_CASH_CENTER' AND p.payment_status='CAPTURED'
 JOIN marketplace.city_commercial_center_cash_orders c ON c.order_id=r.order_id AND c.payment_id=p.id
 JOIN marketplace.city_commercial_center_cash_journal j ON j.payment_event_id=r.matched_event_id AND j.order_id=r.order_id AND j.event_type='FINANCE_MATCHED' AND j.observed_minor=j.expected_minor AND j.observed_minor=r.amount_minor
 WHERE r.order_id=p_order AND r.mode='test' AND p.currency='INR' AND r.currency='INR' AND p.amount*100=r.amount_minor AND current_database()~'^gramsetu_stock_test_[0-9a-f]{12}$'
$$;
CREATE FUNCTION marketplace.city_commercial_customer_receipt_json(r marketplace.city_commercial_customer_receipts)
RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('id',r.id,'orderId',r.order_id,'documentNumber',r.document_number,'orderNumber',r.order_number,'mode',r.mode,'journey',r.journey,
 'productName',r.product_name,'sku',r.sku_code,'sellerName',r.seller_name,'quantity',r.quantity,'unitMinor',r.unit_minor,'subtotalMinor',r.subtotal_minor,'taxMinor',r.tax_minor,'fulfilmentMinor',r.fulfilment_minor,'captureMinor',r.capture_minor,'currency',r.currency,'capturedAt',r.captured_at,'issuedAt',r.issued_at,
 'method',CASE WHEN r.cash_receipt_id IS NULL THEN 'ONLINE' ELSE 'TEST_CENTER_CASH' END,'taxInvoice',false,'testOnly',r.mode='test')
$$;
-- Explicit owner fetch/issue; idempotent and original amount retained after
-- refunds. Not a statement of current net payable or tax invoice. No capture
-- trigger: receipt failure cannot roll back a genuine provider observation.
CREATE FUNCTION marketplace.read_my_city_commercial_customer_receipt(p_order uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE u uuid:=marketplace.current_auth_user_id();o marketplace.orders;r marketplace.city_commercial_customer_receipts;
 c marketplace.city_commercial_checkout_orders;h marketplace.city_commercial_home_checkout_orders;
 l marketplace.order_lines;ret marketplace.city_commercial_retail_order_responsibilities;
 s marketplace.city_commercial_offer_scopes; t marketplace.city_commercial_receipt_templates;d marketplace.city_commercial_public_offer_disclosures;
 source record; scope_id uuid; issuer uuid; quote jsonb; qty integer; md text; journey text; name text;rid uuid:=gen_random_uuid();
BEGIN
 IF u IS NULL OR p_order IS NULL THEN RETURN NULL; END IF;
 SELECT o0.* INTO o FROM marketplace.orders o0 JOIN marketplace.customer_profiles cp ON cp.id=o0.customer_profile_id AND cp.user_id=u WHERE o0.id=p_order FOR UPDATE OF o0;
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT * INTO r FROM marketplace.city_commercial_customer_receipts WHERE order_id=o.id AND customer_profile_id=o.customer_profile_id;
 IF FOUND THEN RETURN marketplace.city_commercial_customer_receipt_json(r); END IF;
 SELECT * INTO c FROM marketplace.city_commercial_checkout_orders WHERE order_id=o.id;
 SELECT * INTO h FROM marketplace.city_commercial_home_checkout_orders WHERE order_id=o.id;
 IF (c.order_id IS NULL)=(h.order_id IS NULL) THEN RETURN NULL; END IF;
 IF c.order_id IS NOT NULL THEN
  scope_id:=c.offer_scope_id;issuer:=c.seller_organisation_id;quote:=c.reviewed_quote;qty:=c.quantity;md:=c.mode;journey:='PICKUP';
  IF c.customer_profile_id<>o.customer_profile_id OR c.amount_minor<>o.grand_total*100 OR quote->>'invoice_issuer_id' IS DISTINCT FROM issuer::text THEN RETURN NULL; END IF;
 ELSE
  scope_id:=h.source_offer_scope_id;issuer:=h.seller_org_id;quote:=h.reviewed_quote;qty:=h.quantity;md:=h.mode;journey:='HOME';
  IF h.customer_profile_id<>o.customer_profile_id OR h.amount_minor<>o.grand_total*100 THEN RETURN NULL; END IF;
 END IF;
 SELECT * INTO s FROM marketplace.city_commercial_offer_scopes WHERE id=scope_id;
 IF s.id IS NULL OR issuer<>o.seller_organisation_id OR md<>s.mode OR NOT marketplace.commercial_payment_mode_matches_database(md) THEN RETURN NULL; END IF;
 IF s.sale_model='FRANCHISE_RETAIL_OWNED' THEN
  IF journey='PICKUP' THEN
   SELECT * INTO ret FROM marketplace.city_commercial_retail_order_responsibilities WHERE order_id=o.id AND offer_scope_id=scope_id;
   IF ret.order_id IS NULL OR ret.invoice_issuer_id<>issuer OR ret.seller_of_record_id<>issuer THEN RETURN NULL; END IF;
  ELSE
   IF NOT EXISTS(SELECT FROM marketplace.city_commercial_home_contracts hc JOIN marketplace.city_commercial_retail_offer_bindings b ON b.offer_scope_id=scope_id AND b.seller_of_record_id=issuer AND b.invoice_issuer_id=issuer WHERE hc.id=h.contract_id AND hc.seller_org_id=issuer AND hc.sale_model=s.sale_model) THEN RETURN NULL; END IF;
  END IF;
 END IF;
 SELECT * INTO l FROM marketplace.order_lines WHERE order_id=o.id;
 IF NOT FOUND OR (SELECT count(*) FROM marketplace.order_lines WHERE order_id=o.id)<>1 OR l.seller_listing_id<>s.listing_id OR l.quantity<>qty OR l.product_name_snapshot IS DISTINCT FROM quote->>'product_name'
   OR l.unit_price_snapshot*qty<>o.subtotal OR l.tax_snapshot<>o.tax_total OR l.line_total<>o.subtotal+o.tax_total OR o.grand_total<>o.subtotal+o.tax_total+o.delivery_fee OR o.currency<>'INR' THEN RETURN NULL; END IF;
 IF (SELECT count(*) FROM marketplace.city_commercial_customer_receipt_source(o.id))<>1 THEN RETURN NULL; END IF;
 SELECT * INTO source FROM marketplace.city_commercial_customer_receipt_source(o.id);
 IF source.mode<>md OR source.amount_minor<>o.grand_total*100 OR (source.cash_id IS NOT NULL AND journey<>'PICKUP') THEN RETURN NULL; END IF;
 name:=quote->>'seller_name';
 -- A live non-fiscal document requires actual independently reviewed legal
 -- issuer/disclosure and template policy in force at capture and not now revoked.
 -- There is no legal tax invoice issuance in any mode.
 IF md='live' THEN
  SELECT t0.* INTO t FROM marketplace.city_commercial_receipt_templates t0
  JOIN marketplace.city_commercial_public_offer_disclosures d0 ON d0.id=t0.disclosure_id AND d0.seller_id=issuer AND d0.offer_scope_id=scope_id AND d0.terms_sha256=s.terms_sha256
  JOIN marketplace.city_commercial_public_entities e ON e.id=d0.entity_id AND e.mode='live'
  WHERE t0.offer_scope_id=scope_id AND t0.issuer_org_id=issuer AND t0.mode='live' AND t0.reviewed_at<=source.captured_at AND t0.expires_at>source.captured_at AND NOT EXISTS(SELECT FROM marketplace.city_commercial_receipt_template_revocations v WHERE v.template_id=t0.id) AND d0.approved_at<=source.captured_at AND d0.valid_until>source.captured_at AND d0.revoked_at IS NULL AND e.approved_at<=source.captured_at AND e.valid_until>source.captured_at AND e.revoked_at IS NULL
  AND EXISTS(SELECT FROM marketplace.platform_roles WHERE user_id=t0.finance_id AND platform_role='FINANCE' AND revoked_at IS NULL AND granted_at<=t0.reviewed_at)
  AND marketplace.lock_city_public_disclosure_staff(t0.verifier_id,t0.ops_id,issuer)
  AND NOT EXISTS(SELECT FROM marketplace.organisation_members WHERE organisation_id=issuer AND user_id=t0.finance_id AND membership_status='ACTIVE')
  ORDER BY t0.version DESC LIMIT 1;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO d FROM marketplace.city_commercial_public_offer_disclosures WHERE id=t.disclosure_id; name:=d.seller_legal_name;
 END IF;
 INSERT INTO marketplace.city_commercial_customer_receipts(id,order_id,payment_id,capture_event_id,cash_receipt_id,customer_profile_id,offer_scope_id,issuer_org_id,template_id,mode,journey,document_number,order_number,product_name,sku_code,seller_name,quantity,unit_minor,subtotal_minor,tax_minor,fulfilment_minor,capture_minor,currency,captured_at)
 VALUES(rid,o.id,source.payment_id,source.event_id,source.cash_id,o.customer_profile_id,scope_id,issuer,t.id,md,journey,(CASE WHEN md='test' THEN 'QA-RECEIPT-' ELSE 'PAYMENT-RECEIPT-' END)||rid,o.order_number,l.product_name_snapshot,l.sku_code_snapshot,name,qty,(l.unit_price_snapshot*100)::bigint,(o.subtotal*100)::bigint,(o.tax_total*100)::bigint,(o.delivery_fee*100)::bigint,source.amount_minor,'INR',source.captured_at) RETURNING * INTO r;
 RETURN marketplace.city_commercial_customer_receipt_json(r);
END $$;
CREATE FUNCTION marketplace.list_my_city_commercial_customer_receipt_orders(p_limit integer DEFAULT 20)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x."createdAt" DESC),'[]'::jsonb) FROM (
 SELECT o.id AS "orderId",o.order_number AS "orderNumber",l.product_name_snapshot AS "productName",o.created_at AS "createdAt",coalesce(c.mode,h.mode) mode
 FROM marketplace.orders o JOIN marketplace.customer_profiles cp ON cp.id=o.customer_profile_id AND cp.user_id=marketplace.current_auth_user_id()
 JOIN marketplace.order_lines l ON l.order_id=o.id
 LEFT JOIN marketplace.city_commercial_checkout_orders c ON c.order_id=o.id
 LEFT JOIN marketplace.city_commercial_home_checkout_orders h ON h.order_id=o.id
 WHERE (c.order_id IS NULL)<>(h.order_id IS NULL) AND (SELECT count(*) FROM marketplace.city_commercial_customer_receipt_source(o.id))=1
 AND p_limit BETWEEN 1 AND 50 ORDER BY o.created_at DESC LIMIT CASE WHEN p_limit BETWEEN 1 AND 50 THEN p_limit ELSE 0 END
 ) x
$$;
REVOKE ALL ON FUNCTION marketplace.city_commercial_customer_receipt_source(uuid),marketplace.city_commercial_customer_receipt_json(marketplace.city_commercial_customer_receipts),marketplace.read_my_city_commercial_customer_receipt(uuid),marketplace.list_my_city_commercial_customer_receipt_orders(integer) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.read_my_city_commercial_customer_receipt(uuid),marketplace.list_my_city_commercial_customer_receipt_orders(integer) TO authenticated;
COMMIT;
