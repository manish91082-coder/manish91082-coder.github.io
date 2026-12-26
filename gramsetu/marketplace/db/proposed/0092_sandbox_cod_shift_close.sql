-- Disposable INR shift close over recorded COD collections. Does not move cash.
BEGIN;

CREATE TABLE marketplace.sandbox_cod_shift_closes (
  id uuid PRIMARY KEY,
  partner_id uuid NOT NULL REFERENCES marketplace.partner_profiles(id),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  expected_minor bigint NOT NULL CHECK (expected_minor>0),
  recorded_minor bigint NOT NULL CHECK (recorded_minor>=0),
  receipt_count integer NOT NULL CHECK (receipt_count>0),
  discrepant_receipts integer NOT NULL CHECK (discrepant_receipts BETWEEN 0 AND receipt_count),
  counted_minor bigint NOT NULL CHECK (counted_minor>=0),
  difference_minor bigint GENERATED ALWAYS AS (counted_minor-expected_minor) STORED,
  review_required boolean GENERATED ALWAYS AS (
    counted_minor<>expected_minor OR counted_minor<>recorded_minor OR discrepant_receipts>0
  ) STORED,
  reason text,
  closed_by uuid NOT NULL REFERENCES neon_auth."user"(id),
  closed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (isfinite(starts_at) AND isfinite(ends_at) AND starts_at<ends_at),
  CHECK (reason IS NULL OR (reason ~ '[^[:space:]]' AND length(reason)<=240)),
  CHECK (NOT review_required OR reason IS NOT NULL)
);

ALTER TABLE marketplace.sandbox_cod_shift_closes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.sandbox_cod_shift_closes FROM PUBLIC,anonymous,authenticated;
CREATE INDEX sandbox_cod_shift_closes_partner_window
  ON marketplace.sandbox_cod_shift_closes(partner_id,starts_at,ends_at);
CREATE TRIGGER sandbox_cod_shift_closes_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.sandbox_cod_shift_closes
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();

CREATE FUNCTION marketplace.sandbox_cod_shift_operator(p_partner_id uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,marketplace,pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM marketplace.partner_profiles partner
    JOIN marketplace.organisations organisation ON organisation.id=partner.organisation_id
    JOIN marketplace.organisation_members member ON member.organisation_id=organisation.id
    WHERE partner.id=p_partner_id AND partner.partner_type='DELIVERY' AND partner.capability_status='ACTIVE'
      AND organisation.organisation_status IN ('VERIFIED','ACTIVE')
      AND member.user_id=auth.uid() AND member.member_role='PARTNER_OPERATOR' AND member.membership_status='ACTIVE'
  );
$$;

CREATE FUNCTION marketplace.lock_sandbox_cod_shift_receipt()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp
AS $$
DECLARE v_partner_id uuid;
BEGIN
  SELECT partner_profile_id INTO STRICT v_partner_id FROM marketplace.partner_assignments
  WHERE id=NEW.delivery_assignment_id;
  PERFORM pg_advisory_xact_lock(hashtextextended('gramsetu-cod-shift:'||v_partner_id,0));
  -- Desk entry time belongs to the next window if a receipt is recorded after a shift closes.
  NEW.recorded_at := clock_timestamp();
  RETURN NEW;
END;
$$;

CREATE TRIGGER sandbox_cod_shift_receipt_clock BEFORE INSERT ON marketplace.sandbox_cod_cash_events
FOR EACH ROW WHEN (NEW.event_type='COLLECTED' AND NEW.currency='INR')
EXECUTE FUNCTION marketplace.lock_sandbox_cod_shift_receipt();

CREATE FUNCTION marketplace.preview_sandbox_cod_shift(
  p_partner_id uuid,p_starts_at timestamptz,p_ends_at timestamptz
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$'
      OR NOT marketplace.sandbox_cod_shift_operator(p_partner_id) THEN
    RAISE EXCEPTION 'sandbox_cod_shift_operator_required' USING ERRCODE='42501';
  END IF;
  IF p_starts_at IS NULL OR p_ends_at IS NULL OR NOT isfinite(p_starts_at) OR NOT isfinite(p_ends_at)
      OR p_starts_at>=p_ends_at OR p_ends_at>statement_timestamp() THEN
    RAISE EXCEPTION 'sandbox_cod_shift_window_invalid' USING ERRCODE='22023';
  END IF;
  RETURN (SELECT jsonb_build_object(
    'expected_minor',COALESCE(sum(receipt.expected_minor),0),
    'recorded_minor',COALESCE(sum(receipt.amount_minor),0),
    'receipt_count',count(*),
    'discrepant_receipts',count(*) FILTER (WHERE receipt.amount_minor<>receipt.expected_minor)
  )
    FROM marketplace.sandbox_cod_cash_events receipt
    JOIN marketplace.partner_assignments assignment ON assignment.id=receipt.delivery_assignment_id
    WHERE assignment.partner_profile_id=p_partner_id AND receipt.event_type='COLLECTED'
      AND receipt.currency='INR' AND receipt.recorded_at>=p_starts_at AND receipt.recorded_at<p_ends_at);
END;
$$;

CREATE FUNCTION marketplace.close_sandbox_cod_shift(
  p_shift_id uuid,p_partner_id uuid,p_starts_at timestamptz,p_ends_at timestamptz,
  p_preview jsonb,p_counted_minor bigint,p_reason text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
DECLARE
  v_saved marketplace.sandbox_cod_shift_closes;
  v_preview jsonb;
  v_reason text := NULLIF(btrim(p_reason),'');
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'sandbox_cod_shift_operator_required' USING ERRCODE='42501';
  END IF;
  PERFORM 1 FROM marketplace.partner_profiles partner
    JOIN marketplace.organisations organisation ON organisation.id=partner.organisation_id
    JOIN marketplace.organisation_members member ON member.organisation_id=organisation.id
    WHERE partner.id=p_partner_id AND partner.partner_type='DELIVERY' AND partner.capability_status='ACTIVE'
      AND organisation.organisation_status IN ('VERIFIED','ACTIVE')
      AND member.user_id=auth.uid() AND member.member_role='PARTNER_OPERATOR' AND member.membership_status='ACTIVE'
    FOR SHARE OF partner,organisation,member;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'sandbox_cod_shift_operator_required' USING ERRCODE='42501';
  END IF;
  IF p_shift_id IS NULL OR p_counted_minor IS NULL OR p_counted_minor<0 OR length(v_reason)>240 THEN
    RAISE EXCEPTION 'sandbox_cod_shift_input_invalid' USING ERRCODE='22023';
  END IF;
  -- Re-read receipts committed by the last holder after acquiring the shared per-partner lock.
  IF current_setting('transaction_isolation')<>'read committed' THEN
    RAISE EXCEPTION 'sandbox_cod_shift_requires_read_committed' USING ERRCODE='25001';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('gramsetu-cod-shift:'||p_partner_id,0));

  SELECT * INTO v_saved FROM marketplace.sandbox_cod_shift_closes WHERE id=p_shift_id;
  IF FOUND THEN
    IF (v_saved.partner_id,v_saved.starts_at,v_saved.ends_at,v_saved.counted_minor,v_saved.reason,v_saved.closed_by,
        jsonb_build_object('expected_minor',v_saved.expected_minor,'recorded_minor',v_saved.recorded_minor,
          'receipt_count',v_saved.receipt_count,'discrepant_receipts',v_saved.discrepant_receipts))
        IS DISTINCT FROM (p_partner_id,p_starts_at,p_ends_at,p_counted_minor,v_reason,auth.uid(),p_preview) THEN
      RAISE EXCEPTION 'sandbox_cod_shift_conflicting_replay' USING ERRCODE='22023';
    END IF;
    RETURN p_shift_id;
  END IF;

  v_preview := marketplace.preview_sandbox_cod_shift(p_partner_id,p_starts_at,p_ends_at);
  IF v_preview IS DISTINCT FROM p_preview THEN
    RAISE EXCEPTION 'sandbox_cod_shift_preview_changed' USING ERRCODE='55000';
  END IF;
  IF (v_preview->>'receipt_count')::integer=0 THEN
    RAISE EXCEPTION 'sandbox_cod_shift_no_receipts' USING ERRCODE='55000';
  END IF;
  IF EXISTS (SELECT 1 FROM marketplace.sandbox_cod_shift_closes
      WHERE partner_id=p_partner_id AND starts_at<p_ends_at AND ends_at>p_starts_at) THEN
    RAISE EXCEPTION 'sandbox_cod_shift_overlap' USING ERRCODE='55000';
  END IF;
  IF v_reason IS NULL AND (p_counted_minor<>(v_preview->>'expected_minor')::bigint
      OR p_counted_minor<>(v_preview->>'recorded_minor')::bigint OR (v_preview->>'discrepant_receipts')::integer>0) THEN
    RAISE EXCEPTION 'sandbox_cod_shift_reason_required' USING ERRCODE='22023';
  END IF;
  INSERT INTO marketplace.sandbox_cod_shift_closes (
    id,partner_id,starts_at,ends_at,expected_minor,recorded_minor,receipt_count,discrepant_receipts,
    counted_minor,reason,closed_by
  ) VALUES (p_shift_id,p_partner_id,p_starts_at,p_ends_at,
    (v_preview->>'expected_minor')::bigint,(v_preview->>'recorded_minor')::bigint,
    (v_preview->>'receipt_count')::integer,(v_preview->>'discrepant_receipts')::integer,
    p_counted_minor,v_reason,auth.uid());
  RETURN p_shift_id;
END;
$$;

CREATE FUNCTION marketplace.read_sandbox_cod_shift(p_shift_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'sandbox_cod_shift_unavailable' USING ERRCODE='42501';
  END IF;
  RETURN (SELECT to_jsonb(closed) FROM marketplace.sandbox_cod_shift_closes closed
    WHERE id=p_shift_id AND (marketplace.has_platform_role('FINANCE')
      OR marketplace.sandbox_cod_shift_operator(partner_id)));
END;
$$;

REVOKE ALL ON FUNCTION marketplace.sandbox_cod_shift_operator(uuid),
  marketplace.lock_sandbox_cod_shift_receipt(),
  marketplace.preview_sandbox_cod_shift(uuid,timestamptz,timestamptz),
  marketplace.close_sandbox_cod_shift(uuid,uuid,timestamptz,timestamptz,jsonb,bigint,text),
  marketplace.read_sandbox_cod_shift(uuid) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.preview_sandbox_cod_shift(uuid,timestamptz,timestamptz),
  marketplace.close_sandbox_cod_shift(uuid,uuid,timestamptz,timestamptz,jsonb,bigint,text),
  marketplace.read_sandbox_cod_shift(uuid) TO authenticated;

COMMIT;
