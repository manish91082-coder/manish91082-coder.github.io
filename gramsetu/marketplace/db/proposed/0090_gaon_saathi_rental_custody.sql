-- Disposable rental offer, one identified equipment unit and independent custody checks.
BEGIN;

CREATE TABLE marketplace.gaon_saathi_rental_units (
  id uuid PRIMARY KEY,
  approval_id uuid NOT NULL REFERENCES marketplace.gaon_saathi_request_approvals(id),
  site_id uuid NOT NULL REFERENCES marketplace.inventory_locations(id),
  asset_label text NOT NULL CHECK (asset_label ~ '[^[:space:]]' AND length(asset_label)<=80),
  included_parts text NOT NULL CHECK (included_parts ~ '[^[:space:]]' AND length(included_parts)<=160),
  rated_load_kg integer CHECK (rated_load_kg>0),
  available boolean NOT NULL DEFAULT false,
  booking_version bigint NOT NULL DEFAULT 0,
  UNIQUE (site_id,asset_label)
);

CREATE TABLE marketplace.gaon_saathi_rental_terms (
  id uuid PRIMARY KEY,
  request_id uuid NOT NULL REFERENCES marketplace.gaon_saathi_assisted_drafts(id),
  revision integer NOT NULL CHECK (revision>0),
  unit_id uuid NOT NULL REFERENCES marketplace.gaon_saathi_rental_units(id),
  site_label text NOT NULL,
  asset_label text NOT NULL,
  included_parts text NOT NULL,
  rated_load_kg integer CHECK (rated_load_kg>0),
  starts_at timestamptz NOT NULL CHECK (isfinite(starts_at)),
  due_at timestamptz NOT NULL CHECK (isfinite(due_at) AND due_at>starts_at),
  rental_minor integer NOT NULL CHECK (rental_minor>0),
  deposit_minor integer NOT NULL CHECK (deposit_minor>=0),
  UNIQUE (request_id,revision)
);

CREATE TABLE marketplace.gaon_saathi_rental_bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL UNIQUE REFERENCES marketplace.gaon_saathi_assisted_drafts(id),
  term_id uuid NOT NULL UNIQUE REFERENCES marketplace.gaon_saathi_rental_terms(id),
  booked_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE TABLE marketplace.gaon_saathi_rental_inspections (
  booking_id uuid NOT NULL REFERENCES marketplace.gaon_saathi_rental_bookings(id),
  phase text NOT NULL CHECK (phase IN ('HANDOVER','RETURN')),
  is_buyer boolean NOT NULL,
  actor_user_id uuid NOT NULL REFERENCES neon_auth."user"(id),
  confirmed boolean NOT NULL,
  condition_note text NOT NULL CHECK (condition_note ~ '[^[:space:]]' AND length(condition_note)<=240),
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (booking_id,phase,is_buyer)
);

ALTER TABLE marketplace.gaon_saathi_rental_units ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.gaon_saathi_rental_terms ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.gaon_saathi_rental_bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.gaon_saathi_rental_inspections ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.gaon_saathi_rental_units,marketplace.gaon_saathi_rental_terms,
  marketplace.gaon_saathi_rental_bookings,marketplace.gaon_saathi_rental_inspections FROM PUBLIC,anonymous,authenticated;

CREATE TRIGGER gaon_saathi_rental_terms_append_only BEFORE UPDATE OR DELETE OR TRUNCATE
ON marketplace.gaon_saathi_rental_terms FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();
CREATE TRIGGER gaon_saathi_rental_bookings_append_only BEFORE UPDATE OR DELETE OR TRUNCATE
ON marketplace.gaon_saathi_rental_bookings FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();
CREATE TRIGGER gaon_saathi_rental_inspections_append_only BEFORE UPDATE OR DELETE OR TRUNCATE
ON marketplace.gaon_saathi_rental_inspections FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();

CREATE TABLE marketplace.gaon_saathi_rental_failures (
  booking_id uuid PRIMARY KEY REFERENCES marketplace.gaon_saathi_rental_bookings(id),
  reason text NOT NULL CHECK (reason ~ '[^[:space:]]' AND length(reason)<=240),
  replacement_unit_id uuid REFERENCES marketplace.gaon_saathi_rental_units(id),
  replacement_asset text,
  reported_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK ((replacement_unit_id IS NULL)=(replacement_asset IS NULL))
);

CREATE TABLE marketplace.gaon_saathi_rental_failure_choices (
  booking_id uuid PRIMARY KEY REFERENCES marketplace.gaon_saathi_rental_failures(booking_id),
  choice text NOT NULL CHECK (choice IN ('REPLACED','CANCELLED')),
  buyer_id uuid NOT NULL REFERENCES neon_auth."user"(id),
  selected_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE TABLE marketplace.gaon_saathi_rental_custody_reviews (
  booking_id uuid PRIMARY KEY REFERENCES marketplace.gaon_saathi_rental_bookings(id),
  approved_by uuid NOT NULL REFERENCES neon_auth."user"(id),
  phase text NOT NULL CHECK (phase IN ('HANDOVER','RETURN')),
  review_reason text NOT NULL CHECK (review_reason='DISPUTED' OR
    (review_reason='OVERDUE_HANDOVER' AND phase='HANDOVER')),
  evidence_reference text NOT NULL CHECK (evidence_reference ~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,95}$'),
  reviewed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

ALTER TABLE marketplace.gaon_saathi_rental_failures ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.gaon_saathi_rental_failure_choices ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.gaon_saathi_rental_custody_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.gaon_saathi_rental_failures,marketplace.gaon_saathi_rental_failure_choices,
  marketplace.gaon_saathi_rental_custody_reviews FROM PUBLIC,anonymous,authenticated;
CREATE TRIGGER gaon_saathi_rental_failures_append_only BEFORE UPDATE OR DELETE OR TRUNCATE
ON marketplace.gaon_saathi_rental_failures FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();
CREATE TRIGGER gaon_saathi_rental_failure_choices_append_only BEFORE UPDATE OR DELETE OR TRUNCATE
ON marketplace.gaon_saathi_rental_failure_choices FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();
CREATE TRIGGER gaon_saathi_rental_custody_reviews_append_only BEFORE UPDATE OR DELETE OR TRUNCATE
ON marketplace.gaon_saathi_rental_custody_reviews FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();

-- Read one effective allocation while keeping the original booking and quoted terms immutable.
CREATE VIEW marketplace.gaon_saathi_rental_allocations AS
SELECT booking.id AS booking_id,booking.request_id,
       CASE WHEN decision.choice='REPLACED' THEN GREATEST(terms.starts_at,decision.selected_at)
         ELSE terms.starts_at END AS starts_at,
       terms.due_at,terms.included_parts,terms.rated_load_kg,
       CASE WHEN decision.choice='REPLACED' THEN failure.replacement_unit_id ELSE terms.unit_id END AS unit_id,
       CASE WHEN decision.choice='REPLACED' THEN failure.replacement_asset ELSE terms.asset_label END AS asset_label,
       (failure.booking_id IS NOT NULL AND decision.booking_id IS NULL) AS failure_pending
  FROM marketplace.gaon_saathi_rental_bookings booking
  JOIN marketplace.gaon_saathi_rental_terms terms ON terms.id=booking.term_id
  LEFT JOIN marketplace.gaon_saathi_rental_failures failure ON failure.booking_id=booking.id
  LEFT JOIN marketplace.gaon_saathi_rental_failure_choices decision ON decision.booking_id=booking.id
  LEFT JOIN marketplace.gaon_saathi_rental_custody_reviews review ON review.booking_id=booking.id
 WHERE decision.choice IS DISTINCT FROM 'CANCELLED' AND review.phase IS DISTINCT FROM 'HANDOVER';
REVOKE ALL ON marketplace.gaon_saathi_rental_allocations FROM PUBLIC,anonymous,authenticated;

CREATE FUNCTION marketplace.offer_gaon_saathi_rental(
  p_request_id uuid,p_term_id uuid,p_unit_id uuid,p_starts_at timestamptz,p_due_at timestamptz,
  p_rental_minor integer,p_deposit_minor integer
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
DECLARE
  v_request marketplace.gaon_saathi_assisted_drafts;
  v_unit marketplace.gaon_saathi_rental_units;
  v_terms marketplace.gaon_saathi_rental_terms;
  v_site text;
  v_revision integer;
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'gaon_saathi_sandbox_only' USING ERRCODE='42501';
  END IF;
  SELECT * INTO v_request FROM marketplace.gaon_saathi_assisted_drafts
   WHERE id=p_request_id AND request_kind='rent' AND operator_user_id=auth.uid() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'gaon_saathi_rental_unavailable' USING ERRCODE='42501'; END IF;
  PERFORM marketplace.require_gaon_saathi_repair_context(v_request);
  SELECT * INTO v_terms FROM marketplace.gaon_saathi_rental_terms WHERE id=p_term_id;
  IF FOUND THEN
    IF (v_terms.request_id,v_terms.unit_id,v_terms.starts_at,v_terms.due_at,v_terms.rental_minor,v_terms.deposit_minor)
      IS DISTINCT FROM (p_request_id,p_unit_id,p_starts_at,p_due_at,p_rental_minor,p_deposit_minor) THEN
      RAISE EXCEPTION 'gaon_saathi_rental_conflicting_terms' USING ERRCODE='22023';
    END IF;
    RETURN v_terms.id;
  END IF;
  IF p_term_id IS NULL OR p_starts_at IS NULL OR p_due_at IS NULL OR NOT isfinite(p_starts_at)
    OR NOT isfinite(p_due_at) OR p_starts_at<=clock_timestamp() OR p_due_at<=p_starts_at
    OR p_rental_minor IS NULL OR p_rental_minor<=0 OR p_deposit_minor IS NULL OR p_deposit_minor<0 THEN
    RAISE EXCEPTION 'gaon_saathi_rental_invalid_terms' USING ERRCODE='22023';
  END IF;
  IF EXISTS (SELECT 1 FROM marketplace.gaon_saathi_rental_bookings WHERE request_id=p_request_id) THEN
    RAISE EXCEPTION 'gaon_saathi_rental_already_booked' USING ERRCODE='55000';
  END IF;
  SELECT * INTO v_unit FROM marketplace.gaon_saathi_rental_units
   WHERE id=p_unit_id AND approval_id=v_request.approval_id AND site_id=v_request.prepared_site_id AND available FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'gaon_saathi_rental_equipment_unavailable' USING ERRCODE='55000'; END IF;
  SELECT location_name INTO STRICT v_site FROM marketplace.inventory_locations WHERE id=v_unit.site_id;
  SELECT COALESCE(max(revision),0)+1 INTO v_revision FROM marketplace.gaon_saathi_rental_terms WHERE request_id=p_request_id;
  INSERT INTO marketplace.gaon_saathi_rental_terms
    (id,request_id,revision,unit_id,site_label,asset_label,included_parts,rated_load_kg,starts_at,due_at,rental_minor,deposit_minor)
  VALUES (p_term_id,p_request_id,v_revision,p_unit_id,v_site,v_unit.asset_label,v_unit.included_parts,v_unit.rated_load_kg,
          p_starts_at,p_due_at,p_rental_minor,p_deposit_minor);
  RETURN p_term_id;
END;
$$;

-- A missed appointment with no custody record does not strand the unit.
CREATE FUNCTION marketplace.gaon_saathi_rental_open_custody(p_unit_id uuid,p_start timestamptz,p_now timestamptz)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,marketplace
AS $$
  SELECT EXISTS (
    SELECT 1 FROM marketplace.gaon_saathi_rental_allocations allocation
    WHERE allocation.unit_id=p_unit_id AND allocation.starts_at<p_start
      AND EXISTS (SELECT 1 FROM marketplace.gaon_saathi_rental_inspections inspection
        WHERE inspection.booking_id=allocation.booking_id AND (allocation.due_at<=p_now OR NOT inspection.confirmed))
      AND (SELECT count(*) FROM marketplace.gaon_saathi_rental_inspections inspection
           WHERE inspection.booking_id=allocation.booking_id AND inspection.phase='RETURN' AND inspection.confirmed)<>2
      AND NOT EXISTS (SELECT 1 FROM marketplace.gaon_saathi_rental_custody_reviews WHERE booking_id=allocation.booking_id)
  );
$$;

CREATE FUNCTION marketplace.gaon_saathi_rental_terms_available(
  p_terms marketplace.gaon_saathi_rental_terms,p_request marketplace.gaon_saathi_assisted_drafts,p_now timestamptz,
  p_replacement boolean DEFAULT false
) RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,marketplace
AS $$
  SELECT p_terms.due_at>p_now AND (p_replacement OR p_terms.starts_at>p_now) AND EXISTS (
    SELECT 1 FROM marketplace.gaon_saathi_rental_units
    WHERE id=p_terms.unit_id AND approval_id=p_request.approval_id AND site_id=p_request.prepared_site_id
      AND available AND asset_label=p_terms.asset_label AND included_parts=p_terms.included_parts
      AND (p_terms.rated_load_kg IS NULL OR rated_load_kg>=p_terms.rated_load_kg)
  ) AND NOT EXISTS (
    SELECT 1 FROM marketplace.gaon_saathi_rental_allocations reserved
    WHERE reserved.unit_id=p_terms.unit_id AND reserved.starts_at<p_terms.due_at AND reserved.due_at>p_terms.starts_at
  ) AND NOT marketplace.gaon_saathi_rental_open_custody(p_terms.unit_id,p_terms.starts_at,p_now);
$$;

CREATE FUNCTION marketplace.book_my_gaon_saathi_rental(
  p_request_id uuid,p_term_id uuid,p_rental_minor integer,p_deposit_minor integer,p_confirmed boolean
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
DECLARE
  v_request marketplace.gaon_saathi_assisted_drafts;
  v_terms marketplace.gaon_saathi_rental_terms;
  v_booking marketplace.gaon_saathi_rental_bookings;
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'gaon_saathi_sandbox_only' USING ERRCODE='42501';
  END IF;
  SELECT * INTO v_request FROM marketplace.gaon_saathi_assisted_drafts
   WHERE id=p_request_id AND request_kind='rent' AND customer_user_id=auth.uid() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'gaon_saathi_rental_unavailable' USING ERRCODE='42501'; END IF;
  SELECT * INTO v_terms FROM marketplace.gaon_saathi_rental_terms WHERE id=p_term_id AND request_id=p_request_id;
  IF NOT FOUND OR p_confirmed IS DISTINCT FROM true OR p_rental_minor IS DISTINCT FROM v_terms.rental_minor
      OR p_deposit_minor IS DISTINCT FROM v_terms.deposit_minor THEN
    RAISE EXCEPTION 'gaon_saathi_rental_review_required' USING ERRCODE='22023';
  END IF;
  SELECT * INTO v_booking FROM marketplace.gaon_saathi_rental_bookings WHERE request_id=p_request_id;
  IF FOUND THEN
    IF v_booking.term_id=p_term_id THEN RETURN v_booking.id; END IF;
    RAISE EXCEPTION 'gaon_saathi_rental_already_booked' USING ERRCODE='55000';
  END IF;
  PERFORM marketplace.require_gaon_saathi_repair_context(v_request);
  IF EXISTS (SELECT 1 FROM marketplace.gaon_saathi_rental_terms WHERE request_id=p_request_id AND revision>v_terms.revision) THEN
    RAISE EXCEPTION 'gaon_saathi_rental_terms_changed' USING ERRCODE='55000';
  END IF;
  PERFORM 1 FROM marketplace.gaon_saathi_rental_units
   WHERE id=v_terms.unit_id AND approval_id=v_request.approval_id AND site_id=v_request.prepared_site_id
     AND available AND asset_label=v_terms.asset_label AND included_parts=v_terms.included_parts FOR UPDATE;
  IF NOT FOUND OR NOT marketplace.gaon_saathi_rental_terms_available(v_terms,v_request,clock_timestamp()) THEN
    RAISE EXCEPTION 'gaon_saathi_rental_equipment_unavailable' USING ERRCODE='55000';
  END IF;
  -- Update the locked row so older repeatable-read snapshots cannot skip a concurrent booking.
  UPDATE marketplace.gaon_saathi_rental_units SET booking_version=booking_version+1 WHERE id=v_terms.unit_id;
  INSERT INTO marketplace.gaon_saathi_rental_bookings (request_id,term_id)
  VALUES (p_request_id,p_term_id) RETURNING * INTO v_booking;
  RETURN v_booking.id;
END;
$$;

CREATE FUNCTION marketplace.record_gaon_saathi_rental_inspection(
  p_request_id uuid,p_booking_id uuid,p_phase text,p_confirmed boolean,p_condition_note text
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
DECLARE
  v_request marketplace.gaon_saathi_assisted_drafts;
  v_terms marketplace.gaon_saathi_rental_allocations;
  v_inspection marketplace.gaon_saathi_rental_inspections;
  v_actor uuid := auth.uid();
  v_buyer boolean;
  v_note text := btrim(p_condition_note);
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'gaon_saathi_sandbox_only' USING ERRCODE='42501';
  END IF;
  SELECT * INTO v_request FROM marketplace.gaon_saathi_assisted_drafts
   WHERE id=p_request_id AND request_kind='rent' AND v_actor IN (customer_user_id,operator_user_id) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'gaon_saathi_rental_unavailable' USING ERRCODE='42501'; END IF;
  v_buyer := v_actor=v_request.customer_user_id;
  IF NOT EXISTS (SELECT 1 FROM marketplace.gaon_saathi_rental_bookings
    WHERE id=p_booking_id AND request_id=p_request_id) THEN
    RAISE EXCEPTION 'gaon_saathi_rental_unavailable' USING ERRCODE='42501';
  END IF;
  IF p_phase IS NULL OR p_phase NOT IN ('HANDOVER','RETURN') OR p_confirmed IS NULL
    OR v_note IS NULL OR v_note !~ '[^[:space:]]' OR length(v_note)>240 THEN
    RAISE EXCEPTION 'gaon_saathi_rental_invalid_inspection' USING ERRCODE='22023';
  END IF;
  IF NOT v_buyer OR p_phase='HANDOVER' THEN PERFORM marketplace.require_gaon_saathi_repair_context(v_request); END IF;
  SELECT * INTO v_inspection FROM marketplace.gaon_saathi_rental_inspections
   WHERE booking_id=p_booking_id AND phase=p_phase AND is_buyer=v_buyer;
  IF FOUND THEN
    IF (v_inspection.actor_user_id,v_inspection.confirmed,v_inspection.condition_note)=(v_actor,p_confirmed,v_note)
      THEN RETURN p_booking_id; END IF;
    RAISE EXCEPTION 'gaon_saathi_rental_inspection_already_recorded' USING ERRCODE='55000';
  END IF;
  SELECT * INTO v_terms FROM marketplace.gaon_saathi_rental_allocations
   WHERE booking_id=p_booking_id AND request_id=p_request_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'gaon_saathi_rental_unavailable' USING ERRCODE='42501'; END IF;
  PERFORM 1 FROM marketplace.gaon_saathi_rental_units WHERE id=v_terms.unit_id FOR UPDATE;
  IF p_phase='HANDOVER' AND (
    v_terms.failure_pending OR clock_timestamp()<v_terms.starts_at OR clock_timestamp()>=v_terms.due_at
    OR NOT EXISTS (SELECT 1 FROM marketplace.gaon_saathi_rental_units WHERE id=v_terms.unit_id AND available
       AND site_id=v_request.prepared_site_id AND approval_id=v_request.approval_id
       AND asset_label=v_terms.asset_label AND included_parts=v_terms.included_parts
       AND (v_terms.rated_load_kg IS NULL OR rated_load_kg>=v_terms.rated_load_kg))
    OR marketplace.gaon_saathi_rental_open_custody(v_terms.unit_id,v_terms.starts_at,clock_timestamp())
  ) THEN RAISE EXCEPTION 'gaon_saathi_rental_handover_unavailable' USING ERRCODE='55000'; END IF;
  IF (p_phase='RETURN' AND (SELECT count(*) FROM marketplace.gaon_saathi_rental_inspections
      WHERE booking_id=p_booking_id AND phase='HANDOVER' AND confirmed)<>2)
    OR (v_buyer AND NOT EXISTS (SELECT 1 FROM marketplace.gaon_saathi_rental_inspections
      WHERE booking_id=p_booking_id AND phase=p_phase AND NOT is_buyer)) THEN
    RAISE EXCEPTION 'gaon_saathi_rental_inspection_sequence' USING ERRCODE='55000';
  END IF;
  INSERT INTO marketplace.gaon_saathi_rental_inspections (booking_id,phase,is_buyer,actor_user_id,confirmed,condition_note)
  VALUES (p_booking_id,p_phase,v_buyer,v_actor,p_confirmed,v_note);
  UPDATE marketplace.gaon_saathi_rental_units SET booking_version=booking_version+1 WHERE id=v_terms.unit_id;
  RETURN p_booking_id;
END;
$$;

CREATE FUNCTION marketplace.gaon_saathi_rental_candidate_available(
  p_booking_id uuid,p_unit_id uuid,p_asset text,p_request marketplace.gaon_saathi_assisted_drafts,p_now timestamptz
) RETURNS boolean LANGUAGE plpgsql STABLE SET search_path=pg_catalog,marketplace
AS $$
DECLARE
  v_candidate marketplace.gaon_saathi_rental_terms;
BEGIN
  SELECT terms.* INTO v_candidate FROM marketplace.gaon_saathi_rental_bookings booking
   JOIN marketplace.gaon_saathi_rental_terms terms ON terms.id=booking.term_id
   WHERE booking.id=p_booking_id AND booking.request_id=p_request.id;
  IF NOT FOUND OR p_unit_id IS NULL OR p_unit_id=v_candidate.unit_id OR p_asset IS NULL
      OR v_candidate.rated_load_kg IS NULL THEN RETURN false; END IF;
  v_candidate.unit_id := p_unit_id;
  v_candidate.asset_label := p_asset;
  v_candidate.starts_at := GREATEST(v_candidate.starts_at,p_now);
  RETURN marketplace.gaon_saathi_rental_terms_available(v_candidate,p_request,p_now,true);
END;
$$;

CREATE FUNCTION marketplace.read_my_gaon_saathi_rental(p_request_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
DECLARE
  v_request marketplace.gaon_saathi_assisted_drafts;
  v_buyer boolean;
  v_active boolean;
  v_terms jsonb;
  v_units jsonb;
  v_booking uuid;
  v_checks jsonb;
  v_exception jsonb;
  v_recovery_units jsonb;
  v_custody_phase text;
  v_effective_start timestamptz;
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'gaon_saathi_sandbox_only' USING ERRCODE='42501';
  END IF;
  SELECT * INTO v_request FROM marketplace.gaon_saathi_assisted_drafts
   WHERE id=p_request_id AND request_kind='rent' AND auth.uid() IN (customer_user_id,operator_user_id);
  IF NOT FOUND THEN RAISE EXCEPTION 'gaon_saathi_rental_unavailable' USING ERRCODE='42501'; END IF;
  v_buyer := v_request.customer_user_id=auth.uid();
  v_active := EXISTS (SELECT 1 FROM marketplace.consent_records
    WHERE id=v_request.consent_record_id AND user_id=v_request.customer_user_id
      AND purpose='GAON_SAATHI_DRAFT_REVIEW' AND consent_state='GRANTED')
    AND EXISTS (SELECT 1 FROM marketplace.eligible_gaon_saathi_request_sites(v_request.lgd_district_code,
      v_request.request_kind,v_request.item_code,v_request.operator_user_id) site
      WHERE site.approval_id=v_request.approval_id AND site.site_location_id=v_request.prepared_site_id
        AND site.policy_version=v_request.site_policy_version);
  IF NOT v_buyer AND NOT v_active THEN RAISE EXCEPTION 'gaon_saathi_rental_unavailable' USING ERRCODE='42501'; END IF;
  SELECT booking.id INTO v_booking FROM marketplace.gaon_saathi_rental_bookings booking WHERE booking.request_id=p_request_id;
  SELECT jsonb_build_object('id',id,'site',site_label,'asset',asset_label,'parts',included_parts,
                           'starts_at',starts_at,'due_at',due_at,'rated_load_kg',rated_load_kg,'rental_minor',rental_minor,'deposit_minor',deposit_minor,
                           'can_book',v_buyer AND v_active AND v_booking IS NULL
                              AND marketplace.gaon_saathi_rental_terms_available(terms,v_request,statement_timestamp()))
  INTO v_terms FROM marketplace.gaon_saathi_rental_terms terms
  WHERE request_id=p_request_id ORDER BY revision DESC LIMIT 1;
  IF NOT v_buyer AND v_active AND v_booking IS NULL THEN
    SELECT jsonb_agg(to_jsonb(units) ORDER BY asset_label,id) INTO v_units
      FROM (SELECT id,asset_label FROM marketplace.gaon_saathi_rental_units
      WHERE approval_id=v_request.approval_id AND site_id=v_request.prepared_site_id AND available
      ORDER BY asset_label,id LIMIT 20) units;
  END IF;
  SELECT jsonb_agg(jsonb_build_object('phase',phase,'buyer',is_buyer,'confirmed',confirmed,'note',condition_note)
                   ORDER BY phase,is_buyer) INTO v_checks
    FROM marketplace.gaon_saathi_rental_inspections WHERE booking_id=v_booking;
  SELECT jsonb_build_object('reason',failure.reason,'replacement_unit_id',failure.replacement_unit_id,
    'replacement_asset',failure.replacement_asset,'choice',choice.choice,'can_replace',
    v_buyer AND v_active AND choice.choice IS NULL AND marketplace.gaon_saathi_rental_candidate_available(
      failure.booking_id,failure.replacement_unit_id,failure.replacement_asset,v_request,statement_timestamp()))
    INTO v_exception FROM marketplace.gaon_saathi_rental_failures failure
    LEFT JOIN marketplace.gaon_saathi_rental_failure_choices choice USING (booking_id) WHERE failure.booking_id=v_booking;
  SELECT starts_at INTO v_effective_start FROM marketplace.gaon_saathi_rental_allocations WHERE booking_id=v_booking;
  IF v_exception->>'choice'='REPLACED' THEN
    v_terms := jsonb_set(v_terms,'{asset}',v_exception->'replacement_asset');
  END IF;
  IF NOT v_buyer AND v_active AND v_booking IS NOT NULL AND v_exception IS NULL
      AND v_checks IS NULL AND (v_terms->>'due_at')::timestamptz>statement_timestamp() THEN
    SELECT jsonb_agg(to_jsonb(options) ORDER BY asset_label,id) INTO v_recovery_units
      FROM (SELECT unit.id,unit.asset_label FROM marketplace.gaon_saathi_rental_units unit
        JOIN marketplace.gaon_saathi_rental_allocations original ON original.booking_id=v_booking
       WHERE unit.approval_id=v_request.approval_id AND unit.site_id=v_request.prepared_site_id
         AND marketplace.gaon_saathi_rental_candidate_available(v_booking,unit.id,unit.asset_label,v_request,statement_timestamp())
       ORDER BY unit.asset_label,unit.id LIMIT 20) options;
  END IF;
  SELECT phase INTO v_custody_phase FROM marketplace.gaon_saathi_rental_custody_reviews WHERE booking_id=v_booking;
  RETURN jsonb_build_object('terms',v_terms,'units',COALESCE(v_units,'[]'::jsonb),'booking_id',v_booking,
                            'exception',v_exception,'recovery_units',COALESCE(v_recovery_units,'[]'::jsonb),
                            'custody_reviewed',v_custody_phase IS NOT NULL,'custody_phase',v_custody_phase,
                            'effective_start',v_effective_start,
                            'can_report_failure',NOT v_buyer AND v_active AND v_booking IS NOT NULL
                               AND v_exception IS NULL AND v_checks IS NULL
                               AND (v_terms->>'due_at')::timestamptz>statement_timestamp(),
                            'handover_in_window',COALESCE(v_effective_start<=statement_timestamp()
                               AND (v_terms->>'due_at')::timestamptz>statement_timestamp(),false),
                            'handover_overdue',COALESCE((v_terms->>'due_at')::timestamptz<=statement_timestamp(),false),
                            'checks',COALESCE(v_checks,'[]'::jsonb));
END;
$$;

REVOKE ALL ON FUNCTION marketplace.gaon_saathi_rental_open_custody(uuid,timestamptz,timestamptz),
  marketplace.gaon_saathi_rental_terms_available(marketplace.gaon_saathi_rental_terms,marketplace.gaon_saathi_assisted_drafts,timestamptz,boolean),
  marketplace.gaon_saathi_rental_candidate_available(uuid,uuid,text,marketplace.gaon_saathi_assisted_drafts,timestamptz),
  marketplace.offer_gaon_saathi_rental(uuid,uuid,uuid,timestamptz,timestamptz,integer,integer),
  marketplace.book_my_gaon_saathi_rental(uuid,uuid,integer,integer,boolean),
  marketplace.record_gaon_saathi_rental_inspection(uuid,uuid,text,boolean,text),
  marketplace.read_my_gaon_saathi_rental(uuid) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.offer_gaon_saathi_rental(uuid,uuid,uuid,timestamptz,timestamptz,integer,integer),
  marketplace.book_my_gaon_saathi_rental(uuid,uuid,integer,integer,boolean),
  marketplace.record_gaon_saathi_rental_inspection(uuid,uuid,text,boolean,text),
  marketplace.read_my_gaon_saathi_rental(uuid) TO authenticated;

COMMIT;
