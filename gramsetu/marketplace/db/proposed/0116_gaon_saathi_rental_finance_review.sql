-- Disposable Finance read of the confirmed rental terms and custody records.
BEGIN;

DO $$
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'sandbox_rental_finance_requires_disposable_database' USING ERRCODE='42501';
  END IF;
END;
$$;

CREATE FUNCTION marketplace.review_sandbox_gaon_rental_finance(p_booking_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$'
     OR NOT marketplace.has_platform_role('FINANCE') THEN
    RAISE EXCEPTION 'sandbox_rental_finance_role_required' USING ERRCODE='42501';
  END IF;

  RETURN (
    SELECT jsonb_build_object(
      'booking_id',booking.id,
      'currency','INR',
      'quoted_rental_minor',terms.rental_minor,
      'quoted_deposit_minor',terms.deposit_minor,
      'custody_status',CASE
        WHEN choice.choice='CANCELLED' THEN 'CANCELLED'
        WHEN review.booking_id IS NOT NULL THEN 'CUSTODY_REVIEWED'
        WHEN EXISTS (SELECT 1 FROM marketplace.gaon_saathi_rental_custody_review_cases outstanding
                     WHERE outstanding.booking_id=booking.id) THEN 'CUSTODY_REVIEW_REQUIRED'
        WHEN inspection.confirmed_returns=2 THEN 'RETURNED'
        WHEN inspection.returns>0 THEN 'RETURN_CONFIRMATION_REQUIRED'
        WHEN inspection.confirmed_handovers=2 THEN 'IN_CUSTODY'
        WHEN inspection.handovers>0 THEN 'HANDOVER_CONFIRMATION_REQUIRED'
        WHEN failure.booking_id IS NOT NULL AND choice.booking_id IS NULL THEN 'RECOVERY_DECISION_REQUIRED'
        ELSE 'BOOKED' END,
      'reconciliation_status','PAYMENT_INTEGRATION_REQUIRED',
      'ledger_net_minor',NULL::bigint
    )
    FROM marketplace.gaon_saathi_rental_bookings booking
    JOIN marketplace.gaon_saathi_rental_terms terms ON terms.id=booking.term_id
    LEFT JOIN marketplace.gaon_saathi_rental_failures failure ON failure.booking_id=booking.id
    LEFT JOIN marketplace.gaon_saathi_rental_failure_choices choice ON choice.booking_id=booking.id
    LEFT JOIN marketplace.gaon_saathi_rental_custody_reviews review ON review.booking_id=booking.id
    CROSS JOIN LATERAL (
      SELECT count(*) FILTER (WHERE phase='HANDOVER') AS handovers,
             count(*) FILTER (WHERE phase='HANDOVER' AND confirmed) AS confirmed_handovers,
             count(*) FILTER (WHERE phase='RETURN') AS returns,
             count(*) FILTER (WHERE phase='RETURN' AND confirmed) AS confirmed_returns
      FROM marketplace.gaon_saathi_rental_inspections
      WHERE booking_id=booking.id
    ) inspection
    WHERE booking.id=p_booking_id
  );
END;
$$;

REVOKE ALL ON FUNCTION marketplace.review_sandbox_gaon_rental_finance(uuid) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.review_sandbox_gaon_rental_finance(uuid) TO authenticated;

COMMIT;
