-- Actor-scoped P0 seller work and synthetic intake review.
BEGIN;

CREATE FUNCTION marketplace.list_franchise_p0_seller_queue()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' OR auth.uid() IS NULL THEN
    RAISE EXCEPTION 'franchise_sandbox_seller_required' USING ERRCODE='42501';
  END IF;
  RETURN (SELECT COALESCE(jsonb_agg(to_jsonb(work) ORDER BY work.order_id),'[]'::jsonb) FROM (
    SELECT o.id AS order_id,line.product_name_snapshot AS product_name,line.quantity,o.order_status AS status,
      hold.quantity AS held_quantity,
      (SELECT COALESCE(sum(lot.quantity_available),0) FROM marketplace.inventory_lots lot
       WHERE lot.organisation_id=o.seller_organisation_id AND lot.product_sku_id=line.product_sku_id
         AND lot.inventory_location_id=plan.pickup_location_id AND lot.lot_status='AVAILABLE'
         AND (lot.expires_on IS NULL OR lot.expires_on>(statement_timestamp() AT TIME ZONE 'Asia/Kolkata')::date)
      ) AS available_quantity,
      EXISTS (SELECT 1 FROM marketplace.franchise_p0_order_decisions decision
              WHERE decision.order_id=o.id AND decision.decision='ACCEPT') AS accepted
    FROM marketplace.franchise_p0_orders p0
    JOIN marketplace.orders o ON o.id=p0.order_id
    JOIN marketplace.organisations seller ON seller.id=o.seller_organisation_id AND seller.organisation_status IN ('ACTIVE','VERIFIED')
    JOIN marketplace.organisation_members actor ON actor.organisation_id=seller.id AND actor.user_id=auth.uid()
      AND actor.membership_status='ACTIVE' AND actor.member_role IN ('OWNER','ADMIN')
    JOIN marketplace.order_lines line ON line.order_id=o.id
    JOIN marketplace.stock_reservations hold ON hold.order_line_id=line.id
    JOIN marketplace.assisted_pickup_plans plan ON plan.stock_reservation_id=hold.id
    WHERE o.order_status IN ('ORDER_CREATED','PAYMENT_PENDING','PACKED')
      AND hold.released_at IS NULL AND hold.consumed_at IS NULL AND hold.held_until>statement_timestamp()
    ORDER BY o.created_at DESC,o.id LIMIT 10
  ) work);
END;
$$;

CREATE FUNCTION marketplace.list_franchise_p0_intake_queue()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' OR NOT (
      marketplace.has_platform_role('VERIFIER') OR marketplace.has_platform_role('OPERATIONS_ADMIN')
      OR marketplace.has_platform_role('SUPER_ADMIN')) THEN
    RAISE EXCEPTION 'REVIEWER_REQUIRED' USING ERRCODE='42501';
  END IF;
  RETURN (SELECT COALESCE(jsonb_agg(to_jsonb(work) ORDER BY work.submitted_at DESC,work.intake_id),'[]'::jsonb) FROM (
    SELECT p0.intake_id,p0.role,intake.application_status AS status,intake.submitted_at
    FROM marketplace.franchise_p0_intake_documents p0
    JOIN marketplace.registration_intakes intake ON intake.id=p0.intake_id
    ORDER BY intake.submitted_at DESC,p0.intake_id LIMIT 20
  ) work);
END;
$$;

CREATE FUNCTION marketplace.start_franchise_p0_intake_review(p_intake_id uuid,p_request_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' OR NOT EXISTS (
      SELECT 1 FROM marketplace.franchise_p0_intake_documents WHERE intake_id=p_intake_id AND applicant_id<>auth.uid()) THEN
    RAISE EXCEPTION 'franchise_p0_intake_unavailable' USING ERRCODE='42501';
  END IF;
  RETURN marketplace.review_registration(p_intake_id,'STARTED_REVIEW','REVIEW_STARTED',p_request_id,
    '{"review_checklist_version":"P0-CITY-INTAKE-1"}'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION marketplace.list_franchise_p0_seller_queue(),
  marketplace.list_franchise_p0_intake_queue(),
  marketplace.start_franchise_p0_intake_review(uuid,uuid) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.list_franchise_p0_seller_queue(),
  marketplace.list_franchise_p0_intake_queue(),
  marketplace.start_franchise_p0_intake_review(uuid,uuid) TO authenticated;

COMMIT;
