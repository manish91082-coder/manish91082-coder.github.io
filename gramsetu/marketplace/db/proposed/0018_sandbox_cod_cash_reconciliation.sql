-- M5 isolated evidence intake for one synthetic COD collection and one handover per payment.
BEGIN;

CREATE TABLE marketplace.sandbox_cod_cash_events (
  event_reference text PRIMARY KEY,
  payment_id uuid NOT NULL REFERENCES marketplace.payments(id),
  order_id uuid NOT NULL REFERENCES marketplace.orders(id),
  event_type text NOT NULL CHECK (event_type IN ('COLLECTED', 'HANDED_OVER')),
  delivery_assignment_id uuid NOT NULL REFERENCES marketplace.partner_assignments(id),
  receipt_assignment_id uuid REFERENCES marketplace.partner_assignments(id),
  expected_minor bigint NOT NULL CHECK (expected_minor > 0),
  amount_minor bigint NOT NULL CHECK (amount_minor >= 0),
  currency char(3) NOT NULL,
  evidence_sha256 text NOT NULL CHECK (evidence_sha256 ~ '^[0-9a-f]{64}$'),
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK ((receipt_assignment_id IS NOT NULL) = (event_type = 'HANDED_OVER')),
  UNIQUE (order_id, event_type),
  UNIQUE (payment_id, event_type)
);

ALTER TABLE marketplace.sandbox_cod_cash_events ENABLE ROW LEVEL SECURITY;

CREATE TRIGGER sandbox_cod_cash_events_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.sandbox_cod_cash_events
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();

CREATE VIEW marketplace.sandbox_cod_cash_review AS
SELECT payment.id AS payment_id,
       collection.expected_minor, collection.amount_minor AS collected_minor,
       handover.amount_minor AS handed_over_minor,
       collection.amount_minor - collection.expected_minor AS collection_difference_minor,
       handover.amount_minor - collection.amount_minor AS handover_difference_minor,
       collection.currency,
       CASE
         WHEN collection.event_reference IS NULL THEN 'COLLECTION_MISSING'
         WHEN collection.amount_minor <> collection.expected_minor THEN 'COLLECTION_DISCREPANCY'
         WHEN handover.event_reference IS NULL THEN 'HANDOVER_MISSING'
         WHEN handover.amount_minor <> collection.amount_minor THEN 'HANDOVER_DISCREPANCY'
         ELSE 'MATCHED'
       END AS result
  FROM marketplace.payments payment
  LEFT JOIN marketplace.sandbox_cod_cash_events collection
    ON collection.payment_id = payment.id AND collection.event_type = 'COLLECTED'
  LEFT JOIN marketplace.sandbox_cod_cash_events handover
    ON handover.payment_id = payment.id AND handover.event_type = 'HANDED_OVER'
 WHERE payment.payment_provider = 'GRAMSETU_SANDBOX_COD';

-- Debit and credit represent observed custody, including discrepancies awaiting review.
CREATE VIEW marketplace.sandbox_cod_cash_postings AS
SELECT event.event_reference, event.payment_id, event.event_type, event.delivery_assignment_id,
       event.receipt_assignment_id, event.currency, posting.account, posting.side, event.amount_minor
  FROM marketplace.sandbox_cod_cash_events event
  CROSS JOIN LATERAL (VALUES
    (CASE WHEN event.event_type = 'COLLECTED' THEN 'DELIVERY_CASH_CUSTODY' ELSE 'DEPOT_CASH_CUSTODY' END, 'DEBIT'),
    (CASE WHEN event.event_type = 'COLLECTED' THEN 'COD_CASH_PENDING_RECONCILIATION' ELSE 'DELIVERY_CASH_CUSTODY' END, 'CREDIT')
  ) AS posting(account, side)
 WHERE event.amount_minor > 0;

CREATE FUNCTION marketplace.record_sandbox_cod_cash_event(
  p_payment_id uuid,
  p_event_reference text,
  p_event_type text,
  p_delivery_assignment_id uuid,
  p_receipt_assignment_id uuid,
  p_amount_minor bigint,
  p_currency text,
  p_evidence_sha256 text
) RETURNS marketplace.sandbox_cod_cash_events
LANGUAGE plpgsql SET search_path = pg_catalog, marketplace
AS $$
DECLARE
  v_order marketplace.orders;
  v_payment marketplace.payments;
  v_event marketplace.sandbox_cod_cash_events;
  v_collection marketplace.sandbox_cod_cash_events;
  v_delivery_org uuid;
BEGIN
  IF p_payment_id IS NULL OR p_delivery_assignment_id IS NULL
     OR p_event_reference IS NULL OR p_event_reference !~ '^GRAMSETU_SANDBOX_COD:[A-Za-z0-9_-]{1,128}$'
     OR p_event_type IS NULL OR p_event_type NOT IN ('COLLECTED', 'HANDED_OVER')
     OR (p_receipt_assignment_id IS NOT NULL) <> (p_event_type = 'HANDED_OVER')
     OR p_amount_minor IS NULL OR p_amount_minor < 0
     OR p_currency IS NULL OR p_currency !~ '^[A-Z]{3}$'
     OR p_evidence_sha256 IS NULL OR p_evidence_sha256 !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'invalid_sandbox_cod_event' USING ERRCODE = '22023';
  END IF;

  SELECT customer_order.* INTO STRICT v_order FROM marketplace.orders customer_order
    JOIN marketplace.payments payment ON payment.order_id = customer_order.id
   WHERE payment.id = p_payment_id FOR UPDATE OF customer_order;
  SELECT * INTO STRICT v_payment FROM marketplace.payments
   WHERE id = p_payment_id AND order_id = v_order.id FOR UPDATE;
  IF v_payment.payment_provider <> 'GRAMSETU_SANDBOX_COD' THEN
    RAISE EXCEPTION 'sandbox_cod_payment_mismatch' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_event FROM marketplace.sandbox_cod_cash_events WHERE event_reference = p_event_reference;
  IF FOUND THEN
    IF (v_event.payment_id, v_event.event_type, v_event.delivery_assignment_id, v_event.receipt_assignment_id,
        v_event.amount_minor, v_event.currency, v_event.evidence_sha256)
      IS DISTINCT FROM
       (p_payment_id, p_event_type, p_delivery_assignment_id, p_receipt_assignment_id,
        p_amount_minor, p_currency::char(3), p_evidence_sha256) THEN
      RAISE EXCEPTION 'conflicting_sandbox_cod_replay' USING ERRCODE = '22023';
    END IF;
    RETURN v_event;
  END IF;

  IF v_order.order_status <> 'DELIVERED' OR v_payment.amount <= 0 OR v_payment.amount <> v_order.grand_total
     OR v_payment.currency <> v_order.currency OR v_payment.currency <> p_currency::char(3) THEN
    RAISE EXCEPTION 'sandbox_cod_order_terms_mismatch' USING ERRCODE = '55000';
  END IF;

  SELECT partner.organisation_id INTO v_delivery_org FROM marketplace.partner_assignments assignment
    JOIN marketplace.partner_profiles partner ON partner.id = assignment.partner_profile_id
   WHERE assignment.id = p_delivery_assignment_id AND assignment.order_id = v_order.id
     AND assignment.assignment_type = 'DELIVERY' AND assignment.assignment_status = 'COMPLETED'
     AND partner.partner_type = 'DELIVERY' AND partner.capability_status = 'ACTIVE';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'sandbox_cod_delivery_assignment_invalid' USING ERRCODE = '55000';
  END IF;

  IF p_event_type = 'HANDED_OVER' THEN
    SELECT * INTO v_collection FROM marketplace.sandbox_cod_cash_events
     WHERE payment_id = p_payment_id AND event_type = 'COLLECTED';
    IF NOT FOUND OR v_collection.delivery_assignment_id <> p_delivery_assignment_id
       OR v_collection.currency <> p_currency::char(3) OR v_collection.expected_minor <> v_payment.amount * 100 THEN
      RAISE EXCEPTION 'sandbox_cod_collection_required' USING ERRCODE = '55000';
    END IF;
    PERFORM 1 FROM marketplace.partner_assignments assignment
      JOIN marketplace.partner_profiles partner ON partner.id = assignment.partner_profile_id
     WHERE assignment.id = p_receipt_assignment_id AND assignment.order_id = v_order.id
       AND assignment.assignment_type = 'COLLECTION' AND assignment.assignment_status = 'COMPLETED'
       AND partner.partner_type = 'COLLECTION' AND partner.capability_status = 'ACTIVE'
       AND partner.organisation_id <> v_delivery_org;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'sandbox_cod_receipt_assignment_invalid' USING ERRCODE = '55000';
    END IF;
  END IF;

  INSERT INTO marketplace.sandbox_cod_cash_events
    (event_reference, payment_id, order_id, event_type, delivery_assignment_id, receipt_assignment_id,
     expected_minor, amount_minor, currency, evidence_sha256)
  VALUES (p_event_reference, p_payment_id, v_order.id, p_event_type, p_delivery_assignment_id, p_receipt_assignment_id,
          (v_payment.amount * 100)::bigint, p_amount_minor, v_payment.currency, p_evidence_sha256)
  ON CONFLICT DO NOTHING RETURNING * INTO v_event;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'conflicting_sandbox_cod_replay' USING ERRCODE = '22023';
  END IF;
  RETURN v_event;
END;
$$;

REVOKE ALL ON marketplace.sandbox_cod_cash_events, marketplace.sandbox_cod_cash_review,
  marketplace.sandbox_cod_cash_postings FROM PUBLIC, anonymous, authenticated;
REVOKE ALL ON FUNCTION marketplace.record_sandbox_cod_cash_event(uuid,text,text,uuid,uuid,bigint,text,text)
  FROM PUBLIC, anonymous, authenticated;

COMMIT;
