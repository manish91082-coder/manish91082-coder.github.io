-- Default-empty approved PUBLIC disclosure; never copy private KYC/contact data.
BEGIN;
CREATE TABLE marketplace.city_commercial_public_entities (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 mode text NOT NULL CHECK(mode IN('test','live')),
 legal_name text NOT NULL CHECK(length(btrim(legal_name)) BETWEEN 2 AND 200),
 headquarters text NOT NULL CHECK(length(btrim(headquarters)) BETWEEN 3 AND 500),
 branches_public_text text NOT NULL CHECK(length(btrim(branches_public_text)) BETWEEN 2 AND 3000),
 website text NOT NULL CHECK(length(website)<=500 AND website~'^https://[^[:space:]]+$'),
 customer_care_email text NOT NULL CHECK(length(customer_care_email)<=254 AND customer_care_email~'^[^[:space:]@]+@[^[:space:]@]+$'),
 customer_care_landline text NOT NULL CHECK(customer_care_landline~'^[+0-9 ()-]{5,32}$'),
 customer_care_mobile text NOT NULL CHECK(customer_care_mobile~'^[+0-9 ()-]{5,32}$'),
 grievance_officer_user_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 grievance_name text NOT NULL CHECK(length(btrim(grievance_name)) BETWEEN 2 AND 160),
 grievance_designation text NOT NULL CHECK(length(btrim(grievance_designation)) BETWEEN 2 AND 160),
 grievance_email text NOT NULL CHECK(length(grievance_email)<=254 AND grievance_email~'^[^[:space:]@]+@[^[:space:]@]+$'),
 grievance_landline text NOT NULL CHECK(grievance_landline~'^[+0-9 ()-]{5,32}$'),
 grievance_mobile text NOT NULL CHECK(grievance_mobile~'^[+0-9 ()-]{5,32}$'),
 ranking_explanation text NOT NULL CHECK(length(btrim(ranking_explanation)) BETWEEN 3 AND 2000),
 dark_pattern_audit_certificate_sha256 text NOT NULL CHECK(dark_pattern_audit_certificate_sha256~'^[a-f0-9]{64}$'),
 dark_pattern_audit_valid_until timestamptz NOT NULL CHECK(isfinite(dark_pattern_audit_valid_until)),
 nch_partnership_evidence_sha256 text NOT NULL CHECK(nch_partnership_evidence_sha256~'^[a-f0-9]{64}$'),
 public_release_evidence_sha256 text NOT NULL CHECK(public_release_evidence_sha256~'^[a-f0-9]{64}$'),
 verified_by uuid NOT NULL REFERENCES neon_auth."user"(id), approved_by uuid NOT NULL REFERENCES neon_auth."user"(id),
 verified_at timestamptz NOT NULL,approved_at timestamptz NOT NULL,valid_until timestamptz NOT NULL,
 revoked_at timestamptz,
 CHECK(verified_by<>approved_by AND verified_at<=approved_at AND approved_at<valid_until AND isfinite(verified_at) AND isfinite(approved_at) AND isfinite(valid_until))
);
CREATE UNIQUE INDEX city_public_entity_current ON marketplace.city_commercial_public_entities(mode) WHERE revoked_at IS NULL;
CREATE TABLE marketplace.city_commercial_public_offer_disclosures (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 offer_scope_id uuid NOT NULL REFERENCES marketplace.city_commercial_offer_scopes(id),
 entity_id uuid NOT NULL REFERENCES marketplace.city_commercial_public_entities(id),
 seller_id uuid NOT NULL REFERENCES marketplace.organisations(id),
 seller_legal_name text NOT NULL CHECK(length(btrim(seller_legal_name)) BETWEEN 2 AND 200),
 seller_registered boolean NOT NULL,
 seller_geographic_address text NOT NULL CHECK(length(btrim(seller_geographic_address)) BETWEEN 3 AND 500),
 seller_branches_public_text text NOT NULL CHECK(length(btrim(seller_branches_public_text)) BETWEEN 2 AND 3000),
 seller_website_public_text text NOT NULL CHECK(length(btrim(seller_website_public_text)) BETWEEN 2 AND 500),
 seller_email text NOT NULL CHECK(length(seller_email)<=254 AND seller_email~'^[^[:space:]@]+@[^[:space:]@]+$'),
 seller_customer_care text NOT NULL CHECK(seller_customer_care~'^[+0-9 ()-]{5,32}$'),
 seller_grievance_name text NOT NULL CHECK(length(btrim(seller_grievance_name)) BETWEEN 2 AND 160),
 seller_grievance_designation text NOT NULL CHECK(length(btrim(seller_grievance_designation)) BETWEEN 2 AND 160),
 seller_grievance_contact text NOT NULL CHECK(seller_grievance_contact~'^[+0-9 ()-]{5,32}$'),
 gstin_public text CHECK(gstin_public~'^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]$'),
 msme_registration_public text CHECK(msme_registration_public~'^UDYAM-[A-Z]{2}-[0-9]{2}-[0-9]{7}$'),
 public_business_registration_review text NOT NULL CHECK(length(btrim(public_business_registration_review)) BETWEEN 2 AND 500),
 country_of_origin text NOT NULL CHECK(country_of_origin='India'), -- first domestic non-food lane only
 return_refund_exchange_text text NOT NULL CHECK(length(btrim(return_refund_exchange_text)) BETWEEN 3 AND 1500),
 warranty_guarantee_text text NOT NULL CHECK(length(btrim(warranty_guarantee_text)) BETWEEN 3 AND 1000),
 delivery_shipment_text text NOT NULL CHECK(length(btrim(delivery_shipment_text)) BETWEEN 3 AND 1000),
 return_shipping_cost_text text NOT NULL CHECK(length(btrim(return_shipping_cost_text)) BETWEEN 3 AND 1000),
 payment_methods_security_fees_text text NOT NULL CHECK(length(btrim(payment_methods_security_fees_text)) BETWEEN 3 AND 1500),
 cancellation_chargeback_text text NOT NULL CHECK(length(btrim(cancellation_chargeback_text)) BETWEEN 3 AND 1000),
 payment_provider_public_contact text NOT NULL CHECK(length(btrim(payment_provider_public_contact)) BETWEEN 3 AND 500),
 best_before_or_use_before_text text NOT NULL CHECK(length(btrim(best_before_or_use_before_text)) BETWEEN 3 AND 500),
 other_mandatory_notices_text text NOT NULL CHECK(length(btrim(other_mandatory_notices_text)) BETWEEN 3 AND 2000),
 terms_sha256 text NOT NULL CHECK(terms_sha256~'^[a-f0-9]{64}$'),
 public_release_evidence_sha256 text NOT NULL CHECK(public_release_evidence_sha256~'^[a-f0-9]{64}$'),
 verified_by uuid NOT NULL REFERENCES neon_auth."user"(id),approved_by uuid NOT NULL REFERENCES neon_auth."user"(id),
 verified_at timestamptz NOT NULL,approved_at timestamptz NOT NULL,valid_until timestamptz NOT NULL,revoked_at timestamptz,
 CHECK(verified_by<>approved_by AND verified_at<=approved_at AND approved_at<valid_until AND isfinite(verified_at) AND isfinite(approved_at) AND isfinite(valid_until))
);
CREATE UNIQUE INDEX city_public_offer_current ON marketplace.city_commercial_public_offer_disclosures(offer_scope_id) WHERE revoked_at IS NULL;
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['city_commercial_public_entities','city_commercial_public_offer_disclosures'] LOOP
 EXECUTE format('ALTER TABLE marketplace.%I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('ALTER TABLE marketplace.%I FORCE ROW LEVEL SECURITY',t);
 EXECUTE format('REVOKE ALL ON marketplace.%I FROM PUBLIC,anonymous,authenticated',t);
 END LOOP;
END $$;
CREATE FUNCTION marketplace.guard_city_public_disclosure_history() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,marketplace AS $$
BEGIN
 IF TG_OP<>'UPDATE' OR OLD.revoked_at IS NOT NULL OR NEW.revoked_at IS NULL OR NOT isfinite(NEW.revoked_at)
 OR (to_jsonb(NEW)-'revoked_at') IS DISTINCT FROM (to_jsonb(OLD)-'revoked_at') THEN RAISE EXCEPTION 'city_public_disclosure_immutable' USING ERRCODE='55000'; END IF;
 RETURN NEW;
END $$;
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['city_commercial_public_entities','city_commercial_public_offer_disclosures'] LOOP
 EXECUTE format('CREATE TRIGGER city_public_disclosure_history BEFORE UPDATE OR DELETE ON marketplace.%I FOR EACH ROW EXECUTE FUNCTION marketplace.guard_city_public_disclosure_history()',t);
 EXECUTE format('CREATE TRIGGER city_public_disclosure_no_truncate BEFORE TRUNCATE ON marketplace.%I FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite()',t);
 END LOOP;
END $$;
CREATE FUNCTION marketplace.lock_city_public_disclosure_staff(p_verifier uuid,p_ops uuid,p_seller uuid DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
BEGIN
 IF p_verifier=p_ops THEN RETURN false; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=p_verifier AND platform_role='VERIFIER' AND revoked_at IS NULL FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=p_ops AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 RETURN p_seller IS NULL OR NOT EXISTS(SELECT 1 FROM marketplace.organisation_members WHERE organisation_id=p_seller AND membership_status='ACTIVE' AND user_id IN(p_verifier,p_ops));
END $$;
CREATE FUNCTION marketplace.lock_city_commercial_public_entity(p_mode text)
RETURNS uuid LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE e marketplace.city_commercial_public_entities;
BEGIN
 SELECT * INTO e FROM marketplace.city_commercial_public_entities WHERE mode=p_mode AND revoked_at IS NULL AND approved_at<=clock_timestamp() AND valid_until>clock_timestamp() AND dark_pattern_audit_valid_until>clock_timestamp() FOR SHARE;
 IF NOT FOUND OR NOT marketplace.commercial_payment_mode_matches_database(p_mode) OR NOT marketplace.lock_city_public_disclosure_staff(e.verified_by,e.approved_by) THEN RETURN NULL; END IF;
 RETURN e.id;
END $$;
CREATE FUNCTION marketplace.lock_city_commercial_public_offer_disclosure(p_scope uuid)
RETURNS uuid LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE d marketplace.city_commercial_public_offer_disclosures; s marketplace.city_commercial_offer_scopes; seller uuid;
BEGIN
 SELECT * INTO s FROM marketplace.city_commercial_offer_scopes WHERE id=p_scope FOR SHARE;
 IF NOT FOUND OR s.category_class NOT IN('MP_ART_HANDLOOM','VILLAGE_NONFOOD','VILLAGE_COW_BASED') THEN RETURN NULL; END IF;
 SELECT organisation_id INTO seller FROM marketplace.seller_listings WHERE id=s.listing_id FOR SHARE;
 SELECT * INTO d FROM marketplace.city_commercial_public_offer_disclosures WHERE offer_scope_id=p_scope AND revoked_at IS NULL AND approved_at<=clock_timestamp() AND valid_until>clock_timestamp() FOR SHARE;
 IF NOT FOUND OR d.seller_id IS DISTINCT FROM seller OR d.terms_sha256<>s.terms_sha256 OR d.entity_id IS DISTINCT FROM marketplace.lock_city_commercial_public_entity(s.mode)
 OR NOT marketplace.lock_city_public_disclosure_staff(d.verified_by,d.approved_by,seller) THEN RETURN NULL; END IF;
 RETURN d.id;
END $$;
CREATE FUNCTION marketplace.read_city_commercial_public_entity()
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE eid uuid;
BEGIN
 eid:=marketplace.lock_city_commercial_public_entity(CASE WHEN current_database()~'^gramsetu_stock_test_[0-9a-f]{12}$' THEN 'test' ELSE 'live' END);
 RETURN (SELECT jsonb_build_object('legal_name',legal_name,'headquarters',headquarters,'branches',branches_public_text,'website',website,'customer_care_email',customer_care_email,'customer_care_landline',customer_care_landline,'customer_care_mobile',customer_care_mobile,'grievance_name',grievance_name,'grievance_designation',grievance_designation,'grievance_email',grievance_email,'grievance_landline',grievance_landline,'grievance_mobile',grievance_mobile,'ranking_explanation',ranking_explanation) FROM marketplace.city_commercial_public_entities WHERE id=eid);
END $$;
CREATE FUNCTION marketplace.read_city_commercial_public_offer_disclosure(p_scope uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE did uuid;
BEGIN
 IF NOT marketplace.city_commercial_offer_scope_is_current(p_scope,true) THEN RETURN NULL; END IF;
 did:=marketplace.lock_city_commercial_public_offer_disclosure(p_scope);
 RETURN (SELECT jsonb_build_object('offer_scope_id',s.id,'revision',s.revision,'sale_model',s.sale_model,'product_name',sku.product_name,'pack_quantity',sku.net_quantity,'pack_unit',sku.quantity_unit,'unit_price_minor',s.unit_price_minor,'tax_per_unit_minor',s.tax_per_unit_minor,'pickup_fee_minor',s.pickup_fee_minor,'currency','INR',
 'seller_legal_name',d.seller_legal_name,'seller_registered',d.seller_registered,'seller_geographic_address',d.seller_geographic_address,'seller_branches',d.seller_branches_public_text,'seller_website',d.seller_website_public_text,'seller_email',d.seller_email,'seller_customer_care',d.seller_customer_care,'seller_grievance_name',d.seller_grievance_name,'seller_grievance_designation',d.seller_grievance_designation,'seller_grievance_contact',d.seller_grievance_contact,'gstin',d.gstin_public,'msme_registration',d.msme_registration_public,'public_business_registration_review',d.public_business_registration_review,'country_of_origin',d.country_of_origin,'return_refund_exchange',d.return_refund_exchange_text,'warranty_guarantee',d.warranty_guarantee_text,'delivery_shipment',d.delivery_shipment_text,'return_shipping_cost',d.return_shipping_cost_text,'payment_methods_security_fees',d.payment_methods_security_fees_text,'cancellation_chargeback',d.cancellation_chargeback_text,'payment_provider_contact',d.payment_provider_public_contact,'best_before_or_use_before',d.best_before_or_use_before_text,'other_mandatory_notices',d.other_mandatory_notices_text)
 FROM marketplace.city_commercial_public_offer_disclosures d JOIN marketplace.city_commercial_offer_scopes s ON s.id=d.offer_scope_id JOIN marketplace.seller_listings l ON l.id=s.listing_id JOIN marketplace.product_skus sku ON sku.id=l.product_sku_id WHERE d.id=did);
END $$;
-- Explicit appointed grievance officer acknowledgment; no inference from intake or support START.
CREATE TABLE marketplace.city_commercial_grievance_acknowledgments (
 ticket_id uuid PRIMARY KEY REFERENCES marketplace.city_commercial_support_cases(ticket_id),
 entity_id uuid NOT NULL REFERENCES marketplace.city_commercial_public_entities(id),
 officer_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 request_id uuid NOT NULL,acknowledged_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(officer_id,request_id)
);
ALTER TABLE marketplace.city_commercial_grievance_acknowledgments ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_commercial_grievance_acknowledgments FORCE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.city_commercial_grievance_acknowledgments FROM PUBLIC,anonymous,authenticated;
CREATE TRIGGER city_grievance_ack_history BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.city_commercial_grievance_acknowledgments FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();
CREATE FUNCTION marketplace.acknowledge_city_commercial_grievance(p_ticket_id uuid,p_request_id uuid,p_confirmed boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=auth.uid(); c marketplace.city_commercial_support_cases; e marketplace.city_commercial_public_entities; prior marketplace.city_commercial_grievance_acknowledgments;
BEGIN
 IF actor IS NULL OR p_request_id IS NULL OR p_confirmed IS DISTINCT FROM true THEN RAISE EXCEPTION 'city_grievance_confirmation_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO c FROM marketplace.city_commercial_support_cases WHERE ticket_id=p_ticket_id FOR SHARE;
 IF NOT FOUND OR NOT marketplace.city_commercial_support_actor_independent(p_ticket_id,actor) THEN RAISE EXCEPTION 'city_grievance_officer_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO e FROM marketplace.city_commercial_public_entities WHERE id=marketplace.lock_city_commercial_public_entity(c.mode);
 IF NOT FOUND OR e.grievance_officer_user_id<>actor THEN RAISE EXCEPTION 'city_grievance_officer_required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=actor AND platform_role='SUPPORT' AND revoked_at IS NULL FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_grievance_officer_required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM marketplace.support_tickets WHERE id=p_ticket_id AND assigned_to=actor FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_grievance_officer_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO prior FROM marketplace.city_commercial_grievance_acknowledgments WHERE ticket_id=p_ticket_id;
 IF FOUND THEN IF prior.officer_id<>actor OR prior.request_id<>p_request_id THEN RAISE EXCEPTION 'city_grievance_ack_conflict' USING ERRCODE='22023'; END IF; RETURN p_ticket_id; END IF;
 INSERT INTO marketplace.city_commercial_grievance_acknowledgments(ticket_id,entity_id,officer_id,request_id) VALUES(p_ticket_id,e.id,actor,p_request_id);
 RETURN p_ticket_id;
END $$;
CREATE FUNCTION marketplace.read_my_city_commercial_complaint_copy(p_ticket_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
 SELECT jsonb_build_object('ticket_id',c.ticket_id,'category',c.category,'recorded_at',e.created_at,'complaint',e.message,'status',t.ticket_status,
 'acknowledge_due_at',c.created_at+interval '48 hours','resolution_due_at',((c.created_at AT TIME ZONE 'Asia/Kolkata')+interval '1 month') AT TIME ZONE 'Asia/Kolkata',
 'officer_acknowledged_at',a.acknowledged_at,'receipt_kind','SYSTEM_RECORDED_COMPLAINT')
 FROM marketplace.city_commercial_support_cases c JOIN marketplace.city_commercial_support_events e ON e.ticket_id=c.ticket_id AND e.revision=0 AND e.action='OPEN' JOIN marketplace.support_tickets t ON t.id=c.ticket_id
 LEFT JOIN marketplace.city_commercial_grievance_acknowledgments a ON a.ticket_id=c.ticket_id
 WHERE c.ticket_id=p_ticket_id AND c.owner_user_id=auth.uid()
$$;
REVOKE ALL ON FUNCTION marketplace.acknowledge_city_commercial_grievance(uuid,uuid,boolean) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.acknowledge_city_commercial_grievance(uuid,uuid,boolean) TO authenticated;
REVOKE ALL ON FUNCTION marketplace.guard_city_public_disclosure_history(),marketplace.lock_city_public_disclosure_staff(uuid,uuid,uuid),marketplace.lock_city_commercial_public_entity(text),marketplace.lock_city_commercial_public_offer_disclosure(uuid),marketplace.read_city_commercial_public_entity(),marketplace.read_city_commercial_public_offer_disclosure(uuid),marketplace.read_my_city_commercial_complaint_copy(uuid) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.read_city_commercial_public_entity(),marketplace.read_city_commercial_public_offer_disclosure(uuid) TO anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.read_my_city_commercial_complaint_copy(uuid) TO authenticated;

-- Existing canonical gate unchanged except for approved disclosure on new live sales.
CREATE OR REPLACE FUNCTION marketplace.city_commercial_offer_scope_is_current(p_scope_id uuid,p_for_new_sale boolean)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE v marketplace.city_commercial_offer_scopes; v_row record; v_ok boolean; v_today date:=(clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::date;
BEGIN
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
-- Immutable commercial responsibility snapshot at canonical checkout; legacy
-- independent records are not rewritten. No settlement or extra payout action.

COMMIT;
