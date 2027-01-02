-- Decision 72: return the current offer for a delivered City TEST pickup.
BEGIN;
CREATE FUNCTION marketplace.read_my_city_test_buy_again_offer(p_order uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE
  v_actor uuid:=marketplace.current_auth_user_id();
  v_order marketplace.city_commercial_checkout_orders;
  v_status text;
  v_offer record;
BEGIN
  IF current_database()!~'^gramsetu_stock_test_[0-9a-f]{12}$' OR v_actor IS NULL OR p_order IS NULL THEN
    RAISE EXCEPTION 'city_test_buy_again_buyer_required' USING ERRCODE='42501';
  END IF;

  SELECT c,o.order_status INTO v_offer
    FROM marketplace.city_commercial_checkout_orders c
    JOIN marketplace.orders o ON o.id=c.order_id AND o.customer_profile_id=c.customer_profile_id
    JOIN marketplace.customer_profiles b ON b.id=c.customer_profile_id AND b.user_id=v_actor
   WHERE c.order_id=p_order AND c.mode='test'
   FOR SHARE OF o,c;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'city_test_buy_again_buyer_required' USING ERRCODE='42501';
  END IF;
  v_order:=v_offer.c;
  v_status:=v_offer.order_status;
  IF marketplace.lock_city_commercial_buyer_current(v_order.customer_profile_id) IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'city_test_buy_again_buyer_required' USING ERRCODE='42501';
  END IF;

  IF v_status='DELIVERED' THEN
    FOR v_offer IN
      SELECT s.id,s.revision,s.mode,s.sale_model,s.category_class,s.unit_price_minor,
             s.tax_per_unit_minor,s.pickup_fee_minor,s.max_quantity,
             sku.product_name,sku.sku_code,sku.net_quantity,sku.quantity_unit,
             seller.public_name,origin.district,origin.village,origin.activity_claim,site.location_name
      FROM marketplace.city_commercial_offer_scopes s
      JOIN marketplace.seller_listings listing ON listing.id=s.listing_id
      JOIN marketplace.product_skus sku ON sku.id=listing.product_sku_id
      JOIN marketplace.organisations seller ON seller.id=listing.organisation_id
      JOIN marketplace.origin_claims origin ON origin.id=listing.origin_claim_id
      JOIN marketplace.partner_pickup_site_approvals pickup ON pickup.id=s.pickup_approval_id
      JOIN marketplace.inventory_locations site ON site.id=pickup.pickup_location_id
      JOIN marketplace.city_commercial_offer_scopes original ON original.id=v_order.offer_scope_id
      WHERE s.listing_id=v_order.listing_id AND listing.organisation_id=v_order.seller_organisation_id
        AND s.pickup_approval_id=v_order.pickup_approval_id AND site.id=v_order.pickup_location_id
        AND pickup.pickup_partner_id=v_order.pickup_partner_id AND s.pincode=original.pincode
        AND s.sale_model=original.sale_model AND s.mode='test'
        AND s.sales_enabled AND s.revoked_at IS NULL AND s.valid_until>statement_timestamp()
      ORDER BY s.revision DESC,s.approved_at DESC,s.id
    LOOP
      IF marketplace.city_commercial_offer_scope_is_current(v_offer.id,true) IS TRUE THEN
        RETURN jsonb_build_object('actor_id',v_actor,'order_id',p_order,'mode','test',
                                  'status','AVAILABLE','offer',to_jsonb(v_offer));
      END IF;
    END LOOP;
  END IF;
  RETURN jsonb_build_object('actor_id',v_actor,'order_id',p_order,'mode','test',
                            'status','UNAVAILABLE','offer',NULL);
END;
$$;
REVOKE ALL ON FUNCTION marketplace.read_my_city_test_buy_again_offer(uuid) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.read_my_city_test_buy_again_offer(uuid) TO authenticated;
COMMIT;
