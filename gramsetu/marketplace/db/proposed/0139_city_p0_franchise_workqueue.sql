-- Disposable franchise staff projection; no activation or elevated role grant.
BEGIN;
DO $$ BEGIN
 IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
  RAISE EXCEPTION 'city_franchise_admission_sandbox_only' USING ERRCODE='42501';
 END IF;
END $$;
CREATE FUNCTION marketplace.list_city_p0_test_franchise_queue()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=auth.uid();
 can_verify boolean:=marketplace.has_platform_role('VERIFIER');
 can_operate boolean:=marketplace.has_platform_role('OPERATIONS_ADMIN');
BEGIN
 IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' OR actor IS NULL OR NOT(can_verify OR can_operate) THEN
  RAISE EXCEPTION 'city_franchise_queue_staff_required' USING ERRCODE='42501';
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
   CASE WHEN intake.application_status IN ('REJECTED','WITHDRAWN') THEN 'FRANCHISE_SUSPENDED'
        WHEN admission.intake_id IS NOT NULL THEN 'FRANCHISE_PENDING'
        WHEN intake.application_status='APPROVED_IN_PRINCIPLE' THEN
         CASE WHEN terms.intake_id IS NULL THEN 'FRANCHISE_TERMS_PENDING' ELSE 'FRANCHISE_OPERATIONS_PENDING' END
        ELSE 'FRANCHISE_NOT_ADMITTED' END AS franchise_state
  FROM marketplace.franchise_p0_intake_documents p0
  JOIN marketplace.registration_intakes intake ON intake.id=p0.intake_id AND intake.applicant_user_id=p0.applicant_id
  LEFT JOIN marketplace.city_p0_franchise_terms terms ON terms.intake_id=p0.intake_id
  LEFT JOIN marketplace.city_p0_franchise_admissions admission ON admission.intake_id=p0.intake_id
  LEFT JOIN LATERAL(SELECT actor_user_id FROM marketplace.registration_review_events
   WHERE registration_intake_id=p0.intake_id AND event_type='APPROVED_IN_PRINCIPLE' AND decision_code='PRELIMINARY_REVIEW_PASSED'
   AND event_payload->>'review_checklist_version'='P0-CITY-FRANCHISE-SYNTHETIC-1'
   ORDER BY created_at DESC,id DESC LIMIT 1) revision ON true
  WHERE p0.role='FRANCHISE' AND intake.application_type='FRANCHISE'
  ORDER BY intake.submitted_at DESC,p0.intake_id LIMIT 20
 ) work);
END $$;
REVOKE ALL ON FUNCTION marketplace.list_city_p0_test_franchise_queue() FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.list_city_p0_test_franchise_queue() TO authenticated;
COMMIT;
