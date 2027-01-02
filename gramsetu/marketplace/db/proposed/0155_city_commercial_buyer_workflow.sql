-- Owner-only commercial order/slot reads and trusted recent-auth proof reissue. No raw secrets in database.
BEGIN;
CREATE TABLE marketplace.city_commercial_pickup_reissue_authorizations (
 order_id uuid NOT NULL REFERENCES marketplace.city_commercial_checkout_orders(order_id),
 buyer_user_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 request_id uuid NOT NULL,
 session_evidence_sha256 text NOT NULL CHECK(session_evidence_sha256~'^[a-f0-9]{64}$'),
 authorized_at timestamptz NOT NULL CHECK(isfinite(authorized_at)),
 expires_at timestamptz NOT NULL CHECK(isfinite(expires_at) AND expires_at>authorized_at AND expires_at<=authorized_at+interval '5 minutes'),
 PRIMARY KEY(order_id,request_id)
);
CREATE TABLE marketplace.city_commercial_pickup_proof_reissues (
 order_id uuid NOT NULL REFERENCES marketplace.city_commercial_checkout_orders(order_id),
 request_id uuid NOT NULL,
 buyer_user_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 previous_sha256 text NOT NULL CHECK(previous_sha256~'^[a-f0-9]{64}$'),
 new_sha256 text NOT NULL UNIQUE CHECK(new_sha256~'^[a-f0-9]{64}$' AND new_sha256<>previous_sha256),
 reissue_serial bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
 reissued_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(order_id,request_id),FOREIGN KEY(order_id,request_id) REFERENCES marketplace.city_commercial_pickup_reissue_authorizations(order_id,request_id)
);
ALTER TABLE marketplace.city_commercial_pickup_reissue_authorizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_commercial_pickup_reissue_authorizations FORCE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_commercial_pickup_proof_reissues ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_commercial_pickup_proof_reissues FORCE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.city_commercial_pickup_reissue_authorizations,marketplace.city_commercial_pickup_proof_reissues FROM PUBLIC,anonymous,authenticated;
CREATE TRIGGER commercial_proof_auth_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.city_commercial_pickup_reissue_authorizations FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_checkout_rewrite();
CREATE TRIGGER commercial_proof_reissue_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.city_commercial_pickup_proof_reissues FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_checkout_rewrite();

-- The original immutable pickup plan is never rewritten. Effective proof is
-- the most recently committed, order-locked, reviewed rotation; noncommercial
-- pickup plans keep their original hash. No client can read this helper.
CREATE FUNCTION marketplace.effective_city_pickup_proof(p_stock_id uuid,p_original text) RETURNS text
LANGUAGE sql STABLE SET search_path=pg_catalog,marketplace,pg_temp AS $$
 SELECT coalesce((SELECT r.new_sha256 FROM marketplace.city_commercial_pickup_proof_reissues r
 JOIN marketplace.city_commercial_checkout_orders c ON c.order_id=r.order_id
 WHERE c.stock_reservation_id=p_stock_id ORDER BY r.reissue_serial DESC LIMIT 1),p_original)
$$;
REVOKE ALL ON FUNCTION marketplace.effective_city_pickup_proof(uuid,text) FROM PUBLIC,anonymous,authenticated;

CREATE OR REPLACE FUNCTION marketplace.list_city_commercial_pickup_offers(p_pin text,p_limit integer DEFAULT 12)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE entry record; rows jsonb:='[]'::jsonb;
BEGIN
 IF p_pin IS NULL OR p_pin!~'^[1-9][0-9]{5}$' OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 20 THEN RAISE EXCEPTION 'commercial_offer_pin_limit_required' USING ERRCODE='22023'; END IF;
 FOR entry IN SELECT sc.id,sc.revision,sc.mode,sc.sale_model,sc.category_class,sc.unit_price_minor,sc.tax_per_unit_minor,sc.pickup_fee_minor,sc.max_quantity,
  s.product_name,s.sku_code,s.net_quantity,s.quantity_unit,o.public_name,seller_origin.district,seller_origin.village,seller_origin.activity_claim,loc.location_name
 FROM marketplace.city_commercial_offer_scopes sc JOIN marketplace.seller_listings listing ON listing.id=sc.listing_id
 JOIN marketplace.product_skus s ON s.id=listing.product_sku_id JOIN marketplace.organisations o ON o.id=listing.organisation_id
 JOIN marketplace.origin_claims seller_origin ON seller_origin.id=listing.origin_claim_id
 JOIN marketplace.partner_pickup_site_approvals a ON a.id=sc.pickup_approval_id JOIN marketplace.inventory_locations loc ON loc.id=a.pickup_location_id
 WHERE sc.pincode=p_pin AND sc.sales_enabled AND sc.revoked_at IS NULL AND sc.valid_until>clock_timestamp()
 ORDER BY sc.category_class,s.product_name,sc.id LIMIT 80
 LOOP
  EXIT WHEN jsonb_array_length(rows)>=p_limit;
  IF marketplace.city_commercial_offer_scope_is_current(entry.id,true) THEN rows:=rows||jsonb_build_array(to_jsonb(entry)); END IF;
 END LOOP;
 RETURN rows;
END $$;
CREATE OR REPLACE FUNCTION marketplace.city_commercial_pickup_quote(p_scope uuid,p_slot uuid,p_quantity integer) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE s marketplace.city_commercial_offer_scopes; q jsonb; v_total numeric;
BEGIN
 IF p_scope IS NULL OR p_slot IS NULL OR p_quantity IS NULL OR p_quantity NOT BETWEEN 1 AND 100 OR NOT marketplace.city_commercial_offer_scope_is_current(p_scope,true) THEN RETURN NULL; END IF;
 SELECT * INTO s FROM marketplace.city_commercial_offer_scopes WHERE id=p_scope;
 v_total=(s.unit_price_minor::numeric+s.tax_per_unit_minor)*p_quantity+s.pickup_fee_minor;
 IF p_quantity>s.max_quantity OR v_total<100 OR v_total>999999999999 THEN RETURN NULL; END IF;
 SELECT jsonb_build_object('offer_scope_id',s.id,'revision',s.revision,'mode',s.mode,'terms_sha256',s.terms_sha256,'listing_id',l.id,'sku_id',sku.id,'sku_code',sku.sku_code,'product_name',sku.product_name,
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
CREATE FUNCTION marketplace.list_my_city_commercial_pickup_slots(p_scope uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE buyer uuid; result jsonb;
BEGIN
 SELECT id INTO buyer FROM marketplace.customer_profiles WHERE user_id=auth.uid();
 IF buyer IS NULL OR NOT marketplace.lock_city_commercial_buyer_current(buyer) THEN RAISE EXCEPTION 'commercial_buyer_scope_required' USING ERRCODE='42501'; END IF;
 IF NOT marketplace.city_commercial_offer_scope_is_current(p_scope,true) THEN RETURN '[]'::jsonb; END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(work) ORDER BY opens_at,slot_id),'[]'::jsonb) INTO result FROM (
 SELECT slot.id AS slot_id,slot.opens_at,slot.closes_at FROM marketplace.city_commercial_offer_scopes s
 JOIN marketplace.partner_pickup_site_approvals a ON a.id=s.pickup_approval_id
 JOIN marketplace.assisted_pickup_slots slot ON slot.pickup_location_id=a.pickup_location_id
 WHERE s.id=p_scope AND slot.slot_status='OPEN' AND marketplace.pickup_public_remaining(slot)>0
 AND GREATEST(slot.opens_at,clock_timestamp())<LEAST(slot.closes_at,s.valid_until,clock_timestamp()+interval '30 minutes')
 AND LEAST(slot.closes_at,s.valid_until)>clock_timestamp()+interval '1 minute' ORDER BY slot.opens_at,slot.id LIMIT 5) work;
 RETURN result;
END $$;
CREATE FUNCTION marketplace.list_my_city_commercial_orders(p_limit integer DEFAULT 20) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=auth.uid();result jsonb;
BEGIN
 IF actor IS NULL OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 50 THEN RAISE EXCEPTION 'commercial_buyer_scope_required' USING ERRCODE='42501'; END IF;
 -- Historical receipts remain owner-readable even when a sales capability is suspended. No proof or payment provider token.
 SELECT coalesce(jsonb_agg(to_jsonb(work) ORDER BY created_at DESC,order_id),'[]'::jsonb) INTO result FROM (
 SELECT o.id AS order_id,o.order_number,o.order_status,o.created_at,o.currency,c.amount_minor,c.quantity,
 c.reviewed_quote->>'product_name' AS product_name,c.reviewed_quote->>'seller_name' AS seller_name,c.reviewed_quote->>'pickup_site_name' AS pickup_site_name,
 c.reviewed_quote->>'opens_at' AS opens_at,c.reviewed_quote->>'closes_at' AS closes_at,c.eligible_until,
 o.seller_organisation_id AS seller_of_record_id, c.reviewed_quote->>'sale_model' AS sale_model,c.mode,
 coalesce(p.payment_status,'NOT_STARTED') AS payment_status,
 (o.order_status IN ('PAYMENT_PENDING','PACKED') AND p.payment_status='CAPTURED' AND c.eligible_until>statement_timestamp()) AS proof_reissue_possible
 FROM marketplace.city_commercial_checkout_orders c JOIN marketplace.orders o ON o.id=c.order_id JOIN marketplace.customer_profiles buyer ON buyer.id=c.customer_profile_id AND buyer.user_id=actor
 LEFT JOIN LATERAL(SELECT payment_status FROM marketplace.payments WHERE order_id=o.id AND payment_provider='RAZORPAY' ORDER BY created_at DESC,id LIMIT 1) p ON true
 WHERE o.customer_profile_id=buyer.id ORDER BY o.created_at DESC,o.id LIMIT p_limit) work;
 RETURN result;
END $$;
CREATE FUNCTION marketplace.reissue_my_city_commercial_pickup_proof(p_order_id uuid,p_request_id uuid,p_new_sha256 text,p_confirmed boolean) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=auth.uid(); c marketplace.city_commercial_checkout_orders; authz marketplace.city_commercial_pickup_reissue_authorizations; prior marketplace.city_commercial_pickup_proof_reissues; v_old text;
BEGIN
 IF actor IS NULL OR p_order_id IS NULL OR p_request_id IS NULL OR p_new_sha256 IS NULL OR p_new_sha256!~'^[0-9a-f]{64}$' OR p_confirmed IS DISTINCT FROM true THEN RAISE EXCEPTION 'commercial_proof_confirmation_required' USING ERRCODE='22023'; END IF;
 PERFORM 1 FROM marketplace.orders WHERE id=p_order_id FOR UPDATE;
 SELECT co.* INTO c FROM marketplace.city_commercial_checkout_orders co JOIN marketplace.customer_profiles b ON b.id=co.customer_profile_id AND b.user_id=actor WHERE co.order_id=p_order_id FOR SHARE OF co;
 IF NOT FOUND OR NOT marketplace.lock_city_commercial_buyer_current(c.customer_profile_id) THEN RAISE EXCEPTION 'commercial_buyer_scope_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO prior FROM marketplace.city_commercial_pickup_proof_reissues WHERE order_id=p_order_id AND request_id=p_request_id;
 IF FOUND THEN
  IF prior.buyer_user_id<>actor OR prior.new_sha256<>p_new_sha256 OR NOT EXISTS(SELECT 1 FROM marketplace.assisted_pickup_plans WHERE stock_reservation_id=c.stock_reservation_id AND marketplace.effective_city_pickup_proof(stock_reservation_id,proof_sha256)=p_new_sha256) THEN RAISE EXCEPTION 'commercial_proof_replay_conflict' USING ERRCODE='22023'; END IF;
  RETURN p_order_id;
 END IF;
 SELECT * INTO authz FROM marketplace.city_commercial_pickup_reissue_authorizations WHERE order_id=p_order_id AND request_id=p_request_id AND buyer_user_id=actor FOR SHARE;
 IF NOT FOUND OR authz.authorized_at>clock_timestamp() OR authz.expires_at<=clock_timestamp() THEN RAISE EXCEPTION 'commercial_proof_recent_auth_required' USING ERRCODE='42501'; END IF;
 IF NOT marketplace.commercial_payment_ready_for_fulfilment(p_order_id) OR EXISTS(SELECT 1 FROM marketplace.assisted_pickup_handovers WHERE stock_reservation_id=c.stock_reservation_id) THEN RAISE EXCEPTION 'commercial_proof_order_unavailable' USING ERRCODE='55000'; END IF;
 SELECT marketplace.effective_city_pickup_proof(stock_reservation_id,proof_sha256) INTO v_old FROM marketplace.assisted_pickup_plans WHERE stock_reservation_id=c.stock_reservation_id AND proof_expires_at>clock_timestamp() FOR UPDATE;
 IF NOT FOUND OR v_old=p_new_sha256 OR EXISTS(SELECT 1 FROM marketplace.city_commercial_pickup_proof_reissues WHERE order_id=p_order_id AND (previous_sha256=p_new_sha256 OR new_sha256=p_new_sha256)) THEN RAISE EXCEPTION 'commercial_proof_new_secret_required' USING ERRCODE='22023'; END IF;
 INSERT INTO marketplace.city_commercial_pickup_proof_reissues(order_id,request_id,buyer_user_id,previous_sha256,new_sha256) VALUES(p_order_id,p_request_id,actor,v_old,p_new_sha256);
 RETURN p_order_id;
END $$;
CREATE OR REPLACE FUNCTION marketplace.complete_assisted_pickup(
  p_handover_id uuid, p_stock_reservation_id uuid, p_pickup_location_id uuid,
  p_customer_profile_id uuid, p_operator_user_id uuid, p_proof_sha256 text
) RETURNS marketplace.assisted_pickup_handovers
LANGUAGE plpgsql SET search_path = pg_catalog, marketplace
AS $$
DECLARE
  v_order marketplace.orders;
  v_line marketplace.order_lines;
  v_stock marketplace.stock_reservations;
  v_plan marketplace.assisted_pickup_plans;
  v_handover marketplace.assisted_pickup_handovers;
  v_now timestamptz;
  v_lot_expires_on date;
  v_slot marketplace.assisted_pickup_slots;
BEGIN
  IF p_handover_id IS NULL OR p_stock_reservation_id IS NULL OR p_pickup_location_id IS NULL
     OR p_customer_profile_id IS NULL OR p_operator_user_id IS NULL
     OR p_proof_sha256 IS NULL OR p_proof_sha256 !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'invalid_assisted_pickup_handover' USING ERRCODE = '22023';
  END IF;

  SELECT customer_order.* INTO STRICT v_order FROM marketplace.orders customer_order
    JOIN marketplace.order_lines line ON line.order_id = customer_order.id
    JOIN marketplace.stock_reservations stock ON stock.order_line_id = line.id
   WHERE stock.id = p_stock_reservation_id FOR UPDATE OF customer_order;
  SELECT line.* INTO STRICT v_line FROM marketplace.order_lines line
    JOIN marketplace.stock_reservations stock ON stock.order_line_id = line.id
   WHERE line.order_id = v_order.id AND stock.id = p_stock_reservation_id FOR UPDATE OF line;
  SELECT * INTO STRICT v_stock FROM marketplace.stock_reservations WHERE id = p_stock_reservation_id FOR UPDATE;
  SELECT * INTO STRICT v_plan FROM marketplace.assisted_pickup_plans WHERE stock_reservation_id = v_stock.id;

  IF v_plan.pickup_location_id <> p_pickup_location_id OR v_plan.customer_profile_id <> p_customer_profile_id
     OR v_order.customer_profile_id <> p_customer_profile_id OR marketplace.effective_city_pickup_proof(v_stock.id,v_plan.proof_sha256) <> p_proof_sha256 THEN
    RAISE EXCEPTION 'assisted_pickup_proof_mismatch' USING ERRCODE = '42501';
  END IF;

  PERFORM 1 FROM marketplace.inventory_locations location
    JOIN marketplace.organisation_members member ON member.organisation_id = location.organisation_id
   WHERE location.id = v_plan.pickup_location_id AND location.location_status = 'ACTIVE'
     AND member.user_id = p_operator_user_id AND member.membership_status = 'ACTIVE'
     AND member.member_role IN ('OWNER','ADMIN','INVENTORY_OPERATOR','PARTNER_OPERATOR') FOR SHARE OF location, member;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'assisted_pickup_operator_not_authorised' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_handover FROM marketplace.assisted_pickup_handovers WHERE stock_reservation_id = v_stock.id;
  IF FOUND THEN
    IF (v_handover.handover_id, v_handover.operator_user_id)
       IS DISTINCT FROM (p_handover_id, p_operator_user_id) THEN
      RAISE EXCEPTION 'conflicting_assisted_pickup_handover' USING ERRCODE = '22023';
    END IF;
    RETURN v_handover;
  END IF;

  IF v_order.order_status <> 'PACKED' OR v_stock.released_at IS NOT NULL OR v_stock.consumed_at IS NOT NULL
     OR v_stock.quantity <> v_line.quantity
     OR EXISTS (SELECT 1 FROM marketplace.fulfilment_slot_holds WHERE stock_reservation_id = v_stock.id) THEN
    RAISE EXCEPTION 'assisted_pickup_stock_not_ready' USING ERRCODE = '55000';
  END IF;

  PERFORM 1 FROM marketplace.partner_assignments assignment
    JOIN marketplace.partner_profiles partner ON partner.id = assignment.partner_profile_id
    JOIN marketplace.inventory_locations location ON location.organisation_id = partner.organisation_id
   WHERE assignment.id = v_plan.pickup_assignment_id AND assignment.order_id = v_order.id
     AND assignment.assignment_type = 'PICKUP' AND assignment.assignment_status IN ('ACCEPTED','IN_PROGRESS')
     AND partner.partner_type IN ('COLLECTION','LOCAL_STORE') AND partner.capability_status = 'ACTIVE'
     AND location.id = v_plan.pickup_location_id FOR SHARE OF assignment, partner;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'assisted_pickup_assignment_ineligible' USING ERRCODE = '55000';
  END IF;

  IF v_plan.partner_site_approval_id IS NOT NULL THEN
    IF NOT marketplace.partner_pickup_site_is_approved(
      v_plan.partner_site_approval_id, v_order.id, v_line.product_sku_id, v_plan.pickup_assignment_id, v_plan.pickup_location_id
    ) THEN
      RAISE EXCEPTION 'partner_pickup_site_not_approved' USING ERRCODE = '55000';
    END IF;
  ELSIF NOT EXISTS (
    SELECT 1 FROM marketplace.inventory_locations location WHERE location.id = v_plan.pickup_location_id
      AND location.organisation_id = v_order.seller_organisation_id
  ) THEN
    RAISE EXCEPTION 'partner_pickup_site_not_approved' USING ERRCODE = '55000';
  END IF;

  SELECT slot.* INTO v_slot FROM marketplace.assisted_pickup_slots slot
    JOIN marketplace.assisted_pickup_slot_holds hold ON hold.slot_id = slot.id
   WHERE hold.stock_reservation_id = v_stock.id FOR SHARE OF slot;
  IF (NOT FOUND AND v_plan.partner_site_approval_id IS NOT NULL)
     OR (FOUND AND (v_slot.pickup_location_id <> v_plan.pickup_location_id OR v_slot.slot_status <> 'OPEN')) THEN
    RAISE EXCEPTION 'assisted_pickup_slot_ineligible' USING ERRCODE = '55000';
  END IF;

  SELECT lot.expires_on INTO v_lot_expires_on FROM marketplace.inventory_lots lot
    JOIN marketplace.product_skus sku ON sku.id = lot.product_sku_id
    JOIN marketplace.fulfilment_handling_policies handling ON handling.product_sku_id = sku.id
   WHERE lot.id = v_stock.inventory_lot_id AND lot.inventory_location_id = v_plan.pickup_location_id
     AND lot.organisation_id = v_order.seller_organisation_id AND sku.id = v_line.product_sku_id
     AND lot.lot_status = 'AVAILABLE' AND sku.product_status = 'ACTIVE'
     AND handling.verification_status = 'VERIFIED' AND handling.handling_class = 'AMBIENT'
     AND (NOT handling.requires_lot_expiry OR lot.expires_on IS NOT NULL)
   FOR SHARE OF lot, sku, handling;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'assisted_pickup_lot_ineligible' USING ERRCODE = '55000';
  END IF;

  v_now := clock_timestamp();
  IF v_lot_expires_on <= (v_now AT TIME ZONE 'Asia/Kolkata')::date THEN
    RAISE EXCEPTION 'assisted_pickup_lot_ineligible' USING ERRCODE = '55000';
  END IF;
  IF v_slot.id IS NOT NULL AND (v_now < v_slot.opens_at OR v_now >= v_slot.closes_at) THEN
    RAISE EXCEPTION 'assisted_pickup_slot_ineligible' USING ERRCODE = '55000';
  END IF;
  IF v_now >= LEAST(v_stock.held_until, v_plan.proof_expires_at) THEN
    RAISE EXCEPTION 'assisted_pickup_hold_or_proof_expired' USING ERRCODE = '55000';
  END IF;

  INSERT INTO marketplace.assisted_pickup_handovers
    (stock_reservation_id,handover_id,operator_user_id,handed_over_at)
  VALUES (v_stock.id,p_handover_id,p_operator_user_id,v_now)
  ON CONFLICT DO NOTHING RETURNING * INTO v_handover;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'conflicting_assisted_pickup_handover' USING ERRCODE = '22023';
  END IF;

  UPDATE marketplace.stock_reservations SET consumed_at = v_now WHERE id = v_stock.id;
  -- Convert the held movement to dispatch without giving the quantity back to availability.
  INSERT INTO marketplace.inventory_movements
    (inventory_lot_id,movement_type,quantity_delta,reference_type,reference_id,actor_user_id)
  VALUES (v_stock.inventory_lot_id,'RELEASE',v_stock.quantity,'STOCK_RESERVATION',v_stock.id,p_operator_user_id),
         (v_stock.inventory_lot_id,'DISPATCH',-v_stock.quantity,'ORDER_LINE',v_line.id,p_operator_user_id);
  RETURN v_handover;
END;
$$;
CREATE OR REPLACE FUNCTION marketplace.lock_city_commercial_pickup(p_order_id uuid)
RETURNS TABLE(order_status text,customer_profile_id uuid,seller_id uuid,stock_id uuid,
 site_id uuid,approval_id uuid,assignment_id uuid,slot_id uuid,partner_id uuid,proof_sha256 text,proof_expires_at timestamptz)
LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE v_order marketplace.orders; v_count integer;
BEGIN
 IF marketplace.current_auth_user_id() IS NULL OR p_order_id IS NULL THEN
  RAISE EXCEPTION 'commercial_pickup_staff_scope_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO v_order FROM marketplace.orders WHERE id=p_order_id FOR UPDATE;
 IF v_order.id IS NULL THEN RAISE EXCEPTION 'commercial_pickup_staff_scope_required' USING ERRCODE='42501'; END IF;
 SELECT count(*) INTO v_count FROM marketplace.order_lines WHERE order_id=p_order_id;
 IF v_count<>1 THEN RAISE EXCEPTION 'commercial_pickup_staff_scope_required' USING ERRCODE='42501'; END IF;
 RETURN QUERY SELECT v_order.order_status,v_order.customer_profile_id,v_order.seller_organisation_id,
   stock.id,checkout.pickup_location_id,checkout.pickup_approval_id,plan.pickup_assignment_id,
   hold.slot_id,checkout.pickup_partner_id,marketplace.effective_city_pickup_proof(stock.id,plan.proof_sha256),plan.proof_expires_at
 FROM marketplace.city_commercial_checkout_orders checkout
 JOIN marketplace.city_commercial_seller_acceptances acceptance ON acceptance.order_id=checkout.order_id
 JOIN marketplace.order_lines line ON line.order_id=checkout.order_id AND line.seller_listing_id=checkout.listing_id AND line.quantity=checkout.quantity
 JOIN marketplace.stock_reservations stock ON stock.order_line_id=line.id AND stock.quantity=line.quantity
 JOIN marketplace.inventory_lots lot ON lot.id=stock.inventory_lot_id AND lot.inventory_location_id=checkout.pickup_location_id
    AND lot.organisation_id=checkout.seller_organisation_id AND lot.product_sku_id=line.product_sku_id
 JOIN marketplace.assisted_pickup_plans plan ON plan.stock_reservation_id=stock.id AND plan.customer_profile_id=checkout.customer_profile_id
    AND plan.pickup_location_id=checkout.pickup_location_id AND plan.partner_site_approval_id=checkout.pickup_approval_id
 JOIN marketplace.assisted_pickup_slot_holds hold ON hold.stock_reservation_id=stock.id AND hold.slot_id=checkout.pickup_slot_id
 JOIN marketplace.assisted_pickup_slots slot ON slot.id=hold.slot_id AND slot.pickup_location_id=checkout.pickup_location_id
 JOIN marketplace.partner_assignments assignment ON assignment.id=plan.pickup_assignment_id AND assignment.order_id=checkout.order_id
    AND assignment.partner_profile_id=checkout.pickup_partner_id AND assignment.assignment_type='PICKUP'
 JOIN marketplace.partner_pickup_site_approvals approval ON approval.id=checkout.pickup_approval_id
    AND approval.pickup_location_id=checkout.pickup_location_id AND approval.pickup_partner_id=checkout.pickup_partner_id
    AND approval.seller_organisation_id=checkout.seller_organisation_id AND approval.product_sku_id=line.product_sku_id
 WHERE checkout.order_id=p_order_id AND checkout.customer_profile_id=v_order.customer_profile_id AND checkout.seller_organisation_id=v_order.seller_organisation_id
 FOR SHARE OF checkout,acceptance,line,stock,lot,plan,hold,slot,assignment,approval;
 IF NOT FOUND THEN RAISE EXCEPTION 'commercial_pickup_staff_scope_required' USING ERRCODE='42501'; END IF;
END;
$$;
REVOKE ALL ON FUNCTION marketplace.list_my_city_commercial_pickup_slots(uuid),marketplace.list_my_city_commercial_orders(integer),marketplace.reissue_my_city_commercial_pickup_proof(uuid,uuid,text,boolean) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.list_my_city_commercial_pickup_slots(uuid),marketplace.list_my_city_commercial_orders(integer),marketplace.reissue_my_city_commercial_pickup_proof(uuid,uuid,text,boolean) TO authenticated;
COMMIT;
