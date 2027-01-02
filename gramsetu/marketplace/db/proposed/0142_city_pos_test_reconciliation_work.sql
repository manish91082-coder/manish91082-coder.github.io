-- Disposable POS work view and independently confirmed reconciliation only.
-- No terminal enrolment, offline sale, payment, or credential/marker exposure.
BEGIN;
DO $$ BEGIN
 IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
  RAISE EXCEPTION 'city_pos_disposable_only' USING ERRCODE='42501';
 END IF;
END $$;

CREATE FUNCTION marketplace.list_city_pos_test_reconciliation_work(p_role text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE v_actor uuid:=auth.uid(); v_rows jsonb;
BEGIN
 IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' OR v_actor IS NULL THEN
  RAISE EXCEPTION 'city_pos_review_scope_required' USING ERRCODE='42501';
 END IF;
 IF p_role='SELLER' THEN
   IF NOT EXISTS(SELECT 1 FROM marketplace.organisation_members m
     JOIN marketplace.organisations o ON o.id=m.organisation_id
     JOIN marketplace.seller_profiles sp ON sp.organisation_id=o.id
     WHERE m.user_id=v_actor AND m.membership_status='ACTIVE'
      AND m.member_role IN ('OWNER','ADMIN','SELLER_OPERATOR','INVENTORY_OPERATOR')
      AND o.organisation_status IN ('VERIFIED','ACTIVE') AND sp.verification_status='VERIFIED') THEN
     RAISE EXCEPTION 'city_pos_review_scope_required' USING ERRCODE='42501';
   END IF;
 ELSIF p_role='OPS' THEN
   IF NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=v_actor
      AND platform_role IN ('OPERATIONS_ADMIN','SUPER_ADMIN') AND revoked_at IS NULL) THEN
     RAISE EXCEPTION 'city_pos_review_scope_required' USING ERRCODE='42501';
   END IF;
 ELSE RAISE EXCEPTION 'city_pos_review_scope_required' USING ERRCODE='42501';
 END IF;
 SELECT coalesce(jsonb_agg(entry ORDER BY priority,allocated_at,id),'[]'::jsonb) INTO v_rows FROM (
  SELECT a.id,a.allocated_at,CASE WHEN c.id IS NULL THEN 0 ELSE 1 END priority,
   jsonb_build_object('allotment_id',a.id,'product_name',sku.product_name,'site_name',loc.location_name,
    'allocated_quantity',a.quantity,'recorded_quantity',receipts.recorded,
    'held_unreconciled_quantity',CASE WHEN c.id IS NULL THEN a.quantity-receipts.recorded ELSE 0 END,
    'returned_quantity',CASE WHEN c.id IS NOT NULL THEN c.physical_quantity ELSE 0 END,
    'status',CASE WHEN c.id IS NOT NULL THEN 'CLOSED'
      WHEN t.queue_marker_id IS NULL THEN 'ENROLMENT_REVIEW_REQUIRED'
      WHEN t.terminal_status<>'ACTIVE' THEN 'SUSPENDED_REVIEW_REQUIRED'
      WHEN NOT marketplace.city_pos_test_allocated_operator_active(a.id,a.operator_user_id) THEN 'OPERATOR_SCOPE_REVIEW_REQUIRED'
      WHEN receipts.recorded<a.quantity AND (lot.lot_status<>'AVAILABLE' OR lot.expires_on IS NOT NULL OR lot.quantity_available+a.quantity-receipts.recorded>lot.quantity_received) THEN 'LOT_REVIEW_REQUIRED'
      ELSE 'PHYSICAL_COUNT_REQUIRED' END,
    'can_reconcile',p_role='OPS' AND a.operator_user_id<>v_actor AND c.id IS NULL
      AND t.queue_marker_id IS NOT NULL
      AND t.terminal_status='ACTIVE' AND marketplace.city_pos_test_allocated_operator_active(a.id,a.operator_user_id)
      AND receipts.recorded BETWEEN 0 AND a.quantity
      AND (a.quantity=receipts.recorded OR (lot.lot_status='AVAILABLE' AND lot.expires_on IS NULL
        AND lot.quantity_available+a.quantity-receipts.recorded<=lot.quantity_received))) AS entry
   FROM marketplace.city_pos_stock_allotments a
   JOIN marketplace.city_pos_test_terminal_allocations b ON b.allotment_id=a.id
   JOIN marketplace.city_pos_test_terminals t ON t.id=b.terminal_id AND t.operator_user_id=a.operator_user_id
   JOIN marketplace.inventory_lots lot ON lot.id=a.inventory_lot_id
   JOIN marketplace.inventory_locations loc ON loc.id=lot.inventory_location_id
   JOIN marketplace.product_skus sku ON sku.id=lot.product_sku_id
   LEFT JOIN marketplace.city_pos_test_closures c ON c.allotment_id=a.id
   CROSS JOIN LATERAL(SELECT coalesce(sum(r.quantity),0)::integer AS recorded
     FROM marketplace.city_pos_synthetic_receipts r WHERE r.allotment_id=a.id) receipts
   WHERE p_role='OPS' OR (a.operator_user_id=v_actor AND marketplace.city_pos_test_allocated_operator_active(a.id,v_actor))
   ORDER BY CASE WHEN c.id IS NULL THEN 0 ELSE 1 END,a.allocated_at,a.id LIMIT 20
 ) scoped;
 RETURN jsonb_build_object('synthetic_only',true,'actor_id',v_actor,'role',p_role,'rows',v_rows);
END $$;

CREATE FUNCTION marketplace.confirm_city_pos_test_reconciliation(
 p_allotment uuid,p_close_id uuid,p_expected_allocated integer,p_expected_recorded integer,
 p_physical_count integer,p_evidence_ref uuid,p_confirmed boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE v_actor uuid:=auth.uid(); v_allocation marketplace.city_pos_stock_allotments;
 v_terminal marketplace.city_pos_test_terminals; v_recorded integer;
 v_prior marketplace.city_pos_test_closures;
BEGIN
 IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' OR v_actor IS NULL THEN
  RAISE EXCEPTION 'city_pos_review_scope_required' USING ERRCODE='42501';
 END IF;
 -- Lock current role and allocation in the same transaction as the existing
 -- receipt/closure lock, so revocation and late receipt cannot race the review.
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=v_actor
  AND platform_role IN ('OPERATIONS_ADMIN','SUPER_ADMIN') AND revoked_at IS NULL FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_pos_review_scope_required' USING ERRCODE='42501'; END IF;
 IF p_allotment IS NULL OR p_close_id IS NULL OR p_evidence_ref IS NULL
    OR p_expected_allocated IS NULL OR p_expected_allocated NOT BETWEEN 1 AND 1000
    OR p_expected_recorded IS NULL OR p_expected_recorded NOT BETWEEN 0 AND p_expected_allocated
    OR p_physical_count IS NULL OR p_physical_count NOT BETWEEN 0 AND 1000 OR p_confirmed IS DISTINCT FROM true THEN
  RAISE EXCEPTION 'city_pos_review_confirmation_required' USING ERRCODE='22023';
 END IF;
 SELECT a.* INTO v_allocation FROM marketplace.city_pos_stock_allotments a
   JOIN marketplace.city_pos_test_terminal_allocations b ON b.allotment_id=a.id
   WHERE a.id=p_allotment FOR UPDATE OF a;
 IF NOT FOUND OR v_allocation.operator_user_id=v_actor THEN
  RAISE EXCEPTION 'city_pos_review_independent_ops_required' USING ERRCODE='42501';
 END IF;
 SELECT coalesce(sum(quantity),0)::integer INTO v_recorded FROM marketplace.city_pos_synthetic_receipts WHERE allotment_id=p_allotment;
 IF v_allocation.quantity<>p_expected_allocated OR v_recorded<>p_expected_recorded THEN
  RAISE EXCEPTION 'city_pos_review_stale_or_missing_receipts' USING ERRCODE='55000';
 END IF;
 SELECT * INTO v_prior FROM marketplace.city_pos_test_closures WHERE allotment_id=p_allotment;
 IF FOUND THEN
   -- Exact retry remains authorized even if the terminal was later suspended.
   RETURN marketplace.close_city_pos_test_terminal_allotment(p_close_id,p_allotment,v_actor,p_physical_count,p_evidence_ref,p_confirmed);
 END IF;
 SELECT t.* INTO v_terminal FROM marketplace.city_pos_test_terminal_allocations b
  JOIN marketplace.city_pos_test_terminals t ON t.id=b.terminal_id AND t.operator_user_id=v_allocation.operator_user_id
  WHERE b.allotment_id=p_allotment FOR SHARE OF t;
 IF NOT FOUND OR v_terminal.queue_marker_id IS NULL OR v_terminal.terminal_status<>'ACTIVE' THEN
  RAISE EXCEPTION 'city_pos_review_terminal_evidence_required' USING ERRCODE='55000';
 END IF;
 -- Revalidate and lock current seller membership and organisation authority.
 PERFORM 1 FROM marketplace.inventory_lots lot
  JOIN marketplace.organisations org ON org.id=lot.organisation_id
  JOIN marketplace.seller_profiles sp ON sp.organisation_id=org.id
  JOIN marketplace.organisation_members m ON m.organisation_id=org.id AND m.user_id=v_allocation.operator_user_id
  WHERE lot.id=v_allocation.inventory_lot_id AND org.organisation_status IN ('VERIFIED','ACTIVE')
    AND sp.verification_status='VERIFIED' AND m.membership_status='ACTIVE'
    AND m.member_role IN ('OWNER','ADMIN','SELLER_OPERATOR','INVENTORY_OPERATOR') FOR SHARE OF org,sp,m;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_pos_review_terminal_evidence_required' USING ERRCODE='55000'; END IF;
 -- Independent count MUST account for known receipts; never auto-derive it.
 RETURN marketplace.close_city_pos_test_terminal_allotment(p_close_id,p_allotment,v_actor,p_physical_count,p_evidence_ref,p_confirmed);
END $$;

REVOKE ALL ON FUNCTION marketplace.list_city_pos_test_reconciliation_work(text),
 marketplace.confirm_city_pos_test_reconciliation(uuid,uuid,integer,integer,integer,uuid,boolean)
 FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.list_city_pos_test_reconciliation_work(text),
 marketplace.confirm_city_pos_test_reconciliation(uuid,uuid,integer,integer,integer,uuid,boolean) TO authenticated;
COMMIT;
