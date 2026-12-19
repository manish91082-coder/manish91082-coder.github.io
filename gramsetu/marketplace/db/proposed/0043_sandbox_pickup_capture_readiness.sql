-- Extend the private synthetic payment assessment with pickup evidence.
BEGIN;

CREATE FUNCTION marketplace.sandbox_delivery_hold_is_current(p_stock_reservation_id uuid, p_at timestamptz)
RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog, marketplace
AS $$
  SELECT EXISTS (
    SELECT 1 FROM marketplace.fulfilment_slot_holds hold
    JOIN marketplace.fulfilment_slot_capacity slot ON slot.id = hold.slot_id
    JOIN marketplace.fulfilment_routes route ON route.id = slot.route_id
    JOIN marketplace.stock_reservations stock ON stock.id = hold.stock_reservation_id
    JOIN marketplace.inventory_lots lot ON lot.id = stock.inventory_lot_id
    WHERE hold.stock_reservation_id = p_stock_reservation_id
      AND hold.released_at IS NULL AND hold.requested_at > p_at
      AND slot.slot_status = 'OPEN' AND slot.closes_at > p_at AND route.route_status = 'VERIFIED'
      AND lot.lot_status = 'AVAILABLE'
      AND (lot.expires_on IS NULL OR lot.expires_on >= (hold.requested_at AT TIME ZONE 'Asia/Kolkata')::date)
  );
$$;

CREATE FUNCTION marketplace.sandbox_pickup_hold_is_current(p_stock_reservation_id uuid, p_at timestamptz)
RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog, marketplace
AS $$
  SELECT EXISTS (
    SELECT 1 FROM marketplace.assisted_pickup_plans plan
    JOIN marketplace.stock_reservations stock ON stock.id=plan.stock_reservation_id
    JOIN marketplace.order_lines line ON line.id=stock.order_line_id
    JOIN marketplace.orders customer_order ON customer_order.id=line.order_id
    JOIN marketplace.inventory_lots lot ON lot.id=stock.inventory_lot_id
    JOIN marketplace.product_skus sku ON sku.id=line.product_sku_id
    JOIN marketplace.fulfilment_handling_policies handling ON handling.product_sku_id=sku.id
    JOIN marketplace.inventory_locations site ON site.id=plan.pickup_location_id
    JOIN marketplace.partner_assignments assignment ON assignment.id=plan.pickup_assignment_id
    JOIN marketplace.partner_profiles partner ON partner.id=assignment.partner_profile_id
    JOIN marketplace.organisations custodian ON custodian.id=site.organisation_id
    LEFT JOIN marketplace.partner_pickup_site_approvals approval ON approval.id=plan.partner_site_approval_id
    LEFT JOIN marketplace.assisted_pickup_slot_holds hold ON hold.stock_reservation_id=stock.id
    LEFT JOIN marketplace.assisted_pickup_slots slot ON slot.id=hold.slot_id
    WHERE plan.stock_reservation_id=p_stock_reservation_id
      AND plan.customer_profile_id=customer_order.customer_profile_id
      AND plan.proof_expires_at>p_at
      AND assignment.order_id=customer_order.id AND assignment.assignment_type='PICKUP'
      AND assignment.assignment_status IN ('ACCEPTED','IN_PROGRESS')
      AND partner.organisation_id=site.organisation_id AND partner.partner_type IN ('COLLECTION','LOCAL_STORE')
      AND partner.capability_status='ACTIVE' AND site.location_status='ACTIVE'
      AND custodian.organisation_status IN ('VERIFIED','ACTIVE')
      AND lot.inventory_location_id=site.id AND lot.organisation_id=customer_order.seller_organisation_id
      AND lot.product_sku_id=sku.id AND lot.lot_status='AVAILABLE' AND sku.product_status='ACTIVE'
      AND handling.verification_status='VERIFIED' AND handling.handling_class='AMBIENT'
      AND (NOT handling.requires_lot_expiry OR lot.expires_on IS NOT NULL)
      AND (lot.expires_on IS NULL OR lot.expires_on>
           (GREATEST(p_at,slot.opens_at) AT TIME ZONE 'Asia/Kolkata')::date)
      AND CASE WHEN plan.partner_site_approval_id IS NULL
        THEN site.organisation_id=customer_order.seller_organisation_id
        ELSE approval.approval_status='VERIFIED' AND approval.seller_organisation_id=customer_order.seller_organisation_id
             AND approval.product_sku_id=sku.id AND approval.pickup_location_id=site.id
             AND approval.pickup_partner_id=partner.id AND slot.id IS NOT NULL
      END
      AND (slot.id IS NULL OR (slot.pickup_location_id=site.id AND slot.slot_status='OPEN'
        AND GREATEST(p_at,slot.opens_at)<LEAST(slot.closes_at,stock.held_until,plan.proof_expires_at)))
  );
$$;

CREATE FUNCTION marketplace.sandbox_fulfilment_hold_is_current(p_stock_reservation_id uuid, p_at timestamptz)
RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog, marketplace
AS $$
  SELECT CASE WHEN EXISTS (
    SELECT 1 FROM marketplace.assisted_pickup_plans WHERE stock_reservation_id=p_stock_reservation_id
  ) THEN
    NOT EXISTS (
      SELECT 1 FROM marketplace.fulfilment_slot_holds WHERE stock_reservation_id=p_stock_reservation_id
    ) AND marketplace.sandbox_pickup_hold_is_current(p_stock_reservation_id,p_at)
  ELSE marketplace.sandbox_delivery_hold_is_current(p_stock_reservation_id,p_at)
  END;
$$;

CREATE OR REPLACE FUNCTION marketplace.record_verified_sandbox_payment_event(
  p_payment_id uuid,
  p_provider_payment_reference text,
  p_event_id text,
  p_event_type text,
  p_occurred_at timestamptz,
  p_amount_minor bigint,
  p_currency text,
  p_event_sha256 text
) RETURNS marketplace.sandbox_payment_event_assessments
LANGUAGE plpgsql
SET search_path = pg_catalog, marketplace
AS $$
DECLARE
  v_order marketplace.orders;
  v_payment marketplace.payments;
  v_event marketplace.payment_events;
  v_assessment marketplace.sandbox_payment_event_assessments;
  v_key text;
  v_disposition text;
  v_at timestamptz;
  v_new_status text;
BEGIN
  IF p_payment_id IS NULL OR nullif(btrim(p_provider_payment_reference), '') IS NULL
     OR p_event_id IS NULL OR p_event_id !~ '^[A-Za-z0-9_-]{1,128}$'
     OR p_event_type IS NULL OR p_event_type NOT IN ('PENDING','AUTHORIZED','CAPTURED','FAILED','CANCELLED')
     OR p_occurred_at IS NULL OR p_occurred_at > clock_timestamp()
     OR p_amount_minor IS NULL OR p_amount_minor < 0
     OR p_currency IS NULL OR p_currency !~ '^[A-Z]{3}$'
     OR p_event_sha256 IS NULL OR p_event_sha256 !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'invalid_sandbox_payment_event' USING ERRCODE = '22023';
  END IF;

  -- Match the stock/slot workflow: order lock before payment-specific work.
  SELECT customer_order.* INTO STRICT v_order
    FROM marketplace.orders customer_order
    JOIN marketplace.payments payment ON payment.order_id = customer_order.id
   WHERE payment.id = p_payment_id FOR UPDATE OF customer_order;
  SELECT * INTO STRICT v_payment FROM marketplace.payments
   WHERE id = p_payment_id AND order_id = v_order.id FOR UPDATE;

  IF v_payment.payment_provider <> 'GRAMSETU_SANDBOX'
     OR v_payment.provider_payment_reference IS DISTINCT FROM p_provider_payment_reference THEN
    RAISE EXCEPTION 'sandbox_payment_reference_mismatch' USING ERRCODE = '22023';
  END IF;

  v_key := 'GRAMSETU_SANDBOX:' || p_event_id;
  INSERT INTO marketplace.payment_events
    (payment_id, provider_event_id, event_type, signature_verified, raw_event_hash)
  VALUES (v_payment.id, v_key, p_event_type, true, p_event_sha256)
  ON CONFLICT (provider_event_id) DO NOTHING
  RETURNING * INTO v_event;
  IF NOT FOUND THEN
    SELECT * INTO STRICT v_event FROM marketplace.payment_events WHERE provider_event_id = v_key;
    SELECT * INTO STRICT v_assessment FROM marketplace.sandbox_payment_event_assessments
     WHERE payment_event_id = v_event.id;
    IF v_event.payment_id <> v_payment.id OR v_event.event_type <> p_event_type
       OR NOT v_event.signature_verified OR v_event.raw_event_hash <> p_event_sha256
       OR v_assessment.occurred_at <> p_occurred_at OR v_assessment.amount_minor <> p_amount_minor
       OR v_assessment.currency <> p_currency THEN
      RAISE EXCEPTION 'conflicting_payment_event_replay' USING ERRCODE = '22023';
    END IF;
    RETURN v_assessment;
  END IF;

  v_at := clock_timestamp();
  IF v_payment.currency <> p_currency OR v_order.currency <> p_currency
     OR (v_payment.amount * 100)::bigint <> p_amount_minor
     OR (v_order.grand_total * 100)::bigint <> p_amount_minor THEN
    v_disposition := 'AMOUNT_CURRENCY_REVIEW';
  ELSIF v_payment.payment_status IN ('CAPTURED','PARTIALLY_REFUNDED','REFUNDED') THEN
    v_disposition := CASE WHEN p_event_type = 'CAPTURED'
      THEN 'DUPLICATE_CAPTURE_IGNORED' ELSE 'OUT_OF_ORDER_IGNORED' END;
  ELSIF p_event_type = 'CAPTURED' THEN
    -- A verified capture can arrive after a failure notification. Record the
    -- payment fact, and review whether fulfilment can proceed independently.
    v_new_status := 'CAPTURED';
    IF EXISTS (
      SELECT 1 FROM marketplace.payments other
      WHERE other.order_id = v_order.id AND other.id <> v_payment.id
        AND other.payment_status IN ('CAPTURED','PARTIALLY_REFUNDED','REFUNDED')
    ) THEN
      v_disposition := 'ADDITIONAL_CAPTURE_REVIEW';
    ELSIF v_order.order_status = 'PAYMENT_PENDING'
          AND EXISTS (SELECT 1 FROM marketplace.order_lines line WHERE line.order_id = v_order.id)
          AND NOT EXISTS (
            SELECT 1 FROM marketplace.order_lines line
            LEFT JOIN marketplace.stock_reservations stock ON stock.order_line_id = line.id
            WHERE line.order_id = v_order.id
              AND (stock.id IS NULL OR stock.quantity <> line.quantity
                OR stock.released_at IS NOT NULL OR stock.consumed_at IS NOT NULL OR stock.held_until <= v_at
                OR NOT marketplace.sandbox_fulfilment_hold_is_current(stock.id,v_at))
          ) THEN
      v_disposition := 'CAPTURE_WITH_ACTIVE_HOLDS';
    ELSE
      v_disposition := 'CAPTURE_WITHOUT_ACTIVE_HOLDS';
    END IF;
  ELSIF v_payment.payment_status IN ('FAILED','CANCELLED')
        OR (v_payment.payment_status = 'AUTHORIZED' AND p_event_type = 'PENDING')
        OR EXISTS (
          SELECT 1 FROM marketplace.payment_events previous
          JOIN marketplace.sandbox_payment_event_assessments assessment ON assessment.payment_event_id = previous.id
          WHERE previous.payment_id = v_payment.id AND assessment.disposition = 'STATUS_RECORDED'
            AND assessment.occurred_at > p_occurred_at
        ) THEN
    v_disposition := 'OUT_OF_ORDER_IGNORED';
  ELSE
    v_new_status := p_event_type;
    v_disposition := 'STATUS_RECORDED';
  END IF;

  IF v_new_status IS NOT NULL THEN
    UPDATE marketplace.payments SET payment_status = v_new_status WHERE id = v_payment.id;
  END IF;

  INSERT INTO marketplace.sandbox_payment_event_assessments
    (payment_event_id, occurred_at, amount_minor, currency, disposition)
  VALUES (v_event.id, p_occurred_at, p_amount_minor, p_currency, v_disposition)
  RETURNING * INTO v_assessment;
  RETURN v_assessment;
END;
$$;

REVOKE ALL ON FUNCTION marketplace.sandbox_delivery_hold_is_current(uuid,timestamptz),
  marketplace.sandbox_pickup_hold_is_current(uuid,timestamptz),
  marketplace.sandbox_fulfilment_hold_is_current(uuid,timestamptz)
  FROM PUBLIC, anonymous, authenticated;

COMMIT;
