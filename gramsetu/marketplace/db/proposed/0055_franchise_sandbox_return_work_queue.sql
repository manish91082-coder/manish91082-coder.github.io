-- Scoped seller and counter queues for city pickup returns in disposable QA.
BEGIN;
CREATE FUNCTION marketplace.list_franchise_sandbox_return_work(p_workspace text,p_limit integer DEFAULT 10)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_work jsonb;
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'franchise_sandbox_only' USING ERRCODE='42501';
  END IF;
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'franchise_sandbox_return_work_unavailable' USING ERRCODE='42501';
  END IF;
  IF p_workspace IS NULL OR p_workspace NOT IN ('SELLER','COUNTER') OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 20 THEN
    RAISE EXCEPTION 'franchise_sandbox_invalid_work_queue' USING ERRCODE='22023';
  END IF;

  SELECT COALESCE(jsonb_agg(work.summary ORDER BY work.actionable DESC,work.created_at DESC,work.id DESC),'[]'::jsonb)
    INTO v_work
    FROM (
      SELECT item.created_at,item.id,
             (p_workspace='SELLER' AND item.return_status='REQUESTED')
                OR (p_workspace='COUNTER' AND item.return_status='APPROVED') AS actionable,
             jsonb_build_object(
               'return_id',item.id,'order_id',o.id,'status',item.return_status,
               'product_name',line.product_name_snapshot,'pickup_site',site.location_name,
               'requested_quantity',request.requested_quantity,
               'approved_quantity',item.approved_receipt_quantity,
               'received_quantity',receipt.quantity
             ) || CASE WHEN p_workspace='SELLER'
                  THEN jsonb_build_object('reason',item.return_reason) ELSE '{}'::jsonb END AS summary
        FROM marketplace.franchise_sandbox_pickup_return_requests request
        JOIN marketplace.returns item ON item.id=request.return_id
        JOIN marketplace.franchise_sandbox_pickup_submissions submission ON submission.order_id=item.order_id
        JOIN marketplace.orders o ON o.id=submission.order_id AND o.customer_profile_id=item.customer_profile_id
        JOIN marketplace.order_lines line ON line.id=item.order_line_id AND line.order_id=o.id
        JOIN marketplace.stock_reservations stock ON stock.order_line_id=line.id
        JOIN marketplace.assisted_pickup_plans plan ON plan.stock_reservation_id=stock.id
          AND plan.partner_site_approval_id=submission.pickup_approval_id
        JOIN marketplace.inventory_locations site ON site.id=plan.pickup_location_id
        JOIN marketplace.partner_pickup_site_approvals approval ON approval.id=submission.pickup_approval_id
          AND approval.pickup_location_id=site.id
        LEFT JOIN marketplace.return_receipts receipt ON receipt.return_id=item.id
       WHERE CASE p_workspace
         WHEN 'SELLER' THEN EXISTS (
           SELECT 1 FROM marketplace.organisation_members member
             JOIN marketplace.organisations seller ON seller.id=member.organisation_id
            WHERE seller.id=o.seller_organisation_id AND seller.organisation_status IN ('ACTIVE','VERIFIED')
              AND member.user_id=v_user AND member.member_role IN ('OWNER','ADMIN')
              AND member.membership_status='ACTIVE'
         )
         WHEN 'COUNTER' THEN item.return_status IN ('APPROVED','RECEIVED')
             AND item.approved_receipt_location_id=site.id
             AND item.approved_receipt_assignment_id=plan.pickup_assignment_id
             AND site.location_status='ACTIVE' AND approval.approval_status='VERIFIED'
             AND EXISTS (
               SELECT 1 FROM marketplace.franchise_sandbox_pickup_counter_assignments scope
                 JOIN marketplace.organisation_members member ON member.id=scope.organisation_member_id
                 JOIN marketplace.organisations counter ON counter.id=member.organisation_id
                WHERE scope.pickup_approval_id=approval.id AND scope.revoked_at IS NULL
                  AND member.organisation_id=site.organisation_id AND member.user_id=v_user
                  AND member.member_role='PARTNER_OPERATOR' AND member.membership_status='ACTIVE'
                  AND counter.organisation_type='FRANCHISE_OPERATOR'
                  AND counter.organisation_status IN ('ACTIVE','VERIFIED')
             )
         END
       ORDER BY actionable DESC,item.created_at DESC,item.id DESC
       LIMIT p_limit
    ) work;
  RETURN v_work;
END;
$$;
REVOKE ALL ON FUNCTION marketplace.list_franchise_sandbox_return_work(text,integer) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.list_franchise_sandbox_return_work(text,integer) TO authenticated;
COMMIT;
