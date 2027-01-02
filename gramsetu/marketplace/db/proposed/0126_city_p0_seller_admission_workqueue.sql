-- Isolated test work queue, no new hosted or live permissions.
BEGIN;
DO $$
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'city_seller_admission_sandbox_only' USING ERRCODE='42501';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION marketplace.list_franchise_p0_intake_queue()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
DECLARE
  actor uuid := auth.uid();
  can_verify boolean := marketplace.has_platform_role('VERIFIER');
  can_operate boolean := marketplace.has_platform_role('OPERATIONS_ADMIN') OR marketplace.has_platform_role('SUPER_ADMIN');
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' OR actor IS NULL OR NOT (can_verify OR can_operate) THEN
    RAISE EXCEPTION 'REVIEWER_REQUIRED' USING ERRCODE='42501';
  END IF;
  RETURN (SELECT COALESCE(jsonb_agg(to_jsonb(work) ORDER BY work.submitted_at DESC,work.intake_id),'[]'::jsonb) FROM (
    SELECT p0.intake_id,p0.role,intake.application_status AS status,intake.submitted_at,
      actor<>p0.applicant_id AND intake.application_status='SUBMITTED' AS can_start_review,
      p0.role='SELLER' AND actor<>p0.applicant_id AND can_verify
        AND intake.application_status IN ('UNDER_REVIEW','NEEDS_INFORMATION') AS can_preliminary_approve,
      p0.role='SELLER' AND actor<>p0.applicant_id AND can_verify
        AND intake.application_status IN ('UNDER_REVIEW','NEEDS_INFORMATION','APPROVED_IN_PRINCIPLE') AS can_reject,
      p0.role='SELLER' AND can_operate AND actor<>p0.applicant_id AND
        intake.application_status='APPROVED_IN_PRINCIPLE' AND
        COALESCE(rev.actor_user_id NOT IN (actor,p0.applicant_id),false) AND
        agreement.intake_id IS NOT NULL AND admission.intake_id IS NULL AND intake.organisation_id IS NULL AS can_admit,
      CASE WHEN admission.intake_id IS NOT NULL THEN
        CASE WHEN org.organisation_status='VERIFIED' AND seller.verification_status='VERIFIED'
          AND member.membership_status='ACTIVE' AND intake.application_status='APPROVED_IN_PRINCIPLE'
          THEN 'ADMITTED' ELSE 'SUSPENDED' END
        WHEN p0.role='SELLER' AND intake.application_status='APPROVED_IN_PRINCIPLE'
        THEN CASE WHEN agreement.intake_id IS NULL THEN 'AGREEMENT_PENDING' ELSE 'OPERATIONS_PENDING' END
        ELSE 'NOT_ADMITTED' END AS admission_state
    FROM marketplace.franchise_p0_intake_documents p0
    JOIN marketplace.registration_intakes intake ON intake.id=p0.intake_id AND intake.applicant_user_id=p0.applicant_id
    LEFT JOIN marketplace.franchise_p0_seller_agreements agreement ON agreement.intake_id=p0.intake_id AND agreement.version='P0-SELLER-1'
    LEFT JOIN LATERAL (SELECT actor_user_id FROM marketplace.registration_review_events
      WHERE registration_intake_id=p0.intake_id AND event_type='APPROVED_IN_PRINCIPLE' AND decision_code='PRELIMINARY_REVIEW_PASSED'
      ORDER BY created_at DESC,id DESC LIMIT 1) rev ON true
    LEFT JOIN marketplace.city_p0_seller_admissions admission ON admission.intake_id=p0.intake_id
    LEFT JOIN marketplace.organisations org ON org.id=admission.organisation_id
    LEFT JOIN marketplace.seller_profiles seller ON seller.organisation_id=org.id
    LEFT JOIN marketplace.organisation_members member ON member.organisation_id=org.id AND member.user_id=p0.applicant_id
    ORDER BY intake.submitted_at DESC,p0.intake_id LIMIT 20
  ) work);
END;
$$;

CREATE FUNCTION marketplace.review_city_p0_test_seller(p_intake_id uuid,p_request_id uuid,p_action text,p_confirmed boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' OR auth.uid() IS NULL
      OR NOT marketplace.has_platform_role('VERIFIER') THEN
    RAISE EXCEPTION 'city_seller_admission_verifier_required' USING ERRCODE='42501';
  END IF;
  IF p_confirmed IS DISTINCT FROM true OR p_action IS NULL OR p_action NOT IN ('APPROVE','REJECT') OR p_request_id IS NULL THEN
    RAISE EXCEPTION 'city_seller_review_confirmation_required' USING ERRCODE='22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM marketplace.franchise_p0_intake_documents
      WHERE intake_id=p_intake_id AND role='SELLER' AND applicant_id<>auth.uid()) THEN
    RAISE EXCEPTION 'city_seller_admission_intake_unavailable' USING ERRCODE='42501';
  END IF;
  RETURN marketplace.review_registration(p_intake_id,
      CASE p_action WHEN 'APPROVE' THEN 'APPROVED_IN_PRINCIPLE' ELSE 'REJECTED' END,
      CASE p_action WHEN 'APPROVE' THEN 'PRELIMINARY_REVIEW_PASSED' ELSE 'OTHER' END,
      p_request_id,'{"review_checklist_version":"P0-CITY-SELLER-SYNTHETIC-1"}'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION marketplace.list_franchise_p0_intake_queue(),
  marketplace.review_city_p0_test_seller(uuid,uuid,text,boolean) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.list_franchise_p0_intake_queue(),
  marketplace.review_city_p0_test_seller(uuid,uuid,text,boolean) TO authenticated;
COMMIT;
