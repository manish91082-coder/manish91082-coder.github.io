-- M5 prototype for an isolated database and synthetic captures only.
BEGIN;

CREATE TABLE marketplace.sandbox_capture_journal (
  payment_event_id uuid PRIMARY KEY REFERENCES marketplace.sandbox_payment_event_assessments(payment_event_id),
  payment_id uuid NOT NULL UNIQUE REFERENCES marketplace.payments(id),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  currency char(3) NOT NULL,
  credit_account text NOT NULL CHECK (credit_account IN (
    'ORDER_FUNDS_PENDING_ALLOCATION', 'PAYMENT_REVIEW_SUSPENSE'
  )),
  posted_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

ALTER TABLE marketplace.sandbox_capture_journal ENABLE ROW LEVEL SECURITY;

-- Both entries derive from the same immutable amount and currency.
CREATE VIEW marketplace.sandbox_capture_postings AS
SELECT journal.payment_event_id, journal.payment_id, journal.currency,
       posting.account, posting.side, journal.amount_minor
  FROM marketplace.sandbox_capture_journal journal
  CROSS JOIN LATERAL (VALUES
    ('PSP_CLEARING', 'DEBIT'),
    (journal.credit_account, 'CREDIT')
  ) AS posting(account, side);

CREATE FUNCTION marketplace.reject_sandbox_journal_rewrite()
RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  RAISE EXCEPTION 'sandbox_capture_journal_is_append_only' USING ERRCODE = '55000';
END;
$$;

CREATE TRIGGER sandbox_capture_journal_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.sandbox_capture_journal
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();

CREATE FUNCTION marketplace.post_sandbox_capture_journal(p_payment_event_id uuid)
RETURNS marketplace.sandbox_capture_journal LANGUAGE plpgsql
SET search_path = pg_catalog, marketplace
AS $$
DECLARE
  v_posting marketplace.sandbox_capture_journal;
BEGIN
  INSERT INTO marketplace.sandbox_capture_journal
    (payment_event_id, payment_id, amount_minor, currency, credit_account)
  SELECT assessment.payment_event_id, event.payment_id, assessment.amount_minor, assessment.currency,
         CASE WHEN assessment.disposition = 'CAPTURE_WITH_ACTIVE_HOLDS'
              THEN 'ORDER_FUNDS_PENDING_ALLOCATION'
              ELSE 'PAYMENT_REVIEW_SUSPENSE' END
    FROM marketplace.sandbox_payment_event_assessments assessment
    JOIN marketplace.payment_events event ON event.id = assessment.payment_event_id
    JOIN marketplace.payments payment ON payment.id = event.payment_id
   WHERE assessment.payment_event_id = p_payment_event_id
     AND assessment.disposition IN ('CAPTURE_WITH_ACTIVE_HOLDS', 'CAPTURE_WITHOUT_ACTIVE_HOLDS', 'ADDITIONAL_CAPTURE_REVIEW')
     AND event.event_type = 'CAPTURED' AND event.signature_verified
     AND starts_with(event.provider_event_id, 'GRAMSETU_SANDBOX:')
     AND payment.payment_provider = 'GRAMSETU_SANDBOX'
     AND assessment.amount_minor > 0
     AND assessment.amount_minor = payment.amount * 100
     AND assessment.currency = payment.currency
  ON CONFLICT DO NOTHING
  RETURNING * INTO v_posting;

  IF NOT FOUND THEN
    SELECT * INTO v_posting FROM marketplace.sandbox_capture_journal
     WHERE payment_event_id = p_payment_event_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'sandbox_capture_not_postable' USING ERRCODE = '55000';
    END IF;
  END IF;
  RETURN v_posting;
END;
$$;

REVOKE ALL ON marketplace.sandbox_capture_journal, marketplace.sandbox_capture_postings
  FROM PUBLIC, anonymous, authenticated;
REVOKE ALL ON FUNCTION marketplace.reject_sandbox_journal_rewrite(),
  marketplace.post_sandbox_capture_journal(uuid) FROM PUBLIC, anonymous, authenticated;

COMMIT;
