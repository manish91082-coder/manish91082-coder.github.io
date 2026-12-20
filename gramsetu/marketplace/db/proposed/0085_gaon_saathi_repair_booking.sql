-- Book verified repair capacity only after consent to the exact written quote.
BEGIN;

CREATE TABLE marketplace.gaon_saathi_repair_slots (
  id uuid PRIMARY KEY,
  approval_id uuid NOT NULL REFERENCES marketplace.gaon_saathi_request_approvals(id),
  site_id uuid NOT NULL REFERENCES marketplace.inventory_locations(id),
  site_name text NOT NULL,
  opens_at timestamptz NOT NULL CHECK (isfinite(opens_at)),
  closes_at timestamptz NOT NULL CHECK (isfinite(closes_at)),
  capacity integer NOT NULL CHECK (capacity > 0),
  remaining integer NOT NULL CHECK (remaining BETWEEN 0 AND capacity),
  is_open boolean NOT NULL DEFAULT false,
  CHECK (opens_at < closes_at),
  CHECK ((opens_at AT TIME ZONE 'Asia/Kolkata')::date = (closes_at AT TIME ZONE 'Asia/Kolkata')::date),
  UNIQUE (approval_id,site_id,opens_at,closes_at)
);

CREATE FUNCTION marketplace.keep_gaon_saathi_repair_slot_terms()
RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,marketplace
AS $$
BEGIN
  IF TG_OP='INSERT' THEN
    SELECT location_name INTO STRICT NEW.site_name FROM marketplace.inventory_locations WHERE id=NEW.site_id;
    RETURN NEW;
  END IF;
  IF (NEW.id,NEW.approval_id,NEW.site_id,NEW.site_name,NEW.opens_at,NEW.closes_at)
       IS DISTINCT FROM (OLD.id,OLD.approval_id,OLD.site_id,OLD.site_name,OLD.opens_at,OLD.closes_at) THEN
    RAISE EXCEPTION 'gaon_saathi_repair_slot_terms_are_immutable' USING ERRCODE='55000';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER gaon_saathi_repair_slot_terms_are_immutable
BEFORE INSERT OR UPDATE ON marketplace.gaon_saathi_repair_slots
FOR EACH ROW EXECUTE FUNCTION marketplace.keep_gaon_saathi_repair_slot_terms();

CREATE TRIGGER gaon_saathi_repair_slots_keep_issued_references
BEFORE DELETE OR TRUNCATE ON marketplace.gaon_saathi_repair_slots
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();

CREATE TABLE marketplace.gaon_saathi_repair_bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL UNIQUE REFERENCES marketplace.gaon_saathi_assisted_drafts(id),
  quote_id uuid NOT NULL UNIQUE REFERENCES marketplace.gaon_saathi_repair_quote_acceptances(quote_id),
  slot_id uuid NOT NULL REFERENCES marketplace.gaon_saathi_repair_slots(id),
  site_name text NOT NULL,
  opens_at timestamptz NOT NULL,
  closes_at timestamptz NOT NULL,
  booked_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

ALTER TABLE marketplace.gaon_saathi_repair_slots ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.gaon_saathi_repair_bookings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.gaon_saathi_repair_slots,marketplace.gaon_saathi_repair_bookings
  FROM PUBLIC,anonymous,authenticated;

CREATE TRIGGER gaon_saathi_repair_bookings_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.gaon_saathi_repair_bookings
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();

CREATE FUNCTION marketplace.require_unbooked_gaon_saathi_repair()
RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,marketplace
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM marketplace.gaon_saathi_repair_bookings WHERE request_id=NEW.request_id) THEN
    RAISE EXCEPTION 'gaon_saathi_repair_already_booked' USING ERRCODE='55000';
  END IF;
  RETURN NEW;
END;
$$;

-- Quote issuance already serializes with booking on the parent draft.
CREATE TRIGGER gaon_saathi_repair_booked_terms_are_final
BEFORE INSERT ON marketplace.gaon_saathi_repair_quotes
FOR EACH ROW EXECUTE FUNCTION marketplace.require_unbooked_gaon_saathi_repair();

CREATE FUNCTION marketplace.read_my_gaon_saathi_repair_booking(p_request_id uuid,p_quote_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
DECLARE
  v_request marketplace.gaon_saathi_assisted_drafts;
  v_booking jsonb;
  v_slots jsonb;
  v_quote jsonb;
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'gaon_saathi_sandbox_only' USING ERRCODE='42501';
  END IF;
  SELECT * INTO v_request FROM marketplace.gaon_saathi_assisted_drafts
   WHERE id=p_request_id AND request_kind='quote' AND customer_user_id=auth.uid();
  IF NOT FOUND THEN
    RAISE EXCEPTION 'gaon_saathi_repair_unavailable' USING ERRCODE='42501';
  END IF;
  SELECT jsonb_build_object('id',booking.id,'quote_id',booking.quote_id,'slot_id',booking.slot_id,'site',booking.site_name,
    'opens_at',booking.opens_at,'closes_at',booking.closes_at,'total_minor',quote.total_minor)
    INTO v_booking FROM marketplace.gaon_saathi_repair_bookings booking
    JOIN marketplace.gaon_saathi_repair_quotes quote ON quote.id=booking.quote_id
   WHERE booking.request_id=p_request_id;
  v_quote := marketplace.read_my_gaon_saathi_repair_quote(p_request_id)->'quote';
  IF v_booking IS NULL AND (v_quote->>'id')::uuid=p_quote_id AND (v_quote->>'accepted')::boolean
      AND (v_quote->>'valid_through')::date >= (statement_timestamp() AT TIME ZONE 'Asia/Kolkata')::date
      AND EXISTS (SELECT 1 FROM marketplace.consent_records WHERE id=v_request.consent_record_id
        AND user_id=v_request.customer_user_id AND purpose='GAON_SAATHI_DRAFT_REVIEW' AND consent_state='GRANTED')
      AND EXISTS (SELECT 1 FROM marketplace.eligible_gaon_saathi_request_sites(v_request.lgd_district_code,
        v_request.request_kind,v_request.item_code,v_request.operator_user_id) eligible
        WHERE eligible.approval_id=v_request.approval_id AND eligible.site_location_id=v_request.prepared_site_id
          AND eligible.policy_version=v_request.site_policy_version) THEN
    SELECT jsonb_agg(jsonb_build_object('id',id,'site',site,'opens_at',opens_at,'closes_at',closes_at)
                     ORDER BY opens_at,id) INTO v_slots
      FROM (SELECT slot.id,slot.site_name AS site,slot.opens_at,slot.closes_at
        FROM marketplace.gaon_saathi_repair_slots slot
       WHERE slot.approval_id=v_request.approval_id AND slot.site_id=v_request.prepared_site_id
         AND slot.is_open AND slot.remaining>0 AND slot.opens_at>statement_timestamp()
         AND (slot.opens_at AT TIME ZONE 'Asia/Kolkata')::date=(v_quote->>'service_on')::date
       ORDER BY slot.opens_at,slot.id LIMIT 12) options;
  END IF;
  RETURN jsonb_build_object('booking',v_booking,'slots',COALESCE(v_slots,'[]'::jsonb));
END;
$$;

CREATE FUNCTION marketplace.book_my_gaon_saathi_repair(
  p_request_id uuid,p_quote_id uuid,p_slot_id uuid,p_reviewed_total_minor integer,p_confirmed boolean
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
DECLARE
  v_request marketplace.gaon_saathi_assisted_drafts;
  v_quote marketplace.gaon_saathi_repair_quotes;
  v_booking marketplace.gaon_saathi_repair_bookings;
  v_slot marketplace.gaon_saathi_repair_slots;
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'gaon_saathi_sandbox_only' USING ERRCODE='42501';
  END IF;
  SELECT * INTO v_request FROM marketplace.gaon_saathi_assisted_drafts
   WHERE id=p_request_id AND request_kind='quote' AND customer_user_id=auth.uid() FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'gaon_saathi_repair_unavailable' USING ERRCODE='42501';
  END IF;
  SELECT * INTO v_quote FROM marketplace.gaon_saathi_repair_quotes
   WHERE id=p_quote_id AND request_id=p_request_id;
  IF NOT FOUND OR p_slot_id IS NULL OR p_confirmed IS DISTINCT FROM true
      OR p_reviewed_total_minor IS DISTINCT FROM v_quote.total_minor THEN
    RAISE EXCEPTION 'gaon_saathi_repair_booking_confirmation_required' USING ERRCODE='22023';
  END IF;
  SELECT * INTO v_booking FROM marketplace.gaon_saathi_repair_bookings WHERE request_id=p_request_id;
  IF FOUND THEN
    IF v_booking.quote_id=p_quote_id AND v_booking.slot_id=p_slot_id THEN RETURN v_booking.id; END IF;
    RAISE EXCEPTION 'gaon_saathi_repair_already_booked' USING ERRCODE='55000';
  END IF;
  PERFORM marketplace.require_gaon_saathi_repair_context(v_request);
  IF NOT EXISTS (SELECT 1 FROM marketplace.gaon_saathi_repair_quote_acceptances
      WHERE quote_id=p_quote_id AND buyer_user_id=v_request.customer_user_id)
      OR v_quote.valid_through<(clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::date
      OR EXISTS (SELECT 1 FROM marketplace.gaon_saathi_repair_quotes newer
        WHERE newer.request_id=p_request_id AND newer.revision>v_quote.revision) THEN
    RAISE EXCEPTION 'gaon_saathi_repair_quote_changed' USING ERRCODE='55000';
  END IF;
  UPDATE marketplace.gaon_saathi_repair_slots SET remaining=remaining-1
   WHERE id=p_slot_id AND approval_id=v_request.approval_id AND site_id=v_request.prepared_site_id
     AND is_open AND remaining>0 AND opens_at>clock_timestamp()
     AND (opens_at AT TIME ZONE 'Asia/Kolkata')::date=v_quote.service_on
     AND v_quote.valid_through>=(clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::date
   RETURNING * INTO v_slot;
  IF NOT FOUND OR v_slot.opens_at<=clock_timestamp()
      OR v_quote.valid_through<(clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::date THEN
    RAISE EXCEPTION 'gaon_saathi_repair_slot_unavailable' USING ERRCODE='55000';
  END IF;
  INSERT INTO marketplace.gaon_saathi_repair_bookings (request_id,quote_id,slot_id,site_name,opens_at,closes_at)
    VALUES (p_request_id,p_quote_id,p_slot_id,v_slot.site_name,v_slot.opens_at,v_slot.closes_at)
    RETURNING * INTO v_booking;
  RETURN v_booking.id;
END;
$$;

REVOKE ALL ON FUNCTION marketplace.keep_gaon_saathi_repair_slot_terms(),
  marketplace.require_unbooked_gaon_saathi_repair(),
  marketplace.read_my_gaon_saathi_repair_booking(uuid,uuid),
  marketplace.book_my_gaon_saathi_repair(uuid,uuid,uuid,integer,boolean) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.read_my_gaon_saathi_repair_booking(uuid,uuid),
  marketplace.book_my_gaon_saathi_repair(uuid,uuid,uuid,integer,boolean) TO authenticated;

COMMIT;
