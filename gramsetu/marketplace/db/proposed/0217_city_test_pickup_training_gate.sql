-- Decision 60: evidence of assessed competence is a prerequisite, separate
-- from the existing approved staff role and buyer-confirmed pickup.
BEGIN;

CREATE TABLE marketplace.city_test_pickup_training_requirements(
 pickup_approval_id uuid PRIMARY KEY REFERENCES marketplace.partner_pickup_site_approvals(id),
 assessment_version text NOT NULL CHECK(length(btrim(assessment_version)) BETWEEN 1 AND 80)
);
CREATE TABLE marketplace.city_test_pickup_training_assessments(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 staff_authorization_id uuid NOT NULL REFERENCES marketplace.city_commercial_pickup_staff_authorizations(id),
 assessed_user_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 assessment_version text NOT NULL CHECK(length(btrim(assessment_version)) BETWEEN 1 AND 80),
 passed boolean NOT NULL,
 assessed_by uuid NOT NULL REFERENCES neon_auth."user"(id),
 evidence_sha256 text NOT NULL CHECK(evidence_sha256~'^[a-f0-9]{64}$'),
 assessed_at timestamptz NOT NULL CHECK(isfinite(assessed_at)),
 valid_until timestamptz NOT NULL CHECK(isfinite(valid_until) AND valid_until>assessed_at),
 revoked_at timestamptz,
 CHECK(assessed_user_id<>assessed_by),
 CHECK(revoked_at IS NULL OR revoked_at>=assessed_at),
 UNIQUE(staff_authorization_id,assessment_version,assessed_at)
);
ALTER TABLE marketplace.city_test_pickup_training_requirements ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_test_pickup_training_requirements FORCE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_test_pickup_training_assessments ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_test_pickup_training_assessments FORCE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.city_test_pickup_training_requirements,marketplace.city_test_pickup_training_assessments
 FROM PUBLIC,anonymous,authenticated;
CREATE TRIGGER city_test_pickup_training_policy_history
 BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.city_test_pickup_training_requirements
 FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();
CREATE TRIGGER city_test_pickup_training_assessment_history
 BEFORE UPDATE ON marketplace.city_test_pickup_training_assessments
 FOR EACH ROW EXECUTE FUNCTION marketplace.guard_city_commercial_activation_proof();
CREATE TRIGGER city_test_pickup_training_assessment_no_delete
 BEFORE DELETE OR TRUNCATE ON marketplace.city_test_pickup_training_assessments
 FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();

CREATE FUNCTION marketplace.bind_city_test_pickup_training_assessment() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
BEGIN
 IF current_database()!~'^gramsetu_stock_test_[0-9a-f]{12}$' OR NOT EXISTS(
  SELECT 1 FROM marketplace.city_commercial_pickup_staff_authorizations staff
  JOIN marketplace.organisation_members member ON member.id=staff.organisation_member_id AND member.user_id=NEW.assessed_user_id
  WHERE staff.id=NEW.staff_authorization_id AND staff.operation='HANDOVER'
  FOR UPDATE OF staff
 ) THEN RAISE EXCEPTION 'city_test_pickup_assessment_scope_denied' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER city_test_pickup_training_assessment_exact_staff
 BEFORE INSERT ON marketplace.city_test_pickup_training_assessments
 FOR EACH ROW EXECUTE FUNCTION marketplace.bind_city_test_pickup_training_assessment();

CREATE FUNCTION marketplace.guard_city_test_pickup_training() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE scope uuid; version text; grant_id uuid; assessment marketplace.city_test_pickup_training_assessments;
BEGIN
 IF current_database()!~'^gramsetu_stock_test_[0-9a-f]{12}$' THEN RETURN NEW; END IF;
 SELECT c.pickup_approval_id,policy.assessment_version INTO scope,version
 FROM marketplace.city_commercial_checkout_orders c
 JOIN marketplace.city_test_pickup_training_requirements policy ON policy.pickup_approval_id=c.pickup_approval_id
 WHERE c.stock_reservation_id=NEW.stock_reservation_id AND c.mode='test';
 IF NOT FOUND THEN RETURN NEW; END IF;
 IF marketplace.current_auth_user_id() IS DISTINCT FROM NEW.operator_user_id THEN
  RAISE EXCEPTION 'city_test_pickup_assessment_required' USING ERRCODE='42501'; END IF;
 grant_id:=marketplace.lock_city_commercial_pickup_staff(scope,'HANDOVER');
 SELECT a.* INTO assessment FROM marketplace.city_test_pickup_training_assessments a
 WHERE a.staff_authorization_id=grant_id AND a.assessed_user_id=NEW.operator_user_id AND a.assessment_version=version
  AND a.assessed_at<=clock_timestamp()
 ORDER BY a.assessed_at DESC LIMIT 1 FOR SHARE;
 IF NOT FOUND OR NOT assessment.passed OR assessment.revoked_at IS NOT NULL OR assessment.valid_until<=clock_timestamp() THEN
  RAISE EXCEPTION 'city_test_pickup_assessment_required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM marketplace.platform_roles r
 WHERE r.user_id=assessment.assessed_by AND r.platform_role='VERIFIER' AND r.revoked_at IS NULL AND r.granted_at<=assessment.assessed_at
 FOR SHARE;
 IF NOT FOUND OR EXISTS(
  SELECT 1 FROM marketplace.city_commercial_pickup_staff_authorizations staff
  JOIN marketplace.organisation_members assignee ON assignee.id=staff.organisation_member_id
  JOIN marketplace.organisation_members peer ON peer.organisation_id=assignee.organisation_id
  WHERE staff.id=grant_id AND peer.user_id=assessment.assessed_by AND peer.membership_status='ACTIVE'
 ) THEN RAISE EXCEPTION 'city_test_pickup_independent_assessment_required' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER city_test_pickup_training_before_handover
 BEFORE INSERT ON marketplace.assisted_pickup_handovers
 FOR EACH ROW EXECUTE FUNCTION marketplace.guard_city_test_pickup_training();

REVOKE ALL ON FUNCTION marketplace.bind_city_test_pickup_training_assessment(),marketplace.guard_city_test_pickup_training()
 FROM PUBLIC,anonymous,authenticated;
COMMIT;
