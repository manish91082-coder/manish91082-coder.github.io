-- Service fulfilment evidence for a booked repair. Repairs have no payment integration yet.
BEGIN;

CREATE TABLE marketplace.gaon_saathi_repair_completions (
  booking_id uuid PRIMARY KEY REFERENCES marketplace.gaon_saathi_repair_bookings(id),
  operator_user_id uuid NOT NULL REFERENCES neon_auth."user"(id),
  work_summary text NOT NULL CHECK (work_summary ~ '[^[:space:]]' AND length(work_summary)<=240),
  reported_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE TABLE marketplace.gaon_saathi_repair_outcomes (
  booking_id uuid PRIMARY KEY REFERENCES marketplace.gaon_saathi_repair_completions(booking_id),
  buyer_user_id uuid NOT NULL REFERENCES neon_auth."user"(id),
  outcome text NOT NULL CHECK (outcome IN ('ACCEPTED','ISSUE_REPORTED')),
  issue_summary text,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (CASE WHEN outcome='ACCEPTED' THEN issue_summary IS NULL
    ELSE issue_summary IS NOT NULL AND issue_summary ~ '[^[:space:]]' AND length(issue_summary)<=240 END)
);

ALTER TABLE marketplace.gaon_saathi_repair_completions ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.gaon_saathi_repair_outcomes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.gaon_saathi_repair_completions,marketplace.gaon_saathi_repair_outcomes
  FROM PUBLIC,anonymous,authenticated;

CREATE TRIGGER gaon_saathi_repair_completions_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.gaon_saathi_repair_completions
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();
CREATE TRIGGER gaon_saathi_repair_outcomes_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.gaon_saathi_repair_outcomes
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();

CREATE FUNCTION marketplace.report_gaon_saathi_repair_completed(p_request_id uuid,p_booking_id uuid,p_work_summary text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
DECLARE
  v_request marketplace.gaon_saathi_assisted_drafts;
  v_booking marketplace.gaon_saathi_repair_bookings;
  v_summary text := btrim(p_work_summary);
  v_report marketplace.gaon_saathi_repair_completions;
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'gaon_saathi_sandbox_only' USING ERRCODE='42501';
  END IF;
  SELECT * INTO v_request FROM marketplace.gaon_saathi_assisted_drafts
   WHERE id=p_request_id AND request_kind='quote' AND operator_user_id=auth.uid() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'gaon_saathi_repair_unavailable' USING ERRCODE='42501'; END IF;
  PERFORM marketplace.require_gaon_saathi_repair_context(v_request);
  SELECT * INTO v_booking FROM marketplace.gaon_saathi_repair_bookings WHERE request_id=p_request_id AND id=p_booking_id;
  IF NOT FOUND OR v_booking.opens_at>clock_timestamp() THEN
    RAISE EXCEPTION 'gaon_saathi_repair_service_not_started' USING ERRCODE='55000';
  END IF;
  IF v_summary IS NULL OR v_summary !~ '[^[:space:]]' OR length(v_summary)>240 THEN
    RAISE EXCEPTION 'gaon_saathi_repair_invalid_completion' USING ERRCODE='22023';
  END IF;
  SELECT * INTO v_report FROM marketplace.gaon_saathi_repair_completions WHERE booking_id=p_booking_id;
  IF FOUND THEN
    IF v_report.work_summary=v_summary THEN RETURN p_booking_id; END IF;
    RAISE EXCEPTION 'gaon_saathi_repair_completion_already_recorded' USING ERRCODE='55000';
  END IF;
  INSERT INTO marketplace.gaon_saathi_repair_completions (booking_id,operator_user_id,work_summary)
  VALUES (p_booking_id,auth.uid(),v_summary);
  RETURN p_booking_id;
END;
$$;

CREATE FUNCTION marketplace.record_my_gaon_saathi_repair_outcome(
  p_request_id uuid,p_booking_id uuid,p_reviewed_total_minor integer,p_outcome text,p_issue_summary text
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
DECLARE
  v_request marketplace.gaon_saathi_assisted_drafts;
  v_total integer;
  v_issue text := NULLIF(btrim(p_issue_summary),'');
  v_outcome marketplace.gaon_saathi_repair_outcomes;
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'gaon_saathi_sandbox_only' USING ERRCODE='42501';
  END IF;
  SELECT * INTO v_request FROM marketplace.gaon_saathi_assisted_drafts
   WHERE id=p_request_id AND request_kind='quote' AND customer_user_id=auth.uid() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'gaon_saathi_repair_unavailable' USING ERRCODE='42501'; END IF;
  SELECT quote.total_minor INTO v_total FROM marketplace.gaon_saathi_repair_bookings booking
    JOIN marketplace.gaon_saathi_repair_quotes quote ON quote.id=booking.quote_id
    JOIN marketplace.gaon_saathi_repair_completions report ON report.booking_id=booking.id
   WHERE booking.request_id=p_request_id AND booking.id=p_booking_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'gaon_saathi_repair_completion_required' USING ERRCODE='55000';
  END IF;
  IF p_reviewed_total_minor IS DISTINCT FROM v_total OR p_outcome IS NULL
      OR p_outcome NOT IN ('ACCEPTED','ISSUE_REPORTED')
      OR (p_outcome='ACCEPTED' AND v_issue IS NOT NULL)
      OR (p_outcome='ISSUE_REPORTED' AND (v_issue IS NULL OR v_issue !~ '[^[:space:]]' OR length(v_issue)>240)) THEN
    RAISE EXCEPTION 'gaon_saathi_repair_invalid_outcome' USING ERRCODE='22023';
  END IF;
  SELECT * INTO v_outcome FROM marketplace.gaon_saathi_repair_outcomes WHERE booking_id=p_booking_id;
  IF FOUND THEN
    IF (v_outcome.outcome,v_outcome.issue_summary) IS NOT DISTINCT FROM (p_outcome,v_issue) THEN RETURN p_booking_id; END IF;
    RAISE EXCEPTION 'gaon_saathi_repair_outcome_already_recorded' USING ERRCODE='55000';
  END IF;
  -- The buyer can acknowledge or raise an issue with their existing booking even if the operator loses access.
  INSERT INTO marketplace.gaon_saathi_repair_outcomes (booking_id,buyer_user_id,outcome,issue_summary)
  VALUES (p_booking_id,auth.uid(),p_outcome,v_issue);
  RETURN p_booking_id;
END;
$$;

CREATE FUNCTION marketplace.read_my_gaon_saathi_repair_completion(p_request_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
DECLARE
  v_request marketplace.gaon_saathi_assisted_drafts;
  v_result jsonb;
  v_operator boolean;
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'gaon_saathi_sandbox_only' USING ERRCODE='42501';
  END IF;
  SELECT * INTO v_request FROM marketplace.gaon_saathi_assisted_drafts
   WHERE id=p_request_id AND request_kind='quote' AND auth.uid() IN (customer_user_id,operator_user_id);
  IF NOT FOUND THEN RAISE EXCEPTION 'gaon_saathi_repair_unavailable' USING ERRCODE='42501'; END IF;
  v_operator := auth.uid()=v_request.operator_user_id;
  IF v_operator THEN PERFORM marketplace.read_my_gaon_saathi_repair_quote(p_request_id); END IF;
  SELECT jsonb_build_object(
    'booking_id',booking.id,'quote_id',quote.id,'total_minor',quote.total_minor,'work_summary',report.work_summary,
    'outcome',outcome.outcome,'issue_summary',CASE WHEN NOT v_operator THEN outcome.issue_summary END,
    'can_report',v_operator AND report.booking_id IS NULL AND booking.opens_at<=statement_timestamp(),
    'can_respond',NOT v_operator AND report.booking_id IS NOT NULL AND outcome.booking_id IS NULL)
  INTO v_result
  FROM marketplace.gaon_saathi_repair_bookings booking
  JOIN marketplace.gaon_saathi_repair_quotes quote ON quote.id=booking.quote_id
  LEFT JOIN marketplace.gaon_saathi_repair_completions report ON report.booking_id=booking.id
  LEFT JOIN marketplace.gaon_saathi_repair_outcomes outcome ON outcome.booking_id=booking.id
  WHERE booking.request_id=p_request_id;
  RETURN v_result;
END;
$$;

CREATE FUNCTION marketplace.review_sandbox_repair_finance(p_booking_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' OR NOT EXISTS (
    SELECT 1 FROM marketplace.platform_roles WHERE user_id=auth.uid()
      AND platform_role='FINANCE' AND revoked_at IS NULL
  ) THEN
    RAISE EXCEPTION 'sandbox_repair_finance_role_required' USING ERRCODE='42501';
  END IF;
  RETURN (SELECT jsonb_build_object('booking_id',booking.id,'currency','INR','quoted_minor',quote.total_minor,
    'service_status',CASE WHEN outcome.outcome='ACCEPTED' THEN 'CUSTOMER_ACCEPTED'
      WHEN outcome.outcome='ISSUE_REPORTED' THEN 'ISSUE_REVIEW_REQUIRED'
      WHEN report.booking_id IS NOT NULL THEN 'AWAITING_CUSTOMER' ELSE 'BOOKED' END,
    'reconciliation_status','PAYMENT_INTEGRATION_REQUIRED','ledger_net_minor',NULL::bigint)
    FROM marketplace.gaon_saathi_repair_bookings booking
    JOIN marketplace.gaon_saathi_repair_quotes quote ON quote.id=booking.quote_id
    LEFT JOIN marketplace.gaon_saathi_repair_completions report ON report.booking_id=booking.id
    LEFT JOIN marketplace.gaon_saathi_repair_outcomes outcome ON outcome.booking_id=booking.id
    WHERE booking.id=p_booking_id);
END;
$$;

REVOKE ALL ON FUNCTION marketplace.report_gaon_saathi_repair_completed(uuid,uuid,text),
  marketplace.record_my_gaon_saathi_repair_outcome(uuid,uuid,integer,text,text),
  marketplace.read_my_gaon_saathi_repair_completion(uuid),
  marketplace.review_sandbox_repair_finance(uuid) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.report_gaon_saathi_repair_completed(uuid,uuid,text),
  marketplace.record_my_gaon_saathi_repair_outcome(uuid,uuid,integer,text,text),
  marketplace.read_my_gaon_saathi_repair_completion(uuid),
  marketplace.review_sandbox_repair_finance(uuid) TO authenticated;

COMMIT;
