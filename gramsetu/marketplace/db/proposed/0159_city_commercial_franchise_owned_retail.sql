-- Exact title-owned retail offer. No title, stock, offer or payment is seeded.
BEGIN;
ALTER TABLE marketplace.city_commercial_offer_scopes DROP CONSTRAINT city_commercial_offer_scopes_sale_model_check;
ALTER TABLE marketplace.city_commercial_offer_scopes ADD CONSTRAINT city_commercial_offer_scopes_sale_model_check
 CHECK(sale_model IN('INDEPENDENT_SELLER_ONLINE','FRANCHISE_RETAIL_OWNED'));
CREATE TABLE marketplace.city_commercial_retail_offer_bindings (
 offer_scope_id uuid PRIMARY KEY REFERENCES marketplace.city_commercial_offer_scopes(id),
 title_purchase_id uuid NOT NULL REFERENCES marketplace.city_commercial_wholesale_title_conversions(purchase_id),
 title_lot_id uuid NOT NULL REFERENCES marketplace.inventory_lots(id),
 seller_operator_member_id uuid NOT NULL REFERENCES marketplace.organisation_members(id),
 seller_of_record_id uuid NOT NULL REFERENCES marketplace.organisations(id),
 invoice_issuer_id uuid NOT NULL REFERENCES marketplace.organisations(id),
 merchandise_beneficiary_id uuid NOT NULL REFERENCES marketplace.organisations(id),
 refund_owner_id uuid NOT NULL REFERENCES marketplace.organisations(id),
 legal_responsibility_sha256 text NOT NULL CHECK(legal_responsibility_sha256~'^[a-f0-9]{64}$'),
 private_legal_reference uuid NOT NULL UNIQUE,
 verified_by uuid NOT NULL REFERENCES neon_auth."user"(id),
 approved_by uuid NOT NULL REFERENCES neon_auth."user"(id),
 verified_at timestamptz NOT NULL CHECK(isfinite(verified_at)),
 approved_at timestamptz NOT NULL CHECK(isfinite(approved_at)),
 valid_until timestamptz NOT NULL CHECK(isfinite(valid_until)),
 revoked_at timestamptz,
 CHECK(seller_of_record_id=invoice_issuer_id AND seller_of_record_id=merchandise_beneficiary_id AND seller_of_record_id=refund_owner_id),
 CHECK(verified_by<>approved_by AND verified_at<=approved_at AND approved_at<valid_until)
);
ALTER TABLE marketplace.city_commercial_retail_offer_bindings ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_commercial_retail_offer_bindings FORCE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.city_commercial_retail_offer_bindings FROM PUBLIC,anonymous,authenticated;
CREATE TRIGGER city_commercial_retail_offer_history BEFORE UPDATE OR DELETE ON marketplace.city_commercial_retail_offer_bindings
 FOR EACH ROW EXECUTE FUNCTION marketplace.restrict_city_commercial_origin_supply_update();
CREATE TRIGGER city_commercial_retail_offer_no_truncate BEFORE TRUNCATE ON marketplace.city_commercial_retail_offer_bindings
 FOR EACH STATEMENT EXECUTE FUNCTION marketplace.restrict_city_commercial_origin_supply_update();

-- Exact legal seller, title lot, current operator, original maker/custody
-- provenance and current independently approved retailer-specific evidence.
CREATE FUNCTION marketplace.city_commercial_retail_offer_scope_is_current(p_scope uuid,p_for_new_sale boolean)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE v marketplace.city_commercial_offer_scopes; b marketplace.city_commercial_retail_offer_bindings; d record;
 today date:=(clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::date;
BEGIN
 SELECT * INTO v FROM marketplace.city_commercial_offer_scopes WHERE id=p_scope FOR SHARE;
 IF NOT FOUND OR v.sale_model<>'FRANCHISE_RETAIL_OWNED' OR p_for_new_sale IS NULL OR v.revoked_at IS NOT NULL
  OR v.valid_until<=clock_timestamp() OR v.approved_at>clock_timestamp() OR NOT v.fulfilment_enabled
  OR (p_for_new_sale AND NOT v.sales_enabled) OR NOT marketplace.commercial_payment_mode_matches_database(v.mode)
  OR v.pickup_fee_minor<>0 THEN RETURN false; END IF;
 SELECT * INTO b FROM marketplace.city_commercial_retail_offer_bindings WHERE offer_scope_id=v.id FOR SHARE;
 IF NOT FOUND OR b.revoked_at IS NOT NULL OR b.valid_until<=clock_timestamp() OR b.approved_at>clock_timestamp()
 OR b.verified_by<>v.verified_by OR b.approved_by<>v.approved_by THEN RETURN false; END IF;
 IF NOT marketplace.lock_commercial_merchant_scope_current(v.merchant_scope_id,b.seller_of_record_id,v.mode,p_for_new_sale) THEN RETURN false; END IF;
 SELECT l.organisation_id org,sku.id sku_id,origin.id original_claim,loc.id loc_id,partner.id partner_id,
  op.user_id operator_id,counter.user_id counter_id,supply.producer_organisation_id producer_org,supply.producer_site_id producer_site
 INTO d
 FROM marketplace.seller_listings l JOIN marketplace.product_skus sku ON sku.id=l.product_sku_id
 JOIN marketplace.city_commercial_origin_supply_links supply ON supply.id=v.origin_supply_link_id AND supply.product_sku_id=sku.id
 JOIN marketplace.origin_claims origin ON origin.id=supply.origin_claim_id AND origin.id=l.origin_claim_id
 JOIN marketplace.producer_sites maker ON maker.id=supply.producer_site_id AND maker.organisation_id=supply.producer_organisation_id
 JOIN marketplace.city_commercial_wholesale_title_conversions title ON title.purchase_id=b.title_purchase_id AND title.destination_lot_id=b.title_lot_id
 JOIN marketplace.city_commercial_wholesale_purchase_evidence purchase ON purchase.id=title.purchase_id AND purchase.origin_supply_link_id=supply.id
 JOIN marketplace.inventory_lots lot ON lot.id=title.destination_lot_id AND lot.organisation_id=l.organisation_id AND lot.product_sku_id=sku.id
 JOIN marketplace.partner_pickup_site_approvals pickup ON pickup.id=v.pickup_approval_id AND pickup.seller_organisation_id=l.organisation_id AND pickup.product_sku_id=sku.id
 JOIN marketplace.partner_profiles partner ON partner.id=pickup.pickup_partner_id AND partner.organisation_id=l.organisation_id
 JOIN marketplace.inventory_locations loc ON loc.id=pickup.pickup_location_id AND loc.id=lot.inventory_location_id AND loc.organisation_id=l.organisation_id
 JOIN marketplace.fulfilment_routes route ON route.id=v.route_id AND route.inventory_location_id=loc.id
 JOIN marketplace.service_areas area ON area.id=route.service_area_id AND area.partner_profile_id=partner.id
 JOIN marketplace.organisation_members op ON op.id=b.seller_operator_member_id AND op.organisation_id=l.organisation_id
 JOIN marketplace.organisation_members counter ON counter.id=v.counter_member_id AND counter.organisation_id=l.organisation_id
 JOIN marketplace.fulfilment_handling_policies handling ON handling.product_sku_id=sku.id
 WHERE l.id=v.listing_id AND l.organisation_id=b.seller_of_record_id AND purchase.franchise_organisation_id=l.organisation_id
  AND purchase.franchise_location_id=loc.id AND purchase.franchise_merchant_scope_id=v.merchant_scope_id AND purchase.mode=v.mode
  AND supply.seller_organisation_id=purchase.seller_organisation_id AND supply.seller_organisation_id<>l.organisation_id
  AND origin.organisation_id=supply.seller_organisation_id AND origin.producer_site_id=maker.id AND origin.activity_claim=ANY(maker.activity_types)
  AND origin.claim_status='VERIFIED' AND origin.state='Madhya Pradesh' AND maker.state=origin.state AND maker.site_status='VERIFIED'
  AND lower(btrim(origin.district))=lower(btrim(maker.district)) AND lower(btrim(origin.village))=lower(btrim(maker.village))
  AND (origin.valid_until IS NULL OR origin.valid_until>=today)
  AND l.currency='INR' AND l.published_at<=clock_timestamp() AND l.approved_at<=clock_timestamp()
  AND (l.listing_status='PUBLISHED' OR (NOT p_for_new_sale AND l.listing_status='SOLD_OUT'))
  AND (NOT p_for_new_sale OR (l.unit_price*100=v.unit_price_minor AND (l.price_valid_from IS NULL OR l.price_valid_from<=clock_timestamp()) AND (l.price_valid_until IS NULL OR l.price_valid_until>clock_timestamp())))
  AND sku.product_status='ACTIVE' AND sku.net_quantity>0 AND nullif(btrim(sku.quantity_unit),'') IS NOT NULL
  AND (CASE WHEN v.category_class IN ('VILLAGE_FOOD','MP_FOOD_SPECIALTY') THEN sku.category_code='FOOD' WHEN v.category_class='MP_ART_HANDLOOM' THEN sku.category_code='ART' WHEN v.category_class='VILLAGE_NONFOOD' THEN sku.category_code<>'FOOD' ELSE true END)
  AND handling.verification_status='VERIFIED' AND handling.handling_class='AMBIENT'
  AND pickup.approval_status='VERIFIED' AND partner.partner_type='LOCAL_STORE' AND partner.capability_status='ACTIVE'
  AND loc.location_status='ACTIVE' AND route.route_status='VERIFIED' AND route.packaging_verified
  AND area.service_status='ACTIVE' AND area.organisation_id=l.organisation_id AND area.state='Madhya Pradesh' AND area.pincode=v.pincode AND area.daily_capacity>0
  AND op.member_role='SELLER_OPERATOR' AND op.membership_status='ACTIVE' AND counter.member_role='PARTNER_OPERATOR' AND counter.membership_status='ACTIVE'
  AND op.user_id<>counter.user_id AND op.user_id NOT IN(b.verified_by,b.approved_by) AND counter.user_id NOT IN(b.verified_by,b.approved_by)
  AND (NOT p_for_new_sale OR lot.quantity_available>=1)
 FOR SHARE OF l,sku,supply,origin,maker,title,purchase,pickup,partner,loc,route,area,op,counter,handling;
 IF NOT FOUND OR NOT marketplace.lock_city_commercial_wholesale_title_lot_current(b.title_lot_id,d.org,d.loc_id,v.merchant_scope_id,v.mode)
 OR NOT marketplace.city_commercial_franchise_retail_operator_is_current(d.org,d.loc_id,d.operator_id,v.merchant_scope_id,v.mode)
 OR NOT marketplace.lock_city_commercial_franchise_current(d.partner_id,d.loc_id) THEN RETURN false; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=b.verified_by AND platform_role='VERIFIER' AND revoked_at IS NULL AND granted_at<=b.verified_at FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=b.approved_by AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL AND granted_at<=b.approved_at FOR SHARE;
 IF NOT FOUND OR EXISTS(SELECT 1 FROM marketplace.organisation_members WHERE organisation_id=d.org AND user_id IN(b.verified_by,b.approved_by) AND membership_status='ACTIVE') THEN RETURN false; END IF;
 PERFORM 1 FROM marketplace.origin_evidence WHERE origin_claim_id=d.original_claim AND evidence_status='ACCEPTED'
  AND coalesce(nullif(btrim(source_url),''),nullif(btrim(private_object_key),'')) IS NOT NULL
  AND (issued_on IS NULL OR issued_on<=today) AND (expires_on IS NULL OR expires_on>=today) FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM 1 FROM marketplace.product_specifications WHERE product_sku_id=d.sku_id AND reviewed_status='APPROVED' FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM 1 FROM marketplace.product_compliance_records WHERE product_sku_id=d.sku_id AND organisation_id=d.org FOR SHARE;
 IF NOT FOUND OR EXISTS(SELECT 1 FROM marketplace.product_compliance_records WHERE product_sku_id=d.sku_id AND organisation_id=d.org AND review_status NOT IN('ACCEPTED','NOT_APPLICABLE_REVIEWED')) THEN RETURN false; END IF;
 IF EXISTS(SELECT 1 FROM unnest(v.required_compliance_types) AS required(kind) WHERE required.kind IS NULL OR nullif(btrim(required.kind),'') IS NULL OR NOT EXISTS(
 SELECT 1 FROM marketplace.product_compliance_records c WHERE c.product_sku_id=d.sku_id AND c.organisation_id=d.org AND c.compliance_type=required.kind
 AND c.review_status IN('ACCEPTED','NOT_APPLICABLE_REVIEWED') AND (c.valid_from IS NULL OR c.valid_from<=today) AND (c.valid_until IS NULL OR c.valid_until>=today)
 AND (NOT required.kind=ANY(v.required_accepted_types) OR (c.review_status='ACCEPTED' AND nullif(btrim(c.licence_or_certificate_hash),'') IS NOT NULL)))) THEN RETURN false; END IF;
 PERFORM 1 FROM marketplace.product_media WHERE product_sku_id=d.sku_id AND organisation_id=d.org
 AND media_status='APPROVED_FOR_LISTING' AND rights_status='CLEARED' AND product_match_status='VERIFIED' AND visual_status='APPROVED' AND nullif(btrim(rights_basis),'') IS NOT NULL FOR SHARE;
 RETURN FOUND;
END $$;
-- Retail exact lot selection has no alternate-owner fallback.
CREATE FUNCTION marketplace.city_commercial_retail_offer_lot_is_current(p_lot uuid,p_scope uuid,p_min_quantity integer)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE d record;
BEGIN
 IF p_min_quantity IS NULL OR p_min_quantity NOT BETWEEN 0 AND 100 THEN RETURN false; END IF;
 SELECT b.title_lot_id lot,b.seller_of_record_id org,lot.inventory_location_id site,v.merchant_scope_id merchant,v.mode
 INTO d FROM marketplace.city_commercial_retail_offer_bindings b
 JOIN marketplace.city_commercial_offer_scopes v ON v.id=b.offer_scope_id
 JOIN marketplace.inventory_lots lot ON lot.id=b.title_lot_id
 WHERE b.offer_scope_id=p_scope AND b.title_lot_id=p_lot AND v.sale_model='FRANCHISE_RETAIL_OWNED' AND b.revoked_at IS NULL AND b.valid_until>clock_timestamp()
 AND v.revoked_at IS NULL AND lot.quantity_available>=p_min_quantity FOR SHARE OF b,v;
 IF NOT FOUND THEN RETURN false; END IF;
 RETURN marketplace.lock_city_commercial_wholesale_title_lot_current(d.lot,d.org,d.site,d.merchant,d.mode);
END $$;

CREATE OR REPLACE FUNCTION marketplace.city_commercial_lot_is_current(p_lot uuid,p_scope uuid,p_min_quantity integer DEFAULT 0) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM marketplace.city_commercial_offer_scopes WHERE id=p_scope AND sale_model='FRANCHISE_RETAIL_OWNED') THEN RETURN marketplace.city_commercial_retail_offer_lot_is_current(p_lot,p_scope,p_min_quantity); END IF;
 IF p_min_quantity IS NULL OR p_min_quantity<0 OR p_min_quantity>100 THEN RETURN false; END IF;
 PERFORM 1 FROM marketplace.city_commercial_offer_scopes scope
 JOIN marketplace.city_commercial_origin_supply_links supply ON supply.id=scope.origin_supply_link_id
 JOIN marketplace.partner_pickup_site_approvals pickup ON pickup.id=scope.pickup_approval_id
 JOIN marketplace.city_commercial_lot_evidence evidence ON evidence.lot_id=p_lot AND evidence.origin_supply_link_id=supply.id
 JOIN marketplace.inventory_lots lot ON lot.id=evidence.lot_id AND lot.organisation_id=supply.seller_organisation_id AND lot.product_sku_id=supply.product_sku_id AND lot.inventory_location_id=pickup.pickup_location_id
 JOIN marketplace.inventory_transfer_receipts receipt ON receipt.transfer_id=evidence.transfer_id AND receipt.destination_lot_id=lot.id
 JOIN marketplace.inventory_transfer_dispatches dispatch ON dispatch.transfer_id=receipt.transfer_id AND dispatch.stock_owner_id=lot.organisation_id AND dispatch.product_sku_id=lot.product_sku_id AND dispatch.destination_location_id=lot.inventory_location_id
 JOIN marketplace.fulfilment_handling_policies handling ON handling.product_sku_id=lot.product_sku_id
 JOIN marketplace.platform_roles verifier ON verifier.user_id=evidence.verified_by AND verifier.platform_role='VERIFIER' AND verifier.revoked_at IS NULL
 JOIN marketplace.platform_roles ops ON ops.user_id=evidence.approved_by AND ops.platform_role='OPERATIONS_ADMIN' AND ops.revoked_at IS NULL
 WHERE scope.id=p_scope AND scope.revoked_at IS NULL AND evidence.revoked_at IS NULL AND evidence.approved_at<=clock_timestamp()
 AND receipt.received_intact AND receipt.disposition='AVAILABLE' AND receipt.receiver_id<>dispatch.dispatcher_id AND receipt.received_at<=evidence.verified_at
 AND dispatch.quantity=lot.quantity_received AND lot.quantity_available>=p_min_quantity AND lot.quantity_available<>'NaN'::numeric AND lot.lot_status='AVAILABLE'
 AND EXISTS(SELECT 1 FROM marketplace.city_inventory_custody_authorizations grant_row JOIN marketplace.organisation_members m ON m.id=grant_row.organisation_member_id WHERE grant_row.route_id=dispatch.route_id AND grant_row.direction='DISPATCH' AND m.user_id=dispatch.dispatcher_id AND grant_row.authorized_at<=dispatch.dispatched_at AND grant_row.valid_until>dispatch.dispatched_at AND (grant_row.revoked_at IS NULL OR grant_row.revoked_at>dispatch.dispatched_at))
 AND EXISTS(SELECT 1 FROM marketplace.city_inventory_custody_authorizations grant_row JOIN marketplace.organisation_members m ON m.id=grant_row.organisation_member_id WHERE grant_row.route_id=dispatch.route_id AND grant_row.direction='RECEIVE' AND m.user_id=receipt.receiver_id AND grant_row.authorized_at<=receipt.received_at AND grant_row.valid_until>receipt.received_at AND (grant_row.revoked_at IS NULL OR grant_row.revoked_at>receipt.received_at))
 AND handling.verification_status='VERIFIED' AND (NOT handling.requires_lot_expiry OR lot.expires_on IS NOT NULL)
 AND (lot.expires_on IS NULL OR lot.expires_on>(clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::date)
 FOR SHARE OF evidence,receipt,dispatch,verifier,ops;
 RETURN FOUND;
END $$;

CREATE OR REPLACE FUNCTION marketplace.city_commercial_offer_scope_is_current(p_scope_id uuid,p_for_new_sale boolean)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE v marketplace.city_commercial_offer_scopes; v_row record; v_ok boolean; v_today date:=(clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::date;
BEGIN
 IF EXISTS(SELECT 1 FROM marketplace.city_commercial_offer_scopes WHERE id=p_scope_id AND sale_model='FRANCHISE_RETAIL_OWNED') THEN RETURN marketplace.city_commercial_retail_offer_scope_is_current(p_scope_id,p_for_new_sale); END IF;
 IF p_scope_id IS NULL OR p_for_new_sale IS NULL THEN RETURN false; END IF;
 SELECT * INTO v FROM marketplace.city_commercial_offer_scopes WHERE id=p_scope_id FOR SHARE;
 IF NOT FOUND OR v.revoked_at IS NOT NULL OR v.valid_until<=clock_timestamp() OR v.approved_at>clock_timestamp()
  OR NOT v.fulfilment_enabled OR (p_for_new_sale AND NOT v.sales_enabled)
  OR (v.mode='test')<>(current_database()~'^gramsetu_stock_test_[0-9a-f]{12}$') THEN RETURN false; END IF;
 -- Acquire the exact merchant scope before subordinate actor/safety evidence locks.
 IF to_regprocedure('marketplace.lock_commercial_merchant_scope_current(uuid,uuid,text,boolean)') IS NULL THEN RETURN false; END IF;
 SELECT organisation_id INTO v_row FROM marketplace.seller_listings WHERE id=v.listing_id;
 IF NOT FOUND THEN RETURN false; END IF;
 EXECUTE 'SELECT marketplace.lock_commercial_merchant_scope_current($1,$2,$3,$4)' INTO v_ok USING v.merchant_scope_id,v_row.organisation_id,v.mode,p_for_new_sale;
 IF v_ok IS DISTINCT FROM true THEN RETURN false; END IF;
 IF EXISTS (SELECT 1 FROM unnest(v.required_compliance_types || v.required_accepted_types) AS c(kind) WHERE c.kind IS NULL OR nullif(btrim(c.kind),'') IS NULL) THEN RETURN false; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=v.verified_by AND platform_role='VERIFIER' AND revoked_at IS NULL FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=v.approved_by AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT listing.organisation_id AS seller_id,sku.id AS sku_id,sku.category_code,sku.net_quantity,sku.quantity_unit,
        source.id AS producer_site_id,source.organisation_id AS producer_org,pickup.pickup_location_id AS location_id,pickup.pickup_partner_id AS partner_id,
        handling.requires_lot_expiry,partner.organisation_id AS partner_org,member.user_id AS counter_actor
 INTO v_row
 FROM marketplace.seller_listings listing JOIN marketplace.product_skus sku ON sku.id=listing.product_sku_id
 JOIN marketplace.organisations seller ON seller.id=listing.organisation_id
 JOIN marketplace.seller_profiles sp ON sp.organisation_id=seller.id
 JOIN marketplace.origin_claims origin ON origin.id=listing.origin_claim_id AND origin.product_sku_id=sku.id AND origin.organisation_id=seller.id
 JOIN marketplace.city_commercial_origin_supply_links supply ON supply.id=v.origin_supply_link_id AND supply.seller_organisation_id=seller.id AND supply.product_sku_id=sku.id AND supply.origin_claim_id=origin.id AND supply.producer_site_id=origin.producer_site_id
 JOIN marketplace.producer_sites source ON source.id=origin.producer_site_id AND source.organisation_id=supply.producer_organisation_id
 JOIN marketplace.fulfilment_handling_policies handling ON handling.product_sku_id=sku.id
 JOIN marketplace.partner_pickup_site_approvals pickup ON pickup.id=v.pickup_approval_id AND pickup.product_sku_id=sku.id AND pickup.seller_organisation_id=seller.id
 JOIN marketplace.partner_profiles partner ON partner.id=pickup.pickup_partner_id
 JOIN marketplace.organisations franchise ON franchise.id=partner.organisation_id
 JOIN marketplace.inventory_locations site ON site.id=pickup.pickup_location_id AND site.organisation_id=partner.organisation_id
 JOIN marketplace.fulfilment_routes route ON route.id=v.route_id AND route.inventory_location_id=site.id
 JOIN marketplace.service_areas area ON area.id=route.service_area_id AND area.partner_profile_id=partner.id
 JOIN marketplace.organisation_members member ON member.id=v.counter_member_id AND member.organisation_id=franchise.id
 WHERE listing.id=v.listing_id AND listing.published_at<=clock_timestamp() AND listing.currency='INR'
  AND (listing.listing_status='PUBLISHED' OR (NOT p_for_new_sale AND listing.listing_status='SOLD_OUT'))
  AND (NOT p_for_new_sale OR (listing.unit_price*100=v.unit_price_minor AND (listing.price_valid_from IS NULL OR listing.price_valid_from<=clock_timestamp()) AND (listing.price_valid_until IS NULL OR listing.price_valid_until>clock_timestamp())))
  AND seller.organisation_status IN ('VERIFIED','ACTIVE') AND sp.verification_status='VERIFIED'
  AND sku.product_status='ACTIVE' AND sku.net_quantity>0 AND nullif(btrim(sku.quantity_unit),'') IS NOT NULL
  AND supply.revoked_at IS NULL AND supply.approved_at<=clock_timestamp() AND supply.expires_at>clock_timestamp()
  AND origin.activity_claim=ANY(source.activity_types) AND origin.claim_status='VERIFIED' AND origin.state='Madhya Pradesh' AND source.state=origin.state AND source.site_status='VERIFIED'
  AND lower(btrim(origin.district))=lower(btrim(source.district)) AND lower(btrim(origin.village))=lower(btrim(source.village))
  AND (origin.valid_until IS NULL OR origin.valid_until>=v_today)
  AND (CASE WHEN v.category_class IN ('VILLAGE_FOOD','MP_FOOD_SPECIALTY') THEN sku.category_code='FOOD' WHEN v.category_class='MP_ART_HANDLOOM' THEN sku.category_code='ART' WHEN v.category_class='VILLAGE_NONFOOD' THEN sku.category_code<>'FOOD' ELSE true END)
  AND handling.verification_status='VERIFIED' AND handling.handling_class='AMBIENT'
  AND pickup.approval_status='VERIFIED' AND partner.partner_type='LOCAL_STORE' AND partner.capability_status='ACTIVE'
  AND franchise.id<>seller.id AND franchise.organisation_type='FRANCHISE_OPERATOR' AND franchise.organisation_status IN ('VERIFIED','ACTIVE')
  AND site.location_status='ACTIVE' AND route.route_status='VERIFIED' AND route.packaging_verified
  AND area.service_status='ACTIVE' AND area.state='Madhya Pradesh' AND area.pincode=v.pincode AND area.daily_capacity>0
  AND member.member_role='PARTNER_OPERATOR' AND member.membership_status='ACTIVE'
  AND member.user_id NOT IN (v.verified_by,v.approved_by)
 FOR SHARE OF listing,sku,seller,sp,origin,supply,source,handling,pickup,partner,franchise,site,route,area,member;
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM 1 FROM marketplace.city_commercial_origin_supply_links link JOIN marketplace.platform_roles r ON r.user_id=link.verified_by AND r.platform_role='VERIFIER' AND r.revoked_at IS NULL WHERE link.id=v.origin_supply_link_id FOR SHARE OF r;
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM 1 FROM marketplace.city_commercial_origin_supply_links link JOIN marketplace.platform_roles r ON r.user_id=link.approved_by AND r.platform_role='OPERATIONS_ADMIN' AND r.revoked_at IS NULL WHERE link.id=v.origin_supply_link_id FOR SHARE OF r;
 IF NOT FOUND THEN RETURN false; END IF;
 -- Lock existing canonical evidence before revalidation; separate current approval facts are not inferred from a discovery record.
 PERFORM 1 FROM marketplace.origin_evidence e JOIN marketplace.origin_claims o ON o.id=e.origin_claim_id JOIN marketplace.seller_listings l ON l.origin_claim_id=o.id
 WHERE l.id=v.listing_id AND e.evidence_status='ACCEPTED' AND coalesce(nullif(btrim(e.source_url),''),nullif(btrim(e.private_object_key),'')) IS NOT NULL
 AND (e.issued_on IS NULL OR e.issued_on<=v_today) AND (e.expires_on IS NULL OR e.expires_on>=v_today) FOR SHARE OF e;
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM 1 FROM marketplace.product_specifications WHERE product_sku_id=v_row.sku_id AND reviewed_status='APPROVED' FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM 1 FROM marketplace.product_compliance_records WHERE product_sku_id=v_row.sku_id AND organisation_id=v_row.seller_id FOR SHARE;
 IF NOT FOUND OR EXISTS(SELECT 1 FROM marketplace.product_compliance_records WHERE product_sku_id=v_row.sku_id AND organisation_id=v_row.seller_id AND review_status NOT IN ('ACCEPTED','NOT_APPLICABLE_REVIEWED')) THEN RETURN false; END IF;
 IF EXISTS(SELECT 1 FROM unnest(v.required_compliance_types) AS required(kind) WHERE required.kind IS NULL OR nullif(btrim(required.kind),'') IS NULL OR NOT EXISTS(
    SELECT 1 FROM marketplace.product_compliance_records c WHERE c.product_sku_id=v_row.sku_id AND c.organisation_id=v_row.seller_id AND c.compliance_type=required.kind
      AND c.review_status IN ('ACCEPTED','NOT_APPLICABLE_REVIEWED') AND (c.valid_from IS NULL OR c.valid_from<=v_today) AND (c.valid_until IS NULL OR c.valid_until>=v_today)
      AND (NOT required.kind=ANY(v.required_accepted_types) OR (c.review_status='ACCEPTED' AND nullif(btrim(c.licence_or_certificate_hash),'') IS NOT NULL)))) THEN RETURN false; END IF;
 PERFORM 1 FROM marketplace.product_media m WHERE m.product_sku_id=v_row.sku_id AND m.organisation_id=v_row.seller_id
 AND m.media_status='APPROVED_FOR_LISTING' AND m.rights_status='CLEARED' AND m.product_match_status='VERIFIED' AND m.visual_status='APPROVED' AND nullif(btrim(m.rights_basis),'') IS NOT NULL FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 IF p_for_new_sale AND NOT EXISTS(SELECT 1 FROM marketplace.inventory_lots lot WHERE lot.organisation_id=v_row.seller_id AND lot.product_sku_id=v_row.sku_id AND lot.inventory_location_id=v_row.location_id
 AND lot.lot_status='AVAILABLE' AND marketplace.city_commercial_lot_is_current(lot.id,v.id,1)) THEN RETURN false; END IF;
 -- Late-bound predecessors keep uninstalled or partial commercial migrations harmless.
 IF to_regprocedure('marketplace.lock_city_commercial_seller_current(uuid)') IS NULL OR to_regprocedure('marketplace.lock_city_commercial_franchise_current(uuid,uuid)') IS NULL OR to_regprocedure('marketplace.lock_city_commercial_producer_site_current(uuid,uuid)') IS NULL
 THEN RETURN false; END IF;
 EXECUTE 'SELECT marketplace.lock_city_commercial_seller_current($1)' INTO v_ok USING v_row.seller_id;
 IF v_ok IS DISTINCT FROM true THEN RETURN false; END IF;
 EXECUTE 'SELECT marketplace.lock_city_commercial_producer_site_current($1,$2)' INTO v_ok USING v_row.producer_org,v_row.producer_site_id;
 IF v_ok IS DISTINCT FROM true THEN RETURN false; END IF;
 EXECUTE 'SELECT marketplace.lock_city_commercial_franchise_current($1,$2)' INTO v_ok USING v_row.partner_id,v_row.location_id;
 IF v_ok IS DISTINCT FROM true THEN RETURN false; END IF;
 RETURN v_ok IS TRUE;
END $$;
-- Immutable commercial responsibility snapshot at canonical checkout; legacy
-- independent records are not rewritten. No settlement or extra payout action.
CREATE TABLE marketplace.city_commercial_retail_order_responsibilities (
 order_id uuid PRIMARY KEY REFERENCES marketplace.city_commercial_checkout_orders(order_id),
 offer_scope_id uuid NOT NULL REFERENCES marketplace.city_commercial_retail_offer_bindings(offer_scope_id),
 title_purchase_id uuid NOT NULL REFERENCES marketplace.city_commercial_wholesale_title_conversions(purchase_id),
 seller_of_record_id uuid NOT NULL REFERENCES marketplace.organisations(id),
 invoice_issuer_id uuid NOT NULL REFERENCES marketplace.organisations(id),
 merchandise_beneficiary_id uuid NOT NULL REFERENCES marketplace.organisations(id),
 refund_owner_id uuid NOT NULL REFERENCES marketplace.organisations(id),
 pickup_partner_id uuid NOT NULL REFERENCES marketplace.partner_profiles(id),
 merchant_scope_id uuid NOT NULL REFERENCES marketplace.commercial_merchant_seller_scopes(id),
 legal_responsibility_sha256 text NOT NULL CHECK(legal_responsibility_sha256~'^[a-f0-9]{64}$'),
 CHECK(seller_of_record_id=invoice_issuer_id AND seller_of_record_id=merchandise_beneficiary_id AND seller_of_record_id=refund_owner_id)
);
ALTER TABLE marketplace.city_commercial_retail_order_responsibilities ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_commercial_retail_order_responsibilities FORCE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.city_commercial_retail_order_responsibilities FROM PUBLIC,anonymous,authenticated;
CREATE TRIGGER city_commercial_retail_order_responsibilities_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.city_commercial_retail_order_responsibilities
 FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_checkout_rewrite();
CREATE FUNCTION marketplace.snapshot_city_commercial_retail_order() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE b marketplace.city_commercial_retail_offer_bindings; v marketplace.city_commercial_offer_scopes;
BEGIN
 SELECT * INTO v FROM marketplace.city_commercial_offer_scopes WHERE id=NEW.offer_scope_id;
 IF v.sale_model<>'FRANCHISE_RETAIL_OWNED' THEN RETURN NEW; END IF;
 SELECT * INTO b FROM marketplace.city_commercial_retail_offer_bindings WHERE offer_scope_id=NEW.offer_scope_id FOR SHARE;
 IF NOT FOUND OR b.seller_of_record_id<>NEW.seller_organisation_id
 OR v.merchant_scope_id<>NEW.merchant_scope_id OR v.mode<>NEW.mode
 OR NEW.reviewed_quote->>'invoice_issuer_id' IS DISTINCT FROM b.invoice_issuer_id::text
 OR NEW.reviewed_quote->>'refund_owner_id' IS DISTINCT FROM b.refund_owner_id::text
 OR NEW.reviewed_quote->>'stock_owner_id' IS DISTINCT FROM b.seller_of_record_id::text
 OR NEW.reviewed_quote->>'seller_of_record_id' IS DISTINCT FROM b.seller_of_record_id::text
 OR NOT EXISTS(SELECT 1 FROM marketplace.stock_reservations h WHERE h.id=NEW.stock_reservation_id AND h.inventory_lot_id=b.title_lot_id)
 OR NOT marketplace.city_commercial_retail_offer_scope_is_current(v.id,false) THEN
  RAISE EXCEPTION 'city_retail_order_responsibility_mismatch' USING ERRCODE='55000'; END IF;
 INSERT INTO marketplace.city_commercial_retail_order_responsibilities VALUES(NEW.order_id,v.id,b.title_purchase_id,b.seller_of_record_id,b.invoice_issuer_id,b.merchandise_beneficiary_id,b.refund_owner_id,NEW.pickup_partner_id,NEW.merchant_scope_id,b.legal_responsibility_sha256);
 RETURN NEW;
END $$;
CREATE TRIGGER city_commercial_retail_order_snapshot AFTER INSERT ON marketplace.city_commercial_checkout_orders
 FOR EACH ROW EXECUTE FUNCTION marketplace.snapshot_city_commercial_retail_order();

-- Existing generic seller member check is insufficient on a dual-role legal
-- organisation. Require exact reviewed operator for acceptance and packing;
-- independent seller path and existing 0147/0155 custody proof remain unchanged.
CREATE FUNCTION marketplace.city_commercial_retail_order_operator_allowed(p_order uuid,p_actor uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
 SELECT CASE WHEN EXISTS(SELECT 1 FROM marketplace.city_commercial_retail_order_responsibilities WHERE order_id=p_order)
 THEN EXISTS(SELECT 1 FROM marketplace.city_commercial_retail_order_responsibilities r
 JOIN marketplace.city_commercial_checkout_orders c ON c.order_id=r.order_id
 JOIN marketplace.city_commercial_retail_offer_bindings b ON b.offer_scope_id=r.offer_scope_id
 JOIN marketplace.organisation_members m ON m.id=b.seller_operator_member_id
 WHERE r.order_id=p_order AND m.user_id=p_actor AND m.membership_status='ACTIVE'
 AND marketplace.city_commercial_franchise_retail_operator_is_current(c.seller_organisation_id,c.pickup_location_id,p_actor,c.merchant_scope_id,c.mode))
 ELSE true END
$$;
CREATE FUNCTION marketplace.guard_city_commercial_retail_order_operator() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
BEGIN
 IF NOT marketplace.city_commercial_retail_order_operator_allowed(NEW.order_id,NEW.actor_user_id) THEN
  RAISE EXCEPTION 'city_retail_exact_seller_operator_required' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER city_retail_exact_acceptance_actor BEFORE INSERT ON marketplace.city_commercial_seller_acceptances
 FOR EACH ROW EXECUTE FUNCTION marketplace.guard_city_commercial_retail_order_operator();
CREATE TRIGGER city_retail_exact_pack_actor BEFORE INSERT ON marketplace.city_commercial_pickup_pack_evidence
 FOR EACH ROW EXECUTE FUNCTION marketplace.guard_city_commercial_retail_order_operator();

-- Existing seller record RLS is otherwise organisation-wide. Keep independent
-- semantics; restrict dual retailer seller-side reads to reviewed seller staff,
-- not franchise counter merely because it shares legal organisation.
CREATE FUNCTION marketplace.city_commercial_seller_order_read_allowed(p_order uuid,p_org uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
 SELECT marketplace.is_org_member(p_org) AND EXISTS(SELECT 1 FROM marketplace.orders WHERE id=p_order AND seller_organisation_id=p_org)
 AND (NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_retail_order_responsibilities WHERE order_id=p_order) OR EXISTS(SELECT 1 FROM marketplace.city_commercial_retail_order_responsibilities r JOIN marketplace.city_commercial_retail_offer_bindings b ON b.offer_scope_id=r.offer_scope_id JOIN marketplace.organisation_members m ON m.id=b.seller_operator_member_id WHERE r.order_id=p_order AND m.user_id=auth.uid() AND m.organisation_id=p_org AND m.membership_status='ACTIVE' AND m.member_role='SELLER_OPERATOR'))
$$;
ALTER POLICY orders_customer_or_seller_read ON marketplace.orders USING (
 EXISTS(SELECT 1 FROM marketplace.customer_profiles c WHERE c.id=customer_profile_id AND c.user_id=auth.uid())
 OR marketplace.city_commercial_seller_order_read_allowed(id,seller_organisation_id) OR marketplace.has_platform_role('SUPPORT'));
ALTER POLICY order_lines_customer_or_seller_read ON marketplace.order_lines USING (
 EXISTS(SELECT 1 FROM marketplace.orders o WHERE o.id=order_id AND (
 EXISTS(SELECT 1 FROM marketplace.customer_profiles c WHERE c.id=o.customer_profile_id AND c.user_id=auth.uid())
 OR marketplace.city_commercial_seller_order_read_allowed(o.id,o.seller_organisation_id))));
ALTER POLICY order_events_customer_or_seller_read ON marketplace.order_events USING (
 EXISTS(SELECT 1 FROM marketplace.orders o WHERE o.id=order_id AND (
 EXISTS(SELECT 1 FROM marketplace.customer_profiles c WHERE c.id=o.customer_profile_id AND c.user_id=auth.uid())
 OR marketplace.city_commercial_seller_order_read_allowed(o.id,o.seller_organisation_id))));
REVOKE ALL ON FUNCTION marketplace.city_commercial_retail_offer_scope_is_current(uuid,boolean),marketplace.city_commercial_retail_offer_lot_is_current(uuid,uuid,integer),
 marketplace.snapshot_city_commercial_retail_order(),marketplace.city_commercial_retail_order_operator_allowed(uuid,uuid),marketplace.guard_city_commercial_retail_order_operator(),
 marketplace.city_commercial_seller_order_read_allowed(uuid,uuid),marketplace.city_commercial_lot_is_current(uuid,uuid,integer),
 marketplace.city_commercial_offer_scope_is_current(uuid,boolean) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.city_commercial_seller_order_read_allowed(uuid,uuid) TO authenticated;
COMMIT;
