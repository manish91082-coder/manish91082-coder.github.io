-- Standalone extension of the disposable #61 schema, never a marketplace migration.
SET search_path TO gs_detached_batch,pg_catalog;
CREATE TABLE cancellation (
 order_id uuid PRIMARY KEY REFERENCES fixture_order(id),
 action_id uuid UNIQUE NOT NULL
);
CREATE TABLE fixture_receipt (
 order_id uuid PRIMARY KEY REFERENCES fixture_order(id),
 receipt_id uuid UNIQUE NOT NULL DEFAULT gen_random_uuid(),
 amount integer NOT NULL CHECK (amount > 0)
);
CREATE TABLE fixture_ledger (
 receipt_id uuid REFERENCES fixture_receipt(receipt_id),
 side text CHECK (side IN ('DEBIT','CREDIT')),
 amount integer NOT NULL CHECK (amount > 0),
 PRIMARY KEY(receipt_id,side)
);

CREATE FUNCTION lock_aftercare(ctx jsonb, expected_operation text) RETURNS fixture_order
LANGUAGE plpgsql SET search_path=pg_catalog,gs_detached_batch,pg_temp AS $$
DECLARE lane admission; item fixture_order;
BEGIN
 SELECT * INTO lane FROM admission WHERE request=(ctx->>'request')::uuid FOR UPDATE;
 IF NOT FOUND OR lane.state<>'COMMITTED' OR lane.scope IS DISTINCT FROM ctx->'scope'
   OR lane.attempt IS DISTINCT FROM (ctx->>'attempt')::integer OR lane.expiry<=clock_timestamp()
   OR lane.entries_sha IS DISTINCT FROM ctx->>'entries_sha' OR lane.transport_sha IS DISTINCT FROM ctx->>'transport_sha'
   OR ctx->>'operation' IS DISTINCT FROM expected_operation
 THEN RAISE EXCEPTION 'DETACHED_AFTERCARE_SCOPE_DENIED' USING ERRCODE='42501'; END IF;
 SELECT * INTO item FROM fixture_order WHERE id=(ctx->>'order')::uuid AND request=lane.request FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'DETACHED_AFTERCARE_ORDER_DENIED' USING ERRCODE='42501'; END IF;
 RETURN item;
END $$;

CREATE FUNCTION cancel(ctx jsonb) RETURNS uuid
LANGUAGE plpgsql SET search_path=pg_catalog,gs_detached_batch,pg_temp AS $$
DECLARE item fixture_order; prior cancellation; reserve reservation_event;
BEGIN
 item:=lock_aftercare(ctx,'CANCEL');
 IF ctx->>'action_actor' IS DISTINCT FROM ctx->'scope'->>'cancel_actor'
 THEN RAISE EXCEPTION 'DETACHED_CANCEL_ACTOR_DENIED' USING ERRCODE='42501'; END IF;
 SELECT * INTO prior FROM cancellation WHERE order_id=item.id;
 IF FOUND THEN
   IF prior.action_id IS DISTINCT FROM (ctx->>'action_id')::uuid
   THEN RAISE EXCEPTION 'DETACHED_CANCEL_CONFLICT' USING ERRCODE='22023'; END IF;
   RETURN prior.order_id;
 END IF;
 IF EXISTS(SELECT FROM fixture_receipt WHERE order_id=item.id)
 THEN RAISE EXCEPTION 'DETACHED_CANCEL_PAID_DENIED' USING ERRCODE='42501'; END IF;
 SELECT * INTO STRICT reserve FROM reservation_event WHERE order_id=item.id;
 UPDATE offer SET stock=stock+reserve.quantity,slot_remaining=slot_remaining+1 WHERE id=item.offer_id;
 INSERT INTO cancellation VALUES(item.id,(ctx->>'action_id')::uuid);
 RETURN item.id;
END $$;

CREATE FUNCTION capture_test(ctx jsonb) RETURNS uuid
LANGUAGE plpgsql SET search_path=pg_catalog,gs_detached_batch,pg_temp AS $$
DECLARE item fixture_order; r uuid;
BEGIN
 item:=lock_aftercare(ctx,'CAPTURE_TEST');
 IF ctx->>'action_actor' IS DISTINCT FROM ctx->'scope'->>'finance_actor'
   OR EXISTS(SELECT FROM cancellation WHERE order_id=item.id)
 THEN RAISE EXCEPTION 'DETACHED_CAPTURE_SCOPE_DENIED' USING ERRCODE='42501'; END IF;
 SELECT receipt_id INTO r FROM fixture_receipt WHERE order_id=item.id;
 IF FOUND THEN RETURN r; END IF;
 INSERT INTO fixture_receipt(order_id,amount) VALUES(item.id,item.amount) RETURNING receipt_id INTO r;
 INSERT INTO fixture_ledger VALUES(r,'DEBIT',item.amount),(r,'CREDIT',item.amount);
 RETURN r;
END $$;

CREATE FUNCTION receipt(ctx jsonb) RETURNS jsonb
LANGUAGE plpgsql SET search_path=pg_catalog,gs_detached_batch,pg_temp AS $$
DECLARE item fixture_order;
BEGIN
 item:=lock_aftercare(ctx,'RECEIPT_READ');
 IF ctx->>'action_actor' IS DISTINCT FROM ctx->'scope'->>'actor'
 THEN RAISE EXCEPTION 'DETACHED_RECEIPT_SCOPE_DENIED' USING ERRCODE='42501'; END IF;
 RETURN (SELECT jsonb_build_object('receipt_id',receipt_id,'order_id',order_id,'amount',amount)
  FROM fixture_receipt WHERE order_id=item.id);
END $$;

-- Only the detached NOLOGIN adapter role can execute the reviewed model interface.
-- All functions use their fixed search_path; the internal helper is not granted.
CREATE ROLE gs_detached_batch_test_actor NOLOGIN;
GRANT USAGE ON SCHEMA gs_detached_batch TO gs_detached_batch_test_actor;
ALTER FUNCTION start_submit(jsonb) SECURITY DEFINER;
ALTER FUNCTION start_submit(jsonb) SET search_path=pg_catalog,gs_detached_batch,pg_temp;
ALTER FUNCTION complete_submit(jsonb,text) SECURITY DEFINER;
ALTER FUNCTION complete_submit(jsonb,text) SET search_path=pg_catalog,gs_detached_batch,pg_temp;
ALTER FUNCTION reconcile(jsonb) SECURITY DEFINER;
ALTER FUNCTION reconcile(jsonb) SET search_path=pg_catalog,gs_detached_batch,pg_temp;
ALTER FUNCTION cancel(jsonb) SECURITY DEFINER;
ALTER FUNCTION capture_test(jsonb) SECURITY DEFINER;
ALTER FUNCTION receipt(jsonb) SECURITY DEFINER;
REVOKE ALL ON ALL TABLES IN SCHEMA gs_detached_batch FROM PUBLIC,gs_detached_batch_test_actor;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA gs_detached_batch FROM PUBLIC,gs_detached_batch_test_actor;
GRANT EXECUTE ON FUNCTION start_submit(jsonb),complete_submit(jsonb,text),reconcile(jsonb),cancel(jsonb),capture_test(jsonb),receipt(jsonb)
 TO gs_detached_batch_test_actor;
