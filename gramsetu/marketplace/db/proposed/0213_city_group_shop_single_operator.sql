-- Decision 37: keep the enrolled operator as the sole storefront operator
-- for an SHG/FPO seller. Ordinary sellers keep their existing role model.
BEGIN;

CREATE FUNCTION marketplace.city_commercial_group_shop_operator(p_organisation_id uuid)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
 SELECT e.applicant_id
 FROM marketplace.city_commercial_pending_role_bindings b
 JOIN marketplace.city_commercial_enrollments e ON e.id=b.enrollment_id AND e.role='SELLER'
 JOIN marketplace.registration_intakes i ON i.id=e.intake_id AND i.applicant_user_id=e.applicant_id
  AND i.organisation_id=b.organisation_id AND i.application_type='SELLER'
 WHERE b.organisation_id=p_organisation_id AND b.requested_role='SELLER'
  AND i.intake_payload#>>'{organisation,organisation_type}' IN ('SHG','FPO')
$$;

CREATE FUNCTION marketplace.guard_city_commercial_group_shop_operator() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE approved_operator uuid;
BEGIN
 IF NEW.membership_status='ACTIVE' AND NEW.member_role IN ('OWNER','ADMIN','SELLER_OPERATOR') THEN
  approved_operator:=marketplace.city_commercial_group_shop_operator(NEW.organisation_id);
  IF approved_operator IS NOT NULL AND NEW.user_id<>approved_operator THEN
   RAISE EXCEPTION 'city_group_shop_single_approved_operator_required' USING ERRCODE='55000';
  END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER city_commercial_group_shop_operator_guard
 BEFORE INSERT OR UPDATE OF organisation_id,user_id,member_role,membership_status ON marketplace.organisation_members
 FOR EACH ROW EXECUTE FUNCTION marketplace.guard_city_commercial_group_shop_operator();

-- A previously provisioned duplicate disables the capability for review.
-- Retain all membership and application history, including conflicting rows.
CREATE OR REPLACE FUNCTION marketplace.city_commercial_actor_activation_is_current(p_activation_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
 SELECT EXISTS(
  SELECT 1 FROM marketplace.city_commercial_actor_activations x
  JOIN marketplace.city_commercial_enrollments e ON e.id=x.enrollment_id AND e.applicant_id=x.actor_user_id AND e.role=x.role
  JOIN marketplace.city_commercial_enrollment_policies policy ON policy.id=e.policy_id AND policy.role=e.role AND policy.enabled
   AND policy.revoked_at IS NULL AND policy.effective_at<=statement_timestamp()
  JOIN marketplace.city_commercial_identity_proofs identity ON identity.id=x.identity_proof_id AND identity.enrollment_id=e.id
   AND identity.verified_user_id=e.applicant_id AND identity.revoked_at IS NULL
   AND identity.verified_at<=statement_timestamp() AND identity.expires_at>statement_timestamp()
  WHERE x.id=p_activation_id AND (
   (x.role='BUYER' AND EXISTS(SELECT 1 FROM marketplace.customer_profiles c WHERE c.id=x.customer_profile_id AND c.user_id=e.applicant_id))
   OR (x.role<>'BUYER' AND EXISTS(
    SELECT 1 FROM marketplace.city_commercial_pending_role_bindings b
    JOIN marketplace.city_commercial_role_attestations a ON a.enrollment_id=b.enrollment_id
    JOIN marketplace.registration_intakes i ON i.id=e.intake_id AND i.applicant_user_id=e.applicant_id
     AND i.organisation_id=b.organisation_id AND i.application_status='APPROVED_IN_PRINCIPLE'
    JOIN marketplace.city_commercial_evidence_manifests manifest ON manifest.enrollment_id=e.id
     AND manifest.manifest_sha256=a.private_evidence_manifest_sha256 AND manifest.revoked_at IS NULL AND manifest.expires_at>statement_timestamp()
    JOIN marketplace.city_commercial_activation_site_reviews site ON site.id=x.site_review_id AND site.enrollment_id=e.id
     AND site.evidence_manifest_id=manifest.id AND site.verifier_id=a.verifier_id AND site.revoked_at IS NULL
     AND site.verified_at<=statement_timestamp() AND site.expires_at>statement_timestamp()
    JOIN marketplace.organisations org ON org.id=b.organisation_id AND org.id=x.organisation_id AND org.organisation_status IN ('VERIFIED','ACTIVE')
    JOIN marketplace.organisation_members member ON member.organisation_id=org.id AND member.user_id=e.applicant_id
     AND member.membership_status='ACTIVE'
     AND member.member_role=CASE WHEN x.role IN ('FRANCHISE','DISTRIBUTOR') THEN 'PARTNER_OPERATOR' ELSE 'OWNER' END
    JOIN marketplace.inventory_locations location ON location.id=x.inventory_location_id AND location.organisation_id=org.id
     AND location.location_status='ACTIVE' AND (location.location_name,location.district,location.village,location.pincode)
     IS NOT DISTINCT FROM (site.site_name,site.district,site.village,site.pincode)
    WHERE b.enrollment_id=e.id AND b.requested_role=x.role AND a.verifier_id NOT IN (x.approved_by,b.approved_by,e.applicant_id)
     AND EXISTS(SELECT 1 FROM marketplace.platform_roles r WHERE r.user_id=a.verifier_id AND r.platform_role='VERIFIER' AND r.revoked_at IS NULL)
     AND EXISTS(SELECT 1 FROM marketplace.platform_roles r WHERE r.user_id=b.approved_by AND r.platform_role='OPERATIONS_ADMIN' AND r.revoked_at IS NULL)
     AND EXISTS(SELECT 1 FROM marketplace.platform_roles r WHERE r.user_id=x.approved_by AND r.platform_role='OPERATIONS_ADMIN' AND r.revoked_at IS NULL)
     AND a.review_event_id=(SELECT r.id FROM marketplace.registration_review_events r WHERE r.registration_intake_id=i.id
       AND r.event_type='APPROVED_IN_PRINCIPLE' AND r.decision_code='PRELIMINARY_REVIEW_PASSED' ORDER BY r.created_at DESC,r.id DESC LIMIT 1)
     AND CASE x.role
      WHEN 'SELLER' THEN org.organisation_type='SELLER'
       AND (marketplace.city_commercial_group_shop_operator(org.id) IS NULL OR NOT EXISTS(
        SELECT 1 FROM marketplace.organisation_members extra
        WHERE extra.organisation_id=org.id AND extra.user_id<>e.applicant_id AND extra.membership_status='ACTIVE'
         AND extra.member_role IN ('OWNER','ADMIN','SELLER_OPERATOR')
       )) AND EXISTS(SELECT 1 FROM marketplace.seller_profiles profile
         WHERE profile.organisation_id=org.id AND profile.verification_status='VERIFIED')
      WHEN 'PRODUCER' THEN org.organisation_type IN ('PRODUCER','SHG','FPO','MANUFACTURER')
       AND EXISTS(SELECT 1 FROM marketplace.producer_profiles profile JOIN marketplace.producer_sites ps ON ps.organisation_id=profile.organisation_id
          WHERE profile.organisation_id=org.id AND profile.verification_status='VERIFIED' AND ps.id=x.producer_site_id AND ps.site_status='VERIFIED'
           AND (ps.site_name,ps.district,ps.village,ps.pincode,ps.state) IS NOT DISTINCT FROM (site.site_name,site.district,site.village,site.pincode,site.state))
      WHEN 'FRANCHISE' THEN org.organisation_type='FRANCHISE_OPERATOR' AND EXISTS(SELECT 1 FROM marketplace.partner_profiles profile
        WHERE profile.id=x.partner_profile_id AND profile.organisation_id=org.id AND profile.partner_type='LOCAL_STORE' AND profile.capability_status='ACTIVE')
      WHEN 'DISTRIBUTOR' THEN org.organisation_type='LOCAL_PARTNER' AND x.partner_profile_id IS NULL
      ELSE false END
   ))
  )
 )
$$;

REVOKE ALL ON FUNCTION marketplace.city_commercial_group_shop_operator(uuid),
 marketplace.guard_city_commercial_group_shop_operator() FROM PUBLIC,anonymous,authenticated;
COMMIT;
