-- Compare independently eligible village centres without changing the assisted purchase.
BEGIN;

CREATE FUNCTION marketplace.gaon_saathi_current_pickup_terms(p_order_id uuid,p_stock_id uuid)
RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,marketplace AS $$
  SELECT jsonb_build_object('slot_id',slot.id,'site',site.location_name,'operator',operator.public_name,
    'opens_at',slot.opens_at,'closes_at',slot.closes_at,'pickup_fee',o.delivery_fee,'total',o.grand_total,'currency',o.currency)
    FROM marketplace.orders o
    JOIN marketplace.order_lines line ON line.order_id=o.id
    JOIN marketplace.stock_reservations stock ON stock.id=p_stock_id AND stock.order_line_id=line.id
    JOIN marketplace.assisted_pickup_slot_holds hold ON hold.stock_reservation_id=stock.id
    JOIN marketplace.assisted_pickup_slots slot ON slot.id=hold.slot_id
    JOIN marketplace.inventory_locations site ON site.id=slot.pickup_location_id
    JOIN marketplace.organisations operator ON operator.id=site.organisation_id
   WHERE o.id=p_order_id;
$$;
REVOKE ALL ON FUNCTION marketplace.gaon_saathi_current_pickup_terms(uuid,uuid) FROM PUBLIC,anonymous,authenticated;

CREATE FUNCTION marketplace.list_my_gaon_saathi_alternate_pickup_quotes(p_order_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
DECLARE
  v_order record;
  v_origin marketplace.gaon_saathi_assisted_drafts;
  v_current jsonb;
  v_line marketplace.order_lines;
  v_deadline timestamptz;
  v_options jsonb;
  v_checked_at timestamptz;
BEGIN
  SELECT * INTO STRICT v_order FROM marketplace.lock_gaon_saathi_sandbox_order_context(p_order_id);
  IF v_order.buyer_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'gaon_saathi_sandbox_order_unavailable' USING ERRCODE='42501';
  END IF;
  IF NOT marketplace.sandbox_pickup_window_can_change(p_order_id,v_order.order_status) OR NOT EXISTS (
    SELECT 1 FROM marketplace.partner_assignments assignment
     WHERE assignment.id=v_order.pickup_assignment_id AND assignment.assignment_status='ACCEPTED'
  ) THEN
    RETURN NULL;
  END IF;
  PERFORM marketplace.require_gaon_pickup_replacement_operator(v_order.pickup_location_id);
  PERFORM marketplace.require_gaon_saathi_sandbox_stock_hold(v_order.stock_id);
  SELECT * INTO STRICT v_line FROM marketplace.order_lines WHERE id=v_order.line_id;
  SELECT draft.* INTO v_origin
    FROM marketplace.gaon_saathi_sandbox_order_submissions submission
    JOIN marketplace.gaon_saathi_order_drafts order_draft ON order_draft.id=submission.order_draft_id
    JOIN marketplace.gaon_saathi_checkout_drafts checkout ON checkout.id=order_draft.checkout_id
    JOIN marketplace.gaon_saathi_assisted_drafts draft ON draft.id=checkout.request_id
    JOIN marketplace.consent_records consent ON consent.id=draft.consent_record_id
      AND consent.user_id=draft.customer_user_id AND consent.purpose='GAON_SAATHI_DRAFT_REVIEW'
   WHERE submission.order_id=p_order_id AND draft.customer_user_id=v_order.buyer_id
     AND draft.request_kind='supplies' AND consent.consent_state='GRANTED'
     AND checkout.terms->>'pickup_location_id'=v_order.pickup_location_id::text
     AND checkout.terms->>'listing_id'=v_line.seller_listing_id::text
     AND checkout.terms->>'product_sku_id'=v_line.product_sku_id::text
   FOR SHARE OF draft,consent;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'gaon_saathi_checkout_consent_required' USING ERRCODE='55000';
  END IF;
  IF marketplace.lock_eligible_gaon_saathi_draft_policy(v_origin,v_origin.operator_user_id)
     IS DISTINCT FROM v_origin.site_policy_version THEN
    RAISE EXCEPTION 'gaon_saathi_draft_policy_changed' USING ERRCODE='55000';
  END IF;
  IF v_line.quantity IS DISTINCT FROM v_origin.quantity::numeric THEN
    RAISE EXCEPTION 'gaon_saathi_checkout_terms_changed' USING ERRCODE='55000';
  END IF;

  SELECT LEAST(stock.held_until,plan.proof_expires_at)
    INTO STRICT v_deadline
    FROM marketplace.stock_reservations stock
    JOIN marketplace.assisted_pickup_plans plan ON plan.stock_reservation_id=stock.id
   WHERE stock.id=v_order.stock_id;
  v_current := marketplace.gaon_saathi_current_pickup_terms(p_order_id,v_order.stock_id);

  v_checked_at := clock_timestamp();
  SELECT COALESCE(jsonb_agg(candidate.option ORDER BY candidate.opens_at,candidate.slot_id,candidate.offer_id),'[]'::jsonb)
    INTO v_options
    FROM (
      SELECT slot.opens_at,slot.id AS slot_id,offer.id AS offer_id,
             jsonb_build_object('site',terms.offer->'pickup_location_name','operator',operator.public_name,
               'opens_at',slot.opens_at,'closes_at',slot.closes_at,'pickup_fee',fee.pickup_fee,
               'total',(terms.offer->>'item_subtotal')::numeric+fee.tax_total+fee.pickup_fee,
               'currency',terms.offer->'currency') AS option
        FROM marketplace.active_gaon_saathi_request_approvals approval
        JOIN marketplace.organisations operator ON operator.id=approval.organisation_id
        JOIN marketplace.gaon_saathi_checkout_offers offer ON offer.request_approval_id=approval.id
        JOIN marketplace.seller_listings listing ON listing.id=offer.listing_id
          AND listing.id=v_line.seller_listing_id AND listing.product_sku_id=v_line.product_sku_id
          AND listing.organisation_id=v_order.seller_id
        JOIN marketplace.gaon_saathi_sandbox_checkout_fees fee ON fee.offer_id=offer.id AND fee.enabled
        JOIN marketplace.assisted_pickup_slots slot ON slot.pickup_location_id=approval.site_location_id
        CROSS JOIN LATERAL (
          SELECT marketplace.lock_gaon_saathi_listed_offer(approval.id,offer.id,v_origin.quantity) AS offer
          OFFSET 0
        ) terms
       WHERE approval.lgd_district_code=v_origin.lgd_district_code AND approval.request_kind=v_origin.request_kind
         AND approval.item_code=v_origin.item_code AND approval.site_location_id<>v_order.pickup_location_id
         AND slot.slot_status='OPEN' AND marketplace.pickup_public_remaining(slot)>0
         AND slot.closes_at>v_checked_at AND v_deadline>v_checked_at+interval '1 minute'
         AND slot.closes_at<=v_deadline-interval '1 minute'
         AND terms.offer->>'listing_id'=v_line.seller_listing_id::text
         AND terms.offer->>'product_sku_id'=v_line.product_sku_id::text
         AND terms.offer->>'pickup_location_id'=approval.site_location_id::text
         AND slot.closes_at>clock_timestamp() AND v_deadline>clock_timestamp()+interval '1 minute'
         AND fee.tax_total<>'NaN'::numeric AND fee.pickup_fee<>'NaN'::numeric
         AND (terms.offer->>'item_subtotal')::numeric+fee.tax_total+fee.pickup_fee<=9999999999.99
         AND EXISTS (
           SELECT 1 FROM marketplace.gaon_saathi_operator_site_assignments assignment
             JOIN marketplace.organisation_members member ON member.id=assignment.organisation_member_id
            WHERE assignment.site_location_id=approval.site_location_id AND member.organisation_id=approval.organisation_id
              AND assignment.revoked_at IS NULL AND member.membership_status='ACTIVE'
              AND member.member_role='PARTNER_OPERATOR' AND member.user_id<>v_order.buyer_id
         )
         AND EXISTS (
           SELECT 1 FROM marketplace.inventory_lots lot
             JOIN marketplace.fulfilment_handling_policies handling ON handling.product_sku_id=lot.product_sku_id
            WHERE lot.organisation_id=v_order.seller_id AND lot.product_sku_id=v_line.product_sku_id
              AND lot.inventory_location_id=approval.site_location_id AND lot.lot_status='AVAILABLE'
              AND lot.quantity_available>=v_origin.quantity AND lot.quantity_available<>'NaN'::numeric
              AND (NOT handling.requires_lot_expiry OR lot.expires_on IS NOT NULL)
              AND (lot.expires_on IS NULL OR lot.expires_on>(v_deadline AT TIME ZONE 'Asia/Kolkata')::date)
         )
       ORDER BY slot.opens_at,slot.id,offer.id LIMIT 20
    ) candidate;
  RETURN jsonb_build_object('current',v_current,'options',v_options);
END;
$$;

REVOKE ALL ON FUNCTION marketplace.list_my_gaon_saathi_alternate_pickup_quotes(uuid) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.list_my_gaon_saathi_alternate_pickup_quotes(uuid) TO authenticated;

COMMIT;
