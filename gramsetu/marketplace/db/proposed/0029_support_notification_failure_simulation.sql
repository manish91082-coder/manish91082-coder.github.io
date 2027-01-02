-- M7 isolated simulation. Outcomes are fixtures; there is no worker, outbox, or provider.
BEGIN;

CREATE TABLE marketplace.support_notification_simulation_events (
  event_id uuid PRIMARY KEY,
  eligible_dry_run_id uuid NOT NULL REFERENCES marketplace.support_notification_dry_runs(attempt_id),
  eligibility_recheck_id uuid NOT NULL UNIQUE REFERENCES marketplace.support_notification_dry_runs(attempt_id),
  attempt_number integer NOT NULL CHECK (attempt_number BETWEEN 1 AND 3),
  simulated_at timestamptz NOT NULL CHECK (isfinite(simulated_at)),
  fixture_outcome text NOT NULL CHECK (fixture_outcome IN (
    'SIMULATED_SUCCESS','TRANSIENT_FAILURE','PERMANENT_FAILURE','OUTCOME_UNKNOWN'
  )),
  result text NOT NULL CHECK (result IN ('RETRY_SCHEDULED','SIMULATED_SUCCESS','STAFF_REVIEW','SUPPRESSED')),
  reason text NOT NULL CHECK (reason IN (
    'TRANSIENT_FAILURE','SIMULATED_SUCCESS','RETRY_LIMIT_REACHED','PERMANENT_FAILURE','OUTCOME_UNKNOWN','ELIGIBILITY_LOST'
  )),
  next_simulated_attempt_at timestamptz,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK ((result = 'RETRY_SCHEDULED') = (next_simulated_attempt_at IS NOT NULL)),
  UNIQUE (eligible_dry_run_id,attempt_number)
);

ALTER TABLE marketplace.support_notification_simulation_events ENABLE ROW LEVEL SECURITY;

CREATE TRIGGER support_notification_simulation_events_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.support_notification_simulation_events
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();

CREATE FUNCTION marketplace.record_support_notification_simulation(
  p_event_id uuid, p_eligible_dry_run_id uuid, p_simulated_at timestamptz, p_fixture_outcome text
) RETURNS marketplace.support_notification_simulation_events
LANGUAGE plpgsql SET search_path = pg_catalog, marketplace, pg_temp
AS $$
DECLARE
  v_origin marketplace.support_notification_dry_runs;
  v_recheck marketplace.support_notification_dry_runs;
  v_event marketplace.support_notification_simulation_events;
  v_attempt_number integer := 1;
  v_result text;
  v_reason text;
  v_next_attempt_at timestamptz;
BEGIN
  IF p_event_id IS NULL OR p_eligible_dry_run_id IS NULL OR p_simulated_at IS NULL OR NOT isfinite(p_simulated_at)
     OR p_fixture_outcome IS NULL OR p_fixture_outcome NOT IN (
       'SIMULATED_SUCCESS','TRANSIENT_FAILURE','PERMANENT_FAILURE','OUTCOME_UNKNOWN'
     ) THEN
    RAISE EXCEPTION 'invalid_support_notification_simulation' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_origin FROM marketplace.support_notification_dry_runs WHERE attempt_id = p_eligible_dry_run_id;
  IF NOT FOUND OR v_origin.result <> 'ELIGIBLE_IN_DRY_RUN' THEN
    RAISE EXCEPTION 'support_notification_simulation_not_eligible' USING ERRCODE = '55000';
  END IF;
  -- Use the same ticket lock as triage and eligibility to serialize retries.
  PERFORM 1 FROM marketplace.support_tickets ticket
    JOIN marketplace.support_ticket_triage_events event ON event.support_ticket_id = ticket.id
   WHERE event.event_id = v_origin.triage_event_id FOR UPDATE OF ticket;

  SELECT * INTO v_event FROM marketplace.support_notification_simulation_events WHERE event_id = p_event_id;
  IF FOUND THEN
    IF (v_event.eligible_dry_run_id,v_event.simulated_at,v_event.fixture_outcome)
       IS DISTINCT FROM (p_eligible_dry_run_id,p_simulated_at,p_fixture_outcome) THEN
      RAISE EXCEPTION 'conflicting_support_notification_simulation' USING ERRCODE = '22023';
    END IF;
    RETURN v_event;
  END IF;

  SELECT * INTO v_event FROM marketplace.support_notification_simulation_events
   WHERE eligible_dry_run_id = p_eligible_dry_run_id ORDER BY attempt_number DESC LIMIT 1;
  IF FOUND THEN
    IF v_event.result <> 'RETRY_SCHEDULED' THEN
      RAISE EXCEPTION 'support_notification_simulation_finished' USING ERRCODE = '55000';
    END IF;
    IF p_simulated_at < v_event.next_simulated_attempt_at THEN
      RAISE EXCEPTION 'support_notification_simulation_retry_not_due' USING ERRCODE = '55000';
    END IF;
    v_attempt_number := v_event.attempt_number + 1;
  END IF;

  SELECT * INTO v_recheck FROM marketplace.evaluate_support_notification_dry_run(
    gen_random_uuid(), v_origin.triage_event_id, v_origin.channel, v_origin.purpose
  );
  IF v_recheck.result <> 'DUPLICATE' OR v_recheck.duplicate_of IS DISTINCT FROM v_origin.attempt_id THEN
    v_result := 'SUPPRESSED';
    v_reason := 'ELIGIBILITY_LOST';
  ELSIF p_fixture_outcome = 'TRANSIENT_FAILURE' AND v_attempt_number < 3 THEN
    v_result := 'RETRY_SCHEDULED';
    v_reason := p_fixture_outcome;
    v_next_attempt_at := p_simulated_at + CASE v_attempt_number WHEN 1 THEN interval '1 minute' ELSE interval '5 minutes' END;
  ELSIF p_fixture_outcome = 'SIMULATED_SUCCESS' THEN
    v_result := 'SIMULATED_SUCCESS';
    v_reason := p_fixture_outcome;
  ELSE
    v_result := 'STAFF_REVIEW';
    v_reason := CASE WHEN p_fixture_outcome = 'TRANSIENT_FAILURE' THEN 'RETRY_LIMIT_REACHED' ELSE p_fixture_outcome END;
  END IF;

  INSERT INTO marketplace.support_notification_simulation_events
    (event_id,eligible_dry_run_id,eligibility_recheck_id,attempt_number,simulated_at,fixture_outcome,result,reason,next_simulated_attempt_at)
  VALUES (p_event_id,p_eligible_dry_run_id,v_recheck.attempt_id,v_attempt_number,p_simulated_at,p_fixture_outcome,v_result,v_reason,v_next_attempt_at)
  ON CONFLICT (event_id) DO NOTHING RETURNING * INTO v_event;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'conflicting_support_notification_simulation' USING ERRCODE = '22023';
  END IF;
  RETURN v_event;
END;
$$;

CREATE FUNCTION marketplace.support_notification_simulation_review_queue(p_limit integer DEFAULT 20)
RETURNS TABLE (simulation_event_id uuid, support_ticket_id uuid, channel text, reason text, created_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp
AS $$
DECLARE
  v_actor uuid := marketplace.current_auth_user_id();
  v_admin boolean := marketplace.has_platform_role('OPERATIONS_ADMIN') OR marketplace.has_platform_role('SUPER_ADMIN');
BEGIN
  IF v_actor IS NULL OR NOT (v_admin OR marketplace.has_platform_role('SUPPORT')) THEN
    RAISE EXCEPTION 'support_notification_simulation_review_not_authorised' USING ERRCODE = '42501';
  END IF;
  IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION 'invalid_support_notification_simulation_review_limit' USING ERRCODE = '22023';
  END IF;
  RETURN QUERY SELECT simulation.event_id,ticket.id,origin.channel,simulation.reason,simulation.recorded_at
    FROM marketplace.support_notification_simulation_events simulation
    JOIN marketplace.support_notification_dry_runs origin ON origin.attempt_id = simulation.eligible_dry_run_id
    JOIN marketplace.support_ticket_triage_events triage ON triage.event_id = origin.triage_event_id
    JOIN marketplace.support_tickets ticket ON ticket.id = triage.support_ticket_id
   WHERE simulation.result = 'STAFF_REVIEW' AND (v_admin OR ticket.assigned_to = v_actor)
   ORDER BY simulation.recorded_at,simulation.event_id
   LIMIT p_limit;
END;
$$;

REVOKE ALL ON marketplace.support_notification_simulation_events FROM PUBLIC, anonymous, authenticated;
REVOKE ALL ON FUNCTION marketplace.record_support_notification_simulation(uuid,uuid,timestamptz,text),
  marketplace.support_notification_simulation_review_queue(integer) FROM PUBLIC, anonymous, authenticated;
GRANT EXECUTE ON FUNCTION marketplace.support_notification_simulation_review_queue(integer) TO authenticated;

COMMIT;
