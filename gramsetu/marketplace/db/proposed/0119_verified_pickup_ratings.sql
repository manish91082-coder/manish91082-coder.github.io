-- Private feedback tied to a completed synthetic goods pickup.
BEGIN;

DO $$
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'pickup_rating_sandbox_only' USING ERRCODE='42501';
  END IF;
END;
$$;

CREATE TABLE marketplace.verified_pickup_ratings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES marketplace.orders(id),
  order_line_id uuid REFERENCES marketplace.order_lines(id),
  pickup_location_id uuid REFERENCES marketplace.inventory_locations(id),
  aspect text NOT NULL CHECK (aspect IN ('PRODUCT','PICKUP_SERVICE')),
  score integer NOT NULL CHECK (score BETWEEN 1 AND 5),
  confirmed_text text CHECK (length(confirmed_text) BETWEEN 1 AND 1000),
  submitted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK ((aspect='PRODUCT' AND order_line_id IS NOT NULL AND pickup_location_id IS NULL)
      OR (aspect='PICKUP_SERVICE' AND order_line_id IS NULL AND pickup_location_id IS NOT NULL)),
  UNIQUE NULLS NOT DISTINCT (order_id,aspect,order_line_id,pickup_location_id)
);

ALTER TABLE marketplace.verified_pickup_ratings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.verified_pickup_ratings FROM PUBLIC,anonymous,authenticated;

CREATE TRIGGER verified_pickup_ratings_append_only BEFORE UPDATE OR DELETE OR TRUNCATE
ON marketplace.verified_pickup_ratings FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();

CREATE FUNCTION marketplace.my_verified_pickup_rating_targets(p_order_id uuid)
RETURNS TABLE (order_line_id uuid,product_name text,pickup_location_id uuid,pickup_name text)
LANGUAGE sql STABLE SET search_path=pg_catalog,marketplace,pg_temp
AS $$
  SELECT line.id,line.product_name_snapshot,plan.pickup_location_id,site.location_name
    FROM marketplace.order_lines line
    JOIN marketplace.orders purchase ON purchase.id=line.order_id
    JOIN marketplace.customer_profiles buyer ON buyer.id=purchase.customer_profile_id
    JOIN marketplace.stock_reservations hold ON hold.order_line_id=line.id
    JOIN marketplace.assisted_pickup_plans plan ON plan.stock_reservation_id=hold.id
    JOIN marketplace.assisted_pickup_handovers handover ON handover.stock_reservation_id=hold.id
    JOIN marketplace.inventory_locations site ON site.id=plan.pickup_location_id
   WHERE current_database() ~ '^gramsetu_stock_test_[0-9a-f]{12}$'
     AND purchase.id=p_order_id AND buyer.user_id=auth.uid()
     AND purchase.order_status IN ('DELIVERED','RETURN_REQUESTED','RETURNED','REFUND_PENDING','REFUNDED','DISPUTED')
     AND hold.consumed_at IS NOT NULL AND hold.released_at IS NULL
     AND (EXISTS (SELECT 1 FROM marketplace.franchise_sandbox_pickup_submissions city WHERE city.order_id=purchase.id)
       OR EXISTS (SELECT 1 FROM marketplace.gaon_saathi_sandbox_order_submissions village WHERE village.order_id=purchase.id))
     AND EXISTS (
       SELECT 1 FROM marketplace.payments payment
       JOIN marketplace.sandbox_capture_journal journal ON journal.payment_id=payment.id
       WHERE payment.order_id=purchase.id AND payment.payment_provider='GRAMSETU_SANDBOX'
         AND journal.credit_account='ORDER_FUNDS_PENDING_ALLOCATION'
     );
$$;

CREATE FUNCTION marketplace.record_my_verified_pickup_rating(
  p_order_line_id uuid,p_aspect text,p_score integer,p_text text,p_text_confirmed boolean
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
DECLARE
  v_order_id uuid;
  v_site_id uuid;
  v_line_id uuid;
  v_rating marketplace.verified_pickup_ratings;
  v_text text := nullif(btrim(p_text, E' \t\n\r'), '');
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' OR auth.uid() IS NULL THEN
    RAISE EXCEPTION 'pickup_rating_unavailable' USING ERRCODE='42501';
  END IF;
  IF p_aspect IS NULL OR p_aspect NOT IN ('PRODUCT','PICKUP_SERVICE')
    OR p_score IS NULL OR p_score NOT BETWEEN 1 AND 5
    OR (v_text IS NOT NULL AND (p_text_confirmed IS DISTINCT FROM true OR length(v_text)>1000)) THEN
    RAISE EXCEPTION 'pickup_rating_invalid' USING ERRCODE='22023';
  END IF;

  BEGIN
    SELECT purchase.id INTO STRICT v_order_id
      FROM marketplace.order_lines line
      JOIN marketplace.orders purchase ON purchase.id=line.order_id
      JOIN marketplace.customer_profiles buyer ON buyer.id=purchase.customer_profile_id
     WHERE line.id=p_order_line_id AND buyer.user_id=auth.uid()
     FOR SHARE OF purchase;
    SELECT target.pickup_location_id INTO STRICT v_site_id
      FROM marketplace.my_verified_pickup_rating_targets(v_order_id) target
     WHERE target.order_line_id=p_order_line_id;
  EXCEPTION WHEN no_data_found OR too_many_rows THEN
    RAISE EXCEPTION 'pickup_rating_unavailable' USING ERRCODE='42501';
  END;

  IF p_aspect='PRODUCT' THEN
    v_line_id := p_order_line_id;
    v_site_id := NULL;
  END IF;
  INSERT INTO marketplace.verified_pickup_ratings (order_id,order_line_id,pickup_location_id,aspect,score,confirmed_text)
    VALUES (v_order_id,v_line_id,v_site_id,p_aspect,p_score,v_text)
    ON CONFLICT (order_id,aspect,order_line_id,pickup_location_id) DO NOTHING
    RETURNING * INTO v_rating;
  IF NOT FOUND THEN
    SELECT * INTO STRICT v_rating FROM marketplace.verified_pickup_ratings rating
      WHERE rating.order_id=v_order_id AND rating.aspect=p_aspect
        AND rating.order_line_id IS NOT DISTINCT FROM v_line_id
        AND rating.pickup_location_id IS NOT DISTINCT FROM v_site_id;
    IF v_rating.score<>p_score OR v_rating.confirmed_text IS DISTINCT FROM v_text THEN
      RAISE EXCEPTION 'pickup_rating_conflicting_submission' USING ERRCODE='22023';
    END IF;
  END IF;
  RETURN v_rating.id;
END;
$$;

CREATE FUNCTION marketplace.list_my_verified_pickup_ratings(p_order_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'aspect',rating.aspect,'order_line_id',rating.order_line_id,'pickup_location_id',rating.pickup_location_id,
    'score',rating.score,'confirmed_text',rating.confirmed_text
  ) ORDER BY rating.aspect,rating.id),'[]'::jsonb)
    FROM marketplace.verified_pickup_ratings rating
    JOIN marketplace.orders purchase ON purchase.id=rating.order_id
    JOIN marketplace.customer_profiles buyer ON buyer.id=purchase.customer_profile_id
   WHERE current_database() ~ '^gramsetu_stock_test_[0-9a-f]{12}$'
     AND purchase.id=p_order_id AND buyer.user_id=auth.uid();
$$;

CREATE FUNCTION marketplace.read_my_verified_pickup_rating_panel(p_order_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
  SELECT jsonb_build_object('order_id',p_order_id,'targets',jsonb_agg(to_jsonb(target) ORDER BY target.order_line_id),
    'ratings',marketplace.list_my_verified_pickup_ratings(p_order_id))
  FROM (
    SELECT source.order_line_id,source.product_name,source.pickup_location_id,source.pickup_name
      FROM (
        SELECT *,count(*) OVER (PARTITION BY order_line_id) AS handovers
          FROM marketplace.my_verified_pickup_rating_targets(p_order_id)
      ) source
     WHERE source.handovers=1
  ) target
  HAVING count(*)>0;
$$;

REVOKE ALL ON FUNCTION marketplace.my_verified_pickup_rating_targets(uuid) FROM PUBLIC,anonymous,authenticated;
REVOKE ALL ON FUNCTION marketplace.record_my_verified_pickup_rating(uuid,text,integer,text,boolean),
  marketplace.list_my_verified_pickup_ratings(uuid),marketplace.read_my_verified_pickup_rating_panel(uuid)
  FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.record_my_verified_pickup_rating(uuid,text,integer,text,boolean),
  marketplace.list_my_verified_pickup_ratings(uuid),marketplace.read_my_verified_pickup_rating_panel(uuid) TO authenticated;

COMMIT;
