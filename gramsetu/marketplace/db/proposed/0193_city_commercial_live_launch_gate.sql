-- Canonical database launch authority for LIVE online City pickup. Default
-- empty. Host deployment protection is not authorization for direct Data API
-- calls; revocation MUST revoke this record as well. No new live activation.
BEGIN;
DO $$ BEGIN
 IF to_regprocedure('marketplace.lock_city_commercial_public_offer_disclosure(uuid)') IS NULL THEN RAISE EXCEPTION 'live_launch_requires_0192_public_disclosure'; END IF;
END $$;
CREATE TABLE marketplace.city_commercial_live_launch_releases(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), mode text NOT NULL DEFAULT 'live' CHECK(mode='live'), service text NOT NULL DEFAULT 'PICKUP' CHECK(service='PICKUP'), payment_method text NOT NULL DEFAULT 'ONLINE' CHECK(payment_method='ONLINE'),
 source_sha text NOT NULL CHECK(source_sha~'^[0-9a-f]{40}$'), deployment_provider text NOT NULL CHECK(deployment_provider IN('VERCEL','CLOUDFLARE_WORKERS')), deployment_id text NOT NULL CHECK(length(deployment_id)<=128), hostname text NOT NULL CHECK(hostname~'^[a-z0-9]([a-z0-9.-]{0,250}[a-z0-9])?$' AND hostname LIKE '%.%' AND hostname NOT LIKE '%..%'),
 backend_binding_sha256 text NOT NULL CHECK(backend_binding_sha256~'^[0-9a-f]{64}$'), database_name text NOT NULL CHECK(database_name~'^[A-Za-z0-9_-]{1,63}$'), neon_project_id text NOT NULL CHECK(neon_project_id~'^[a-z0-9_-]{3,128}$'), neon_branch_id text NOT NULL CHECK(neon_branch_id~'^br-[a-z0-9_-]{3,128}$'),
 provider_account_id text NOT NULL CHECK(provider_account_id~'^acc_[A-Za-z0-9]{1,100}$'), merchant_account_id uuid NOT NULL REFERENCES marketplace.commercial_merchant_accounts(id), evidence_sha256 text NOT NULL CHECK(evidence_sha256~'^[0-9a-f]{64}$'), scope_evidence_sha256 text NOT NULL CHECK(scope_evidence_sha256~'^[0-9a-f]{64}$'), technical_review_sha256 text NOT NULL CHECK(technical_review_sha256~'^[0-9a-f]{64}$'), operations_review_sha256 text NOT NULL CHECK(operations_review_sha256~'^[0-9a-f]{64}$'),
 private_release_evidence_reference uuid NOT NULL UNIQUE, technical_reviewer_id uuid NOT NULL REFERENCES neon_auth."user"(id), operations_approver_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 approved_at timestamptz NOT NULL CHECK(isfinite(approved_at)), valid_until timestamptz NOT NULL CHECK(isfinite(valid_until)), activated_at timestamptz, revoked_at timestamptz,
 max_orders integer NOT NULL CHECK(max_orders BETWEEN 1 AND 1000), max_total_minor bigint NOT NULL CHECK(max_total_minor BETWEEN 100 AND 999999999999),
 CHECK((deployment_provider='VERCEL' AND deployment_id~'^dpl_[A-Za-z0-9]{1,120}$') OR (deployment_provider='CLOUDFLARE_WORKERS' AND deployment_id~'^cfw_[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$')), CHECK(technical_reviewer_id<>operations_approver_id AND approved_at<valid_until),CHECK(activated_at IS NULL OR (isfinite(activated_at) AND activated_at>=approved_at AND activated_at<valid_until)),CHECK(revoked_at IS NULL OR (isfinite(revoked_at) AND revoked_at>=approved_at)),UNIQUE(deployment_id), UNIQUE(source_sha,hostname,backend_binding_sha256)
);
CREATE UNIQUE INDEX one_unrevoked_active_live_city_release ON marketplace.city_commercial_live_launch_releases((true)) WHERE activated_at IS NOT NULL AND revoked_at IS NULL;
CREATE TABLE marketplace.city_commercial_live_launch_offer_scopes(
 release_id uuid NOT NULL REFERENCES marketplace.city_commercial_live_launch_releases(id), offer_scope_id uuid NOT NULL REFERENCES marketplace.city_commercial_offer_scopes(id),
 seller_organisation_id uuid NOT NULL REFERENCES marketplace.organisations(id), merchant_scope_id uuid NOT NULL REFERENCES marketplace.commercial_merchant_seller_scopes(id), pickup_approval_id uuid NOT NULL REFERENCES marketplace.partner_pickup_site_approvals(id),
 pincode text NOT NULL CHECK(pincode~'^[1-9][0-9]{5}$'), category_class text NOT NULL CHECK(category_class IN('VILLAGE_NONFOOD','MP_ART_HANDLOOM')),
 max_quantity integer NOT NULL CHECK(max_quantity BETWEEN 1 AND 100), max_orders integer NOT NULL CHECK(max_orders BETWEEN 1 AND 1000), daily_limit integer NOT NULL CHECK(daily_limit BETWEEN 1 AND 1000 AND daily_limit<=max_orders), max_order_amount_minor bigint NOT NULL CHECK(max_order_amount_minor BETWEEN 100 AND 999999999999),
 scope_evidence_sha256 text NOT NULL CHECK(scope_evidence_sha256~'^[0-9a-f]{64}$'), recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(), PRIMARY KEY(release_id,offer_scope_id)
);
CREATE TABLE marketplace.city_commercial_live_launch_orders(
 order_id uuid PRIMARY KEY REFERENCES marketplace.city_commercial_checkout_orders(order_id), release_id uuid NOT NULL REFERENCES marketplace.city_commercial_live_launch_releases(id), offer_scope_id uuid NOT NULL, quantity integer NOT NULL CHECK(quantity BETWEEN 1 AND 100), amount_minor bigint NOT NULL CHECK(amount_minor>0), bound_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(release_id,offer_scope_id) REFERENCES marketplace.city_commercial_live_launch_offer_scopes(release_id,offer_scope_id)
);
CREATE INDEX city_commercial_live_launch_order_scope_idx ON marketplace.city_commercial_live_launch_orders(release_id,offer_scope_id);
DO $$ DECLARE t text;BEGIN FOREACH t IN ARRAY ARRAY['city_commercial_live_launch_releases','city_commercial_live_launch_offer_scopes','city_commercial_live_launch_orders'] LOOP
 EXECUTE format('ALTER TABLE marketplace.%I ENABLE ROW LEVEL SECURITY',t);EXECUTE format('REVOKE ALL ON TABLE marketplace.%I FROM PUBLIC,anonymous,authenticated',t);
 IF t<>'city_commercial_live_launch_releases' THEN EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.%I FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite()',t||'_immutable',t); END IF;
 END LOOP;END $$;
-- Metadata validation is distinct from runtime authority. This is private,
-- never a client bypass or a production entitlement on a test database.
CREATE FUNCTION marketplace.city_commercial_live_launch_metadata_current(p_release uuid) RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE r marketplace.city_commercial_live_launch_releases;
BEGIN
 SELECT * INTO r FROM marketplace.city_commercial_live_launch_releases WHERE id=p_release FOR SHARE;
 IF NOT FOUND OR r.activated_at IS NULL OR r.revoked_at IS NOT NULL OR r.approved_at>clock_timestamp() OR r.activated_at>clock_timestamp() OR r.valid_until<=clock_timestamp() THEN RETURN false; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=r.technical_reviewer_id AND platform_role='SUPER_ADMIN' AND revoked_at IS NULL AND granted_at<=r.approved_at FOR SHARE; IF NOT FOUND THEN RETURN false; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=r.operations_approver_id AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL AND granted_at<=r.approved_at FOR SHARE; IF NOT FOUND THEN RETURN false; END IF;
 IF NOT EXISTS(SELECT 1 FROM marketplace.commercial_merchant_accounts a WHERE a.id=r.merchant_account_id AND a.mode='live' AND a.provider='RAZORPAY' AND a.provider_account_id=r.provider_account_id AND a.verification_enabled AND a.revoked_at IS NULL AND marketplace.commercial_merchant_account_is_current(a.id,'live',false)) THEN RETURN false; END IF;
 RETURN true;
END $$;
CREATE FUNCTION marketplace.guard_city_commercial_live_launch_release() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
BEGIN
 IF TG_OP='DELETE' OR (TG_OP='UPDATE' AND ((to_jsonb(NEW)-ARRAY['activated_at','revoked_at']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['activated_at','revoked_at']) OR (OLD.activated_at IS NOT NULL AND NEW.activated_at IS DISTINCT FROM OLD.activated_at) OR (OLD.revoked_at IS NOT NULL AND NEW IS DISTINCT FROM OLD))) THEN RAISE EXCEPTION 'live_launch_release_immutable' USING ERRCODE='55000'; END IF;
 IF NEW.activated_at IS NOT NULL AND (current_database()~'^gramsetu_stock_test_[0-9a-f]{12}$' OR NEW.database_name<>current_database()) THEN RAISE EXCEPTION 'live_launch_runtime_binding_required' USING ERRCODE='42501'; END IF;
 IF NEW.activated_at IS NOT NULL AND NEW.revoked_at IS NULL AND (TG_OP='INSERT' OR OLD.activated_at IS NULL) THEN
 IF NEW.valid_until<=clock_timestamp() OR NEW.activated_at>clock_timestamp() OR NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_live_launch_offer_scopes WHERE release_id=NEW.id) THEN RAISE EXCEPTION 'live_launch_independent_scope_required' USING ERRCODE='55000'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER live_launch_release_history BEFORE INSERT OR UPDATE OR DELETE ON marketplace.city_commercial_live_launch_releases FOR EACH ROW EXECUTE FUNCTION marketplace.guard_city_commercial_live_launch_release();
CREATE TRIGGER live_launch_release_no_truncate BEFORE TRUNCATE ON marketplace.city_commercial_live_launch_releases FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();
CREATE FUNCTION marketplace.guard_city_commercial_live_launch_scope() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE r marketplace.city_commercial_live_launch_releases; s marketplace.city_commercial_offer_scopes; seller uuid; counter_org uuid;
BEGIN
 SELECT * INTO r FROM marketplace.city_commercial_live_launch_releases WHERE id=NEW.release_id FOR UPDATE;
 SELECT * INTO s FROM marketplace.city_commercial_offer_scopes WHERE id=NEW.offer_scope_id FOR SHARE;
 SELECT organisation_id INTO seller FROM marketplace.seller_listings WHERE id=s.listing_id FOR SHARE;
 SELECT organisation_id INTO counter_org FROM marketplace.organisation_members WHERE id=s.counter_member_id FOR SHARE;
 IF r.id IS NULL OR r.activated_at IS NOT NULL OR r.revoked_at IS NOT NULL OR s.id IS NULL OR s.mode<>'live' OR (NEW.seller_organisation_id,NEW.merchant_scope_id,NEW.pickup_approval_id,NEW.pincode,NEW.category_class) IS DISTINCT FROM (seller,s.merchant_scope_id,s.pickup_approval_id,s.pincode,s.category_class) OR NEW.max_quantity>s.max_quantity OR NEW.max_orders>r.max_orders OR NEW.max_order_amount_minor>r.max_total_minor OR EXISTS(SELECT 1 FROM marketplace.city_commercial_live_launch_offer_scopes b WHERE b.release_id=NEW.release_id AND b.pincode=NEW.pincode AND b.category_class=NEW.category_class AND b.daily_limit<>NEW.daily_limit) OR NOT EXISTS(SELECT 1 FROM marketplace.commercial_merchant_seller_scopes m WHERE m.id=s.merchant_scope_id AND m.seller_organisation_id=seller AND m.merchant_account_id=r.merchant_account_id) OR EXISTS(SELECT 1 FROM marketplace.organisation_members WHERE organisation_id IN(seller,counter_org) AND user_id IN(r.technical_reviewer_id,r.operations_approver_id) AND membership_status='ACTIVE') THEN RAISE EXCEPTION 'live_launch_exact_scope_required' USING ERRCODE='55000'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER live_launch_scope_insert_guard BEFORE INSERT ON marketplace.city_commercial_live_launch_offer_scopes FOR EACH ROW EXECUTE FUNCTION marketplace.guard_city_commercial_live_launch_scope();
-- Current exact DB authority for new and existing operations. Count/amount
-- ceilings apply to NEW orders only; old held order remains bound to release.
CREATE FUNCTION marketplace.city_commercial_live_launch_scope_current(p_scope uuid,p_new boolean,p_quantity integer DEFAULT NULL,p_amount bigint DEFAULT NULL) RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE r marketplace.city_commercial_live_launch_releases; b marketplace.city_commercial_live_launch_offer_scopes; s marketplace.city_commercial_offer_scopes; seller uuid; counter_org uuid; cnt bigint; total numeric;
BEGIN
 IF current_database()~'^gramsetu_stock_test_[0-9a-f]{12}$' OR p_scope IS NULL OR p_new IS NULL THEN RETURN false; END IF;
 SELECT * INTO r FROM marketplace.city_commercial_live_launch_releases WHERE activated_at IS NOT NULL AND revoked_at IS NULL FOR SHARE;
 IF NOT FOUND OR r.database_name<>current_database() OR NOT marketplace.city_commercial_live_launch_metadata_current(r.id) THEN RETURN false; END IF;
 SELECT * INTO b FROM marketplace.city_commercial_live_launch_offer_scopes WHERE release_id=r.id AND offer_scope_id=p_scope FOR SHARE;
 SELECT * INTO s FROM marketplace.city_commercial_offer_scopes WHERE id=p_scope FOR SHARE;
 SELECT organisation_id INTO seller FROM marketplace.seller_listings WHERE id=s.listing_id FOR SHARE;
 SELECT organisation_id INTO counter_org FROM marketplace.organisation_members WHERE id=s.counter_member_id FOR SHARE;
 IF b.release_id IS NULL OR s.id IS NULL OR s.mode<>'live' OR s.revoked_at IS NOT NULL OR s.valid_until<=clock_timestamp() OR NOT s.fulfilment_enabled OR (p_new AND NOT s.sales_enabled) OR (b.seller_organisation_id,b.merchant_scope_id,b.pickup_approval_id,b.pincode,b.category_class) IS DISTINCT FROM(seller,s.merchant_scope_id,s.pickup_approval_id,s.pincode,s.category_class) OR NOT marketplace.lock_commercial_merchant_scope_current(b.merchant_scope_id,seller,'live',p_new) OR NOT EXISTS(SELECT 1 FROM marketplace.commercial_merchant_seller_scopes m WHERE m.id=b.merchant_scope_id AND m.merchant_account_id=r.merchant_account_id) OR EXISTS(SELECT 1 FROM marketplace.organisation_members WHERE organisation_id IN(seller,counter_org) AND user_id IN(r.technical_reviewer_id,r.operations_approver_id) AND membership_status='ACTIVE') THEN RETURN false; END IF;
 IF p_new THEN
 IF p_quantity IS NOT NULL AND (p_quantity<1 OR p_quantity>b.max_quantity) THEN RETURN false; END IF;
 IF p_amount IS NOT NULL AND (p_amount<100 OR p_amount>b.max_order_amount_minor) THEN RETURN false; END IF;
 SELECT count(*),coalesce(sum(amount_minor),0) INTO cnt,total FROM marketplace.city_commercial_live_launch_orders WHERE release_id=r.id;
 IF cnt>=r.max_orders OR total>=r.max_total_minor OR (p_amount IS NOT NULL AND total+p_amount>r.max_total_minor) THEN RETURN false; END IF;
 IF (SELECT count(*) FROM marketplace.city_commercial_live_launch_orders WHERE release_id=r.id AND offer_scope_id=p_scope)>=b.max_orders OR (SELECT count(*) FROM marketplace.city_commercial_live_launch_orders lo JOIN marketplace.city_commercial_live_launch_offer_scopes bs ON bs.release_id=lo.release_id AND bs.offer_scope_id=lo.offer_scope_id WHERE lo.release_id=r.id AND bs.pincode=b.pincode AND bs.category_class=b.category_class AND (lo.bound_at AT TIME ZONE 'Asia/Kolkata')::date=(clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::date)>=b.daily_limit THEN RETURN false; END IF;
 END IF;
 RETURN true;
END $$;
CREATE FUNCTION marketplace.city_commercial_live_launch_order_current(p_order uuid) RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE a marketplace.city_commercial_live_launch_orders; c marketplace.city_commercial_checkout_orders;
BEGIN
 SELECT * INTO c FROM marketplace.city_commercial_checkout_orders WHERE order_id=p_order FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 IF c.mode='test' THEN RETURN current_database()~'^gramsetu_stock_test_[0-9a-f]{12}$'; END IF;
 SELECT * INTO a FROM marketplace.city_commercial_live_launch_orders WHERE order_id=p_order FOR SHARE;
 IF NOT FOUND OR (a.offer_scope_id,a.quantity,a.amount_minor) IS DISTINCT FROM(c.offer_scope_id,c.quantity,c.amount_minor) OR NOT marketplace.city_commercial_live_launch_scope_current(c.offer_scope_id,false,NULL,NULL) THEN RETURN false; END IF;
 RETURN EXISTS(SELECT 1 FROM marketplace.city_commercial_live_launch_releases WHERE id=a.release_id AND activated_at IS NOT NULL AND revoked_at IS NULL AND valid_until>clock_timestamp() AND database_name=current_database());
END $$;
CREATE FUNCTION marketplace.bind_city_commercial_live_launch_order() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE r marketplace.city_commercial_live_launch_releases;
BEGIN
 IF NEW.mode<>'live' THEN RETURN NEW; END IF;
 -- Lock global launch first for cap admission; whole transaction rolls back
 -- canonical order/stock on denial, never double consume cap.
 SELECT * INTO r FROM marketplace.city_commercial_live_launch_releases WHERE activated_at IS NOT NULL AND revoked_at IS NULL FOR UPDATE;
 IF NOT FOUND OR NOT marketplace.city_commercial_live_launch_scope_current(NEW.offer_scope_id,true,NEW.quantity,NEW.amount_minor) THEN RAISE EXCEPTION 'live_launch_exact_checkout_required' USING ERRCODE='55000'; END IF;
 INSERT INTO marketplace.city_commercial_live_launch_orders(order_id,release_id,offer_scope_id,quantity,amount_minor) VALUES(NEW.order_id,r.id,NEW.offer_scope_id,NEW.quantity,NEW.amount_minor);
 RETURN NEW;
END $$;
CREATE TRIGGER city_commercial_live_launch_order_binding AFTER INSERT ON marketplace.city_commercial_checkout_orders FOR EACH ROW EXECUTE FUNCTION marketplace.bind_city_commercial_live_launch_order();
-- Exact existing canonical predicates below, with narrowly added live gate.

CREATE OR REPLACE FUNCTION marketplace.city_commercial_offer_scope_is_current(p_scope_id uuid,p_for_new_sale boolean)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE v marketplace.city_commercial_offer_scopes; v_row record; v_ok boolean; v_today date:=(clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::date;
BEGIN
 IF p_scope_id IS NULL OR p_for_new_sale IS NULL THEN RETURN false; END IF;
 IF EXISTS(SELECT 1 FROM marketplace.city_commercial_offer_scopes WHERE id=p_scope_id AND mode='live') AND NOT marketplace.city_commercial_live_launch_scope_current(p_scope_id,p_for_new_sale,NULL,NULL) THEN RETURN false; END IF;
 IF EXISTS(SELECT 1 FROM marketplace.city_commercial_offer_scopes WHERE id=p_scope_id AND sale_model='FRANCHISE_RETAIL_OWNED') THEN
  IF NOT marketplace.city_commercial_retail_offer_scope_is_current(p_scope_id,p_for_new_sale) THEN RETURN false; END IF;
  RETURN NOT p_for_new_sale OR current_database()~'^gramsetu_stock_test_[0-9a-f]{12}$' OR marketplace.lock_city_commercial_public_offer_disclosure(p_scope_id) IS NOT NULL;
 END IF;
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
 RETURN v_ok IS TRUE AND (NOT p_for_new_sale OR v.mode='test' OR marketplace.lock_city_commercial_public_offer_disclosure(v.id) IS NOT NULL);
END $$;
CREATE OR REPLACE FUNCTION marketplace.city_commercial_retail_offer_scope_is_current(p_scope uuid,p_for_new_sale boolean)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE v marketplace.city_commercial_offer_scopes; b marketplace.city_commercial_retail_offer_bindings; d record;
 today date:=(clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::date;
BEGIN
 IF EXISTS(SELECT 1 FROM marketplace.city_commercial_offer_scopes WHERE id=p_scope AND mode='live') AND (NOT marketplace.city_commercial_live_launch_scope_current(p_scope,p_for_new_sale,NULL,NULL) OR (p_for_new_sale AND marketplace.lock_city_commercial_public_offer_disclosure(p_scope) IS NULL)) THEN RETURN false; END IF;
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

CREATE OR REPLACE FUNCTION marketplace.city_commercial_pickup_quote(p_scope uuid,p_slot uuid,p_quantity integer) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE s marketplace.city_commercial_offer_scopes; q jsonb; v_total numeric;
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
 RETURN q;
END $$;

CREATE OR REPLACE FUNCTION marketplace.city_commercial_checkout_is_current(p_order_id uuid) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE o marketplace.orders; c marketplace.city_commercial_checkout_orders; s marketplace.city_commercial_offer_scopes;
BEGIN
 SELECT * INTO o FROM marketplace.orders WHERE id=p_order_id FOR UPDATE;
 IF NOT FOUND OR o.order_status NOT IN ('ORDER_CREATED','SELLER_ACCEPTED','PAYMENT_PENDING','PACKED') THEN RETURN false; END IF;
 SELECT * INTO c FROM marketplace.city_commercial_checkout_orders WHERE order_id=o.id FOR SHARE;
 IF NOT FOUND OR c.eligible_until<=clock_timestamp() OR c.customer_profile_id<>o.customer_profile_id OR c.seller_organisation_id<>o.seller_organisation_id OR c.amount_minor<>o.grand_total*100 OR o.currency<>'INR'
 OR c.mode IS DISTINCT FROM (CASE WHEN current_database()~'^gramsetu_stock_test_[0-9a-f]{12}$' THEN 'test' ELSE 'live' END) THEN RETURN false; END IF;
 IF c.mode='live' AND NOT marketplace.city_commercial_live_launch_order_current(p_order_id) THEN RETURN false; END IF;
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

CREATE OR REPLACE FUNCTION marketplace.city_commercial_order_payment_eligible(p_order_id uuid) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE c marketplace.city_commercial_checkout_orders;
BEGIN
 IF NOT marketplace.city_commercial_order_fulfilment_eligible(p_order_id) OR NOT EXISTS(SELECT 1 FROM marketplace.orders WHERE id=p_order_id AND order_status='SELLER_ACCEPTED') THEN RETURN false; END IF;
 SELECT * INTO c FROM marketplace.city_commercial_checkout_orders WHERE order_id=p_order_id;
 IF c.mode='live' AND (NOT marketplace.city_commercial_live_launch_order_current(p_order_id) OR marketplace.lock_city_commercial_public_offer_disclosure(c.offer_scope_id) IS NULL) THEN RETURN false; END IF;
 IF NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_offer_scopes s JOIN marketplace.seller_listings l ON l.id=s.listing_id WHERE s.id=c.offer_scope_id AND s.sales_enabled AND l.unit_price*100=s.unit_price_minor AND l.listing_status IN ('PUBLISHED','SOLD_OUT') AND (l.price_valid_from IS NULL OR l.price_valid_from<=clock_timestamp()) AND (l.price_valid_until IS NULL OR l.price_valid_until>clock_timestamp())) THEN RETURN false; END IF;
 RETURN marketplace.lock_commercial_merchant_scope_current(c.merchant_scope_id,c.seller_organisation_id,c.mode,true);
END $$;
CREATE OR REPLACE FUNCTION marketplace.commercial_gateway_authorize(p_provider_account_id text,p_mode text,p_operation text)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,marketplace
AS $$
DECLARE a marketplace.commercial_merchant_accounts; v_current boolean; v_launch boolean:=false;
BEGIN
 IF p_operation NOT IN('START','VERIFY') THEN RAISE EXCEPTION 'commercial_invalid_operation'; END IF;
 SELECT * INTO a FROM marketplace.commercial_merchant_accounts WHERE provider='RAZORPAY'
  AND mode=p_mode AND provider_account_id=p_provider_account_id;
 v_current:=FOUND AND marketplace.commercial_merchant_account_is_current(a.id,p_mode,p_operation='START')
  AND to_regclass('marketplace.city_commercial_checkout_orders') IS NOT NULL
  AND to_regprocedure('marketplace.city_commercial_order_payment_eligible(uuid)') IS NOT NULL
  AND to_regprocedure('marketplace.city_commercial_order_fulfilment_eligible(uuid)') IS NOT NULL;
 IF p_mode='live' THEN v_launch:=EXISTS(SELECT 1 FROM marketplace.city_commercial_live_launch_releases r JOIN marketplace.city_commercial_live_launch_offer_scopes b ON b.release_id=r.id WHERE r.provider_account_id=p_provider_account_id AND r.activated_at IS NOT NULL AND r.revoked_at IS NULL AND marketplace.city_commercial_live_launch_scope_current(b.offer_scope_id,true,NULL,NULL) AND marketplace.lock_city_commercial_public_offer_disclosure(b.offer_scope_id) IS NOT NULL); IF p_operation='START' THEN v_current:=COALESCE(v_current,false) AND v_launch; END IF; END IF;
 RETURN jsonb_build_object('allowed',COALESCE(v_current,false),'provider','RAZORPAY','mode',p_mode,'accountId',p_provider_account_id,
  'durable',true,'canonicalLedger',true,'merchantVerified',COALESCE(v_current,false),
  'salesEnabled',COALESCE(a.sales_enabled AND v_current AND (p_mode<>'live' OR v_launch),false),'liveLaunchApproved',COALESCE(p_mode='live' AND a.sales_enabled AND v_current AND v_launch,false),
  'liveVerificationApproved',COALESCE(p_mode='live' AND a.verification_enabled AND v_current,false));
END $$;
-- Private exact release evidence for independent host binder. No browser role,
-- login membership or credential provisioned. A missing/expired/revoked gate
-- is explicitly current=false, never inferred from HTTP reachability.
CREATE FUNCTION marketplace.city_commercial_live_launch_gate_evidence(p_release uuid) RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE r marketplace.city_commercial_live_launch_releases; current_scope boolean:=false; scope_rows jsonb; scope_count integer; count_orders bigint; total numeric;
BEGIN
 SELECT * INTO r FROM marketplace.city_commercial_live_launch_releases WHERE id=p_release FOR SHARE;
 IF NOT FOUND THEN RETURN jsonb_build_object('release_id',p_release,'current',false,'status','RELEASE_ABSENT'); END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('offer_scope_id',b.offer_scope_id,'seller_organisation_id',b.seller_organisation_id,'merchant_scope_id',b.merchant_scope_id,'pickup_approval_id',b.pickup_approval_id,'pincode',b.pincode,'category_class',b.category_class,'max_quantity',b.max_quantity,'max_orders',b.max_orders,'daily_limit',b.daily_limit,'max_order_amount_minor',b.max_order_amount_minor,'scope_evidence_sha256',b.scope_evidence_sha256) ORDER BY b.offer_scope_id),'[]'::jsonb),count(*) INTO scope_rows,scope_count FROM marketplace.city_commercial_live_launch_offer_scopes b WHERE b.release_id=r.id;
 IF NOT current_database()~'^gramsetu_stock_test_[0-9a-f]{12}$' AND r.database_name=current_database() AND marketplace.city_commercial_live_launch_metadata_current(r.id) AND scope_count>0 THEN
 SELECT NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_live_launch_offer_scopes b WHERE b.release_id=r.id AND (NOT marketplace.city_commercial_live_launch_scope_current(b.offer_scope_id,false,NULL,NULL) OR marketplace.lock_city_commercial_public_offer_disclosure(b.offer_scope_id) IS NULL)) INTO current_scope;
 END IF;
 SELECT count(*),coalesce(sum(amount_minor),0) INTO count_orders,total FROM marketplace.city_commercial_live_launch_orders WHERE release_id=r.id;
 RETURN jsonb_build_object('release_id',r.id,'current',current_scope,'status',CASE WHEN current_scope THEN 'LIVE_ONLINE_PICKUP_CURRENT' ELSE 'RELEASE_NOT_CURRENT' END,'mode',r.mode,'service',r.service,'payment_method',r.payment_method,'source_sha',r.source_sha,'deployment_provider',r.deployment_provider,'deployment_id',r.deployment_id,'hostname',r.hostname,'backend_binding_sha256',r.backend_binding_sha256,'evidence_sha256',r.evidence_sha256,'scope_evidence_sha256',r.scope_evidence_sha256,'valid_until',r.valid_until,'provider_account_id',r.provider_account_id,'database_name',r.database_name,'neon_project_id',r.neon_project_id,'neon_branch_id',r.neon_branch_id,'activated_at',r.activated_at,'revoked_at',r.revoked_at,'scope_rows',scope_rows,'scope_count',scope_count,'max_orders',r.max_orders,'max_total_minor',r.max_total_minor,'used_orders',count_orders,'used_total_minor',total);
END $$;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='gramsetu_live_launch_evidence_runtime') THEN RAISE EXCEPTION 'preexisting_live_launch_evidence_role_requires_manual_review'; END IF;
 CREATE ROLE gramsetu_live_launch_evidence_runtime NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
END $$;
CREATE SCHEMA gramsetu_live_launch_runtime;
REVOKE ALL ON SCHEMA gramsetu_live_launch_runtime FROM PUBLIC,anonymous,authenticated;
GRANT USAGE ON SCHEMA gramsetu_live_launch_runtime TO gramsetu_live_launch_evidence_runtime;
ALTER DEFAULT PRIVILEGES IN SCHEMA gramsetu_live_launch_runtime REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
CREATE FUNCTION gramsetu_live_launch_runtime.read_release(p_release uuid) RETURNS jsonb LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$ SELECT marketplace.city_commercial_live_launch_gate_evidence(p_release) $$;
REVOKE ALL ON FUNCTION gramsetu_live_launch_runtime.read_release(uuid) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION gramsetu_live_launch_runtime.read_release(uuid) TO gramsetu_live_launch_evidence_runtime;
REVOKE ALL ON FUNCTION marketplace.city_commercial_live_launch_metadata_current(uuid),marketplace.guard_city_commercial_live_launch_release(),marketplace.guard_city_commercial_live_launch_scope(),marketplace.city_commercial_live_launch_scope_current(uuid,boolean,integer,bigint),marketplace.city_commercial_live_launch_order_current(uuid),marketplace.bind_city_commercial_live_launch_order(),marketplace.city_commercial_live_launch_gate_evidence(uuid) FROM PUBLIC,anonymous,authenticated;
COMMIT;
