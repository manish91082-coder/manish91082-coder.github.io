-- Atomic multiple-cart-line confirmation composed from existing canonical
-- one-SKU/one-legal-seller/one-pickup checkout. No multi-merchant payment or charge.
BEGIN;
CREATE TABLE marketplace.city_commercial_pickup_batches (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 buyer_user_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 customer_profile_id uuid NOT NULL REFERENCES marketplace.customer_profiles(id),
 request_id uuid NOT NULL,
 reviewed_entries_sha256 text NOT NULL CHECK(reviewed_entries_sha256~'^[a-f0-9]{64}$'),
 order_count integer NOT NULL CHECK(order_count BETWEEN 1 AND 12),
 total_minor bigint NOT NULL CHECK(total_minor BETWEEN 100 AND 11999999999988),
 total_pickup_fee_minor bigint NOT NULL CHECK(total_pickup_fee_minor BETWEEN 0 AND total_minor),
 currency text NOT NULL CHECK(currency='INR'),
 mode text NOT NULL CHECK(mode IN('test','live')),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(customer_profile_id,request_id)
);
CREATE TABLE marketplace.city_commercial_pickup_batch_orders (
 batch_id uuid NOT NULL REFERENCES marketplace.city_commercial_pickup_batches(id),
 ordinal integer NOT NULL CHECK(ordinal BETWEEN 1 AND 12),
 order_id uuid NOT NULL UNIQUE REFERENCES marketplace.city_commercial_checkout_orders(order_id),
 entry_request_id uuid NOT NULL,
 offer_scope_id uuid NOT NULL REFERENCES marketplace.city_commercial_offer_scopes(id),
 seller_organisation_id uuid NOT NULL REFERENCES marketplace.organisations(id),
 merchant_scope_id uuid NOT NULL REFERENCES marketplace.commercial_merchant_seller_scopes(id),
 pickup_slot_id uuid NOT NULL REFERENCES marketplace.assisted_pickup_slots(id),
 total_minor bigint NOT NULL CHECK(total_minor BETWEEN 100 AND 999999999999),
 pickup_fee_minor bigint NOT NULL CHECK(pickup_fee_minor BETWEEN 0 AND total_minor),
 PRIMARY KEY(batch_id,ordinal),UNIQUE(batch_id,entry_request_id),UNIQUE(batch_id,offer_scope_id)
);
ALTER TABLE marketplace.city_commercial_pickup_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_commercial_pickup_batches FORCE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_commercial_pickup_batch_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_commercial_pickup_batch_orders FORCE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.city_commercial_pickup_batches,marketplace.city_commercial_pickup_batch_orders FROM PUBLIC,anonymous,authenticated;
CREATE TRIGGER city_commercial_batch_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.city_commercial_pickup_batches
 FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_checkout_rewrite();
CREATE TRIGGER city_commercial_batch_orders_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.city_commercial_pickup_batch_orders
 FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_checkout_rewrite();

-- Private immutable receipt of confirmation; never disclose provider or
-- merchant-account identifiers, proof/secret hashes or other buyers' records.
CREATE FUNCTION marketplace.read_my_city_commercial_pickup_batch(p_batch_request_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
 SELECT jsonb_build_object('batch_id',b.id,'batch_request_id',b.request_id,'order_count',b.order_count,
  'total_minor',b.total_minor,'total_pickup_fee_minor',b.total_pickup_fee_minor,'currency',b.currency,'mode',b.mode,
  'payment_model','SEPARATE_CANONICAL_ORDER_PAYMENTS','orders',(
   SELECT coalesce(jsonb_agg(jsonb_build_object('order_id',x.order_id,'entry_request_id',x.entry_request_id,'offer_scope_id',x.offer_scope_id,
    'seller_id',x.seller_organisation_id,'pickup_slot_id',x.pickup_slot_id,'total_minor',x.total_minor,'pickup_fee_minor',x.pickup_fee_minor,
    'separate_payment_obligation',true) ORDER BY x.ordinal),'[]'::jsonb)
    FROM marketplace.city_commercial_pickup_batch_orders x WHERE x.batch_id=b.id))
 FROM marketplace.city_commercial_pickup_batches b
 JOIN marketplace.customer_profiles c ON c.id=b.customer_profile_id AND c.user_id=auth.uid() AND b.buyer_user_id=c.user_id
 WHERE b.request_id=p_batch_request_id AND b.order_count=(SELECT count(*) FROM marketplace.city_commercial_pickup_batch_orders x WHERE x.batch_id=b.id)
$$;

CREATE FUNCTION marketplace.submit_my_city_commercial_pickup_batch(p_batch_request_id uuid,p_entries jsonb,p_confirmed boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=auth.uid(); customer uuid; entry jsonb; normalized jsonb; digest text; n integer; row_number integer:=0;
 prior marketplace.city_commercial_pickup_batches; b uuid; checked jsonb; scope uuid; sl uuid; req uuid; qty integer; proof text;
 total bigint:=0; fee bigint:=0; v_mode text; canonical marketplace.city_commercial_checkout_orders; v_order_id uuid; slot_need record;
BEGIN
 IF actor IS NULL OR p_batch_request_id IS NULL OR p_confirmed IS DISTINCT FROM true OR jsonb_typeof(p_entries) IS DISTINCT FROM 'array'
 OR octet_length(p_entries::text)>131072 THEN RAISE EXCEPTION 'commercial_batch_confirmation_required' USING ERRCODE='22023'; END IF;
 n:=jsonb_array_length(p_entries);
 IF n NOT BETWEEN 1 AND 12 THEN RAISE EXCEPTION 'commercial_batch_limit_required' USING ERRCODE='22023'; END IF;
 FOR entry IN SELECT value FROM jsonb_array_elements(p_entries) LOOP
  IF jsonb_typeof(entry) IS DISTINCT FROM 'object' OR (SELECT count(*) FROM jsonb_object_keys(CASE WHEN jsonb_typeof(entry)='object' THEN entry ELSE '{}'::jsonb END))<>6
   OR NOT (entry ?& ARRAY['request_id','offer_scope_id','pickup_slot_id','quantity','reviewed_quote','proof_sha256'])
   OR jsonb_typeof(entry->'request_id') IS DISTINCT FROM 'string' OR jsonb_typeof(entry->'offer_scope_id') IS DISTINCT FROM 'string'
   OR jsonb_typeof(entry->'pickup_slot_id') IS DISTINCT FROM 'string' OR jsonb_typeof(entry->'proof_sha256') IS DISTINCT FROM 'string'
   OR jsonb_typeof(entry->'quantity') IS DISTINCT FROM 'number' OR jsonb_typeof(entry->'reviewed_quote') IS DISTINCT FROM 'object'
   OR (entry->>'request_id') !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
   OR (entry->>'offer_scope_id') !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
   OR (entry->>'pickup_slot_id') !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
   OR (entry->>'proof_sha256') !~ '^[0-9a-f]{64}$' OR (entry->>'quantity') !~ '^[1-9][0-9]{0,2}$'
  THEN RAISE EXCEPTION 'commercial_batch_entry_invalid' USING ERRCODE='22023'; END IF;
  IF (entry->>'quantity')::integer NOT BETWEEN 1 AND 100 OR (entry->>'request_id')::uuid=p_batch_request_id
  THEN RAISE EXCEPTION 'commercial_batch_entry_invalid' USING ERRCODE='22023'; END IF;
 END LOOP;
 IF (SELECT count(DISTINCT e->>'request_id') FROM jsonb_array_elements(p_entries) e)<>n
 OR (SELECT count(DISTINCT e->>'offer_scope_id') FROM jsonb_array_elements(p_entries) e)<>n
 OR (SELECT count(DISTINCT e->>'proof_sha256') FROM jsonb_array_elements(p_entries) e)<>n
 THEN RAISE EXCEPTION 'commercial_batch_duplicate_entry' USING ERRCODE='22023'; END IF;
 -- Canonical sorted set permits exact semantic replay even if cart UI reordered
 -- its identical entries. Request and proof digests are kept within a batch SHA.
 SELECT jsonb_agg(value ORDER BY value->>'offer_scope_id',value->>'request_id') INTO normalized FROM jsonb_array_elements(p_entries);
 digest:=encode(sha256(convert_to(normalized::text,'UTF8')),'hex');
 -- Serialize this buyer across concurrent batch and canonical item requests.
 -- Current buyer helper already takes shared locks on this canonical customer.
 SELECT id INTO customer FROM marketplace.customer_profiles WHERE user_id=actor FOR UPDATE;
 IF customer IS NULL OR NOT marketplace.lock_city_commercial_buyer_current(customer) THEN RAISE EXCEPTION 'commercial_buyer_scope_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO prior FROM marketplace.city_commercial_pickup_batches WHERE customer_profile_id=customer AND request_id=p_batch_request_id;
 IF FOUND THEN
  IF prior.buyer_user_id<>actor OR prior.reviewed_entries_sha256<>digest OR prior.order_count<>n THEN RAISE EXCEPTION 'commercial_batch_conflicting_replay' USING ERRCODE='22023'; END IF;
  checked:=marketplace.read_my_city_commercial_pickup_batch(p_batch_request_id);
  IF checked IS NULL THEN RAISE EXCEPTION 'commercial_batch_receipt_incomplete' USING ERRCODE='55000'; END IF;
  RETURN checked;
 END IF;
 -- Never attach previously created standalone/other batch orders to a new cart
 -- confirmation; original per-entry idempotency remains canonical.
 IF EXISTS(SELECT 1 FROM marketplace.city_commercial_checkout_orders c JOIN jsonb_array_elements(normalized) e ON c.request_id=(e->>'request_id')::uuid WHERE c.customer_profile_id=customer)
 THEN RAISE EXCEPTION 'commercial_batch_entry_already_used' USING ERRCODE='22023'; END IF;
 -- Exact authoritative quotes, scope/merchant/actor locks in deterministic
 -- offer UUID order. Do not trust quote totals supplied by the browser.
 FOR entry IN SELECT value FROM jsonb_array_elements(normalized) LOOP
  checked:=marketplace.city_commercial_pickup_quote((entry->>'offer_scope_id')::uuid,(entry->>'pickup_slot_id')::uuid,(entry->>'quantity')::integer);
  IF checked IS NULL OR checked IS DISTINCT FROM entry->'reviewed_quote' THEN
   RAISE EXCEPTION 'commercial_batch_quote_changed' USING ERRCODE='55000'; END IF;
  IF v_mode IS NULL THEN v_mode:=checked->>'mode'; END IF;
  IF v_mode IS DISTINCT FROM checked->>'mode' OR checked->>'currency'<>'INR' THEN RAISE EXCEPTION 'commercial_batch_mode_mismatch' USING ERRCODE='55000'; END IF;
  total:=total+(checked->>'total_minor')::bigint;fee:=fee+(checked->>'pickup_fee_minor')::bigint;
 END LOOP;
 -- Conservative: no duplicate seller/SKU/site across separate scope revisions
 -- or pickup slots in one batch. The form must consolidate that physical item
 -- or present separately reviewed future split logic. Different legal owners
 -- of the same SKU remain independent canonical stock.
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(normalized) e GROUP BY e->'reviewed_quote'->>'seller_id',e->'reviewed_quote'->>'sku_id',e->'reviewed_quote'->>'pickup_location_id' HAVING count(*)>1)
 THEN RAISE EXCEPTION 'commercial_batch_duplicate_stock_scope' USING ERRCODE='22023'; END IF;
 -- Distinct pickup slots locked before stock, deterministic order, capacity
 -- aggregate is number of independent canonical pickup-order holds.
 FOR slot_need IN SELECT (e->>'pickup_slot_id')::uuid slot_id,count(*) needed FROM jsonb_array_elements(normalized) e GROUP BY 1 ORDER BY 1 LOOP
  PERFORM 1 FROM marketplace.assisted_pickup_slots s WHERE s.id=slot_need.slot_id AND s.slot_status='OPEN' AND s.closes_at>clock_timestamp()
  AND marketplace.pickup_public_remaining(s)>=slot_need.needed FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'commercial_batch_pickup_capacity_unavailable' USING ERRCODE='55000'; END IF;
 END LOOP;
 INSERT INTO marketplace.city_commercial_pickup_batches(buyer_user_id,customer_profile_id,request_id,reviewed_entries_sha256,order_count,total_minor,total_pickup_fee_minor,currency,mode)
 VALUES(actor,customer,p_batch_request_id,digest,n,total,fee,'INR',v_mode) RETURNING id INTO b;
 -- Execute each actual canonical item checkout in stable physical stock scope
 -- order (seller, SKU, pickup site, exact offer). No exception catch here:
 -- failure of any order/reservation/slot/quote rolls back ALL writes.
 FOR entry IN SELECT value FROM jsonb_array_elements(normalized) ORDER BY value->'reviewed_quote'->>'seller_id',value->'reviewed_quote'->>'sku_id',value->'reviewed_quote'->>'pickup_location_id',value->>'offer_scope_id' LOOP
  req:=(entry->>'request_id')::uuid;scope:=(entry->>'offer_scope_id')::uuid;sl:=(entry->>'pickup_slot_id')::uuid;qty:=(entry->>'quantity')::integer;proof:=entry->>'proof_sha256';
  v_order_id:=marketplace.submit_my_city_commercial_pickup(req,scope,sl,qty,entry->'reviewed_quote',proof,true);
  SELECT * INTO canonical FROM marketplace.city_commercial_checkout_orders c WHERE c.order_id=v_order_id AND c.customer_profile_id=customer
   AND c.request_id=req AND c.offer_scope_id=scope AND c.pickup_slot_id=sl AND c.mode=v_mode AND c.reviewed_quote=entry->'reviewed_quote';
  IF NOT FOUND THEN RAISE EXCEPTION 'commercial_batch_canonical_readback_failed' USING ERRCODE='55000'; END IF;
  row_number:=row_number+1;
  INSERT INTO marketplace.city_commercial_pickup_batch_orders(batch_id,ordinal,order_id,entry_request_id,offer_scope_id,seller_organisation_id,merchant_scope_id,pickup_slot_id,total_minor,pickup_fee_minor)
  VALUES(b,row_number,v_order_id,req,scope,canonical.seller_organisation_id,canonical.merchant_scope_id,sl,canonical.amount_minor,(canonical.reviewed_quote->>'pickup_fee_minor')::bigint);
 END LOOP;
 checked:=marketplace.read_my_city_commercial_pickup_batch(p_batch_request_id);
 IF checked IS NULL OR (SELECT sum(x.total_minor) FROM marketplace.city_commercial_pickup_batch_orders x WHERE x.batch_id=b)<>total
 OR (SELECT sum(x.pickup_fee_minor) FROM marketplace.city_commercial_pickup_batch_orders x WHERE x.batch_id=b)<>fee
 THEN RAISE EXCEPTION 'commercial_batch_receipt_incomplete' USING ERRCODE='55000'; END IF;
 INSERT INTO marketplace.audit_events(actor_user_id,action,target_type,target_id,request_id,event_metadata)
 VALUES(actor,'CITY_COMMERCIAL_PICKUP_BATCH_CONFIRMED','city_commercial_pickup_batch',b,p_batch_request_id::text,
 jsonb_build_object('order_count',n,'total_minor',total,'separate_payment_obligations',true,'payment_initiated',false));
 RETURN checked;
END $$;
REVOKE ALL ON FUNCTION marketplace.read_my_city_commercial_pickup_batch(uuid),marketplace.submit_my_city_commercial_pickup_batch(uuid,jsonb,boolean) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.read_my_city_commercial_pickup_batch(uuid),marketplace.submit_my_city_commercial_pickup_batch(uuid,jsonb,boolean) TO authenticated;
COMMIT;
