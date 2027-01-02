-- Read-only, rule-based work suggestions for disposable seller and Operations workspaces.
BEGIN;
DO $$
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'workspace_suggestions_require_disposable_database' USING ERRCODE='42501';
  END IF;
END;
$$;

CREATE TABLE marketplace.suggestion_test_pickup_districts (
  location_id uuid PRIMARY KEY REFERENCES marketplace.inventory_locations(id),
  district_code text NOT NULL REFERENCES marketplace.demand_signal_test_districts(code)
);
ALTER TABLE marketplace.suggestion_test_pickup_districts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.suggestion_test_pickup_districts FROM PUBLIC,anonymous,authenticated;

CREATE FUNCTION marketplace.list_my_seller_test_suggestions()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE
  v_now timestamptz := statement_timestamp();
  v_orgs jsonb;
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' OR auth.uid() IS NULL THEN
    RAISE EXCEPTION 'seller_suggestions_scope_required' USING ERRCODE='42501';
  END IF;

  WITH owned AS (
    SELECT org.id,org.public_name
      FROM marketplace.organisation_members member
      JOIN marketplace.organisations org ON org.id=member.organisation_id
      JOIN marketplace.seller_profiles seller ON seller.organisation_id=org.id
     WHERE member.user_id=auth.uid() AND member.membership_status='ACTIVE' AND member.member_role IN ('OWNER','ADMIN')
       AND org.organisation_status IN ('ACTIVE','VERIFIED') AND seller.verification_status='VERIFIED'
     ORDER BY org.public_name,org.id LIMIT 20
  ), summaries AS (
    SELECT o.id,o.public_name,stock.listed,stock.low_stock,stock.stock_unknown,orders.awaiting,orders.delivered
    FROM owned o
    CROSS JOIN LATERAL (
      SELECT count(*) AS listed,count(*) FILTER (WHERE observed.units<3) AS low_stock,
             count(*) FILTER (WHERE observed.units IS NULL) AS stock_unknown
      FROM marketplace.seller_listings listing
      JOIN marketplace.product_skus sku ON sku.id=listing.product_sku_id AND sku.product_status='ACTIVE'
      CROSS JOIN LATERAL (
        SELECT sum(lot.quantity_available) AS units
          FROM marketplace.inventory_lots lot
          JOIN marketplace.inventory_locations location ON location.id=lot.inventory_location_id AND location.location_status='ACTIVE'
         WHERE lot.organisation_id=o.id AND lot.product_sku_id=sku.id AND lot.lot_status='AVAILABLE'
           AND (lot.expires_on IS NULL OR lot.expires_on>(v_now AT TIME ZONE 'Asia/Kolkata')::date)
      ) observed
      WHERE listing.organisation_id=o.id AND listing.listing_status='PUBLISHED'
    ) stock
    CROSS JOIN LATERAL (
      SELECT count(*) FILTER (WHERE order_status IN ('ORDER_CREATED','PAYMENT_PENDING')) AS awaiting,
             count(*) FILTER (WHERE order_status='DELIVERED' AND created_at>=v_now-interval '30 days') AS delivered
      FROM marketplace.orders WHERE seller_organisation_id=o.id
    ) orders
  )
  SELECT jsonb_agg(jsonb_build_object('seller',public_name,'listed',listed,'low_stock',low_stock,'stock_unknown',stock_unknown,
         'awaiting',awaiting,'delivered',delivered,'basis','RECORDED_TEST_DATA') ORDER BY public_name,id)
    INTO v_orgs FROM summaries;
  IF v_orgs IS NULL THEN RAISE EXCEPTION 'seller_suggestions_scope_required' USING ERRCODE='42501'; END IF;
  RETURN jsonb_build_object('observed_at',v_now,'sellers',v_orgs);
END;
$$;

CREATE FUNCTION marketplace.list_ops_test_workspace_suggestions()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE
  v_now timestamptz := statement_timestamp();
  v_demand jsonb;
  v_districts jsonb;
BEGIN
  -- This call requires the active Operations role and a current district assignment.
  v_demand := marketplace.list_ops_test_demand_signals();
  SELECT jsonb_agg(jsonb_build_object('district',district.label_hi,'open_slots',capacity.open_slots,
         'remaining',capacity.remaining,'basis',CASE WHEN capacity.open_slots=0 THEN 'NO_RECORDED_SLOTS' ELSE 'RECORDED_TEST_DATA' END)
         ORDER BY district.code)
    INTO v_districts
    FROM marketplace.demand_signal_test_scopes scope
    JOIN marketplace.demand_signal_test_districts district ON district.code=scope.district_code
    CROSS JOIN LATERAL (
      SELECT count(slot.id) AS open_slots,sum(slot.remaining_capacity) AS remaining
      FROM marketplace.suggestion_test_pickup_districts mapped
      JOIN marketplace.inventory_locations site ON site.id=mapped.location_id AND site.location_status='ACTIVE'
      JOIN marketplace.assisted_pickup_slots slot ON slot.pickup_location_id=site.id AND slot.slot_status='OPEN'
        AND slot.closes_at>v_now AND slot.opens_at<v_now+interval '24 hours'
      WHERE mapped.district_code=district.code
    ) capacity
    WHERE scope.operator_id=auth.uid() AND scope.valid_until>v_now;
  RETURN jsonb_build_object('observed_at',v_now,'districts',coalesce(v_districts,'[]'::jsonb),'demand',v_demand);
END;
$$;

REVOKE ALL ON FUNCTION marketplace.list_my_seller_test_suggestions(),marketplace.list_ops_test_workspace_suggestions()
  FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.list_my_seller_test_suggestions(),marketplace.list_ops_test_workspace_suggestions()
  TO authenticated;
COMMIT;
