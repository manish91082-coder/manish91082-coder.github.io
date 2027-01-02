-- 0211: reviewed HOME_ONLINE admission foundation, not an activation.
-- Existing test-only home guards remain. No live order, payment, address
-- disclosure, capacity mutation, assignment or client write can be enabled here.
BEGIN;
CREATE TABLE marketplace.city_commercial_home_online_admission_reviews(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 release_review_id uuid NOT NULL UNIQUE REFERENCES marketplace.city_commercial_home_release_reviews(id),
 home_scope_id uuid NOT NULL REFERENCES marketplace.city_commercial_home_quote_scopes(id),
 contract_id uuid NOT NULL REFERENCES marketplace.city_commercial_home_contracts(id),
 dispatch_authorization_id uuid NOT NULL REFERENCES marketplace.city_commercial_home_dispatch_authorizations(id),
 delivery_admission_id uuid NOT NULL REFERENCES marketplace.city_commercial_delivery_admissions(id),
 coverage_review_id uuid NOT NULL REFERENCES marketplace.city_commercial_delivery_coverage_reviews(id),
 route_id uuid NOT NULL REFERENCES marketplace.fulfilment_routes(id),
 slot_id uuid NOT NULL REFERENCES marketplace.fulfilment_slot_capacity(id),
 merchant_scope_id uuid NOT NULL REFERENCES marketplace.commercial_merchant_seller_scopes(id),
 mode text NOT NULL CHECK(mode IN('test','live')),
 channel text NOT NULL DEFAULT 'HOME_ONLINE' CHECK(channel='HOME_ONLINE'),
 pincode text NOT NULL CHECK(pincode~'^[1-9][0-9]{5}$'),
 database_name text NOT NULL,
 build_sha text NOT NULL CHECK(build_sha~'^[0-9a-f]{40}$'),
 exact_bundle_sha256 text NOT NULL CHECK(exact_bundle_sha256~'^[0-9a-f]{64}$'),
 evidence_reference uuid NOT NULL UNIQUE,
 evidence_sha256 text NOT NULL CHECK(evidence_sha256~'^[0-9a-f]{64}$'),
 privacy_policy_sha256 text NOT NULL CHECK(privacy_policy_sha256~'^[0-9a-f]{64}$'),
 max_orders integer NOT NULL CHECK(max_orders BETWEEN 1 AND 100),
 max_amount_minor bigint NOT NULL CHECK(max_amount_minor BETWEEN 100 AND 999999999),
 tech_reviewer_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 ops_approver_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 reviewed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 valid_until timestamptz NOT NULL,
 CHECK(tech_reviewer_id<>ops_approver_id AND isfinite(reviewed_at) AND isfinite(valid_until)
 AND valid_until>reviewed_at AND valid_until<=reviewed_at+interval '1 day'));
CREATE TABLE marketplace.city_commercial_home_online_admission_revocations(
 review_id uuid PRIMARY KEY REFERENCES marketplace.city_commercial_home_online_admission_reviews(id),
 revoked_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 reason_sha256 text NOT NULL CHECK(reason_sha256~'^[0-9a-f]{64}$'));
-- Consent/access metadata, no ciphertext, plaintext, name, phone, location
-- coordinates, key, token or address content. Not a retrieval authority.
CREATE TABLE marketplace.city_commercial_home_address_access_reviews(
 id uuid PRIMARY KEY,
 order_id uuid NOT NULL UNIQUE REFERENCES marketplace.city_commercial_home_checkout_orders(order_id),
 admission_review_id uuid NOT NULL REFERENCES marketplace.city_commercial_home_online_admission_reviews(id),
 address_review_id uuid NOT NULL REFERENCES marketplace.city_commercial_home_address_reviews(id),
 assignment_id uuid NOT NULL UNIQUE REFERENCES marketplace.partner_assignments(id),
 buyer_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 courier_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 reviewer_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 address_snapshot_sha256 text NOT NULL CHECK(address_snapshot_sha256~'^[0-9a-f]{64}$'),
 consent_evidence_reference uuid NOT NULL UNIQUE,
 consent_sha256 text NOT NULL CHECK(consent_sha256~'^[0-9a-f]{64}$'),
 policy_sha256 text NOT NULL CHECK(policy_sha256~'^[0-9a-f]{64}$'),
 purpose text NOT NULL DEFAULT 'ASSIGNED_LAST_MILE' CHECK(purpose='ASSIGNED_LAST_MILE'),
 reviewed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 expires_at timestamptz NOT NULL,
 CHECK(buyer_id<>courier_id AND reviewer_id NOT IN(buyer_id,courier_id)
 AND isfinite(reviewed_at) AND isfinite(expires_at) AND expires_at>reviewed_at AND expires_at<=reviewed_at+interval '30 minutes'));
CREATE TABLE marketplace.city_commercial_home_action_review_packets(
 id uuid PRIMARY KEY,
 order_id uuid NOT NULL REFERENCES marketplace.city_commercial_home_checkout_orders(order_id),
 admission_review_id uuid NOT NULL REFERENCES marketplace.city_commercial_home_online_admission_reviews(id),
 dispatch_authorization_id uuid NOT NULL REFERENCES marketplace.city_commercial_home_dispatch_authorizations(id),
 operation text NOT NULL CHECK(operation IN('PACK','OFFER','CUSTODY','HANDOVER','FAILED_ATTEMPT')),
 actor_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 reviewer_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 quantity integer NOT NULL CHECK(quantity BETWEEN 1 AND 100),
 assignment_id uuid REFERENCES marketplace.partner_assignments(id),
 seal_sha256 text NOT NULL CHECK(seal_sha256~'^[0-9a-f]{64}$'),
 evidence_reference uuid NOT NULL UNIQUE,
 evidence_sha256 text NOT NULL CHECK(evidence_sha256~'^[0-9a-f]{64}$'),
 reviewed_at timestamptz NOT NULL DEFAULT clock_timestamp(), expires_at timestamptz NOT NULL,
 CHECK(actor_id<>reviewer_id AND isfinite(reviewed_at) AND isfinite(expires_at) AND expires_at>reviewed_at AND expires_at<=reviewed_at+interval '30 minutes'),
 CHECK((operation IN('PACK','OFFER','CUSTODY') AND assignment_id IS NULL) OR (operation IN('HANDOVER','FAILED_ATTEMPT') AND assignment_id IS NOT NULL)));
-- Receipt/application records are reserved for a later exact operation RPC;
-- no consumer or write RPC in 0211, never client-generated evidence digests.
CREATE TABLE marketplace.city_commercial_home_action_packet_applications(
 packet_id uuid PRIMARY KEY REFERENCES marketplace.city_commercial_home_action_review_packets(id),
 request_id uuid NOT NULL UNIQUE,
 applied_at timestamptz NOT NULL DEFAULT clock_timestamp());
CREATE TABLE marketplace.city_commercial_home_online_private_revocations(
 address_access_review_id uuid UNIQUE REFERENCES marketplace.city_commercial_home_address_access_reviews(id),
 action_packet_id uuid UNIQUE REFERENCES marketplace.city_commercial_home_action_review_packets(id),
 reason_sha256 text NOT NULL CHECK(reason_sha256~'^[0-9a-f]{64}$'),
 revoked_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK(num_nonnulls(address_access_review_id,action_packet_id)=1));
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['city_commercial_home_online_admission_reviews','city_commercial_home_online_admission_revocations',
 'city_commercial_home_address_access_reviews','city_commercial_home_action_review_packets','city_commercial_home_action_packet_applications','city_commercial_home_online_private_revocations'] LOOP
 EXECUTE format('ALTER TABLE marketplace.%I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('ALTER TABLE marketplace.%I FORCE ROW LEVEL SECURITY',t);
 EXECUTE format('REVOKE ALL ON marketplace.%I FROM PUBLIC,anonymous,authenticated',t);
 EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.%I FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite()',t||'_history',t);
 END LOOP;
END $$;
CREATE FUNCTION marketplace.lock_home_online_admission_revocation() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
BEGIN PERFORM 1 FROM marketplace.city_commercial_home_online_admission_reviews WHERE id=NEW.review_id FOR UPDATE; RETURN NEW; END $$;
CREATE TRIGGER home_online_admission_revoke_lock BEFORE INSERT ON marketplace.city_commercial_home_online_admission_revocations FOR EACH ROW EXECUTE FUNCTION marketplace.lock_home_online_admission_revocation();
CREATE FUNCTION marketplace.lock_home_online_private_revocation() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
BEGIN
 IF NEW.address_access_review_id IS NOT NULL THEN PERFORM 1 FROM marketplace.city_commercial_home_address_access_reviews WHERE id=NEW.address_access_review_id FOR UPDATE;
 ELSE PERFORM 1 FROM marketplace.city_commercial_home_action_review_packets WHERE id=NEW.action_packet_id FOR UPDATE; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER home_online_private_revoke_lock BEFORE INSERT ON marketplace.city_commercial_home_online_private_revocations FOR EACH ROW EXECUTE FUNCTION marketplace.lock_home_online_private_revocation();
-- Current foundation assessment only. Never returns authorization.
CREATE FUNCTION marketplace.assess_home_online_admission_foundation(p_review uuid,p_build_sha text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE x marketplace.city_commercial_home_online_admission_reviews; r marketplace.city_commercial_home_release_reviews;
 h marketplace.city_commercial_home_quote_scopes; c marketplace.city_commercial_home_contracts;
 s marketplace.city_commercial_offer_scopes; d marketplace.city_commercial_home_dispatch_authorizations;
 q marketplace.city_commercial_delivery_coverage_reviews; courier marketplace.city_commercial_delivery_admissions;
 area marketplace.service_areas; rt marketplace.fulfilment_routes; slot marketplace.fulfilment_slot_capacity;
 oldassessment jsonb; state text:='MISSING_CURRENT_REVIEW';
BEGIN
 SELECT * INTO x FROM marketplace.city_commercial_home_online_admission_reviews WHERE id=p_review FOR SHARE;
 IF FOUND AND x.reviewed_at<=clock_timestamp() AND x.valid_until>clock_timestamp()
 AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_home_online_admission_revocations WHERE review_id=x.id) THEN
 IF x.build_sha IS DISTINCT FROM p_build_sha OR x.database_name<>current_database() OR NOT marketplace.commercial_payment_mode_matches_database(x.mode) THEN state:='BUILD_OR_DATABASE_MISMATCH';
 ELSE
 SELECT * INTO r FROM marketplace.city_commercial_home_release_reviews WHERE id=x.release_review_id FOR SHARE;
 SELECT * INTO h FROM marketplace.city_commercial_home_quote_scopes WHERE id=x.home_scope_id FOR SHARE;
 SELECT * INTO c FROM marketplace.city_commercial_home_contracts WHERE id=x.contract_id FOR SHARE;
 SELECT * INTO s FROM marketplace.city_commercial_offer_scopes WHERE id=h.source_offer_scope_id FOR SHARE;
 SELECT * INTO d FROM marketplace.city_commercial_home_dispatch_authorizations WHERE id=x.dispatch_authorization_id FOR SHARE;
 SELECT * INTO q FROM marketplace.city_commercial_delivery_coverage_reviews WHERE id=x.coverage_review_id FOR SHARE;
 SELECT * INTO courier FROM marketplace.city_commercial_delivery_admissions WHERE id=x.delivery_admission_id FOR SHARE;
 SELECT * INTO area FROM marketplace.service_areas WHERE id=h.delivery_service_area_id FOR SHARE;
 SELECT * INTO rt FROM marketplace.fulfilment_routes WHERE id=x.route_id FOR SHARE;
 SELECT * INTO slot FROM marketplace.fulfilment_slot_capacity WHERE id=x.slot_id FOR SHARE;
 IF num_nonnulls(r.id,h.id,c.id,s.id,d.id,q.id,courier.id,area.id,rt.id,slot.id)<>10
 OR (r.contract_id,r.dispatch_authorization_id,r.mode,r.build_sha,r.bundle_sha256) IS DISTINCT FROM(x.contract_id,x.dispatch_authorization_id,x.mode,x.build_sha,x.exact_bundle_sha256)
 OR (c.home_scope_id,c.slot_id,c.merchant_scope_id,c.mode) IS DISTINCT FROM(x.home_scope_id,x.slot_id,x.merchant_scope_id,x.mode)
 OR (h.home_route_id,h.mode,d.contract_id,d.courier_admission_id,q.admission_id,q.pincode,area.pincode,area.partner_profile_id,area.organisation_id,rt.service_area_id,slot.route_id)
 IS DISTINCT FROM(x.route_id,x.mode,x.contract_id,x.delivery_admission_id,x.delivery_admission_id,x.pincode,x.pincode,courier.partner_profile_id,courier.organisation_id,area.id,x.route_id)
 OR x.valid_until>least(r.expires_at,h.valid_until,c.valid_until,d.valid_until,q.expires_at)
 OR x.reviewed_at<r.reviewed_at OR x.max_orders>q.daily_capacity OR NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_home_slot_reviews sl WHERE sl.slot_id=x.slot_id AND sl.route_id=x.route_id AND sl.service_area_id=area.id AND sl.revoked_at IS NULL AND sl.valid_until>=x.valid_until AND sl.max_delivery_orders>=x.max_orders)
 OR x.exact_bundle_sha256 IS DISTINCT FROM marketplace.city_commercial_home_release_bundle(r.contract_id,r.dispatch_authorization_id,r.return_policy_id)
 THEN state:='EXACT_SCOPE_CHANGED';
 ELSIF x.tech_reviewer_id IN(r.verifier_id,r.finance_id,r.ops_id,courier.actor_user_id) OR x.ops_approver_id IN(r.verifier_id,r.finance_id,courier.actor_user_id)
 OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=x.tech_reviewer_id AND platform_role='SUPER_ADMIN' AND revoked_at IS NULL AND granted_at<=x.reviewed_at)
 OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=x.ops_approver_id AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL AND granted_at<=x.reviewed_at)
 OR EXISTS(SELECT 1 FROM marketplace.organisation_members m WHERE m.user_id IN(x.tech_reviewer_id,x.ops_approver_id) AND m.organisation_id IN(c.seller_org_id,c.delivery_org_id,c.merchant_receiving_org_id,c.commission_org_id,c.merchant_service_org_id,c.tax_liability_org_id) AND m.membership_status='ACTIVE')
 THEN state:='INDEPENDENT_REVIEW_REQUIRED';
 ELSIF NOT marketplace.lock_city_commercial_delivery_admission_current(courier.id) OR NOT marketplace.city_commercial_delivery_coverage_is_reviewed(area.id)
 OR NOT marketplace.lock_commercial_merchant_scope_current(x.merchant_scope_id,c.seller_org_id,x.mode,false)
 OR NOT marketplace.city_commercial_scope_lot_source_current(s.id,h.inventory_lot_id)
 THEN state:='CURRENT_COURIER_MERCHANT_SOURCE_REQUIRED';
 ELSE
 oldassessment:=marketplace.assess_city_commercial_home_release(r.id,x.build_sha);
 IF oldassessment->>'review_status' NOT IN('TEST_EVIDENCE_ONLY','LIVE_RUNTIME_AND_INDEPENDENT_ACTIVATION_REQUIRED') THEN state:='PRIOR_RELEASE_ASSESSMENT_REQUIRED';
 ELSE state:='FOUNDATION_CURRENT_RUNTIME_NOT_AUTHORIZED'; END IF;
 END IF;
 END IF;
 END IF;
 RETURN jsonb_build_object('allowed',false,'live_home_enabled',false,'address_access_enabled',false,'action_packet_apply_enabled',false,'channel','HOME_ONLINE','review_status',state);
END $$;
-- Hard append boundary against trusted manual LIVE insertion as well as legacy
-- API. Future separately reviewed migration must replace this before enabling
-- actual live home; do not remove existing test-only guards.
CREATE FUNCTION marketplace.guard_home_online_live_checkout_closed() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
BEGIN IF NEW.mode='live' THEN RAISE EXCEPTION 'home_online_live_runtime_not_authorized' USING ERRCODE='42501'; END IF; RETURN NEW; END $$;
CREATE TRIGGER home_online_live_checkout_closed BEFORE INSERT ON marketplace.city_commercial_home_checkout_orders FOR EACH ROW EXECUTE FUNCTION marketplace.guard_home_online_live_checkout_closed();
REVOKE ALL ON FUNCTION marketplace.lock_home_online_admission_revocation(),marketplace.lock_home_online_private_revocation(),marketplace.assess_home_online_admission_foundation(uuid,text),marketplace.guard_home_online_live_checkout_closed() FROM PUBLIC,anonymous,authenticated;
COMMIT;
