-- M5 prototype for isolated, already-verified synthetic refund confirmations.
BEGIN;

CREATE TABLE marketplace.sandbox_refund_journal (
  refund_id uuid PRIMARY KEY REFERENCES marketplace.refunds(id),
  capture_event_id uuid NOT NULL REFERENCES marketplace.sandbox_capture_journal(payment_event_id),
  provider_refund_reference text NOT NULL UNIQUE,
  provider_event_id text NOT NULL UNIQUE,
  event_sha256 text NOT NULL CHECK (event_sha256 ~ '^[0-9a-f]{64}$'),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  currency char(3) NOT NULL,
  posted_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

ALTER TABLE marketplace.sandbox_refund_journal ENABLE ROW LEVEL SECURITY;

CREATE TRIGGER sandbox_refund_journal_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.sandbox_refund_journal
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();

CREATE VIEW marketplace.sandbox_refund_postings AS
SELECT refund.refund_id, refund.capture_event_id, capture.payment_id, refund.currency,
       posting.account, posting.side, refund.amount_minor
  FROM marketplace.sandbox_refund_journal refund
  JOIN marketplace.sandbox_capture_journal capture ON capture.payment_event_id = refund.capture_event_id
  CROSS JOIN LATERAL (VALUES
    (capture.credit_account, 'DEBIT'),
    ('PSP_CLEARING', 'CREDIT')
  ) AS posting(account, side);

CREATE FUNCTION marketplace.record_verified_sandbox_refund(
  p_refund_id uuid,
  p_provider_refund_reference text,
  p_provider_event_id text,
  p_event_sha256 text,
  p_amount_minor bigint,
  p_currency text
) RETURNS marketplace.sandbox_refund_journal
LANGUAGE plpgsql SET search_path = pg_catalog, marketplace
AS $$
DECLARE
  v_payment marketplace.payments;
  v_refund marketplace.refunds;
  v_capture marketplace.sandbox_capture_journal;
  v_posting marketplace.sandbox_refund_journal;
  v_refunded_minor numeric;
BEGIN
  IF p_refund_id IS NULL
     OR p_provider_refund_reference IS NULL OR p_provider_refund_reference !~ '^GRAMSETU_SANDBOX:[A-Za-z0-9_-]{1,128}$'
     OR p_provider_event_id IS NULL OR p_provider_event_id !~ '^GRAMSETU_SANDBOX:[A-Za-z0-9_-]{1,128}$'
     OR p_event_sha256 IS NULL OR p_event_sha256 !~ '^[0-9a-f]{64}$'
     OR p_amount_minor IS NULL OR p_amount_minor <= 0
     OR p_currency IS NULL OR p_currency !~ '^[A-Z]{3}$' THEN
    RAISE EXCEPTION 'invalid_sandbox_refund_event' USING ERRCODE = '22023';
  END IF;

  -- Serialize all refund confirmations for the same capture before reading the running total.
  SELECT payment.* INTO STRICT v_payment
    FROM marketplace.payments payment
    JOIN marketplace.refunds refund ON refund.payment_id = payment.id
   WHERE refund.id = p_refund_id FOR UPDATE OF payment;
  SELECT * INTO STRICT v_refund FROM marketplace.refunds
   WHERE id = p_refund_id AND payment_id = v_payment.id FOR UPDATE;
  IF v_payment.payment_provider <> 'GRAMSETU_SANDBOX' OR v_refund.order_id <> v_payment.order_id THEN
    RAISE EXCEPTION 'sandbox_refund_payment_mismatch' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_posting FROM marketplace.sandbox_refund_journal WHERE refund_id = p_refund_id;
  IF FOUND THEN
    IF v_posting.provider_refund_reference IS DISTINCT FROM p_provider_refund_reference
       OR v_posting.provider_event_id IS DISTINCT FROM p_provider_event_id
       OR v_posting.event_sha256 IS DISTINCT FROM p_event_sha256
       OR v_posting.amount_minor IS DISTINCT FROM p_amount_minor
       OR v_posting.currency IS DISTINCT FROM p_currency::char(3) THEN
      RAISE EXCEPTION 'conflicting_sandbox_refund_replay' USING ERRCODE = '22023';
    END IF;
    RETURN v_posting;
  END IF;

  SELECT * INTO v_capture FROM marketplace.sandbox_capture_journal WHERE payment_id = v_payment.id;
  IF NOT FOUND OR v_refund.refund_status <> 'PROCESSING' THEN
    RAISE EXCEPTION 'sandbox_refund_not_confirmable' USING ERRCODE = '55000';
  END IF;
  IF v_refund.provider_refund_reference IS DISTINCT FROM p_provider_refund_reference
     OR v_refund.amount * 100 <> p_amount_minor OR v_capture.currency <> p_currency::char(3) THEN
    RAISE EXCEPTION 'sandbox_refund_terms_mismatch' USING ERRCODE = '22023';
  END IF;

  -- Count existing confirmations even if they were recorded outside this journal.
  -- Count journaled confirmations by their immutable amount if the mutable refund row drifted.
  SELECT COALESCE(sum(confirmed.amount_minor), 0) INTO v_refunded_minor
    FROM (
      SELECT amount_minor FROM marketplace.sandbox_refund_journal
       WHERE capture_event_id = v_capture.payment_event_id
      UNION ALL
      SELECT refund.amount * 100 FROM marketplace.refunds refund
       WHERE refund.payment_id = v_payment.id AND refund.refund_status = 'REFUNDED'
         AND NOT EXISTS (SELECT 1 FROM marketplace.sandbox_refund_journal journal WHERE journal.refund_id = refund.id)
    ) confirmed;
  IF v_refunded_minor + p_amount_minor > v_capture.amount_minor THEN
    RAISE EXCEPTION 'sandbox_refund_exceeds_capture' USING ERRCODE = '55000';
  END IF;

  INSERT INTO marketplace.sandbox_refund_journal
    (refund_id, capture_event_id, provider_refund_reference, provider_event_id,
     event_sha256, amount_minor, currency)
  VALUES (p_refund_id, v_capture.payment_event_id, p_provider_refund_reference, p_provider_event_id,
          p_event_sha256, p_amount_minor, v_capture.currency)
  ON CONFLICT DO NOTHING
  RETURNING * INTO v_posting;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'conflicting_sandbox_refund_replay' USING ERRCODE = '22023';
  END IF;

  UPDATE marketplace.refunds SET refund_status = 'REFUNDED' WHERE id = p_refund_id;
  RETURN v_posting;
END;
$$;

REVOKE ALL ON marketplace.sandbox_refund_journal, marketplace.sandbox_refund_postings
  FROM PUBLIC, anonymous, authenticated;
REVOKE ALL ON FUNCTION marketplace.record_verified_sandbox_refund(uuid,text,text,text,bigint,text)
  FROM PUBLIC, anonymous, authenticated;

COMMIT;
