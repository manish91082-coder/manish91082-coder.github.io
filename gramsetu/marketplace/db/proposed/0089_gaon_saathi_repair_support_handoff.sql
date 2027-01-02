-- Route an existing repair issue to the standard support queue on explicit buyer request.
BEGIN;

CREATE TABLE marketplace.gaon_saathi_repair_support_tickets (
  booking_id uuid PRIMARY KEY REFERENCES marketplace.gaon_saathi_repair_outcomes(booking_id),
  ticket_id uuid NOT NULL UNIQUE REFERENCES marketplace.support_tickets(id)
);

ALTER TABLE marketplace.gaon_saathi_repair_support_tickets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.gaon_saathi_repair_support_tickets FROM PUBLIC,anonymous,authenticated;
CREATE TRIGGER gaon_saathi_repair_support_tickets_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.gaon_saathi_repair_support_tickets
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();

-- A buyer or the operator named on the repair cannot act as Support on that case.
CREATE FUNCTION marketplace.prevent_gaon_saathi_repair_support_conflict()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM marketplace.gaon_saathi_repair_support_tickets link
    JOIN marketplace.gaon_saathi_repair_outcomes outcome ON outcome.booking_id=link.booking_id
    JOIN marketplace.gaon_saathi_repair_completions report ON report.booking_id=link.booking_id
    WHERE link.ticket_id=OLD.id AND (auth.uid() IN (outcome.buyer_user_id,report.operator_user_id)
      OR NEW.assigned_to IN (outcome.buyer_user_id,report.operator_user_id))
  ) THEN
    RAISE EXCEPTION 'gaon_saathi_repair_support_conflict' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER gaon_saathi_repair_support_conflict
BEFORE UPDATE ON marketplace.support_tickets
FOR EACH ROW EXECUTE FUNCTION marketplace.prevent_gaon_saathi_repair_support_conflict();

CREATE FUNCTION marketplace.open_my_gaon_saathi_repair_support(p_request_id uuid,p_booking_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_ticket uuid;
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'gaon_saathi_sandbox_only' USING ERRCODE='42501';
  END IF;
  -- Lock the saved issue so duplicate submissions cannot create a second ticket.
  PERFORM 1 FROM marketplace.gaon_saathi_repair_bookings booking
    JOIN marketplace.gaon_saathi_assisted_drafts draft ON draft.id=booking.request_id
    JOIN marketplace.gaon_saathi_repair_outcomes outcome ON outcome.booking_id=booking.id
   WHERE booking.id=p_booking_id AND draft.id=p_request_id AND draft.customer_user_id=v_actor
     AND outcome.buyer_user_id=v_actor AND outcome.outcome='ISSUE_REPORTED'
   FOR UPDATE OF outcome;
  IF NOT FOUND THEN RAISE EXCEPTION 'gaon_saathi_repair_issue_unavailable' USING ERRCODE='42501'; END IF;

  SELECT ticket_id INTO v_ticket FROM marketplace.gaon_saathi_repair_support_tickets WHERE booking_id=p_booking_id;
  IF FOUND THEN RETURN v_ticket; END IF;

  -- Leave issue text and booking identifiers in the scoped service records.
  INSERT INTO marketplace.support_tickets (created_by,subject,description)
  VALUES (v_actor,'Gaon Saathi repair issue','Review the assigned repair issue and record the support outcome.')
  RETURNING id INTO v_ticket;
  INSERT INTO marketplace.gaon_saathi_repair_support_tickets (booking_id,ticket_id) VALUES (p_booking_id,v_ticket);
  RETURN v_ticket;
END;
$$;

CREATE FUNCTION marketplace.read_my_gaon_saathi_repair_support(p_request_id uuid,p_booking_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'gaon_saathi_sandbox_only' USING ERRCODE='42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM marketplace.gaon_saathi_repair_bookings booking
    JOIN marketplace.gaon_saathi_assisted_drafts draft ON draft.id=booking.request_id
    JOIN marketplace.gaon_saathi_repair_outcomes outcome ON outcome.booking_id=booking.id
    WHERE booking.id=p_booking_id AND draft.id=p_request_id AND draft.customer_user_id=auth.uid()
      AND outcome.buyer_user_id=auth.uid() AND outcome.outcome='ISSUE_REPORTED'
  ) THEN
    RAISE EXCEPTION 'gaon_saathi_repair_issue_unavailable' USING ERRCODE='42501';
  END IF;
  RETURN (SELECT jsonb_build_object('ticket_id',ticket.id,'status',ticket.ticket_status)
    FROM marketplace.gaon_saathi_repair_support_tickets link
    JOIN marketplace.support_tickets ticket ON ticket.id=link.ticket_id
    WHERE link.booking_id=p_booking_id AND ticket.created_by=auth.uid());
END;
$$;

CREATE FUNCTION marketplace.read_assigned_gaon_saathi_repair_issue(p_ticket_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'gaon_saathi_sandbox_only' USING ERRCODE='42501';
  END IF;
  IF NOT marketplace.has_platform_role('SUPPORT') THEN
    RAISE EXCEPTION 'support_triage_not_authorised' USING ERRCODE='42501';
  END IF;
  RETURN (SELECT jsonb_build_object('ticket_id',ticket.id,'issue_summary',outcome.issue_summary)
    FROM marketplace.gaon_saathi_repair_support_tickets link
    JOIN marketplace.support_tickets ticket ON ticket.id=link.ticket_id
    JOIN marketplace.gaon_saathi_repair_outcomes outcome ON outcome.booking_id=link.booking_id
    JOIN marketplace.gaon_saathi_repair_completions report ON report.booking_id=link.booking_id
    WHERE ticket.id=p_ticket_id AND ticket.assigned_to=auth.uid() AND ticket.ticket_status<>'CLOSED'
      AND auth.uid() NOT IN (outcome.buyer_user_id,report.operator_user_id));
END;
$$;

REVOKE ALL ON FUNCTION marketplace.prevent_gaon_saathi_repair_support_conflict(),
  marketplace.open_my_gaon_saathi_repair_support(uuid,uuid),
  marketplace.read_my_gaon_saathi_repair_support(uuid,uuid),
  marketplace.read_assigned_gaon_saathi_repair_issue(uuid) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.open_my_gaon_saathi_repair_support(uuid,uuid),
  marketplace.read_my_gaon_saathi_repair_support(uuid,uuid),
  marketplace.read_assigned_gaon_saathi_repair_issue(uuid) TO authenticated;

COMMIT;
