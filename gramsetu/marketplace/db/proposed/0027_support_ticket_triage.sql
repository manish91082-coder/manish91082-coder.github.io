-- M7 isolated prototype for internal triage of existing support tickets.
BEGIN;

ALTER TABLE marketplace.support_tickets
  ADD COLUMN triage_priority text NOT NULL DEFAULT 'NORMAL' CHECK (triage_priority IN ('NORMAL','HIGH','URGENT')),
  ADD COLUMN triage_revision integer NOT NULL DEFAULT 0 CHECK (triage_revision >= 0);

CREATE TABLE marketplace.support_ticket_triage_events (
  event_id uuid PRIMARY KEY,
  support_ticket_id uuid NOT NULL REFERENCES marketplace.support_tickets(id),
  actor_user_id uuid NOT NULL REFERENCES neon_auth."user"(id),
  action text NOT NULL CHECK (action IN ('ASSIGN','SET_PRIORITY','START','WAIT_CUSTOMER','RESUME','RESOLVE','CLOSE')),
  expected_revision integer NOT NULL CHECK (expected_revision >= 0),
  requested_assignee_id uuid REFERENCES neon_auth."user"(id),
  requested_priority text CHECK (requested_priority IN ('NORMAL','HIGH','URGENT')),
  previous_status text NOT NULL,
  next_status text NOT NULL,
  previous_priority text NOT NULL,
  next_priority text NOT NULL,
  previous_assignee_id uuid REFERENCES neon_auth."user"(id),
  next_assignee_id uuid REFERENCES neon_auth."user"(id),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (support_ticket_id,expected_revision)
);

ALTER TABLE marketplace.support_ticket_triage_events ENABLE ROW LEVEL SECURITY;

CREATE TRIGGER support_ticket_triage_events_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.support_ticket_triage_events
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();

-- Preserve creator and organisation access. Support staff get raw ticket details only after assignment.
ALTER POLICY support_ticket_creator_or_org_read ON marketplace.support_tickets USING (
  created_by = marketplace.current_auth_user_id()
  OR (organisation_id IS NOT NULL AND marketplace.is_org_member(organisation_id))
  OR (assigned_to = marketplace.current_auth_user_id() AND marketplace.has_platform_role('SUPPORT'))
);

CREATE FUNCTION marketplace.support_triage_queue(p_limit integer DEFAULT 20)
RETURNS TABLE (ticket_id uuid, ticket_status text, priority text, revision integer, assigned_to uuid, created_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp
AS $$
DECLARE
  v_actor uuid := marketplace.current_auth_user_id();
  v_admin boolean := marketplace.has_platform_role('OPERATIONS_ADMIN') OR marketplace.has_platform_role('SUPER_ADMIN');
BEGIN
  IF v_actor IS NULL OR NOT (v_admin OR marketplace.has_platform_role('SUPPORT')) THEN
    RAISE EXCEPTION 'support_triage_not_authorised' USING ERRCODE = '42501';
  END IF;
  IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION 'invalid_support_triage_limit' USING ERRCODE = '22023';
  END IF;

  RETURN QUERY SELECT ticket.id,ticket.ticket_status,ticket.triage_priority,ticket.triage_revision,ticket.assigned_to,ticket.created_at
    FROM marketplace.support_tickets ticket
   WHERE ticket.ticket_status <> 'CLOSED'
     AND (v_admin OR ticket.assigned_to = v_actor OR (ticket.assigned_to IS NULL AND ticket.ticket_status = 'OPEN'))
   ORDER BY (ticket.ticket_status = 'RESOLVED'),
            CASE ticket.triage_priority WHEN 'URGENT' THEN 0 WHEN 'HIGH' THEN 1 ELSE 2 END,
            ticket.created_at,ticket.id
   LIMIT p_limit;
END;
$$;

CREATE FUNCTION marketplace.record_support_triage_action(
  p_event_id uuid, p_ticket_id uuid, p_expected_revision integer, p_action text,
  p_assignee_id uuid, p_priority text
) RETURNS marketplace.support_ticket_triage_events
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp
AS $$
DECLARE
  v_actor uuid := marketplace.current_auth_user_id();
  v_admin boolean;
  v_ticket marketplace.support_tickets;
  v_event marketplace.support_ticket_triage_events;
  v_next_status text;
  v_next_priority text;
  v_next_assignee uuid;
BEGIN
  -- Lock current role grants while changing ticket ownership or status.
  PERFORM 1 FROM marketplace.platform_roles
   WHERE user_id = v_actor AND revoked_at IS NULL AND platform_role IN ('SUPPORT','OPERATIONS_ADMIN','SUPER_ADMIN')
   ORDER BY id FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'support_triage_not_authorised' USING ERRCODE = '42501';
  END IF;
  v_admin := marketplace.has_platform_role('OPERATIONS_ADMIN') OR marketplace.has_platform_role('SUPER_ADMIN');

  IF p_event_id IS NULL OR p_ticket_id IS NULL OR p_expected_revision IS NULL OR p_expected_revision < 0
     OR p_action IS NULL OR p_action NOT IN ('ASSIGN','SET_PRIORITY','START','WAIT_CUSTOMER','RESUME','RESOLVE','CLOSE')
     OR (p_assignee_id IS NOT NULL) <> (p_action = 'ASSIGN')
     OR (p_priority IS NOT NULL) <> (p_action = 'SET_PRIORITY')
     OR (p_priority IS NOT NULL AND p_priority NOT IN ('NORMAL','HIGH','URGENT')) THEN
    RAISE EXCEPTION 'invalid_support_triage_action' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_ticket FROM marketplace.support_tickets WHERE id = p_ticket_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'support_ticket_unavailable' USING ERRCODE = '42501';
  END IF;
  IF NOT v_admin AND v_ticket.assigned_to IS DISTINCT FROM v_actor
     AND NOT (p_action = 'ASSIGN' AND v_ticket.assigned_to IS NULL AND v_ticket.ticket_status = 'OPEN') THEN
    RAISE EXCEPTION 'support_ticket_unavailable' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_event FROM marketplace.support_ticket_triage_events WHERE event_id = p_event_id;
  IF FOUND THEN
    IF (v_event.support_ticket_id,v_event.actor_user_id,v_event.expected_revision,v_event.action,
        v_event.requested_assignee_id,v_event.requested_priority)
       IS DISTINCT FROM (p_ticket_id,v_actor,p_expected_revision,p_action,p_assignee_id,p_priority) THEN
      RAISE EXCEPTION 'conflicting_support_triage_replay' USING ERRCODE = '22023';
    END IF;
    RETURN v_event;
  END IF;
  IF v_ticket.triage_revision <> p_expected_revision THEN
    RAISE EXCEPTION 'stale_support_triage_revision' USING ERRCODE = '55000';
  END IF;

  v_next_assignee := v_ticket.assigned_to;
  v_next_priority := v_ticket.triage_priority;
  CASE p_action
    WHEN 'ASSIGN' THEN
      IF NOT v_admin AND (v_ticket.assigned_to IS NOT NULL OR p_assignee_id <> v_actor) THEN
        RAISE EXCEPTION 'support_assignment_not_authorised' USING ERRCODE = '42501';
      END IF;
      PERFORM 1 FROM marketplace.platform_roles WHERE user_id = p_assignee_id
        AND platform_role = 'SUPPORT' AND revoked_at IS NULL FOR SHARE;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'support_assignee_inactive' USING ERRCODE = '55000';
      END IF;
      v_next_assignee := p_assignee_id;
      v_next_status := CASE WHEN v_ticket.ticket_status IN ('OPEN','ASSIGNED') THEN 'ASSIGNED' END;
    WHEN 'SET_PRIORITY' THEN
      v_next_priority := p_priority;
      v_next_status := CASE WHEN v_ticket.ticket_status NOT IN ('RESOLVED','CLOSED') THEN v_ticket.ticket_status END;
    ELSE
      v_next_status := CASE
        WHEN p_action = 'START' AND v_ticket.ticket_status = 'ASSIGNED' THEN 'IN_PROGRESS'
        WHEN p_action = 'WAIT_CUSTOMER' AND v_ticket.ticket_status = 'IN_PROGRESS' THEN 'WAITING_CUSTOMER'
        WHEN p_action = 'RESUME' AND v_ticket.ticket_status = 'WAITING_CUSTOMER' THEN 'IN_PROGRESS'
        WHEN p_action = 'RESOLVE' AND v_ticket.ticket_status = 'IN_PROGRESS' THEN 'RESOLVED'
        WHEN p_action = 'CLOSE' AND v_ticket.ticket_status = 'RESOLVED' THEN 'CLOSED'
      END;
  END CASE;
  IF v_next_status IS NULL THEN
    RAISE EXCEPTION 'invalid_support_ticket_transition' USING ERRCODE = '55000';
  END IF;

  INSERT INTO marketplace.support_ticket_triage_events
    (event_id,support_ticket_id,actor_user_id,action,expected_revision,requested_assignee_id,requested_priority,
     previous_status,next_status,previous_priority,next_priority,previous_assignee_id,next_assignee_id)
  VALUES (p_event_id,p_ticket_id,v_actor,p_action,p_expected_revision,p_assignee_id,p_priority,
          v_ticket.ticket_status,v_next_status,v_ticket.triage_priority,v_next_priority,v_ticket.assigned_to,v_next_assignee)
  ON CONFLICT DO NOTHING RETURNING * INTO v_event;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'conflicting_support_triage_replay' USING ERRCODE = '22023';
  END IF;

  UPDATE marketplace.support_tickets SET ticket_status = v_next_status, assigned_to = v_next_assignee,
         triage_priority = v_next_priority, triage_revision = triage_revision + 1
   WHERE id = p_ticket_id;
  RETURN v_event;
END;
$$;

REVOKE ALL ON marketplace.support_ticket_triage_events FROM PUBLIC, anonymous, authenticated;
REVOKE ALL ON FUNCTION marketplace.support_triage_queue(integer),
  marketplace.record_support_triage_action(uuid,uuid,integer,text,uuid,text) FROM PUBLIC, anonymous, authenticated;
GRANT EXECUTE ON FUNCTION marketplace.support_triage_queue(integer),
  marketplace.record_support_triage_action(uuid,uuid,integer,text,uuid,text) TO authenticated;

COMMIT;
