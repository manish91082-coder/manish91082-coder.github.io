-- Operations records candidate evidence separately from any seller invitation.
BEGIN;

CREATE TABLE marketplace.wholesale_rfq_candidate_reviews (
  rfq_id uuid NOT NULL REFERENCES marketplace.wholesale_rfqs(id),
  request_id uuid NOT NULL,
  seller_id uuid NOT NULL REFERENCES marketplace.seller_profiles(organisation_id),
  seller_name text NOT NULL,
  reviewer_id uuid NOT NULL REFERENCES neon_auth."user"(id),
  quality_ref text NOT NULL CHECK (quality_ref ~ '^[A-Za-z0-9][A-Za-z0-9._/-]{0,79}$'),
  capacity_ref text NOT NULL CHECK (capacity_ref ~ '^[A-Za-z0-9][A-Za-z0-9._/-]{0,79}$'),
  independence_ref text NOT NULL CHECK (independence_ref ~ '^[A-Za-z0-9][A-Za-z0-9._/-]{0,79}$'),
  reviewed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (rfq_id,request_id)
);

ALTER TABLE marketplace.wholesale_rfq_candidate_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.wholesale_rfq_candidate_reviews FROM PUBLIC,anonymous,authenticated;

CREATE TRIGGER wholesale_rfq_candidate_reviews_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.wholesale_rfq_candidate_reviews
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();

CREATE FUNCTION marketplace.require_wholesale_review_evidence_scope(p_rfq_id uuid)
RETURNS marketplace.wholesale_rfqs
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, marketplace AS $$
DECLARE
  v_request marketplace.wholesale_rfqs := marketplace.require_wholesale_candidate_review(p_rfq_id);
BEGIN
  IF EXISTS (
    SELECT 1 FROM marketplace.wholesale_rfq_candidate_reviews review
      JOIN marketplace.organisation_members member ON member.organisation_id=review.seller_id
     WHERE review.rfq_id=p_rfq_id AND member.user_id=auth.uid() AND member.membership_status='ACTIVE'
  ) THEN
    RAISE EXCEPTION 'wholesale_rfq_candidate_review_denied' USING ERRCODE='42501';
  END IF;
  RETURN v_request;
END;
$$;

CREATE FUNCTION marketplace.read_wholesale_rfq_candidate_review(p_rfq_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp AS $$
DECLARE
  v_request marketplace.wholesale_rfqs := marketplace.require_wholesale_review_evidence_scope(p_rfq_id);
BEGIN
  RETURN jsonb_build_object(
    'id',v_request.id,'sku_code',v_request.requested_sku_code,'quantity',v_request.quantity,
    'delivery_area',v_request.delivery_area,'needed_on',v_request.needed_on,'quality_requirements',v_request.quality_requirements,
    'candidates',COALESCE((
      SELECT jsonb_agg(to_jsonb(candidate) ORDER BY candidate.seller_name,candidate.seller_id)
      FROM marketplace.list_wholesale_rfq_candidate_sellers(p_rfq_id) candidate
    ),'[]'::jsonb),
    'reviews',COALESCE((
      SELECT jsonb_agg(jsonb_build_object('seller_id',review.seller_id,'seller_name',review.seller_name,
        'quality_ref',review.quality_ref,'capacity_ref',review.capacity_ref,'independence_ref',review.independence_ref,
        'reviewed_at',review.reviewed_at) ORDER BY review.reviewed_at DESC,review.request_id)
        FROM (
          SELECT * FROM marketplace.wholesale_rfq_candidate_reviews
           WHERE rfq_id=p_rfq_id ORDER BY reviewed_at DESC,request_id LIMIT 20
        ) review
    ),'[]'::jsonb)
  );
END;
$$;

CREATE FUNCTION marketplace.record_wholesale_rfq_candidate_review(
  p_rfq_id uuid,p_request_id uuid,p_seller_id uuid,p_quality_ref text,p_capacity_ref text,p_independence_ref text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp AS $$
DECLARE
  v_actor uuid := marketplace.wholesale_rfq_sandbox_actor();
  v_request marketplace.wholesale_rfqs;
  v_name text;
  v_saved marketplace.wholesale_rfq_candidate_reviews;
BEGIN
  PERFORM marketplace.require_wholesale_review_evidence_scope(p_rfq_id);
  IF p_request_id IS NULL OR p_seller_id IS NULL
     OR NOT COALESCE(p_quality_ref ~ '^[A-Za-z0-9][A-Za-z0-9._/-]{0,79}$',false)
     OR NOT COALESCE(p_capacity_ref ~ '^[A-Za-z0-9][A-Za-z0-9._/-]{0,79}$',false)
     OR NOT COALESCE(p_independence_ref ~ '^[A-Za-z0-9][A-Za-z0-9._/-]{0,79}$',false) THEN
    RAISE EXCEPTION 'wholesale_rfq_candidate_review_evidence_required' USING ERRCODE='22023';
  END IF;

  PERFORM 1 FROM marketplace.wholesale_rfqs WHERE id=p_rfq_id FOR UPDATE;
  v_request := marketplace.require_wholesale_review_evidence_scope(p_rfq_id);
  SELECT * INTO v_saved FROM marketplace.wholesale_rfq_candidate_reviews
   WHERE rfq_id=p_rfq_id AND request_id=p_request_id;
  IF FOUND THEN
    IF v_saved.reviewer_id<>v_actor THEN
      RAISE EXCEPTION 'wholesale_rfq_candidate_review_denied' USING ERRCODE='42501';
    END IF;
    IF (v_saved.seller_id,v_saved.quality_ref,v_saved.capacity_ref,v_saved.independence_ref)
       IS DISTINCT FROM (p_seller_id,p_quality_ref,p_capacity_ref,p_independence_ref) THEN
      RAISE EXCEPTION 'wholesale_rfq_candidate_review_conflicting_replay' USING ERRCODE='22023';
    END IF;
    RETURN v_saved.request_id;
  END IF;
  IF v_request.response_deadline<=clock_timestamp() THEN
    RAISE EXCEPTION 'wholesale_rfq_candidate_no_longer_available' USING ERRCODE='22023';
  END IF;

  SELECT candidate.seller_name INTO v_name
    FROM marketplace.list_wholesale_rfq_candidate_sellers(p_rfq_id) candidate
   WHERE candidate.seller_id=p_seller_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'wholesale_rfq_candidate_no_longer_available' USING ERRCODE='22023';
  END IF;
  INSERT INTO marketplace.wholesale_rfq_candidate_reviews
    (rfq_id,request_id,seller_id,seller_name,reviewer_id,quality_ref,capacity_ref,independence_ref)
  VALUES (p_rfq_id,p_request_id,p_seller_id,v_name,v_actor,p_quality_ref,p_capacity_ref,p_independence_ref);
  RETURN p_request_id;
END;
$$;

REVOKE ALL ON FUNCTION marketplace.require_wholesale_review_evidence_scope(uuid),
  marketplace.read_wholesale_rfq_candidate_review(uuid),
  marketplace.record_wholesale_rfq_candidate_review(uuid,uuid,uuid,text,text,text) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.read_wholesale_rfq_candidate_review(uuid),
  marketplace.record_wholesale_rfq_candidate_review(uuid,uuid,uuid,text,text,text) TO authenticated;

COMMIT;
