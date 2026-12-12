-- PROPOSED ONLY: GramSetu registration intake table
-- This file is a design artefact. It has NOT been applied to Neon.
-- First reconcile the source SQL for migrations 0001-0003 from the migration ledger.
-- Apply to marketplace-schema-dev only after code review and RLS tests.

BEGIN;

CREATE TABLE IF NOT EXISTS marketplace.registration_intakes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_type text NOT NULL CHECK (
    application_type = ANY (ARRAY['PRODUCER','SELLER','PARTNER','DELIVERY','FRANCHISE']::text[])
  ),
  applicant_user_id uuid NOT NULL REFERENCES neon_auth."user"(id) ON DELETE RESTRICT,
  organisation_id uuid NULL REFERENCES marketplace.organisations(id) ON DELETE RESTRICT,
  application_status text NOT NULL DEFAULT 'SUBMITTED'
    CHECK (application_status = ANY (ARRAY[
      'SUBMITTED','UNDER_REVIEW','NEEDS_INFORMATION',
      'APPROVED_IN_PRINCIPLE','REJECTED','WITHDRAWN'
    ]::text[])),
  form_schema_version text NOT NULL,
  intake_payload jsonb NOT NULL CHECK (jsonb_typeof(intake_payload) = 'object'),
  consent_snapshot jsonb NOT NULL CHECK (jsonb_typeof(consent_snapshot) = 'object'),
  idempotency_key uuid NOT NULL,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT registration_intakes_applicant_idempotency_key
    UNIQUE (applicant_user_id, idempotency_key)
);

CREATE TABLE IF NOT EXISTS marketplace.registration_review_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  registration_intake_id uuid NOT NULL REFERENCES marketplace.registration_intakes(id) ON DELETE RESTRICT,
  actor_user_id uuid NOT NULL REFERENCES neon_auth."user"(id) ON DELETE RESTRICT,
  event_type text NOT NULL CHECK (
    event_type = ANY (ARRAY[
      'ASSIGNED','STARTED_REVIEW','NEEDS_INFORMATION','APPROVED_IN_PRINCIPLE',
      'REJECTED','WITHDRAWAL_RECORDED','NOTE_ADDED'
    ]::text[])
  ),
  decision_code text NULL,
  reviewer_note text NULL,
  event_payload jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(event_payload) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS registration_review_events_intake_created_idx
  ON marketplace.registration_review_events(registration_intake_id, created_at DESC);

ALTER TABLE marketplace.registration_review_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY registration_review_events_operations_read
  ON marketplace.registration_review_events
  FOR SELECT TO authenticated
  USING (
    marketplace.has_platform_role('OPERATIONS_ADMIN'::text)
    OR marketplace.has_platform_role('VERIFIER'::text)
    OR marketplace.has_platform_role('SUPER_ADMIN'::text)
  );

CREATE POLICY registration_review_events_operations_insert
  ON marketplace.registration_review_events
  FOR INSERT TO authenticated
  WITH CHECK (
    actor_user_id = auth.uid()
    AND (
      marketplace.has_platform_role('OPERATIONS_ADMIN'::text)
      OR marketplace.has_platform_role('VERIFIER'::text)
      OR marketplace.has_platform_role('SUPER_ADMIN'::text)
    )
  );

CREATE POLICY registration_review_events_no_update
  ON marketplace.registration_review_events
  FOR UPDATE TO authenticated
  USING (false)
  WITH CHECK (false);

CREATE POLICY registration_review_events_no_delete
  ON marketplace.registration_review_events
  FOR DELETE TO authenticated
  USING (false);

CREATE INDEX IF NOT EXISTS registration_intakes_applicant_status_idx
  ON marketplace.registration_intakes(applicant_user_id, application_status, created_at DESC);

CREATE INDEX IF NOT EXISTS registration_intakes_org_status_idx
  ON marketplace.registration_intakes(organisation_id, application_status, created_at DESC);

CREATE INDEX IF NOT EXISTS registration_intakes_type_status_idx
  ON marketplace.registration_intakes(application_type, application_status, submitted_at DESC);

ALTER TABLE marketplace.registration_intakes ENABLE ROW LEVEL SECURITY;

CREATE POLICY registration_intakes_read_owner_or_reviewer
  ON marketplace.registration_intakes
  FOR SELECT TO authenticated
  USING (
    applicant_user_id = auth.uid()
    OR (
      organisation_id IS NOT NULL
      AND EXISTS (
        SELECT 1
        FROM marketplace.organisation_members AS member
        WHERE member.organisation_id = registration_intakes.organisation_id
          AND member.user_id = auth.uid()
          AND member.membership_status = 'ACTIVE'
          AND member.member_role IN ('OWNER','ADMIN')
      )
    )
    OR marketplace.has_platform_role('OPERATIONS_ADMIN'::text)
    OR marketplace.has_platform_role('VERIFIER'::text)
    OR marketplace.has_platform_role('SUPER_ADMIN'::text)
  );

CREATE POLICY registration_intakes_insert_own
  ON marketplace.registration_intakes
  FOR INSERT TO authenticated
  WITH CHECK (
    applicant_user_id = auth.uid()
    AND application_status = 'SUBMITTED'
    AND (
      organisation_id IS NULL
      OR EXISTS (
        SELECT 1
        FROM marketplace.organisation_members AS member
        WHERE member.organisation_id = registration_intakes.organisation_id
          AND member.user_id = auth.uid()
          AND member.membership_status = 'ACTIVE'
          AND member.member_role IN ('OWNER','ADMIN')
      )
    )
  );

-- Applicant withdrawal must be exposed via a server-controlled RPC that changes
-- only application_status and appends an audit event. Do not grant broad UPDATE
-- access on the intake row to applicants.

CREATE POLICY registration_intakes_operations_update
  ON marketplace.registration_intakes
  FOR UPDATE TO authenticated
  USING (
    marketplace.has_platform_role('OPERATIONS_ADMIN'::text)
    OR marketplace.has_platform_role('SUPER_ADMIN'::text)
  )
  WITH CHECK (
    marketplace.has_platform_role('OPERATIONS_ADMIN'::text)
    OR marketplace.has_platform_role('SUPER_ADMIN'::text)
  );

COMMENT ON TABLE marketplace.registration_intakes IS
  'Authenticated application intake envelope. Payload is versioned and is normalised into producer/seller/local-partner/delivery/franchise domain tables after human review.';

COMMIT;
