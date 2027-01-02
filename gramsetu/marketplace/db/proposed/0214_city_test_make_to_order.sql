-- Decision 36: reviewed made-to-order enquiries with written estimates in disposable TEST.
-- No listing publication, stock reservation, order, payment, or release authority.
BEGIN;

CREATE TABLE marketplace.city_test_make_to_order_options (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 supply_link_id uuid NOT NULL UNIQUE REFERENCES marketplace.city_commercial_origin_supply_links(id),
 max_quantity integer NOT NULL CHECK(max_quantity BETWEEN 1 AND 100),
 valid_until timestamptz NOT NULL CHECK(isfinite(valid_until)),
 revoked_at timestamptz
);
CREATE TABLE marketplace.city_test_make_to_order_enquiries (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 option_id uuid NOT NULL REFERENCES marketplace.city_test_make_to_order_options(id),
 customer_profile_id uuid NOT NULL REFERENCES marketplace.customer_profiles(id),
 request_id uuid NOT NULL,
 quantity integer NOT NULL CHECK(quantity BETWEEN 1 AND 100),
 submitted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(customer_profile_id,request_id)
);
CREATE TABLE marketplace.city_test_make_to_order_estimates (
 enquiry_id uuid PRIMARY KEY REFERENCES marketplace.city_test_make_to_order_enquiries(id),
 actor_user_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 request_id uuid NOT NULL,
 total_minor bigint NOT NULL CHECK(total_minor BETWEEN 1 AND 99999999999),
 lead_days integer NOT NULL CHECK(lead_days BETWEEN 1 AND 180),
 valid_until timestamptz NOT NULL CHECK(isfinite(valid_until)),
 quoted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK(valid_until>quoted_at)
);

ALTER TABLE marketplace.city_test_make_to_order_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_test_make_to_order_options FORCE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_test_make_to_order_enquiries ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_test_make_to_order_enquiries FORCE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_test_make_to_order_estimates ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_test_make_to_order_estimates FORCE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.city_test_make_to_order_options,marketplace.city_test_make_to_order_enquiries,
 marketplace.city_test_make_to_order_estimates FROM PUBLIC,anonymous,authenticated;
CREATE TRIGGER city_test_make_option_history BEFORE UPDATE OR DELETE ON marketplace.city_test_make_to_order_options
 FOR EACH ROW EXECUTE FUNCTION marketplace.restrict_city_commercial_origin_supply_update();
CREATE TRIGGER city_test_make_option_no_truncate BEFORE TRUNCATE ON marketplace.city_test_make_to_order_options
 FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();
CREATE TRIGGER city_test_make_enquiry_history BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.city_test_make_to_order_enquiries
 FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();
CREATE TRIGGER city_test_make_estimate_history BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.city_test_make_to_order_estimates
 FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();

CREATE FUNCTION marketplace.city_test_make_to_order_current(p_option uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE scope record;
BEGIN
 IF current_database()!~'^gramsetu_stock_test_[0-9a-f]{12}$' THEN RETURN false; END IF;
 SELECT supply.seller_organisation_id,supply.producer_organisation_id,supply.producer_site_id INTO scope
 FROM marketplace.city_test_make_to_order_options opt
 JOIN marketplace.city_commercial_origin_supply_links supply ON supply.id=opt.supply_link_id AND supply.revoked_at IS NULL
 JOIN marketplace.product_skus sku ON sku.id=supply.product_sku_id AND sku.product_status IN ('APPROVED','ACTIVE')
 JOIN marketplace.origin_claims origin ON origin.id=supply.origin_claim_id AND origin.organisation_id=supply.seller_organisation_id
  AND origin.product_sku_id=sku.id AND origin.producer_site_id=supply.producer_site_id AND origin.claim_status='VERIFIED'
 JOIN marketplace.platform_roles reviewer ON reviewer.user_id=supply.verified_by AND reviewer.platform_role='VERIFIER' AND reviewer.revoked_at IS NULL
 JOIN marketplace.platform_roles approver ON approver.user_id=supply.approved_by AND approver.platform_role='OPERATIONS_ADMIN' AND approver.revoked_at IS NULL
 WHERE opt.id=p_option AND opt.revoked_at IS NULL AND clock_timestamp()<LEAST(opt.valid_until,supply.expires_at)
  AND supply.approved_at<=clock_timestamp() AND origin.valid_until>=(clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::date
 FOR SHARE OF opt,supply,sku,origin,reviewer,approver;
 IF NOT FOUND THEN RETURN false; END IF;
 RETURN marketplace.lock_city_commercial_seller_current(scope.seller_organisation_id)
  AND marketplace.lock_city_commercial_producer_site_current(scope.producer_organisation_id,scope.producer_site_id);
END $$;

CREATE FUNCTION marketplace.list_city_test_make_to_order_options(p_limit integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=marketplace.current_auth_user_id(); buyer uuid; result jsonb;
BEGIN
 IF actor IS NULL OR current_database()!~'^gramsetu_stock_test_[0-9a-f]{12}$' THEN
  RAISE EXCEPTION 'city_test_make_signin_required' USING ERRCODE='42501'; END IF;
 IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 30 THEN
  RAISE EXCEPTION 'city_test_make_limit_invalid' USING ERRCODE='22023'; END IF;
 SELECT id INTO buyer FROM marketplace.customer_profiles WHERE user_id=actor;
 IF NOT FOUND OR marketplace.lock_city_commercial_buyer_current(buyer) IS DISTINCT FROM true THEN
  RAISE EXCEPTION 'city_test_make_buyer_required' USING ERRCODE='42501'; END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(card) ORDER BY card.option_id),'[]'::jsonb) INTO result FROM (
  SELECT opt.id option_id,sku.sku_code,sku.product_name,seller.public_name seller_name,opt.max_quantity
  FROM marketplace.city_test_make_to_order_options opt
  JOIN marketplace.city_commercial_origin_supply_links supply ON supply.id=opt.supply_link_id
  JOIN marketplace.product_skus sku ON sku.id=supply.product_sku_id
  JOIN marketplace.organisations seller ON seller.id=supply.seller_organisation_id
  WHERE marketplace.city_test_make_to_order_current(opt.id) AND NOT EXISTS(
   SELECT 1 FROM marketplace.organisation_members m WHERE m.organisation_id=seller.id AND m.user_id=actor AND m.membership_status='ACTIVE')
  ORDER BY opt.id LIMIT p_limit
 ) card;
 RETURN result;
END $$;

CREATE FUNCTION marketplace.submit_my_city_test_make_to_order(p_option uuid,p_request uuid,p_quantity integer,p_confirmed boolean) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=marketplace.current_auth_user_id(); buyer uuid; saved marketplace.city_test_make_to_order_enquiries;
BEGIN
 IF actor IS NULL OR current_database()!~'^gramsetu_stock_test_[0-9a-f]{12}$' THEN
  RAISE EXCEPTION 'city_test_make_signin_required' USING ERRCODE='42501'; END IF;
 IF p_option IS NULL OR p_request IS NULL OR p_quantity IS NULL OR p_quantity NOT BETWEEN 1 AND 100 OR p_confirmed IS DISTINCT FROM true THEN
  RAISE EXCEPTION 'city_test_make_confirmation_required' USING ERRCODE='22023'; END IF;
 SELECT id INTO buyer FROM marketplace.customer_profiles WHERE user_id=actor FOR UPDATE;
 IF NOT FOUND OR marketplace.lock_city_commercial_buyer_current(buyer) IS DISTINCT FROM true THEN
  RAISE EXCEPTION 'city_test_make_buyer_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO saved FROM marketplace.city_test_make_to_order_enquiries WHERE customer_profile_id=buyer AND request_id=p_request;
 IF FOUND THEN
  IF (saved.option_id,saved.quantity) IS DISTINCT FROM (p_option,p_quantity) THEN
   RAISE EXCEPTION 'city_test_make_conflicting_replay' USING ERRCODE='22023'; END IF;
  RETURN saved.id;
 END IF;
 IF marketplace.city_test_make_to_order_current(p_option) IS DISTINCT FROM true OR NOT EXISTS(
  SELECT 1 FROM marketplace.city_test_make_to_order_options opt
  JOIN marketplace.city_commercial_origin_supply_links supply ON supply.id=opt.supply_link_id
  WHERE opt.id=p_option AND opt.max_quantity>=p_quantity AND NOT EXISTS(
   SELECT 1 FROM marketplace.organisation_members m WHERE m.organisation_id=supply.seller_organisation_id
    AND m.user_id=actor AND m.membership_status='ACTIVE')
 ) THEN RAISE EXCEPTION 'city_test_make_option_unavailable' USING ERRCODE='55000'; END IF;
 INSERT INTO marketplace.city_test_make_to_order_enquiries(option_id,customer_profile_id,request_id,quantity)
 VALUES(p_option,buyer,p_request,p_quantity) RETURNING id INTO saved.id;
 RETURN saved.id;
END $$;

CREATE FUNCTION marketplace.record_city_test_make_to_order_estimate(
 p_enquiry uuid,p_request uuid,p_total_minor bigint,p_lead_days integer,p_valid_until timestamptz,p_confirmed boolean
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=marketplace.current_auth_user_id(); enquiry marketplace.city_test_make_to_order_enquiries;
 saved marketplace.city_test_make_to_order_estimates; allowed_until timestamptz;
BEGIN
 IF actor IS NULL OR current_database()!~'^gramsetu_stock_test_[0-9a-f]{12}$' THEN
  RAISE EXCEPTION 'city_test_make_signin_required' USING ERRCODE='42501'; END IF;
 IF p_enquiry IS NULL OR p_request IS NULL OR p_total_minor IS NULL OR p_total_minor NOT BETWEEN 1 AND 99999999999
  OR p_lead_days IS NULL OR p_lead_days NOT BETWEEN 1 AND 180
  OR p_valid_until IS NULL OR NOT isfinite(p_valid_until) OR p_confirmed IS DISTINCT FROM true THEN
  RAISE EXCEPTION 'city_test_make_confirmation_required' USING ERRCODE='22023'; END IF;
 SELECT e.* INTO enquiry FROM marketplace.city_test_make_to_order_enquiries e
 JOIN marketplace.city_test_make_to_order_options opt ON opt.id=e.option_id
 JOIN marketplace.city_commercial_origin_supply_links supply ON supply.id=opt.supply_link_id
 JOIN marketplace.city_commercial_actor_activations a ON a.organisation_id=supply.seller_organisation_id AND a.role='SELLER' AND a.actor_user_id=actor
 JOIN marketplace.customer_profiles buyer ON buyer.id=e.customer_profile_id AND buyer.user_id<>actor
 WHERE e.id=p_enquiry FOR UPDATE OF e;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_test_make_seller_scope_required' USING ERRCODE='42501'; END IF;
 IF marketplace.city_test_make_to_order_current(enquiry.option_id) IS DISTINCT FROM true THEN
  RAISE EXCEPTION 'city_test_make_option_unavailable' USING ERRCODE='55000'; END IF;
 SELECT least(opt.valid_until,supply.expires_at) INTO allowed_until FROM marketplace.city_test_make_to_order_options opt
 JOIN marketplace.city_commercial_origin_supply_links supply ON supply.id=opt.supply_link_id WHERE opt.id=enquiry.option_id;
 SELECT * INTO saved FROM marketplace.city_test_make_to_order_estimates WHERE enquiry_id=enquiry.id;
 IF FOUND THEN
  IF (saved.actor_user_id,saved.request_id,saved.total_minor,saved.lead_days,saved.valid_until)
   IS DISTINCT FROM (actor,p_request,p_total_minor,p_lead_days,p_valid_until) THEN
   RAISE EXCEPTION 'city_test_make_conflicting_replay' USING ERRCODE='22023'; END IF;
  RETURN enquiry.id;
 END IF;
 IF p_valid_until<=clock_timestamp() OR p_valid_until>least(allowed_until,clock_timestamp()+interval '30 days') THEN
  RAISE EXCEPTION 'city_test_make_validity_unavailable' USING ERRCODE='22023'; END IF;
 INSERT INTO marketplace.city_test_make_to_order_estimates(enquiry_id,actor_user_id,request_id,total_minor,lead_days,valid_until)
 VALUES(enquiry.id,actor,p_request,p_total_minor,p_lead_days,p_valid_until);
 RETURN enquiry.id;
END $$;

CREATE FUNCTION marketplace.list_my_city_test_make_to_order(p_role text,p_limit integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=marketplace.current_auth_user_id(); result jsonb;
BEGIN
 IF actor IS NULL OR current_database()!~'^gramsetu_stock_test_[0-9a-f]{12}$' OR p_role IS NULL OR p_role NOT IN ('BUYER','SELLER') THEN
  RAISE EXCEPTION 'city_test_make_signin_required' USING ERRCODE='42501'; END IF;
 IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 30 THEN
  RAISE EXCEPTION 'city_test_make_limit_invalid' USING ERRCODE='22023'; END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(card) ORDER BY card.submitted_at DESC,card.enquiry_id),'[]'::jsonb) INTO result FROM (
  SELECT e.id enquiry_id,sku.sku_code,sku.product_name,seller.public_name seller_name,e.quantity,e.submitted_at,
   CASE WHEN NOT marketplace.city_test_make_to_order_current(opt.id) THEN 'UNAVAILABLE'
        WHEN estimate.enquiry_id IS NULL THEN 'ENQUIRED'
        WHEN estimate.valid_until<=clock_timestamp() THEN 'EXPIRED'
        ELSE 'ESTIMATE_READY' END AS status,
   CASE WHEN estimate.enquiry_id IS NULL THEN NULL ELSE jsonb_build_object('total_minor',estimate.total_minor,
    'currency','INR','lead_days',estimate.lead_days,'valid_until',estimate.valid_until) END AS estimate
  FROM marketplace.city_test_make_to_order_enquiries e
  JOIN marketplace.customer_profiles buyer ON buyer.id=e.customer_profile_id
  JOIN marketplace.city_test_make_to_order_options opt ON opt.id=e.option_id
  JOIN marketplace.city_commercial_origin_supply_links supply ON supply.id=opt.supply_link_id
  JOIN marketplace.product_skus sku ON sku.id=supply.product_sku_id
  JOIN marketplace.organisations seller ON seller.id=supply.seller_organisation_id
  LEFT JOIN marketplace.city_test_make_to_order_estimates estimate ON estimate.enquiry_id=e.id
  WHERE (p_role='BUYER' AND buyer.user_id=actor) OR (p_role='SELLER' AND EXISTS(
   SELECT 1 FROM marketplace.city_commercial_actor_activations a WHERE a.organisation_id=seller.id AND a.role='SELLER'
    AND a.actor_user_id=actor AND marketplace.city_commercial_actor_activation_is_current(a.id)))
  ORDER BY e.submitted_at DESC,e.id LIMIT p_limit
 ) card;
 RETURN result;
END $$;

REVOKE ALL ON FUNCTION marketplace.city_test_make_to_order_current(uuid),marketplace.list_city_test_make_to_order_options(integer),
 marketplace.submit_my_city_test_make_to_order(uuid,uuid,integer,boolean),
 marketplace.record_city_test_make_to_order_estimate(uuid,uuid,bigint,integer,timestamptz,boolean),
 marketplace.list_my_city_test_make_to_order(text,integer) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.list_city_test_make_to_order_options(integer),
 marketplace.submit_my_city_test_make_to_order(uuid,uuid,integer,boolean),
 marketplace.record_city_test_make_to_order_estimate(uuid,uuid,bigint,integer,timestamptz,boolean),
 marketplace.list_my_city_test_make_to_order(text,integer) TO authenticated;
COMMIT;
