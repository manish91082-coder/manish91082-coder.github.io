-- M6/M7 disposable return discrepancy queue and internal Support handoff.
BEGIN;

CREATE INDEX return_custody_discrepancies_queue_idx
  ON marketplace.return_custody_discrepancies (recorded_at,return_id);

CREATE TABLE marketplace.return_custody_support_handoffs (
  return_id uuid PRIMARY KEY REFERENCES marketplace.return_custody_discrepancies(return_id),
  ticket_id uuid NOT NULL UNIQUE REFERENCES marketplace.support_tickets(id),
  assignment_event_id uuid NOT NULL UNIQUE REFERENCES marketplace.support_ticket_triage_events(event_id),
  handed_off_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

ALTER TABLE marketplace.return_custody_support_handoffs ENABLE ROW LEVEL SECURITY;

CREATE TRIGGER return_custody_support_handoffs_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.return_custody_support_handoffs
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();

CREATE FUNCTION marketplace.list_return_custody_exceptions(
  p_limit integer DEFAULT 20,p_after_recorded_at timestamptz DEFAULT NULL,p_after_return_id uuid DEFAULT NULL
) RETURNS TABLE (
  return_id uuid,destination_id uuid,expected_quantity numeric,received_quantity numeric,
  missing_quantity numeric,damaged_quantity numeric,recorded_at timestamptz
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp
AS $$
BEGIN
  IF NOT (marketplace.has_platform_role('OPERATIONS_ADMIN') OR marketplace.has_platform_role('SUPER_ADMIN')) THEN
    RAISE EXCEPTION 'return_custody_handoff_not_authorised' USING ERRCODE='42501';
  END IF;
  IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100
     OR (p_after_recorded_at IS NULL)<>(p_after_return_id IS NULL) THEN
    RAISE EXCEPTION 'invalid_return_custody_queue_request' USING ERRCODE='22023';
  END IF;

  RETURN QUERY SELECT discrepancy.return_id,dispatch.destination_id,discrepancy.expected_quantity,
                      discrepancy.received_quantity,discrepancy.missing_quantity,
                      discrepancy.damaged_quantity,discrepancy.recorded_at
    FROM marketplace.return_custody_discrepancies discrepancy
    JOIN marketplace.return_custody_dispatches dispatch ON dispatch.return_id=discrepancy.return_id
   WHERE (p_after_recorded_at IS NULL OR
          (discrepancy.recorded_at,discrepancy.return_id)>(p_after_recorded_at,p_after_return_id))
     AND NOT EXISTS (SELECT 1 FROM marketplace.return_custody_support_handoffs handoff
                      WHERE handoff.return_id=discrepancy.return_id)
   ORDER BY discrepancy.recorded_at,discrepancy.return_id
   LIMIT p_limit;
END;
$$;

CREATE FUNCTION marketplace.handoff_return_custody_exception(p_return_id uuid,p_assignee_id uuid,p_event_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp
AS $$
DECLARE
  v_actor uuid := marketplace.current_auth_user_id();
  v_handoff marketplace.return_custody_support_handoffs;
  v_previous marketplace.support_ticket_triage_events;
  v_ticket uuid;
BEGIN
  PERFORM 1 FROM marketplace.platform_roles
   WHERE user_id=v_actor AND platform_role IN ('OPERATIONS_ADMIN','SUPER_ADMIN') AND revoked_at IS NULL
   ORDER BY id FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'return_custody_handoff_not_authorised' USING ERRCODE='42501';
  END IF;
  IF p_return_id IS NULL OR p_assignee_id IS NULL OR p_event_id IS NULL THEN
    RAISE EXCEPTION 'invalid_return_custody_handoff' USING ERRCODE='22023';
  END IF;

  -- Serialize duplicate or competing handoffs against the same discrepancy.
  PERFORM 1 FROM marketplace.return_custody_discrepancies WHERE return_id=p_return_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'return_custody_exception_unavailable' USING ERRCODE='55000'; END IF;

  SELECT * INTO v_handoff FROM marketplace.return_custody_support_handoffs WHERE return_id=p_return_id;
  IF FOUND THEN
    SELECT * INTO STRICT v_previous FROM marketplace.support_ticket_triage_events WHERE event_id=v_handoff.assignment_event_id;
    IF (v_handoff.assignment_event_id,v_previous.actor_user_id,v_previous.requested_assignee_id)
       IS DISTINCT FROM (p_event_id,v_actor,p_assignee_id) THEN
      RAISE EXCEPTION 'conflicting_return_custody_handoff' USING ERRCODE='22023';
    END IF;
    RETURN v_handoff.ticket_id;
  END IF;

  -- Keep the internal ticket free of customer, order and raw evidence identifiers.
  INSERT INTO marketplace.support_tickets(created_by,subject,description)
  VALUES (v_actor,'Return custody discrepancy','Review the assigned return custody exception and record the handoff outcome.')
  RETURNING id INTO v_ticket;
  PERFORM marketplace.record_support_triage_action(p_event_id,v_ticket,0,'ASSIGN',p_assignee_id,NULL);

  INSERT INTO marketplace.return_custody_support_handoffs(return_id,ticket_id,assignment_event_id)
  VALUES (p_return_id,v_ticket,p_event_id);
  RETURN v_ticket;
END;
$$;

CREATE FUNCTION marketplace.read_assigned_return_custody_context(p_ticket_id uuid)
RETURNS TABLE (
  ticket_id uuid,expected_quantity numeric,received_quantity numeric,missing_quantity numeric,
  damaged_quantity numeric,recorded_at timestamptz
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp
AS $$
  SELECT ticket.id,discrepancy.expected_quantity,discrepancy.received_quantity,
         discrepancy.missing_quantity,discrepancy.damaged_quantity,discrepancy.recorded_at
    FROM marketplace.return_custody_support_handoffs handoff
    JOIN marketplace.support_tickets ticket ON ticket.id=handoff.ticket_id
    JOIN marketplace.return_custody_discrepancies discrepancy ON discrepancy.return_id=handoff.return_id
   WHERE handoff.ticket_id=p_ticket_id AND ticket.assigned_to=marketplace.current_auth_user_id()
     AND marketplace.has_platform_role('SUPPORT');
$$;

REVOKE ALL ON marketplace.return_custody_support_handoffs FROM PUBLIC,anonymous,authenticated;
REVOKE ALL ON FUNCTION marketplace.list_return_custody_exceptions(integer,timestamptz,uuid),
  marketplace.handoff_return_custody_exception(uuid,uuid,uuid),
  marketplace.read_assigned_return_custody_context(uuid) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.list_return_custody_exceptions(integer,timestamptz,uuid),
  marketplace.handoff_return_custody_exception(uuid,uuid,uuid),
  marketplace.read_assigned_return_custody_context(uuid) TO authenticated;

COMMIT;
