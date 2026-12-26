-- Shared capacity for disposable Gaon Saathi centre visits. No separate sale or payment.
BEGIN;
DO $$
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'walkin_capacity_requires_disposable_database' USING ERRCODE='42501';
  END IF;
END;
$$;

CREATE TABLE marketplace.gaon_test_walkin_policies (
  slot_id uuid PRIMARY KEY REFERENCES marketplace.assisted_pickup_slots(id),
  protected_places integer NOT NULL CHECK (protected_places>0),
  release_at timestamptz NOT NULL CHECK (isfinite(release_at))
);

CREATE TABLE marketplace.gaon_test_walkin_visits (
  request_id uuid PRIMARY KEY,
  slot_id uuid NOT NULL REFERENCES marketplace.gaon_test_walkin_policies(slot_id),
  operator_id uuid NOT NULL REFERENCES neon_auth."user"(id),
  confirmed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

ALTER TABLE marketplace.gaon_test_walkin_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.gaon_test_walkin_visits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.gaon_test_walkin_policies,marketplace.gaon_test_walkin_visits FROM PUBLIC,anonymous,authenticated;
CREATE INDEX gaon_test_walkin_visits_by_slot ON marketplace.gaon_test_walkin_visits(slot_id);

CREATE TRIGGER gaon_test_walkin_policies_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.gaon_test_walkin_policies
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();
CREATE TRIGGER gaon_test_walkin_visits_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.gaon_test_walkin_visits
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();

CREATE FUNCTION marketplace.check_gaon_test_walkin_policy()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE
  v_slot marketplace.assisted_pickup_slots;
BEGIN
  SELECT * INTO STRICT v_slot FROM marketplace.assisted_pickup_slots WHERE id=NEW.slot_id FOR UPDATE;
  IF NEW.protected_places>v_slot.remaining_capacity OR NEW.release_at>=v_slot.closes_at THEN
    RAISE EXCEPTION 'walkin_policy_exceeds_open_slot_capacity' USING ERRCODE='22023';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER check_gaon_test_walkin_policy BEFORE INSERT ON marketplace.gaon_test_walkin_policies
FOR EACH ROW EXECUTE FUNCTION marketplace.check_gaon_test_walkin_policy();

CREATE FUNCTION marketplace.gaon_test_walkin_protected_remaining(p_slot_id uuid,p_at timestamptz)
RETURNS integer LANGUAGE sql STABLE SET search_path=pg_catalog,marketplace,pg_temp AS $$
  SELECT coalesce((SELECT greatest(0,policy.protected_places-(
      SELECT count(*) FROM marketplace.gaon_test_walkin_visits visits WHERE visits.slot_id=policy.slot_id
    ))::integer FROM marketplace.gaon_test_walkin_policies policy WHERE policy.slot_id=p_slot_id AND p_at<policy.release_at),0);
$$;

CREATE OR REPLACE FUNCTION marketplace.pickup_public_remaining(p_slot marketplace.assisted_pickup_slots)
RETURNS integer LANGUAGE sql STABLE SET search_path=pg_catalog,marketplace AS $$
  SELECT greatest(0,p_slot.remaining_capacity-marketplace.gaon_test_walkin_protected_remaining(p_slot.id,clock_timestamp()));
$$;

CREATE FUNCTION marketplace.preserve_gaon_test_walkin_capacity()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
BEGIN
  IF NEW.remaining_capacity<OLD.remaining_capacity AND
     NEW.remaining_capacity<marketplace.gaon_test_walkin_protected_remaining(NEW.id,clock_timestamp()) THEN
    RAISE EXCEPTION 'walkin_capacity_protected_until_release' USING ERRCODE='55000';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER preserve_gaon_test_walkin_capacity BEFORE UPDATE OF remaining_capacity ON marketplace.assisted_pickup_slots
FOR EACH ROW EXECUTE FUNCTION marketplace.preserve_gaon_test_walkin_capacity();

CREATE FUNCTION marketplace.gaon_test_walkin_operator(p_location_id uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,marketplace,pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM marketplace.gaon_saathi_operator_site_assignments scope
    JOIN marketplace.organisation_members member ON member.id=scope.organisation_member_id
    JOIN marketplace.inventory_locations site ON site.id=scope.site_location_id AND site.organisation_id=member.organisation_id
    JOIN marketplace.organisations org ON org.id=site.organisation_id
    WHERE site.id=p_location_id AND site.location_status='ACTIVE' AND org.organisation_status IN ('ACTIVE','VERIFIED')
      AND scope.revoked_at IS NULL AND member.user_id=auth.uid() AND member.membership_status='ACTIVE'
      AND member.member_role='PARTNER_OPERATOR'
  );
$$;

CREATE FUNCTION marketplace.list_my_gaon_test_walkin_slots()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE
  v_now timestamptz := statement_timestamp();
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' OR NOT EXISTS (
    SELECT 1 FROM marketplace.gaon_saathi_operator_site_assignments scope
    JOIN marketplace.organisation_members member ON member.id=scope.organisation_member_id
    WHERE member.user_id=auth.uid() AND marketplace.gaon_test_walkin_operator(scope.site_location_id)
  ) THEN RAISE EXCEPTION 'walkin_operator_scope_required' USING ERRCODE='42501'; END IF;
  RETURN (SELECT coalesce(jsonb_agg(entry ORDER BY entry->>'opens_at',entry->>'slot_id'),'[]'::jsonb) FROM (
    SELECT jsonb_build_object('slot_id',slot.id,'site',site.location_name,'opens_at',slot.opens_at,'closes_at',slot.closes_at,
      'release_at',policy.release_at,'remaining',slot.remaining_capacity,
      'walkin_remaining',snapshot.protected_remaining,
      'public_remaining',slot.remaining_capacity-snapshot.protected_remaining) AS entry
    FROM marketplace.gaon_test_walkin_policies policy
    JOIN marketplace.assisted_pickup_slots slot ON slot.id=policy.slot_id
    JOIN marketplace.inventory_locations site ON site.id=slot.pickup_location_id
    CROSS JOIN LATERAL (SELECT marketplace.gaon_test_walkin_protected_remaining(slot.id,v_now) AS protected_remaining) snapshot
    WHERE slot.slot_status='OPEN' AND slot.closes_at>v_now AND marketplace.gaon_test_walkin_operator(site.id)
    ORDER BY slot.opens_at,slot.id LIMIT 20
  ) sample);
END;
$$;

CREATE FUNCTION marketplace.confirm_my_gaon_test_walkin_visit(p_slot_id uuid,p_request_id uuid,p_customer_confirmed boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE
  v_slot marketplace.assisted_pickup_slots;
  v_visit marketplace.gaon_test_walkin_visits;
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' OR p_request_id IS NULL OR p_customer_confirmed IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'walkin_confirmation_required' USING ERRCODE='22023';
  END IF;
  SELECT slot.* INTO v_slot FROM marketplace.assisted_pickup_slots slot
    JOIN marketplace.gaon_test_walkin_policies policy ON policy.slot_id=slot.id WHERE slot.id=p_slot_id FOR UPDATE OF slot;
  IF NOT FOUND OR NOT marketplace.gaon_test_walkin_operator(v_slot.pickup_location_id) THEN
    RAISE EXCEPTION 'walkin_operator_scope_required' USING ERRCODE='42501';
  END IF;
  SELECT * INTO v_visit FROM marketplace.gaon_test_walkin_visits WHERE request_id=p_request_id;
  IF FOUND THEN
    IF v_visit.slot_id IS DISTINCT FROM p_slot_id OR v_visit.operator_id IS DISTINCT FROM auth.uid() THEN
      RAISE EXCEPTION 'walkin_conflicting_replay' USING ERRCODE='22023';
    END IF;
    RETURN v_visit.request_id;
  END IF;
  IF v_slot.slot_status<>'OPEN' OR v_slot.closes_at<=clock_timestamp() OR v_slot.remaining_capacity<=0 OR
     marketplace.gaon_test_walkin_protected_remaining(p_slot_id,clock_timestamp())<=0 THEN
    RAISE EXCEPTION 'walkin_protected_place_unavailable' USING ERRCODE='55000';
  END IF;
  INSERT INTO marketplace.gaon_test_walkin_visits(request_id,slot_id,operator_id) VALUES (p_request_id,p_slot_id,auth.uid());
  UPDATE marketplace.assisted_pickup_slots SET remaining_capacity=remaining_capacity-1 WHERE id=p_slot_id;
  RETURN p_request_id;
END;
$$;

REVOKE ALL ON FUNCTION marketplace.check_gaon_test_walkin_policy(),marketplace.gaon_test_walkin_protected_remaining(uuid,timestamptz),
  marketplace.pickup_public_remaining(marketplace.assisted_pickup_slots),marketplace.preserve_gaon_test_walkin_capacity(),
  marketplace.gaon_test_walkin_operator(uuid),marketplace.list_my_gaon_test_walkin_slots(),
  marketplace.confirm_my_gaon_test_walkin_visit(uuid,uuid,boolean) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.list_my_gaon_test_walkin_slots(),
  marketplace.confirm_my_gaon_test_walkin_visit(uuid,uuid,boolean) TO authenticated;
COMMIT;
