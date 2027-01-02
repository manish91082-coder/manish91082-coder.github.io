-- Additive proposal only; retain frozen 0211.
BEGIN;
DO $$ DECLARE actual text; BEGIN
 SELECT encode(sha256(convert_to(prosrc,'UTF8')),'hex') INTO actual
 FROM pg_catalog.pg_proc WHERE oid=to_regprocedure('marketplace.assess_home_online_admission_foundation(uuid,text)');
 IF actual IS DISTINCT FROM '8875a748ec571805321f5f90d7e23c80b36b93492ad73f0bf66613ebb2659ac5' THEN RAISE EXCEPTION '0214_exact_0211_assessment_body_required' USING ERRCODE='55000'; END IF;
END $$;
CREATE OR REPLACE FUNCTION marketplace.assess_home_online_admission_foundation(p_review uuid,p_build_sha text)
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
 IF coalesce(oldassessment->>'review_status','') NOT IN('TEST_EVIDENCE_ONLY','LIVE_RUNTIME_AND_INDEPENDENT_ACTIVATION_REQUIRED') THEN state:='PRIOR_RELEASE_ASSESSMENT_REQUIRED';
 ELSE state:='FOUNDATION_CURRENT_RUNTIME_NOT_AUTHORIZED'; END IF;
 END IF;
 END IF;
 END IF;
 RETURN jsonb_build_object('allowed',false,'live_home_enabled',false,'address_access_enabled',false,'action_packet_apply_enabled',false,'channel','HOME_ONLINE','review_status',state);
END $$;
REVOKE ALL ON FUNCTION marketplace.assess_home_online_admission_foundation(uuid,text) FROM PUBLIC,anonymous,authenticated;
COMMIT;
