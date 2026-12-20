-- In-app discovery of approved invitations, scoped to the current seller account.
BEGIN;

CREATE FUNCTION marketplace.list_my_wholesale_invitations(
  p_before_approved_at timestamptz DEFAULT NULL,p_before_rfq_id uuid DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp AS $$
DECLARE
  v_actor uuid := marketplace.wholesale_rfq_sandbox_actor();
  v_result jsonb;
BEGIN
  IF (p_before_approved_at IS NULL) <> (p_before_rfq_id IS NULL)
     OR (p_before_approved_at IS NOT NULL AND NOT isfinite(p_before_approved_at)) THEN
    RAISE EXCEPTION 'wholesale_invitation_cursor_invalid' USING ERRCODE='22023';
  END IF;

  WITH page AS (
    SELECT request.id AS rfq_id,scope.seller_id,organisation.public_name AS seller_name,
           sku.product_name,request.quantity,request.delivery_area,request.needed_on,approval.approved_at,
           CASE WHEN quote.id IS NOT NULL THEN 'QUOTED'
                WHEN request.response_deadline<=statement_timestamp() THEN 'CLOSED'
                ELSE 'OPEN' END AS status
      FROM marketplace.wholesale_seller_invitation_scope(v_actor) scope
      JOIN marketplace.wholesale_rfq_invitation_approvals approval ON approval.rfq_id=scope.rfq_id
      JOIN marketplace.wholesale_rfqs request ON request.id=scope.rfq_id
      JOIN marketplace.product_skus sku ON sku.id=request.product_sku_id
      JOIN marketplace.organisations organisation ON organisation.id=scope.seller_id
      LEFT JOIN marketplace.wholesale_rfq_quotes quote ON quote.rfq_id=scope.rfq_id AND quote.seller_id=scope.seller_id
     WHERE EXISTS (
       SELECT 1 FROM marketplace.wholesale_rfq_candidate_reviews review
        WHERE review.rfq_id=scope.rfq_id AND review.seller_id=scope.seller_id
          AND review.request_id=ANY(approval.review_ids)
     ) AND (p_before_approved_at IS NULL
        OR (approval.approved_at,request.id)<(p_before_approved_at,p_before_rfq_id))
     ORDER BY approval.approved_at DESC,request.id DESC LIMIT 21
  ), visible AS (
    SELECT * FROM page ORDER BY approved_at DESC,rfq_id DESC LIMIT 20
  )
  SELECT jsonb_build_object(
    'invitations',COALESCE((SELECT jsonb_agg(to_jsonb(item) ORDER BY item.approved_at DESC,item.rfq_id DESC)
      FROM visible item),'[]'::jsonb),
    'next_cursor',CASE WHEN (SELECT count(*) FROM page)>20 THEN (
      SELECT jsonb_build_object('approved_at',item.approved_at,'rfq_id',item.rfq_id)
        FROM visible item ORDER BY item.approved_at,item.rfq_id LIMIT 1
    ) END
  ) INTO v_result;
  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION marketplace.list_my_wholesale_invitations(timestamptz,uuid) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.list_my_wholesale_invitations(timestamptz,uuid) TO authenticated;

COMMIT;
