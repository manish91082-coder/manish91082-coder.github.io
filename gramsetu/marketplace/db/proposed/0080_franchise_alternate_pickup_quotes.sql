-- Show other centres for an existing, unpaid city pickup without changing its booking.
BEGIN;

DO $migration$
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'franchise_sandbox_only' USING ERRCODE='42501';
  END IF;
END;
$migration$;

CREATE FUNCTION marketplace.list_my_franchise_alternate_pickup_quotes(p_order_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp
AS $$
DECLARE
  v_order record;
  v_current jsonb;
  v_listing uuid;
  v_quantity integer;
  v_sku uuid;
  v_options jsonb;
  v_deadline timestamptz;
BEGIN
  SELECT * INTO STRICT v_order FROM marketplace.lock_franchise_sandbox_pickup_context(p_order_id);
  IF v_order.buyer_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'franchise_sandbox_order_unavailable' USING ERRCODE='42501';
  END IF;
  IF NOT marketplace.sandbox_pickup_window_can_change(p_order_id,v_order.order_status) OR NOT EXISTS (
    SELECT 1 FROM marketplace.partner_assignments assignment
     WHERE assignment.id=v_order.assignment_id AND assignment.assignment_status='ACCEPTED'
  ) THEN
    RETURN NULL;
  END IF;
  PERFORM marketplace.require_franchise_sandbox_pickup_counter(v_order.approval_id,v_order.site_id,NULL);
  PERFORM marketplace.require_gaon_saathi_sandbox_stock_hold(v_order.stock_id);

  SELECT line.seller_listing_id,line.quantity::integer,line.product_sku_id,
         LEAST(stock.held_until,plan.proof_expires_at),
         jsonb_build_object('slot_id',slot.id,'site',site.location_name,'opens_at',slot.opens_at,'closes_at',slot.closes_at,
           'operator',submission.reviewed_quote->'pickup_operator_name','pickup_fee',o.delivery_fee,'total',o.grand_total,'currency',o.currency)
    INTO STRICT v_listing,v_quantity,v_sku,v_deadline,v_current
    FROM marketplace.franchise_sandbox_pickup_submissions submission
    JOIN marketplace.orders o ON o.id=submission.order_id
    JOIN marketplace.stock_reservations stock ON stock.id=v_order.stock_id
    JOIN marketplace.order_lines line ON line.id=stock.order_line_id AND line.order_id=o.id
      AND line.product_sku_id=(submission.reviewed_quote->>'product_sku_id')::uuid
      AND line.seller_listing_id=(submission.reviewed_quote->>'listing_id')::uuid
      AND line.quantity=(submission.reviewed_quote->>'quantity')::integer
    JOIN marketplace.assisted_pickup_plans plan ON plan.stock_reservation_id=stock.id
    JOIN marketplace.assisted_pickup_slot_holds hold ON hold.stock_reservation_id=stock.id
    JOIN marketplace.assisted_pickup_slots slot ON slot.id=hold.slot_id
    JOIN marketplace.inventory_locations site ON site.id=slot.pickup_location_id
   WHERE o.id=p_order_id;

  SELECT COALESCE(jsonb_agg(option ORDER BY opens_at,slot_id,approval_id),'[]'::jsonb)
    INTO v_options
    FROM (
      SELECT slot.opens_at,slot.id AS slot_id,pickup.id AS approval_id,
             jsonb_build_object('site',quote.terms->'pickup_site_name','opens_at',slot.opens_at,
               'closes_at',slot.closes_at,'operator',quote.terms->'pickup_operator_name',
               'pickup_fee',quote.terms->'pickup_fee',
               'total',quote.terms->'grand_total','currency',quote.terms->'currency','quote',quote.terms) AS option
        FROM marketplace.franchise_sandbox_pickup_terms terms
        JOIN marketplace.partner_pickup_site_approvals pickup ON pickup.id=terms.pickup_approval_id
        JOIN marketplace.assisted_pickup_slots slot ON slot.pickup_location_id=pickup.pickup_location_id
        CROSS JOIN LATERAL (
          SELECT marketplace.franchise_sandbox_pickup_quote(v_listing,pickup.id,slot.id,v_quantity) AS terms
          OFFSET 0
        ) quote
       WHERE terms.listing_id=v_listing AND terms.enabled AND pickup.pickup_location_id<>v_order.site_id
         AND pickup.seller_organisation_id=v_order.seller_id AND pickup.product_sku_id=v_sku
         AND slot.slot_status='OPEN' AND slot.remaining_capacity>0 AND quote.terms IS NOT NULL
         AND slot.closes_at<=v_deadline-interval '1 minute'
         AND v_deadline>clock_timestamp()+interval '1 minute'
         AND EXISTS (
           SELECT 1 FROM marketplace.inventory_lots lot
             JOIN marketplace.fulfilment_handling_policies handling ON handling.product_sku_id=lot.product_sku_id
            WHERE lot.organisation_id=pickup.seller_organisation_id AND lot.product_sku_id=pickup.product_sku_id
              AND lot.inventory_location_id=pickup.pickup_location_id AND lot.lot_status='AVAILABLE'
              AND lot.quantity_available>=v_quantity AND lot.quantity_available<>'NaN'::numeric
              AND (NOT handling.requires_lot_expiry OR lot.expires_on IS NOT NULL)
              AND (lot.expires_on IS NULL OR lot.expires_on>
                ((clock_timestamp()+interval '10 minutes') AT TIME ZONE 'Asia/Kolkata')::date)
         )
         AND EXISTS (
           SELECT 1 FROM marketplace.franchise_sandbox_pickup_counter_assignments assignment
             JOIN marketplace.organisation_members member ON member.id=assignment.organisation_member_id
             JOIN marketplace.inventory_locations site ON site.id=pickup.pickup_location_id
               AND site.organisation_id=member.organisation_id
            WHERE assignment.pickup_approval_id=pickup.id AND assignment.revoked_at IS NULL
              AND member.membership_status='ACTIVE' AND member.member_role='PARTNER_OPERATOR'
         )
       ORDER BY slot.opens_at,slot.id,pickup.id LIMIT 20
    ) eligible;
  RETURN jsonb_build_object('current',v_current,'options',v_options);
END;
$$;

REVOKE ALL ON FUNCTION marketplace.list_my_franchise_alternate_pickup_quotes(uuid) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.list_my_franchise_alternate_pickup_quotes(uuid) TO authenticated;

COMMIT;
