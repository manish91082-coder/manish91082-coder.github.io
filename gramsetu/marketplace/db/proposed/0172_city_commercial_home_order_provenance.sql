-- Distinct real-capable home checkout provenance and reviewed financial obligation.
-- No 0171 promotion, no pickup records. Test database only until separate
-- canonical gateway/settlement/dispatch/aftercare integration is complete.
BEGIN;
CREATE TABLE marketplace.city_commercial_home_contracts(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), home_scope_id uuid NOT NULL REFERENCES marketplace.city_commercial_home_quote_scopes(id),
 slot_id uuid NOT NULL REFERENCES marketplace.city_commercial_home_slot_reviews(slot_id), merchant_scope_id uuid NOT NULL REFERENCES marketplace.commercial_merchant_seller_scopes(id),
 seller_org_id uuid NOT NULL REFERENCES marketplace.organisations(id), delivery_org_id uuid NOT NULL REFERENCES marketplace.organisations(id),
 merchant_account_id uuid NOT NULL REFERENCES marketplace.commercial_merchant_accounts(id), merchant_receiving_org_id uuid NOT NULL REFERENCES marketplace.organisations(id),
 commission_org_id uuid NOT NULL REFERENCES marketplace.organisations(id), merchant_service_org_id uuid NOT NULL REFERENCES marketplace.organisations(id), tax_liability_org_id uuid NOT NULL REFERENCES marketplace.organisations(id),
 mode text NOT NULL CHECK(mode IN('test','live')), sale_model text NOT NULL CHECK(sale_model IN('INDEPENDENT_SELLER_ONLINE','FRANCHISE_RETAIL_OWNED')),
 home_terms_sha256 text NOT NULL CHECK(home_terms_sha256~'^[0-9a-f]{64}$'), settlement_agreement_sha256 text NOT NULL CHECK(settlement_agreement_sha256~'^[0-9a-f]{64}$'), bank_binding_sha256 text NOT NULL CHECK(bank_binding_sha256~'^[0-9a-f]{64}$'),
 seller_per_unit_minor bigint NOT NULL CHECK(seller_per_unit_minor>=0), commission_per_unit_minor bigint NOT NULL CHECK(commission_per_unit_minor>=0), merchant_per_unit_minor bigint NOT NULL CHECK(merchant_per_unit_minor>=0), tax_per_unit_minor bigint NOT NULL CHECK(tax_per_unit_minor>=0),
 delivery_partner_fee_minor bigint NOT NULL CHECK(delivery_partner_fee_minor>=0), merchant_delivery_fee_minor bigint NOT NULL CHECK(merchant_delivery_fee_minor>=0), provider_fee_bearer text NOT NULL CHECK(provider_fee_bearer IN('MERCHANT','COMMISSION')),
 finance_reviewer_id uuid NOT NULL REFERENCES neon_auth."user"(id), ops_approver_id uuid NOT NULL REFERENCES neon_auth."user"(id), approved_at timestamptz NOT NULL CHECK(isfinite(approved_at)), valid_until timestamptz NOT NULL CHECK(isfinite(valid_until)),
 checkout_enabled boolean NOT NULL DEFAULT false, revoked_at timestamptz, CHECK(seller_org_id<>delivery_org_id AND finance_reviewer_id<>ops_approver_id AND approved_at<valid_until), CHECK(revoked_at IS NULL OR NOT checkout_enabled), UNIQUE(home_scope_id,slot_id)
);
CREATE TABLE marketplace.city_commercial_home_checkout_orders(
 order_id uuid PRIMARY KEY REFERENCES marketplace.orders(id), customer_profile_id uuid NOT NULL REFERENCES marketplace.customer_profiles(id), request_id uuid NOT NULL,
 contract_id uuid NOT NULL REFERENCES marketplace.city_commercial_home_contracts(id), home_scope_id uuid NOT NULL REFERENCES marketplace.city_commercial_home_quote_scopes(id), address_review_id uuid NOT NULL REFERENCES marketplace.city_commercial_home_address_reviews(id),
 source_offer_scope_id uuid NOT NULL REFERENCES marketplace.city_commercial_offer_scopes(id), listing_id uuid NOT NULL REFERENCES marketplace.seller_listings(id), seller_org_id uuid NOT NULL REFERENCES marketplace.organisations(id), delivery_partner_id uuid NOT NULL REFERENCES marketplace.partner_profiles(id),
 lot_id uuid NOT NULL REFERENCES marketplace.inventory_lots(id), route_id uuid NOT NULL REFERENCES marketplace.fulfilment_routes(id), slot_id uuid NOT NULL REFERENCES marketplace.fulfilment_slot_capacity(id), quantity integer NOT NULL CHECK(quantity BETWEEN 1 AND 100),
 merchant_scope_id uuid NOT NULL REFERENCES marketplace.commercial_merchant_seller_scopes(id), mode text NOT NULL CHECK(mode IN('test','live')), amount_minor bigint NOT NULL CHECK(amount_minor BETWEEN 100 AND 999999999999), reviewed_quote jsonb NOT NULL CHECK(jsonb_typeof(reviewed_quote)='object'),
 order_line_id uuid NOT NULL UNIQUE REFERENCES marketplace.order_lines(id), stock_reservation_id uuid NOT NULL UNIQUE REFERENCES marketplace.stock_reservations(id), proof_sha256 text NOT NULL CHECK(proof_sha256~'^[0-9a-f]{64}$'), eligible_until timestamptz NOT NULL CHECK(isfinite(eligible_until)), created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK(created_at<eligible_until), UNIQUE(customer_profile_id,request_id)
);
CREATE TABLE marketplace.city_commercial_home_seller_acceptances(
 order_id uuid PRIMARY KEY REFERENCES marketplace.city_commercial_home_checkout_orders(order_id), actor_user_id uuid NOT NULL REFERENCES neon_auth."user"(id), request_id uuid NOT NULL, accepted_at timestamptz NOT NULL DEFAULT clock_timestamp(), UNIQUE(actor_user_id,request_id)
);
DO $$ DECLARE t text;BEGIN
 FOREACH t IN ARRAY ARRAY['city_commercial_home_contracts','city_commercial_home_checkout_orders','city_commercial_home_seller_acceptances'] LOOP
 EXECUTE format('ALTER TABLE marketplace.%I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('REVOKE ALL ON TABLE marketplace.%I FROM PUBLIC,anonymous,authenticated',t);
 END LOOP;
END $$;
CREATE TRIGGER home_checkout_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.city_commercial_home_checkout_orders FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();
CREATE TRIGGER home_acceptance_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.city_commercial_home_seller_acceptances FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();
CREATE FUNCTION marketplace.guard_city_commercial_home_contract() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
BEGIN
 IF TG_OP='DELETE' OR (TG_OP='UPDATE' AND ((to_jsonb(NEW)-ARRAY['checkout_enabled','revoked_at']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['checkout_enabled','revoked_at']) OR (OLD.revoked_at IS NOT NULL AND NEW IS DISTINCT FROM OLD))) THEN RAISE EXCEPTION 'home_commercial_contract_immutable' USING ERRCODE='55000'; END IF;
 IF NEW.checkout_enabled AND (NEW.mode<>'test' OR current_database()!~'^gramsetu_stock_test_[0-9a-f]{12}$') THEN RAISE EXCEPTION 'home_live_gateway_dispatch_settlement_release_required' USING ERRCODE='55000'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER home_contract_guard BEFORE INSERT OR UPDATE OR DELETE ON marketplace.city_commercial_home_contracts FOR EACH ROW EXECUTE FUNCTION marketplace.guard_city_commercial_home_contract();
CREATE TRIGGER home_contract_no_truncate BEFORE TRUNCATE ON marketplace.city_commercial_home_contracts FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();
-- Exact immutable contract and legal financial parties; no settlement recorded.
CREATE FUNCTION marketplace.city_commercial_home_contract_is_current(p_contract uuid,p_for_sale boolean) RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE c marketplace.city_commercial_home_contracts; h marketplace.city_commercial_home_quote_scopes; s marketplace.city_commercial_offer_scopes; delivery marketplace.service_areas;
BEGIN
 SELECT * INTO c FROM marketplace.city_commercial_home_contracts WHERE id=p_contract FOR SHARE;
 IF NOT FOUND OR NOT c.checkout_enabled OR c.revoked_at IS NOT NULL OR c.approved_at>clock_timestamp() OR c.valid_until<=clock_timestamp() OR c.mode<>'test' OR current_database()!~'^gramsetu_stock_test_[0-9a-f]{12}$' THEN RETURN false; END IF;
 SELECT * INTO h FROM marketplace.city_commercial_home_quote_scopes WHERE id=c.home_scope_id FOR SHARE;
 SELECT * INTO s FROM marketplace.city_commercial_offer_scopes WHERE id=h.source_offer_scope_id FOR SHARE;
 SELECT * INTO delivery FROM marketplace.service_areas WHERE id=h.delivery_service_area_id FOR SHARE;
 IF h.id IS NULL OR s.id IS NULL OR delivery.id IS NULL OR h.mode<>c.mode OR s.mode<>c.mode OR h.revoked_at IS NOT NULL OR NOT h.quotes_enabled OR h.valid_until<=clock_timestamp() OR c.valid_until>h.valid_until OR c.home_terms_sha256<>h.home_terms_sha256 OR c.sale_model<>s.sale_model OR c.merchant_scope_id<>s.merchant_scope_id OR c.delivery_org_id<>delivery.organisation_id OR c.seller_per_unit_minor+c.commission_per_unit_minor+c.merchant_per_unit_minor<>s.unit_price_minor OR c.tax_per_unit_minor<>s.tax_per_unit_minor OR c.delivery_partner_fee_minor+c.merchant_delivery_fee_minor<>h.delivery_fee_minor OR NOT marketplace.city_commercial_offer_scope_is_current(s.id,p_for_sale) OR NOT marketplace.city_commercial_delivery_coverage_is_reviewed(delivery.id) THEN RETURN false; END IF;
 PERFORM 1 FROM marketplace.commercial_merchant_seller_scopes m JOIN marketplace.seller_listings l ON l.organisation_id=m.seller_organisation_id AND l.id=s.listing_id WHERE m.id=c.merchant_scope_id AND m.seller_organisation_id=c.seller_org_id AND m.merchant_account_id=c.merchant_account_id FOR SHARE OF m,l;
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=c.finance_reviewer_id AND platform_role='FINANCE' AND revoked_at IS NULL AND granted_at<=c.approved_at FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=c.ops_approver_id AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL AND granted_at<=c.approved_at FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 IF EXISTS(SELECT 1 FROM marketplace.organisation_members WHERE organisation_id IN(c.seller_org_id,c.delivery_org_id) AND user_id IN(c.finance_reviewer_id,c.ops_approver_id) AND membership_status='ACTIVE') OR EXISTS(SELECT 1 FROM marketplace.organisations WHERE id IN(c.seller_org_id,c.delivery_org_id,c.merchant_receiving_org_id,c.commission_org_id,c.merchant_service_org_id,c.tax_liability_org_id) AND (organisation_status NOT IN('ACTIVE','VERIFIED') OR NULLIF(btrim(legal_name),'') IS NULL)) THEN RETURN false; END IF;
 RETURN true;
END $$;
-- Canonical stock+slot reservation for a NEW checkout, never 0171 promotion.
CREATE FUNCTION marketplace.submit_my_city_commercial_home_checkout(p_request uuid,p_contract uuid,p_address_review uuid,p_quantity integer,p_quote jsonb,p_proof_sha256 text,p_confirmed boolean) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=marketplace.current_auth_user_id(); customer uuid; c marketplace.city_commercial_home_contracts; h marketplace.city_commercial_home_quote_scopes; s marketplace.city_commercial_offer_scopes; q jsonb; prior marketplace.city_commercial_home_checkout_orders; cap marketplace.city_commercial_home_slot_reviews; lot marketplace.inventory_lots; oid uuid; line uuid; hold marketplace.stock_reservations; end_at timestamptz; sku marketplace.product_skus; delivery uuid;
BEGIN
 IF current_database()!~'^gramsetu_stock_test_[0-9a-f]{12}$' THEN RAISE EXCEPTION 'home_live_gateway_dispatch_settlement_release_required' USING ERRCODE='42501'; END IF;
 IF actor IS NULL OR p_request IS NULL OR p_contract IS NULL OR p_address_review IS NULL OR p_quantity IS NULL OR p_quantity NOT BETWEEN 1 AND 100 OR p_confirmed IS DISTINCT FROM true OR jsonb_typeof(p_quote) IS DISTINCT FROM 'object' OR p_proof_sha256 IS NULL OR p_proof_sha256!~'^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'home_checkout_confirmation_required' USING ERRCODE='22023'; END IF;
 SELECT id INTO customer FROM marketplace.customer_profiles WHERE user_id=actor FOR UPDATE;
 IF customer IS NULL OR NOT marketplace.lock_city_commercial_buyer_current(customer) THEN RAISE EXCEPTION 'home_checkout_buyer_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO prior FROM marketplace.city_commercial_home_checkout_orders WHERE customer_profile_id=customer AND request_id=p_request;
 IF FOUND THEN IF (prior.contract_id,prior.address_review_id,prior.reviewed_quote,prior.quantity,prior.proof_sha256) IS DISTINCT FROM (p_contract,p_address_review,p_quote,p_quantity,p_proof_sha256) THEN RAISE EXCEPTION 'home_checkout_conflicting_replay' USING ERRCODE='22023'; END IF; RETURN prior.order_id; END IF;
 IF NOT marketplace.city_commercial_home_contract_is_current(p_contract,true) THEN RAISE EXCEPTION 'home_checkout_contract_required' USING ERRCODE='55000'; END IF;
 SELECT * INTO c FROM marketplace.city_commercial_home_contracts WHERE id=p_contract;
 SELECT * INTO h FROM marketplace.city_commercial_home_quote_scopes WHERE id=c.home_scope_id;
 SELECT * INTO s FROM marketplace.city_commercial_offer_scopes WHERE id=h.source_offer_scope_id;
 SELECT partner_profile_id INTO delivery FROM marketplace.service_areas WHERE id=h.delivery_service_area_id;
 IF actor IN(c.finance_reviewer_id,c.ops_approver_id) OR EXISTS(SELECT 1 FROM marketplace.organisation_members WHERE organisation_id IN(c.seller_org_id,c.delivery_org_id) AND user_id=actor AND membership_status='ACTIVE') THEN RAISE EXCEPTION 'home_checkout_actor_separation' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM marketplace.fulfilment_slot_capacity WHERE id=c.slot_id FOR UPDATE;
 SELECT * INTO cap FROM marketplace.city_commercial_home_slot_reviews WHERE slot_id=c.slot_id FOR SHARE;
 SELECT * INTO lot FROM marketplace.inventory_lots WHERE id=h.inventory_lot_id FOR UPDATE;
 q:=marketplace.read_my_city_commercial_home_quote(h.id,c.slot_id,p_address_review,p_quantity);
 IF q-'review_until' IS DISTINCT FROM p_quote-'review_until' OR (p_quote->>'review_until')::timestamptz IS NULL OR (p_quote->>'review_until')::timestamptz<=clock_timestamp()+interval '1 minute' OR (p_quote->>'review_until')::timestamptz>(q->>'review_until')::timestamptz THEN RAISE EXCEPTION 'home_checkout_quote_changed' USING ERRCODE='55000'; END IF;
 IF (SELECT count(*) FROM marketplace.fulfilment_slot_holds WHERE slot_id=c.slot_id AND released_at IS NULL)>=cap.max_delivery_orders THEN RAISE EXCEPTION 'home_checkout_capacity_unavailable' USING ERRCODE='55000'; END IF;
 end_at:=least(c.valid_until,h.valid_until,cap.valid_until,(q->>'closes_at')::timestamptz,clock_timestamp()+interval '30 minutes');
 IF end_at<=clock_timestamp()+interval '1 minute' THEN RAISE EXCEPTION 'home_checkout_window_unavailable' USING ERRCODE='55000'; END IF;
 SELECT ps.* INTO sku FROM marketplace.product_skus ps JOIN marketplace.seller_listings l ON l.product_sku_id=ps.id WHERE l.id=s.listing_id;
 INSERT INTO marketplace.orders(order_number,customer_profile_id,seller_organisation_id,delivery_address_snapshot,currency,subtotal,tax_total,delivery_fee,grand_total,order_status,idempotency_key)
 VALUES('GS-CITY-HOME-'||customer||'-'||p_request,customer,c.seller_org_id,jsonb_build_object('fulfilment','HOME','address_review_id',p_address_review),'INR',(q->>'subtotal_minor')::numeric/100,(q->>'tax_minor')::numeric/100,(q->>'delivery_fee_minor')::numeric/100,(q->>'total_minor')::numeric/100,'ORDER_CREATED','city-commercial-home:'||customer||':'||p_request) RETURNING id INTO oid;
 INSERT INTO marketplace.order_lines(order_id,product_sku_id,seller_listing_id,product_name_snapshot,sku_code_snapshot,quantity,unit_price_snapshot,tax_snapshot,line_total) VALUES(oid,sku.id,s.listing_id,q->>'product_name',sku.sku_code,p_quantity,(q->>'unit_price_minor')::numeric/100,(q->>'tax_minor')::numeric/100,((q->>'subtotal_minor')::numeric+(q->>'tax_minor')::numeric)/100) RETURNING id INTO line;
 hold:=marketplace.reserve_order_line_stock_at_location(line,lot.id,least(30,greatest(1,floor(extract(epoch FROM (end_at-clock_timestamp()))/60)::integer)),lot.inventory_location_id);
 UPDATE marketplace.fulfilment_slot_capacity SET remaining_quantity=remaining_quantity-p_quantity WHERE id=c.slot_id AND remaining_quantity>=p_quantity;
 IF NOT FOUND THEN RAISE EXCEPTION 'home_checkout_capacity_unavailable' USING ERRCODE='55000'; END IF;
 INSERT INTO marketplace.fulfilment_slot_holds(stock_reservation_id,slot_id,requested_at) VALUES(hold.id,c.slot_id,(q->>'opens_at')::timestamptz);
 INSERT INTO marketplace.city_commercial_home_checkout_orders(order_id,customer_profile_id,request_id,contract_id,home_scope_id,address_review_id,source_offer_scope_id,listing_id,seller_org_id,delivery_partner_id,lot_id,route_id,slot_id,quantity,merchant_scope_id,mode,amount_minor,reviewed_quote,order_line_id,stock_reservation_id,proof_sha256,eligible_until) VALUES(oid,customer,p_request,c.id,h.id,p_address_review,s.id,s.listing_id,c.seller_org_id,delivery,lot.id,h.home_route_id,c.slot_id,p_quantity,c.merchant_scope_id,c.mode,(q->>'total_minor')::bigint,p_quote,line,hold.id,p_proof_sha256,least(end_at,hold.held_until));
 INSERT INTO marketplace.order_events(order_id,previous_status,next_status,actor_user_id,event_note) VALUES(oid,NULL,'ORDER_CREATED',actor,'CITY_COMMERCIAL_HOME_BUYER_CONFIRMED');
 RETURN oid;
END $$;
-- Current held order proof without demanding fresh stock for the last item.
CREATE FUNCTION marketplace.city_commercial_home_checkout_is_current(p_order uuid,p_sale boolean) RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE o marketplace.orders; h marketplace.city_commercial_home_checkout_orders; c marketplace.city_commercial_home_contracts; scope marketplace.city_commercial_home_quote_scopes; s marketplace.city_commercial_offer_scopes; area marketplace.service_areas; route marketplace.fulfilment_routes; cap marketplace.city_commercial_home_slot_reviews; slot marketplace.fulfilment_slot_capacity; a marketplace.city_commercial_home_address_reviews; address marketplace.customer_addresses; coverage marketplace.city_commercial_delivery_coverage_reviews; admission marketplace.city_commercial_delivery_admissions; vehicle marketplace.city_commercial_delivery_transport_reviews;
BEGIN
 SELECT * INTO o FROM marketplace.orders WHERE id=p_order FOR UPDATE;
 IF NOT FOUND OR o.order_status NOT IN('ORDER_CREATED','SELLER_ACCEPTED','PAYMENT_PENDING','PACKED') THEN RETURN false; END IF;
 SELECT * INTO h FROM marketplace.city_commercial_home_checkout_orders WHERE order_id=o.id FOR SHARE;
 IF NOT FOUND OR h.eligible_until<=clock_timestamp() OR h.mode<>'test' OR current_database()!~'^gramsetu_stock_test_[0-9a-f]{12}$' OR (o.customer_profile_id,o.seller_organisation_id,o.grand_total*100,o.currency) IS DISTINCT FROM (h.customer_profile_id,h.seller_org_id,h.amount_minor::numeric,'INR'::char(3)) OR NOT marketplace.lock_city_commercial_buyer_current(h.customer_profile_id) OR NOT marketplace.city_commercial_home_contract_is_current(h.contract_id,false) THEN RETURN false; END IF;
 SELECT * INTO c FROM marketplace.city_commercial_home_contracts WHERE id=h.contract_id;
 SELECT * INTO scope FROM marketplace.city_commercial_home_quote_scopes WHERE id=h.home_scope_id FOR SHARE;
 SELECT * INTO s FROM marketplace.city_commercial_offer_scopes WHERE id=h.source_offer_scope_id FOR SHARE;
 IF p_sale AND (NOT s.sales_enabled OR NOT marketplace.lock_commercial_merchant_scope_current(h.merchant_scope_id,h.seller_org_id,h.mode,true) OR NOT EXISTS(SELECT 1 FROM marketplace.seller_listings l WHERE l.id=h.listing_id AND l.listing_status IN('PUBLISHED','SOLD_OUT') AND l.unit_price*100=s.unit_price_minor AND (l.price_valid_from IS NULL OR l.price_valid_from<=clock_timestamp()) AND (l.price_valid_until IS NULL OR l.price_valid_until>clock_timestamp()))) THEN RETURN false; END IF;
 IF (c.home_scope_id,c.slot_id,c.seller_org_id,c.merchant_scope_id,c.mode,scope.source_offer_scope_id,scope.inventory_lot_id,scope.home_route_id,s.listing_id) IS DISTINCT FROM (h.home_scope_id,h.slot_id,h.seller_org_id,h.merchant_scope_id,h.mode,h.source_offer_scope_id,h.lot_id,h.route_id,h.listing_id) OR h.quantity>scope.max_quantity OR h.quantity>s.max_quantity OR NOT marketplace.city_commercial_lot_is_current(h.lot_id,h.source_offer_scope_id,0) THEN RETURN false; END IF;
 SELECT * INTO area FROM marketplace.service_areas WHERE id=scope.delivery_service_area_id FOR SHARE;
 SELECT * INTO route FROM marketplace.fulfilment_routes WHERE id=h.route_id AND service_area_id=area.id FOR SHARE;
 SELECT * INTO cap FROM marketplace.city_commercial_home_slot_reviews WHERE slot_id=h.slot_id AND route_id=route.id AND service_area_id=area.id FOR SHARE;
 SELECT * INTO slot FROM marketplace.fulfilment_slot_capacity WHERE id=h.slot_id AND route_id=route.id FOR SHARE;
 IF area.id IS NULL OR route.id IS NULL OR cap.slot_id IS NULL OR slot.id IS NULL OR area.partner_profile_id<>h.delivery_partner_id OR area.service_status<>'PENDING' OR route.route_status<>'PENDING' OR NOT route.packaging_verified OR NOT route.is_local_route OR slot.slot_status<>'PENDING' OR NOT cap.quotes_enabled OR cap.revoked_at IS NOT NULL OR cap.valid_until<=clock_timestamp() OR slot.closes_at<=clock_timestamp() OR slot.closes_at>cap.valid_until OR slot.opens_at IS DISTINCT FROM (h.reviewed_quote->>'opens_at')::timestamptz OR slot.closes_at IS DISTINCT FROM (h.reviewed_quote->>'closes_at')::timestamptz THEN RETURN false; END IF;
 SELECT r.* INTO coverage FROM marketplace.city_commercial_delivery_coverage_approvals ap JOIN marketplace.city_commercial_delivery_coverage_reviews r ON r.id=ap.review_id WHERE ap.service_area_id=area.id FOR SHARE OF ap,r;
 SELECT * INTO admission FROM marketplace.city_commercial_delivery_admissions WHERE id=coverage.admission_id AND partner_profile_id=area.partner_profile_id AND organisation_id=area.organisation_id FOR SHARE;
 SELECT * INTO vehicle FROM marketplace.city_commercial_delivery_transport_reviews WHERE id=admission.transport_review_id FOR SHARE;
 IF coverage.id IS NULL OR admission.id IS NULL OR vehicle.id IS NULL OR NOT marketplace.lock_city_commercial_delivery_admission_current(admission.id) OR scope.packed_unit_weight_grams::bigint*h.quantity>vehicle.max_load_grams OR route.distance_m>least(coverage.max_route_km,vehicle.max_route_km)*1000 THEN RETURN false; END IF;
 SELECT * INTO a FROM marketplace.city_commercial_home_address_reviews WHERE id=h.address_review_id AND customer_profile_id=h.customer_profile_id FOR SHARE;
 SELECT * INTO address FROM marketplace.customer_addresses WHERE id=a.address_id AND customer_profile_id=h.customer_profile_id FOR SHARE;
 IF a.id IS NULL OR address.id IS NULL OR a.revoked_at IS NOT NULL OR a.expires_at<=clock_timestamp() OR a.address_snapshot_sha256 IS DISTINCT FROM marketplace.city_commercial_home_address_digest(address.id) OR (address.state,address.district,address.pincode) IS DISTINCT FROM (area.state,area.district,area.pincode) OR NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_home_address_confirmations cc JOIN marketplace.customer_profiles cp ON cp.user_id=cc.actor_user_id WHERE cc.review_id=a.id AND cp.id=h.customer_profile_id) THEN RETURN false; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=a.reviewer_id AND platform_role='VERIFIER' AND revoked_at IS NULL FOR SHARE; IF NOT FOUND THEN RETURN false; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=scope.verified_by AND platform_role='VERIFIER' AND revoked_at IS NULL FOR SHARE; IF NOT FOUND THEN RETURN false; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=scope.approved_by AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL FOR SHARE; IF NOT FOUND THEN RETURN false; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=cap.verified_by AND platform_role='VERIFIER' AND revoked_at IS NULL FOR SHARE; IF NOT FOUND THEN RETURN false; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=cap.approved_by AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL FOR SHARE; IF NOT FOUND THEN RETURN false; END IF;
 PERFORM 1 FROM marketplace.order_lines l JOIN marketplace.stock_reservations r ON r.id=h.stock_reservation_id AND r.order_line_id=l.id JOIN marketplace.inventory_lots lot ON lot.id=r.inventory_lot_id JOIN marketplace.fulfilment_slot_holds sh ON sh.stock_reservation_id=r.id WHERE l.id=h.order_line_id AND l.order_id=o.id AND l.seller_listing_id=h.listing_id AND l.quantity=h.quantity AND r.quantity=h.quantity AND r.inventory_lot_id=h.lot_id AND r.released_at IS NULL AND r.consumed_at IS NULL AND r.held_until>clock_timestamp() AND sh.slot_id=h.slot_id AND sh.released_at IS NULL AND lot.inventory_location_id=route.inventory_location_id AND lot.organisation_id=c.seller_org_id AND lot.product_sku_id=l.product_sku_id AND lot.lot_status='AVAILABLE' AND (lot.expires_on IS NULL OR lot.expires_on>(clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::date) FOR SHARE OF l,r,lot,sh;
 IF NOT FOUND OR (SELECT count(*) FROM marketplace.order_lines WHERE order_id=o.id)<>1 OR EXISTS(SELECT 1 FROM marketplace.city_commercial_home_test_orders WHERE order_id=o.id) OR EXISTS(SELECT 1 FROM marketplace.city_commercial_checkout_orders WHERE order_id=o.id) THEN RETURN false; END IF;
 RETURN true;
END $$;
CREATE FUNCTION marketplace.accept_city_commercial_home_order(p_order uuid,p_request uuid,p_confirmed boolean) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE u uuid:=marketplace.current_auth_user_id(); o marketplace.orders; h marketplace.city_commercial_home_checkout_orders; a marketplace.city_commercial_home_seller_acceptances;
BEGIN
 IF u IS NULL OR p_request IS NULL OR p_confirmed IS DISTINCT FROM true THEN RAISE EXCEPTION 'home_seller_confirmation_required' USING ERRCODE='22023'; END IF;
 SELECT * INTO o FROM marketplace.orders WHERE id=p_order FOR UPDATE;
 SELECT * INTO h FROM marketplace.city_commercial_home_checkout_orders WHERE order_id=p_order FOR SHARE;
 IF NOT FOUND OR NOT marketplace.lock_city_commercial_seller_current(h.seller_org_id) OR EXISTS(SELECT 1 FROM marketplace.customer_profiles WHERE id=h.customer_profile_id AND user_id=u) OR NOT EXISTS(SELECT 1 FROM marketplace.organisation_members WHERE organisation_id=h.seller_org_id AND user_id=u AND membership_status='ACTIVE' AND member_role IN('OWNER','ADMIN','SELLER_OPERATOR')) THEN RAISE EXCEPTION 'home_seller_scope_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO a FROM marketplace.city_commercial_home_seller_acceptances WHERE order_id=p_order;
 IF FOUND THEN IF (a.actor_user_id,a.request_id) IS DISTINCT FROM (u,p_request) THEN RAISE EXCEPTION 'home_seller_acceptance_conflict' USING ERRCODE='22023'; END IF; RETURN p_order; END IF;
 IF o.order_status<>'ORDER_CREATED' OR NOT marketplace.city_commercial_home_checkout_is_current(p_order,true) THEN RAISE EXCEPTION 'home_seller_order_unavailable' USING ERRCODE='55000'; END IF;
 INSERT INTO marketplace.city_commercial_home_seller_acceptances(order_id,actor_user_id,request_id) VALUES(p_order,u,p_request);
 UPDATE marketplace.orders SET order_status='SELLER_ACCEPTED',updated_at=clock_timestamp() WHERE id=p_order;
 INSERT INTO marketplace.order_events(order_id,previous_status,next_status,actor_user_id,event_note) VALUES(p_order,'ORDER_CREATED','SELLER_ACCEPTED',u,'CITY_COMMERCIAL_HOME_SELLER_CONFIRMED');
 RETURN p_order;
END $$;
CREATE FUNCTION marketplace.city_commercial_home_order_fulfilment_eligible(p_order uuid) RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
BEGIN
 IF NOT marketplace.city_commercial_home_checkout_is_current(p_order,false) THEN RETURN false; END IF;
 PERFORM 1 FROM marketplace.city_commercial_home_checkout_orders h JOIN marketplace.city_commercial_home_seller_acceptances a ON a.order_id=h.order_id JOIN marketplace.organisation_members m ON m.organisation_id=h.seller_org_id AND m.user_id=a.actor_user_id WHERE h.order_id=p_order AND m.membership_status='ACTIVE' AND m.member_role IN('OWNER','ADMIN','SELLER_OPERATOR') FOR SHARE OF h,a,m;
 RETURN FOUND;
END $$;
CREATE FUNCTION marketplace.city_commercial_home_order_payment_eligible(p_order uuid) RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
BEGIN
 RETURN marketplace.city_commercial_home_order_fulfilment_eligible(p_order) AND marketplace.city_commercial_home_checkout_is_current(p_order,true) AND EXISTS(SELECT 1 FROM marketplace.orders WHERE id=p_order AND order_status='SELLER_ACCEPTED');
END $$;
-- Pure immutable context for canonical gateway after its integration. This
-- does not authorize a charge by itself; current eligibility is separate.
CREATE FUNCTION marketplace.city_commercial_home_gateway_context(p_order uuid) RETURNS TABLE(merchant_scope_id uuid,mode text,amount_minor bigint) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
 SELECT h.merchant_scope_id,h.mode,h.amount_minor FROM marketplace.city_commercial_home_checkout_orders h JOIN marketplace.city_commercial_home_seller_acceptances a ON a.order_id=h.order_id JOIN marketplace.orders o ON o.id=h.order_id AND o.customer_profile_id=h.customer_profile_id AND o.seller_organisation_id=h.seller_org_id WHERE h.order_id=p_order AND h.mode='test' AND current_database()~'^gramsetu_stock_test_[0-9a-f]{12}$' AND o.grand_total*100=h.amount_minor AND o.currency='INR' AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_home_test_orders t WHERE t.order_id=h.order_id) AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_checkout_orders p WHERE p.order_id=h.order_id)
$$;
-- Unpaid cancellation, immutable disposition, atomic canonical stock and slot
-- release. An existing provider intent is never treated as unpaid.
CREATE TABLE marketplace.city_commercial_home_unpaid_cancellations(order_id uuid PRIMARY KEY REFERENCES marketplace.city_commercial_home_checkout_orders(order_id), request_id uuid NOT NULL UNIQUE, actor_user_id uuid REFERENCES neon_auth."user"(id), reason text NOT NULL CHECK(reason IN('BUYER_CANCELLED','EXPIRED')), cancelled_at timestamptz NOT NULL DEFAULT clock_timestamp());
ALTER TABLE marketplace.city_commercial_home_unpaid_cancellations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.city_commercial_home_unpaid_cancellations FROM PUBLIC,anonymous,authenticated;
CREATE TRIGGER commercial_home_cancel_history BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.city_commercial_home_unpaid_cancellations FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();
CREATE FUNCTION marketplace.cancel_city_commercial_home_unpaid(p_order uuid,p_request uuid,p_expired boolean) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE u uuid:=marketplace.current_auth_user_id(); o marketplace.orders; h marketplace.city_commercial_home_checkout_orders; prior marketplace.city_commercial_home_unpaid_cancellations; reason text;
BEGIN
 IF p_request IS NULL OR p_expired IS NULL OR current_database()!~'^gramsetu_stock_test_[0-9a-f]{12}$' THEN RAISE EXCEPTION 'home_cancel_scope_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO o FROM marketplace.orders WHERE id=p_order FOR UPDATE;
 SELECT * INTO h FROM marketplace.city_commercial_home_checkout_orders WHERE order_id=p_order FOR SHARE;
 IF NOT FOUND OR NOT (EXISTS(SELECT 1 FROM marketplace.customer_profiles WHERE id=h.customer_profile_id AND user_id=u) OR (u IS NULL AND p_expired)) THEN RAISE EXCEPTION 'home_cancel_scope_required' USING ERRCODE='42501'; END IF;
 reason:=CASE WHEN p_expired THEN 'EXPIRED' ELSE 'BUYER_CANCELLED' END;
 SELECT * INTO prior FROM marketplace.city_commercial_home_unpaid_cancellations WHERE order_id=p_order;
 IF FOUND THEN IF (prior.request_id,prior.reason) IS DISTINCT FROM (p_request,reason) THEN RAISE EXCEPTION 'home_cancel_conflict' USING ERRCODE='22023'; END IF; RETURN p_order; END IF;
 IF o.order_status NOT IN('ORDER_CREATED','SELLER_ACCEPTED') OR (p_expired AND h.eligible_until>clock_timestamp()) OR EXISTS(SELECT 1 FROM marketplace.payments WHERE order_id=p_order) OR EXISTS(SELECT 1 FROM marketplace.commercial_payment_intents WHERE order_id=p_order) OR EXISTS(SELECT 1 FROM marketplace.partner_assignments WHERE order_id=p_order) THEN RAISE EXCEPTION 'home_cancel_payment_review_required' USING ERRCODE='55000'; END IF;
 INSERT INTO marketplace.city_commercial_home_unpaid_cancellations(order_id,request_id,actor_user_id,reason) VALUES(p_order,p_request,u,reason);
 UPDATE marketplace.orders SET order_status='CANCELLED',updated_at=clock_timestamp() WHERE id=p_order;
 PERFORM marketplace.release_order_line_fulfilment(h.order_line_id);
 INSERT INTO marketplace.order_events(order_id,previous_status,next_status,actor_user_id,event_note) VALUES(p_order,o.order_status,'CANCELLED',u,'CITY_COMMERCIAL_HOME_'||reason);
 RETURN p_order;
END $$;
CREATE FUNCTION marketplace.cancel_my_city_commercial_home_unpaid(p_order uuid,p_request uuid,p_confirmed boolean) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$ BEGIN IF marketplace.current_auth_user_id() IS NULL OR p_confirmed IS DISTINCT FROM true THEN RAISE EXCEPTION 'home_cancel_confirmation_required' USING ERRCODE='42501'; END IF; RETURN marketplace.cancel_city_commercial_home_unpaid(p_order,p_request,false); END $$;
REVOKE ALL ON FUNCTION marketplace.cancel_city_commercial_home_unpaid(uuid,uuid,boolean),marketplace.cancel_my_city_commercial_home_unpaid(uuid,uuid,boolean) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.cancel_my_city_commercial_home_unpaid(uuid,uuid,boolean) TO authenticated;
-- Cannot dispatch, consume stock, or set actual-delivered status yet. Payment
-- insertion only from exact canonical provider after the gateway adapter exists.
CREATE FUNCTION marketplace.guard_city_commercial_home_checkout_boundary() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
BEGIN
 IF TG_TABLE_NAME='orders' THEN
 IF EXISTS(SELECT 1 FROM marketplace.city_commercial_home_checkout_orders WHERE order_id=OLD.id) AND NEW.order_status IS DISTINCT FROM OLD.order_status AND NOT ((OLD.order_status,NEW.order_status)=('ORDER_CREATED','SELLER_ACCEPTED') OR (OLD.order_status,NEW.order_status)=('SELLER_ACCEPTED','PAYMENT_PENDING') OR (NEW.order_status='CANCELLED' AND EXISTS(SELECT 1 FROM marketplace.city_commercial_home_unpaid_cancellations WHERE order_id=OLD.id))) THEN RAISE EXCEPTION 'home_dispatch_release_required' USING ERRCODE='55000'; END IF;
 ELSIF TG_TABLE_NAME='stock_reservations' THEN
 IF EXISTS(SELECT 1 FROM marketplace.city_commercial_home_checkout_orders h WHERE h.stock_reservation_id=OLD.id AND (OLD.consumed_at IS DISTINCT FROM NEW.consumed_at OR (OLD.released_at IS DISTINCT FROM NEW.released_at AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_home_unpaid_cancellations WHERE order_id=h.order_id)))) THEN RAISE EXCEPTION 'home_dispatch_release_required' USING ERRCODE='55000'; END IF;
 ELSIF TG_TABLE_NAME='fulfilment_slot_holds' THEN
 IF OLD.released_at IS DISTINCT FROM NEW.released_at AND EXISTS(SELECT 1 FROM marketplace.city_commercial_home_checkout_orders h WHERE h.stock_reservation_id=OLD.stock_reservation_id AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_home_unpaid_cancellations WHERE order_id=h.order_id)) THEN RAISE EXCEPTION 'home_slot_release_requires_review' USING ERRCODE='55000'; END IF;
 ELSIF TG_TABLE_NAME='partner_assignments' THEN
 IF EXISTS(SELECT 1 FROM marketplace.city_commercial_home_checkout_orders WHERE order_id=NEW.order_id) THEN RAISE EXCEPTION 'home_dispatch_release_required' USING ERRCODE='55000'; END IF;
 ELSIF TG_TABLE_NAME='payments' THEN
 IF EXISTS(SELECT 1 FROM marketplace.city_commercial_home_checkout_orders WHERE order_id=NEW.order_id) AND (NEW.payment_provider<>'RAZORPAY' OR NEW.currency<>'INR' OR NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_home_gateway_context(NEW.order_id) c WHERE c.amount_minor=NEW.amount*100) OR (TG_OP='INSERT' AND (NEW.payment_status<>'PENDING' OR NOT marketplace.city_commercial_home_order_payment_eligible(NEW.order_id)))) THEN RAISE EXCEPTION 'home_payment_scope_required' USING ERRCODE='55000'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER commercial_home_order_boundary BEFORE UPDATE OF order_status ON marketplace.orders FOR EACH ROW EXECUTE FUNCTION marketplace.guard_city_commercial_home_checkout_boundary();
CREATE TRIGGER commercial_home_stock_boundary BEFORE UPDATE OF consumed_at,released_at ON marketplace.stock_reservations FOR EACH ROW EXECUTE FUNCTION marketplace.guard_city_commercial_home_checkout_boundary();
CREATE TRIGGER commercial_home_slot_hold_boundary BEFORE UPDATE OF released_at ON marketplace.fulfilment_slot_holds FOR EACH ROW EXECUTE FUNCTION marketplace.guard_city_commercial_home_checkout_boundary();
CREATE TRIGGER commercial_home_assignment_boundary BEFORE INSERT OR UPDATE ON marketplace.partner_assignments FOR EACH ROW EXECUTE FUNCTION marketplace.guard_city_commercial_home_checkout_boundary();
CREATE TRIGGER commercial_home_payment_boundary BEFORE INSERT OR UPDATE ON marketplace.payments FOR EACH ROW EXECUTE FUNCTION marketplace.guard_city_commercial_home_checkout_boundary();
REVOKE ALL ON FUNCTION marketplace.guard_city_commercial_home_contract(),marketplace.city_commercial_home_contract_is_current(uuid,boolean),marketplace.submit_my_city_commercial_home_checkout(uuid,uuid,uuid,integer,jsonb,text,boolean),marketplace.city_commercial_home_checkout_is_current(uuid,boolean),marketplace.accept_city_commercial_home_order(uuid,uuid,boolean),marketplace.city_commercial_home_order_fulfilment_eligible(uuid),marketplace.city_commercial_home_order_payment_eligible(uuid),marketplace.city_commercial_home_gateway_context(uuid),marketplace.guard_city_commercial_home_checkout_boundary() FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.submit_my_city_commercial_home_checkout(uuid,uuid,uuid,integer,jsonb,text,boolean),marketplace.accept_city_commercial_home_order(uuid,uuid,boolean) TO authenticated;
COMMIT;
