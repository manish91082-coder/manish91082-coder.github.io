-- Decision 33: exact TEST pickup count shortage, buyer choice and scoped finance review.
-- This records a review need, never a payment instruction or a stock adjustment.
BEGIN;

CREATE TABLE marketplace.city_test_pickup_shortage_policies(
 order_id uuid PRIMARY KEY REFERENCES marketplace.city_test_pickup_parcel_requirements(order_id),
 finance_reviewer_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 choice_window_seconds integer NOT NULL CHECK(choice_window_seconds>0)
);
CREATE TABLE marketplace.city_test_pickup_shortages(
 order_id uuid PRIMARY KEY REFERENCES marketplace.city_test_pickup_shortage_policies(order_id),
 operation text NOT NULL DEFAULT 'HANDOVER' CHECK(operation='HANDOVER'),
 reported_request_id uuid NOT NULL,
 expected_units integer NOT NULL CHECK(expected_units BETWEEN 1 AND 100),
 counted_units integer NOT NULL CHECK(counted_units>=0 AND counted_units<expected_units),
 choice_until timestamptz NOT NULL CHECK(isfinite(choice_until)),
 FOREIGN KEY(order_id,operation,reported_request_id)
  REFERENCES marketplace.city_test_pickup_parcel_checks(order_id,operation,request_id)
);
CREATE TABLE marketplace.city_test_pickup_shortage_choices(
 order_id uuid PRIMARY KEY REFERENCES marketplace.city_test_pickup_shortages(order_id),
 buyer_user_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 request_id uuid NOT NULL,
 choice text NOT NULL CHECK(choice IN ('WAIT_FOR_FULL_ORDER','REFUND_REVIEW')),
 chosen_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(buyer_user_id,request_id)
);
ALTER TABLE marketplace.city_test_pickup_shortage_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_test_pickup_shortage_policies FORCE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_test_pickup_shortages ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_test_pickup_shortages FORCE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_test_pickup_shortage_choices ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_test_pickup_shortage_choices FORCE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.city_test_pickup_shortage_policies,marketplace.city_test_pickup_shortages,
 marketplace.city_test_pickup_shortage_choices FROM PUBLIC,anonymous,authenticated;
CREATE TRIGGER city_test_pickup_shortage_policy_history
 BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.city_test_pickup_shortage_policies
 FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();
CREATE TRIGGER city_test_pickup_shortage_history
 BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.city_test_pickup_shortages
 FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();
CREATE TRIGGER city_test_pickup_shortage_choice_history
 BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.city_test_pickup_shortage_choices
 FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();

CREATE FUNCTION marketplace.record_city_test_pickup_shortage() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
BEGIN
 IF current_database()~'^gramsetu_stock_test_[0-9a-f]{12}$' AND NEW.operation='HANDOVER'
  AND NEW.outcome='COUNT_MISMATCH' AND NEW.seal_status='INTACT' THEN
  -- The canonical parcel RPC serializes observations on the order. Accept
  -- only a lower count for the exact parcel set that the seller confirmed.
  INSERT INTO marketplace.city_test_pickup_shortages(order_id,reported_request_id,expected_units,counted_units,choice_until)
  SELECT c.order_id,NEW.request_id,c.quantity,NEW.counted_units,NEW.recorded_at+make_interval(secs=>p.choice_window_seconds)
  FROM marketplace.city_commercial_checkout_orders c
  JOIN marketplace.city_test_pickup_shortage_policies p ON p.order_id=c.order_id
  JOIN marketplace.city_test_pickup_parcel_checks packed ON packed.order_id=c.order_id
   AND packed.operation='PACK' AND packed.outcome='MATCHED' AND packed.parcel_ids=NEW.parcel_ids
  WHERE c.order_id=NEW.order_id AND c.mode='test' AND NEW.counted_units<c.quantity
   AND cardinality(NEW.parcel_ids)>0 AND packed.actor_user_id<>NEW.actor_user_id
  ON CONFLICT(order_id) DO NOTHING;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER city_test_pickup_shortage_capture
 AFTER INSERT ON marketplace.city_test_pickup_parcel_checks
 FOR EACH ROW EXECUTE FUNCTION marketplace.record_city_test_pickup_shortage();

CREATE FUNCTION marketplace.guard_city_test_pickup_shortage_handover() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
BEGIN
 IF EXISTS(
  SELECT 1 FROM marketplace.city_commercial_checkout_orders c
  JOIN marketplace.city_test_pickup_shortages shortage ON shortage.order_id=c.order_id
  LEFT JOIN marketplace.city_test_pickup_shortage_choices choice ON choice.order_id=c.order_id
  WHERE c.stock_reservation_id=NEW.stock_reservation_id AND c.mode='test'
   AND choice.choice IS DISTINCT FROM 'WAIT_FOR_FULL_ORDER'
 ) THEN RAISE EXCEPTION 'city_test_pickup_shortage_review_required' USING ERRCODE='55000'; END IF;
 -- A wait choice permits only the original full handover checks, including
 -- exact parcel match, the original ordered unit count, and buyer proof.
 RETURN NEW;
END $$;
CREATE TRIGGER city_test_pickup_shortage_before_handover
 BEFORE INSERT ON marketplace.assisted_pickup_handovers
 FOR EACH ROW EXECUTE FUNCTION marketplace.guard_city_test_pickup_shortage_handover();

CREATE FUNCTION marketplace.choose_my_city_test_pickup_shortage(
 p_order uuid,p_request uuid,p_choice text,p_confirmed boolean
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=marketplace.current_auth_user_id(); state text; buyer_profile uuid;
 shortage marketplace.city_test_pickup_shortages; saved marketplace.city_test_pickup_shortage_choices;
BEGIN
 IF actor IS NULL OR current_database()!~'^gramsetu_stock_test_[0-9a-f]{12}$' THEN
  RAISE EXCEPTION 'city_test_pickup_shortage_scope_denied' USING ERRCODE='42501'; END IF;
 IF p_order IS NULL OR p_request IS NULL OR p_choice IS NULL OR p_choice NOT IN('WAIT_FOR_FULL_ORDER','REFUND_REVIEW')
  OR p_confirmed IS DISTINCT FROM true THEN
  RAISE EXCEPTION 'city_test_pickup_shortage_confirmation_required' USING ERRCODE='22023'; END IF;
 SELECT o.order_status,b.id INTO state,buyer_profile FROM marketplace.orders o
 JOIN marketplace.city_commercial_checkout_orders c ON c.order_id=o.id AND c.mode='test'
 JOIN marketplace.customer_profiles b ON b.id=c.customer_profile_id AND b.id=o.customer_profile_id AND b.user_id=actor
 WHERE o.id=p_order FOR UPDATE OF o;
 IF NOT FOUND OR marketplace.lock_city_commercial_buyer_current(buyer_profile) IS DISTINCT FROM true THEN
  RAISE EXCEPTION 'city_test_pickup_shortage_scope_denied' USING ERRCODE='42501'; END IF;
 SELECT * INTO shortage FROM marketplace.city_test_pickup_shortages WHERE order_id=p_order;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_test_pickup_shortage_unavailable' USING ERRCODE='55000'; END IF;
 SELECT * INTO saved FROM marketplace.city_test_pickup_shortage_choices WHERE order_id=p_order;
 IF FOUND THEN
  IF (saved.buyer_user_id,saved.request_id,saved.choice) IS DISTINCT FROM (actor,p_request,p_choice) THEN
   RAISE EXCEPTION 'city_test_pickup_shortage_conflicting_choice' USING ERRCODE='22023'; END IF;
  RETURN saved.order_id;
 END IF;
 IF state<>'PACKED' OR shortage.choice_until<=clock_timestamp() THEN
  RAISE EXCEPTION 'city_test_pickup_shortage_choice_closed' USING ERRCODE='55000'; END IF;
 INSERT INTO marketplace.city_test_pickup_shortage_choices(order_id,buyer_user_id,request_id,choice)
 VALUES(p_order,actor,p_request,p_choice);
 RETURN p_order;
END $$;

CREATE FUNCTION marketplace.list_my_city_test_pickup_shortages(p_role text,p_limit integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=marketplace.current_auth_user_id(); result jsonb;
BEGIN
 IF actor IS NULL OR current_database()!~'^gramsetu_stock_test_[0-9a-f]{12}$'
  OR p_role IS NULL OR p_role NOT IN('BUYER','FINANCE') THEN
  RAISE EXCEPTION 'city_test_pickup_shortage_scope_denied' USING ERRCODE='42501'; END IF;
 IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 30 THEN
  RAISE EXCEPTION 'city_test_pickup_shortage_limit_invalid' USING ERRCODE='22023'; END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(row) ORDER BY row.choice_until,row.order_id),'[]'::jsonb) INTO result FROM (
  SELECT c.order_id,o.order_number,c.reviewed_quote->>'product_name' AS product_name,shortage.expected_units,shortage.counted_units,
   shortage.choice_until,choice.choice AS buyer_choice,
   CASE WHEN o.order_status='DELIVERED' THEN 'HANDOVER_COMPLETE'
    WHEN o.order_status<>'PACKED' THEN 'ORDER_CHANGED'
    WHEN choice.choice='WAIT_FOR_FULL_ORDER' THEN 'WAIT_FOR_FULL_ORDER'
    WHEN choice.choice='REFUND_REVIEW' OR shortage.choice_until<=statement_timestamp() THEN 'REFUND_REVIEW'
    ELSE 'CHOICE_PENDING' END AS status
  FROM marketplace.city_test_pickup_shortages shortage
  JOIN marketplace.city_test_pickup_shortage_policies policy ON policy.order_id=shortage.order_id
  JOIN marketplace.city_commercial_checkout_orders c ON c.order_id=shortage.order_id AND c.mode='test'
  JOIN marketplace.orders o ON o.id=c.order_id AND o.customer_profile_id=c.customer_profile_id
  JOIN marketplace.customer_profiles buyer ON buyer.id=c.customer_profile_id
  JOIN marketplace.city_test_pickup_parcel_checks observation ON observation.order_id=shortage.order_id
   AND observation.operation=shortage.operation AND observation.request_id=shortage.reported_request_id
  LEFT JOIN marketplace.city_test_pickup_shortage_choices choice ON choice.order_id=shortage.order_id
  WHERE (p_role='BUYER' AND buyer.user_id=actor)
   OR (p_role='FINANCE' AND policy.finance_reviewer_id=actor AND o.order_status='PACKED'
    AND (choice.choice='REFUND_REVIEW' OR (choice.order_id IS NULL AND shortage.choice_until<=statement_timestamp()))
    AND actor NOT IN(buyer.user_id,observation.actor_user_id)
    AND EXISTS(SELECT 1 FROM marketplace.platform_roles r WHERE r.user_id=actor AND r.platform_role='FINANCE' AND r.revoked_at IS NULL)
    AND NOT EXISTS(SELECT 1 FROM marketplace.organisation_members m WHERE m.organisation_id=c.seller_organisation_id
     AND m.user_id=actor AND m.membership_status='ACTIVE'))
  ORDER BY shortage.choice_until,c.order_id LIMIT p_limit
 ) row;
 RETURN result;
END $$;

REVOKE ALL ON FUNCTION marketplace.record_city_test_pickup_shortage(),marketplace.guard_city_test_pickup_shortage_handover(),
 marketplace.choose_my_city_test_pickup_shortage(uuid,uuid,text,boolean),marketplace.list_my_city_test_pickup_shortages(text,integer)
 FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.choose_my_city_test_pickup_shortage(uuid,uuid,text,boolean),
 marketplace.list_my_city_test_pickup_shortages(text,integer) TO authenticated;
COMMIT;
