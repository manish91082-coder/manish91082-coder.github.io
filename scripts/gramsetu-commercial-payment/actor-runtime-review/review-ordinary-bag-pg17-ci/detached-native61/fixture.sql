-- Standalone fixture schema. Never apply to the GramSetu database.
CREATE SCHEMA gs_detached_batch;
REVOKE ALL ON SCHEMA gs_detached_batch FROM PUBLIC;
SET search_path TO gs_detached_batch, pg_catalog;

CREATE TABLE admission (
  request uuid PRIMARY KEY,
  scope jsonb NOT NULL,
  transport_sha text NOT NULL,
  entries_sha text NOT NULL,
  expiry timestamptz NOT NULL,
  state text NOT NULL CHECK (state IN ('AUTHORIZED','IN_FLIGHT','COMMITTED','RETRYABLE_ABSENT')),
  attempt integer NOT NULL CHECK (attempt>0)
);
CREATE TABLE offer (
  id uuid PRIMARY KEY, slot uuid NOT NULL UNIQUE, seller uuid NOT NULL, merchant uuid NOT NULL,
  stock integer NOT NULL CHECK (stock >= 0), slot_remaining integer NOT NULL CHECK (slot_remaining >= 0)
);
CREATE TABLE fixture_order (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request uuid NOT NULL REFERENCES admission(request),
  entry_request uuid NOT NULL UNIQUE,
  offer_id uuid NOT NULL REFERENCES offer(id),
  seller uuid NOT NULL, amount integer NOT NULL CHECK (amount > 0)
);
CREATE TABLE reservation_event (
  order_id uuid PRIMARY KEY REFERENCES fixture_order(id),
  quantity integer NOT NULL CHECK (quantity > 0), slot uuid NOT NULL
);

CREATE FUNCTION entry_digest(entries jsonb) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path=gs_detached_batch,pg_catalog AS $$
  SELECT encode(sha256(convert_to(jsonb_agg(value ORDER BY value->>'offer_scope_id',
    value->>'request_id')::text,'UTF8')),'hex') FROM jsonb_array_elements(entries)
$$;

CREATE FUNCTION start_submit(ctx jsonb) RETURNS void
LANGUAGE plpgsql SET search_path=gs_detached_batch,pg_catalog AS $$
BEGIN
  UPDATE admission SET state='IN_FLIGHT'
  WHERE request=(ctx->>'request')::uuid AND scope=ctx->'scope'
    AND transport_sha=ctx->>'transport_sha' AND entries_sha=ctx->>'entries_sha'
    AND expiry>clock_timestamp() AND ctx->>'operation'='SUBMIT' AND attempt=(ctx->>'attempt')::integer
    AND state IN ('AUTHORIZED','RETRYABLE_ABSENT');
  IF NOT FOUND THEN RAISE EXCEPTION 'DETACHED_ADMISSION_DENIED' USING ERRCODE='42501'; END IF;
END $$;

CREATE FUNCTION complete_submit(ctx jsonb, raw text) RETURNS void
LANGUAGE plpgsql SET search_path=gs_detached_batch,pg_catalog AS $$
DECLARE
  lane admission; body jsonb:=raw::jsonb; e jsonb; current_offer offer;
  request_id uuid:=(ctx->>'request')::uuid; item_order uuid; n integer; quantity integer;
BEGIN
  SELECT * INTO lane FROM admission WHERE request=request_id FOR UPDATE;
  IF NOT FOUND OR lane.scope IS DISTINCT FROM ctx->'scope' OR lane.expiry<=clock_timestamp()
    OR lane.attempt IS DISTINCT FROM (ctx->>'attempt')::integer
    OR ctx->>'operation' IS DISTINCT FROM 'SUBMIT'
    OR lane.transport_sha IS DISTINCT FROM ctx->>'transport_sha'
    OR lane.entries_sha IS DISTINCT FROM ctx->>'entries_sha'
    OR lane.transport_sha IS DISTINCT FROM encode(sha256(convert_to(raw,'UTF8')),'hex')
    OR body->>'p_batch_request_id' IS DISTINCT FROM request_id::text
    OR body->'p_confirmed' IS DISTINCT FROM 'true'::jsonb
    OR lane.entries_sha IS DISTINCT FROM entry_digest(body->'p_entries')
  THEN RAISE EXCEPTION 'DETACHED_ADMISSION_DENIED' USING ERRCODE='42501'; END IF;
  IF lane.state='COMMITTED' THEN RETURN; END IF;
  IF lane.state<>'IN_FLIGHT' THEN RAISE EXCEPTION 'DETACHED_START_REQUIRED' USING ERRCODE='42501'; END IF;

  n:=jsonb_array_length(body->'p_entries');
  IF n<>2 OR n<>(SELECT count(DISTINCT value->>'offer_scope_id') FROM jsonb_array_elements(body->'p_entries'))
  THEN RAISE EXCEPTION 'DETACHED_FIXTURE_EXPECTS_TWO_OFFERS' USING ERRCODE='22023'; END IF;
  FOR e IN SELECT value FROM jsonb_array_elements(body->'p_entries') ORDER BY value->>'offer_scope_id'
  LOOP
    SELECT * INTO current_offer FROM offer WHERE id=(e->>'offer_scope_id')::uuid FOR UPDATE;
    IF NOT FOUND OR current_offer.slot::text IS DISTINCT FROM e->>'pickup_slot_id'
      OR current_offer.seller::text IS DISTINCT FROM e->'reviewed_quote'->>'seller_id'
      OR NOT (lane.scope->'offers' @> jsonb_build_array(jsonb_build_object(
        'offer',current_offer.id,'slot',current_offer.slot,'seller',current_offer.seller,'merchant',current_offer.merchant)))
    THEN RAISE EXCEPTION 'DETACHED_OFFER_SCOPE_DENIED' USING ERRCODE='42501'; END IF;
    quantity:=(e->>'quantity')::integer;
    IF quantity<1 OR current_offer.stock<quantity OR current_offer.slot_remaining<1
    THEN RAISE EXCEPTION 'DETACHED_CAPACITY_UNAVAILABLE' USING ERRCODE='55000'; END IF;
    UPDATE offer SET stock=stock-quantity, slot_remaining=slot_remaining-1 WHERE id=current_offer.id;
    INSERT INTO fixture_order(request,entry_request,offer_id,seller,amount)
      VALUES(request_id,(e->>'request_id')::uuid,current_offer.id,current_offer.seller,(e->'reviewed_quote'->>'total_minor')::integer)
      RETURNING id INTO item_order;
    INSERT INTO reservation_event VALUES(item_order,quantity,current_offer.slot);
  END LOOP;
  UPDATE admission SET state='COMMITTED' WHERE request=request_id;
END $$;

CREATE FUNCTION reconcile(ctx jsonb) RETURNS jsonb
LANGUAGE plpgsql SET search_path=gs_detached_batch,pg_catalog AS $$
DECLARE lane admission; request_id uuid:=(ctx->>'request')::uuid;
BEGIN
  IF ctx->>'operation' IS DISTINCT FROM 'READ' OR NOT EXISTS (
    SELECT FROM admission WHERE request=request_id AND scope=ctx->'scope'
      AND transport_sha=ctx->>'transport_sha' AND entries_sha=ctx->>'entries_sha'
      AND expiry>clock_timestamp() AND attempt=(ctx->>'attempt')::integer
  ) THEN RAISE EXCEPTION 'DETACHED_READ_DENIED' USING ERRCODE='42501'; END IF;
  BEGIN
    SELECT * INTO lane FROM admission WHERE request=request_id FOR UPDATE NOWAIT;
  EXCEPTION WHEN lock_not_available THEN
    RETURN jsonb_build_object('status','IN_FLIGHT','batch_request_id',request_id);
  END;
  IF NOT FOUND OR lane.scope IS DISTINCT FROM ctx->'scope' OR lane.expiry<=clock_timestamp()
    OR lane.attempt IS DISTINCT FROM (ctx->>'attempt')::integer
    OR lane.transport_sha IS DISTINCT FROM ctx->>'transport_sha'
    OR lane.entries_sha IS DISTINCT FROM ctx->>'entries_sha'
  THEN RAISE EXCEPTION 'DETACHED_READ_DENIED' USING ERRCODE='42501'; END IF;
  IF lane.state='COMMITTED' THEN
    RETURN jsonb_build_object('status','PRESENT','batch_request_id',request_id,
      'orders',(SELECT jsonb_agg(jsonb_build_object('order_id',id,'entry_request_id',entry_request,
        'offer_scope_id',offer_id,'seller_id',seller,'total_minor',amount) ORDER BY entry_request)
        FROM fixture_order WHERE request=request_id));
  ELSIF lane.state='RETRYABLE_ABSENT' THEN
    RETURN jsonb_build_object('status','ABSENT_AFTER_SERIALIZED_CHECK','serialized',true,
      'batch_request_id',request_id,'payload_sha256',lane.transport_sha);
  END IF;
  RETURN jsonb_build_object('status',CASE WHEN lane.state='IN_FLIGHT' THEN 'IN_FLIGHT' ELSE 'UNKNOWN' END,
    'batch_request_id',request_id);
END $$;

REVOKE ALL ON ALL TABLES IN SCHEMA gs_detached_batch FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA gs_detached_batch FROM PUBLIC;
