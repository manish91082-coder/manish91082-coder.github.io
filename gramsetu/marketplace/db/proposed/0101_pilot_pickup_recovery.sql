-- Operations-only pause and recovery rehearsal for one previously enabled disposable pilot scope.
BEGIN;
DO $$
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'pilot_recovery_requires_disposable_database' USING ERRCODE='42501';
  END IF;
END;
$$;

CREATE TABLE marketplace.pilot_pickup_incidents (
  id uuid PRIMARY KEY,
  pincode text NOT NULL,
  journey text NOT NULL,
  paused_scope jsonb NOT NULL,
  incident_reference text NOT NULL CHECK (length(incident_reference) BETWEEN 1 AND 240 AND incident_reference ~ '[^[:space:]]'),
  legal_hold boolean NOT NULL,
  paused_by uuid NOT NULL REFERENCES neon_auth."user"(id),
  paused_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (pincode,journey) REFERENCES marketplace.pilot_pickup_scopes(pincode,journey)
);

CREATE TABLE marketplace.pilot_pickup_recoveries (
  incident_id uuid PRIMARY KEY REFERENCES marketplace.pilot_pickup_incidents(id),
  tested_commit text NOT NULL CHECK (tested_commit ~ '^[0-9a-f]{40}$'),
  evidence jsonb NOT NULL,
  restored_by uuid NOT NULL REFERENCES neon_auth."user"(id),
  restored_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

ALTER TABLE marketplace.pilot_pickup_incidents ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.pilot_pickup_recoveries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.pilot_pickup_incidents,marketplace.pilot_pickup_recoveries FROM PUBLIC,anonymous,authenticated;
CREATE TRIGGER pilot_pickup_incidents_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.pilot_pickup_incidents
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();
CREATE TRIGGER pilot_pickup_recoveries_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.pilot_pickup_recoveries
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();

CREATE FUNCTION marketplace.require_pilot_pickup_recovery_operator()
RETURNS void LANGUAGE plpgsql STABLE SET search_path=pg_catalog,marketplace,pg_temp AS $$
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' OR
     NOT marketplace.has_platform_role('OPERATIONS_ADMIN') THEN
    RAISE EXCEPTION 'pilot_recovery_operations_required' USING ERRCODE='42501';
  END IF;
END;
$$;

CREATE FUNCTION marketplace.pause_pilot_pickup_scope(
  p_incident_id uuid,p_pincode text,p_journey text,p_incident_reference text,p_legal_hold boolean
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp SET TimeZone='UTC' AS $$
DECLARE
  v_scope marketplace.pilot_pickup_scopes;
  v_incident marketplace.pilot_pickup_incidents;
BEGIN
  PERFORM marketplace.require_pilot_pickup_recovery_operator();
  IF p_incident_id IS NULL OR p_legal_hold IS NULL OR
     coalesce(length(p_incident_reference),0) NOT BETWEEN 1 AND 240 OR p_incident_reference !~ '[^[:space:]]' THEN
    RAISE EXCEPTION 'pilot_pause_incident_required' USING ERRCODE='22023';
  END IF;

  SELECT * INTO v_scope FROM marketplace.pilot_pickup_scopes WHERE pincode=p_pincode AND journey=p_journey FOR UPDATE;
  SELECT * INTO v_incident FROM marketplace.pilot_pickup_incidents WHERE id=p_incident_id;
  IF FOUND THEN
    IF (v_incident.pincode,v_incident.journey,v_incident.incident_reference,v_incident.legal_hold,v_incident.paused_by)
       IS DISTINCT FROM (p_pincode,p_journey,p_incident_reference,p_legal_hold,auth.uid()) THEN
      RAISE EXCEPTION 'pilot_pause_conflicting_replay' USING ERRCODE='22023';
    END IF;
    RETURN p_incident_id;
  END IF;
  IF v_scope.enabled IS DISTINCT FROM true OR EXISTS (
    SELECT 1 FROM marketplace.pilot_pickup_incidents incident
    WHERE incident.pincode=p_pincode AND incident.journey=p_journey
      AND NOT EXISTS (SELECT 1 FROM marketplace.pilot_pickup_recoveries recovered WHERE recovered.incident_id=incident.id)
  ) THEN
    RAISE EXCEPTION 'pilot_pause_scope_unavailable' USING ERRCODE='55000';
  END IF;

  INSERT INTO marketplace.pilot_pickup_incidents(id,pincode,journey,paused_scope,incident_reference,legal_hold,paused_by)
  VALUES (p_incident_id,p_pincode,p_journey,to_jsonb(v_scope)-'enabled',p_incident_reference,p_legal_hold,auth.uid());
  UPDATE marketplace.pilot_pickup_scopes SET enabled=false WHERE pincode=p_pincode AND journey=p_journey;
  RETURN p_incident_id;
END;
$$;

CREATE FUNCTION marketplace.restore_pilot_pickup_scope(
  p_incident_id uuid,p_recovery_commit text,p_tested_commit text,p_evidence jsonb,p_confirmed boolean
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp SET TimeZone='UTC' AS $$
DECLARE
  v_scope marketplace.pilot_pickup_scopes;
  v_incident marketplace.pilot_pickup_incidents;
  v_recovery marketplace.pilot_pickup_recoveries;
  v_now timestamptz;
  v_required constant text[] := ARRAY['root_fix','ledger','open_orders','refunds','retest','written_approval'];
BEGIN
  PERFORM marketplace.require_pilot_pickup_recovery_operator();
  IF p_confirmed IS DISTINCT FROM true OR p_recovery_commit IS NULL OR p_recovery_commit !~ '^[0-9a-f]{40}$' OR
     p_tested_commit IS DISTINCT FROM p_recovery_commit OR jsonb_typeof(p_evidence) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'pilot_recovery_review_required' USING ERRCODE='22023';
  END IF;
  IF NOT (p_evidence ?& v_required) OR (p_evidence-v_required)<>'{}'::jsonb OR EXISTS (
    SELECT 1 FROM jsonb_each(p_evidence) item
    WHERE jsonb_typeof(item.value)<>'string' OR length(item.value #>> '{}') NOT BETWEEN 1 AND 240
      OR (item.value #>> '{}') !~ '[^[:space:]]'
  ) THEN
    RAISE EXCEPTION 'pilot_recovery_evidence_required' USING ERRCODE='22023';
  END IF;

  SELECT * INTO v_incident FROM marketplace.pilot_pickup_incidents WHERE id=p_incident_id;
  IF NOT FOUND OR v_incident.legal_hold THEN
    RAISE EXCEPTION 'pilot_recovery_incident_blocked' USING ERRCODE='55000';
  END IF;
  SELECT * INTO STRICT v_scope FROM marketplace.pilot_pickup_scopes
    WHERE pincode=v_incident.pincode AND journey=v_incident.journey FOR UPDATE;
  SELECT * INTO v_recovery FROM marketplace.pilot_pickup_recoveries WHERE incident_id=p_incident_id;
  IF FOUND THEN
    IF (v_recovery.tested_commit,v_recovery.evidence,v_recovery.restored_by)
       IS DISTINCT FROM (p_tested_commit,p_evidence,auth.uid()) THEN
      RAISE EXCEPTION 'pilot_recovery_conflicting_replay' USING ERRCODE='22023';
    END IF;
    RETURN p_incident_id;
  END IF;
  -- Check the window after acquiring the scope lock, which may outlast the review window.
  v_now := clock_timestamp();
  IF v_scope.enabled OR (to_jsonb(v_scope)-'enabled') IS DISTINCT FROM v_incident.paused_scope OR
     v_scope.starts_at>v_now OR v_scope.ends_at<=v_now THEN
    RAISE EXCEPTION 'pilot_recovery_scope_changed' USING ERRCODE='55000';
  END IF;

  INSERT INTO marketplace.pilot_pickup_recoveries(incident_id,tested_commit,evidence,restored_by)
  VALUES (p_incident_id,p_tested_commit,p_evidence,auth.uid());
  UPDATE marketplace.pilot_pickup_scopes SET enabled=true WHERE pincode=v_incident.pincode AND journey=v_incident.journey;
  RETURN p_incident_id;
END;
$$;

REVOKE ALL ON FUNCTION marketplace.require_pilot_pickup_recovery_operator(),
  marketplace.pause_pilot_pickup_scope(uuid,text,text,text,boolean),marketplace.restore_pilot_pickup_scope(uuid,text,text,jsonb,boolean)
  FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.pause_pilot_pickup_scope(uuid,text,text,text,boolean),
  marketplace.restore_pilot_pickup_scope(uuid,text,text,jsonb,boolean) TO authenticated;
COMMIT;
