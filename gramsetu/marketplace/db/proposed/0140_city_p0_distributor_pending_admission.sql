-- Explicit synthetic distributor binding to a generic pending LOCAL_PARTNER.
-- Canonical distributor capability is not defined; no profile, site, route or stock is created.
BEGIN;
DO $$ BEGIN
 IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
  RAISE EXCEPTION 'city_distributor_admission_sandbox_only' USING ERRCODE='42501';
 END IF;
END $$;

CREATE TABLE marketplace.city_p0_distributor_terms (
 intake_id uuid PRIMARY KEY REFERENCES marketplace.franchise_p0_intake_documents(intake_id),
 version text NOT NULL CHECK(version='P0-DISTRIBUTOR-1'),
 accepted_by uuid NOT NULL REFERENCES neon_auth."user"(id),
 accepted_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE marketplace.city_p0_distributor_admissions (
 intake_id uuid PRIMARY KEY REFERENCES marketplace.city_p0_distributor_terms(intake_id),
 organisation_id uuid NOT NULL UNIQUE REFERENCES marketplace.organisations(id),
 reviewer_event_id uuid NOT NULL UNIQUE REFERENCES marketplace.registration_review_events(id),
 approved_by uuid NOT NULL REFERENCES neon_auth."user"(id),
 request_id uuid NOT NULL,
 admitted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(approved_by,request_id)
);
ALTER TABLE marketplace.city_p0_distributor_terms ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_p0_distributor_terms FORCE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_p0_distributor_admissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_p0_distributor_admissions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.city_p0_distributor_terms,marketplace.city_p0_distributor_admissions FROM PUBLIC,anonymous,authenticated;
CREATE TRIGGER city_p0_distributor_terms_immutable BEFORE UPDATE OR DELETE OR TRUNCATE
 ON marketplace.city_p0_distributor_terms FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();
CREATE TRIGGER city_p0_distributor_admissions_immutable BEFORE UPDATE OR DELETE OR TRUNCATE
 ON marketplace.city_p0_distributor_admissions FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();

CREATE FUNCTION marketplace.read_my_city_p0_distributor_admission()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
 SELECT jsonb_build_object('intake_id',p0.intake_id,'intake_status',intake.application_status,
  'terms_version',terms.version,'terms_accepted_at',terms.accepted_at,
  'organisation_id',admission.organisation_id,'organisation_status',org.organisation_status,
  'membership_status',member.membership_status,'distributor_capability_pending',true,'synthetic_only',true)
 FROM marketplace.franchise_p0_intake_documents p0
 JOIN marketplace.registration_intakes intake ON intake.id=p0.intake_id AND intake.applicant_user_id=p0.applicant_id
 LEFT JOIN marketplace.city_p0_distributor_terms terms ON terms.intake_id=p0.intake_id
 LEFT JOIN marketplace.city_p0_distributor_admissions admission ON admission.intake_id=p0.intake_id
 LEFT JOIN marketplace.organisations org ON org.id=admission.organisation_id
 LEFT JOIN marketplace.organisation_members member ON member.organisation_id=org.id AND member.user_id=p0.applicant_id
 WHERE current_database() ~ '^gramsetu_stock_test_[0-9a-f]{12}$' AND p0.role='DISTRIBUTOR' AND p0.applicant_id=auth.uid()
 AND intake.application_type='PARTNER' AND intake.intake_payload#>>'{profile,partner_type}'='DISTRIBUTOR'
$$;

CREATE FUNCTION marketplace.accept_my_city_p0_test_distributor_terms(p_intake_id uuid,p_version text,p_confirmed boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=auth.uid();
BEGIN
 IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' OR actor IS NULL THEN
  RAISE EXCEPTION 'city_distributor_admission_sandbox_only' USING ERRCODE='42501';
 END IF;
 IF p_version IS DISTINCT FROM 'P0-DISTRIBUTOR-1' OR p_confirmed IS DISTINCT FROM true THEN
  RAISE EXCEPTION 'city_distributor_terms_confirmation_required' USING ERRCODE='22023';
 END IF;
 PERFORM 1 FROM marketplace.franchise_p0_intake_documents p0
 JOIN marketplace.registration_intakes intake ON intake.id=p0.intake_id
 WHERE p0.intake_id=p_intake_id AND p0.applicant_id=actor AND p0.role='DISTRIBUTOR'
 AND intake.application_type='PARTNER' AND intake.intake_payload#>>'{profile,partner_type}'='DISTRIBUTOR' AND intake.applicant_user_id=actor
 AND intake.application_status NOT IN ('REJECTED','WITHDRAWN') FOR SHARE OF p0,intake;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_distributor_intake_unavailable' USING ERRCODE='42501'; END IF;
 INSERT INTO marketplace.city_p0_distributor_terms(intake_id,version,accepted_by)
 VALUES(p_intake_id,p_version,actor) ON CONFLICT(intake_id) DO NOTHING;
 RETURN marketplace.read_my_city_p0_distributor_admission();
END $$;

CREATE FUNCTION marketplace.review_city_p0_test_distributor(p_intake_id uuid,p_request_id uuid,p_action text,p_confirmed boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=auth.uid();
BEGIN
 IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' OR actor IS NULL OR NOT marketplace.has_platform_role('VERIFIER') THEN
  RAISE EXCEPTION 'city_distributor_verifier_required' USING ERRCODE='42501';
 END IF;
 IF p_confirmed IS DISTINCT FROM true OR p_action IS NULL OR p_action NOT IN ('APPROVE','REJECT') OR p_request_id IS NULL THEN
  RAISE EXCEPTION 'city_distributor_review_confirmation_required' USING ERRCODE='22023';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM marketplace.franchise_p0_intake_documents p0
 JOIN marketplace.registration_intakes intake ON intake.id=p0.intake_id
 WHERE p0.intake_id=p_intake_id AND p0.role='DISTRIBUTOR' AND p0.applicant_id<>actor
 AND intake.application_type='PARTNER' AND intake.intake_payload#>>'{profile,partner_type}'='DISTRIBUTOR' AND intake.applicant_user_id=p0.applicant_id) THEN
  RAISE EXCEPTION 'city_distributor_intake_unavailable' USING ERRCODE='42501';
 END IF;
 RETURN marketplace.review_registration(p_intake_id,
 CASE p_action WHEN 'APPROVE' THEN 'APPROVED_IN_PRINCIPLE' ELSE 'REJECTED' END,
 CASE p_action WHEN 'APPROVE' THEN 'PRELIMINARY_REVIEW_PASSED' ELSE 'OTHER' END,
 p_request_id,'{"review_checklist_version":"P0-CITY-DISTRIBUTOR-SYNTHETIC-1"}'::jsonb);
END $$;

CREATE FUNCTION marketplace.admit_city_p0_test_distributor(p_intake_id uuid,p_request_id uuid,p_confirmed boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=auth.uid(); intake marketplace.registration_intakes;
 prior marketplace.city_p0_distributor_admissions; rev uuid; verifier uuid;
 org uuid;
BEGIN
 IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' OR actor IS NULL OR NOT marketplace.has_platform_role('OPERATIONS_ADMIN') THEN
  RAISE EXCEPTION 'city_distributor_operations_required' USING ERRCODE='42501';
 END IF;
 IF p_intake_id IS NULL OR p_request_id IS NULL OR p_confirmed IS DISTINCT FROM true THEN
  RAISE EXCEPTION 'city_distributor_admission_confirmation_required' USING ERRCODE='22023';
 END IF;
 SELECT * INTO intake FROM marketplace.registration_intakes WHERE id=p_intake_id FOR UPDATE;
 IF NOT FOUND OR intake.applicant_user_id=actor OR intake.application_type<>'PARTNER' OR (intake.intake_payload#>>'{profile,partner_type}') IS DISTINCT FROM 'DISTRIBUTOR' OR NOT EXISTS(
  SELECT 1 FROM marketplace.franchise_p0_intake_documents p0 WHERE p0.intake_id=p_intake_id AND p0.role='DISTRIBUTOR'
  AND p0.applicant_id=intake.applicant_user_id) THEN
  RAISE EXCEPTION 'city_distributor_intake_unavailable' USING ERRCODE='42501';
 END IF;
 IF intake.application_status<>'APPROVED_IN_PRINCIPLE' THEN RAISE EXCEPTION 'city_distributor_review_required' USING ERRCODE='55000'; END IF;
 SELECT id,actor_user_id INTO rev,verifier FROM marketplace.registration_review_events
 WHERE registration_intake_id=p_intake_id AND event_type='APPROVED_IN_PRINCIPLE' AND decision_code='PRELIMINARY_REVIEW_PASSED'
 AND event_payload->>'review_checklist_version'='P0-CITY-DISTRIBUTOR-SYNTHETIC-1'
 ORDER BY created_at DESC,id DESC LIMIT 1;
 IF rev IS NULL OR verifier IN (actor,intake.applicant_user_id) THEN
  RAISE EXCEPTION 'city_distributor_independent_review_required' USING ERRCODE='42501';
 END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=verifier AND platform_role='VERIFIER' AND revoked_at IS NULL FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_distributor_independent_review_required' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM marketplace.city_p0_distributor_terms WHERE intake_id=p_intake_id AND accepted_by=intake.applicant_user_id AND version='P0-DISTRIBUTOR-1') THEN
  RAISE EXCEPTION 'city_distributor_terms_required' USING ERRCODE='55000';
 END IF;
 SELECT * INTO prior FROM marketplace.city_p0_distributor_admissions WHERE intake_id=p_intake_id;
 IF FOUND THEN
  IF (prior.approved_by,prior.request_id,prior.reviewer_event_id) IS DISTINCT FROM (actor,p_request_id,rev) THEN
   RAISE EXCEPTION 'city_distributor_admission_already_recorded' USING ERRCODE='22023';
  END IF;
  RETURN jsonb_build_object('intake_id',p_intake_id,'organisation_id',prior.organisation_id,'distributor_capability_pending',true,'synthetic_only',true,'activation_pending',true,'replayed',true);
 END IF;
 IF intake.organisation_id IS NOT NULL OR EXISTS(SELECT 1 FROM marketplace.city_p0_distributor_admissions WHERE approved_by=actor AND request_id=p_request_id) THEN
  RAISE EXCEPTION 'city_distributor_admission_binding_conflict' USING ERRCODE='22023';
 END IF;
 INSERT INTO marketplace.organisations(organisation_type,public_name,organisation_status,created_by)
 VALUES('LOCAL_PARTNER','काल्पनिक QA वितरक','UNDER_REVIEW',intake.applicant_user_id) RETURNING id INTO org;
 INSERT INTO marketplace.organisation_members(organisation_id,user_id,member_role,membership_status)
 VALUES(org,intake.applicant_user_id,'PARTNER_OPERATOR','INVITED');
 INSERT INTO marketplace.city_p0_distributor_admissions(intake_id,organisation_id,reviewer_event_id,approved_by,request_id)
 VALUES(p_intake_id,org,rev,actor,p_request_id);
 UPDATE marketplace.registration_intakes SET organisation_id=org,updated_at=clock_timestamp() WHERE id=p_intake_id;
 INSERT INTO marketplace.audit_events(actor_user_id,organisation_id,action,target_type,target_id,request_id,event_metadata)
 VALUES(actor,org,'CITY_P0_SYNTHETIC_DISTRIBUTOR_PENDING','registration_intake',p_intake_id,p_request_id::text,
 jsonb_build_object('review_event_id',rev,'synthetic_only',true,'activation_pending',true));
 RETURN jsonb_build_object('intake_id',p_intake_id,'organisation_id',org,'distributor_capability_pending',true,
 'synthetic_only',true,'activation_pending',true,'replayed',false);
END $$;

CREATE FUNCTION marketplace.suspend_rejected_city_p0_test_distributor()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE linked marketplace.city_p0_distributor_admissions;
BEGIN
 IF NEW.application_status NOT IN ('REJECTED','WITHDRAWN') OR NEW.application_status=OLD.application_status OR
 current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN RETURN NEW; END IF;
 SELECT * INTO linked FROM marketplace.city_p0_distributor_admissions WHERE intake_id=NEW.id;
 IF NOT FOUND THEN RETURN NEW; END IF;
 UPDATE marketplace.organisations SET organisation_status='SUSPENDED',updated_at=clock_timestamp() WHERE id=linked.organisation_id;
 UPDATE marketplace.organisation_members SET membership_status='SUSPENDED' WHERE organisation_id=linked.organisation_id AND user_id=NEW.applicant_user_id
 AND membership_status IN ('INVITED','ACTIVE');
 INSERT INTO marketplace.audit_events(actor_user_id,organisation_id,action,target_type,target_id,event_metadata)
 VALUES(auth.uid(),linked.organisation_id,'CITY_P0_SYNTHETIC_DISTRIBUTOR_SUSPENDED','registration_intake',NEW.id,
 jsonb_build_object('reason',NEW.application_status,'synthetic_only',true));
 RETURN NEW;
END $$;
CREATE TRIGGER suspend_rejected_city_p0_test_distributor AFTER UPDATE OF application_status ON marketplace.registration_intakes
 FOR EACH ROW EXECUTE FUNCTION marketplace.suspend_rejected_city_p0_test_distributor();

REVOKE ALL ON FUNCTION marketplace.read_my_city_p0_distributor_admission(),
 marketplace.accept_my_city_p0_test_distributor_terms(uuid,text,boolean), marketplace.review_city_p0_test_distributor(uuid,uuid,text,boolean),
 marketplace.admit_city_p0_test_distributor(uuid,uuid,boolean),marketplace.suspend_rejected_city_p0_test_distributor()
 FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.read_my_city_p0_distributor_admission(),
 marketplace.accept_my_city_p0_test_distributor_terms(uuid,text,boolean), marketplace.review_city_p0_test_distributor(uuid,uuid,text,boolean),
 marketplace.admit_city_p0_test_distributor(uuid,uuid,boolean) TO authenticated;
CREATE FUNCTION marketplace.list_city_p0_test_distributor_queue()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=auth.uid();
 can_verify boolean:=marketplace.has_platform_role('VERIFIER');
 can_operate boolean:=marketplace.has_platform_role('OPERATIONS_ADMIN');
BEGIN
 IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' OR actor IS NULL OR NOT(can_verify OR can_operate) THEN
  RAISE EXCEPTION 'city_distributor_queue_staff_required' USING ERRCODE='42501';
 END IF;
 RETURN (SELECT coalesce(jsonb_agg(to_jsonb(work) ORDER BY submitted_at DESC,intake_id),'[]'::jsonb) FROM (
  SELECT p0.intake_id,intake.application_status AS status,intake.submitted_at,
   can_verify AND actor<>p0.applicant_id AND intake.application_status='SUBMITTED' AS can_start_review,
   can_verify AND actor<>p0.applicant_id AND intake.application_status IN ('UNDER_REVIEW','NEEDS_INFORMATION') AS can_preliminary_approve,
   can_verify AND actor<>p0.applicant_id AND intake.application_status IN ('UNDER_REVIEW','NEEDS_INFORMATION','APPROVED_IN_PRINCIPLE') AS can_reject,
   can_operate AND actor<>p0.applicant_id AND intake.application_status='APPROVED_IN_PRINCIPLE'
    AND coalesce(revision.actor_user_id NOT IN (actor,p0.applicant_id),false)
    AND EXISTS(SELECT 1 FROM marketplace.platform_roles r WHERE r.user_id=revision.actor_user_id AND r.platform_role='VERIFIER' AND r.revoked_at IS NULL)
    AND coalesce(terms.accepted_by=p0.applicant_id,false) AND admission.intake_id IS NULL AND intake.organisation_id IS NULL AS can_admit,
   CASE WHEN intake.application_status IN ('REJECTED','WITHDRAWN') THEN 'DISTRIBUTOR_SUSPENDED'
        WHEN admission.intake_id IS NOT NULL THEN 'DISTRIBUTOR_PENDING'
        WHEN intake.application_status='APPROVED_IN_PRINCIPLE' THEN
         CASE WHEN terms.intake_id IS NULL THEN 'DISTRIBUTOR_TERMS_PENDING' ELSE 'DISTRIBUTOR_OPERATIONS_PENDING' END
        ELSE 'DISTRIBUTOR_NOT_ADMITTED' END AS distributor_state
  FROM marketplace.franchise_p0_intake_documents p0
  JOIN marketplace.registration_intakes intake ON intake.id=p0.intake_id AND intake.applicant_user_id=p0.applicant_id
  LEFT JOIN marketplace.city_p0_distributor_terms terms ON terms.intake_id=p0.intake_id
  LEFT JOIN marketplace.city_p0_distributor_admissions admission ON admission.intake_id=p0.intake_id
  LEFT JOIN LATERAL(SELECT actor_user_id FROM marketplace.registration_review_events
   WHERE registration_intake_id=p0.intake_id AND event_type='APPROVED_IN_PRINCIPLE' AND decision_code='PRELIMINARY_REVIEW_PASSED'
   AND event_payload->>'review_checklist_version'='P0-CITY-DISTRIBUTOR-SYNTHETIC-1'
   ORDER BY created_at DESC,id DESC LIMIT 1) revision ON true
  WHERE p0.role='DISTRIBUTOR' AND intake.application_type='PARTNER' AND intake.intake_payload#>>'{profile,partner_type}'='DISTRIBUTOR'
  ORDER BY intake.submitted_at DESC,p0.intake_id LIMIT 20
 ) work);
END $$;
REVOKE ALL ON FUNCTION marketplace.list_city_p0_test_distributor_queue() FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.list_city_p0_test_distributor_queue() TO authenticated;
COMMIT;
