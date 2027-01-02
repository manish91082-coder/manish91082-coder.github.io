-- 0216: independently reviewed cash-channel foundation; never activates.
-- CENTER_CASH is pre-delivery cash at an authorized center; HOME_COD is
-- payment on physical home delivery, not prepayment, not a provider capture.
-- No live receipt, journal, collection, payout, payment or release API.
BEGIN;
CREATE TABLE marketplace.city_commercial_cash_channel_reviews(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 mode text NOT NULL CHECK(mode IN('test','live')),
 channel text NOT NULL CHECK(channel IN('CENTER_CASH','HOME_COD')),
 offer_scope_id uuid NOT NULL REFERENCES marketplace.city_commercial_offer_scopes(id),
 center_policy_id uuid REFERENCES marketplace.city_commercial_center_cash_policies(id),
 center_review_id uuid REFERENCES marketplace.city_commercial_center_cash_release_reviews(id),
 center_authorization_id uuid REFERENCES marketplace.city_commercial_center_cash_authorizations(id),
 home_review_id uuid REFERENCES marketplace.city_commercial_home_release_reviews(id),
 home_scope_id uuid REFERENCES marketplace.city_commercial_home_quote_scopes(id),
 home_contract_id uuid REFERENCES marketplace.city_commercial_home_contracts(id),
 home_route_id uuid REFERENCES marketplace.fulfilment_routes(id),
 home_slot_id uuid REFERENCES marketplace.fulfilment_slot_capacity(id),
 courier_admission_id uuid REFERENCES marketplace.city_commercial_delivery_admissions(id),
 coverage_review_id uuid REFERENCES marketplace.city_commercial_delivery_coverage_reviews(id),
 collection_location_id uuid NOT NULL REFERENCES marketplace.inventory_locations(id),
 reconciliation_location_id uuid NOT NULL REFERENCES marketplace.inventory_locations(id),
 cash_collecting_org_id uuid NOT NULL REFERENCES marketplace.organisations(id),
 cash_liability_org_id uuid NOT NULL REFERENCES marketplace.organisations(id),
 receipt_issuer_org_id uuid NOT NULL REFERENCES marketplace.organisations(id),
 refund_liability_org_id uuid NOT NULL REFERENCES marketplace.organisations(id),
 collector_member_id uuid NOT NULL REFERENCES marketplace.organisation_members(id),
 cash_receiver_member_id uuid NOT NULL REFERENCES marketplace.organisation_members(id),
 finance_reviewer_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 ops_approver_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 tech_reviewer_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 pincode text NOT NULL CHECK(pincode~'^[1-9][0-9]{5}$'),
 database_name text NOT NULL,
 build_sha text NOT NULL CHECK(build_sha~'^[0-9a-f]{40}$'),
 terms_sha256 text NOT NULL CHECK(terms_sha256~'^[0-9a-f]{64}$'),
 currency char(3) NOT NULL DEFAULT 'INR' CHECK(currency='INR'),
 max_order_minor bigint NOT NULL CHECK(max_order_minor BETWEEN 100 AND 999999999),
 max_shift_minor bigint NOT NULL CHECK(max_shift_minor BETWEEN max_order_minor AND 999999999),
 max_shift_orders integer NOT NULL CHECK(max_shift_orders BETWEEN 1 AND 500),
 shift_opens_at timestamptz NOT NULL, shift_closes_at timestamptz NOT NULL,
 private_ledger_reference uuid NOT NULL UNIQUE,
 ledger_binding_sha256 text NOT NULL CHECK(ledger_binding_sha256~'^[0-9a-f]{64}$'),
 private_release_reference uuid NOT NULL UNIQUE,
 release_evidence_sha256 text NOT NULL CHECK(release_evidence_sha256~'^[0-9a-f]{64}$'),
 legal_fiscal_sha256 text NOT NULL CHECK(legal_fiscal_sha256~'^[0-9a-f]{64}$'),
 cash_custody_sha256 text NOT NULL CHECK(cash_custody_sha256~'^[0-9a-f]{64}$'),
 failed_attempt_sha256 text NOT NULL CHECK(failed_attempt_sha256~'^[0-9a-f]{64}$'),
 cash_refund_sha256 text NOT NULL CHECK(cash_refund_sha256~'^[0-9a-f]{64}$'),
 bank_reconciliation_sha256 text NOT NULL CHECK(bank_reconciliation_sha256~'^[0-9a-f]{64}$'),
 reviewed_at timestamptz NOT NULL DEFAULT clock_timestamp(), valid_until timestamptz NOT NULL,
 CHECK(collector_member_id<>cash_receiver_member_id AND finance_reviewer_id<>ops_approver_id AND tech_reviewer_id NOT IN(finance_reviewer_id,ops_approver_id)),
 CHECK(isfinite(shift_opens_at) AND isfinite(shift_closes_at) AND isfinite(reviewed_at) AND isfinite(valid_until)
 AND reviewed_at<valid_until AND reviewed_at<=shift_opens_at AND shift_opens_at<shift_closes_at AND shift_closes_at<=valid_until AND shift_closes_at<=shift_opens_at+interval '1 day'),
 CHECK((channel='CENTER_CASH' AND num_nonnulls(center_policy_id,center_review_id,center_authorization_id)=3
 AND num_nonnulls(home_review_id,home_scope_id,home_contract_id,home_route_id,home_slot_id,courier_admission_id,coverage_review_id)=0)
 OR (channel='HOME_COD' AND num_nonnulls(center_policy_id,center_review_id,center_authorization_id)=0
 AND num_nonnulls(home_review_id,home_scope_id,home_contract_id,home_route_id,home_slot_id,courier_admission_id,coverage_review_id)=7)));
CREATE TABLE marketplace.city_commercial_cash_channel_revocations(
 review_id uuid PRIMARY KEY REFERENCES marketplace.city_commercial_cash_channel_reviews(id),
 revoked_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 reason_sha256 text NOT NULL CHECK(reason_sha256~'^[0-9a-f]{64}$'));
-- Reserved private evidence shape, not an accounting entry, payment, receipt
-- or proof a physical event occurred. A future trusted importer must hash
-- actual retained evidence; no client raw hash, no consumer or application API.
CREATE TABLE marketplace.city_commercial_cash_channel_action_reviews(
 id uuid PRIMARY KEY,
 review_id uuid NOT NULL REFERENCES marketplace.city_commercial_cash_channel_reviews(id),
 order_id uuid NOT NULL REFERENCES marketplace.orders(id),
 assignment_id uuid REFERENCES marketplace.partner_assignments(id),
 operation text NOT NULL CHECK(operation IN('COLLECTED','FAILED_ATTEMPT','COUNTED','FINANCE_MATCHED','FINANCE_DISCREPANCY','REFUND_REVIEW')),
 actor_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 independent_reviewer_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 expected_minor bigint NOT NULL CHECK(expected_minor BETWEEN 100 AND 999999999),
 observed_minor bigint NOT NULL CHECK(observed_minor BETWEEN 0 AND 999999999),
 evidence_reference uuid NOT NULL UNIQUE,
 evidence_sha256 text NOT NULL CHECK(evidence_sha256~'^[0-9a-f]{64}$'),
 reviewed_at timestamptz NOT NULL DEFAULT clock_timestamp(), expires_at timestamptz NOT NULL,
 CHECK(actor_id<>independent_reviewer_id AND isfinite(reviewed_at) AND isfinite(expires_at) AND expires_at>reviewed_at AND expires_at<=reviewed_at+interval '30 minutes'),
 CHECK(operation<>'FAILED_ATTEMPT' OR (assignment_id IS NOT NULL AND observed_minor=0)),
 -- A previous collection/count may disagree even when Finance observes the
 -- expected amount. Future canonical journal must evaluate all stages.
 CHECK(operation<>'FINANCE_MATCHED' OR observed_minor=expected_minor));
CREATE TABLE marketplace.city_commercial_cash_channel_action_revocations(
 action_id uuid PRIMARY KEY REFERENCES marketplace.city_commercial_cash_channel_action_reviews(id),
 revoked_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 reason_sha256 text NOT NULL CHECK(reason_sha256~'^[0-9a-f]{64}$'));
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['city_commercial_cash_channel_reviews','city_commercial_cash_channel_revocations','city_commercial_cash_channel_action_reviews','city_commercial_cash_channel_action_revocations'] LOOP
 EXECUTE format('ALTER TABLE marketplace.%I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('ALTER TABLE marketplace.%I FORCE ROW LEVEL SECURITY',t);
 EXECUTE format('REVOKE ALL ON marketplace.%I FROM PUBLIC,anonymous,authenticated',t);
 EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.%I FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite()',t||'_history',t);
 END LOOP;
END $$;
CREATE FUNCTION marketplace.lock_cash_channel_review_revocation() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
BEGIN PERFORM 1 FROM marketplace.city_commercial_cash_channel_reviews WHERE id=NEW.review_id FOR UPDATE; RETURN NEW; END $$;
CREATE TRIGGER cash_channel_review_revoke_lock BEFORE INSERT ON marketplace.city_commercial_cash_channel_revocations FOR EACH ROW EXECUTE FUNCTION marketplace.lock_cash_channel_review_revocation();
CREATE FUNCTION marketplace.lock_cash_channel_action_revocation() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
BEGIN PERFORM 1 FROM marketplace.city_commercial_cash_channel_action_reviews WHERE id=NEW.action_id FOR UPDATE; RETURN NEW; END $$;
CREATE TRIGGER cash_channel_action_revoke_lock BEFORE INSERT ON marketplace.city_commercial_cash_channel_action_revocations FOR EACH ROW EXECUTE FUNCTION marketplace.lock_cash_channel_action_revocation();
CREATE FUNCTION marketplace.assess_city_commercial_cash_channel_foundation(p_review uuid,p_build_sha text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE x marketplace.city_commercial_cash_channel_reviews; s marketplace.city_commercial_offer_scopes;
 collector marketplace.organisation_members; receiver marketplace.organisation_members;
 p marketplace.city_commercial_center_cash_policies; r marketplace.city_commercial_center_cash_release_reviews; a marketplace.city_commercial_center_cash_authorizations;
 h marketplace.city_commercial_home_quote_scopes; c marketplace.city_commercial_home_contracts; hr marketplace.city_commercial_home_release_reviews;
 co marketplace.city_commercial_delivery_admissions; cv marketplace.city_commercial_delivery_coverage_reviews;
 verdict jsonb; state text:='MISSING_CURRENT_REVIEW'; seller uuid;
BEGIN
 SELECT * INTO x FROM marketplace.city_commercial_cash_channel_reviews WHERE id=p_review FOR SHARE;
 IF FOUND AND x.reviewed_at<=clock_timestamp() AND x.valid_until>clock_timestamp() AND x.shift_closes_at>clock_timestamp()
 AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_cash_channel_revocations WHERE review_id=x.id) THEN
 IF x.database_name<>current_database() OR x.build_sha IS DISTINCT FROM p_build_sha OR NOT marketplace.commercial_payment_mode_matches_database(x.mode) THEN state:='BUILD_OR_DATABASE_MISMATCH';
 ELSE
 SELECT * INTO s FROM marketplace.city_commercial_offer_scopes WHERE id=x.offer_scope_id FOR SHARE;
 SELECT organisation_id INTO seller FROM marketplace.seller_listings WHERE id=s.listing_id FOR SHARE;
 SELECT * INTO collector FROM marketplace.organisation_members WHERE id=x.collector_member_id AND organisation_id=x.cash_collecting_org_id AND membership_status='ACTIVE' AND member_role IN('OWNER','ADMIN','PARTNER_OPERATOR') FOR SHARE;
 SELECT * INTO receiver FROM marketplace.organisation_members WHERE id=x.cash_receiver_member_id AND organisation_id=x.cash_liability_org_id AND membership_status='ACTIVE' AND member_role IN('OWNER','ADMIN','PARTNER_OPERATOR') FOR SHARE;
 IF s.id IS NULL OR seller IS NULL OR s.mode<>x.mode OR x.receipt_issuer_org_id<>seller OR x.refund_liability_org_id<>seller
 OR x.valid_until>s.valid_until OR s.revoked_at IS NOT NULL OR x.pincode<>s.pincode
 OR collector.id IS NULL OR receiver.id IS NULL OR collector.user_id=receiver.user_id
 OR collector.user_id IN(x.finance_reviewer_id,x.ops_approver_id,x.tech_reviewer_id) OR receiver.user_id IN(x.finance_reviewer_id,x.ops_approver_id,x.tech_reviewer_id)
 OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=x.finance_reviewer_id AND platform_role='FINANCE' AND revoked_at IS NULL AND granted_at<=x.reviewed_at)
 OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=x.ops_approver_id AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL AND granted_at<=x.reviewed_at)
 OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=x.tech_reviewer_id AND platform_role='SUPER_ADMIN' AND revoked_at IS NULL AND granted_at<=x.reviewed_at)
 OR EXISTS(SELECT 1 FROM marketplace.organisation_members WHERE organisation_id IN(seller,x.cash_collecting_org_id,x.cash_liability_org_id) AND user_id IN(x.finance_reviewer_id,x.ops_approver_id,x.tech_reviewer_id) AND membership_status='ACTIVE')
 OR NOT EXISTS(SELECT 1 FROM marketplace.inventory_locations WHERE id=x.reconciliation_location_id AND organisation_id=x.cash_liability_org_id AND location_status='ACTIVE' AND pincode=x.pincode)
 OR NOT EXISTS(SELECT 1 FROM marketplace.organisations WHERE id=x.cash_liability_org_id AND organisation_status IN('ACTIVE','VERIFIED') AND nullif(btrim(legal_name),'') IS NOT NULL)
 THEN state:='EXACT_SCOPE_OR_INDEPENDENT_CASH_ROLES_REQUIRED';
 ELSIF x.channel='CENTER_CASH' THEN
 SELECT * INTO p FROM marketplace.city_commercial_center_cash_policies WHERE id=x.center_policy_id FOR SHARE;
 SELECT * INTO r FROM marketplace.city_commercial_center_cash_release_reviews WHERE id=x.center_review_id FOR SHARE;
 SELECT * INTO a FROM marketplace.city_commercial_center_cash_authorizations WHERE id=x.center_authorization_id FOR SHARE;
 IF num_nonnulls(p.id,r.id,a.id)<>3 OR (p.offer_scope_id,p.mode,p.terms_sha256,p.collector_member_id,p.receiver_member_id,p.finance_reviewer_id,p.ops_approver_id,p.cash_collecting_org_id,p.cash_liability_org_id,p.receipt_issuer_id,p.refund_liability_org_id)
 IS DISTINCT FROM(x.offer_scope_id,x.mode,x.terms_sha256,x.collector_member_id,x.cash_receiver_member_id,x.finance_reviewer_id,x.ops_approver_id,x.cash_collecting_org_id,x.cash_liability_org_id,x.receipt_issuer_org_id,x.refund_liability_org_id)
 OR (a.offer_scope_id,a.pickup_approval_id,a.collector_member_id,a.receiver_member_id,a.finance_reviewer_id,a.ops_approver_id) IS DISTINCT FROM(p.offer_scope_id,p.pickup_approval_id,p.collector_member_id,p.receiver_member_id,p.finance_reviewer_id,p.ops_approver_id)
 OR r.policy_id<>p.id OR r.revoked_at IS NOT NULL OR x.reviewed_at<r.reviewed_at OR x.valid_until>least(p.valid_until,r.expires_at,a.valid_until)
 OR x.max_order_minor>least(p.max_cash_minor,a.max_amount_minor)
 OR NOT a.enabled OR a.revoked_at IS NOT NULL OR x.collection_location_id<>x.reconciliation_location_id OR NOT EXISTS(SELECT 1 FROM marketplace.partner_pickup_site_approvals WHERE id=p.pickup_approval_id AND pickup_location_id=x.collection_location_id AND approval_status='VERIFIED')
 THEN state:='CENTER_CASH_EXACT_PREDECESSOR_REQUIRED';
 ELSE verdict:=marketplace.city_commercial_center_cash_release_gate(p.id);
 IF coalesce(verdict->>'status','') NOT IN('TEST_LIABILITY_RECEIPT_ONLY','LIVE_CASH_RUNTIME_AFTERCARE_BANK_RELEASE_REQUIRED') THEN state:='CENTER_CASH_CURRENT_POLICY_REQUIRED';
 ELSIF NOT marketplace.city_commercial_scope_source_current(s.id) THEN state:='CENTER_CASH_CURRENT_SOURCE_REQUIRED';
 ELSE state:='CENTER_CASH_REVIEWED_RUNTIME_NOT_AUTHORIZED'; END IF; END IF;
 ELSE
 SELECT * INTO h FROM marketplace.city_commercial_home_quote_scopes WHERE id=x.home_scope_id FOR SHARE;
 SELECT * INTO c FROM marketplace.city_commercial_home_contracts WHERE id=x.home_contract_id FOR SHARE;
 SELECT * INTO hr FROM marketplace.city_commercial_home_release_reviews WHERE id=x.home_review_id FOR SHARE;
 SELECT * INTO co FROM marketplace.city_commercial_delivery_admissions WHERE id=x.courier_admission_id FOR SHARE;
 SELECT * INTO cv FROM marketplace.city_commercial_delivery_coverage_reviews WHERE id=x.coverage_review_id FOR SHARE;
 IF num_nonnulls(h.id,c.id,hr.id,co.id,cv.id)<>5 OR (h.source_offer_scope_id,h.mode,h.home_terms_sha256,h.home_route_id,c.home_scope_id,c.slot_id,c.delivery_org_id,hr.contract_id,hr.mode,cv.admission_id,cv.pincode,co.actor_user_id,co.organisation_id,co.inventory_location_id)
 IS DISTINCT FROM(x.offer_scope_id,x.mode,x.terms_sha256,x.home_route_id,x.home_scope_id,x.home_slot_id,x.cash_collecting_org_id,x.home_contract_id,x.mode,x.courier_admission_id,x.pincode,collector.user_id,x.cash_collecting_org_id,x.collection_location_id)
 OR x.reviewed_at<hr.reviewed_at OR x.valid_until>least(hr.expires_at,h.valid_until,c.valid_until,cv.expires_at)
 OR x.max_shift_orders>cv.daily_capacity OR NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_home_slot_reviews sl WHERE sl.slot_id=x.home_slot_id AND sl.route_id=x.home_route_id AND sl.service_area_id=h.delivery_service_area_id AND sl.revoked_at IS NULL AND sl.valid_until>=x.valid_until AND sl.max_delivery_orders>=x.max_shift_orders)
 OR NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_delivery_coverage_approvals approval_row JOIN marketplace.service_areas area ON area.id=approval_row.service_area_id WHERE approval_row.review_id=cv.id AND area.id=h.delivery_service_area_id AND area.partner_profile_id=co.partner_profile_id AND area.pincode=x.pincode)
 OR NOT EXISTS(SELECT 1 FROM marketplace.partner_profiles pp WHERE pp.organisation_id=x.cash_liability_org_id AND pp.partner_type='LOCAL_STORE' AND pp.capability_status='ACTIVE' AND marketplace.lock_city_commercial_franchise_current(pp.id,x.reconciliation_location_id))
 OR NOT marketplace.lock_city_commercial_delivery_admission_current(co.id) OR NOT marketplace.city_commercial_delivery_coverage_is_reviewed(h.delivery_service_area_id)
 OR NOT marketplace.city_commercial_scope_lot_source_current(s.id,h.inventory_lot_id)
 THEN state:='HOME_COD_EXACT_ROUTE_COURIER_SOURCE_REQUIRED';
 ELSE verdict:=marketplace.assess_city_commercial_home_release(hr.id,x.build_sha);
 IF coalesce(verdict->>'review_status','') NOT IN('TEST_EVIDENCE_ONLY','LIVE_RUNTIME_AND_INDEPENDENT_ACTIVATION_REQUIRED') THEN state:='HOME_COD_PREDECESSOR_REVIEW_REQUIRED';
 ELSE state:='HOME_COD_REVIEWED_RUNTIME_NOT_AUTHORIZED'; END IF; END IF;
 END IF;
 END IF;
 END IF;
 RETURN jsonb_build_object('allowed',false,'real_cash_enabled',false,'home_cod_enabled',false,'receipt_issuance_enabled',false,'ledger_posting_enabled',false,'release_status',state);
END $$;
-- Canonical center-cash append boundary remains TEST-only even if a future
-- caller or trusted process accidentally bypasses the existing RPC guard.
CREATE FUNCTION marketplace.guard_cash_center_live_append_closed() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
BEGIN
 IF NOT marketplace.commercial_payment_mode_matches_database('test') OR NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_checkout_orders WHERE order_id=NEW.order_id AND mode='test') THEN
 RAISE EXCEPTION 'center_cash_live_runtime_not_authorized' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER center_cash_live_append_closed BEFORE INSERT ON marketplace.city_commercial_center_cash_orders FOR EACH ROW EXECUTE FUNCTION marketplace.guard_cash_center_live_append_closed();
REVOKE ALL ON FUNCTION marketplace.lock_cash_channel_review_revocation(),marketplace.lock_cash_channel_action_revocation(),marketplace.assess_city_commercial_cash_channel_foundation(uuid,text),marketplace.guard_cash_center_live_append_closed() FROM PUBLIC,anonymous,authenticated;
COMMIT;
