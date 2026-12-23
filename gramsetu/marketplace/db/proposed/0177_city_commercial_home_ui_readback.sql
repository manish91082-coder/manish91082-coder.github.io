-- Test-only private read projection for actual 0172–75 home workflow.
-- No address plaintext, ciphertext, private storage URI, proof/hash or raw payment reference.
BEGIN;
CREATE FUNCTION marketplace.list_my_city_commercial_home_checkout_options(p_limit integer DEFAULT 20) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=marketplace.current_auth_user_id(); customer uuid; r record; rows jsonb:='[]';
BEGIN
 IF current_database()!~'^gramsetu_stock_test_[0-9a-f]{12}$' OR actor IS NULL OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 20 THEN RAISE EXCEPTION 'home_ui_test_scope_required' USING ERRCODE='42501'; END IF;
 SELECT id INTO customer FROM marketplace.customer_profiles WHERE user_id=actor FOR SHARE;
 IF customer IS NULL OR NOT marketplace.lock_city_commercial_buyer_current(customer) THEN RAISE EXCEPTION 'home_ui_buyer_required' USING ERRCODE='42501'; END IF;
 FOR r IN SELECT c.id AS contract,h.id AS scope,c.slot_id,h.delivery_fee_minor,h.max_quantity,s.unit_price_minor,s.tax_per_unit_minor,sku.product_name,org.public_name,area.pincode,slot.opens_at,slot.closes_at
 FROM marketplace.city_commercial_home_contracts c JOIN marketplace.city_commercial_home_quote_scopes h ON h.id=c.home_scope_id JOIN marketplace.city_commercial_offer_scopes s ON s.id=h.source_offer_scope_id JOIN marketplace.seller_listings l ON l.id=s.listing_id JOIN marketplace.product_skus sku ON sku.id=l.product_sku_id JOIN marketplace.organisations org ON org.id=l.organisation_id JOIN marketplace.service_areas area ON area.id=h.delivery_service_area_id JOIN marketplace.fulfilment_slot_capacity slot ON slot.id=c.slot_id AND slot.route_id=h.home_route_id JOIN marketplace.city_commercial_home_slot_reviews cap ON cap.slot_id=slot.id
 WHERE c.mode='test' AND c.checkout_enabled AND c.revoked_at IS NULL AND cap.quotes_enabled AND cap.revoked_at IS NULL AND slot.slot_status='PENDING' AND slot.remaining_quantity>=1 AND slot.closes_at>clock_timestamp()+interval '1 minute'
 ORDER BY c.id LIMIT p_limit
 LOOP
 IF marketplace.city_commercial_home_contract_is_current(r.contract,true) AND marketplace.city_commercial_home_quote_scope_is_current(r.scope,1) THEN
 rows:=rows||jsonb_build_array(jsonb_build_object('contract_id',r.contract,'scope_id',r.scope,'slot_id',r.slot_id,'product_name',r.product_name,'seller_name',r.public_name,'pincode',r.pincode,'max_quantity',r.max_quantity,'unit_price_minor',r.unit_price_minor,'tax_per_unit_minor',r.tax_per_unit_minor,'delivery_fee_minor',r.delivery_fee_minor,'opens_at',r.opens_at,'closes_at',r.closes_at)); END IF;
 END LOOP;
 RETURN jsonb_build_object('mode','test','actor_id',actor,'role','BUYER','rows',rows);
END $$;
CREATE FUNCTION marketplace.list_my_city_commercial_home_work(p_role text,p_limit integer DEFAULT 20) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=marketplace.current_auth_user_id(); r record; rows jsonb:='[]'; action text; paid boolean; gate uuid;
BEGIN
 IF current_database()!~'^gramsetu_stock_test_[0-9a-f]{12}$' OR actor IS NULL OR p_role NOT IN('BUYER','SELLER','COURIER') OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 20 THEN RAISE EXCEPTION 'home_ui_test_scope_required' USING ERRCODE='42501'; END IF;
 FOR r IN SELECT h.order_id,h.contract_id,h.customer_profile_id,h.seller_org_id,h.quantity,h.amount_minor,h.address_review_id,h.eligible_until,h.reviewed_quote,o.order_status,l.product_name_snapshot,p.payment_status,pk.authorization_id,pk.actor_user_id AS packer,ds.order_id AS dispatch_order,rc.actor_user_id AS courier,rc.assignment_id,ho.order_id AS handed
 FROM marketplace.city_commercial_home_checkout_orders h JOIN marketplace.orders o ON o.id=h.order_id JOIN marketplace.order_lines l ON l.id=h.order_line_id
 LEFT JOIN marketplace.commercial_payment_intents i ON i.order_id=h.order_id LEFT JOIN marketplace.payments p ON p.id=i.payment_id
 LEFT JOIN marketplace.city_commercial_home_pack_evidence pk ON pk.order_id=h.order_id LEFT JOIN marketplace.city_commercial_home_dispatch_offers ds ON ds.order_id=h.order_id LEFT JOIN marketplace.city_commercial_home_courier_receipts rc ON rc.order_id=h.order_id LEFT JOIN marketplace.city_commercial_home_handovers ho ON ho.order_id=h.order_id
 WHERE h.mode='test' AND ((p_role='BUYER' AND EXISTS(SELECT 1 FROM marketplace.customer_profiles cp WHERE cp.id=h.customer_profile_id AND cp.user_id=actor)) OR (p_role='SELLER' AND EXISTS(SELECT 1 FROM marketplace.organisation_members m WHERE m.organisation_id=h.seller_org_id AND m.user_id=actor AND m.membership_status='ACTIVE' AND m.member_role IN('OWNER','ADMIN','SELLER_OPERATOR','INVENTORY_OPERATOR'))) OR (p_role='COURIER' AND ds.order_id IS NOT NULL AND EXISTS(SELECT 1 FROM marketplace.city_commercial_home_dispatch_authorizations g JOIN marketplace.city_commercial_delivery_admissions d ON d.id=g.courier_admission_id WHERE g.id=pk.authorization_id AND d.actor_user_id=actor)))
 ORDER BY h.created_at DESC,h.order_id LIMIT p_limit
 LOOP
 action:='NONE';gate:=NULL;paid:=false;
 IF p_role='BUYER' THEN
  IF r.order_status IN('ORDER_CREATED','SELLER_ACCEPTED') AND r.payment_status IS NULL THEN action:='CANCEL'; END IF;
 ELSIF p_role='SELLER' THEN
  IF NOT marketplace.lock_city_commercial_seller_current(r.seller_org_id) THEN CONTINUE; END IF;
  IF r.order_status='ORDER_CREATED' AND marketplace.city_commercial_home_checkout_is_current(r.order_id,true) AND EXISTS(SELECT 1 FROM marketplace.organisation_members WHERE organisation_id=r.seller_org_id AND user_id=actor AND membership_status='ACTIVE' AND member_role IN('OWNER','ADMIN','SELLER_OPERATOR')) THEN action:='ACCEPT';
  ELSIF r.order_status='PAYMENT_PENDING' THEN
    paid:=marketplace.commercial_payment_ready_for_fulfilment(r.order_id);
    IF paid THEN SELECT g.id INTO gate FROM marketplace.city_commercial_home_dispatch_authorizations g WHERE g.contract_id=r.contract_id AND marketplace.lock_city_commercial_home_dispatch_authorization(r.order_id,g.id,'PACK') ORDER BY g.id LIMIT 1; IF gate IS NOT NULL THEN action:='PACK'; END IF; END IF;
  ELSIF r.order_status='PACKED' AND r.dispatch_order IS NULL AND r.packer=actor AND marketplace.lock_city_commercial_home_dispatch_authorization(r.order_id,r.authorization_id,'PACK') AND marketplace.commercial_payment_ready_for_fulfilment(r.order_id) THEN action:='OFFER'; END IF;
 ELSE
  IF NOT marketplace.lock_city_commercial_home_dispatch_authorization(r.order_id,r.authorization_id,'COURIER') THEN CONTINUE; END IF;
  IF r.order_status='PACKED' AND marketplace.commercial_payment_ready_for_fulfilment(r.order_id) THEN IF r.assignment_id IS NULL THEN action:='RECEIVE'; ELSIF r.courier=actor THEN action:='HANDOVER'; END IF; END IF;
 END IF;
 rows:=rows||jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('order_id',r.order_id,'product_name',r.product_name_snapshot,'quantity',r.quantity,'total_minor',r.amount_minor,'order_status',r.order_status,'payment_status',coalesce(r.payment_status,'NO_PAYMENT'),'action',action,'authorization_id',gate,'eligible_until',r.eligible_until,'opens_at',r.reviewed_quote->'opens_at','closes_at',r.reviewed_quote->'closes_at')));
 END LOOP;
 RETURN jsonb_build_object('mode','test','role',p_role,'actor_id',actor,'rows',rows);
END $$;
REVOKE ALL ON FUNCTION marketplace.list_my_city_commercial_home_checkout_options(integer),marketplace.list_my_city_commercial_home_work(text,integer) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.list_my_city_commercial_home_checkout_options(integer),marketplace.list_my_city_commercial_home_work(text,integer) TO authenticated;
COMMIT;
