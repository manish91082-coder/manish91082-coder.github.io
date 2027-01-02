-- Separate bounded home reservation test; real payment/dispatch not enabled.
-- No legacy pickup plan, provider payment, delivery assignment or address disclosure.
BEGIN;
CREATE TABLE marketplace.city_commercial_home_test_bookability (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), scope_id uuid NOT NULL REFERENCES marketplace.city_commercial_home_quote_scopes(id),
 slot_id uuid NOT NULL REFERENCES marketplace.city_commercial_home_slot_reviews(slot_id),
 independent_verifier_id uuid NOT NULL REFERENCES neon_auth."user"(id), independent_ops_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 evidence_sha256 text NOT NULL CHECK(evidence_sha256~'^[0-9a-f]{64}$'), approved_at timestamptz NOT NULL,
 valid_until timestamptz NOT NULL, enabled boolean NOT NULL DEFAULT false, revoked_at timestamptz,
 CHECK(independent_verifier_id<>independent_ops_id AND isfinite(approved_at) AND isfinite(valid_until) AND valid_until>approved_at),
 CHECK(revoked_at IS NULL OR NOT enabled), UNIQUE(scope_id,slot_id)
);
CREATE TABLE marketplace.city_commercial_home_test_orders (
 order_id uuid PRIMARY KEY REFERENCES marketplace.orders(id), customer_profile_id uuid NOT NULL REFERENCES marketplace.customer_profiles(id),
 request_id uuid NOT NULL, bookability_id uuid NOT NULL REFERENCES marketplace.city_commercial_home_test_bookability(id),
 address_review_id uuid NOT NULL REFERENCES marketplace.city_commercial_home_address_reviews(id),
 order_line_id uuid NOT NULL UNIQUE REFERENCES marketplace.order_lines(id), stock_reservation_id uuid NOT NULL UNIQUE REFERENCES marketplace.stock_reservations(id),
 reviewed_quote jsonb NOT NULL CHECK(jsonb_typeof(reviewed_quote)='object'), held_until timestamptz NOT NULL CHECK(isfinite(held_until)),
 UNIQUE(customer_profile_id,request_id)
);
CREATE TABLE marketplace.city_commercial_home_test_releases (
 order_id uuid PRIMARY KEY REFERENCES marketplace.city_commercial_home_test_orders(order_id), actor_user_id uuid REFERENCES neon_auth."user"(id),
 request_id uuid NOT NULL UNIQUE, release_reason text NOT NULL CHECK(release_reason IN ('BUYER_CANCELLED','EXPIRED')), released_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['city_commercial_home_test_bookability','city_commercial_home_test_orders','city_commercial_home_test_releases'] LOOP
 EXECUTE format('ALTER TABLE marketplace.%I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('REVOKE ALL ON TABLE marketplace.%I FROM PUBLIC,anonymous,authenticated',t);
 END LOOP;
END $$;
CREATE FUNCTION marketplace.guard_home_test_bookability() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
BEGIN
 IF TG_OP<>'UPDATE' OR (to_jsonb(NEW)-ARRAY['enabled','revoked_at']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['enabled','revoked_at']) OR (OLD.revoked_at IS NOT NULL AND NEW IS DISTINCT FROM OLD)
 THEN RAISE EXCEPTION 'home_test_gate_immutable' USING ERRCODE='55000'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER bookability_metadata_immutable BEFORE UPDATE OR DELETE ON marketplace.city_commercial_home_test_bookability FOR EACH ROW EXECUTE FUNCTION marketplace.guard_home_test_bookability();
CREATE TRIGGER bookability_no_truncate BEFORE TRUNCATE ON marketplace.city_commercial_home_test_bookability FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();
CREATE TRIGGER home_test_orders_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.city_commercial_home_test_orders FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();
CREATE TRIGGER home_test_release_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.city_commercial_home_test_releases FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();
CREATE FUNCTION marketplace.submit_my_city_commercial_home_test_reservation(p_request uuid,p_gate uuid,p_address_review uuid,p_quantity integer,p_quote jsonb,p_confirmed boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=marketplace.current_auth_user_id(); customer uuid; g marketplace.city_commercial_home_test_bookability; h marketplace.city_commercial_home_quote_scopes; s marketplace.city_commercial_offer_scopes; q jsonb; prior marketplace.city_commercial_home_test_orders; cap marketplace.city_commercial_home_slot_reviews; lot marketplace.inventory_lots; oid uuid; line uuid; hold marketplace.stock_reservations; end_at timestamptz; seller uuid; sku marketplace.product_skus; delivery_org uuid;
BEGIN
 IF current_database()!~'^gramsetu_stock_test_[0-9a-f]{12}$' THEN RAISE EXCEPTION 'home_test_only' USING ERRCODE='42501'; END IF;
 IF actor IS NULL OR p_request IS NULL OR p_gate IS NULL OR p_address_review IS NULL OR p_quantity NOT BETWEEN 1 AND 100 OR p_quantity IS NULL OR p_confirmed IS DISTINCT FROM true OR jsonb_typeof(p_quote) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'home_test_explicit_confirmation_required' USING ERRCODE='22023'; END IF;
 SELECT id INTO customer FROM marketplace.customer_profiles WHERE user_id=actor FOR UPDATE;
 IF customer IS NULL OR NOT marketplace.lock_city_commercial_buyer_current(customer) THEN RAISE EXCEPTION 'home_test_buyer_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO prior FROM marketplace.city_commercial_home_test_orders WHERE customer_profile_id=customer AND request_id=p_request;
 IF FOUND THEN
 IF (prior.bookability_id,prior.address_review_id,prior.reviewed_quote,(prior.reviewed_quote->>'quantity')::integer) IS DISTINCT FROM (p_gate,p_address_review,p_quote,p_quantity) THEN RAISE EXCEPTION 'home_test_conflicting_replay' USING ERRCODE='22023'; END IF;
 RETURN prior.order_id;
 END IF;
 SELECT * INTO g FROM marketplace.city_commercial_home_test_bookability WHERE id=p_gate FOR SHARE;
 IF NOT FOUND OR NOT g.enabled OR g.revoked_at IS NOT NULL OR g.approved_at>clock_timestamp() OR g.valid_until<=clock_timestamp()+interval '1 minute' THEN RAISE EXCEPTION 'home_test_bookability_required' USING ERRCODE='55000'; END IF;
 SELECT * INTO h FROM marketplace.city_commercial_home_quote_scopes WHERE id=g.scope_id FOR SHARE;
 SELECT * INTO s FROM marketplace.city_commercial_offer_scopes WHERE id=h.source_offer_scope_id FOR SHARE;
 SELECT organisation_id INTO delivery_org FROM marketplace.service_areas WHERE id=h.delivery_service_area_id FOR SHARE;
 SELECT organisation_id INTO seller FROM marketplace.seller_listings WHERE id=s.listing_id FOR SHARE;
 IF h.mode<>'test' OR actor IN (g.independent_verifier_id,g.independent_ops_id) OR seller=delivery_org OR EXISTS(SELECT 1 FROM marketplace.organisation_members WHERE organisation_id IN (seller,delivery_org) AND user_id IN (actor,g.independent_verifier_id,g.independent_ops_id) AND membership_status='ACTIVE') THEN RAISE EXCEPTION 'home_test_actor_separation' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=g.independent_verifier_id AND platform_role='VERIFIER' AND revoked_at IS NULL FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'home_test_bookability_required' USING ERRCODE='55000'; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=g.independent_ops_id AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'home_test_bookability_required' USING ERRCODE='55000'; END IF;
 -- Exclusive slot before lot locks; every reservation across offers for the
 -- same canonical slot serializes and rechecks shared quantity/order capacity.
 PERFORM 1 FROM marketplace.fulfilment_slot_capacity WHERE id=g.slot_id FOR UPDATE;
 SELECT * INTO cap FROM marketplace.city_commercial_home_slot_reviews WHERE slot_id=g.slot_id FOR SHARE;
 SELECT * INTO lot FROM marketplace.inventory_lots WHERE id=h.inventory_lot_id FOR UPDATE;
 q:=marketplace.read_my_city_commercial_home_quote(g.scope_id,g.slot_id,p_address_review,p_quantity);
 IF q- 'review_until' IS DISTINCT FROM p_quote-'review_until' OR (p_quote->>'review_until')::timestamptz IS NULL OR (p_quote->>'review_until')::timestamptz<=clock_timestamp()+interval '1 minute' OR (p_quote->>'review_until')::timestamptz>(q->>'review_until')::timestamptz THEN RAISE EXCEPTION 'home_test_quote_changed' USING ERRCODE='55000'; END IF;
 IF (SELECT count(*) FROM marketplace.fulfilment_slot_holds WHERE slot_id=g.slot_id AND released_at IS NULL)>=cap.max_delivery_orders THEN RAISE EXCEPTION 'home_test_order_capacity_unavailable' USING ERRCODE='55000'; END IF;
 end_at:=least((p_quote->>'review_until')::timestamptz,g.valid_until);
 SELECT ps.* INTO sku FROM marketplace.product_skus ps JOIN marketplace.seller_listings l ON l.product_sku_id=ps.id WHERE l.id=s.listing_id;
 INSERT INTO marketplace.orders(order_number,customer_profile_id,seller_organisation_id,delivery_address_snapshot,currency,subtotal,tax_total,delivery_fee,grand_total,order_status,idempotency_key)
 VALUES('GS-HOME-TEST-'||customer||'-'||p_request,customer,seller,jsonb_build_object('fulfilment','HOME_RESERVATION_TEST','address_review_id',p_address_review),'INR',(q->>'subtotal_minor')::numeric/100,(q->>'tax_minor')::numeric/100,(q->>'delivery_fee_minor')::numeric/100,(q->>'total_minor')::numeric/100,'ORDER_CREATED','city-home-test:'||customer||':'||p_request) RETURNING id INTO oid;
 INSERT INTO marketplace.order_lines(order_id,product_sku_id,seller_listing_id,product_name_snapshot,sku_code_snapshot,quantity,unit_price_snapshot,tax_snapshot,line_total)
 VALUES(oid,sku.id,s.listing_id,q->>'product_name',sku.sku_code,p_quantity,(q->>'unit_price_minor')::numeric/100,(q->>'tax_minor')::numeric/100,((q->>'subtotal_minor')::numeric+(q->>'tax_minor')::numeric)/100) RETURNING id INTO line;
 hold:=marketplace.reserve_order_line_stock_at_location(line,lot.id,1,lot.inventory_location_id);
 UPDATE marketplace.fulfilment_slot_capacity SET remaining_quantity=remaining_quantity-p_quantity WHERE id=g.slot_id AND remaining_quantity>=p_quantity;
 IF NOT FOUND THEN RAISE EXCEPTION 'home_test_capacity_unavailable' USING ERRCODE='55000'; END IF;
 INSERT INTO marketplace.fulfilment_slot_holds(stock_reservation_id,slot_id,requested_at) VALUES(hold.id,g.slot_id,(q->>'opens_at')::timestamptz);
 INSERT INTO marketplace.city_commercial_home_test_orders(order_id,customer_profile_id,request_id,bookability_id,address_review_id,order_line_id,stock_reservation_id,reviewed_quote,held_until) VALUES(oid,customer,p_request,g.id,p_address_review,line,hold.id,p_quote,least(hold.held_until,end_at));
 INSERT INTO marketplace.order_events(order_id,previous_status,next_status,actor_user_id,event_note) VALUES(oid,NULL,'ORDER_CREATED',actor,'CITY_HOME_RESERVATION_TEST_PAYMENT_DISABLED');
 RETURN oid;
END $$;
-- Strong explicit deny for all generic payment/assignment/status paths.
CREATE FUNCTION marketplace.guard_city_home_test_noncommercial() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
BEGIN
 IF TG_TABLE_NAME='orders' THEN
 IF EXISTS(SELECT 1 FROM marketplace.city_commercial_home_test_orders WHERE order_id=OLD.id) AND NEW.order_status IS DISTINCT FROM OLD.order_status AND (NEW.order_status<>'CANCELLED' OR NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_home_test_releases WHERE order_id=OLD.id)) THEN RAISE EXCEPTION 'home_test_not_commercial' USING ERRCODE='55000'; END IF;
 ELSIF EXISTS(SELECT 1 FROM marketplace.city_commercial_home_test_orders WHERE order_id=NEW.order_id) THEN RAISE EXCEPTION 'home_test_not_commercial' USING ERRCODE='55000'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER home_test_order_status_guard BEFORE UPDATE OF order_status ON marketplace.orders FOR EACH ROW EXECUTE FUNCTION marketplace.guard_city_home_test_noncommercial();
CREATE TRIGGER home_test_payment_guard BEFORE INSERT OR UPDATE ON marketplace.payments FOR EACH ROW EXECUTE FUNCTION marketplace.guard_city_home_test_noncommercial();
CREATE TRIGGER home_test_assignment_guard BEFORE INSERT OR UPDATE ON marketplace.partner_assignments FOR EACH ROW EXECUTE FUNCTION marketplace.guard_city_home_test_noncommercial();
CREATE FUNCTION marketplace.guard_home_test_stock_release() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM marketplace.city_commercial_home_test_orders h WHERE h.stock_reservation_id=OLD.id AND (NEW.consumed_at IS DISTINCT FROM OLD.consumed_at OR (NEW.released_at IS DISTINCT FROM OLD.released_at AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_home_test_releases r WHERE r.order_id=h.order_id)))) THEN RAISE EXCEPTION 'home_test_controlled_release_required' USING ERRCODE='55000'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER home_test_stock_release_guard BEFORE UPDATE OF released_at,consumed_at ON marketplace.stock_reservations FOR EACH ROW EXECUTE FUNCTION marketplace.guard_home_test_stock_release();
CREATE FUNCTION marketplace.release_city_commercial_home_test(p_order uuid,p_request uuid,p_expired boolean) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=marketplace.current_auth_user_id(); o marketplace.orders; h marketplace.city_commercial_home_test_orders; prior marketplace.city_commercial_home_test_releases; reason text;
BEGIN
 IF current_database()!~'^gramsetu_stock_test_[0-9a-f]{12}$' OR p_request IS NULL OR p_expired IS NULL THEN RAISE EXCEPTION 'home_test_only' USING ERRCODE='42501'; END IF;
 SELECT * INTO o FROM marketplace.orders WHERE id=p_order FOR UPDATE;
 SELECT * INTO h FROM marketplace.city_commercial_home_test_orders WHERE order_id=p_order FOR SHARE;
 IF NOT FOUND OR (NOT EXISTS(SELECT 1 FROM marketplace.customer_profiles WHERE id=h.customer_profile_id AND user_id=actor) AND NOT (p_expired AND actor IS NULL)) THEN RAISE EXCEPTION 'home_test_owner_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO prior FROM marketplace.city_commercial_home_test_releases WHERE order_id=p_order;
 reason:=CASE WHEN p_expired THEN 'EXPIRED' ELSE 'BUYER_CANCELLED' END;
 IF FOUND THEN IF (prior.request_id,prior.release_reason) IS DISTINCT FROM (p_request,reason) THEN RAISE EXCEPTION 'home_test_release_conflict' USING ERRCODE='22023'; END IF; RETURN p_order; END IF;
 IF o.order_status<>'ORDER_CREATED' OR (p_expired AND h.held_until>clock_timestamp()) OR EXISTS(SELECT 1 FROM marketplace.payments WHERE order_id=p_order) OR EXISTS(SELECT 1 FROM marketplace.partner_assignments WHERE order_id=p_order) THEN RAISE EXCEPTION 'home_test_release_not_ready' USING ERRCODE='55000'; END IF;
 INSERT INTO marketplace.city_commercial_home_test_releases(order_id,actor_user_id,request_id,release_reason) VALUES(p_order,actor,p_request,reason);
 UPDATE marketplace.orders SET order_status='CANCELLED',updated_at=clock_timestamp() WHERE id=p_order;
 PERFORM marketplace.release_order_line_fulfilment(h.order_line_id);
 INSERT INTO marketplace.order_events(order_id,previous_status,next_status,actor_user_id,event_note) VALUES(p_order,'ORDER_CREATED','CANCELLED',actor,'CITY_HOME_TEST_'||reason);
 RETURN p_order;
END $$;
CREATE FUNCTION marketplace.cancel_my_city_commercial_home_test_reservation(p_order uuid,p_request uuid,p_confirmed boolean) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
BEGIN
 IF marketplace.current_auth_user_id() IS NULL OR p_confirmed IS DISTINCT FROM true THEN RAISE EXCEPTION 'home_test_explicit_confirmation_required' USING ERRCODE='42501'; END IF;
 RETURN marketplace.release_city_commercial_home_test(p_order,p_request,false);
END $$;
-- Owner readback never represents a payment or bookable real service.
CREATE FUNCTION marketplace.read_my_city_commercial_home_test_reservation(p_order uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
 SELECT jsonb_build_object('order_id',h.order_id,'status',CASE WHEN r.order_id IS NOT NULL THEN r.release_reason WHEN h.held_until<=statement_timestamp() THEN 'EXPIRED_RELEASE_PENDING' ELSE 'TEST_RESERVATION_HELD' END,'quantity',h.reviewed_quote->'quantity','total_minor',h.reviewed_quote->'total_minor','held_until',h.held_until,'payment_enabled',false,'dispatch_enabled',false,'real_home_delivery_active',false)
 FROM marketplace.city_commercial_home_test_orders h JOIN marketplace.customer_profiles c ON c.id=h.customer_profile_id
 LEFT JOIN marketplace.city_commercial_home_test_releases r ON r.order_id=h.order_id
 WHERE h.order_id=p_order AND c.user_id=marketplace.current_auth_user_id() AND current_database()~'^gramsetu_stock_test_[0-9a-f]{12}$'
$$;
-- Private bounded sweep, invoked by trusted test harness only; no background job
-- or real activation. Existing generic expiry cannot bypass paired release.
CREATE FUNCTION marketplace.expire_city_commercial_home_test_reservations(p_limit integer DEFAULT 20) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE candidate uuid; n integer:=0;
BEGIN
 IF current_database()!~'^gramsetu_stock_test_[0-9a-f]{12}$' OR marketplace.current_auth_user_id() IS NOT NULL OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'home_test_expiry_scope_required' USING ERRCODE='42501'; END IF;
 FOR candidate IN SELECT o.id FROM marketplace.orders o JOIN marketplace.city_commercial_home_test_orders h ON h.order_id=o.id WHERE o.order_status='ORDER_CREATED' AND h.held_until<=clock_timestamp() AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_home_test_releases r WHERE r.order_id=o.id) ORDER BY h.held_until,o.id LIMIT p_limit FOR UPDATE OF o SKIP LOCKED LOOP
 PERFORM marketplace.release_city_commercial_home_test(candidate,gen_random_uuid(),true); n:=n+1;
 END LOOP;
 RETURN n;
END $$;
REVOKE ALL ON FUNCTION marketplace.read_my_city_commercial_home_test_reservation(uuid),marketplace.expire_city_commercial_home_test_reservations(integer) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.read_my_city_commercial_home_test_reservation(uuid) TO authenticated;
REVOKE ALL ON FUNCTION marketplace.submit_my_city_commercial_home_test_reservation(uuid,uuid,uuid,integer,jsonb,boolean),marketplace.cancel_my_city_commercial_home_test_reservation(uuid,uuid,boolean),marketplace.guard_home_test_bookability(),marketplace.guard_city_home_test_noncommercial(),marketplace.guard_home_test_stock_release(),marketplace.release_city_commercial_home_test(uuid,uuid,boolean) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.submit_my_city_commercial_home_test_reservation(uuid,uuid,uuid,integer,jsonb,boolean),marketplace.cancel_my_city_commercial_home_test_reservation(uuid,uuid,boolean) TO authenticated;
COMMIT;
