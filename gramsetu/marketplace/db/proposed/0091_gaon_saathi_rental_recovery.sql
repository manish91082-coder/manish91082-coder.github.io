-- Explicit, no-charge rental recovery. No provider actions or automatic deductions.
BEGIN;

CREATE FUNCTION marketplace.report_gaon_saathi_rental_failure(
  p_request_id uuid,p_booking_id uuid,p_replacement_unit_id uuid,p_reason text
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
DECLARE
  v_request marketplace.gaon_saathi_assisted_drafts;
  v_terms marketplace.gaon_saathi_rental_terms;
  v_saved marketplace.gaon_saathi_rental_failures;
  v_replacement text;
  v_reason text := btrim(p_reason);
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'gaon_saathi_sandbox_only' USING ERRCODE='42501';
  END IF;
  SELECT * INTO v_request FROM marketplace.gaon_saathi_assisted_drafts
   WHERE id=p_request_id AND request_kind='rent' AND operator_user_id=auth.uid() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'gaon_saathi_rental_unavailable' USING ERRCODE='42501'; END IF;
  PERFORM marketplace.require_gaon_saathi_repair_context(v_request);
  SELECT terms.* INTO v_terms FROM marketplace.gaon_saathi_rental_bookings booking
    JOIN marketplace.gaon_saathi_rental_terms terms ON terms.id=booking.term_id
   WHERE booking.id=p_booking_id AND booking.request_id=v_request.id;
  IF NOT FOUND THEN RAISE EXCEPTION 'gaon_saathi_rental_unavailable' USING ERRCODE='42501'; END IF;
  IF v_reason IS NULL OR v_reason !~ '[^[:space:]]' OR length(v_reason)>240 OR p_replacement_unit_id=v_terms.unit_id THEN
    RAISE EXCEPTION 'gaon_saathi_rental_invalid_failure' USING ERRCODE='22023';
  END IF;
  SELECT * INTO v_saved FROM marketplace.gaon_saathi_rental_failures WHERE booking_id=p_booking_id;
  IF FOUND THEN
    IF (v_saved.reason,v_saved.replacement_unit_id) IS NOT DISTINCT FROM (v_reason,p_replacement_unit_id) THEN
      RETURN p_booking_id;
    END IF;
    RAISE EXCEPTION 'gaon_saathi_rental_failure_already_reported' USING ERRCODE='55000';
  END IF;
  IF v_terms.due_at<=clock_timestamp() OR EXISTS (
    SELECT 1 FROM marketplace.gaon_saathi_rental_inspections WHERE booking_id=p_booking_id
  ) THEN RAISE EXCEPTION 'gaon_saathi_rental_failure_after_custody' USING ERRCODE='55000'; END IF;

  PERFORM 1 FROM marketplace.gaon_saathi_rental_units
   WHERE id IN (v_terms.unit_id,p_replacement_unit_id)
     AND approval_id=v_request.approval_id AND site_id=v_request.prepared_site_id ORDER BY id FOR UPDATE;
  IF v_terms.due_at<=clock_timestamp() THEN
    RAISE EXCEPTION 'gaon_saathi_rental_failure_after_custody' USING ERRCODE='55000';
  END IF;
  IF p_replacement_unit_id IS NOT NULL THEN
    SELECT asset_label INTO v_replacement FROM marketplace.gaon_saathi_rental_units
     WHERE id=p_replacement_unit_id AND approval_id=v_request.approval_id AND site_id=v_request.prepared_site_id;
    IF NOT marketplace.gaon_saathi_rental_candidate_available(
      p_booking_id,p_replacement_unit_id,v_replacement,v_request,clock_timestamp()
    ) THEN RAISE EXCEPTION 'gaon_saathi_rental_equivalent_required' USING ERRCODE='55000'; END IF;
  END IF;
  UPDATE marketplace.gaon_saathi_rental_units SET available=false,booking_version=booking_version+1
   WHERE id=v_terms.unit_id AND approval_id=v_request.approval_id AND site_id=v_request.prepared_site_id
     AND asset_label=v_terms.asset_label AND included_parts=v_terms.included_parts;
  IF NOT FOUND THEN RAISE EXCEPTION 'gaon_saathi_rental_equipment_unavailable' USING ERRCODE='55000'; END IF;
  INSERT INTO marketplace.gaon_saathi_rental_failures (booking_id,reason,replacement_unit_id,replacement_asset)
  VALUES (p_booking_id,v_reason,p_replacement_unit_id,v_replacement);
  RETURN p_booking_id;
END;
$$;

CREATE FUNCTION marketplace.choose_my_gaon_saathi_rental_recovery(
  p_request_id uuid,p_booking_id uuid,p_choice text,p_replacement_unit_id uuid,
  p_rental_minor integer,p_deposit_minor integer,p_confirmed boolean
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
DECLARE
  v_request marketplace.gaon_saathi_assisted_drafts;
  v_terms marketplace.gaon_saathi_rental_terms;
  v_failure marketplace.gaon_saathi_rental_failures;
  v_choice text;
  v_chosen_at timestamptz;
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'gaon_saathi_sandbox_only' USING ERRCODE='42501';
  END IF;
  SELECT * INTO v_request FROM marketplace.gaon_saathi_assisted_drafts
   WHERE id=p_request_id AND request_kind='rent' AND customer_user_id=auth.uid() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'gaon_saathi_rental_unavailable' USING ERRCODE='42501'; END IF;
  SELECT terms.* INTO v_terms FROM marketplace.gaon_saathi_rental_bookings booking
    JOIN marketplace.gaon_saathi_rental_terms terms ON terms.id=booking.term_id
   WHERE booking.id=p_booking_id AND booking.request_id=p_request_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'gaon_saathi_rental_unavailable' USING ERRCODE='42501'; END IF;
  SELECT * INTO v_failure FROM marketplace.gaon_saathi_rental_failures WHERE booking_id=p_booking_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'gaon_saathi_rental_failure_required' USING ERRCODE='55000'; END IF;
  IF p_confirmed IS DISTINCT FROM true OR p_choice IS NULL OR p_choice NOT IN ('REPLACED','CANCELLED')
    OR p_rental_minor IS DISTINCT FROM v_terms.rental_minor OR p_deposit_minor IS DISTINCT FROM v_terms.deposit_minor
    OR (p_choice='CANCELLED' AND p_replacement_unit_id IS NOT NULL)
    OR (p_choice='REPLACED' AND (p_replacement_unit_id IS NULL
        OR p_replacement_unit_id IS DISTINCT FROM v_failure.replacement_unit_id)) THEN
    RAISE EXCEPTION 'gaon_saathi_rental_recovery_confirmation_required' USING ERRCODE='22023';
  END IF;
  SELECT choice INTO v_choice FROM marketplace.gaon_saathi_rental_failure_choices WHERE booking_id=p_booking_id;
  IF FOUND THEN
    IF v_choice=p_choice THEN RETURN p_booking_id; END IF;
    RAISE EXCEPTION 'gaon_saathi_rental_recovery_already_chosen' USING ERRCODE='55000';
  END IF;
  IF p_choice='REPLACED' THEN
    PERFORM marketplace.require_gaon_saathi_repair_context(v_request);
    PERFORM 1 FROM marketplace.gaon_saathi_rental_units
     WHERE id=p_replacement_unit_id AND approval_id=v_request.approval_id AND site_id=v_request.prepared_site_id
       AND available AND asset_label=v_failure.replacement_asset AND included_parts=v_terms.included_parts FOR UPDATE;
    v_chosen_at := clock_timestamp();
    IF NOT FOUND OR NOT marketplace.gaon_saathi_rental_candidate_available(
      p_booking_id,p_replacement_unit_id,v_failure.replacement_asset,v_request,v_chosen_at
    ) THEN
      RAISE EXCEPTION 'gaon_saathi_rental_equipment_unavailable' USING ERRCODE='55000';
    END IF;
    UPDATE marketplace.gaon_saathi_rental_units SET booking_version=booking_version+1 WHERE id=p_replacement_unit_id;
  END IF;
  INSERT INTO marketplace.gaon_saathi_rental_failure_choices (booking_id,choice,buyer_id,selected_at)
  VALUES (p_booking_id,p_choice,auth.uid(),COALESCE(v_chosen_at,clock_timestamp()));
  RETURN p_booking_id;
END;
$$;

CREATE VIEW marketplace.gaon_saathi_rental_custody_review_cases AS
SELECT booking.id AS booking_id,operator.phase,
       CASE WHEN buyer.booking_id IS NULL THEN 'OVERDUE_HANDOVER' ELSE 'DISPUTED' END AS review_reason,
       CASE WHEN choice.choice='REPLACED' THEN failure.replacement_asset ELSE terms.asset_label END AS asset,
       terms.included_parts AS parts,buyer.condition_note AS buyer_note,operator.condition_note AS operator_note,
       buyer.confirmed AS buyer_confirmed,operator.confirmed AS operator_confirmed
  FROM marketplace.gaon_saathi_rental_bookings booking
  JOIN marketplace.gaon_saathi_rental_terms terms ON terms.id=booking.term_id
  JOIN marketplace.gaon_saathi_rental_inspections operator ON operator.booking_id=booking.id AND NOT operator.is_buyer
  LEFT JOIN marketplace.gaon_saathi_rental_inspections buyer ON buyer.booking_id=booking.id
    AND buyer.phase=operator.phase AND buyer.is_buyer
  LEFT JOIN marketplace.gaon_saathi_rental_failures failure ON failure.booking_id=booking.id
  LEFT JOIN marketplace.gaon_saathi_rental_failure_choices choice ON choice.booking_id=booking.id
 WHERE (buyer.booking_id IS NOT NULL AND NOT (buyer.confirmed AND operator.confirmed))
    OR (buyer.booking_id IS NULL AND operator.phase='HANDOVER' AND terms.due_at<=statement_timestamp());

REVOKE ALL ON marketplace.gaon_saathi_rental_custody_review_cases FROM PUBLIC,anonymous,authenticated;

CREATE FUNCTION marketplace.read_gaon_saathi_rental_custody_dispute(p_booking_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' OR NOT marketplace.has_platform_role('OPERATIONS_ADMIN') THEN
    RAISE EXCEPTION 'gaon_saathi_rental_reviewer_required' USING ERRCODE='42501';
  END IF;
  RETURN (SELECT to_jsonb(custody_case) || jsonb_build_object('reviewed',review.booking_id IS NOT NULL)
    FROM marketplace.gaon_saathi_rental_custody_review_cases custody_case
    JOIN marketplace.gaon_saathi_rental_bookings booking ON booking.id=custody_case.booking_id
    JOIN marketplace.gaon_saathi_assisted_drafts draft ON draft.id=booking.request_id
    LEFT JOIN marketplace.gaon_saathi_rental_custody_reviews review ON review.booking_id=booking.id
    WHERE booking.id=p_booking_id AND auth.uid() NOT IN (draft.customer_user_id,draft.operator_user_id)
      AND NOT EXISTS (SELECT 1 FROM marketplace.gaon_saathi_rental_inspections
        WHERE booking_id=p_booking_id AND actor_user_id=auth.uid()));
END;
$$;

CREATE FUNCTION marketplace.clear_gaon_saathi_rental_custody(
  p_booking_id uuid,p_evidence_reference text,p_confirmed boolean
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
DECLARE
  v_booking marketplace.gaon_saathi_rental_bookings;
  v_request marketplace.gaon_saathi_assisted_drafts;
  v_review marketplace.gaon_saathi_rental_custody_reviews;
  v_case marketplace.gaon_saathi_rental_custody_review_cases;
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'gaon_saathi_sandbox_only' USING ERRCODE='42501';
  END IF;
  PERFORM 1 FROM marketplace.platform_roles WHERE user_id=auth.uid()
    AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'gaon_saathi_rental_reviewer_required' USING ERRCODE='42501'; END IF;
  SELECT * INTO v_booking FROM marketplace.gaon_saathi_rental_bookings WHERE id=p_booking_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'gaon_saathi_rental_unavailable' USING ERRCODE='42501'; END IF;
  SELECT * INTO STRICT v_request FROM marketplace.gaon_saathi_assisted_drafts WHERE id=v_booking.request_id FOR UPDATE;
  IF auth.uid() IN (v_request.customer_user_id,v_request.operator_user_id) OR EXISTS (
    SELECT 1 FROM marketplace.gaon_saathi_rental_inspections WHERE booking_id=p_booking_id AND actor_user_id=auth.uid()
  ) THEN
    RAISE EXCEPTION 'gaon_saathi_rental_independent_review_required' USING ERRCODE='42501';
  END IF;
  IF p_evidence_reference IS NULL OR p_evidence_reference !~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,95}$'
      OR p_confirmed IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'gaon_saathi_rental_evidence_required' USING ERRCODE='22023';
  END IF;
  SELECT * INTO v_case FROM marketplace.gaon_saathi_rental_custody_review_cases WHERE booking_id=p_booking_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'gaon_saathi_rental_custody_dispute_required' USING ERRCODE='55000'; END IF;
  SELECT * INTO v_review FROM marketplace.gaon_saathi_rental_custody_reviews WHERE booking_id=p_booking_id;
  IF FOUND THEN
    IF v_review.approved_by=auth.uid() AND v_review.evidence_reference=p_evidence_reference THEN RETURN p_booking_id; END IF;
    RAISE EXCEPTION 'gaon_saathi_rental_custody_already_reviewed' USING ERRCODE='55000';
  END IF;
  -- Serialize changes affecting the equipment's availability with booking and handover.
  UPDATE marketplace.gaon_saathi_rental_units unit SET booking_version=booking_version+1
    FROM marketplace.gaon_saathi_rental_allocations allocation
   WHERE allocation.booking_id=p_booking_id AND unit.id=allocation.unit_id;
  INSERT INTO marketplace.gaon_saathi_rental_custody_reviews (booking_id,approved_by,phase,review_reason,evidence_reference)
  VALUES (p_booking_id,auth.uid(),v_case.phase,v_case.review_reason,p_evidence_reference);
  RETURN p_booking_id;
END;
$$;

REVOKE ALL ON FUNCTION marketplace.report_gaon_saathi_rental_failure(uuid,uuid,uuid,text),
  marketplace.choose_my_gaon_saathi_rental_recovery(uuid,uuid,text,uuid,integer,integer,boolean),
  marketplace.read_gaon_saathi_rental_custody_dispute(uuid),
  marketplace.clear_gaon_saathi_rental_custody(uuid,text,boolean) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.report_gaon_saathi_rental_failure(uuid,uuid,uuid,text),
  marketplace.choose_my_gaon_saathi_rental_recovery(uuid,uuid,text,uuid,integer,integer,boolean),
  marketplace.read_gaon_saathi_rental_custody_dispute(uuid),
  marketplace.clear_gaon_saathi_rental_custody(uuid,text,boolean) TO authenticated;

COMMIT;
