-- PROPOSED ONLY: GramSetu registration intake table
-- This file is a design artefact. It has NOT been applied to Neon.
-- First reconcile the source SQL for migrations 0001-0003 from the migration ledger.
-- Apply to marketplace-schema-dev only after code review and RLS tests.

BEGIN;

CREATE TABLE IF NOT EXISTS marketplace.registration_intakes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_type text NOT NULL CHECK (
    application_type = ANY (ARRAY['PRODUCER','SELLER','PARTNER','FRANCHISE']::text[])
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
  assigned_reviewer_user_id uuid NULL REFERENCES neon_auth."user"(id) ON DELETE RESTRICT,
  reviewed_at timestamptz NULL,
  decision_code text NULL,
  reviewer_note text NULL,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT registration_intakes_applicant_idempotency_key
    UNIQUE (applicant_user_id, idempotency_key)
);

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
      AND marketplace.is_org_member(organisation_id)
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
      OR marketplace.is_org_member(organisation_id)
    )
  );

CREATE POLICY registration_intakes_withdraw_own
  ON marketplace.registration_intakes
  FOR UPDATE TO authenticated
  USING (
    applicant_user_id = auth.uid()
    AND application_status IN ('SUBMITTED','NEEDS_INFORMATION')
  )
  WITH CHECK (
    applicant_user_id = auth.uid()
    AND application_status = 'WITHDRAWN'
  );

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
  'Authenticated application intake envelope. Payload is versioned and is normalised into producer/seller/partner/franchise domain tables after human review.';

COMMIT;
