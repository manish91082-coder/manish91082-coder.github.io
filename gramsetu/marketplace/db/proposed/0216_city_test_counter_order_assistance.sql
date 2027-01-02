-- Decision 32: buyer-owned City TEST counter assistance without a phone field.
-- The reference identifies a reviewed draft. It is neither login nor pickup proof.
BEGIN;

CREATE TABLE marketplace.city_test_counter_order_drafts(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 customer_profile_id uuid NOT NULL REFERENCES marketplace.customer_profiles(id),
 request_id uuid NOT NULL,
 offer_scope_id uuid NOT NULL REFERENCES marketplace.city_commercial_offer_scopes(id),
 pickup_slot_id uuid NOT NULL REFERENCES marketplace.assisted_pickup_slots(id),
 quantity integer NOT NULL CHECK(quantity BETWEEN 1 AND 100),
 reviewed_quote jsonb NOT NULL CHECK(jsonb_typeof(reviewed_quote)='object'),
 expires_at timestamptz NOT NULL CHECK(isfinite(expires_at)),
 UNIQUE(customer_profile_id,request_id)
);
CREATE TABLE marketplace.city_test_counter_order_reviews(
 draft_id uuid PRIMARY KEY REFERENCES marketplace.city_test_counter_order_drafts(id),
 counter_user_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 request_id uuid NOT NULL,
 reviewed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(counter_user_id,request_id)
);
CREATE TABLE marketplace.city_test_counter_order_results(
 draft_id uuid PRIMARY KEY REFERENCES marketplace.city_test_counter_order_reviews(draft_id),
 order_id uuid NOT NULL UNIQUE REFERENCES marketplace.city_commercial_checkout_orders(order_id)
);

ALTER TABLE marketplace.city_test_counter_order_drafts ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_test_counter_order_drafts FORCE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_test_counter_order_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_test_counter_order_reviews FORCE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_test_counter_order_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_test_counter_order_results FORCE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.city_test_counter_order_drafts,marketplace.city_test_counter_order_reviews,
 marketplace.city_test_counter_order_results FROM PUBLIC,anonymous,authenticated;
CREATE TRIGGER city_test_counter_order_draft_history
 BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.city_test_counter_order_drafts
 FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();
CREATE TRIGGER city_test_counter_order_review_history
 BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.city_test_counter_order_reviews
 FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();
CREATE TRIGGER city_test_counter_order_result_history
 BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.city_test_counter_order_results
 FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();

CREATE FUNCTION marketplace.require_city_test_counter_order_actor() RETURNS uuid
LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=marketplace.current_auth_user_id();
BEGIN
 IF actor IS NULL OR current_database()!~'^gramsetu_stock_test_[0-9a-f]{12}$' THEN
  RAISE EXCEPTION 'city_test_counter_order_scope_denied' USING ERRCODE='42501'; END IF;
 RETURN actor;
END $$;

CREATE FUNCTION marketplace.require_city_test_counter_order_operator(p_scope uuid,p_buyer uuid) RETURNS uuid
LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=marketplace.require_city_test_counter_order_actor(); assigned record; staff uuid;
BEGIN
 SELECT member.id member_id,approval.id approval_id,approval.pickup_location_id,approval.pickup_partner_id INTO assigned
 FROM marketplace.city_commercial_offer_scopes scope
 JOIN marketplace.organisation_members member ON member.id=scope.counter_member_id AND member.user_id=actor AND member.membership_status='ACTIVE'
 JOIN marketplace.partner_pickup_site_approvals approval ON approval.id=scope.pickup_approval_id
 JOIN marketplace.customer_profiles buyer ON buyer.id=p_buyer AND buyer.user_id<>actor
 WHERE scope.id=p_scope AND scope.mode='test' FOR SHARE OF scope,member,approval;
 IF NOT FOUND OR marketplace.lock_city_commercial_franchise_current(assigned.pickup_partner_id,assigned.pickup_location_id) IS DISTINCT FROM true THEN
  RAISE EXCEPTION 'city_test_counter_order_scope_denied' USING ERRCODE='42501'; END IF;
 staff:=marketplace.lock_city_commercial_pickup_staff(assigned.approval_id,'HANDOVER');
 IF NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_pickup_staff_authorizations a
  WHERE a.id=staff AND a.organisation_member_id=assigned.member_id) THEN
  RAISE EXCEPTION 'city_test_counter_order_scope_denied' USING ERRCODE='42501'; END IF;
 RETURN actor;
END $$;

CREATE FUNCTION marketplace.start_my_city_test_counter_order(
 p_request uuid,p_scope uuid,p_slot uuid,p_quantity integer,p_reviewed_quote jsonb,p_confirmed boolean
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=marketplace.require_city_test_counter_order_actor(); buyer uuid;
 saved marketplace.city_test_counter_order_drafts; quote jsonb; expires timestamptz;
BEGIN
 IF p_request IS NULL OR p_scope IS NULL OR p_slot IS NULL OR p_quantity IS NULL OR p_quantity NOT BETWEEN 1 AND 100
  OR jsonb_typeof(p_reviewed_quote) IS DISTINCT FROM 'object' OR p_confirmed IS DISTINCT FROM true THEN
  RAISE EXCEPTION 'city_test_counter_order_confirmation_required' USING ERRCODE='22023'; END IF;
 SELECT id INTO buyer FROM marketplace.customer_profiles WHERE user_id=actor FOR UPDATE;
 IF NOT FOUND OR marketplace.lock_city_commercial_buyer_current(buyer) IS DISTINCT FROM true THEN
  RAISE EXCEPTION 'city_test_counter_order_scope_denied' USING ERRCODE='42501'; END IF;
 SELECT * INTO saved FROM marketplace.city_test_counter_order_drafts WHERE customer_profile_id=buyer AND request_id=p_request;
 IF FOUND THEN
  IF (saved.offer_scope_id,saved.pickup_slot_id,saved.quantity,saved.reviewed_quote)
   IS DISTINCT FROM (p_scope,p_slot,p_quantity,p_reviewed_quote) THEN
   RAISE EXCEPTION 'city_test_counter_order_conflicting_replay' USING ERRCODE='22023'; END IF;
  RETURN saved.id;
 END IF;
 SELECT least(scope.valid_until,slot.closes_at) INTO expires
 FROM marketplace.city_commercial_offer_scopes scope
 JOIN marketplace.partner_pickup_site_approvals approval ON approval.id=scope.pickup_approval_id
 JOIN marketplace.assisted_pickup_slots slot ON slot.id=p_slot AND slot.pickup_location_id=approval.pickup_location_id
 JOIN marketplace.organisation_members counter ON counter.id=scope.counter_member_id AND counter.user_id<>actor
 JOIN marketplace.seller_listings listing ON listing.id=scope.listing_id
 WHERE scope.id=p_scope AND scope.mode='test' AND NOT EXISTS(
  SELECT 1 FROM marketplace.organisation_members m WHERE m.organisation_id=listing.organisation_id
   AND m.user_id=actor AND m.membership_status='ACTIVE') FOR SHARE OF scope,slot,counter;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_test_counter_order_scope_denied' USING ERRCODE='42501'; END IF;
 quote:=marketplace.city_commercial_pickup_quote(p_scope,p_slot,p_quantity);
 IF quote IS NULL OR quote IS DISTINCT FROM p_reviewed_quote THEN
  RAISE EXCEPTION 'city_test_counter_order_quote_changed' USING ERRCODE='55000'; END IF;
 INSERT INTO marketplace.city_test_counter_order_drafts(customer_profile_id,request_id,offer_scope_id,pickup_slot_id,quantity,reviewed_quote,expires_at)
 VALUES(buyer,p_request,p_scope,p_slot,p_quantity,quote,expires) RETURNING id INTO saved.id;
 RETURN saved.id;
END $$;

CREATE FUNCTION marketplace.read_city_test_counter_order(p_draft uuid,p_role text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=marketplace.require_city_test_counter_order_actor(); draft marketplace.city_test_counter_order_drafts;
 reviewed boolean; placed uuid; state text;
BEGIN
 SELECT * INTO draft FROM marketplace.city_test_counter_order_drafts WHERE id=p_draft;
 IF NOT FOUND OR p_role IS NULL OR p_role NOT IN ('BUYER','COUNTER') THEN
  RAISE EXCEPTION 'city_test_counter_order_scope_denied' USING ERRCODE='42501'; END IF;
 IF p_role='COUNTER' THEN
  PERFORM marketplace.require_city_test_counter_order_operator(draft.offer_scope_id,draft.customer_profile_id);
 ELSIF NOT EXISTS(SELECT 1 FROM marketplace.customer_profiles WHERE id=draft.customer_profile_id AND user_id=actor) THEN
  RAISE EXCEPTION 'city_test_counter_order_scope_denied' USING ERRCODE='42501';
 END IF;
 SELECT order_id INTO placed FROM marketplace.city_test_counter_order_results WHERE draft_id=draft.id;
 SELECT EXISTS(SELECT 1 FROM marketplace.city_test_counter_order_reviews WHERE draft_id=draft.id) INTO reviewed;
 state:=CASE WHEN placed IS NOT NULL THEN 'ORDER_PLACED' WHEN draft.expires_at<=clock_timestamp() THEN 'EXPIRED'
  WHEN reviewed THEN 'COUNTER_REVIEWED' ELSE 'AWAITING_COUNTER_REVIEW' END;
 RETURN jsonb_build_object('draft_id',draft.id,'status',state,'quantity',draft.quantity,'expires_at',draft.expires_at,
  'product_name',draft.reviewed_quote->>'product_name','seller_name',draft.reviewed_quote->>'seller_name',
  'pickup_site_name',draft.reviewed_quote->>'pickup_site_name','currency','INR','total_minor',draft.reviewed_quote->'total_minor',
  'opens_at',draft.reviewed_quote->>'opens_at','closes_at',draft.reviewed_quote->>'closes_at')||
  CASE WHEN p_role='BUYER' THEN jsonb_build_object('order_id',placed,'reviewed_quote',draft.reviewed_quote) ELSE '{}'::jsonb END;
END $$;

CREATE FUNCTION marketplace.review_city_test_counter_order(p_draft uuid,p_request uuid,p_confirmed boolean) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid; draft marketplace.city_test_counter_order_drafts; saved marketplace.city_test_counter_order_reviews;
BEGIN
 PERFORM marketplace.require_city_test_counter_order_actor();
 IF p_draft IS NULL OR p_request IS NULL OR p_confirmed IS DISTINCT FROM true THEN
  RAISE EXCEPTION 'city_test_counter_order_confirmation_required' USING ERRCODE='22023'; END IF;
 SELECT * INTO draft FROM marketplace.city_test_counter_order_drafts WHERE id=p_draft FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_test_counter_order_scope_denied' USING ERRCODE='42501'; END IF;
 actor:=marketplace.require_city_test_counter_order_operator(draft.offer_scope_id,draft.customer_profile_id);
 SELECT * INTO saved FROM marketplace.city_test_counter_order_reviews WHERE draft_id=draft.id;
 IF FOUND THEN
  IF (saved.counter_user_id,saved.request_id) IS DISTINCT FROM (actor,p_request) THEN
   RAISE EXCEPTION 'city_test_counter_order_conflicting_replay' USING ERRCODE='22023'; END IF;
  RETURN draft.id;
 END IF;
 IF draft.expires_at<=clock_timestamp() OR
  marketplace.city_commercial_pickup_quote(draft.offer_scope_id,draft.pickup_slot_id,draft.quantity) IS DISTINCT FROM draft.reviewed_quote THEN
  RAISE EXCEPTION 'city_test_counter_order_quote_changed' USING ERRCODE='55000'; END IF;
 INSERT INTO marketplace.city_test_counter_order_reviews(draft_id,counter_user_id,request_id) VALUES(draft.id,actor,p_request);
 RETURN draft.id;
END $$;

CREATE FUNCTION marketplace.submit_my_city_test_counter_order(
 p_draft uuid,p_reviewed_quote jsonb,p_proof_sha256 text,p_confirmed boolean
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=marketplace.require_city_test_counter_order_actor(); draft marketplace.city_test_counter_order_drafts;
 placed uuid; prior uuid;
BEGIN
 IF p_draft IS NULL OR jsonb_typeof(p_reviewed_quote) IS DISTINCT FROM 'object' OR p_proof_sha256 IS NULL
  OR p_proof_sha256!~'^[a-f0-9]{64}$' OR p_confirmed IS DISTINCT FROM true THEN
  RAISE EXCEPTION 'city_test_counter_order_confirmation_required' USING ERRCODE='22023'; END IF;
 SELECT d.* INTO draft FROM marketplace.city_test_counter_order_drafts d
 JOIN marketplace.customer_profiles buyer ON buyer.id=d.customer_profile_id AND buyer.user_id=actor
 WHERE d.id=p_draft FOR UPDATE OF d;
 IF NOT FOUND OR marketplace.lock_city_commercial_buyer_current(draft.customer_profile_id) IS DISTINCT FROM true THEN
  RAISE EXCEPTION 'city_test_counter_order_scope_denied' USING ERRCODE='42501'; END IF;
 IF draft.reviewed_quote IS DISTINCT FROM p_reviewed_quote THEN
  RAISE EXCEPTION 'city_test_counter_order_quote_changed' USING ERRCODE='55000'; END IF;
 SELECT order_id INTO prior FROM marketplace.city_test_counter_order_results WHERE draft_id=draft.id;
 IF prior IS NULL AND (draft.expires_at<=clock_timestamp() OR NOT EXISTS(
  SELECT 1 FROM marketplace.city_test_counter_order_reviews review
  JOIN marketplace.city_commercial_offer_scopes scope ON scope.id=draft.offer_scope_id
  JOIN marketplace.city_commercial_pickup_staff_authorizations a ON a.pickup_approval_id=scope.pickup_approval_id
   AND a.organisation_member_id=scope.counter_member_id AND a.operation='HANDOVER' AND a.revoked_at IS NULL AND a.valid_until>clock_timestamp()
  JOIN marketplace.organisation_members m ON m.id=a.organisation_member_id AND m.user_id=review.counter_user_id AND m.membership_status='ACTIVE'
  WHERE review.draft_id=draft.id FOR SHARE OF scope,a,m
 )) THEN RAISE EXCEPTION 'city_test_counter_order_review_unavailable' USING ERRCODE='55000'; END IF;
 placed:=marketplace.submit_my_city_commercial_pickup(draft.id,draft.offer_scope_id,draft.pickup_slot_id,draft.quantity,
  p_reviewed_quote,p_proof_sha256,true);
 IF prior IS NULL THEN
  INSERT INTO marketplace.city_test_counter_order_results(draft_id,order_id) VALUES(draft.id,placed);
 ELSIF placed IS DISTINCT FROM prior THEN
  RAISE EXCEPTION 'city_test_counter_order_conflicting_replay' USING ERRCODE='22023'; END IF;
 RETURN placed;
END $$;

REVOKE ALL ON FUNCTION marketplace.require_city_test_counter_order_actor(),
 marketplace.require_city_test_counter_order_operator(uuid,uuid),
 marketplace.start_my_city_test_counter_order(uuid,uuid,uuid,integer,jsonb,boolean),
 marketplace.read_city_test_counter_order(uuid,text),marketplace.review_city_test_counter_order(uuid,uuid,boolean),
 marketplace.submit_my_city_test_counter_order(uuid,jsonb,text,boolean) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.start_my_city_test_counter_order(uuid,uuid,uuid,integer,jsonb,boolean),
 marketplace.read_city_test_counter_order(uuid,text),marketplace.review_city_test_counter_order(uuid,uuid,boolean),
 marketplace.submit_my_city_test_counter_order(uuid,jsonb,text,boolean) TO authenticated;
COMMIT;
