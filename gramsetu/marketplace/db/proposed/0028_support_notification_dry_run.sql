-- M7 isolated notification eligibility. This schema has no addresses, outbox or send path.
BEGIN;

CREATE TABLE marketplace.notification_dry_run_recipients (
  user_id uuid NOT NULL REFERENCES neon_auth."user"(id),
  channel text NOT NULL CHECK (channel IN ('EMAIL','SMS')),
  fixture_destination_valid boolean NOT NULL,
  PRIMARY KEY (user_id,channel)
);

CREATE TABLE marketplace.support_notification_dry_runs (
  attempt_id uuid PRIMARY KEY,
  triage_event_id uuid NOT NULL REFERENCES marketplace.support_ticket_triage_events(event_id),
  channel text NOT NULL CHECK (channel IN ('EMAIL','SMS')),
  purpose text NOT NULL CHECK (purpose IN ('SUPPORT_TICKET_UPDATE','MARKETING')),
  result text NOT NULL CHECK (result IN (
    'ELIGIBLE_IN_DRY_RUN','PURPOSE_BLOCKED','STALE_OR_UNSUPPORTED_EVENT','RECIPIENT_INVALID',
    'CONSENT_MISSING','CONSENT_WITHDRAWN','NOTICE_MISMATCH','DUPLICATE'
  )),
  consent_record_id uuid REFERENCES marketplace.consent_records(id),
  duplicate_of uuid REFERENCES marketplace.support_notification_dry_runs(attempt_id),
  evaluated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK ((result = 'DUPLICATE') = (duplicate_of IS NOT NULL))
);

CREATE UNIQUE INDEX support_notification_one_eligible_dry_run_idx
  ON marketplace.support_notification_dry_runs(triage_event_id,channel) WHERE result = 'ELIGIBLE_IN_DRY_RUN';

ALTER TABLE marketplace.notification_dry_run_recipients ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.support_notification_dry_runs ENABLE ROW LEVEL SECURITY;

CREATE TRIGGER support_notification_dry_runs_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.support_notification_dry_runs
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();

CREATE FUNCTION marketplace.evaluate_support_notification_dry_run(
  p_attempt_id uuid, p_triage_event_id uuid, p_channel text, p_purpose text
) RETURNS marketplace.support_notification_dry_runs
LANGUAGE plpgsql SET search_path = pg_catalog, marketplace, pg_temp
AS $$
DECLARE
  v_event marketplace.support_ticket_triage_events;
  v_ticket marketplace.support_tickets;
  v_consent marketplace.consent_records;
  v_attempt marketplace.support_notification_dry_runs;
  v_duplicate_of uuid;
  v_result text;
BEGIN
  IF p_attempt_id IS NULL OR p_triage_event_id IS NULL OR p_channel IS NULL OR p_channel NOT IN ('EMAIL','SMS')
     OR p_purpose IS NULL OR p_purpose NOT IN ('SUPPORT_TICKET_UPDATE','MARKETING') THEN
    RAISE EXCEPTION 'invalid_support_notification_dry_run' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO STRICT v_event FROM marketplace.support_ticket_triage_events WHERE event_id = p_triage_event_id;
  -- A single ticket lock serializes eligibility observations and triage transitions.
  SELECT * INTO STRICT v_ticket FROM marketplace.support_tickets WHERE id = v_event.support_ticket_id FOR UPDATE;
  SELECT * INTO v_attempt FROM marketplace.support_notification_dry_runs WHERE attempt_id = p_attempt_id;
  IF FOUND THEN
    IF (v_attempt.triage_event_id, v_attempt.channel, v_attempt.purpose)
       IS DISTINCT FROM (p_triage_event_id,p_channel,p_purpose) THEN
      RAISE EXCEPTION 'conflicting_support_notification_dry_run' USING ERRCODE = '22023';
    END IF;
    RETURN v_attempt;
  END IF;

  IF p_purpose <> 'SUPPORT_TICKET_UPDATE' THEN
    v_result := 'PURPOSE_BLOCKED';
  ELSIF v_event.action NOT IN ('WAIT_CUSTOMER','RESOLVE') OR v_event.next_status <> v_ticket.ticket_status
     OR EXISTS (
       SELECT 1 FROM marketplace.support_ticket_triage_events later_event
        WHERE later_event.support_ticket_id = v_ticket.id AND later_event.expected_revision > v_event.expected_revision
          AND later_event.previous_status <> later_event.next_status
     ) THEN
    v_result := 'STALE_OR_UNSUPPORTED_EVENT';
  ELSIF NOT EXISTS (
    SELECT 1 FROM marketplace.notification_dry_run_recipients recipient
     WHERE recipient.user_id = v_ticket.created_by AND recipient.channel = p_channel AND recipient.fixture_destination_valid
  ) THEN
    v_result := 'RECIPIENT_INVALID';
  ELSE
    SELECT * INTO v_consent FROM marketplace.consent_records
     WHERE user_id = v_ticket.created_by AND purpose = 'SUPPORT_TICKET_UPDATE_' || p_channel
     ORDER BY recorded_at DESC, (consent_state = 'WITHDRAWN') DESC, id DESC LIMIT 1;

    IF NOT FOUND THEN
      v_result := 'CONSENT_MISSING';
    ELSIF v_consent.consent_state = 'WITHDRAWN' THEN
      v_result := 'CONSENT_WITHDRAWN';
    ELSIF v_consent.notice_version <> 'GRAMSETU-SUPPORT-UPDATES-PRIVACY-1.0' THEN
      v_result := 'NOTICE_MISMATCH';
    ELSE
      SELECT attempt_id INTO v_duplicate_of FROM marketplace.support_notification_dry_runs
       WHERE triage_event_id = p_triage_event_id AND channel = p_channel AND result = 'ELIGIBLE_IN_DRY_RUN';
      v_result := CASE WHEN FOUND THEN 'DUPLICATE' ELSE 'ELIGIBLE_IN_DRY_RUN' END;
    END IF;
  END IF;

  INSERT INTO marketplace.support_notification_dry_runs
    (attempt_id,triage_event_id,channel,purpose,result,consent_record_id,duplicate_of)
  VALUES (p_attempt_id,p_triage_event_id,p_channel,p_purpose,v_result,v_consent.id,v_duplicate_of)
  ON CONFLICT (attempt_id) DO NOTHING RETURNING * INTO v_attempt;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'conflicting_support_notification_dry_run' USING ERRCODE = '22023';
  END IF;
  RETURN v_attempt;
END;
$$;

REVOKE ALL ON marketplace.notification_dry_run_recipients, marketplace.support_notification_dry_runs
  FROM PUBLIC, anonymous, authenticated;
REVOKE ALL ON FUNCTION marketplace.evaluate_support_notification_dry_run(uuid,uuid,text,text)
  FROM PUBLIC, anonymous, authenticated;

COMMIT;
