-- M5 isolated reconciliation of cumulative synthetic statement amounts per payment.
BEGIN;

CREATE TABLE marketplace.sandbox_settlement_observations (
  statement_line_reference text PRIMARY KEY,
  capture_event_id uuid NOT NULL REFERENCES marketplace.sandbox_capture_journal(payment_event_id),
  statement_cutoff timestamptz NOT NULL,
  statement_sha256 text NOT NULL CHECK (statement_sha256 ~ '^[0-9a-f]{64}$'),
  reported_capture_minor bigint NOT NULL CHECK (reported_capture_minor >= 0),
  reported_refund_minor bigint NOT NULL CHECK (reported_refund_minor >= 0),
  reported_net_minor bigint NOT NULL,
  reported_currency char(3) NOT NULL,
  ledger_refund_minor bigint NOT NULL CHECK (ledger_refund_minor >= 0),
  result text NOT NULL CHECK (result IN (
    'MATCHED', 'CURRENCY_MISMATCH', 'AMOUNT_MISMATCH', 'UNJOURNALED_REFUND', 'CAPTURE_REVIEW'
  )),
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (capture_event_id, statement_cutoff)
);

ALTER TABLE marketplace.sandbox_settlement_observations ENABLE ROW LEVEL SECURITY;

CREATE TRIGGER sandbox_settlement_observations_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.sandbox_settlement_observations
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();

CREATE VIEW marketplace.sandbox_settlement_review AS
SELECT latest.statement_line_reference, capture.payment_id, latest.statement_cutoff, latest.result,
       CASE
         WHEN EXISTS (
           SELECT 1 FROM marketplace.refunds refund
            WHERE refund.payment_id = capture.payment_id AND refund.refund_status = 'REFUNDED'
              AND NOT EXISTS (
                SELECT 1 FROM marketplace.sandbox_refund_journal journal WHERE journal.refund_id = refund.id
              )
         ) THEN 'UNJOURNALED_REFUND'
         WHEN latest.statement_line_reference IS NULL THEN 'MISSING_STATEMENT'
         WHEN latest.result = 'MATCHED' AND EXISTS (
           SELECT 1 FROM marketplace.sandbox_refund_journal journal
            WHERE journal.capture_event_id = latest.capture_event_id AND journal.posted_at > latest.statement_cutoff
         ) THEN 'STALE_REFUND_ACTIVITY'
         ELSE latest.result
       END AS current_result
  FROM marketplace.sandbox_capture_journal capture
  LEFT JOIN (
    SELECT DISTINCT ON (capture_event_id) statement_line_reference, capture_event_id, statement_cutoff, result
      FROM marketplace.sandbox_settlement_observations
     ORDER BY capture_event_id, statement_cutoff DESC
  ) latest ON capture.payment_event_id = latest.capture_event_id;

CREATE FUNCTION marketplace.reconcile_sandbox_settlement_line(
  p_payment_id uuid,
  p_provider_payment_reference text,
  p_statement_line_reference text,
  p_statement_cutoff timestamptz,
  p_statement_sha256 text,
  p_capture_minor bigint,
  p_refund_minor bigint,
  p_net_minor bigint,
  p_currency text
) RETURNS marketplace.sandbox_settlement_observations
LANGUAGE plpgsql SET search_path = pg_catalog, marketplace
AS $$
DECLARE
  v_payment marketplace.payments;
  v_capture marketplace.sandbox_capture_journal;
  v_observation marketplace.sandbox_settlement_observations;
  v_refunded_minor bigint;
  v_result text;
BEGIN
  IF p_payment_id IS NULL OR nullif(btrim(p_provider_payment_reference), '') IS NULL
     OR p_statement_line_reference IS NULL OR p_statement_line_reference !~ '^GRAMSETU_SANDBOX:[A-Za-z0-9_-]{1,128}$'
     OR p_statement_cutoff IS NULL OR NOT isfinite(p_statement_cutoff) OR p_statement_cutoff > clock_timestamp()
     OR p_statement_sha256 IS NULL OR p_statement_sha256 !~ '^[0-9a-f]{64}$'
     OR p_capture_minor IS NULL OR p_capture_minor < 0 OR p_refund_minor IS NULL OR p_refund_minor < 0
     OR p_net_minor IS NULL OR p_currency IS NULL OR p_currency !~ '^[A-Z]{3}$' THEN
    RAISE EXCEPTION 'invalid_sandbox_settlement_line' USING ERRCODE = '22023';
  END IF;

  -- Use the same payment lock as refund confirmation before taking an as-of journal snapshot.
  SELECT * INTO STRICT v_payment FROM marketplace.payments WHERE id = p_payment_id FOR UPDATE;
  IF v_payment.payment_provider <> 'GRAMSETU_SANDBOX'
     OR v_payment.provider_payment_reference IS DISTINCT FROM p_provider_payment_reference THEN
    RAISE EXCEPTION 'sandbox_settlement_payment_mismatch' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_capture FROM marketplace.sandbox_capture_journal WHERE payment_id = p_payment_id;
  IF NOT FOUND OR v_capture.posted_at > p_statement_cutoff THEN
    RAISE EXCEPTION 'sandbox_settlement_capture_unavailable' USING ERRCODE = '55000';
  END IF;

  SELECT * INTO v_observation FROM marketplace.sandbox_settlement_observations
   WHERE statement_line_reference = p_statement_line_reference;
  IF FOUND THEN
    IF (v_observation.capture_event_id, v_observation.statement_cutoff, v_observation.statement_sha256,
        v_observation.reported_capture_minor, v_observation.reported_refund_minor,
        v_observation.reported_net_minor, v_observation.reported_currency)
      IS DISTINCT FROM
       (v_capture.payment_event_id, p_statement_cutoff, p_statement_sha256,
        p_capture_minor, p_refund_minor, p_net_minor, p_currency::char(3)) THEN
      RAISE EXCEPTION 'conflicting_sandbox_settlement_replay' USING ERRCODE = '22023';
    END IF;
    RETURN v_observation;
  END IF;

  SELECT COALESCE(sum(amount_minor), 0) INTO v_refunded_minor
    FROM marketplace.sandbox_refund_journal
   WHERE capture_event_id = v_capture.payment_event_id AND posted_at <= p_statement_cutoff;

  v_result := CASE
    WHEN p_currency::char(3) <> v_capture.currency THEN 'CURRENCY_MISMATCH'
    WHEN EXISTS (
      SELECT 1 FROM marketplace.refunds refund
       WHERE refund.payment_id = p_payment_id AND refund.refund_status = 'REFUNDED'
         AND NOT EXISTS (
           SELECT 1 FROM marketplace.sandbox_refund_journal journal WHERE journal.refund_id = refund.id
         )
    ) THEN 'UNJOURNALED_REFUND'
    WHEN p_capture_minor <> v_capture.amount_minor OR p_refund_minor <> v_refunded_minor
      OR p_net_minor <> v_capture.amount_minor - v_refunded_minor THEN 'AMOUNT_MISMATCH'
    WHEN v_capture.credit_account = 'PAYMENT_REVIEW_SUSPENSE' THEN 'CAPTURE_REVIEW'
    ELSE 'MATCHED'
  END;

  INSERT INTO marketplace.sandbox_settlement_observations
    (statement_line_reference, capture_event_id, statement_cutoff, statement_sha256,
     reported_capture_minor, reported_refund_minor, reported_net_minor,
     reported_currency, ledger_refund_minor, result)
  VALUES (p_statement_line_reference, v_capture.payment_event_id, p_statement_cutoff, p_statement_sha256,
          p_capture_minor, p_refund_minor, p_net_minor, p_currency, v_refunded_minor, v_result)
  ON CONFLICT DO NOTHING RETURNING * INTO v_observation;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'conflicting_sandbox_settlement_replay' USING ERRCODE = '22023';
  END IF;
  RETURN v_observation;
END;
$$;

REVOKE ALL ON marketplace.sandbox_settlement_observations, marketplace.sandbox_settlement_review
  FROM PUBLIC, anonymous, authenticated;
REVOKE ALL ON FUNCTION marketplace.reconcile_sandbox_settlement_line(uuid,text,text,timestamptz,text,bigint,bigint,bigint,text)
  FROM PUBLIC, anonymous, authenticated;

COMMIT;
