-- Keep the paid buyer order owner-visible when its assigned centre closes.
BEGIN;
CREATE OR REPLACE FUNCTION marketplace.list_my_city_commercial_orders(p_limit integer DEFAULT 20) RETURNS jsonb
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
 (site.location_status='ACTIVE') IS TRUE AS pickup_site_active,
 (o.order_status IN ('PAYMENT_PENDING','PACKED') AND p.payment_status='CAPTURED' AND c.eligible_until>statement_timestamp() AND (site.location_status='ACTIVE') IS TRUE) AS proof_reissue_possible
 FROM marketplace.city_commercial_checkout_orders c JOIN marketplace.orders o ON o.id=c.order_id JOIN marketplace.customer_profiles buyer ON buyer.id=c.customer_profile_id AND buyer.user_id=actor
 LEFT JOIN marketplace.inventory_locations site ON site.id=c.pickup_location_id
 LEFT JOIN LATERAL(SELECT payment_status FROM marketplace.payments WHERE order_id=o.id AND payment_provider='RAZORPAY' ORDER BY created_at DESC,id LIMIT 1) p ON true
 WHERE o.customer_profile_id=buyer.id ORDER BY o.created_at DESC,o.id LIMIT p_limit) work;
 RETURN result;
END $$;
CREATE OR REPLACE FUNCTION marketplace.reissue_my_city_commercial_pickup_proof(p_order_id uuid,p_request_id uuid,p_new_sha256 text,p_confirmed boolean) RETURNS uuid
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
 -- Lock the assigned site before minting a replacement proof.
 PERFORM 1 FROM marketplace.inventory_locations site
 WHERE site.id=c.pickup_location_id AND site.location_status='ACTIVE' FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'commercial_pickup_site_unavailable' USING ERRCODE='55000'; END IF;
 SELECT * INTO authz FROM marketplace.city_commercial_pickup_reissue_authorizations WHERE order_id=p_order_id AND request_id=p_request_id AND buyer_user_id=actor FOR SHARE;
 IF NOT FOUND OR authz.authorized_at>clock_timestamp() OR authz.expires_at<=clock_timestamp() THEN RAISE EXCEPTION 'commercial_proof_recent_auth_required' USING ERRCODE='42501'; END IF;
 IF NOT marketplace.commercial_payment_ready_for_fulfilment(p_order_id) OR EXISTS(SELECT 1 FROM marketplace.assisted_pickup_handovers WHERE stock_reservation_id=c.stock_reservation_id) THEN RAISE EXCEPTION 'commercial_proof_order_unavailable' USING ERRCODE='55000'; END IF;
 SELECT marketplace.effective_city_pickup_proof(stock_reservation_id,proof_sha256) INTO v_old FROM marketplace.assisted_pickup_plans WHERE stock_reservation_id=c.stock_reservation_id AND proof_expires_at>clock_timestamp() FOR UPDATE;
 IF NOT FOUND OR v_old=p_new_sha256 OR EXISTS(SELECT 1 FROM marketplace.city_commercial_pickup_proof_reissues WHERE order_id=p_order_id AND (previous_sha256=p_new_sha256 OR new_sha256=p_new_sha256)) THEN RAISE EXCEPTION 'commercial_proof_new_secret_required' USING ERRCODE='22023'; END IF;
 INSERT INTO marketplace.city_commercial_pickup_proof_reissues(order_id,request_id,buyer_user_id,previous_sha256,new_sha256) VALUES(p_order_id,p_request_id,actor,v_old,p_new_sha256);
 RETURN p_order_id;
END $$;
COMMIT;
