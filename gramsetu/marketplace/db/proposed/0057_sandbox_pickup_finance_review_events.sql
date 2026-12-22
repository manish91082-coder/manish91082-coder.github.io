-- Append-only Finance review actions over immutable disposable settlement observations.
BEGIN;
CREATE TABLE marketplace.sandbox_pickup_finance_review_events (
  event_id uuid PRIMARY KEY,
  order_id uuid NOT NULL REFERENCES marketplace.orders(id),
  payment_id uuid NOT NULL REFERENCES marketplace.payments(id),
  statement_line_reference text NOT NULL REFERENCES marketplace.sandbox_settlement_observations(statement_line_reference),
  action text NOT NULL CHECK (action IN ('ACKNOWLEDGE_MISMATCH','VERIFY_MATCH')),
  acknowledgement_id uuid REFERENCES marketplace.sandbox_pickup_finance_review_events(event_id),
  actor_user_id uuid NOT NULL REFERENCES neon_auth."user"(id),
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK ((action='VERIFY_MATCH')=(acknowledgement_id IS NOT NULL))
);
CREATE UNIQUE INDEX sandbox_pickup_finance_ack_once
  ON marketplace.sandbox_pickup_finance_review_events(payment_id,statement_line_reference)
  WHERE action='ACKNOWLEDGE_MISMATCH';
CREATE UNIQUE INDEX sandbox_pickup_finance_verify_once
  ON marketplace.sandbox_pickup_finance_review_events(acknowledgement_id)
  WHERE action='VERIFY_MATCH';
ALTER TABLE marketplace.sandbox_pickup_finance_review_events ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER sandbox_pickup_finance_review_events_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.sandbox_pickup_finance_review_events
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();
REVOKE ALL ON marketplace.sandbox_pickup_finance_review_events FROM PUBLIC,anonymous,authenticated;

CREATE FUNCTION marketplace.find_sandbox_pickup_finance_payment(p_order_id uuid)
RETURNS uuid
LANGUAGE sql STABLE SET search_path = pg_catalog, marketplace
AS $$
  SELECT payment.id
    FROM marketplace.payments payment
   WHERE payment.order_id=p_order_id AND payment.payment_provider='GRAMSETU_SANDBOX'
     AND (
       (payment.idempotency_key='franchise-sandbox-payment:'||p_order_id AND EXISTS (
         SELECT 1 FROM marketplace.franchise_sandbox_pickup_submissions submission WHERE submission.order_id=p_order_id
       ))
       OR (payment.idempotency_key='gaon-sandbox-payment:'||p_order_id AND EXISTS (
         SELECT 1 FROM marketplace.gaon_saathi_sandbox_order_submissions submission WHERE submission.order_id=p_order_id
       ))
     );
$$;

CREATE FUNCTION marketplace.record_sandbox_pickup_finance_review(
  p_order_id uuid,p_event_id uuid,p_action text,p_statement_cutoff timestamptz,
  p_acknowledgement_id uuid DEFAULT NULL
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_payment uuid;
  v_previous record;
  v_review record;
  v_ack record;
  v_saved uuid;
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'sandbox_pickup_finance_only' USING ERRCODE='42501';
  END IF;
  PERFORM 1 FROM marketplace.platform_roles role_row
   WHERE role_row.user_id=v_actor AND role_row.platform_role='FINANCE' AND role_row.revoked_at IS NULL
   FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'sandbox_pickup_finance_role_required' USING ERRCODE='42501';
  END IF;
  IF p_order_id IS NULL OR p_event_id IS NULL OR p_action IS NULL
     OR p_action NOT IN ('ACKNOWLEDGE_MISMATCH','VERIFY_MATCH')
     OR p_statement_cutoff IS NULL OR NOT isfinite(p_statement_cutoff)
     OR ((p_action='VERIFY_MATCH')<>(p_acknowledgement_id IS NOT NULL)) THEN
    RAISE EXCEPTION 'sandbox_pickup_finance_invalid_review' USING ERRCODE='22023';
  END IF;

  -- Match the lock used by the trusted statement reconciliation and refund journal RPCs.
  SELECT id INTO v_payment FROM marketplace.payments
   WHERE id=marketplace.find_sandbox_pickup_finance_payment(p_order_id)
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'sandbox_pickup_finance_payment_unavailable' USING ERRCODE='55000';
  END IF;

  SELECT event.*, observation.statement_cutoff INTO v_previous
    FROM marketplace.sandbox_pickup_finance_review_events event
    JOIN marketplace.sandbox_settlement_observations observation USING (statement_line_reference)
   WHERE event.event_id=p_event_id;
  IF FOUND THEN
    IF (v_previous.order_id,v_previous.payment_id,v_previous.action,v_previous.statement_cutoff,
        v_previous.acknowledgement_id,v_previous.actor_user_id)
        IS DISTINCT FROM (p_order_id,v_payment,p_action,p_statement_cutoff,p_acknowledgement_id,v_actor) THEN
      RAISE EXCEPTION 'sandbox_pickup_finance_conflicting_review' USING ERRCODE='22023';
    END IF;
    RETURN p_event_id;
  END IF;

  SELECT review.*,capture.credit_account INTO v_review
    FROM marketplace.sandbox_settlement_review review
    JOIN marketplace.sandbox_capture_journal capture ON capture.payment_id=review.payment_id
   WHERE review.payment_id=v_payment;
  IF NOT FOUND OR v_review.statement_cutoff IS DISTINCT FROM p_statement_cutoff
     OR v_review.credit_account<>'ORDER_FUNDS_PENDING_ALLOCATION' THEN
    RAISE EXCEPTION 'sandbox_pickup_finance_statement_changed' USING ERRCODE='55000';
  END IF;

  IF p_action='ACKNOWLEDGE_MISMATCH' THEN
    IF v_review.current_result NOT IN ('AMOUNT_MISMATCH','CURRENCY_MISMATCH') THEN
      RAISE EXCEPTION 'sandbox_pickup_finance_no_mismatch' USING ERRCODE='55000';
    END IF;
  ELSE
    SELECT observation.statement_cutoff INTO v_ack
      FROM marketplace.sandbox_pickup_finance_review_events event
      JOIN marketplace.sandbox_settlement_observations observation USING (statement_line_reference)
     WHERE event.event_id=p_acknowledgement_id AND event.order_id=p_order_id AND event.payment_id=v_payment
       AND event.action='ACKNOWLEDGE_MISMATCH';
    IF NOT FOUND OR v_review.current_result<>'MATCHED' OR v_review.statement_cutoff<=v_ack.statement_cutoff THEN
      RAISE EXCEPTION 'sandbox_pickup_finance_match_not_verified' USING ERRCODE='55000';
    END IF;
  END IF;

  INSERT INTO marketplace.sandbox_pickup_finance_review_events (
    event_id,order_id,payment_id,statement_line_reference,action,acknowledgement_id,actor_user_id
  ) VALUES (
    p_event_id,p_order_id,v_payment,v_review.statement_line_reference,p_action,p_acknowledgement_id,v_actor
  )
  ON CONFLICT DO NOTHING RETURNING event_id INTO v_saved;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'sandbox_pickup_finance_conflicting_review' USING ERRCODE='22023';
  END IF;
  RETURN v_saved;
END;
$$;

CREATE FUNCTION marketplace.list_sandbox_pickup_finance_review_events(p_order_id uuid,p_limit integer DEFAULT 10)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp
AS $$
DECLARE
  v_entries jsonb;
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'sandbox_pickup_finance_only' USING ERRCODE='42501';
  END IF;
  IF NOT marketplace.has_platform_role('FINANCE') THEN
    RAISE EXCEPTION 'sandbox_pickup_finance_role_required' USING ERRCODE='42501';
  END IF;
  IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 20 THEN
    RAISE EXCEPTION 'sandbox_pickup_finance_invalid_filter' USING ERRCODE='22023';
  END IF;
  SELECT COALESCE(jsonb_agg(to_jsonb(event) ORDER BY event.recorded_at DESC,event.event_id DESC),'[]'::jsonb)
    INTO v_entries
    FROM (
      SELECT audit.event_id,audit.action,audit.acknowledgement_id,audit.recorded_at,
             observation.statement_cutoff,observation.result AS statement_result
        FROM marketplace.sandbox_pickup_finance_review_events audit
        JOIN marketplace.sandbox_settlement_observations observation USING (statement_line_reference)
       WHERE audit.order_id=p_order_id AND audit.payment_id=marketplace.find_sandbox_pickup_finance_payment(p_order_id)
       ORDER BY audit.recorded_at DESC,audit.event_id DESC LIMIT p_limit
    ) event;
  RETURN v_entries;
END;
$$;

REVOKE ALL ON FUNCTION marketplace.find_sandbox_pickup_finance_payment(uuid),
  marketplace.record_sandbox_pickup_finance_review(uuid,uuid,text,timestamptz,uuid),
  marketplace.list_sandbox_pickup_finance_review_events(uuid,integer) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.record_sandbox_pickup_finance_review(uuid,uuid,text,timestamptz,uuid),
  marketplace.list_sandbox_pickup_finance_review_events(uuid,integer) TO authenticated;
COMMIT;
