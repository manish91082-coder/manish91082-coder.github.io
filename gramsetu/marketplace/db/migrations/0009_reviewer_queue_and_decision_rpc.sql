-- GramSetu marketplace migration 0009
-- Reviewer queue and atomic, role-gated application decision workflow.
-- This does NOT create an organisation, verified producer/seller profile, SKU,
-- listing, price, inventory, service area, territory allocation, order or payment.

BEGIN;

ALTER TABLE marketplace.registration_review_events
  ADD COLUMN IF NOT EXISTS review_idempotency_key uuid NULL;

CREATE UNIQUE INDEX IF NOT EXISTS registration_review_events_actor_idempotency_key
  ON marketplace.registration_review_events(actor_user_id, review_idempotency_key)
  WHERE review_idempotency_key IS NOT NULL;

COMMENT ON COLUMN marketplace.registration_review_events.review_idempotency_key IS
  'Optional reviewer-action idempotency key. Repeated retries by the same reviewer return the original event instead of applying a second decision.';

-- All reviewer event writes must pass through the server-side decision RPC.
-- Reviewers retain the RLS-filtered read capability only.
REVOKE INSERT, UPDATE, DELETE ON TABLE marketplace.registration_review_events
  FROM PUBLIC, anonymous, authenticated;
GRANT SELECT ON TABLE marketplace.registration_review_events TO authenticated;

CREATE OR REPLACE FUNCTION marketplace.list_registration_review_queue(
  p_limit integer DEFAULT 50
)
RETURNS TABLE (
  intake_id uuid,
  application_type text,
  application_status text,
  form_schema_version text,
  submitted_at timestamptz,
  updated_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = marketplace, auth, pg_temp
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED' USING ERRCODE = '28000';
  END IF;

  IF NOT (
    marketplace.has_platform_role('VERIFIER')
    OR marketplace.has_platform_role('OPERATIONS_ADMIN')
    OR marketplace.has_platform_role('SUPER_ADMIN')
  ) THEN
    RAISE EXCEPTION 'REVIEWER_REQUIRED' USING ERRCODE = '42501';
  END IF;

  IF p_limit IS NULL OR p_limit < 1 OR p_limit > 100 THEN
    RAISE EXCEPTION 'INVALID_REVIEW_QUEUE_LIMIT' USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
  SELECT i.id, i.application_type, i.application_status,
         i.form_schema_version, i.submitted_at, i.updated_at
  FROM marketplace.registration_intakes AS i
  WHERE i.application_status IN ('SUBMITTED','UNDER_REVIEW','NEEDS_INFORMATION')
  ORDER BY i.submitted_at ASC, i.id ASC
  LIMIT p_limit;
END;
$function$;

CREATE OR REPLACE FUNCTION marketplace.review_registration(
  p_registration_intake_id uuid,
  p_event_type text,
  p_decision_code text,
  p_idempotency_key uuid,
  p_event_payload jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = marketplace, auth, pg_temp
AS $function$
DECLARE
  v_actor_user_id uuid := auth.uid();
  v_intake marketplace.registration_intakes%ROWTYPE;
  v_existing marketplace.registration_review_events%ROWTYPE;
  v_event_id uuid;
  v_next_status text;
  v_allowed_categories text[] := ARRAY[
    'IDENTITY_AUTHORITY','ORIGIN_ACTIVITY','PRODUCT_SPECIFICATION',
    'COMPLIANCE','MEDIA_RIGHTS','CAPACITY','OTHER'
  ]::text[];
BEGIN
  IF v_actor_user_id IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED' USING ERRCODE = '28000';
  END IF;

  IF NOT (
    marketplace.has_platform_role('VERIFIER')
    OR marketplace.has_platform_role('OPERATIONS_ADMIN')
    OR marketplace.has_platform_role('SUPER_ADMIN')
  ) THEN
    RAISE EXCEPTION 'REVIEWER_REQUIRED' USING ERRCODE = '42501';
  END IF;

  IF p_registration_intake_id IS NULL OR p_idempotency_key IS NULL THEN
    RAISE EXCEPTION 'INTAKE_AND_IDEMPOTENCY_KEY_REQUIRED' USING ERRCODE = '22023';
  END IF;

  IF p_event_type IS NULL OR p_event_type NOT IN (
    'STARTED_REVIEW','NEEDS_INFORMATION','APPROVED_IN_PRINCIPLE','REJECTED','NOTE_ADDED'
  ) THEN
    RAISE EXCEPTION 'UNSUPPORTED_REVIEW_EVENT' USING ERRCODE = '22023';
  END IF;

  IF jsonb_typeof(p_event_payload) IS DISTINCT FROM 'object'
     OR octet_length(p_event_payload::text) > 8192 THEN
    RAISE EXCEPTION 'INVALID_REVIEW_EVENT_PAYLOAD' USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1 FROM jsonb_object_keys(p_event_payload) AS item(key)
    WHERE key <> ALL (ARRAY['requested_evidence_categories','review_checklist_version']::text[])
  ) THEN
    RAISE EXCEPTION 'UNSUPPORTED_REVIEW_EVENT_FIELD' USING ERRCODE = '22023';
  END IF;

  IF p_event_payload ? 'review_checklist_version'
     AND length(coalesce(p_event_payload->>'review_checklist_version','')) > 100 THEN
    RAISE EXCEPTION 'REVIEW_CHECKLIST_VERSION_TOO_LONG' USING ERRCODE = '22023';
  END IF;

  IF p_event_payload ? 'requested_evidence_categories' THEN
    IF jsonb_typeof(p_event_payload->'requested_evidence_categories') IS DISTINCT FROM 'array' THEN
      RAISE EXCEPTION 'REQUESTED_EVIDENCE_CATEGORIES_MUST_BE_ARRAY' USING ERRCODE = '22023';
    END IF;
    IF EXISTS (
      SELECT 1
      FROM jsonb_array_elements_text(p_event_payload->'requested_evidence_categories') AS item(value)
      WHERE NOT (item.value = ANY(v_allowed_categories))
    ) THEN
      RAISE EXCEPTION 'UNSUPPORTED_EVIDENCE_CATEGORY' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF p_event_type = 'NEEDS_INFORMATION' THEN
    IF COALESCE(p_decision_code,'') NOT IN (
      'IDENTITY_AUTHORITY_REQUIRED','ORIGIN_EVIDENCE_REQUIRED',
      'PRODUCT_SPECIFICATION_REQUIRED','COMPLIANCE_REVIEW_REQUIRED',
      'MEDIA_RIGHTS_REQUIRED','CAPACITY_EVIDENCE_REQUIRED','OTHER'
    ) OR jsonb_typeof(p_event_payload->'requested_evidence_categories') IS DISTINCT FROM 'array'
       OR jsonb_array_length(p_event_payload->'requested_evidence_categories') < 1 THEN
      RAISE EXCEPTION 'INFORMATION_REQUEST_REQUIRES_CODE_AND_CATEGORIES' USING ERRCODE = '22023';
    END IF;
  ELSIF p_event_type = 'STARTED_REVIEW' THEN
    IF p_decision_code IS DISTINCT FROM 'REVIEW_STARTED'
       OR p_event_payload ? 'requested_evidence_categories' THEN
      RAISE EXCEPTION 'INVALID_START_REVIEW_DECISION' USING ERRCODE = '22023';
    END IF;
  ELSIF p_event_type = 'APPROVED_IN_PRINCIPLE' THEN
    IF p_decision_code IS DISTINCT FROM 'PRELIMINARY_REVIEW_PASSED'
       OR p_event_payload ? 'requested_evidence_categories' THEN
      RAISE EXCEPTION 'INVALID_PRELIMINARY_APPROVAL_DECISION' USING ERRCODE = '22023';
    END IF;
  ELSIF p_event_type = 'REJECTED' THEN
    IF COALESCE(p_decision_code,'') NOT IN ('NOT_ELIGIBLE','DUPLICATE_APPLICATION','OUT_OF_SCOPE','OTHER')
       OR p_event_payload ? 'requested_evidence_categories' THEN
      RAISE EXCEPTION 'INVALID_REJECTION_DECISION' USING ERRCODE = '22023';
    END IF;
  ELSIF p_event_type = 'NOTE_ADDED' THEN
    IF COALESCE(p_decision_code,'') NOT IN ('FOLLOW_UP_RECORDED','EVIDENCE_REFERENCED','CHECKLIST_UPDATED','OTHER')
       OR p_event_payload ? 'requested_evidence_categories' THEN
      RAISE EXCEPTION 'INVALID_REVIEW_NOTE_CODE' USING ERRCODE = '22023';
    END IF;
  END IF;

  SELECT * INTO v_intake
  FROM marketplace.registration_intakes AS i
  WHERE i.id = p_registration_intake_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'REGISTRATION_INTAKE_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  -- Idempotent retry: a reviewer action can be safely resent after a timeout.
  SELECT * INTO v_existing
  FROM marketplace.registration_review_events AS e
  WHERE e.actor_user_id = v_actor_user_id
    AND e.review_idempotency_key = p_idempotency_key;

  IF FOUND THEN
    IF v_existing.registration_intake_id IS DISTINCT FROM p_registration_intake_id
       OR v_existing.event_type IS DISTINCT FROM p_event_type
       OR v_existing.decision_code IS DISTINCT FROM p_decision_code
       OR v_existing.event_payload IS DISTINCT FROM p_event_payload THEN
      RAISE EXCEPTION 'REVIEW_IDEMPOTENCY_KEY_CONFLICT' USING ERRCODE = '22023';
    END IF;

    RETURN jsonb_build_object(
      'intake_id', p_registration_intake_id,
      'review_event_id', v_existing.id,
      'application_status', v_intake.application_status,
      'replayed', true,
      'organisation_created', false,
      'profile_created', false,
      'listing_created', false,
      'seller_verified', false
    );
  END IF;

  v_next_status := v_intake.application_status;

  IF p_event_type = 'STARTED_REVIEW' THEN
    IF v_intake.application_status NOT IN ('SUBMITTED','NEEDS_INFORMATION') THEN
      RAISE EXCEPTION 'INVALID_REVIEW_STATUS_TRANSITION' USING ERRCODE = '22023';
    END IF;
    v_next_status := 'UNDER_REVIEW';

  ELSIF p_event_type = 'NEEDS_INFORMATION' THEN
    IF v_intake.application_status NOT IN ('SUBMITTED','UNDER_REVIEW','NEEDS_INFORMATION','APPROVED_IN_PRINCIPLE') THEN
      RAISE EXCEPTION 'INVALID_REVIEW_STATUS_TRANSITION' USING ERRCODE = '22023';
    END IF;
    v_next_status := 'NEEDS_INFORMATION';

  ELSIF p_event_type = 'APPROVED_IN_PRINCIPLE' THEN
    IF v_intake.application_status NOT IN ('SUBMITTED','UNDER_REVIEW','NEEDS_INFORMATION') THEN
      RAISE EXCEPTION 'INVALID_REVIEW_STATUS_TRANSITION' USING ERRCODE = '22023';
    END IF;
    v_next_status := 'APPROVED_IN_PRINCIPLE';

  ELSIF p_event_type = 'REJECTED' THEN
    IF v_intake.application_status NOT IN ('SUBMITTED','UNDER_REVIEW','NEEDS_INFORMATION','APPROVED_IN_PRINCIPLE') THEN
      RAISE EXCEPTION 'INVALID_REVIEW_STATUS_TRANSITION' USING ERRCODE = '22023';
    END IF;
    v_next_status := 'REJECTED';

  ELSIF p_event_type = 'NOTE_ADDED' THEN
    v_next_status := v_intake.application_status;
  END IF;

  INSERT INTO marketplace.registration_review_events (
    registration_intake_id, actor_user_id, event_type, decision_code,
    reviewer_note, event_payload, review_idempotency_key
  )
  VALUES (
    p_registration_intake_id, v_actor_user_id, p_event_type, p_decision_code,
    NULL, p_event_payload, p_idempotency_key
  )
  RETURNING id INTO v_event_id;

  IF v_next_status IS DISTINCT FROM v_intake.application_status THEN
    UPDATE marketplace.registration_intakes
    SET application_status = v_next_status, updated_at = now()
    WHERE id = p_registration_intake_id;
  END IF;

  INSERT INTO marketplace.audit_events (
    actor_user_id, action, target_type, target_id, event_metadata
  )
  VALUES (
    v_actor_user_id,
    'REGISTRATION_REVIEW_ACTION',
    'registration_intake',
    p_registration_intake_id,
    jsonb_build_object(
      'event_type', p_event_type,
      'decision_code', p_decision_code,
      'previous_status', v_intake.application_status,
      'new_status', v_next_status,
      'review_event_id', v_event_id
    )
  );

  RETURN jsonb_build_object(
    'intake_id', p_registration_intake_id,
    'review_event_id', v_event_id,
    'application_status', v_next_status,
    'replayed', false,
    'organisation_created', false,
    'profile_created', false,
    'listing_created', false,
    'seller_verified', false
  );

EXCEPTION
  WHEN unique_violation THEN
    SELECT * INTO v_existing
    FROM marketplace.registration_review_events AS e
    WHERE e.actor_user_id = v_actor_user_id
      AND e.review_idempotency_key = p_idempotency_key;
    IF FOUND
       AND v_existing.registration_intake_id = p_registration_intake_id
       AND v_existing.event_type = p_event_type
       AND v_existing.decision_code IS NOT DISTINCT FROM p_decision_code
       AND v_existing.event_payload IS NOT DISTINCT FROM p_event_payload THEN
      SELECT i.application_status INTO v_next_status
      FROM marketplace.registration_intakes AS i
      WHERE i.id = p_registration_intake_id;
      RETURN jsonb_build_object(
        'intake_id', p_registration_intake_id,
        'review_event_id', v_existing.id,
        'application_status', v_next_status,
        'replayed', true,
        'organisation_created', false,
        'profile_created', false,
        'listing_created', false,
        'seller_verified', false
      );
    END IF;
    RAISE EXCEPTION 'REVIEW_IDEMPOTENCY_KEY_CONFLICT' USING ERRCODE = '22023';
END;
$function$;

REVOKE ALL ON FUNCTION marketplace.list_registration_review_queue(integer) FROM PUBLIC, anonymous;
REVOKE ALL ON FUNCTION marketplace.review_registration(uuid,text,text,uuid,jsonb) FROM PUBLIC, anonymous;
GRANT EXECUTE ON FUNCTION marketplace.list_registration_review_queue(integer) TO authenticated;
GRANT EXECUTE ON FUNCTION marketplace.review_registration(uuid,text,text,uuid,jsonb) TO authenticated;

COMMENT ON FUNCTION marketplace.list_registration_review_queue(integer) IS
  'Role-gated minimal application review queue. Returns no applicant identity, contact, intake payload, consent snapshot or KYC fields.';
COMMENT ON FUNCTION marketplace.review_registration(uuid,text,text,uuid,jsonb) IS
  'Atomic, allow-listed, idempotent reviewer decision. APPROVED_IN_PRINCIPLE never creates an organisation, profile, verified seller, SKU, listing or order.';

COMMIT;
