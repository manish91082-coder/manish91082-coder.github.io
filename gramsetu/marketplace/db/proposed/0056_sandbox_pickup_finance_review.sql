-- Read-only reconciliation for the reversible city and Gaon Saathi test journeys.
BEGIN;
CREATE FUNCTION marketplace.list_sandbox_pickup_finance_review(
  p_direction text DEFAULT NULL,p_limit integer DEFAULT 10
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp
AS $$
DECLARE
  v_entries jsonb;
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'sandbox_pickup_finance_only' USING ERRCODE='42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM marketplace.platform_roles role_row
     WHERE role_row.user_id=auth.uid() AND role_row.platform_role='FINANCE' AND role_row.revoked_at IS NULL
  ) THEN
    RAISE EXCEPTION 'sandbox_pickup_finance_role_required' USING ERRCODE='42501';
  END IF;
  IF (p_direction IS NOT NULL AND p_direction NOT IN ('CITY_FRANCHISE','GAON_SAATHI'))
     OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 20 THEN
    RAISE EXCEPTION 'sandbox_pickup_finance_invalid_filter' USING ERRCODE='22023';
  END IF;

  WITH submitted AS (
    SELECT submission.order_id,'CITY_FRANCHISE' AS direction,'franchise-sandbox-payment:' AS payment_prefix
      FROM marketplace.franchise_sandbox_pickup_submissions submission
     WHERE (p_direction IS NULL OR p_direction='CITY_FRANCHISE') AND NOT EXISTS (
       SELECT 1 FROM marketplace.franchise_pickup_centre_changes change WHERE change.original_order_id=submission.order_id
     )
    UNION ALL
    SELECT submission.order_id,'GAON_SAATHI','gaon-sandbox-payment:'
      FROM marketplace.gaon_saathi_sandbox_order_submissions submission
     WHERE (p_direction IS NULL OR p_direction='GAON_SAATHI') AND NOT EXISTS (
       SELECT 1 FROM marketplace.gaon_saathi_pickup_centre_changes change WHERE change.original_order_id=submission.order_id
     )
  ), ledger AS (
    SELECT pickup.direction,o.id AS order_id,o.created_at,o.currency,
           capture.amount_minor AS captured_minor,
           refunds.amount_minor AS refunded_minor,
           capture.amount_minor-refunds.amount_minor AS ledger_net_minor,
           observation.reported_net_minor AS statement_net_minor,
           observation.reported_currency AS statement_currency,
           review.statement_cutoff,
           CASE
             WHEN payment.id IS NULL THEN 'NO_PAYMENT_ATTEMPT'
             WHEN capture.payment_event_id IS NULL THEN 'PENDING_CAPTURE'
             WHEN capture.credit_account='PAYMENT_REVIEW_SUSPENSE' THEN 'CAPTURE_REVIEW'
             ELSE review.current_result
           END AS reconciliation_status
      FROM submitted pickup
      JOIN marketplace.orders o ON o.id=pickup.order_id
      LEFT JOIN marketplace.payments payment ON payment.order_id=o.id
        AND payment.payment_provider='GRAMSETU_SANDBOX' AND payment.idempotency_key=pickup.payment_prefix||o.id
      LEFT JOIN marketplace.sandbox_capture_journal capture ON capture.payment_id=payment.id
      LEFT JOIN LATERAL (
        SELECT COALESCE(sum(journal.amount_minor),0)::bigint AS amount_minor
          FROM marketplace.sandbox_refund_journal journal WHERE journal.capture_event_id=capture.payment_event_id
      ) refunds ON true
      LEFT JOIN marketplace.sandbox_settlement_review review ON review.payment_id=payment.id
      LEFT JOIN marketplace.sandbox_settlement_observations observation
        ON observation.statement_line_reference=review.statement_line_reference
  ), chosen AS (
    SELECT * FROM ledger ORDER BY (reconciliation_status='MATCHED'),created_at DESC,order_id DESC
    LIMIT p_limit
  )
  SELECT COALESCE(jsonb_agg(to_jsonb(chosen)-'created_at'
           ORDER BY (reconciliation_status='MATCHED'),created_at DESC,order_id DESC),'[]'::jsonb)
    INTO v_entries FROM chosen;
  RETURN v_entries;
END;
$$;
REVOKE ALL ON FUNCTION marketplace.list_sandbox_pickup_finance_review(text,integer) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.list_sandbox_pickup_finance_review(text,integer) TO authenticated;
COMMIT;
