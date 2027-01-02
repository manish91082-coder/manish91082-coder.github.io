-- Real-capable, default-off City pickup offers. No provider, sale, role or stock mutation.
-- Trusted deployment provisioning must independently verify each exact scope and evidence.
BEGIN;
-- A seller does not silently become a producer: explicit reviewed supply link ties the original maker/site to the seller claim/SKU.
CREATE TABLE marketplace.city_commercial_origin_supply_links (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), seller_organisation_id uuid NOT NULL REFERENCES marketplace.organisations(id),
 producer_organisation_id uuid NOT NULL REFERENCES marketplace.organisations(id), producer_site_id uuid NOT NULL REFERENCES marketplace.producer_sites(id),
 product_sku_id uuid NOT NULL REFERENCES marketplace.product_skus(id), origin_claim_id uuid NOT NULL REFERENCES marketplace.origin_claims(id),
 agreement_sha256 text NOT NULL CHECK(agreement_sha256~'^[a-f0-9]{64}$'), evidence_sha256 text NOT NULL CHECK(evidence_sha256~'^[a-f0-9]{64}$'),
 verified_by uuid NOT NULL REFERENCES neon_auth."user"(id), approved_by uuid NOT NULL REFERENCES neon_auth."user"(id),
 verified_at timestamptz NOT NULL CHECK(isfinite(verified_at)), approved_at timestamptz NOT NULL CHECK(isfinite(approved_at)),
 expires_at timestamptz NOT NULL CHECK(isfinite(expires_at)), revoked_at timestamptz,
 CHECK(seller_organisation_id<>producer_organisation_id AND verified_by<>approved_by AND verified_at<=approved_at AND approved_at<expires_at)
);
ALTER TABLE marketplace.city_commercial_origin_supply_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_commercial_origin_supply_links FORCE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.city_commercial_origin_supply_links FROM PUBLIC,anonymous,authenticated;
CREATE FUNCTION marketplace.restrict_city_commercial_origin_supply_update() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF TG_OP<>'UPDATE' THEN RAISE EXCEPTION 'commercial_origin_supply_immutable' USING ERRCODE='55000'; END IF;
 IF (to_jsonb(OLD)-'revoked_at') IS DISTINCT FROM (to_jsonb(NEW)-'revoked_at') OR OLD.revoked_at IS NOT NULL THEN RAISE EXCEPTION 'commercial_origin_supply_immutable' USING ERRCODE='55000'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER city_commercial_origin_supply_history BEFORE UPDATE OR DELETE ON marketplace.city_commercial_origin_supply_links FOR EACH ROW EXECUTE FUNCTION marketplace.restrict_city_commercial_origin_supply_update();
CREATE TRIGGER city_commercial_origin_supply_no_truncate BEFORE TRUNCATE ON marketplace.city_commercial_origin_supply_links FOR EACH STATEMENT EXECUTE FUNCTION marketplace.restrict_city_commercial_origin_supply_update();
REVOKE ALL ON FUNCTION marketplace.restrict_city_commercial_origin_supply_update() FROM PUBLIC,anonymous,authenticated;
CREATE TABLE marketplace.city_commercial_offer_scopes (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 listing_id uuid NOT NULL REFERENCES marketplace.seller_listings(id),
 origin_supply_link_id uuid NOT NULL REFERENCES marketplace.city_commercial_origin_supply_links(id),
 pickup_approval_id uuid NOT NULL REFERENCES marketplace.partner_pickup_site_approvals(id),
 route_id uuid NOT NULL REFERENCES marketplace.fulfilment_routes(id),
 merchant_scope_id uuid NOT NULL REFERENCES marketplace.commercial_merchant_seller_scopes(id),
 counter_member_id uuid NOT NULL REFERENCES marketplace.organisation_members(id),
 sale_model text NOT NULL DEFAULT 'INDEPENDENT_SELLER_ONLINE' CHECK(sale_model='INDEPENDENT_SELLER_ONLINE'),
 mode text NOT NULL CHECK(mode IN ('test','live')),
 revision bigint NOT NULL CHECK(revision>0),
 category_class text NOT NULL CHECK(category_class IN ('VILLAGE_NONFOOD','VILLAGE_FOOD','MP_FOOD_SPECIALTY','MP_ART_HANDLOOM','VILLAGE_COW_BASED')),
 pincode text NOT NULL CHECK(pincode~'^[1-9][0-9]{5}$'),
 terms_sha256 text NOT NULL CHECK(terms_sha256~'^[a-f0-9]{64}$'),
 approval_evidence_sha256 text NOT NULL CHECK(approval_evidence_sha256~'^[a-f0-9]{64}$'),
 required_compliance_types text[] NOT NULL CHECK(cardinality(required_compliance_types) BETWEEN 1 AND 30),
 required_accepted_types text[] NOT NULL CHECK(cardinality(required_accepted_types) BETWEEN 0 AND 30 AND required_accepted_types <@ required_compliance_types),
 unit_price_minor bigint NOT NULL CHECK(unit_price_minor BETWEEN 1 AND 999999999999),
 tax_per_unit_minor bigint NOT NULL CHECK(tax_per_unit_minor BETWEEN 0 AND 999999999999),
 pickup_fee_minor bigint NOT NULL CHECK(pickup_fee_minor BETWEEN 0 AND 999999999999),
 max_quantity integer NOT NULL CHECK(max_quantity BETWEEN 1 AND 100),
 verified_by uuid NOT NULL REFERENCES neon_auth."user"(id),
 approved_by uuid NOT NULL REFERENCES neon_auth."user"(id),
 verified_at timestamptz NOT NULL CHECK(isfinite(verified_at)),
 approved_at timestamptz NOT NULL CHECK(isfinite(approved_at)),
 valid_until timestamptz NOT NULL CHECK(isfinite(valid_until)),
 sales_enabled boolean NOT NULL DEFAULT false,
 fulfilment_enabled boolean NOT NULL DEFAULT false,
 revoked_at timestamptz,
 CHECK(verified_by<>approved_by AND verified_at<=approved_at AND approved_at<valid_until),
 CHECK(NOT sales_enabled OR fulfilment_enabled),
 CHECK(category_class NOT IN ('VILLAGE_FOOD','MP_FOOD_SPECIALTY') OR cardinality(required_accepted_types)>0),
 UNIQUE(listing_id,pickup_approval_id,route_id,mode,revision)
);
ALTER TABLE marketplace.city_commercial_offer_scopes ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_commercial_offer_scopes FORCE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.city_commercial_offer_scopes FROM PUBLIC,anonymous,authenticated;
CREATE FUNCTION marketplace.restrict_city_commercial_offer_scope_update() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,marketplace AS $$
BEGIN
 IF TG_OP<>'UPDATE' THEN RAISE EXCEPTION 'commercial_offer_history_immutable' USING ERRCODE='55000'; END IF;
 IF (to_jsonb(OLD)-ARRAY['sales_enabled','fulfilment_enabled','revoked_at']) IS DISTINCT FROM (to_jsonb(NEW)-ARRAY['sales_enabled','fulfilment_enabled','revoked_at'])
 OR (OLD.revoked_at IS NOT NULL AND NEW IS DISTINCT FROM OLD)
 OR (NEW.revoked_at IS NOT NULL AND (NEW.sales_enabled OR NEW.fulfilment_enabled)) THEN
  RAISE EXCEPTION 'commercial_offer_history_immutable' USING ERRCODE='55000';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER city_commercial_offer_scope_history BEFORE UPDATE OR DELETE ON marketplace.city_commercial_offer_scopes
 FOR EACH ROW EXECUTE FUNCTION marketplace.restrict_city_commercial_offer_scope_update();
CREATE TRIGGER city_commercial_offer_scope_no_truncate BEFORE TRUNCATE ON marketplace.city_commercial_offer_scopes
 FOR EACH STATEMENT EXECUTE FUNCTION marketplace.restrict_city_commercial_offer_scope_update();

-- Exact reviewed receipt evidence for the destination lot. Initial operational City route requires canonical
-- intact custody from an independently authorized dispatch/receive; a naked manually inserted stock row is not orderable.
CREATE TABLE marketplace.city_commercial_lot_evidence (
 lot_id uuid PRIMARY KEY REFERENCES marketplace.inventory_lots(id),
 origin_supply_link_id uuid NOT NULL REFERENCES marketplace.city_commercial_origin_supply_links(id),
 transfer_id uuid NOT NULL UNIQUE REFERENCES marketplace.inventory_transfer_receipts(transfer_id),
 inspection_evidence_sha256 text NOT NULL CHECK(inspection_evidence_sha256~'^[a-f0-9]{64}$'),
 verified_by uuid NOT NULL REFERENCES neon_auth."user"(id), approved_by uuid NOT NULL REFERENCES neon_auth."user"(id),
 verified_at timestamptz NOT NULL CHECK(isfinite(verified_at)), approved_at timestamptz NOT NULL CHECK(isfinite(approved_at)), revoked_at timestamptz,
 CHECK(verified_by<>approved_by AND verified_at<=approved_at)
);
ALTER TABLE marketplace.city_commercial_lot_evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_commercial_lot_evidence FORCE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.city_commercial_lot_evidence FROM PUBLIC,anonymous,authenticated;
CREATE TRIGGER city_commercial_lot_evidence_history BEFORE UPDATE OR DELETE ON marketplace.city_commercial_lot_evidence FOR EACH ROW EXECUTE FUNCTION marketplace.restrict_city_commercial_origin_supply_update();
CREATE TRIGGER city_commercial_lot_evidence_no_truncate BEFORE TRUNCATE ON marketplace.city_commercial_lot_evidence FOR EACH STATEMENT EXECUTE FUNCTION marketplace.restrict_city_commercial_origin_supply_update();
CREATE FUNCTION marketplace.city_commercial_lot_is_current(p_lot uuid,p_scope uuid,p_min_quantity integer DEFAULT 0) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
BEGIN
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
REVOKE ALL ON FUNCTION marketplace.city_commercial_lot_is_current(uuid,uuid,integer) FROM PUBLIC,anonymous,authenticated;

-- Explicit immutable scope and current canonical evidence. For new offers, check stock and current price;
-- for already held orders, recheck safety/scope but do not require an additional sellable unit or change their reviewed price.
-- A missing actor/merchant predecessor is a hard denial, never a synthetic bypass.
CREATE FUNCTION marketplace.city_commercial_offer_scope_is_current(p_scope_id uuid,p_for_new_sale boolean)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE v marketplace.city_commercial_offer_scopes; v_row record; v_ok boolean; v_today date:=(clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::date;
BEGIN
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
REVOKE ALL ON FUNCTION marketplace.restrict_city_commercial_offer_scope_update(),marketplace.city_commercial_offer_scope_is_current(uuid,boolean) FROM PUBLIC,anonymous,authenticated;
-- Public guest results are limited to explicit PIN, scoped verified live/test mode and stock;
-- only public product/seller names, pack, approved price and counter details. Private evidence never leaves DB.
CREATE FUNCTION marketplace.list_city_commercial_pickup_offers(p_pin text,p_limit integer DEFAULT 12)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE entry record; rows jsonb:='[]'::jsonb;
BEGIN
 IF p_pin IS NULL OR p_pin!~'^[1-9][0-9]{5}$' OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 20 THEN RAISE EXCEPTION 'commercial_offer_pin_limit_required' USING ERRCODE='22023'; END IF;
 FOR entry IN SELECT sc.id,sc.revision,sc.sale_model,sc.category_class,sc.unit_price_minor,sc.tax_per_unit_minor,sc.pickup_fee_minor,sc.max_quantity,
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
REVOKE ALL ON FUNCTION marketplace.list_city_commercial_pickup_offers(text,integer) FROM PUBLIC,anonymous,authenticated;
-- Keep RPC explicitly permissioned; default-empty roster ensures no orderable launch until exact trusted scopes enabled.
GRANT EXECUTE ON FUNCTION marketplace.list_city_commercial_pickup_offers(text,integer) TO anonymous,authenticated;
COMMIT;
