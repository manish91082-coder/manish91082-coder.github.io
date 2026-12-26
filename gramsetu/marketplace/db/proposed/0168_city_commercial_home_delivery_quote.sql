-- Real-capable home delivery route/price review only; default empty/disabled.
-- 0165 DELIVERY VERIFIED + service area PENDING are prerequisites.
-- No order, stock hold, payment, assignment, home booking, route activation,
-- or disclosure of private address/phone/location data. 0149 remains pickup only.
BEGIN;

-- Trusted private address review binds the exact encrypted canonical address.
-- No raw address, phone or customer identity is copied into proof/quote rows.
CREATE FUNCTION marketplace.city_commercial_home_address_digest(p_address uuid)
RETURNS text LANGUAGE sql STABLE SET search_path=pg_catalog,marketplace,pg_temp AS $$
 SELECT encode(sha256(convert_to(jsonb_build_object(
  'id',a.id,'customer_profile_id',a.customer_profile_id,'recipient_name',a.recipient_name,
  'phone_ciphertext',a.phone_ciphertext,'address_line_ciphertext',a.address_line_ciphertext,
  'locality',a.village_or_locality,'district',a.district,'state',a.state,'pincode',a.pincode)::text,'UTF8')),'hex')
 FROM marketplace.customer_addresses a WHERE a.id=p_address
$$;
CREATE TABLE marketplace.city_commercial_home_address_reviews(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 address_id uuid NOT NULL REFERENCES marketplace.customer_addresses(id),
 customer_profile_id uuid NOT NULL REFERENCES marketplace.customer_profiles(id),
 address_snapshot_sha256 text NOT NULL CHECK(address_snapshot_sha256~'^[0-9a-f]{64}$'),
 private_evidence_reference uuid NOT NULL UNIQUE,
 address_assurance_sha256 text NOT NULL CHECK(address_assurance_sha256~'^[0-9a-f]{64}$'),
 reviewer_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 reviewed_at timestamptz NOT NULL CHECK(isfinite(reviewed_at)),
 expires_at timestamptz NOT NULL CHECK(isfinite(expires_at)),
 revoked_at timestamptz,
 CHECK(expires_at>reviewed_at)
);
CREATE UNIQUE INDEX home_address_one_current_review ON marketplace.city_commercial_home_address_reviews(address_id) WHERE revoked_at IS NULL;
CREATE TABLE marketplace.city_commercial_home_address_confirmations(
 review_id uuid PRIMARY KEY REFERENCES marketplace.city_commercial_home_address_reviews(id),
 actor_user_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 request_id uuid NOT NULL,
 confirmed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(actor_user_id,request_id)
);

-- Exact source offer, owned/provenance-verified lot and distinct reviewed home
-- route. Does not inherit pickup fee or create a home checkout.
CREATE TABLE marketplace.city_commercial_home_quote_scopes(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 source_offer_scope_id uuid NOT NULL REFERENCES marketplace.city_commercial_offer_scopes(id),
 inventory_lot_id uuid NOT NULL REFERENCES marketplace.inventory_lots(id),
 home_route_id uuid NOT NULL REFERENCES marketplace.fulfilment_routes(id),
 delivery_service_area_id uuid NOT NULL REFERENCES marketplace.service_areas(id),
 mode text NOT NULL CHECK(mode IN ('test','live')),
 revision integer NOT NULL CHECK(revision>0),
 home_terms_sha256 text NOT NULL CHECK(home_terms_sha256~'^[0-9a-f]{64}$'),
 packaging_safety_sha256 text NOT NULL CHECK(packaging_safety_sha256~'^[0-9a-f]{64}$'),
 route_evidence_sha256 text NOT NULL CHECK(route_evidence_sha256~'^[0-9a-f]{64}$'),
 delivery_fee_minor bigint NOT NULL CHECK(delivery_fee_minor BETWEEN 0 AND 999999999),
 packed_unit_weight_grams integer NOT NULL CHECK(packed_unit_weight_grams BETWEEN 1 AND 1000000),
 max_quantity integer NOT NULL CHECK(max_quantity BETWEEN 1 AND 100),
 verified_by uuid NOT NULL REFERENCES neon_auth."user"(id),
 approved_by uuid NOT NULL REFERENCES neon_auth."user"(id),
 verified_at timestamptz NOT NULL CHECK(isfinite(verified_at)),
 approved_at timestamptz NOT NULL CHECK(isfinite(approved_at)),
 valid_until timestamptz NOT NULL CHECK(isfinite(valid_until)),
 quotes_enabled boolean NOT NULL DEFAULT false,
 revoked_at timestamptz,
 CHECK(verified_by<>approved_by AND verified_at<=approved_at AND approved_at<valid_until),
 CHECK(revoked_at IS NULL OR NOT quotes_enabled),
 UNIQUE(source_offer_scope_id,inventory_lot_id,home_route_id,mode,revision)
);
-- One reviewed capacity record per canonical home slot, shared by offers;
-- PENDING status remains intentionally non-bookable.
CREATE TABLE marketplace.city_commercial_home_slot_reviews(
 slot_id uuid PRIMARY KEY REFERENCES marketplace.fulfilment_slot_capacity(id),
 route_id uuid NOT NULL REFERENCES marketplace.fulfilment_routes(id),
 service_area_id uuid NOT NULL REFERENCES marketplace.service_areas(id),
 unit_capacity numeric(14,3) NOT NULL CHECK(unit_capacity>0 AND unit_capacity<>'NaN'::numeric),
 max_delivery_orders integer NOT NULL CHECK(max_delivery_orders BETWEEN 1 AND 500),
 evidence_sha256 text NOT NULL CHECK(evidence_sha256~'^[0-9a-f]{64}$'),
 verified_by uuid NOT NULL REFERENCES neon_auth."user"(id),
 approved_by uuid NOT NULL REFERENCES neon_auth."user"(id),
 verified_at timestamptz NOT NULL CHECK(isfinite(verified_at)),
 approved_at timestamptz NOT NULL CHECK(isfinite(approved_at)),
 valid_until timestamptz NOT NULL CHECK(isfinite(valid_until)),
 quotes_enabled boolean NOT NULL DEFAULT false,
 revoked_at timestamptz,
 CHECK(verified_by<>approved_by AND verified_at<=approved_at AND approved_at<valid_until),
 CHECK(revoked_at IS NULL OR NOT quotes_enabled)
);
CREATE FUNCTION marketplace.guard_city_commercial_home_quote_metadata() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
BEGIN
 IF TG_OP<>'UPDATE' THEN RAISE EXCEPTION 'home_quote_metadata_immutable' USING ERRCODE='55000'; END IF;
 IF (to_jsonb(OLD)-ARRAY['quotes_enabled','revoked_at']) IS DISTINCT FROM (to_jsonb(NEW)-ARRAY['quotes_enabled','revoked_at'])
 OR (OLD.revoked_at IS NOT NULL AND NEW IS DISTINCT FROM OLD) THEN
  RAISE EXCEPTION 'home_quote_metadata_immutable' USING ERRCODE='55000'; END IF;
 RETURN NEW;
END $$;
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['city_commercial_home_address_reviews','city_commercial_home_address_confirmations','city_commercial_home_quote_scopes','city_commercial_home_slot_reviews'] LOOP
  EXECUTE format('ALTER TABLE marketplace.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON marketplace.%I FROM PUBLIC,anonymous,authenticated',t);
 END LOOP;
 FOREACH t IN ARRAY ARRAY['city_commercial_home_quote_scopes','city_commercial_home_slot_reviews'] LOOP
  EXECUTE format('CREATE TRIGGER home_quote_metadata_guard BEFORE UPDATE OR DELETE ON marketplace.%I FOR EACH ROW EXECUTE FUNCTION marketplace.guard_city_commercial_home_quote_metadata()',t);
  EXECUTE format('CREATE TRIGGER home_quote_no_truncate BEFORE TRUNCATE ON marketplace.%I FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite()',t);
 END LOOP;
END $$;
CREATE TRIGGER home_address_review_immutable BEFORE UPDATE ON marketplace.city_commercial_home_address_reviews
FOR EACH ROW EXECUTE FUNCTION marketplace.guard_city_commercial_activation_proof();
CREATE TRIGGER home_address_review_no_delete BEFORE DELETE OR TRUNCATE ON marketplace.city_commercial_home_address_reviews
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();
CREATE TRIGGER home_address_confirmation_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.city_commercial_home_address_confirmations
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();

-- Protect these exact reviewed home route/slot records from accidental
-- generic activation. Existing 0165 already keeps area/profile inactive.
CREATE FUNCTION marketplace.guard_city_commercial_home_route_pending() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
BEGIN
 IF TG_TABLE_NAME='fulfilment_routes' THEN
  IF NEW.route_status='VERIFIED' AND EXISTS(SELECT 1 FROM marketplace.city_commercial_home_quote_scopes s WHERE s.home_route_id=NEW.id) THEN
   RAISE EXCEPTION 'home_checkout_release_required' USING ERRCODE='55000'; END IF;
 ELSIF TG_TABLE_NAME='fulfilment_slot_capacity' THEN
  IF NEW.slot_status='OPEN' AND EXISTS(SELECT 1 FROM marketplace.city_commercial_home_slot_reviews s WHERE s.slot_id=NEW.id) THEN
   RAISE EXCEPTION 'home_checkout_release_required' USING ERRCODE='55000'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER commercial_home_route_pending_guard BEFORE UPDATE OF route_status ON marketplace.fulfilment_routes
FOR EACH ROW EXECUTE FUNCTION marketplace.guard_city_commercial_home_route_pending();
CREATE TRIGGER commercial_home_slot_pending_guard BEFORE UPDATE OF slot_status ON marketplace.fulfilment_slot_capacity
FOR EACH ROW EXECUTE FUNCTION marketplace.guard_city_commercial_home_route_pending();

CREATE FUNCTION marketplace.confirm_my_city_commercial_home_address(p_review_id uuid,p_request_id uuid,p_confirmed boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=marketplace.current_auth_user_id(); review marketplace.city_commercial_home_address_reviews; prior marketplace.city_commercial_home_address_confirmations; customer uuid;
BEGIN
 IF actor IS NULL OR p_review_id IS NULL OR p_request_id IS NULL OR p_confirmed IS DISTINCT FROM true THEN RAISE EXCEPTION 'home_address_confirmation_required' USING ERRCODE='22023'; END IF;
 SELECT c.id INTO customer FROM marketplace.customer_profiles c WHERE c.user_id=actor FOR SHARE;
 IF customer IS NULL OR marketplace.lock_city_commercial_buyer_current(customer) IS DISTINCT FROM true THEN RAISE EXCEPTION 'home_address_scope_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO review FROM marketplace.city_commercial_home_address_reviews WHERE id=p_review_id AND customer_profile_id=customer FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'home_address_scope_required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM marketplace.customer_addresses a WHERE a.id=review.address_id AND a.customer_profile_id=customer
  AND a.state='Madhya Pradesh' AND a.pincode~'^[1-9][0-9]{5}$' AND length(a.phone_ciphertext)>0 AND length(a.address_line_ciphertext)>0 FOR SHARE;
 IF NOT FOUND OR review.revoked_at IS NOT NULL OR review.reviewed_at>clock_timestamp() OR review.expires_at<=clock_timestamp()
 OR review.reviewer_id=actor OR marketplace.city_commercial_home_address_digest(review.address_id) IS DISTINCT FROM review.address_snapshot_sha256
 OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=review.reviewer_id AND platform_role='VERIFIER' AND revoked_at IS NULL)
 THEN RAISE EXCEPTION 'home_address_review_not_current' USING ERRCODE='55000'; END IF;
 SELECT * INTO prior FROM marketplace.city_commercial_home_address_confirmations WHERE review_id=review.id;
 IF FOUND THEN
  IF (prior.actor_user_id,prior.request_id) IS DISTINCT FROM (actor,p_request_id) THEN RAISE EXCEPTION 'home_address_confirmation_conflict' USING ERRCODE='22023'; END IF;
  RETURN review.id;
 END IF;
 INSERT INTO marketplace.city_commercial_home_address_confirmations(review_id,actor_user_id,request_id) VALUES(review.id,actor,p_request_id);
 RETURN review.id;
END $$;

-- Buyer-only list of reviewed addresses, no recipient, address line, phone,
-- private evidence references, digest or third-party identifiers.
CREATE FUNCTION marketplace.list_my_city_commercial_home_address_reviews()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object('review_id',r.id,'district',a.district,'pincode',a.pincode,
  'confirmed',c.review_id IS NOT NULL,'review_current',r.revoked_at IS NULL AND r.reviewed_at<=statement_timestamp() AND r.expires_at>statement_timestamp()
   AND r.reviewer_id<>buyer.user_id AND marketplace.city_commercial_home_address_digest(a.id)=r.address_snapshot_sha256
   AND EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=r.reviewer_id AND platform_role='VERIFIER' AND revoked_at IS NULL))
  ORDER BY r.reviewed_at DESC,r.id),'[]'::jsonb)
 FROM marketplace.city_commercial_home_address_reviews r JOIN marketplace.customer_profiles buyer ON buyer.id=r.customer_profile_id
 JOIN marketplace.customer_addresses a ON a.id=r.address_id AND a.customer_profile_id=buyer.id
 LEFT JOIN marketplace.city_commercial_home_address_confirmations c ON c.review_id=r.id AND c.actor_user_id=buyer.user_id
 WHERE buyer.user_id=marketplace.current_auth_user_id()
$$;

CREATE FUNCTION marketplace.city_commercial_home_quote_scope_is_current(p_scope_id uuid,p_quantity integer)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE h marketplace.city_commercial_home_quote_scopes; s marketplace.city_commercial_offer_scopes; area marketplace.service_areas; route marketplace.fulfilment_routes;
 coverage marketplace.city_commercial_delivery_coverage_reviews; admission marketplace.city_commercial_delivery_admissions; vehicle marketplace.city_commercial_delivery_transport_reviews;
BEGIN
 IF p_quantity IS NULL OR p_quantity NOT BETWEEN 1 AND 100 THEN RETURN false; END IF;
 SELECT * INTO h FROM marketplace.city_commercial_home_quote_scopes WHERE id=p_scope_id FOR SHARE;
 IF NOT FOUND OR NOT h.quotes_enabled OR h.revoked_at IS NOT NULL OR h.approved_at>clock_timestamp() OR h.valid_until<=clock_timestamp()
  OR h.mode IS DISTINCT FROM (CASE WHEN current_database()~'^gramsetu_stock_test_[0-9a-f]{12}$' THEN 'test' ELSE 'live' END) OR p_quantity>h.max_quantity THEN RETURN false; END IF;
 IF marketplace.city_commercial_offer_scope_is_current(h.source_offer_scope_id,true) IS DISTINCT FROM true THEN RETURN false; END IF;
 SELECT * INTO s FROM marketplace.city_commercial_offer_scopes WHERE id=h.source_offer_scope_id FOR SHARE;
 IF s.mode<>h.mode OR p_quantity>s.max_quantity OR s.category_class NOT IN ('VILLAGE_NONFOOD','MP_ART_HANDLOOM') THEN RETURN false; END IF;
 SELECT * INTO area FROM marketplace.service_areas WHERE id=h.delivery_service_area_id FOR SHARE;
 SELECT * INTO route FROM marketplace.fulfilment_routes WHERE id=h.home_route_id AND service_area_id=h.delivery_service_area_id FOR SHARE;
 IF area.id IS NULL OR route.id IS NULL OR area.service_status<>'PENDING' OR route.route_status<>'PENDING' OR NOT route.packaging_verified OR NOT route.is_local_route
  OR marketplace.city_commercial_delivery_coverage_is_reviewed(area.id) IS DISTINCT FROM true THEN RETURN false; END IF;
 SELECT review.* INTO coverage FROM marketplace.city_commercial_delivery_coverage_approvals approval JOIN marketplace.city_commercial_delivery_coverage_reviews review ON review.id=approval.review_id WHERE approval.service_area_id=area.id FOR SHARE OF approval,review;
 SELECT * INTO admission FROM marketplace.city_commercial_delivery_admissions WHERE id=coverage.admission_id AND partner_profile_id=area.partner_profile_id AND organisation_id=area.organisation_id FOR SHARE;
 SELECT * INTO vehicle FROM marketplace.city_commercial_delivery_transport_reviews WHERE id=admission.transport_review_id FOR SHARE;
 IF coverage.id IS NULL OR admission.id IS NULL OR vehicle.id IS NULL
 OR marketplace.lock_city_commercial_delivery_admission_current(admission.id) IS DISTINCT FROM true
 OR h.packed_unit_weight_grams::bigint*p_quantity>vehicle.max_load_grams OR route.distance_m>coverage.max_route_km*1000
 OR route.distance_m>vehicle.max_route_km*1000 THEN RETURN false; END IF;
 PERFORM 1 FROM marketplace.seller_listings listing
 JOIN marketplace.product_skus sku ON sku.id=listing.product_sku_id
 JOIN marketplace.inventory_lots lot ON lot.id=h.inventory_lot_id AND lot.organisation_id=listing.organisation_id AND lot.product_sku_id=sku.id
 JOIN marketplace.partner_pickup_site_approvals source ON source.id=s.pickup_approval_id AND source.pickup_location_id=lot.inventory_location_id
 JOIN marketplace.inventory_locations loc ON loc.id=source.pickup_location_id
 JOIN marketplace.fulfilment_handling_policies handling ON handling.product_sku_id=sku.id
 JOIN marketplace.platform_roles verifier ON verifier.user_id=h.verified_by AND verifier.platform_role='VERIFIER' AND verifier.revoked_at IS NULL
 JOIN marketplace.platform_roles ops ON ops.user_id=h.approved_by AND ops.platform_role='OPERATIONS_ADMIN' AND ops.revoked_at IS NULL
 WHERE listing.id=s.listing_id AND route.inventory_location_id=loc.id AND loc.location_status='ACTIVE'
 AND lot.lot_status='AVAILABLE' AND lot.quantity_available>=p_quantity AND lot.quantity_available<>'NaN'::numeric
 AND handling.handling_class='AMBIENT' AND handling.verification_status='VERIFIED'
 AND (NOT handling.requires_lot_expiry OR lot.expires_on IS NOT NULL)
 AND h.verified_by<>admission.actor_user_id AND h.approved_by<>admission.actor_user_id
 AND NOT EXISTS(SELECT 1 FROM marketplace.organisation_members m WHERE m.organisation_id IN (listing.organisation_id,admission.organisation_id)
  AND m.user_id IN (h.verified_by,h.approved_by) AND m.membership_status='ACTIVE')
 FOR SHARE OF listing,sku,lot,source,loc,handling,verifier,ops;
 IF NOT FOUND OR marketplace.city_commercial_lot_is_current(h.inventory_lot_id,s.id,p_quantity) IS DISTINCT FROM true THEN RETURN false; END IF;
 RETURN true;
END $$;

CREATE FUNCTION marketplace.read_my_city_commercial_home_quote(p_scope_id uuid,p_slot_id uuid,p_address_review_id uuid,p_quantity integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=marketplace.current_auth_user_id(); customer uuid; addr marketplace.city_commercial_home_address_reviews; address marketplace.customer_addresses;
 h marketplace.city_commercial_home_quote_scopes; s marketplace.city_commercial_offer_scopes; slot marketplace.fulfilment_slot_capacity; cap marketplace.city_commercial_home_slot_reviews;
 area marketplace.service_areas; route marketplace.fulfilment_routes; price numeric; order_capacity integer; result jsonb;
BEGIN
 IF actor IS NULL OR p_scope_id IS NULL OR p_slot_id IS NULL OR p_address_review_id IS NULL OR p_quantity IS NULL OR p_quantity NOT BETWEEN 1 AND 100
 THEN RAISE EXCEPTION 'home_quote_scope_required' USING ERRCODE='42501'; END IF;
 SELECT c.id INTO customer FROM marketplace.customer_profiles c WHERE c.user_id=actor FOR SHARE;
 IF customer IS NULL OR marketplace.lock_city_commercial_buyer_current(customer) IS DISTINCT FROM true THEN RAISE EXCEPTION 'home_quote_scope_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO addr FROM marketplace.city_commercial_home_address_reviews WHERE id=p_address_review_id AND customer_profile_id=customer FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'home_quote_scope_required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM marketplace.city_commercial_home_address_confirmations WHERE review_id=addr.id AND actor_user_id=actor FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'home_address_confirmation_required' USING ERRCODE='55000'; END IF;
 SELECT * INTO address FROM marketplace.customer_addresses WHERE id=addr.address_id AND customer_profile_id=customer FOR SHARE;
 IF NOT FOUND OR addr.revoked_at IS NOT NULL OR addr.reviewed_at>clock_timestamp() OR addr.expires_at<=clock_timestamp()
 OR marketplace.city_commercial_home_address_digest(address.id) IS DISTINCT FROM addr.address_snapshot_sha256
 OR addr.reviewer_id=actor OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=addr.reviewer_id AND platform_role='VERIFIER' AND revoked_at IS NULL)
 THEN RAISE EXCEPTION 'home_address_review_not_current' USING ERRCODE='55000'; END IF;
 IF marketplace.city_commercial_home_quote_scope_is_current(p_scope_id,p_quantity) IS DISTINCT FROM true THEN RAISE EXCEPTION 'home_quote_review_required' USING ERRCODE='55000'; END IF;
 SELECT * INTO h FROM marketplace.city_commercial_home_quote_scopes WHERE id=p_scope_id;
 SELECT * INTO s FROM marketplace.city_commercial_offer_scopes WHERE id=h.source_offer_scope_id;
 SELECT * INTO route FROM marketplace.fulfilment_routes WHERE id=h.home_route_id;
 SELECT * INTO area FROM marketplace.service_areas WHERE id=h.delivery_service_area_id FOR SHARE;
 IF (address.state,address.district,address.pincode) IS DISTINCT FROM (area.state,area.district,area.pincode) THEN RAISE EXCEPTION 'home_quote_address_outside_reviewed_area' USING ERRCODE='55000'; END IF;
 SELECT * INTO slot FROM marketplace.fulfilment_slot_capacity WHERE id=p_slot_id AND route_id=route.id FOR SHARE;
 SELECT * INTO cap FROM marketplace.city_commercial_home_slot_reviews WHERE slot_id=p_slot_id AND route_id=route.id AND service_area_id=area.id FOR SHARE;
 IF slot.id IS NULL OR cap.slot_id IS NULL OR slot.slot_status<>'PENDING' OR NOT cap.quotes_enabled OR cap.revoked_at IS NOT NULL OR cap.approved_at>clock_timestamp()
 OR cap.valid_until<=clock_timestamp() OR slot.closes_at<=clock_timestamp()+interval '1 minute' OR slot.opens_at>=slot.closes_at
 OR slot.closes_at>least(cap.valid_until,h.valid_until,s.valid_until,addr.expires_at)
 OR slot.remaining_quantity<p_quantity OR slot.remaining_quantity>cap.unit_capacity OR slot.remaining_quantity='NaN'::numeric
 OR (slot.opens_at AT TIME ZONE 'Asia/Kolkata')::date<>(slot.closes_at AT TIME ZONE 'Asia/Kolkata')::date
 OR extract(epoch FROM (slot.closes_at-slot.opens_at))/60<route.eta_minutes
 OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=cap.verified_by AND platform_role='VERIFIER' AND revoked_at IS NULL)
 OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=cap.approved_by AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL)
 OR EXISTS(SELECT 1 FROM marketplace.organisation_members m WHERE m.membership_status='ACTIVE'
   AND m.user_id IN (cap.verified_by,cap.approved_by) AND m.organisation_id IN (area.organisation_id,(SELECT organisation_id FROM marketplace.seller_listings WHERE id=s.listing_id)))
 THEN RAISE EXCEPTION 'home_quote_capacity_review_required' USING ERRCODE='55000'; END IF;
 -- The same canonical slot is shared by all products. No over-promised daily
 -- delivery capacity; quote still reserves no units/orders.
 SELECT coalesce(sum(other.max_delivery_orders),0) INTO order_capacity
 FROM marketplace.city_commercial_home_slot_reviews other JOIN marketplace.fulfilment_slot_capacity other_slot ON other_slot.id=other.slot_id
 WHERE other.service_area_id=area.id AND other.quotes_enabled AND other.revoked_at IS NULL AND other.valid_until>clock_timestamp()
 AND (other_slot.opens_at AT TIME ZONE 'Asia/Kolkata')::date=(slot.opens_at AT TIME ZONE 'Asia/Kolkata')::date;
 IF order_capacity>area.daily_capacity THEN RAISE EXCEPTION 'home_quote_capacity_review_required' USING ERRCODE='55000'; END IF;
 price:=(s.unit_price_minor::numeric+s.tax_per_unit_minor)*p_quantity+h.delivery_fee_minor;
 IF price<100 OR price>999999999999 THEN RAISE EXCEPTION 'home_quote_price_review_required' USING ERRCODE='55000'; END IF;
 SELECT jsonb_build_object('home_quote_scope_id',h.id,'slot_id',slot.id,'address_review_id',addr.id,'revision',h.revision,'home_terms_sha256',h.home_terms_sha256,
  'product_name',sku.product_name,'seller_name',org.public_name,'quantity',p_quantity,'currency','INR',
  'unit_price_minor',s.unit_price_minor,'subtotal_minor',s.unit_price_minor*p_quantity,'tax_minor',s.tax_per_unit_minor*p_quantity,
  'delivery_fee_minor',h.delivery_fee_minor,'total_minor',price,'delivery_pin',area.pincode,
  'opens_at',slot.opens_at,'closes_at',slot.closes_at,'review_until',least(h.valid_until,cap.valid_until,addr.expires_at,s.valid_until,slot.closes_at,clock_timestamp()+interval '5 minutes'),
  'status','REVIEW_ONLY_NOT_BOOKABLE','home_delivery_active',false,'reserved',false)
 INTO result FROM marketplace.seller_listings listing JOIN marketplace.product_skus sku ON sku.id=listing.product_sku_id
 JOIN marketplace.organisations org ON org.id=listing.organisation_id WHERE listing.id=s.listing_id;
 RETURN result;
END $$;

REVOKE ALL ON FUNCTION marketplace.city_commercial_home_address_digest(uuid),marketplace.guard_city_commercial_home_quote_metadata(),
 marketplace.guard_city_commercial_home_route_pending(),marketplace.city_commercial_home_quote_scope_is_current(uuid,integer),
 marketplace.confirm_my_city_commercial_home_address(uuid,uuid,boolean),marketplace.list_my_city_commercial_home_address_reviews(),
 marketplace.read_my_city_commercial_home_quote(uuid,uuid,uuid,integer) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.confirm_my_city_commercial_home_address(uuid,uuid,boolean),
 marketplace.list_my_city_commercial_home_address_reviews(),marketplace.read_my_city_commercial_home_quote(uuid,uuid,uuid,integer) TO authenticated;
COMMIT;
