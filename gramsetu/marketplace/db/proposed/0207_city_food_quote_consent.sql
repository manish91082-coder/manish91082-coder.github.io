-- Decision 35: attach the reviewed TEST food notice to the canonical quote
-- that both checkout writers compare again before reservations. No live scope change.
BEGIN;

CREATE OR REPLACE FUNCTION marketplace.city_commercial_pickup_quote(p_scope uuid,p_slot uuid,p_quantity integer) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE s marketplace.city_commercial_offer_scopes; q jsonb; v_total numeric; label jsonb;
BEGIN
 IF p_scope IS NULL OR p_slot IS NULL OR p_quantity IS NULL OR p_quantity NOT BETWEEN 1 AND 100 OR NOT marketplace.city_commercial_offer_scope_is_current(p_scope,true) THEN RETURN NULL; END IF;
 SELECT * INTO s FROM marketplace.city_commercial_offer_scopes WHERE id=p_scope;
 v_total=(s.unit_price_minor::numeric+s.tax_per_unit_minor)*p_quantity+s.pickup_fee_minor;
 IF p_quantity>s.max_quantity OR v_total<100 OR v_total>999999999999 THEN RETURN NULL; END IF;
 IF s.mode='live' AND NOT marketplace.city_commercial_live_launch_scope_current(p_scope,true,p_quantity,v_total::bigint) THEN RETURN NULL; END IF;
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
 -- The canonical quote is compared inside both single and batch checkout.
 -- Retain scalar values so existing non-food consumers keep their exact shape.
 IF q IS NOT NULL AND s.mode='test' AND EXISTS (
  SELECT 1 FROM marketplace.product_skus sku WHERE sku.id=(q->>'sku_id')::uuid AND sku.category_code='FOOD'
 ) THEN
  label:=marketplace.read_city_food_pack_label(s.id,s.revision);
  IF label->>'status' IS DISTINCT FROM 'REVIEWED_NOTICE' THEN RETURN NULL; END IF;
  q:=q||jsonb_build_object('food_label_present_hi',label->'present_hi','food_label_may_contact_hi',label->'may_contact_hi');
 END IF;
 RETURN q;
END $$;

REVOKE ALL ON FUNCTION marketplace.city_commercial_pickup_quote(uuid,uuid,integer) FROM PUBLIC,anonymous,authenticated;
COMMIT;
