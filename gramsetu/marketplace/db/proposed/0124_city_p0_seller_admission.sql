-- Disposable City MVP: link a reviewed synthetic P0 SELLER application to a
-- canonical seller organisation, owner membership and profile.  This is not
-- commercial KYC or a live role grant.  No listing/stock/payment is created.
BEGIN;

DO $$
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'city_seller_admission_sandbox_only' USING ERRCODE='42501';
  END IF;
END;
$$;

CREATE TABLE marketplace.city_p0_seller_admissions (
  intake_id uuid PRIMARY KEY REFERENCES marketplace.franchise_p0_intake_documents(intake_id),
  organisation_id uuid NOT NULL UNIQUE REFERENCES marketplace.organisations(id),
  reviewer_event_id uuid NOT NULL UNIQUE REFERENCES marketplace.registration_review_events(id),
  approved_by uuid NOT NULL REFERENCES neon_auth."user"(id),
  request_id uuid NOT NULL,
  admitted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (approved_by,request_id)
);
ALTER TABLE marketplace.city_p0_seller_admissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_p0_seller_admissions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.city_p0_seller_admissions FROM PUBLIC,anonymous,authenticated;
CREATE TRIGGER city_p0_seller_admissions_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.city_p0_seller_admissions
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();

CREATE FUNCTION marketplace.read_my_city_p0_seller_admission()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
  SELECT jsonb_build_object(
    'intake_id', admission.intake_id,'organisation_id',admission.organisation_id,
    'admitted_at',admission.admitted_at,'intake_status',intake.application_status,
    'organisation_status',org.organisation_status,'membership_status',member.membership_status,
    'seller_status',seller.verification_status,'synthetic_only',true)
  FROM marketplace.city_p0_seller_admissions admission
  JOIN marketplace.registration_intakes intake ON intake.id=admission.intake_id
  JOIN marketplace.organisations org ON org.id=admission.organisation_id
  JOIN marketplace.organisation_members member ON member.organisation_id=org.id
    AND member.user_id=intake.applicant_user_id
  JOIN marketplace.seller_profiles seller ON seller.organisation_id=org.id
  WHERE current_database() ~ '^gramsetu_stock_test_[0-9a-f]{12}$'
    AND intake.applicant_user_id=auth.uid()
$$;

CREATE FUNCTION marketplace.admit_city_p0_test_seller(p_intake_id uuid,p_request_id uuid,p_confirmed boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
DECLARE
  actor uuid := auth.uid();
  intake marketplace.registration_intakes%ROWTYPE;
  prior marketplace.city_p0_seller_admissions%ROWTYPE;
  review_id uuid;
  review_actor uuid;
  org_id uuid;
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' OR actor IS NULL
     OR NOT (marketplace.has_platform_role('OPERATIONS_ADMIN') OR marketplace.has_platform_role('SUPER_ADMIN')) THEN
    RAISE EXCEPTION 'city_seller_admission_operations_required' USING ERRCODE='42501';
  END IF;
  IF p_intake_id IS NULL OR p_request_id IS NULL OR p_confirmed IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'city_seller_admission_confirmation_required' USING ERRCODE='22023';
  END IF;
  SELECT * INTO intake FROM marketplace.registration_intakes WHERE id=p_intake_id FOR UPDATE;
  IF NOT FOUND OR intake.applicant_user_id=actor OR intake.application_type<>'SELLER'
     OR NOT EXISTS (SELECT 1 FROM marketplace.franchise_p0_intake_documents p0
                    WHERE p0.intake_id=p_intake_id AND p0.applicant_id=intake.applicant_user_id AND p0.role='SELLER') THEN
    RAISE EXCEPTION 'city_seller_admission_intake_unavailable' USING ERRCODE='42501';
  END IF;
  IF intake.application_status<>'APPROVED_IN_PRINCIPLE' THEN
    RAISE EXCEPTION 'city_seller_admission_review_required' USING ERRCODE='55000';
  END IF;
  SELECT id,actor_user_id INTO review_id,review_actor
    FROM marketplace.registration_review_events
    WHERE registration_intake_id=p_intake_id AND event_type='APPROVED_IN_PRINCIPLE'
      AND decision_code='PRELIMINARY_REVIEW_PASSED'
    ORDER BY created_at DESC,id DESC LIMIT 1;
  IF review_id IS NULL OR review_actor IN (actor,intake.applicant_user_id) THEN
    RAISE EXCEPTION 'city_seller_admission_independent_review_required' USING ERRCODE='42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM marketplace.franchise_p0_seller_agreements
                 WHERE intake_id=p_intake_id AND version='P0-SELLER-1') THEN
    RAISE EXCEPTION 'city_seller_admission_agreement_required' USING ERRCODE='55000';
  END IF;

  SELECT * INTO prior FROM marketplace.city_p0_seller_admissions WHERE intake_id=p_intake_id;
  IF FOUND THEN
    IF prior.approved_by<>actor OR prior.request_id<>p_request_id OR prior.reviewer_event_id<>review_id THEN
      RAISE EXCEPTION 'city_seller_admission_already_recorded' USING ERRCODE='22023';
    END IF;
    RETURN jsonb_build_object('intake_id',p_intake_id,'organisation_id',prior.organisation_id,
                              'synthetic_only',true,'replayed',true);
  END IF;
  IF intake.organisation_id IS NOT NULL OR EXISTS (
       SELECT 1 FROM marketplace.city_p0_seller_admissions WHERE approved_by=actor AND request_id=p_request_id
     ) THEN
    RAISE EXCEPTION 'city_seller_admission_binding_conflict' USING ERRCODE='22023';
  END IF;

  INSERT INTO marketplace.organisations
    (organisation_type,public_name,organisation_status,created_by)
    VALUES ('SELLER','काल्पनिक QA विक्रेता','VERIFIED',intake.applicant_user_id) RETURNING id INTO org_id;
  INSERT INTO marketplace.organisation_members
    (organisation_id,user_id,member_role,membership_status)
    VALUES (org_id,intake.applicant_user_id,'OWNER','ACTIVE');
  INSERT INTO marketplace.seller_profiles(organisation_id,verification_status,verified_at)
    VALUES (org_id,'VERIFIED',clock_timestamp());
  INSERT INTO marketplace.city_p0_seller_admissions
    (intake_id,organisation_id,reviewer_event_id,approved_by,request_id)
    VALUES (p_intake_id,org_id,review_id,actor,p_request_id);
  UPDATE marketplace.registration_intakes SET organisation_id=org_id,updated_at=clock_timestamp()
    WHERE id=p_intake_id;
  INSERT INTO marketplace.audit_events(actor_user_id,organisation_id,action,target_type,target_id,request_id,event_metadata)
    VALUES (actor,org_id,'CITY_P0_SYNTHETIC_SELLER_ADMITTED','registration_intake',p_intake_id,p_request_id::text,
      jsonb_build_object('review_event_id',review_id,'synthetic_only',true));
  RETURN jsonb_build_object('intake_id',p_intake_id,'organisation_id',org_id,'synthetic_only',true,'replayed',false);
END;
$$;

-- A later rejection cannot leave the provisioned account verified.  Preserve
-- the admission/audit history and suspend only this linked synthetic role.
CREATE FUNCTION marketplace.suspend_rejected_city_p0_test_seller()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
DECLARE
  org_id uuid;
BEGIN
  IF NEW.application_status NOT IN ('REJECTED','WITHDRAWN') OR
     OLD.application_status=NEW.application_status OR
     current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RETURN NEW;
  END IF;
  SELECT organisation_id INTO org_id FROM marketplace.city_p0_seller_admissions
    WHERE intake_id=NEW.id;
  IF org_id IS NULL THEN RETURN NEW; END IF;
  UPDATE marketplace.organisations SET organisation_status='SUSPENDED',updated_at=clock_timestamp()
    WHERE id=org_id;
  UPDATE marketplace.seller_profiles SET verification_status='SUSPENDED' WHERE organisation_id=org_id;
  UPDATE marketplace.organisation_members SET membership_status='SUSPENDED'
    WHERE organisation_id=org_id AND user_id=NEW.applicant_user_id AND membership_status='ACTIVE';
  INSERT INTO marketplace.audit_events(actor_user_id,organisation_id,action,target_type,target_id,event_metadata)
    VALUES (auth.uid(),org_id,'CITY_P0_SYNTHETIC_SELLER_SUSPENDED','registration_intake',NEW.id,
      jsonb_build_object('reason',NEW.application_status,'synthetic_only',true));
  RETURN NEW;
END;
$$;
CREATE TRIGGER suspend_rejected_city_p0_test_seller AFTER UPDATE OF application_status ON marketplace.registration_intakes
FOR EACH ROW EXECUTE FUNCTION marketplace.suspend_rejected_city_p0_test_seller();

REVOKE ALL ON FUNCTION marketplace.read_my_city_p0_seller_admission(),
  marketplace.admit_city_p0_test_seller(uuid,uuid,boolean),
  marketplace.suspend_rejected_city_p0_test_seller() FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.read_my_city_p0_seller_admission(),
  marketplace.admit_city_p0_test_seller(uuid,uuid,boolean) TO authenticated;

COMMIT;
