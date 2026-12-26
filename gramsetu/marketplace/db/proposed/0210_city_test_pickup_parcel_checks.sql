-- Decision 46: explicit pack and counter observations for selected TEST orders.
-- Existing pickup functions remain the only writers of orders, stock and handover.
BEGIN;

CREATE TABLE marketplace.city_test_pickup_parcel_requirements (
 order_id uuid PRIMARY KEY REFERENCES marketplace.city_commercial_checkout_orders(order_id)
);
CREATE TABLE marketplace.city_test_pickup_parcel_checks (
 order_id uuid NOT NULL REFERENCES marketplace.city_test_pickup_parcel_requirements(order_id),
 operation text NOT NULL CHECK(operation IN ('PACK','HANDOVER')),
 request_id uuid NOT NULL,
 actor_user_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 parcel_ids text[] NOT NULL CHECK(cardinality(parcel_ids)<=100),
 counted_units integer NOT NULL CHECK(counted_units BETWEEN 0 AND 100),
 seal_status text NOT NULL CHECK(seal_status IN ('INTACT','BROKEN','MISSING')),
 outcome text NOT NULL CHECK(outcome IN ('MATCHED','COUNT_MISMATCH','PARCEL_MISMATCH','SEAL_MISMATCH')),
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(order_id,operation,request_id)
);
CREATE UNIQUE INDEX city_test_pickup_one_matched_check
 ON marketplace.city_test_pickup_parcel_checks(order_id,operation) WHERE outcome='MATCHED';

ALTER TABLE marketplace.city_test_pickup_parcel_requirements ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_test_pickup_parcel_requirements FORCE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_test_pickup_parcel_checks ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_test_pickup_parcel_checks FORCE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.city_test_pickup_parcel_requirements,marketplace.city_test_pickup_parcel_checks FROM PUBLIC,anonymous,authenticated;

CREATE FUNCTION marketplace.guard_city_test_pickup_parcel_requirement() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
BEGIN
 IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' OR NOT EXISTS(
  SELECT 1 FROM marketplace.orders o JOIN marketplace.city_commercial_checkout_orders c ON c.order_id=o.id
  WHERE o.id=NEW.order_id AND c.mode='test' AND o.order_status IN ('ORDER_CREATED','SELLER_ACCEPTED','PAYMENT_PENDING')
  FOR UPDATE OF o
 ) THEN RAISE EXCEPTION 'city_test_parcel_requirement_state_denied' USING ERRCODE='55000'; END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER city_test_pickup_parcel_requirement_admission
 BEFORE INSERT ON marketplace.city_test_pickup_parcel_requirements
 FOR EACH ROW EXECUTE FUNCTION marketplace.guard_city_test_pickup_parcel_requirement();
CREATE TRIGGER city_test_pickup_parcel_requirement_immutable
 BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.city_test_pickup_parcel_requirements
 FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();
CREATE TRIGGER city_test_pickup_parcel_check_immutable
 BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.city_test_pickup_parcel_checks
 FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();

-- The old RPC cannot complete a selected order without the matching new record.
CREATE FUNCTION marketplace.require_city_test_pickup_parcel_check() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE oid uuid; operation_name text; request_key uuid; actor_id uuid;
BEGIN
 IF TG_TABLE_NAME='city_commercial_pickup_pack_evidence' THEN
  oid:=NEW.order_id; operation_name:='PACK'; request_key:=NEW.request_id; actor_id:=NEW.actor_user_id;
 ELSE
  SELECT c.order_id INTO oid FROM marketplace.city_commercial_checkout_orders c WHERE c.stock_reservation_id=NEW.stock_reservation_id;
  operation_name:='HANDOVER'; request_key:=NEW.handover_id; actor_id:=NEW.operator_user_id;
 END IF;
 IF EXISTS(SELECT 1 FROM marketplace.city_test_pickup_parcel_requirements r WHERE r.order_id=oid)
  AND NOT EXISTS(
   SELECT 1 FROM marketplace.city_test_pickup_parcel_checks c WHERE c.order_id=oid AND c.operation=operation_name
    AND c.request_id=request_key AND c.actor_user_id=actor_id AND c.outcome='MATCHED'
  ) THEN RAISE EXCEPTION 'city_test_pickup_parcel_check_required' USING ERRCODE='55000'; END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER city_test_pickup_pack_parcel_required
 BEFORE INSERT ON marketplace.city_commercial_pickup_pack_evidence
 FOR EACH ROW EXECUTE FUNCTION marketplace.require_city_test_pickup_parcel_check();
CREATE TRIGGER city_test_pickup_handover_parcel_required
 BEFORE INSERT ON marketplace.assisted_pickup_handovers
 FOR EACH ROW EXECUTE FUNCTION marketplace.require_city_test_pickup_parcel_check();

CREATE FUNCTION marketplace.confirm_city_test_pickup_parcels(
 p_order_id uuid,p_request_id uuid,p_operation text,p_parcel_ids text[],p_counted_units integer,
 p_seal_status text,p_pack_evidence_sha256 text,p_pickup_proof text,p_confirmed boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE
 v record;
 actor_id uuid:=marketplace.current_auth_user_id();
 previous marketplace.city_test_pickup_parcel_checks;
 packed marketplace.city_test_pickup_parcel_checks;
 expected_units integer;
 ids text[];
 observed_outcome text;
BEGIN
 IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' OR actor_id IS NULL THEN
  RAISE EXCEPTION 'city_test_pickup_parcel_scope_denied' USING ERRCODE='42501'; END IF;
 IF p_order_id IS NULL OR p_request_id IS NULL OR p_operation IS NULL OR p_operation NOT IN ('PACK','HANDOVER')
  OR p_parcel_ids IS NULL OR cardinality(p_parcel_ids)>100
  OR p_counted_units IS NULL OR p_counted_units NOT BETWEEN 0 AND 100
  OR p_seal_status IS NULL OR p_seal_status NOT IN ('INTACT','BROKEN','MISSING') OR p_confirmed IS DISTINCT FROM true
  OR EXISTS(SELECT 1 FROM unnest(p_parcel_ids) id WHERE id IS NULL OR id !~ '^[A-Z0-9][A-Z0-9-]{0,39}$')
  OR (SELECT count(DISTINCT id) FROM unnest(p_parcel_ids) id)<>cardinality(p_parcel_ids)
  OR (p_operation='PACK' AND (p_pack_evidence_sha256 IS NULL OR p_pack_evidence_sha256 !~ '^[0-9a-f]{64}$' OR p_pickup_proof IS NOT NULL))
  OR (p_operation='HANDOVER' AND (p_pickup_proof IS NULL OR p_pickup_proof !~ '^[0-9a-f]{64}$' OR p_pack_evidence_sha256 IS NOT NULL)) THEN
  RAISE EXCEPTION 'city_test_pickup_parcel_confirmation_required' USING ERRCODE='22023'; END IF;

 SELECT * INTO STRICT v FROM marketplace.lock_city_commercial_pickup(p_order_id);
 SELECT c.quantity INTO expected_units FROM marketplace.city_commercial_checkout_orders c
 JOIN marketplace.city_test_pickup_parcel_requirements r ON r.order_id=c.order_id WHERE c.order_id=p_order_id AND c.mode='test';
 IF NOT FOUND THEN RAISE EXCEPTION 'city_test_pickup_parcel_scope_denied' USING ERRCODE='42501'; END IF;
 PERFORM marketplace.lock_city_commercial_pickup_staff(v.approval_id,p_operation);
 IF (p_operation='PACK' AND marketplace.lock_city_commercial_seller_current(v.seller_id) IS DISTINCT FROM true)
  OR (p_operation='HANDOVER' AND marketplace.lock_city_commercial_franchise_current(v.partner_id,v.site_id) IS DISTINCT FROM true) THEN
  RAISE EXCEPTION 'city_test_pickup_parcel_scope_denied' USING ERRCODE='42501'; END IF;

 SELECT ARRAY(SELECT id FROM unnest(p_parcel_ids) id ORDER BY id COLLATE "C") INTO ids;
 SELECT * INTO previous FROM marketplace.city_test_pickup_parcel_checks
  WHERE order_id=p_order_id AND operation=p_operation AND request_id=p_request_id;
 IF FOUND THEN
  IF (previous.actor_user_id,previous.parcel_ids,previous.counted_units,previous.seal_status)
   IS DISTINCT FROM (actor_id,ids,p_counted_units,p_seal_status) THEN
   RAISE EXCEPTION 'city_test_pickup_parcel_conflicting_replay' USING ERRCODE='22023'; END IF;
  observed_outcome:=previous.outcome;
 ELSE
  IF (p_operation='PACK' AND v.order_status<>'PAYMENT_PENDING')
   OR (p_operation='HANDOVER' AND v.order_status<>'PACKED') THEN
   RAISE EXCEPTION 'city_test_pickup_parcel_order_state_changed' USING ERRCODE='55000'; END IF;
  PERFORM marketplace.require_city_commercial_pickup_ready(p_order_id,v.stock_id);
  IF p_operation='HANDOVER' THEN
   SELECT * INTO packed FROM marketplace.city_test_pickup_parcel_checks
    WHERE order_id=p_order_id AND operation='PACK' AND outcome='MATCHED';
   IF NOT FOUND OR actor_id=packed.actor_user_id THEN
    RAISE EXCEPTION 'city_test_pickup_independent_parcel_check_required' USING ERRCODE='42501'; END IF;
  END IF;
  observed_outcome:=CASE
   WHEN p_counted_units<>expected_units THEN 'COUNT_MISMATCH'
   WHEN cardinality(ids)=0 OR (p_operation='HANDOVER' AND ids IS DISTINCT FROM packed.parcel_ids) THEN 'PARCEL_MISMATCH'
   WHEN p_seal_status<>'INTACT' THEN 'SEAL_MISMATCH'
   ELSE 'MATCHED' END;
  INSERT INTO marketplace.city_test_pickup_parcel_checks(order_id,operation,request_id,actor_user_id,parcel_ids,counted_units,seal_status,outcome)
  VALUES(p_order_id,p_operation,p_request_id,actor_id,ids,p_counted_units,p_seal_status,observed_outcome);
 END IF;

 IF observed_outcome<>'MATCHED' THEN
  RETURN jsonb_build_object('order_id',p_order_id,'operation',p_operation,'status','REVIEW_REQUIRED','reason',observed_outcome);
 END IF;
 IF p_operation='PACK' THEN
  RETURN marketplace.pack_city_commercial_pickup(p_order_id,p_request_id,p_pack_evidence_sha256,true);
 END IF;
 RETURN marketplace.handover_city_commercial_pickup(p_order_id,p_request_id,p_pickup_proof,true);
END;
$$;

REVOKE ALL ON FUNCTION marketplace.guard_city_test_pickup_parcel_requirement(),marketplace.require_city_test_pickup_parcel_check(),
 marketplace.confirm_city_test_pickup_parcels(uuid,uuid,text,text[],integer,text,text,text,boolean) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.confirm_city_test_pickup_parcels(uuid,uuid,text,text[],integer,text,text,text,boolean) TO authenticated;
COMMIT;
