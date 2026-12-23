-- Local synthetic City onboarding UI bridge. No new commercial listing/stock rights.
BEGIN;
DO $$
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'city_p0_draft_site_sandbox_only' USING ERRCODE='42501';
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
      COALESCE(p0.role='SELLER' AND can_operate AND actor<>p0.applicant_id AND intake.application_status='APPROVED_IN_PRINCIPLE'
        AND admission.intake_id IS NOT NULL AND draft_site.intake_id IS NULL AND
        COALESCE(rev.actor_user_id NOT IN (actor,p0.applicant_id),false) AND
        EXISTS (SELECT 1 FROM marketplace.platform_roles reviewer_role
          WHERE reviewer_role.user_id=rev.actor_user_id AND reviewer_role.platform_role='VERIFIER' AND reviewer_role.revoked_at IS NULL)
        AND org.organisation_status='VERIFIED' AND seller.verification_status='VERIFIED'
        AND member.membership_status='ACTIVE' AND member.member_role='OWNER',false) AS can_approve_site,
      CASE WHEN draft_site.intake_id IS NULL THEN
        CASE WHEN admission.intake_id IS NOT NULL AND intake.application_status='APPROVED_IN_PRINCIPLE'
          THEN 'SITE_PENDING' ELSE 'SITE_UNAVAILABLE' END
        WHEN draft_location.location_status='ACTIVE' AND org.organisation_status='VERIFIED'
          AND seller.verification_status='VERIFIED' AND member.membership_status='ACTIVE'
          THEN 'SITE_ACTIVE' ELSE 'SITE_SUSPENDED' END AS site_state,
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
    LEFT JOIN marketplace.city_p0_seller_draft_sites draft_site ON draft_site.intake_id=p0.intake_id
    LEFT JOIN marketplace.inventory_locations draft_location ON draft_location.id=draft_site.location_id
    LEFT JOIN marketplace.organisations org ON org.id=admission.organisation_id
    LEFT JOIN marketplace.seller_profiles seller ON seller.organisation_id=org.id
    LEFT JOIN marketplace.organisation_members member ON member.organisation_id=org.id AND member.user_id=p0.applicant_id
    ORDER BY intake.submitted_at DESC,p0.intake_id LIMIT 20
  ) work);
END;
$$;

CREATE FUNCTION marketplace.search_city_p0_listing_families(p_location uuid,p_query text,p_limit integer DEFAULT 20)
RETURNS TABLE (family_id uuid,family_name text,category_code text,district_reference text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
DECLARE
  query text := lower(btrim(p_query));
  org uuid;
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'city_p0_draft_site_sandbox_only' USING ERRCODE='42501';
  END IF;
  org := marketplace.listing_draft_site_organisation(p_location,'AUTHOR');
  IF org IS NULL OR NOT EXISTS (
    SELECT 1 FROM marketplace.city_p0_seller_draft_sites site
    JOIN marketplace.city_p0_seller_admissions admission ON admission.intake_id=site.intake_id
    WHERE site.location_id=p_location AND admission.organisation_id=org
  ) THEN RAISE EXCEPTION 'listing_draft_unavailable' USING ERRCODE='42501'; END IF;
  IF query IS NULL OR length(query) NOT BETWEEN 1 AND 100 OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 20 THEN
    RAISE EXCEPTION 'city_p0_listing_family_search_invalid' USING ERRCODE='22023';
  END IF;
  -- Only the existing canonical discovery references; no seller, private
  -- evidence, pricing, stock or orderable fields are returned.
  RETURN QUERY SELECT family.id,family.family_name,family.category_code,family.district_reference
    FROM marketplace.catalogue_families family
    LEFT JOIN marketplace.catalogue_seed_records seed
      ON seed.seed_import_id=family.seed_import_id AND seed.source_record_id=family.seed_record_id
    WHERE family.family_status<>'ARCHIVED' AND lower(family.category_code)<>'services'
      AND lower(coalesce(family.category_group,''))<>'services'
      AND (strpos(lower(family.family_name),query)>0 OR strpos(lower(coalesce(seed.raw_record->>'name_hi','')),query)>0
        OR strpos(lower(coalesce(family.district_reference,'')),query)>0)
    ORDER BY family.family_name,family.id LIMIT p_limit;
END;
$$;
REVOKE ALL ON FUNCTION marketplace.search_city_p0_listing_families(uuid,text,integer)
  FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.search_city_p0_listing_families(uuid,text,integer) TO authenticated;

COMMIT;
