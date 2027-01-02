-- City MVP disposable synthetic seller-to-draft bridge.  An independently
-- reviewed seller still requires a separate operations site decision.  Do
-- not create a SKU, origin verification, listing, price, stock or commercial
-- entitlement here.  Existing draft APIs and the site roster remain canonical.
BEGIN;
DO $$
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'city_p0_draft_site_sandbox_only' USING ERRCODE='42501';
  END IF;
END;
$$;

CREATE TABLE marketplace.city_p0_seller_draft_sites (
  intake_id uuid PRIMARY KEY REFERENCES marketplace.city_p0_seller_admissions(intake_id),
  location_id uuid NOT NULL UNIQUE REFERENCES marketplace.inventory_locations(id),
  reviewer_user_id uuid NOT NULL REFERENCES neon_auth."user"(id),
  approved_by uuid NOT NULL REFERENCES neon_auth."user"(id),
  request_id uuid NOT NULL,
  approved_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE(approved_by,request_id),
  CHECK(reviewer_user_id<>approved_by)
);
ALTER TABLE marketplace.city_p0_seller_draft_sites ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_p0_seller_draft_sites FORCE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.city_p0_seller_draft_sites FROM PUBLIC,anonymous,authenticated;
CREATE TRIGGER city_p0_seller_draft_sites_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.city_p0_seller_draft_sites
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();

CREATE FUNCTION marketplace.approve_city_p0_test_seller_draft_site(p_intake_id uuid,p_request_id uuid,p_confirmed boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
DECLARE
  actor uuid := auth.uid();
  intake marketplace.registration_intakes%ROWTYPE;
  admission marketplace.city_p0_seller_admissions%ROWTYPE;
  saved marketplace.city_p0_seller_draft_sites%ROWTYPE;
  reviewer uuid;
  location uuid;
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' OR actor IS NULL THEN
    RAISE EXCEPTION 'city_p0_draft_site_sandbox_only' USING ERRCODE='42501';
  END IF;
  PERFORM 1 FROM marketplace.platform_roles WHERE user_id=actor
    AND platform_role IN ('OPERATIONS_ADMIN','SUPER_ADMIN') AND revoked_at IS NULL FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'city_p0_draft_site_operations_required' USING ERRCODE='42501'; END IF;
  IF p_intake_id IS NULL OR p_request_id IS NULL OR p_confirmed IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'city_p0_draft_site_confirmation_required' USING ERRCODE='22023';
  END IF;
  -- Same lock order as synthetic admission/rejection: intake then role records.
  SELECT * INTO intake FROM marketplace.registration_intakes WHERE id=p_intake_id FOR UPDATE;
  IF NOT FOUND OR intake.applicant_user_id=actor OR intake.application_type<>'SELLER' THEN
    RAISE EXCEPTION 'city_p0_draft_site_intake_unavailable' USING ERRCODE='42501';
  END IF;
  IF intake.application_status<>'APPROVED_IN_PRINCIPLE' THEN
    RAISE EXCEPTION 'city_p0_draft_site_admission_required' USING ERRCODE='55000';
  END IF;
  SELECT * INTO admission FROM marketplace.city_p0_seller_admissions WHERE intake_id=p_intake_id;
  IF NOT FOUND OR intake.organisation_id IS DISTINCT FROM admission.organisation_id THEN
    RAISE EXCEPTION 'city_p0_draft_site_admission_required' USING ERRCODE='55000';
  END IF;
  IF NOT EXISTS(SELECT 1 FROM marketplace.franchise_p0_seller_agreements
                WHERE intake_id=p_intake_id AND version='P0-SELLER-1') OR
     intake.intake_payload#>>'{operating_site,state}' IS DISTINCT FROM 'Madhya Pradesh' OR
     intake.intake_payload#>>'{operating_site,district}' IS DISTINCT FROM 'Ujjain' THEN
    RAISE EXCEPTION 'city_p0_draft_site_test_scope_required' USING ERRCODE='55000';
  END IF;
  SELECT event.actor_user_id INTO reviewer FROM marketplace.registration_review_events event
    WHERE event.id=admission.reviewer_event_id AND event.registration_intake_id=intake.id
      AND event.event_type='APPROVED_IN_PRINCIPLE' AND event.decision_code='PRELIMINARY_REVIEW_PASSED';
  IF reviewer IS NULL OR reviewer IN (actor,intake.applicant_user_id) THEN
    RAISE EXCEPTION 'city_p0_draft_site_independent_reviewer_required' USING ERRCODE='42501';
  END IF;
  PERFORM 1 FROM marketplace.platform_roles WHERE user_id=reviewer
    AND platform_role='VERIFIER' AND revoked_at IS NULL FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'city_p0_draft_site_independent_reviewer_required' USING ERRCODE='42501'; END IF;

  PERFORM 1 FROM marketplace.organisations org
    JOIN marketplace.seller_profiles seller ON seller.organisation_id=org.id
    JOIN marketplace.organisation_members member ON member.organisation_id=org.id
      AND member.user_id=intake.applicant_user_id
    WHERE org.id=admission.organisation_id AND org.created_by=intake.applicant_user_id
      AND org.organisation_type='SELLER' AND org.organisation_status='VERIFIED'
      AND seller.verification_status='VERIFIED' AND member.member_role='OWNER' AND member.membership_status='ACTIVE'
    FOR SHARE OF org,seller,member;
  IF NOT FOUND THEN RAISE EXCEPTION 'city_p0_draft_site_admission_required' USING ERRCODE='55000'; END IF;

  SELECT * INTO saved FROM marketplace.city_p0_seller_draft_sites WHERE intake_id=p_intake_id;
  IF FOUND THEN
    IF saved.approved_by<>actor OR saved.request_id<>p_request_id OR saved.reviewer_user_id<>reviewer THEN
      RAISE EXCEPTION 'city_p0_draft_site_already_recorded' USING ERRCODE='22023';
    END IF;
    -- Do not reanimate a previously deactivated site or revoked grant.
    PERFORM 1 FROM marketplace.inventory_locations WHERE id=saved.location_id
      AND organisation_id=admission.organisation_id AND location_status='ACTIVE' FOR SHARE;
    IF NOT FOUND OR NOT EXISTS (SELECT 1 FROM marketplace.listing_draft_site_access
        WHERE location_id=saved.location_id AND user_id=intake.applicant_user_id AND capability='AUTHOR' AND revoked_at IS NULL)
      OR NOT EXISTS (SELECT 1 FROM marketplace.listing_draft_site_access
        WHERE location_id=saved.location_id AND user_id=reviewer AND capability='REVIEWER' AND revoked_at IS NULL) THEN
      RAISE EXCEPTION 'city_p0_draft_site_unavailable' USING ERRCODE='55000';
    END IF;
    RETURN jsonb_build_object('intake_id',p_intake_id,'location_id',saved.location_id,
      'synthetic_only',true,'replayed',true);
  END IF;
  IF EXISTS(SELECT 1 FROM marketplace.city_p0_seller_draft_sites WHERE approved_by=actor AND request_id=p_request_id) THEN
    RAISE EXCEPTION 'city_p0_draft_site_request_conflict' USING ERRCODE='22023';
  END IF;
  INSERT INTO marketplace.inventory_locations(organisation_id,location_name,district,location_status)
    VALUES (admission.organisation_id,'काल्पनिक QA प्रारूप केंद्र','Ujjain','ACTIVE')
    RETURNING id INTO location;
  INSERT INTO marketplace.listing_draft_site_access(location_id,user_id,capability)
    VALUES (location,intake.applicant_user_id,'AUTHOR'),(location,reviewer,'REVIEWER');
  INSERT INTO marketplace.city_p0_seller_draft_sites(intake_id,location_id,reviewer_user_id,approved_by,request_id)
    VALUES (p_intake_id,location,reviewer,actor,p_request_id);
  INSERT INTO marketplace.audit_events(actor_user_id,organisation_id,action,target_type,target_id,request_id,event_metadata)
    VALUES (actor,admission.organisation_id,'CITY_P0_SYNTHETIC_DRAFT_SITE_APPROVED','inventory_location',location,p_request_id::text,
      jsonb_build_object('intake_id',p_intake_id,'synthetic_only',true));
  RETURN jsonb_build_object('intake_id',p_intake_id,'location_id',location,'synthetic_only',true,'replayed',false);
END;
$$;

CREATE FUNCTION marketplace.suspend_rejected_city_p0_test_seller_draft_site()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
DECLARE
  site marketplace.city_p0_seller_draft_sites%ROWTYPE;
BEGIN
  IF NEW.application_status NOT IN ('REJECTED','WITHDRAWN') OR
     OLD.application_status=NEW.application_status OR current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RETURN NEW;
  END IF;
  SELECT * INTO site FROM marketplace.city_p0_seller_draft_sites WHERE intake_id=NEW.id;
  IF NOT FOUND THEN RETURN NEW; END IF;
  UPDATE marketplace.inventory_locations SET location_status='SUSPENDED' WHERE id=site.location_id;
  UPDATE marketplace.listing_draft_site_access SET revoked_at=clock_timestamp()
    WHERE location_id=site.location_id AND revoked_at IS NULL
      AND ((user_id=NEW.applicant_user_id AND capability='AUTHOR') OR
           (user_id=site.reviewer_user_id AND capability='REVIEWER'));
  INSERT INTO marketplace.audit_events(actor_user_id,organisation_id,action,target_type,target_id,event_metadata)
    VALUES (auth.uid(),NEW.organisation_id,'CITY_P0_SYNTHETIC_DRAFT_SITE_SUSPENDED','inventory_location',site.location_id,
      jsonb_build_object('intake_id',NEW.id,'synthetic_only',true,'reason',NEW.application_status));
  RETURN NEW;
END;
$$;
CREATE TRIGGER suspend_rejected_city_p0_test_seller_draft_site AFTER UPDATE OF application_status ON marketplace.registration_intakes
FOR EACH ROW EXECUTE FUNCTION marketplace.suspend_rejected_city_p0_test_seller_draft_site();

REVOKE ALL ON FUNCTION marketplace.approve_city_p0_test_seller_draft_site(uuid,uuid,boolean),
  marketplace.suspend_rejected_city_p0_test_seller_draft_site() FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.approve_city_p0_test_seller_draft_site(uuid,uuid,boolean) TO authenticated;

COMMIT;
