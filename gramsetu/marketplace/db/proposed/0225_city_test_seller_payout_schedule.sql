-- City decision #100, read-only schedule for a reconciled synthetic pickup order.
-- This does not create a payout instruction, queue record, amount or bank event.
BEGIN;

CREATE TABLE marketplace.city_test_payout_calendar (
  business_date date PRIMARY KEY CHECK(isfinite(business_date)),
  is_business_day boolean NOT NULL,
  calendar_evidence_sha256 text NOT NULL CHECK(calendar_evidence_sha256 ~ '^[0-9a-f]{64}$')
);
CREATE TABLE marketplace.city_test_seller_payout_preferences (
  seller_org_id uuid PRIMARY KEY REFERENCES marketplace.organisations(id),
  weekly_iso_day integer NOT NULL CHECK (weekly_iso_day BETWEEN 1 AND 7),
  approved_at timestamptz NOT NULL CHECK(isfinite(approved_at)),
  preference_evidence_sha256 text NOT NULL CHECK(preference_evidence_sha256 ~ '^[0-9a-f]{64}$')
);
ALTER TABLE marketplace.city_test_payout_calendar ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_test_seller_payout_preferences ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.city_test_payout_calendar,marketplace.city_test_seller_payout_preferences
  FROM PUBLIC,anonymous,authenticated;

CREATE FUNCTION marketplace.read_my_city_test_seller_payout_schedule(p_order uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE
  actor uuid := marketplace.current_auth_user_id();
  seller_id uuid;
  match_at timestamptz;
  payable bigint;
  start_day date;
  scheduled_day date;
  weekly_day integer;
  cadence text;
  state text;
BEGIN
  IF NOT marketplace.commercial_payment_mode_matches_database('test') OR actor IS NULL THEN
    RAISE EXCEPTION 'city_test_payout_schedule_unavailable' USING ERRCODE='42501';
  END IF;
  SELECT c.seller_organisation_id INTO seller_id
    FROM marketplace.city_commercial_checkout_orders c
    JOIN marketplace.organisation_members m ON m.organisation_id=c.seller_organisation_id
    JOIN marketplace.organisations o ON o.id=m.organisation_id
    WHERE c.order_id=p_order AND c.mode='test' AND m.user_id=actor
      AND m.membership_status='ACTIVE' AND m.member_role IN ('OWNER','ADMIN','SELLER_OPERATOR')
      AND o.organisation_status IN ('VERIFIED','ACTIVE')
    LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'city_test_payout_schedule_unavailable' USING ERRCODE='42501';
  END IF;

  SELECT f.confirmed_at,a.seller_payable_minor INTO match_at,payable
    FROM marketplace.city_commercial_settlement_allocations a
    JOIN marketplace.city_commercial_settlement_contracts c ON c.id=a.contract_id AND c.seller_org_id=seller_id
    JOIN marketplace.city_commercial_settlement_confirmations f ON f.batch_id=a.batch_id
    WHERE a.order_id=p_order AND f.confirmed_at<=clock_timestamp();

  IF NOT FOUND THEN
    state := 'AWAITING_MATCH';
  ELSIF payable<=0 OR NOT marketplace.city_commercial_settlement_allocation_current(p_order) THEN
    state := 'NOT_ELIGIBLE';
  ELSE
    SELECT p.weekly_iso_day INTO weekly_day FROM marketplace.city_test_seller_payout_preferences p
      WHERE p.seller_org_id=seller_id AND p.approved_at<=match_at;
    start_day := (match_at AT TIME ZONE 'Asia/Kolkata')::date + 1;
    cadence := 'NEXT_BUSINESS_DAY';
    IF weekly_day IS NOT NULL THEN
      cadence := 'WEEKLY';
      start_day := start_day+((weekly_day-extract(isodow FROM start_day)::integer+7)%7);
    END IF;

    SELECT d.business_date INTO scheduled_day
      FROM marketplace.city_test_payout_calendar d
      WHERE d.business_date BETWEEN start_day AND start_day+21 AND d.is_business_day
      ORDER BY d.business_date LIMIT 1;
    -- Missing calendar days cannot be treated as holidays.
    IF scheduled_day IS NULL OR EXISTS (
      SELECT 1 FROM generate_series(0,scheduled_day-start_day) AS days(offset_days)
      LEFT JOIN marketplace.city_test_payout_calendar d ON d.business_date=start_day+days.offset_days
      WHERE d.business_date IS NULL
    ) THEN
      scheduled_day := NULL;
      state := 'CALENDAR_UNCONFIRMED';
    ELSE
      state := 'PLANNED';
    END IF;
  END IF;

  RETURN jsonb_build_object('state',state,'cadence',cadence,'plannedDate',scheduled_day,
    'payoutStatus','NOT_PAID_BY_THIS_SYSTEM','testOnly',true);
END $$;

REVOKE ALL ON FUNCTION marketplace.read_my_city_test_seller_payout_schedule(uuid) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.read_my_city_test_seller_payout_schedule(uuid) TO authenticated;
COMMIT;
