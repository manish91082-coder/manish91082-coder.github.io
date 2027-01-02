-- Synthetic, closed-week demand signals. There is no client event collection.
BEGIN;
DO $$
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'unmet_demand_requires_disposable_database' USING ERRCODE='42501';
  END IF;
END;
$$;

CREATE TABLE marketplace.demand_signal_test_districts (
  code text PRIMARY KEY CHECK (code ~ '^[a-z][a-z-]{1,29}$'),
  label_hi text NOT NULL CHECK (length(label_hi) BETWEEN 1 AND 80)
);

CREATE TABLE marketplace.demand_signal_test_scopes (
  operator_id uuid NOT NULL REFERENCES neon_auth."user"(id),
  district_code text NOT NULL REFERENCES marketplace.demand_signal_test_districts(code),
  valid_until timestamptz NOT NULL,
  PRIMARY KEY (operator_id,district_code)
);

CREATE TABLE marketplace.demand_signal_test_observations (
  district_code text NOT NULL REFERENCES marketplace.demand_signal_test_districts(code),
  week_start date NOT NULL CHECK (extract(isodow from week_start)=1),
  reason text NOT NULL CHECK (reason IN ('STOCK', 'PICKUP', 'SERVICE')),
  synthetic_household uuid NOT NULL,
  PRIMARY KEY (week_start,district_code,reason,synthetic_household)
);

ALTER TABLE marketplace.demand_signal_test_districts ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.demand_signal_test_scopes ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.demand_signal_test_observations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.demand_signal_test_districts,marketplace.demand_signal_test_scopes,
  marketplace.demand_signal_test_observations FROM PUBLIC,anonymous,authenticated;

CREATE FUNCTION marketplace.list_ops_test_demand_signals()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE
  v_this_week date := date_trunc('week',statement_timestamp() AT TIME ZONE 'Asia/Kolkata')::date;
  v_actor uuid := auth.uid();
  v_signals jsonb;
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' OR
     NOT marketplace.has_platform_role('OPERATIONS_ADMIN') OR NOT EXISTS (
       SELECT 1 FROM marketplace.demand_signal_test_scopes s
       WHERE s.operator_id=v_actor AND s.valid_until>statement_timestamp()
     ) THEN
    RAISE EXCEPTION 'demand_signals_operations_scope_required' USING ERRCODE='42501';
  END IF;

  SELECT coalesce(jsonb_agg(jsonb_build_object('district', groups.label_hi,'reason',groups.reason,
     'band',CASE WHEN groups.households>=20 THEN '20+' WHEN groups.households>=10 THEN '10–19' ELSE '5–9' END)
     ORDER BY groups.code,groups.reason),'[]'::jsonb)
  INTO v_signals
  FROM (
    SELECT d.code,d.label_hi,o.reason,count(*) AS households
    FROM marketplace.demand_signal_test_observations o
    JOIN marketplace.demand_signal_test_districts d ON d.code=o.district_code
    JOIN marketplace.demand_signal_test_scopes s ON s.district_code=d.code AND s.operator_id=v_actor
    WHERE s.valid_until>statement_timestamp() AND o.week_start=v_this_week-7
    GROUP BY d.code,d.label_hi,o.reason
    HAVING count(*)>=5
  ) groups;

  RETURN jsonb_build_object('week_start',v_this_week-7,'week_end',v_this_week-1,'signals',v_signals);
END;
$$;

REVOKE ALL ON FUNCTION marketplace.list_ops_test_demand_signals() FROM PUBLIC,anonymous;
GRANT EXECUTE ON FUNCTION marketplace.list_ops_test_demand_signals() TO authenticated;
COMMIT;
