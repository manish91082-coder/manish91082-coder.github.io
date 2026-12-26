-- Actual-capable activation only after 0143. Default empty trusted proof and
-- site-review tables. No hosted install or activation; no stock/route/payment.
BEGIN;
CREATE TABLE marketplace.city_commercial_identity_proofs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 enrollment_id uuid NOT NULL REFERENCES marketplace.city_commercial_enrollments(id),
 verified_user_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 identity_manifest_sha256 text NOT NULL CHECK(identity_manifest_sha256 ~ '^[0-9a-f]{64}$'),
 private_identity_reference uuid NOT NULL UNIQUE,
 verified_at timestamptz NOT NULL,
 expires_at timestamptz NOT NULL,
 revoked_at timestamptz,
 CHECK(expires_at>verified_at),
 UNIQUE(enrollment_id,identity_manifest_sha256)
);
CREATE TABLE marketplace.city_commercial_activation_site_reviews (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 enrollment_id uuid NOT NULL UNIQUE REFERENCES marketplace.city_commercial_pending_role_bindings(enrollment_id),
 evidence_manifest_id uuid NOT NULL REFERENCES marketplace.city_commercial_evidence_manifests(id),
 verifier_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 site_evidence_sha256 text NOT NULL CHECK(site_evidence_sha256 ~ '^[0-9a-f]{64}$'),
 site_name text NOT NULL CHECK(length(btrim(site_name)) BETWEEN 2 AND 160),
 state text NOT NULL CHECK(state='Madhya Pradesh'),
 district text NOT NULL CHECK(length(btrim(district)) BETWEEN 2 AND 100),
 village text CHECK(village IS NULL OR length(btrim(village)) BETWEEN 2 AND 160),
 pincode text NOT NULL CHECK(pincode ~ '^[1-9][0-9]{5}$'),
 verified_at timestamptz NOT NULL,
 expires_at timestamptz NOT NULL,
 revoked_at timestamptz,
 CHECK(expires_at>verified_at)
);
CREATE TABLE marketplace.city_commercial_actor_activations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 enrollment_id uuid NOT NULL UNIQUE REFERENCES marketplace.city_commercial_enrollments(id),
 role text NOT NULL CHECK(role IN ('BUYER','PRODUCER','SELLER','FRANCHISE','DISTRIBUTOR')),
 actor_user_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 identity_proof_id uuid NOT NULL REFERENCES marketplace.city_commercial_identity_proofs(id),
 site_review_id uuid UNIQUE REFERENCES marketplace.city_commercial_activation_site_reviews(id),
 customer_profile_id uuid REFERENCES marketplace.customer_profiles(id),
 organisation_id uuid UNIQUE REFERENCES marketplace.organisations(id),
 inventory_location_id uuid UNIQUE REFERENCES marketplace.inventory_locations(id),
 producer_site_id uuid UNIQUE REFERENCES marketplace.producer_sites(id),
 partner_profile_id uuid UNIQUE REFERENCES marketplace.partner_profiles(id),
 approved_by uuid NOT NULL REFERENCES neon_auth."user"(id),
 request_id uuid NOT NULL,
 activated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(approved_by,request_id),
 CHECK((role='BUYER' AND customer_profile_id IS NOT NULL AND organisation_id IS NULL AND inventory_location_id IS NULL AND site_review_id IS NULL)
 OR (role<>'BUYER' AND customer_profile_id IS NULL AND organisation_id IS NOT NULL AND inventory_location_id IS NOT NULL AND site_review_id IS NOT NULL)),
 CHECK((role='PRODUCER')=(producer_site_id IS NOT NULL)),
 CHECK((role='FRANCHISE')=(partner_profile_id IS NOT NULL))
);
ALTER TABLE marketplace.city_commercial_identity_proofs ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_commercial_identity_proofs FORCE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_commercial_activation_site_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_commercial_activation_site_reviews FORCE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_commercial_actor_activations ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_commercial_actor_activations FORCE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.city_commercial_identity_proofs,marketplace.city_commercial_activation_site_reviews,marketplace.city_commercial_actor_activations
 FROM PUBLIC,anonymous,authenticated;
CREATE FUNCTION marketplace.guard_city_commercial_activation_proof()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
BEGIN
 IF (to_jsonb(NEW)-'revoked_at') IS DISTINCT FROM (to_jsonb(OLD)-'revoked_at')
 OR (OLD.revoked_at IS NOT NULL AND NEW.revoked_at IS DISTINCT FROM OLD.revoked_at) THEN
  RAISE EXCEPTION 'city_commercial_activation_proof_immutable' USING ERRCODE='55000';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER city_commercial_identity_metadata_immutable BEFORE UPDATE ON marketplace.city_commercial_identity_proofs
 FOR EACH ROW EXECUTE FUNCTION marketplace.guard_city_commercial_activation_proof();
CREATE TRIGGER city_commercial_site_metadata_immutable BEFORE UPDATE ON marketplace.city_commercial_activation_site_reviews
 FOR EACH ROW EXECUTE FUNCTION marketplace.guard_city_commercial_activation_proof();
CREATE TRIGGER city_commercial_identity_no_delete BEFORE DELETE OR TRUNCATE ON marketplace.city_commercial_identity_proofs
 FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();
CREATE TRIGGER city_commercial_site_no_delete BEFORE DELETE OR TRUNCATE ON marketplace.city_commercial_activation_site_reviews
 FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();
CREATE TRIGGER city_commercial_activation_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.city_commercial_actor_activations
 FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();

-- Shared internal eligibility. Current policy, authentic identity proof, and
-- canonical linked business proof/status all required. No caller-supplied role
-- or owner establishes eligibility on its own; not a live commerce permission.
CREATE FUNCTION marketplace.city_commercial_actor_activation_is_current(p_activation_id uuid)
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
      WHEN 'SELLER' THEN org.organisation_type='SELLER' AND EXISTS(SELECT 1 FROM marketplace.seller_profiles profile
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
CREATE FUNCTION marketplace.city_commercial_buyer_is_current(p_customer_profile_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
 SELECT EXISTS(SELECT 1 FROM marketplace.city_commercial_actor_activations a WHERE a.role='BUYER' AND a.customer_profile_id=p_customer_profile_id
 AND marketplace.city_commercial_actor_activation_is_current(a.id))
$$;
CREATE FUNCTION marketplace.city_commercial_seller_is_current(p_organisation_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
 SELECT EXISTS(SELECT 1 FROM marketplace.city_commercial_actor_activations a WHERE a.role='SELLER' AND a.organisation_id=p_organisation_id
 AND marketplace.city_commercial_actor_activation_is_current(a.id))
$$;
CREATE FUNCTION marketplace.city_commercial_seller_site_is_current(p_organisation_id uuid,p_location_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
 SELECT EXISTS(SELECT 1 FROM marketplace.city_commercial_actor_activations a WHERE a.role='SELLER' AND a.organisation_id=p_organisation_id
 AND a.inventory_location_id=p_location_id AND marketplace.city_commercial_actor_activation_is_current(a.id))
$$;
CREATE FUNCTION marketplace.city_commercial_producer_site_is_current(p_organisation_id uuid,p_producer_site_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
 SELECT EXISTS(SELECT 1 FROM marketplace.city_commercial_actor_activations a WHERE a.role='PRODUCER' AND a.organisation_id=p_organisation_id
 AND a.producer_site_id=p_producer_site_id AND marketplace.city_commercial_actor_activation_is_current(a.id))
$$;
CREATE FUNCTION marketplace.city_commercial_franchise_is_current(p_partner_profile_id uuid,p_location_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
 SELECT EXISTS(SELECT 1 FROM marketplace.city_commercial_actor_activations a WHERE a.role='FRANCHISE' AND a.partner_profile_id=p_partner_profile_id
 AND a.inventory_location_id=p_location_id AND marketplace.city_commercial_actor_activation_is_current(a.id))
$$;
CREATE FUNCTION marketplace.city_commercial_distributor_is_current(p_organisation_id uuid,p_location_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
 SELECT EXISTS(SELECT 1 FROM marketplace.city_commercial_actor_activations a WHERE a.role='DISTRIBUTOR' AND a.organisation_id=p_organisation_id
 AND a.inventory_location_id=p_location_id AND marketplace.city_commercial_actor_activation_is_current(a.id))
$$;

-- Transactional eligibility for actual writes. Call after the exact
-- order/payment/offer/merchant scope lock, before reserve/hold mutation.
-- All matching dependency rows are held FOR SHARE until caller commit;
-- revocation updates one exact row and waits, never scans/locks orders.
-- STABLE read helpers remain side-effect-free for catalogue discovery.
CREATE FUNCTION marketplace.lock_city_commercial_actor_activation_current(p_activation_id uuid)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE x marketplace.city_commercial_actor_activations; e marketplace.city_commercial_enrollments;
 b marketplace.city_commercial_pending_role_bindings; a marketplace.city_commercial_role_attestations;
 manifest uuid; role_row record;
BEGIN
 SELECT * INTO x FROM marketplace.city_commercial_actor_activations WHERE id=p_activation_id FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO e FROM marketplace.city_commercial_enrollments WHERE id=x.enrollment_id AND role=x.role AND applicant_id=x.actor_user_id FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM 1 FROM marketplace.city_commercial_enrollment_policies WHERE id=e.policy_id AND role=e.role AND enabled AND revoked_at IS NULL
 AND effective_at<=clock_timestamp() FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM 1 FROM marketplace.city_commercial_identity_proofs WHERE id=x.identity_proof_id AND enrollment_id=e.id AND verified_user_id=e.applicant_id
 AND revoked_at IS NULL AND verified_at<=clock_timestamp() AND expires_at>clock_timestamp() FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 IF x.role='BUYER' THEN
  PERFORM 1 FROM marketplace.customer_profiles WHERE id=x.customer_profile_id AND user_id=e.applicant_id FOR SHARE;
  IF NOT FOUND THEN RETURN false; END IF;
 ELSE
  SELECT * INTO b FROM marketplace.city_commercial_pending_role_bindings WHERE enrollment_id=e.id AND organisation_id=x.organisation_id FOR SHARE;
  IF NOT FOUND THEN RETURN false; END IF;
  SELECT * INTO a FROM marketplace.city_commercial_role_attestations WHERE enrollment_id=e.id FOR SHARE;
  IF NOT FOUND THEN RETURN false; END IF;
  FOR role_row IN SELECT id FROM marketplace.platform_roles WHERE revoked_at IS NULL
    AND ((user_id=a.verifier_id AND platform_role='VERIFIER')
      OR (user_id IN (b.approved_by,x.approved_by) AND platform_role='OPERATIONS_ADMIN')) ORDER BY id FOR SHARE
  LOOP NULL; END LOOP;
  PERFORM 1 FROM marketplace.registration_intakes WHERE id=e.intake_id AND applicant_user_id=e.applicant_id AND organisation_id=b.organisation_id
    AND application_status='APPROVED_IN_PRINCIPLE' FOR SHARE;
  IF NOT FOUND THEN RETURN false; END IF;
  PERFORM 1 FROM marketplace.registration_review_events WHERE id=a.review_event_id AND registration_intake_id=e.intake_id FOR SHARE;
  IF NOT FOUND THEN RETURN false; END IF;
  SELECT id INTO manifest FROM marketplace.city_commercial_evidence_manifests WHERE enrollment_id=e.id
    AND manifest_sha256=a.private_evidence_manifest_sha256 AND revoked_at IS NULL AND expires_at>clock_timestamp() FOR SHARE;
  IF NOT FOUND THEN RETURN false; END IF;
  PERFORM 1 FROM marketplace.city_commercial_activation_site_reviews WHERE id=x.site_review_id AND enrollment_id=e.id
    AND evidence_manifest_id=manifest AND verifier_id=a.verifier_id AND revoked_at IS NULL AND verified_at<=clock_timestamp() AND expires_at>clock_timestamp() FOR SHARE;
  IF NOT FOUND THEN RETURN false; END IF;
  PERFORM 1 FROM marketplace.organisations WHERE id=x.organisation_id AND organisation_status IN ('VERIFIED','ACTIVE') FOR SHARE;
  IF NOT FOUND THEN RETURN false; END IF;
  PERFORM 1 FROM marketplace.organisation_members WHERE organisation_id=x.organisation_id AND user_id=e.applicant_id AND membership_status='ACTIVE' FOR SHARE;
  IF NOT FOUND THEN RETURN false; END IF;
  PERFORM 1 FROM marketplace.inventory_locations WHERE id=x.inventory_location_id AND organisation_id=x.organisation_id AND location_status='ACTIVE' FOR SHARE;
  IF NOT FOUND THEN RETURN false; END IF;
  IF x.role='SELLER' THEN
   PERFORM 1 FROM marketplace.seller_profiles WHERE organisation_id=x.organisation_id AND verification_status='VERIFIED' FOR SHARE;
   IF NOT FOUND THEN RETURN false; END IF;
  ELSIF x.role='PRODUCER' THEN
   PERFORM 1 FROM marketplace.producer_profiles WHERE organisation_id=x.organisation_id AND verification_status='VERIFIED' FOR SHARE;
   IF NOT FOUND THEN RETURN false; END IF;
   PERFORM 1 FROM marketplace.producer_sites WHERE id=x.producer_site_id AND organisation_id=x.organisation_id AND site_status='VERIFIED' FOR SHARE;
   IF NOT FOUND THEN RETURN false; END IF;
  ELSIF x.role='FRANCHISE' THEN
   PERFORM 1 FROM marketplace.partner_profiles WHERE id=x.partner_profile_id AND organisation_id=x.organisation_id AND partner_type='LOCAL_STORE' AND capability_status='ACTIVE' FOR SHARE;
   IF NOT FOUND THEN RETURN false; END IF;
  END IF;
 END IF;
 RETURN marketplace.city_commercial_actor_activation_is_current(x.id);
END $$;
CREATE FUNCTION marketplace.lock_city_commercial_buyer_current(p_customer_profile_id uuid)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE activation uuid;
BEGIN
 SELECT a.id INTO activation FROM marketplace.city_commercial_actor_activations a WHERE a.role='BUYER' AND a.customer_profile_id=p_customer_profile_id
 AND marketplace.city_commercial_actor_activation_is_current(a.id) ORDER BY a.activated_at DESC,a.id LIMIT 1;
 IF activation IS NULL THEN RETURN false; END IF;
 RETURN marketplace.lock_city_commercial_actor_activation_current(activation);
END $$;
CREATE FUNCTION marketplace.lock_city_commercial_seller_current(p_organisation_id uuid)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE activation uuid;
BEGIN
 SELECT a.id INTO activation FROM marketplace.city_commercial_actor_activations a WHERE a.role='SELLER' AND a.organisation_id=p_organisation_id
 AND marketplace.city_commercial_actor_activation_is_current(a.id) ORDER BY a.activated_at DESC,a.id LIMIT 1;
 IF activation IS NULL THEN RETURN false; END IF;
 RETURN marketplace.lock_city_commercial_actor_activation_current(activation);
END $$;
CREATE FUNCTION marketplace.lock_city_commercial_seller_site_current(p_organisation_id uuid,p_location_id uuid)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE activation uuid;
BEGIN
 SELECT a.id INTO activation FROM marketplace.city_commercial_actor_activations a WHERE a.role='SELLER' AND a.organisation_id=p_organisation_id AND a.inventory_location_id=p_location_id
 AND marketplace.city_commercial_actor_activation_is_current(a.id) ORDER BY a.activated_at DESC,a.id LIMIT 1;
 IF activation IS NULL THEN RETURN false; END IF;
 RETURN marketplace.lock_city_commercial_actor_activation_current(activation);
END $$;
CREATE FUNCTION marketplace.lock_city_commercial_producer_site_current(p_organisation_id uuid,p_producer_site_id uuid)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE activation uuid;
BEGIN
 SELECT a.id INTO activation FROM marketplace.city_commercial_actor_activations a WHERE a.role='PRODUCER' AND a.organisation_id=p_organisation_id AND a.producer_site_id=p_producer_site_id
 AND marketplace.city_commercial_actor_activation_is_current(a.id) ORDER BY a.activated_at DESC,a.id LIMIT 1;
 IF activation IS NULL THEN RETURN false; END IF;
 RETURN marketplace.lock_city_commercial_actor_activation_current(activation);
END $$;
CREATE FUNCTION marketplace.lock_city_commercial_franchise_current(p_partner_profile_id uuid,p_location_id uuid)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE activation uuid;
BEGIN
 SELECT a.id INTO activation FROM marketplace.city_commercial_actor_activations a WHERE a.role='FRANCHISE' AND a.partner_profile_id=p_partner_profile_id AND a.inventory_location_id=p_location_id
 AND marketplace.city_commercial_actor_activation_is_current(a.id) ORDER BY a.activated_at DESC,a.id LIMIT 1;
 IF activation IS NULL THEN RETURN false; END IF;
 RETURN marketplace.lock_city_commercial_actor_activation_current(activation);
END $$;
CREATE FUNCTION marketplace.lock_city_commercial_distributor_current(p_organisation_id uuid,p_location_id uuid)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE activation uuid;
BEGIN
 SELECT a.id INTO activation FROM marketplace.city_commercial_actor_activations a WHERE a.role='DISTRIBUTOR' AND a.organisation_id=p_organisation_id AND a.inventory_location_id=p_location_id
 AND marketplace.city_commercial_actor_activation_is_current(a.id) ORDER BY a.activated_at DESC,a.id LIMIT 1;
 IF activation IS NULL THEN RETURN false; END IF;
 RETURN marketplace.lock_city_commercial_actor_activation_current(activation);
END $$;

CREATE FUNCTION marketplace.activate_my_city_commercial_buyer(p_enrollment_id uuid,p_request_id uuid,p_confirmed boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=auth.uid(); e marketplace.city_commercial_enrollments; prior marketplace.city_commercial_actor_activations; proof uuid; customer uuid; activation uuid;
BEGIN
 IF actor IS NULL THEN RAISE EXCEPTION 'city_commercial_auth_required' USING ERRCODE='28000'; END IF;
 IF p_confirmed IS DISTINCT FROM true OR p_request_id IS NULL THEN RAISE EXCEPTION 'city_commercial_activation_confirmation_required' USING ERRCODE='22023'; END IF;
 SELECT * INTO e FROM marketplace.city_commercial_enrollments WHERE id=p_enrollment_id AND role='BUYER' AND applicant_id=actor FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_commercial_buyer_enrollment_unavailable' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM marketplace.city_commercial_enrollment_policies WHERE id=e.policy_id AND role='BUYER' AND enabled
 AND revoked_at IS NULL AND effective_at<=clock_timestamp() FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_commercial_enrollment_closed' USING ERRCODE='55000'; END IF;
 SELECT * INTO prior FROM marketplace.city_commercial_actor_activations WHERE enrollment_id=e.id;
 IF FOUND THEN
  IF prior.approved_by<>actor OR prior.request_id<>p_request_id THEN RAISE EXCEPTION 'city_commercial_activation_conflict' USING ERRCODE='22023'; END IF;
  IF NOT marketplace.city_commercial_actor_activation_is_current(prior.id) THEN RAISE EXCEPTION 'city_commercial_activation_not_current' USING ERRCODE='55000'; END IF;
  RETURN prior.customer_profile_id;
 END IF;
 SELECT id INTO proof FROM marketplace.city_commercial_identity_proofs WHERE enrollment_id=e.id AND verified_user_id=actor
 AND revoked_at IS NULL AND verified_at<=clock_timestamp() AND expires_at>clock_timestamp()
 ORDER BY verified_at DESC,id LIMIT 1 FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_commercial_verified_identity_required' USING ERRCODE='55000'; END IF;
 PERFORM 1 FROM neon_auth."user" WHERE id=actor FOR UPDATE;
 -- Existing legitimate customer profile may be reused, but never confers
 -- commercial eligibility without this exact activation.
 INSERT INTO marketplace.customer_profiles(user_id) VALUES(actor) ON CONFLICT(user_id) DO NOTHING;
 SELECT id INTO STRICT customer FROM marketplace.customer_profiles WHERE user_id=actor;
 INSERT INTO marketplace.city_commercial_actor_activations(enrollment_id,role,actor_user_id,identity_proof_id,customer_profile_id,approved_by,request_id)
 VALUES(e.id,'BUYER',actor,proof,customer,actor,p_request_id) RETURNING id INTO activation;
 IF NOT marketplace.city_commercial_actor_activation_is_current(activation) THEN RAISE EXCEPTION 'city_commercial_activation_not_current' USING ERRCODE='55000'; END IF;
 RETURN customer;
END $$;

CREATE FUNCTION marketplace.activate_city_commercial_business_role(p_enrollment_id uuid,p_request_id uuid,p_confirmed boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=auth.uid(); e marketplace.city_commercial_enrollments; b marketplace.city_commercial_pending_role_bindings;
 a marketplace.city_commercial_role_attestations; i marketplace.registration_intakes; site marketplace.city_commercial_activation_site_reviews;
 prior marketplace.city_commercial_actor_activations; proof uuid; manifest uuid; decision uuid; location uuid; producer_site uuid; partner uuid; activation uuid;
 kind text; producer_kind text; activities text[];
BEGIN
 IF actor IS NULL OR NOT marketplace.has_platform_role('OPERATIONS_ADMIN') THEN RAISE EXCEPTION 'city_commercial_operations_required' USING ERRCODE='42501'; END IF;
 IF p_confirmed IS DISTINCT FROM true OR p_request_id IS NULL THEN RAISE EXCEPTION 'city_commercial_activation_confirmation_required' USING ERRCODE='22023'; END IF;
 SELECT * INTO e FROM marketplace.city_commercial_enrollments WHERE id=p_enrollment_id AND role<>'BUYER' FOR UPDATE;
 IF NOT FOUND OR e.applicant_id=actor THEN RAISE EXCEPTION 'city_commercial_business_enrollment_unavailable' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=actor AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_commercial_operations_required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM marketplace.city_commercial_enrollment_policies WHERE id=e.policy_id AND role=e.role AND enabled AND revoked_at IS NULL AND effective_at<=clock_timestamp() FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_commercial_enrollment_closed' USING ERRCODE='55000'; END IF;
 SELECT * INTO prior FROM marketplace.city_commercial_actor_activations WHERE enrollment_id=e.id;
 IF FOUND THEN
  IF prior.approved_by<>actor OR prior.request_id<>p_request_id THEN RAISE EXCEPTION 'city_commercial_activation_conflict' USING ERRCODE='22023'; END IF;
  IF NOT marketplace.city_commercial_actor_activation_is_current(prior.id) THEN RAISE EXCEPTION 'city_commercial_activation_not_current' USING ERRCODE='55000'; END IF;
  RETURN jsonb_build_object('activation_id',prior.id,'role',prior.role,'organisation_id',prior.organisation_id,'inventory_location_id',prior.inventory_location_id,'producer_site_id',prior.producer_site_id,'partner_profile_id',prior.partner_profile_id);
 END IF;
 SELECT id INTO proof FROM marketplace.city_commercial_identity_proofs WHERE enrollment_id=e.id AND verified_user_id=e.applicant_id
 AND revoked_at IS NULL AND verified_at<=clock_timestamp() AND expires_at>clock_timestamp() ORDER BY verified_at DESC,id LIMIT 1 FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_commercial_verified_identity_required' USING ERRCODE='55000'; END IF;
 SELECT * INTO b FROM marketplace.city_commercial_pending_role_bindings WHERE enrollment_id=e.id AND requested_role=e.role FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_commercial_pending_binding_required' USING ERRCODE='55000'; END IF;
 SELECT * INTO a FROM marketplace.city_commercial_role_attestations WHERE enrollment_id=e.id FOR SHARE;
 IF NOT FOUND OR a.verifier_id IN (actor,b.approved_by,e.applicant_id) THEN RAISE EXCEPTION 'city_commercial_independent_attestation_required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=a.verifier_id AND platform_role='VERIFIER' AND revoked_at IS NULL FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_commercial_independent_attestation_required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=b.approved_by AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_commercial_independent_attestation_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO i FROM marketplace.registration_intakes WHERE id=e.intake_id AND applicant_user_id=e.applicant_id
 AND organisation_id=b.organisation_id AND application_status='APPROVED_IN_PRINCIPLE' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_commercial_current_intake_review_required' USING ERRCODE='55000'; END IF;
 SELECT id INTO decision FROM marketplace.registration_review_events WHERE registration_intake_id=i.id AND event_type='APPROVED_IN_PRINCIPLE'
 AND decision_code='PRELIMINARY_REVIEW_PASSED' ORDER BY created_at DESC,id DESC LIMIT 1;
 IF decision IS DISTINCT FROM a.review_event_id THEN RAISE EXCEPTION 'city_commercial_current_attestation_required' USING ERRCODE='55000'; END IF;
 SELECT id INTO manifest FROM marketplace.city_commercial_evidence_manifests WHERE enrollment_id=e.id AND manifest_sha256=a.private_evidence_manifest_sha256
 AND revoked_at IS NULL AND expires_at>clock_timestamp() FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_commercial_current_private_evidence_required' USING ERRCODE='55000'; END IF;
 SELECT * INTO site FROM marketplace.city_commercial_activation_site_reviews WHERE enrollment_id=e.id AND evidence_manifest_id=manifest
 AND verifier_id=a.verifier_id AND revoked_at IS NULL AND verified_at<=clock_timestamp() AND expires_at>clock_timestamp() FOR SHARE;
 IF NOT FOUND OR (site.site_name,site.state,site.district,site.village,site.pincode) IS DISTINCT FROM
  (btrim(i.intake_payload#>>'{operating_site,site_name}'),i.intake_payload#>>'{operating_site,state}',
   btrim(i.intake_payload#>>'{operating_site,district}'),nullif(btrim(i.intake_payload#>>'{operating_site,village}'),''),i.intake_payload#>>'{operating_site,pincode}') THEN
  RAISE EXCEPTION 'city_commercial_exact_site_review_required' USING ERRCODE='55000'; END IF;
 SELECT organisation_type INTO kind FROM marketplace.organisations WHERE id=b.organisation_id AND organisation_status='UNDER_REVIEW' FOR UPDATE;
 IF NOT FOUND OR (e.role='SELLER' AND kind<>'SELLER') OR (e.role='FRANCHISE' AND kind<>'FRANCHISE_OPERATOR')
 OR (e.role='DISTRIBUTOR' AND kind<>'LOCAL_PARTNER') OR (e.role='PRODUCER' AND kind NOT IN('PRODUCER','SHG','FPO','MANUFACTURER')) THEN
  RAISE EXCEPTION 'city_commercial_pending_org_mismatch' USING ERRCODE='55000'; END IF;
 PERFORM 1 FROM marketplace.organisation_members WHERE organisation_id=b.organisation_id AND user_id=e.applicant_id AND membership_status='INVITED'
 AND member_role=CASE WHEN e.role IN('FRANCHISE','DISTRIBUTOR') THEN 'PARTNER_OPERATOR' ELSE 'OWNER' END FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_commercial_pending_member_mismatch' USING ERRCODE='55000'; END IF;
 -- Fail closed rather than inheriting any previous seeded or unrelated role.
 IF EXISTS(SELECT 1 FROM marketplace.seller_profiles WHERE organisation_id=b.organisation_id)
 OR EXISTS(SELECT 1 FROM marketplace.producer_profiles WHERE organisation_id=b.organisation_id)
 OR EXISTS(SELECT 1 FROM marketplace.partner_profiles WHERE organisation_id=b.organisation_id)
 OR EXISTS(SELECT 1 FROM marketplace.producer_sites WHERE organisation_id=b.organisation_id)
 OR EXISTS(SELECT 1 FROM marketplace.inventory_locations WHERE organisation_id=b.organisation_id)
 OR EXISTS(SELECT 1 FROM marketplace.service_areas WHERE organisation_id=b.organisation_id) THEN
  RAISE EXCEPTION 'city_commercial_pending_org_already_operational' USING ERRCODE='55000'; END IF;
 IF e.role='PRODUCER' THEN
  producer_kind:=i.intake_payload#>>'{profile,producer_type}';
  IF producer_kind IS NULL OR producer_kind NOT IN ('FARMER','SHG','FPO','ARTISAN','WEAVER','FOOD_MAKER','VILLAGE_MANUFACTURER','HOME_ENTERPRISE','OTHER')
    OR site.village IS NULL OR jsonb_typeof(i.intake_payload#>'{profile,activity_types}') IS DISTINCT FROM 'array' THEN
   RAISE EXCEPTION 'city_commercial_producer_site_evidence_required' USING ERRCODE='55000'; END IF;
  SELECT array_agg(v) INTO activities FROM jsonb_array_elements_text(i.intake_payload#>'{profile,activity_types}') v;
  IF coalesce(cardinality(activities),0)=0 OR EXISTS(SELECT 1 FROM unnest(activities) v WHERE v NOT IN ('GROWN','HARVESTED','MADE','PROCESSED','PACKED','ASSEMBLED')) THEN
   RAISE EXCEPTION 'city_commercial_producer_site_evidence_required' USING ERRCODE='55000'; END IF;
  INSERT INTO marketplace.producer_profiles(organisation_id,producer_type,verification_status) VALUES(b.organisation_id,producer_kind,'VERIFIED');
  INSERT INTO marketplace.producer_sites(organisation_id,site_name,village,district,state,pincode,activity_types,site_status)
  VALUES(b.organisation_id,site.site_name,site.village,site.district,site.state,site.pincode,activities,'VERIFIED') RETURNING id INTO producer_site;
 ELSIF e.role='SELLER' THEN
  INSERT INTO marketplace.seller_profiles(organisation_id,verification_status,verified_at) VALUES(b.organisation_id,'VERIFIED',clock_timestamp());
 ELSIF e.role='FRANCHISE' THEN
  INSERT INTO marketplace.partner_profiles(organisation_id,partner_type,capability_status) VALUES(b.organisation_id,'LOCAL_STORE','ACTIVE') RETURNING id INTO partner;
 END IF;
 INSERT INTO marketplace.inventory_locations(organisation_id,location_name,village,district,pincode,location_status)
 VALUES(b.organisation_id,site.site_name,site.village,site.district,site.pincode,'ACTIVE') RETURNING id INTO location;
 UPDATE marketplace.organisations SET organisation_status='VERIFIED',updated_at=clock_timestamp() WHERE id=b.organisation_id;
 UPDATE marketplace.organisation_members SET membership_status='ACTIVE' WHERE organisation_id=b.organisation_id AND user_id=e.applicant_id AND membership_status='INVITED';
 INSERT INTO marketplace.city_commercial_actor_activations(enrollment_id,role,actor_user_id,identity_proof_id,site_review_id,organisation_id,inventory_location_id,producer_site_id,partner_profile_id,approved_by,request_id)
 VALUES(e.id,e.role,e.applicant_id,proof,site.id,b.organisation_id,location,producer_site,partner,actor,p_request_id) RETURNING id INTO activation;
 IF NOT marketplace.city_commercial_actor_activation_is_current(activation) THEN RAISE EXCEPTION 'city_commercial_activation_not_current' USING ERRCODE='55000'; END IF;
 INSERT INTO marketplace.audit_events(actor_user_id,organisation_id,action,target_type,target_id,request_id,event_metadata)
 VALUES(actor,b.organisation_id,'CITY_COMMERCIAL_ACTOR_CAPABILITY_VERIFIED','city_commercial_enrollment',e.id,p_request_id::text,
 jsonb_build_object('role',e.role,'activation_id',activation,'no_stock_or_payment',true));
 RETURN jsonb_build_object('activation_id',activation,'role',e.role,'organisation_id',b.organisation_id,'inventory_location_id',location,'producer_site_id',producer_site,'partner_profile_id',partner);
END $$;

CREATE FUNCTION marketplace.read_my_city_commercial_actor_activations()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object('activation_id',a.id,'enrollment_id',a.enrollment_id,'role',a.role,
  'customer_profile_id',a.customer_profile_id,'organisation_id',a.organisation_id,'inventory_location_id',a.inventory_location_id,
  'producer_site_id',a.producer_site_id,'partner_profile_id',a.partner_profile_id,'capability_current',marketplace.city_commercial_actor_activation_is_current(a.id))
  ORDER BY a.activated_at,a.id),'[]'::jsonb) FROM marketplace.city_commercial_actor_activations a WHERE a.actor_user_id=auth.uid()
$$;
REVOKE ALL ON FUNCTION marketplace.lock_city_commercial_actor_activation_current(uuid),marketplace.lock_city_commercial_buyer_current(uuid),
 marketplace.lock_city_commercial_seller_current(uuid),marketplace.lock_city_commercial_seller_site_current(uuid,uuid),marketplace.lock_city_commercial_producer_site_current(uuid,uuid),
 marketplace.lock_city_commercial_franchise_current(uuid,uuid),marketplace.lock_city_commercial_distributor_current(uuid,uuid),marketplace.guard_city_commercial_activation_proof(),marketplace.city_commercial_actor_activation_is_current(uuid),
 marketplace.city_commercial_buyer_is_current(uuid),marketplace.city_commercial_seller_is_current(uuid),marketplace.city_commercial_seller_site_is_current(uuid,uuid),
 marketplace.city_commercial_producer_site_is_current(uuid,uuid),marketplace.city_commercial_franchise_is_current(uuid,uuid),marketplace.city_commercial_distributor_is_current(uuid,uuid),
 marketplace.activate_my_city_commercial_buyer(uuid,uuid,boolean),marketplace.activate_city_commercial_business_role(uuid,uuid,boolean),
 marketplace.read_my_city_commercial_actor_activations() FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.activate_my_city_commercial_buyer(uuid,uuid,boolean),
 marketplace.activate_city_commercial_business_role(uuid,uuid,boolean),marketplace.read_my_city_commercial_actor_activations() TO authenticated;
COMMIT;
