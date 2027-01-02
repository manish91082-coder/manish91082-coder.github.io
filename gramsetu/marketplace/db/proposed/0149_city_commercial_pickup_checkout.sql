-- Commercial-capable one-seller, one-SKU, ambient city pickup, default-off through 0148 + 0146 + 0144.
-- Uses canonical orders, line, reservation and assisted pickup capacity. No payment or handover here.
BEGIN;
CREATE TABLE marketplace.city_commercial_checkout_orders (
 order_id uuid PRIMARY KEY REFERENCES marketplace.orders(id),
 customer_profile_id uuid NOT NULL REFERENCES marketplace.customer_profiles(id),
 request_id uuid NOT NULL,
 offer_scope_id uuid NOT NULL REFERENCES marketplace.city_commercial_offer_scopes(id),
 listing_id uuid NOT NULL REFERENCES marketplace.seller_listings(id),
 seller_organisation_id uuid NOT NULL REFERENCES marketplace.organisations(id),
 pickup_approval_id uuid NOT NULL REFERENCES marketplace.partner_pickup_site_approvals(id),
 pickup_slot_id uuid NOT NULL REFERENCES marketplace.assisted_pickup_slots(id),
 pickup_location_id uuid NOT NULL REFERENCES marketplace.inventory_locations(id),
 pickup_partner_id uuid NOT NULL REFERENCES marketplace.partner_profiles(id),
 route_id uuid NOT NULL REFERENCES marketplace.fulfilment_routes(id),
 quantity integer NOT NULL CHECK(quantity BETWEEN 1 AND 100),
 reviewed_quote jsonb NOT NULL CHECK(jsonb_typeof(reviewed_quote)='object'),
 merchant_scope_id uuid NOT NULL REFERENCES marketplace.commercial_merchant_seller_scopes(id),
 mode text NOT NULL CHECK(mode IN ('test','live')),
 amount_minor bigint NOT NULL CHECK(amount_minor BETWEEN 100 AND 999999999999),
 eligible_until timestamptz NOT NULL CHECK(isfinite(eligible_until)),
 stock_reservation_id uuid NOT NULL UNIQUE REFERENCES marketplace.stock_reservations(id),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(customer_profile_id,request_id), CHECK(created_at<eligible_until)
);
CREATE TABLE marketplace.city_commercial_seller_acceptances (
 order_id uuid PRIMARY KEY REFERENCES marketplace.city_commercial_checkout_orders(order_id),
 actor_user_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 confirmation_request_id uuid NOT NULL,
 accepted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(actor_user_id,confirmation_request_id)
);
ALTER TABLE marketplace.city_commercial_checkout_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_commercial_checkout_orders FORCE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_commercial_seller_acceptances ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_commercial_seller_acceptances FORCE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.city_commercial_checkout_orders,marketplace.city_commercial_seller_acceptances FROM PUBLIC,anonymous,authenticated;
CREATE FUNCTION marketplace.reject_city_commercial_checkout_rewrite() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$ BEGIN RAISE EXCEPTION 'commercial_checkout_history_immutable' USING ERRCODE='55000'; END $$;
CREATE TRIGGER commercial_checkout_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.city_commercial_checkout_orders FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_checkout_rewrite();
CREATE TRIGGER commercial_acceptance_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.city_commercial_seller_acceptances FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_checkout_rewrite();

CREATE FUNCTION marketplace.city_commercial_pickup_quote(p_scope uuid,p_slot uuid,p_quantity integer) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE s marketplace.city_commercial_offer_scopes; q jsonb; v_total numeric;
BEGIN
 IF p_scope IS NULL OR p_slot IS NULL OR p_quantity IS NULL OR p_quantity NOT BETWEEN 1 AND 100 OR NOT marketplace.city_commercial_offer_scope_is_current(p_scope,true) THEN RETURN NULL; END IF;
 SELECT * INTO s FROM marketplace.city_commercial_offer_scopes WHERE id=p_scope;
 v_total=(s.unit_price_minor::numeric+s.tax_per_unit_minor)*p_quantity+s.pickup_fee_minor;
 IF p_quantity>s.max_quantity OR v_total<100 OR v_total>999999999999 THEN RETURN NULL; END IF;
 SELECT jsonb_build_object('offer_scope_id',s.id,'revision',s.revision,'terms_sha256',s.terms_sha256,'listing_id',l.id,'sku_id',sku.id,'sku_code',sku.sku_code,'product_name',sku.product_name,
  'seller_name',seller.public_name,'seller_id',seller.id,'sale_model',s.sale_model,'seller_of_record_id',seller.id,'stock_owner_id',seller.id,'invoice_issuer_id',seller.id,'refund_owner_id',seller.id,'pickup_approval_id',a.id,'pickup_location_id',loc.id,'pickup_site_name',loc.location_name,'pickup_slot_id',slot.id,'pickup_partner_id',a.pickup_partner_id,
  'pin',s.pincode,'opens_at',slot.opens_at AT TIME ZONE 'UTC','closes_at',slot.closes_at AT TIME ZONE 'UTC',
  'quantity',p_quantity,'currency','INR','unit_price_minor',s.unit_price_minor,'subtotal_minor',s.unit_price_minor*p_quantity,'tax_minor',s.tax_per_unit_minor*p_quantity,'pickup_fee_minor',s.pickup_fee_minor,'total_minor',v_total)
 INTO q FROM marketplace.seller_listings l JOIN marketplace.product_skus sku ON sku.id=l.product_sku_id JOIN marketplace.organisations seller ON seller.id=l.organisation_id
 JOIN marketplace.partner_pickup_site_approvals a ON a.id=s.pickup_approval_id JOIN marketplace.inventory_locations loc ON loc.id=a.pickup_location_id
 JOIN marketplace.assisted_pickup_slots slot ON slot.id=p_slot AND slot.pickup_location_id=loc.id
 JOIN marketplace.fulfilment_handling_policies h ON h.product_sku_id=sku.id
 WHERE l.id=s.listing_id AND slot.slot_status='OPEN' AND marketplace.pickup_public_remaining(slot)>0
 AND GREATEST(slot.opens_at,clock_timestamp())<LEAST(slot.closes_at,s.valid_until,clock_timestamp()+interval '30 minutes')
 AND LEAST(slot.closes_at,s.valid_until)>clock_timestamp()+interval '1 minute'
 AND EXISTS(SELECT 1 FROM marketplace.inventory_lots lot WHERE lot.organisation_id=l.organisation_id AND lot.product_sku_id=sku.id AND lot.inventory_location_id=loc.id AND lot.lot_status='AVAILABLE' AND lot.quantity_available>=p_quantity AND lot.quantity_available<>'NaN'::numeric AND marketplace.city_commercial_lot_is_current(lot.id,p_scope,p_quantity)
  AND (NOT h.requires_lot_expiry OR lot.expires_on IS NOT NULL) AND (lot.expires_on IS NULL OR lot.expires_on>((clock_timestamp()+interval '30 minutes') AT TIME ZONE 'Asia/Kolkata')::date));
 RETURN q;
END $$;
CREATE FUNCTION marketplace.read_my_city_commercial_pickup_quote(p_scope uuid,p_slot uuid,p_quantity integer) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE buyer uuid; q jsonb;
BEGIN
 SELECT id INTO buyer FROM marketplace.customer_profiles WHERE user_id=auth.uid();
 IF buyer IS NULL OR NOT marketplace.lock_city_commercial_buyer_current(buyer) THEN RAISE EXCEPTION 'commercial_buyer_scope_required' USING ERRCODE='42501'; END IF;
 q:=marketplace.city_commercial_pickup_quote(p_scope,p_slot,p_quantity);
 IF q IS NULL THEN RAISE EXCEPTION 'commercial_pickup_offer_unavailable' USING ERRCODE='55000'; END IF;
 RETURN q;
END $$;

-- Client creates a cryptographically random 32-byte secret and retains it securely before sending only the SHA-256.
-- Raw proof is never stored or returned by this database. Lost secret must use separate owner-authenticated recovery; fail closed meanwhile.
CREATE FUNCTION marketplace.submit_my_city_commercial_pickup(p_request_id uuid,p_scope uuid,p_slot uuid,p_quantity integer,p_reviewed_quote jsonb,p_proof_sha256 text,p_confirmed boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE customer uuid; v_scope marketplace.city_commercial_offer_scopes; saved marketplace.city_commercial_checkout_orders;
  v_q jsonb; v_order uuid; v_line uuid; v_assignment uuid; v_lot uuid; v_plan marketplace.assisted_pickup_plans; v_end timestamptz; v_counter uuid; v_sku uuid; v_site uuid; v_seller uuid;
BEGIN
 IF p_request_id IS NULL OR p_scope IS NULL OR p_slot IS NULL OR p_quantity IS NULL OR p_quantity NOT BETWEEN 1 AND 100 OR p_confirmed IS DISTINCT FROM true
 OR jsonb_typeof(p_reviewed_quote) IS DISTINCT FROM 'object' OR p_proof_sha256 IS NULL OR p_proof_sha256!~'^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'commercial_pickup_confirmation_required' USING ERRCODE='22023'; END IF;
 SELECT id INTO customer FROM marketplace.customer_profiles WHERE user_id=auth.uid();
 IF customer IS NULL OR NOT marketplace.lock_city_commercial_buyer_current(customer) THEN RAISE EXCEPTION 'commercial_buyer_scope_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO saved FROM marketplace.city_commercial_checkout_orders WHERE customer_profile_id=customer AND request_id=p_request_id;
 IF FOUND THEN
  IF saved.offer_scope_id<>p_scope OR saved.pickup_slot_id<>p_slot OR saved.quantity<>p_quantity OR saved.reviewed_quote IS DISTINCT FROM p_reviewed_quote OR NOT EXISTS(SELECT 1 FROM marketplace.assisted_pickup_plans WHERE stock_reservation_id=saved.stock_reservation_id AND proof_sha256=p_proof_sha256) THEN RAISE EXCEPTION 'commercial_checkout_conflicting_replay' USING ERRCODE='22023'; END IF;
  RETURN saved.order_id;
 END IF;
 v_q:=marketplace.city_commercial_pickup_quote(p_scope,p_slot,p_quantity);
 IF v_q IS NULL OR v_q IS DISTINCT FROM p_reviewed_quote THEN RAISE EXCEPTION 'commercial_pickup_quote_changed' USING ERRCODE='55000'; END IF;
 SELECT * INTO v_scope FROM marketplace.city_commercial_offer_scopes WHERE id=p_scope FOR SHARE;
 SELECT user_id INTO v_counter FROM marketplace.organisation_members WHERE id=v_scope.counter_member_id FOR SHARE;
 v_sku:=(v_q->>'sku_id')::uuid;v_site:=(v_q->>'pickup_location_id')::uuid;v_seller:=(v_q->>'seller_id')::uuid;
 IF EXISTS(SELECT 1 FROM marketplace.organisation_members WHERE organisation_id=v_seller AND user_id=auth.uid() AND membership_status='ACTIVE') OR v_counter=auth.uid() THEN RAISE EXCEPTION 'commercial_checkout_actor_separation' USING ERRCODE='42501'; END IF;
 -- One canonical order anchor serializes duplicate customer/request submissions. Conflict path rechecks exact saved proof and price.
 INSERT INTO marketplace.orders(order_number,customer_profile_id,seller_organisation_id,delivery_address_snapshot,currency,subtotal,tax_total,delivery_fee,grand_total,order_status,idempotency_key)
 VALUES('GS-CITY-'||customer||'-'||p_request_id,customer,v_seller,jsonb_build_object('fulfilment','PICKUP','pickup_location_id',v_site),'INR',
 (v_q->>'subtotal_minor')::numeric/100,(v_q->>'tax_minor')::numeric/100,(v_q->>'pickup_fee_minor')::numeric/100,(v_q->>'total_minor')::numeric/100,'ORDER_CREATED','city-commercial:'||customer||':'||p_request_id)
 ON CONFLICT(idempotency_key) DO NOTHING RETURNING id INTO v_order;
 IF v_order IS NULL THEN
  SELECT * INTO saved FROM marketplace.city_commercial_checkout_orders WHERE customer_profile_id=customer AND request_id=p_request_id;
  IF NOT FOUND OR saved.offer_scope_id<>p_scope OR saved.pickup_slot_id<>p_slot OR saved.quantity<>p_quantity OR saved.reviewed_quote IS DISTINCT FROM p_reviewed_quote OR NOT EXISTS(SELECT 1 FROM marketplace.assisted_pickup_plans WHERE stock_reservation_id=saved.stock_reservation_id AND proof_sha256=p_proof_sha256) THEN RAISE EXCEPTION 'commercial_checkout_conflicting_replay' USING ERRCODE='22023'; END IF;
  RETURN saved.order_id;
 END IF;
 PERFORM 1 FROM marketplace.assisted_pickup_slots WHERE id=p_slot AND pickup_location_id=v_site AND slot_status='OPEN' AND marketplace.pickup_public_remaining(assisted_pickup_slots)>0 FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'commercial_pickup_slot_unavailable' USING ERRCODE='55000'; END IF;
 SELECT lot.id INTO v_lot FROM marketplace.inventory_lots lot JOIN marketplace.fulfilment_handling_policies h ON h.product_sku_id=lot.product_sku_id
 WHERE lot.organisation_id=v_seller AND lot.product_sku_id=v_sku AND lot.inventory_location_id=v_site AND lot.lot_status='AVAILABLE' AND lot.quantity_available>=p_quantity AND lot.quantity_available<>'NaN'::numeric AND marketplace.city_commercial_lot_is_current(lot.id,p_scope,p_quantity)
 AND h.verification_status='VERIFIED' AND h.handling_class='AMBIENT' AND (NOT h.requires_lot_expiry OR lot.expires_on IS NOT NULL) AND (lot.expires_on IS NULL OR lot.expires_on>((clock_timestamp()+interval '30 minutes') AT TIME ZONE 'Asia/Kolkata')::date)
 ORDER BY lot.expires_on NULLS LAST,lot.id LIMIT 1 FOR UPDATE OF lot;
 IF NOT FOUND OR marketplace.city_commercial_pickup_quote(p_scope,p_slot,p_quantity) IS DISTINCT FROM v_q THEN RAISE EXCEPTION 'commercial_pickup_stock_or_terms_changed' USING ERRCODE='55000'; END IF;
 SELECT LEAST(closes_at,v_scope.valid_until,clock_timestamp()+interval '30 minutes') INTO v_end FROM marketplace.assisted_pickup_slots WHERE id=p_slot;
 IF v_end<=clock_timestamp()+interval '1 minute' THEN RAISE EXCEPTION 'commercial_pickup_window_unavailable' USING ERRCODE='55000'; END IF;
 INSERT INTO marketplace.order_lines(order_id,product_sku_id,seller_listing_id,product_name_snapshot,sku_code_snapshot,quantity,unit_price_snapshot,tax_snapshot,line_total)
 VALUES(v_order,v_sku,v_scope.listing_id,v_q->>'product_name',v_q->>'sku_code',p_quantity,(v_q->>'unit_price_minor')::numeric/100,(v_q->>'tax_minor')::numeric/100,((v_q->>'subtotal_minor')::numeric+(v_q->>'tax_minor')::numeric)/100) RETURNING id INTO v_line;
 INSERT INTO marketplace.partner_assignments(partner_profile_id,order_id,assignment_type,assignment_status) VALUES((v_q->>'pickup_partner_id')::uuid,v_order,'PICKUP','ACCEPTED') RETURNING id INTO v_assignment;
 v_plan:=marketplace.allocate_partner_pickup(v_line,v_lot,v_scope.pickup_approval_id,v_assignment,v_site,v_counter,p_proof_sha256,v_end,30,p_slot);
 SELECT LEAST(v_end,held_until) INTO v_end FROM marketplace.stock_reservations WHERE id=v_plan.stock_reservation_id;
 INSERT INTO marketplace.city_commercial_checkout_orders(order_id,customer_profile_id,request_id,offer_scope_id,listing_id,seller_organisation_id,pickup_approval_id,pickup_slot_id,pickup_location_id,pickup_partner_id,route_id,quantity,reviewed_quote,merchant_scope_id,mode,amount_minor,eligible_until,stock_reservation_id)
 VALUES(v_order,customer,p_request_id,p_scope,v_scope.listing_id,v_seller,v_scope.pickup_approval_id,p_slot,v_site,(v_q->>'pickup_partner_id')::uuid,v_scope.route_id,p_quantity,v_q,v_scope.merchant_scope_id,v_scope.mode,(v_q->>'total_minor')::bigint,v_end,v_plan.stock_reservation_id);
 INSERT INTO marketplace.order_events(order_id,previous_status,next_status,actor_user_id,event_note) VALUES(v_order,NULL,'ORDER_CREATED',auth.uid(),'CITY_COMMERCIAL_BUYER_CONFIRMED');
 RETURN v_order;
END $$;

-- Existing order current scope and canonical held stock are checked under order-first locks.
-- No new stock is demanded when the buyer already reserved the last unit. No payment lookup is recursive.
CREATE FUNCTION marketplace.city_commercial_checkout_is_current(p_order_id uuid) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE o marketplace.orders; c marketplace.city_commercial_checkout_orders; s marketplace.city_commercial_offer_scopes;
BEGIN
 SELECT * INTO o FROM marketplace.orders WHERE id=p_order_id FOR UPDATE;
 IF NOT FOUND OR o.order_status NOT IN ('ORDER_CREATED','SELLER_ACCEPTED','PAYMENT_PENDING','PACKED') THEN RETURN false; END IF;
 SELECT * INTO c FROM marketplace.city_commercial_checkout_orders WHERE order_id=o.id FOR SHARE;
 IF NOT FOUND OR c.eligible_until<=clock_timestamp() OR c.customer_profile_id<>o.customer_profile_id OR c.seller_organisation_id<>o.seller_organisation_id OR c.amount_minor<>o.grand_total*100 OR o.currency<>'INR'
 OR c.mode IS DISTINCT FROM (CASE WHEN current_database()~'^gramsetu_stock_test_[0-9a-f]{12}$' THEN 'test' ELSE 'live' END) THEN RETURN false; END IF;
 IF NOT marketplace.city_commercial_offer_scope_is_current(c.offer_scope_id,false) OR NOT marketplace.lock_city_commercial_buyer_current(o.customer_profile_id) THEN RETURN false; END IF;
 SELECT * INTO s FROM marketplace.city_commercial_offer_scopes WHERE id=c.offer_scope_id;
 IF (s.listing_id,s.pickup_approval_id,s.route_id,s.merchant_scope_id,s.mode) IS DISTINCT FROM (c.listing_id,c.pickup_approval_id,c.route_id,c.merchant_scope_id,c.mode) THEN RETURN false; END IF;
 PERFORM 1 FROM marketplace.order_lines line JOIN marketplace.stock_reservations hold ON hold.order_line_id=line.id
 JOIN marketplace.inventory_lots lot ON lot.id=hold.inventory_lot_id AND lot.inventory_location_id=c.pickup_location_id AND lot.organisation_id=c.seller_organisation_id AND lot.product_sku_id=line.product_sku_id
 JOIN marketplace.assisted_pickup_plans plan ON plan.stock_reservation_id=hold.id AND plan.partner_site_approval_id=c.pickup_approval_id AND plan.customer_profile_id=c.customer_profile_id AND plan.pickup_location_id=c.pickup_location_id
 JOIN marketplace.assisted_pickup_slot_holds sh ON sh.stock_reservation_id=hold.id AND sh.slot_id=c.pickup_slot_id
 JOIN marketplace.assisted_pickup_slots slot ON slot.id=sh.slot_id AND slot.pickup_location_id=c.pickup_location_id
 JOIN marketplace.partner_assignments ass ON ass.id=plan.pickup_assignment_id AND ass.order_id=o.id AND ass.partner_profile_id=c.pickup_partner_id
 WHERE line.order_id=o.id AND line.seller_listing_id=c.listing_id AND line.quantity=c.quantity AND hold.id=c.stock_reservation_id AND hold.quantity=c.quantity
 AND hold.released_at IS NULL AND hold.consumed_at IS NULL AND hold.held_until>clock_timestamp() AND plan.proof_expires_at>clock_timestamp()
 AND lot.lot_status='AVAILABLE' AND marketplace.city_commercial_lot_is_current(lot.id,c.offer_scope_id,0) AND (lot.expires_on IS NULL OR lot.expires_on>(clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::date)
 AND slot.slot_status='OPEN' AND slot.closes_at>clock_timestamp() AND ass.assignment_type='PICKUP' AND ass.assignment_status IN ('ACCEPTED','IN_PROGRESS')
 FOR SHARE OF line,hold,lot,plan,sh,slot,ass;
 IF NOT FOUND OR (SELECT count(*) FROM marketplace.order_lines WHERE order_id=o.id)<>1 THEN RETURN false; END IF;
 RETURN true;
END $$;
CREATE FUNCTION marketplace.city_commercial_order_fulfilment_eligible(p_order_id uuid) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE c marketplace.city_commercial_checkout_orders; a marketplace.city_commercial_seller_acceptances;
BEGIN
 IF NOT marketplace.city_commercial_checkout_is_current(p_order_id) THEN RETURN false; END IF;
 SELECT * INTO c FROM marketplace.city_commercial_checkout_orders WHERE order_id=p_order_id;
 SELECT * INTO a FROM marketplace.city_commercial_seller_acceptances WHERE order_id=p_order_id FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM 1 FROM marketplace.organisation_members WHERE organisation_id=c.seller_organisation_id AND user_id=a.actor_user_id AND membership_status='ACTIVE' AND member_role IN ('OWNER','ADMIN','SELLER_OPERATOR') FOR SHARE;
 RETURN FOUND;
END $$;
CREATE FUNCTION marketplace.city_commercial_order_payment_eligible(p_order_id uuid) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE c marketplace.city_commercial_checkout_orders;
BEGIN
 IF NOT marketplace.city_commercial_order_fulfilment_eligible(p_order_id) OR NOT EXISTS(SELECT 1 FROM marketplace.orders WHERE id=p_order_id AND order_status='SELLER_ACCEPTED') THEN RETURN false; END IF;
 SELECT * INTO c FROM marketplace.city_commercial_checkout_orders WHERE order_id=p_order_id;
 IF NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_offer_scopes s JOIN marketplace.seller_listings l ON l.id=s.listing_id WHERE s.id=c.offer_scope_id AND s.sales_enabled AND l.unit_price*100=s.unit_price_minor AND l.listing_status IN ('PUBLISHED','SOLD_OUT') AND (l.price_valid_from IS NULL OR l.price_valid_from<=clock_timestamp()) AND (l.price_valid_until IS NULL OR l.price_valid_until>clock_timestamp())) THEN RETURN false; END IF;
 RETURN marketplace.lock_commercial_merchant_scope_current(c.merchant_scope_id,c.seller_organisation_id,c.mode,true);
END $$;

CREATE FUNCTION marketplace.accept_city_commercial_pickup_order(p_order_id uuid,p_request_id uuid,p_confirmed boolean) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=auth.uid(); o marketplace.orders; c marketplace.city_commercial_checkout_orders; prior marketplace.city_commercial_seller_acceptances;
BEGIN
 IF actor IS NULL OR p_order_id IS NULL OR p_request_id IS NULL OR p_confirmed IS DISTINCT FROM true THEN RAISE EXCEPTION 'commercial_seller_confirmation_required' USING ERRCODE='22023'; END IF;
 SELECT * INTO o FROM marketplace.orders WHERE id=p_order_id FOR UPDATE;
 SELECT * INTO c FROM marketplace.city_commercial_checkout_orders WHERE order_id=p_order_id FOR SHARE;
 IF NOT FOUND OR NOT marketplace.lock_city_commercial_seller_current(c.seller_organisation_id) OR EXISTS(SELECT 1 FROM marketplace.customer_profiles WHERE id=c.customer_profile_id AND user_id=actor) THEN RAISE EXCEPTION 'commercial_seller_scope_required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM marketplace.organisation_members WHERE organisation_id=c.seller_organisation_id AND user_id=actor AND membership_status='ACTIVE' AND member_role IN ('OWNER','ADMIN','SELLER_OPERATOR') FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'commercial_seller_scope_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO prior FROM marketplace.city_commercial_seller_acceptances WHERE order_id=p_order_id;
 IF FOUND THEN IF prior.actor_user_id<>actor OR prior.confirmation_request_id<>p_request_id THEN RAISE EXCEPTION 'commercial_seller_confirmation_conflict' USING ERRCODE='22023'; END IF; RETURN p_order_id; END IF;
 IF o.order_status<>'ORDER_CREATED' OR NOT marketplace.city_commercial_checkout_is_current(p_order_id) THEN RAISE EXCEPTION 'commercial_seller_order_unavailable' USING ERRCODE='55000'; END IF;
 INSERT INTO marketplace.city_commercial_seller_acceptances(order_id,actor_user_id,confirmation_request_id) VALUES(p_order_id,actor,p_request_id);
 UPDATE marketplace.orders SET order_status='SELLER_ACCEPTED',updated_at=clock_timestamp() WHERE id=p_order_id AND order_status='ORDER_CREATED';
 INSERT INTO marketplace.order_events(order_id,previous_status,next_status,actor_user_id,event_note) VALUES(p_order_id,'ORDER_CREATED','SELLER_ACCEPTED',actor,'CITY_COMMERCIAL_SELLER_CONFIRMED');
 RETURN p_order_id;
END $$;
REVOKE ALL ON FUNCTION marketplace.reject_city_commercial_checkout_rewrite(),marketplace.city_commercial_pickup_quote(uuid,uuid,integer),marketplace.city_commercial_checkout_is_current(uuid),marketplace.city_commercial_order_fulfilment_eligible(uuid),marketplace.city_commercial_order_payment_eligible(uuid),marketplace.read_my_city_commercial_pickup_quote(uuid,uuid,integer),marketplace.submit_my_city_commercial_pickup(uuid,uuid,uuid,integer,jsonb,text,boolean),marketplace.accept_city_commercial_pickup_order(uuid,uuid,boolean) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.read_my_city_commercial_pickup_quote(uuid,uuid,integer),marketplace.submit_my_city_commercial_pickup(uuid,uuid,uuid,integer,jsonb,text,boolean),marketplace.accept_city_commercial_pickup_order(uuid,uuid,boolean) TO authenticated;
COMMIT;
