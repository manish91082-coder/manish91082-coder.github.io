-- A second Operations actor approves one in-app invitation batch from reviewed evidence.
BEGIN;

CREATE TABLE marketplace.wholesale_rfq_invitation_approvals (
  rfq_id uuid PRIMARY KEY REFERENCES marketplace.wholesale_rfqs(id),
  request_id uuid NOT NULL,
  review_ids uuid[] NOT NULL CHECK (cardinality(review_ids) BETWEEN 1 AND 3),
  approved_by uuid NOT NULL REFERENCES neon_auth."user"(id),
  approved_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

ALTER TABLE marketplace.wholesale_rfq_invitation_approvals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.wholesale_rfq_invitation_approvals FROM PUBLIC,anonymous,authenticated;

CREATE TRIGGER wholesale_rfq_invitation_approvals_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.wholesale_rfq_invitation_approvals
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();

CREATE FUNCTION marketplace.wholesale_approvable_candidate_reviews(p_rfq_id uuid)
RETURNS SETOF marketplace.wholesale_rfq_candidate_reviews
LANGUAGE sql STABLE SET search_path = pg_catalog, marketplace AS $$
  SELECT latest.*
    FROM marketplace.list_wholesale_rfq_candidate_sellers(p_rfq_id) candidate
    CROSS JOIN LATERAL (
      SELECT review.* FROM marketplace.wholesale_rfq_candidate_reviews review
      WHERE review.rfq_id=p_rfq_id AND review.seller_id=candidate.seller_id
      ORDER BY review.reviewed_at DESC,review.request_id DESC LIMIT 1
    ) latest
   WHERE latest.reviewer_id<>auth.uid() AND latest.seller_name=candidate.seller_name
     AND EXISTS (
       SELECT 1 FROM marketplace.platform_roles role
        WHERE role.user_id=latest.reviewer_id AND role.revoked_at IS NULL
          AND role.platform_role IN ('OPERATIONS_ADMIN','SUPER_ADMIN')
     )
     AND NOT EXISTS (
       SELECT 1 FROM marketplace.organisation_members member
        WHERE member.user_id=latest.reviewer_id AND member.membership_status='ACTIVE'
          AND (
            EXISTS (
              SELECT 1 FROM marketplace.seller_listings listing
                JOIN marketplace.wholesale_rfqs request ON request.product_sku_id=listing.product_sku_id
               WHERE request.id=p_rfq_id AND listing.organisation_id=member.organisation_id
                 AND listing.listing_status IN ('APPROVED','PUBLISHED')
            ) OR EXISTS (
              SELECT 1 FROM marketplace.wholesale_rfq_candidate_reviews historical
               WHERE historical.rfq_id=p_rfq_id AND historical.seller_id=member.organisation_id
            )
          )
     )
     AND NOT EXISTS (
       SELECT 1 FROM marketplace.customer_profiles customer
         JOIN marketplace.wholesale_rfqs request ON request.customer_profile_id=customer.id
        WHERE request.id=p_rfq_id AND customer.user_id=latest.reviewer_id
     );
$$;

CREATE FUNCTION marketplace.read_wholesale_rfq_invitation_approval(p_rfq_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp AS $$
DECLARE
  v_request marketplace.wholesale_rfqs := marketplace.require_wholesale_review_evidence_scope(p_rfq_id);
BEGIN
  RETURN jsonb_build_object(
    'id',v_request.id,
    'approved',EXISTS (SELECT 1 FROM marketplace.wholesale_rfq_invitation_approvals WHERE rfq_id=p_rfq_id),
    'options',COALESCE((
      SELECT jsonb_agg(jsonb_build_object('review_id',review.request_id,'seller_name',review.seller_name,
        'quality_ref',review.quality_ref,'capacity_ref',review.capacity_ref,'independence_ref',review.independence_ref)
        ORDER BY review.seller_name,review.seller_id)
      FROM marketplace.wholesale_approvable_candidate_reviews(p_rfq_id) review
    ),'[]'::jsonb)
  );
END;
$$;

CREATE FUNCTION marketplace.approve_wholesale_rfq_invitations(
  p_rfq_id uuid,p_request_id uuid,p_review_ids uuid[],p_evidence_confirmed boolean
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp AS $$
DECLARE
  v_actor uuid := marketplace.wholesale_rfq_sandbox_actor();
  v_request marketplace.wholesale_rfqs;
  v_existing marketplace.wholesale_rfq_invitation_approvals;
  v_review_ids uuid[];
  v_seller_ids uuid[];
BEGIN
  PERFORM marketplace.require_wholesale_review_evidence_scope(p_rfq_id);
  IF p_request_id IS NULL OR p_evidence_confirmed IS DISTINCT FROM true
     OR COALESCE(cardinality(p_review_ids),0) NOT BETWEEN 1 AND 3 OR array_ndims(p_review_ids)<>1 THEN
    RAISE EXCEPTION 'wholesale_rfq_invitation_confirmation_required' USING ERRCODE='22023';
  END IF;
  SELECT array_agg(DISTINCT choice ORDER BY choice) INTO v_review_ids
    FROM unnest(p_review_ids) choice WHERE choice IS NOT NULL;
  IF v_review_ids IS NULL OR cardinality(v_review_ids)<>cardinality(p_review_ids) THEN
    RAISE EXCEPTION 'wholesale_rfq_invitation_confirmation_required' USING ERRCODE='22023';
  END IF;

  PERFORM 1 FROM marketplace.wholesale_rfqs WHERE id=p_rfq_id FOR UPDATE;
  v_request := marketplace.require_wholesale_review_evidence_scope(p_rfq_id);
  SELECT * INTO v_existing FROM marketplace.wholesale_rfq_invitation_approvals WHERE rfq_id=p_rfq_id;
  IF FOUND THEN
    IF v_existing.approved_by=v_actor AND v_existing.request_id=p_request_id AND v_existing.review_ids=v_review_ids THEN
      RETURN v_existing.request_id;
    END IF;
    RAISE EXCEPTION 'wholesale_rfq_invitation_batch_already_approved' USING ERRCODE='22023';
  END IF;
  IF v_request.response_deadline<=clock_timestamp() OR EXISTS (
    SELECT 1 FROM marketplace.wholesale_rfq_invitations WHERE rfq_id=p_rfq_id
  ) THEN
    RAISE EXCEPTION 'wholesale_rfq_invitation_unavailable' USING ERRCODE='22023';
  END IF;

  SELECT array_agg(review.seller_id ORDER BY review.seller_name,review.seller_id) INTO v_seller_ids
    FROM marketplace.wholesale_approvable_candidate_reviews(p_rfq_id) review
   WHERE review.request_id=ANY(v_review_ids);
  IF v_seller_ids IS NULL OR cardinality(v_seller_ids)<>cardinality(v_review_ids) THEN
    RAISE EXCEPTION 'wholesale_rfq_invitation_review_unavailable' USING ERRCODE='22023';
  END IF;

  INSERT INTO marketplace.wholesale_rfq_invitation_approvals (rfq_id,request_id,review_ids,approved_by)
  VALUES (p_rfq_id,p_request_id,v_review_ids,v_actor);
  INSERT INTO marketplace.wholesale_rfq_invitations (rfq_id,seller_id,position)
  SELECT p_rfq_id,selected.seller_id,selected.position::smallint
    FROM unnest(v_seller_ids) WITH ORDINALITY AS selected(seller_id,position);
  RETURN p_request_id;
END;
$$;

REVOKE ALL ON FUNCTION marketplace.wholesale_approvable_candidate_reviews(uuid),
  marketplace.read_wholesale_rfq_invitation_approval(uuid),
  marketplace.approve_wholesale_rfq_invitations(uuid,uuid,uuid[],boolean) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.read_wholesale_rfq_invitation_approval(uuid),
  marketplace.approve_wholesale_rfq_invitations(uuid,uuid,uuid[],boolean) TO authenticated;

COMMIT;
