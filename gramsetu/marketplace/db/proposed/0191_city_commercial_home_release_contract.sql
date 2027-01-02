-- 0191: non-authorizing home commerce release assessment.
-- Nothing consumes this assessment to allow a sale; 0172/0174/0175/0180
-- remain disposable-only. No owner, merchant, credentials, orders or grants created.
BEGIN;
CREATE FUNCTION marketplace.city_commercial_home_release_evidence_shape(p jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT CASE WHEN jsonb_typeof(p)='object' THEN
   (SELECT count(*)=10 AND count(DISTINCT v->>'reference')=10 AND count(DISTINCT v->>'sha256')=10
     AND bool_and(k IN('SELLER_LEGAL_TAX','MERCHANT_PROVIDER_BANK','PRICE_FEES_AGREEMENT','DELIVERY_SITE_CAPACITY',
       'SOURCE_CUSTODY_PACKAGING','PRIVATE_ADDRESS_ACCESS','FAILED_DELIVERY_AND_RECOVERY','RETURN_REFUND_AFTERCARE',
       'HOSTED_SECURITY_REAL_DEVICE_QA','OPS_FINANCE_HANDOVER')
       AND jsonb_typeof(v)='object' AND (SELECT count(*) FROM jsonb_object_keys(v))=2
       AND coalesce(v->>'reference','')~'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       AND coalesce(v->>'sha256','')~'^[0-9a-f]{64}$') FROM jsonb_each(p) e(k,v))
 ELSE false END
$$;
CREATE TABLE marketplace.city_commercial_home_release_reviews(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 contract_id uuid NOT NULL REFERENCES marketplace.city_commercial_home_contracts(id),
 dispatch_authorization_id uuid NOT NULL REFERENCES marketplace.city_commercial_home_dispatch_authorizations(id),
 return_policy_id uuid NOT NULL REFERENCES marketplace.city_commercial_home_return_policies(id),
 mode text NOT NULL CHECK(mode IN('test','live')),
 bundle_sha256 text NOT NULL CHECK(bundle_sha256~'^[0-9a-f]{64}$'),
 build_sha text NOT NULL CHECK(build_sha~'^[0-9a-f]{40}$'),
 evidence jsonb NOT NULL CHECK(marketplace.city_commercial_home_release_evidence_shape(evidence)),
 private_review_reference uuid NOT NULL UNIQUE,
 verifier_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 finance_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 ops_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 reviewed_at timestamptz NOT NULL CHECK(isfinite(reviewed_at)),
 expires_at timestamptz NOT NULL CHECK(isfinite(expires_at)),
 CHECK(reviewed_at<expires_at AND verifier_id<>finance_id AND verifier_id<>ops_id AND finance_id<>ops_id)
);
CREATE TABLE marketplace.city_commercial_home_release_review_revocations(
 review_id uuid PRIMARY KEY REFERENCES marketplace.city_commercial_home_release_reviews(id),
 reason_sha256 text NOT NULL CHECK(reason_sha256~'^[0-9a-f]{64}$'),
 revoked_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE marketplace.city_commercial_home_release_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_commercial_home_release_review_revocations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.city_commercial_home_release_reviews,marketplace.city_commercial_home_release_review_revocations FROM PUBLIC,anonymous,authenticated;
CREATE TRIGGER home_release_review_history BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.city_commercial_home_release_reviews FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();
CREATE TRIGGER home_release_revocation_history BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.city_commercial_home_release_review_revocations FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();
-- Hash exact reviewed contract, source, site/route/slot review, merchant agreement,
-- dispatch and return policy/staff. No buyer address or provider credentials in result.
-- This is a current configuration fingerprint, not proof that an external event occurred.
CREATE FUNCTION marketplace.city_commercial_home_release_bundle(p_contract uuid,p_dispatch uuid,p_return uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
 SELECT encode(sha256(convert_to(jsonb_build_object(
  'contract',to_jsonb(c),'home',to_jsonb(h),'offer',to_jsonb(s),
  'slot_review',to_jsonb(sl),'route',to_jsonb(r),'service_area',to_jsonb(a),
  'slot_window',jsonb_build_array(slot.opens_at,slot.closes_at,slot.slot_status),
  'merchant_scope',to_jsonb(m),'merchant_account',jsonb_build_object('id',ma.id,'mode',ma.mode,'provider',ma.provider,'agreement',ma.agreement_sha256,'sales_enabled',ma.sales_enabled,'verification_enabled',ma.verification_enabled,'revoked_at',ma.revoked_at),
  'dispatch',to_jsonb(d),'courier',to_jsonb(co),'return_policy',to_jsonb(p),
  'return_staff',(SELECT jsonb_agg(to_jsonb(st) ORDER BY st.id) FROM marketplace.city_commercial_home_return_staff st WHERE st.policy_id=p.id)
 )::text,'UTF8')),'hex')
 FROM marketplace.city_commercial_home_contracts c
 JOIN marketplace.city_commercial_home_quote_scopes h ON h.id=c.home_scope_id
 JOIN marketplace.city_commercial_offer_scopes s ON s.id=h.source_offer_scope_id AND s.merchant_scope_id=c.merchant_scope_id
 JOIN marketplace.city_commercial_home_slot_reviews sl ON sl.slot_id=c.slot_id AND sl.route_id=h.home_route_id AND sl.service_area_id=h.delivery_service_area_id
 JOIN marketplace.fulfilment_routes r ON r.id=h.home_route_id AND r.service_area_id=h.delivery_service_area_id
 JOIN marketplace.service_areas a ON a.id=h.delivery_service_area_id AND a.organisation_id=c.delivery_org_id
 JOIN marketplace.fulfilment_slot_capacity slot ON slot.id=c.slot_id AND slot.route_id=r.id
 JOIN marketplace.commercial_merchant_seller_scopes m ON m.id=c.merchant_scope_id AND m.seller_organisation_id=c.seller_org_id AND m.merchant_account_id=c.merchant_account_id
 JOIN marketplace.commercial_merchant_accounts ma ON ma.id=m.merchant_account_id AND ma.mode=c.mode
 JOIN marketplace.city_commercial_home_dispatch_authorizations d ON d.id=p_dispatch AND d.contract_id=c.id
 JOIN marketplace.city_commercial_delivery_admissions co ON co.id=d.courier_admission_id AND co.organisation_id=c.delivery_org_id AND co.partner_profile_id=a.partner_profile_id
 JOIN marketplace.city_commercial_home_return_policies p ON p.id=p_return AND p.contract_id=c.id AND p.home_terms_sha256=c.home_terms_sha256
 WHERE c.id=p_contract AND h.mode=c.mode AND s.mode=c.mode
$$;
-- Deliberately always denies live: an assessment is not a release authority.
-- Exact test packets may be evaluated for completeness without promoting them.
CREATE FUNCTION marketplace.assess_city_commercial_home_release(p_review uuid,p_build_sha text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE x marketplace.city_commercial_home_release_reviews; c marketplace.city_commercial_home_contracts;
 h marketplace.city_commercial_home_quote_scopes; s marketplace.city_commercial_offer_scopes;
 d marketplace.city_commercial_home_dispatch_authorizations; p marketplace.city_commercial_home_return_policies;
 member marketplace.organisation_members; courier marketplace.city_commercial_delivery_admissions;
 pk marketplace.partner_pickup_site_approvals; loc marketplace.inventory_locations; status text;
BEGIN
 SELECT * INTO x FROM marketplace.city_commercial_home_release_reviews WHERE id=p_review;
 status:='MISSING_CURRENT_REVIEW';
 IF x.id IS NULL OR x.reviewed_at>clock_timestamp() OR x.expires_at<=clock_timestamp() OR EXISTS(SELECT FROM marketplace.city_commercial_home_release_review_revocations WHERE review_id=x.id) THEN NULL;
 ELSIF x.build_sha IS DISTINCT FROM p_build_sha THEN status:='BUILD_MISMATCH';
 ELSIF (x.mode='test')<>(current_database()~'^gramsetu_stock_test_[0-9a-f]{12}$') THEN status:='ENVIRONMENT_MISMATCH';
 ELSE
  SELECT * INTO c FROM marketplace.city_commercial_home_contracts WHERE id=x.contract_id;
  SELECT * INTO h FROM marketplace.city_commercial_home_quote_scopes WHERE id=c.home_scope_id;
  SELECT * INTO s FROM marketplace.city_commercial_offer_scopes WHERE id=h.source_offer_scope_id;
  SELECT * INTO d FROM marketplace.city_commercial_home_dispatch_authorizations WHERE id=x.dispatch_authorization_id AND contract_id=c.id;
  SELECT * INTO p FROM marketplace.city_commercial_home_return_policies WHERE id=x.return_policy_id AND contract_id=c.id;
  SELECT * INTO member FROM marketplace.organisation_members WHERE id=d.seller_member_id AND organisation_id=c.seller_org_id AND membership_status='ACTIVE' AND member_role IN('OWNER','ADMIN','SELLER_OPERATOR','INVENTORY_OPERATOR');
  SELECT * INTO courier FROM marketplace.city_commercial_delivery_admissions WHERE id=d.courier_admission_id AND organisation_id=c.delivery_org_id;
  SELECT * INTO pk FROM marketplace.partner_pickup_site_approvals WHERE id=s.pickup_approval_id AND approval_status='VERIFIED';
  SELECT * INTO loc FROM marketplace.inventory_locations WHERE id=pk.pickup_location_id;
  IF c.id IS NULL OR c.mode<>x.mode OR x.bundle_sha256 IS DISTINCT FROM marketplace.city_commercial_home_release_bundle(x.contract_id,x.dispatch_authorization_id,x.return_policy_id) THEN status:='SCOPE_OR_REVIEW_CHANGED';
  ELSIF NOT EXISTS(SELECT FROM marketplace.platform_roles WHERE user_id=x.verifier_id AND platform_role='VERIFIER' AND revoked_at IS NULL AND granted_at<=x.reviewed_at)
     OR NOT EXISTS(SELECT FROM marketplace.platform_roles WHERE user_id=x.finance_id AND platform_role='FINANCE' AND revoked_at IS NULL AND granted_at<=x.reviewed_at)
     OR NOT EXISTS(SELECT FROM marketplace.platform_roles WHERE user_id=x.ops_id AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL AND granted_at<=x.reviewed_at)
     OR EXISTS(SELECT FROM marketplace.organisation_members WHERE user_id IN(x.verifier_id,x.finance_id,x.ops_id) AND organisation_id IN(c.seller_org_id,c.delivery_org_id,c.merchant_receiving_org_id,c.commission_org_id,c.merchant_service_org_id,c.tax_liability_org_id,loc.organisation_id) AND membership_status='ACTIVE')
     OR member.id IS NULL OR courier.id IS NULL OR member.user_id=courier.actor_user_id OR member.user_id IN(x.verifier_id,x.finance_id,x.ops_id) OR courier.actor_user_id IN(x.verifier_id,x.finance_id,x.ops_id)
     OR NOT marketplace.lock_city_commercial_delivery_admission_current(courier.id) THEN status:='INDEPENDENT_REVIEW_OR_STAFF_REQUIRED';
  ELSIF c.revoked_at IS NOT NULL OR h.revoked_at IS NOT NULL OR d.revoked_at IS NOT NULL OR least(c.valid_until,h.valid_until,s.valid_until,d.valid_until,p.valid_until)<=clock_timestamp()
     OR x.reviewed_at<greatest(c.approved_at,d.approved_at,p.recorded_at)
     OR x.expires_at>least(c.valid_until,h.valid_until,s.valid_until,d.valid_until,p.valid_until)
     OR NOT EXISTS(SELECT FROM marketplace.city_commercial_home_slot_reviews sl WHERE sl.slot_id=c.slot_id AND sl.revoked_at IS NULL AND sl.valid_until>=x.expires_at)
     OR NOT marketplace.city_commercial_offer_scope_is_current(s.id,false)
     OR NOT marketplace.lock_commercial_merchant_scope_current(c.merchant_scope_id,c.seller_org_id,c.mode,false)
     OR c.seller_per_unit_minor+c.commission_per_unit_minor+c.merchant_per_unit_minor<>s.unit_price_minor OR c.tax_per_unit_minor<>s.tax_per_unit_minor
     OR c.delivery_partner_fee_minor+c.merchant_delivery_fee_minor<>h.delivery_fee_minor
     OR p.delivery_fee_refund_rule='REVIEW_REQUIRED'
     OR loc.id IS NULL
     OR NOT EXISTS(SELECT FROM marketplace.city_commercial_home_return_staff st JOIN marketplace.organisation_members m ON m.id=st.member_id WHERE st.policy_id=p.id AND st.operation='REVIEW' AND st.revoked_at IS NULL AND st.approved_at<=x.reviewed_at AND st.valid_until>=x.expires_at AND m.organisation_id=c.seller_org_id AND m.membership_status='ACTIVE' AND m.user_id NOT IN(x.verifier_id,x.finance_id,x.ops_id))
     OR NOT EXISTS(SELECT FROM marketplace.city_commercial_home_return_staff st JOIN marketplace.organisation_members m ON m.id=st.member_id WHERE st.policy_id=p.id AND st.operation='RECEIVE' AND st.revoked_at IS NULL AND st.approved_at<=x.reviewed_at AND st.valid_until>=x.expires_at AND m.organisation_id=loc.organisation_id AND m.membership_status='ACTIVE' AND m.user_id NOT IN(x.verifier_id,x.finance_id,x.ops_id,member.user_id,courier.actor_user_id)) THEN status:='CURRENT_COMMERCIAL_TERMS_OR_AFTERCARE_REQUIRED';
  ELSIF x.mode='test' THEN status:='TEST_EVIDENCE_ONLY';
  ELSE status:='LIVE_RUNTIME_AND_INDEPENDENT_ACTIVATION_REQUIRED';
  END IF;
 END IF;
 RETURN jsonb_build_object('allowed',false,'live_home_enabled',false,'review_status',status,
 'required_runtime_gates',jsonb_build_array('LIVE_CHECKOUT_AND_PROVIDER_CAPTURE','ENCRYPTED_ASSIGNED_ADDRESS_ACCESS','REAL_COURIER_CUSTODY_AND_FAILED_DELIVERY','LIVE_CANCELLATION_AND_RETURN_REFUND','LIVE_SETTLEMENT_AND_FISCAL_RECEIPT','HOSTED_EXACT_BUILD_QA_AND_TECH_OPS_RELEASE'));
END $$;
REVOKE ALL ON FUNCTION marketplace.city_commercial_home_release_evidence_shape(jsonb),marketplace.city_commercial_home_release_bundle(uuid,uuid,uuid),marketplace.assess_city_commercial_home_release(uuid,text) FROM PUBLIC,anonymous,authenticated;
COMMIT;
