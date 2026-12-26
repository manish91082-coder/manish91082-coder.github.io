-- Read-only public availability rehearsal on disposable marketplace data.
BEGIN;
DO $$
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'pilot_pickup_requires_disposable_database' USING ERRCODE='42501';
  END IF;
END;
$$;

CREATE TABLE marketplace.pilot_pickup_scopes (
  pincode text NOT NULL CHECK (pincode ~ '^[1-9][0-9]{5}$'),
  journey text NOT NULL CHECK (journey IN ('CITY','VILLAGE')),
  city_handoff_id uuid REFERENCES marketplace.franchise_reviewed_listing_handoffs(id),
  village_offer_id uuid REFERENCES marketplace.gaon_saathi_checkout_offers(id),
  enabled boolean NOT NULL DEFAULT false,
  starts_at timestamptz NOT NULL CHECK (isfinite(starts_at)),
  ends_at timestamptz NOT NULL CHECK (isfinite(ends_at) AND ends_at>starts_at),
  reviewed_daily_limit integer NOT NULL CHECK (reviewed_daily_limit>0),
  PRIMARY KEY (pincode,journey),
  CHECK ((journey='CITY' AND city_handoff_id IS NOT NULL AND village_offer_id IS NULL)
      OR (journey='VILLAGE' AND village_offer_id IS NOT NULL AND city_handoff_id IS NULL))
);
ALTER TABLE marketplace.pilot_pickup_scopes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.pilot_pickup_scopes FROM PUBLIC,anonymous,authenticated;

CREATE FUNCTION marketplace.pilot_has_pickup_capacity(p_site uuid,p_at timestamptz,p_daily_limit integer)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,marketplace,pg_temp AS $$
  SELECT coalesce(sum(slot.capacity-slot.remaining_capacity),0)<p_daily_limit
    FROM marketplace.assisted_pickup_slots slot
   WHERE slot.pickup_location_id=p_site
     AND (slot.opens_at AT TIME ZONE 'Asia/Kolkata')::date=(p_at AT TIME ZONE 'Asia/Kolkata')::date;
$$;

CREATE FUNCTION marketplace.check_pilot_pickup_availability(p_pincode text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE
  v_scope marketplace.pilot_pickup_scopes;
  v_handoff marketplace.franchise_reviewed_listing_handoffs;
  v_now timestamptz := statement_timestamp();
  v_city boolean := false;
  v_village boolean := false;
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'pilot_pickup_requires_disposable_database' USING ERRCODE='42501';
  END IF;
  IF p_pincode IS NULL OR p_pincode !~ '^[1-9][0-9]{5}$' THEN
    RAISE EXCEPTION 'pilot_pickup_invalid_pincode' USING ERRCODE='22023';
  END IF;

  FOR v_scope IN SELECT * FROM marketplace.pilot_pickup_scopes
     WHERE pincode=p_pincode AND enabled AND starts_at<=v_now AND ends_at>v_now
  LOOP
    IF v_scope.journey='CITY' THEN
      BEGIN
        v_handoff := marketplace.current_franchise_reviewed_listing(v_scope.city_handoff_id);
      EXCEPTION WHEN object_not_in_prerequisite_state THEN
        CONTINUE;
      END;
      SELECT EXISTS (
        SELECT 1 FROM marketplace.assisted_pickup_slots slot
         WHERE slot.pickup_location_id=v_handoff.pickup_site_id AND slot.slot_status='OPEN'
           AND slot.opens_at<=v_now AND slot.closes_at>v_now AND marketplace.pickup_public_remaining(slot)>0
           AND (slot.opens_at AT TIME ZONE 'Asia/Kolkata')::date=(v_now AT TIME ZONE 'Asia/Kolkata')::date
           AND marketplace.pilot_has_pickup_capacity(slot.pickup_location_id,v_now,v_scope.reviewed_daily_limit)
           AND EXISTS (
             SELECT 1 FROM marketplace.franchise_sandbox_pickup_counter_assignments assignment
             JOIN marketplace.organisation_members member ON member.id=assignment.organisation_member_id
             JOIN marketplace.inventory_locations site ON site.id=slot.pickup_location_id
               AND site.organisation_id=member.organisation_id
             WHERE assignment.pickup_approval_id=v_handoff.pickup_approval_id AND assignment.revoked_at IS NULL
               AND member.membership_status='ACTIVE' AND member.member_role='PARTNER_OPERATOR'
           )
           AND marketplace.franchise_sandbox_pickup_quote(v_handoff.listing_id,v_handoff.pickup_approval_id,slot.id,1) IS NOT NULL
      ) INTO v_city;
    ELSE
      SELECT EXISTS (
        SELECT 1 FROM marketplace.active_gaon_saathi_request_approvals approval
        JOIN marketplace.gaon_saathi_checkout_offers offer ON offer.request_approval_id=approval.id
        JOIN marketplace.gaon_saathi_sandbox_checkout_fees fee ON fee.offer_id=offer.id AND fee.enabled
        JOIN marketplace.service_areas area ON area.id=approval.service_area_id
        JOIN marketplace.assisted_pickup_slots slot ON slot.pickup_location_id=approval.site_location_id
        WHERE offer.id=v_scope.village_offer_id AND approval.request_kind='supplies'
          AND slot.slot_status='OPEN' AND slot.opens_at<=v_now AND slot.closes_at>v_now AND marketplace.pickup_public_remaining(slot)>0
          AND (slot.opens_at AT TIME ZONE 'Asia/Kolkata')::date=(v_now AT TIME ZONE 'Asia/Kolkata')::date
          AND marketplace.pilot_has_pickup_capacity(slot.pickup_location_id,v_now,least(v_scope.reviewed_daily_limit,area.daily_capacity))
          AND EXISTS (
            SELECT 1 FROM marketplace.gaon_saathi_operator_site_assignments assignment
            JOIN marketplace.organisation_members member ON member.id=assignment.organisation_member_id
            WHERE assignment.site_location_id=approval.site_location_id AND assignment.revoked_at IS NULL
              AND member.organisation_id=approval.organisation_id AND member.membership_status='ACTIVE'
              AND member.member_role IN ('OWNER','ADMIN','PARTNER_OPERATOR')
          )
          AND marketplace.lock_gaon_saathi_listed_offer(approval.id,offer.id,1) IS NOT NULL
      ) INTO v_village;
    END IF;
  END LOOP;

  RETURN jsonb_build_object('pincode',p_pincode,'city_pickup',v_city,'village_supplies',v_village,'orders_open',false);
END;
$$;
REVOKE ALL ON FUNCTION marketplace.pilot_has_pickup_capacity(uuid,timestamptz,integer) FROM PUBLIC,anonymous,authenticated;
REVOKE ALL ON FUNCTION marketplace.check_pilot_pickup_availability(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION marketplace.check_pilot_pickup_availability(text) TO anonymous,authenticated;
COMMIT;
