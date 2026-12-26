BEGIN;
-- Detached TEST migration. Trusted reviewer admits only the exact signed gate
-- digest after verifying detached signatures and exact artifact provenance.
CREATE TABLE gramsetu_e08_cash_review.gates(
 binding text PRIMARY KEY CHECK(binding~'^[a-f0-9]{64}$'),
 source_sha text NOT NULL CHECK(source_sha='c27ff918b2b34c17dae3c031d73fb3840ea9b86b'),
 order_id uuid NOT NULL REFERENCES marketplace.city_commercial_checkout_orders(order_id),
 grant_id uuid NOT NULL REFERENCES marketplace.city_commercial_center_cash_authorizations(id),
 offer_scope_id uuid NOT NULL, amount_minor bigint NOT NULL CHECK(amount_minor BETWEEN 100 AND 100000),
 buyer_id uuid NOT NULL,collector_id uuid NOT NULL,receiver_id uuid NOT NULL,finance_id uuid NOT NULL,
 issued_at timestamptz NOT NULL,expires_at timestamptz NOT NULL, revoked_at timestamptz,
 CHECK(expires_at>issued_at AND expires_at-issued_at<=interval '5 minutes'),
 CHECK(buyer_id NOT IN(collector_id,receiver_id,finance_id) AND collector_id NOT IN(receiver_id,finance_id) AND receiver_id<>finance_id)
);
CREATE TABLE gramsetu_e08_cash_review.dispatch_receipts(
 binding text NOT NULL REFERENCES gramsetu_e08_cash_review.gates(binding),actor uuid NOT NULL,request_id uuid NOT NULL,
 op text NOT NULL CHECK(op IN('CHOOSE','APPLY')),resource_id uuid NOT NULL, result jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),PRIMARY KEY(binding,actor,request_id)
);
CREATE TABLE gramsetu_e08_cash_review.rate_windows(
 binding text NOT NULL REFERENCES gramsetu_e08_cash_review.gates(binding),actor uuid NOT NULL,window_start timestamptz NOT NULL,n integer NOT NULL CHECK(n BETWEEN 1 AND 12),
 PRIMARY KEY(binding,actor,window_start)
);
ALTER TABLE gramsetu_e08_cash_review.gates ENABLE ROW LEVEL SECURITY;
ALTER TABLE gramsetu_e08_cash_review.dispatch_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE gramsetu_e08_cash_review.rate_windows ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON gramsetu_e08_cash_review.gates,gramsetu_e08_cash_review.dispatch_receipts,gramsetu_e08_cash_review.rate_windows FROM PUBLIC,anonymous,authenticated;
CREATE TRIGGER cash_receipts_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON gramsetu_e08_cash_review.dispatch_receipts FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();
CREATE FUNCTION gramsetu_e08_cash_review.guard_gate_history() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF TG_OP<>'UPDATE' OR OLD.revoked_at IS NOT NULL OR NEW.revoked_at IS NULL OR NEW.revoked_at>clock_timestamp()
 OR (to_jsonb(NEW)-'revoked_at') IS DISTINCT FROM (to_jsonb(OLD)-'revoked_at') THEN RAISE EXCEPTION 'cash_gate_immutable' USING ERRCODE='55000'; END IF;RETURN NEW;
END $$;
CREATE TRIGGER cash_gate_history BEFORE UPDATE OR DELETE ON gramsetu_e08_cash_review.gates FOR EACH ROW EXECUTE FUNCTION gramsetu_e08_cash_review.guard_gate_history();
CREATE TRIGGER cash_gate_no_trunc BEFORE TRUNCATE ON gramsetu_e08_cash_review.gates FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();
-- Caller is a future narrowly admitted server role, not a directly granted
-- browser role. It binds verified session actor to current auth claim.
-- One fixed named function, typed operation, no arbitrary SQL or RPC.
CREATE FUNCTION gramsetu_e08_cash_review.dispatch(p_binding text,p_actor uuid,p_op text,p_resource uuid,p_request uuid,p_confirmed boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE g gramsetu_e08_cash_review.gates; c marketplace.city_commercial_checkout_orders; a marketplace.city_commercial_center_cash_authorizations; k marketplace.city_commercial_center_cash_review_packets; w timestamptz; role_name text; prior gramsetu_e08_cash_review.dispatch_receipts; result jsonb; current_n integer;
BEGIN
 IF current_database()!~'^gramsetu_stock_test_[a-f0-9]{12}$' OR p_actor IS NULL OR marketplace.current_auth_user_id() IS DISTINCT FROM p_actor OR p_op IS NULL OR p_op NOT IN('AUTHORIZE','LIST','CHOOSE','APPLY','RECEIPT','READBACK') THEN RAISE EXCEPTION 'cash_typed_denied' USING ERRCODE='42501';END IF;
 SELECT * INTO g FROM gramsetu_e08_cash_review.gates WHERE binding=p_binding;
 IF g.binding IS NULL THEN RAISE EXCEPTION 'cash_typed_denied' USING ERRCODE='42501';END IF;
 PERFORM 1 FROM marketplace.orders WHERE id=g.order_id FOR UPDATE;
 SELECT * INTO g FROM gramsetu_e08_cash_review.gates WHERE binding=p_binding FOR SHARE;
 IF g.revoked_at IS NOT NULL OR g.issued_at>clock_timestamp() OR g.expires_at<=clock_timestamp() THEN RAISE EXCEPTION 'cash_typed_expired' USING ERRCODE='42501';END IF;
 role_name:=CASE p_actor WHEN g.buyer_id THEN 'BUYER' WHEN g.collector_id THEN 'COLLECTED' WHEN g.receiver_id THEN 'COUNTED' WHEN g.finance_id THEN 'FINANCE' END;
 IF role_name IS NULL THEN RAISE EXCEPTION 'cash_typed_denied' USING ERRCODE='42501';END IF;
 SELECT * INTO c FROM marketplace.city_commercial_checkout_orders WHERE order_id=g.order_id FOR SHARE;
 SELECT * INTO a FROM marketplace.city_commercial_center_cash_authorizations WHERE id=g.grant_id FOR SHARE;
 IF c.mode IS DISTINCT FROM 'test' OR (c.offer_scope_id,c.amount_minor,c.pickup_approval_id) IS DISTINCT FROM (g.offer_scope_id,g.amount_minor,a.pickup_approval_id)
 OR a.offer_scope_id IS DISTINCT FROM g.offer_scope_id OR NOT a.enabled OR a.revoked_at IS NOT NULL OR a.valid_until<=clock_timestamp() OR NOT EXISTS(SELECT FROM marketplace.customer_profiles WHERE id=c.customer_profile_id AND user_id=g.buyer_id FOR SHARE)
 OR NOT EXISTS(SELECT FROM marketplace.organisation_members WHERE id=a.collector_member_id AND user_id=g.collector_id AND membership_status='ACTIVE' FOR SHARE)
 OR NOT EXISTS(SELECT FROM marketplace.organisation_members WHERE id=a.receiver_member_id AND user_id=g.receiver_id AND membership_status='ACTIVE' FOR SHARE)
 OR a.finance_reviewer_id IS DISTINCT FROM g.finance_id OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=g.finance_id AND platform_role='FINANCE' AND revoked_at IS NULL FOR SHARE)
 OR (p_op NOT IN('RECEIPT','READBACK') AND NOT marketplace.city_commercial_center_cash_scope(g.order_id,g.grant_id,false))
 THEN RAISE EXCEPTION 'cash_typed_scope_denied' USING ERRCODE='42501';END IF;
 w:=date_trunc('minute',clock_timestamp());
 INSERT INTO gramsetu_e08_cash_review.rate_windows(binding,actor,window_start,n) VALUES(g.binding,p_actor,w,1) ON CONFLICT(binding,actor,window_start) DO UPDATE SET n=gramsetu_e08_cash_review.rate_windows.n+1 WHERE gramsetu_e08_cash_review.rate_windows.n<12 RETURNING n INTO current_n;
 IF current_n IS NULL THEN RAISE EXCEPTION 'cash_typed_rate_limit' USING ERRCODE='54000';END IF;
 IF p_op='AUTHORIZE' THEN RETURN jsonb_build_object('enabled',true,'mode','test','actor',p_actor,'role',role_name,'binding',g.binding);
 ELSIF p_op='LIST' THEN
  result:=marketplace.list_my_city_commercial_center_cash_work(role_name,20);
  RETURN jsonb_set(result,'{rows}',(SELECT coalesce(jsonb_agg(e),'[]'::jsonb) FROM jsonb_array_elements(result->'rows') e WHERE (e->>'order_id')::uuid=g.order_id));
 ELSIF p_op='RECEIPT' THEN
  IF role_name<>'BUYER' OR p_resource IS DISTINCT FROM g.order_id THEN RAISE EXCEPTION 'cash_typed_denied' USING ERRCODE='42501';END IF;
  RETURN marketplace.read_my_city_commercial_center_cash_liability_receipt(g.order_id);
 ELSIF p_op='READBACK' THEN
  IF p_request IS NULL OR p_resource IS NULL THEN RAISE EXCEPTION 'cash_typed_denied' USING ERRCODE='42501';END IF;
  SELECT * INTO prior FROM gramsetu_e08_cash_review.dispatch_receipts WHERE binding=g.binding AND actor=p_actor AND request_id=p_request;
  IF prior.resource_id IS DISTINCT FROM p_resource THEN RETURN jsonb_build_object('status','UNKNOWN','request_id',p_request);END IF;
  RETURN jsonb_build_object('status','COMMITTED','request_id',p_request,'value',prior.result);
 END IF;
 IF p_confirmed IS DISTINCT FROM true OR p_request IS NULL OR p_resource IS NULL THEN RAISE EXCEPTION 'cash_typed_confirmation_required' USING ERRCODE='42501';END IF;
 SELECT * INTO prior FROM gramsetu_e08_cash_review.dispatch_receipts WHERE binding=g.binding AND actor=p_actor AND request_id=p_request;
 IF FOUND THEN IF prior.op<>p_op OR prior.resource_id<>p_resource THEN RAISE EXCEPTION 'cash_typed_replay_conflict' USING ERRCODE='22023';END IF;RETURN jsonb_build_object('status','COMMITTED','request_id',p_request,'value',prior.result);END IF;
 IF p_op='CHOOSE' THEN
  IF role_name<>'BUYER' OR p_resource<>g.grant_id THEN RAISE EXCEPTION 'cash_typed_denied' USING ERRCODE='42501';END IF;
  result:=to_jsonb(marketplace.choose_my_city_commercial_center_cash(g.order_id,g.grant_id,p_request,true));
 ELSE
  SELECT * INTO k FROM marketplace.city_commercial_center_cash_review_packets WHERE id=p_resource AND order_id=g.order_id AND stage=role_name AND expected_actor=p_actor FOR UPDATE;
  IF k.id IS NULL OR NOT marketplace.city_commercial_center_cash_packet_current(k.id) THEN RAISE EXCEPTION 'cash_typed_packet_denied' USING ERRCODE='42501';END IF;
  result:=marketplace.apply_my_city_commercial_center_cash_packet(k.id,p_request,true);
 END IF;
 IF g.expires_at<=clock_timestamp() THEN RAISE EXCEPTION 'cash_typed_expired_at_commit_boundary' USING ERRCODE='42501';END IF;
 INSERT INTO gramsetu_e08_cash_review.dispatch_receipts(binding,actor,request_id,op,resource_id,result) VALUES(g.binding,p_actor,p_request,p_op,p_resource,result);
 RETURN jsonb_build_object('status','COMMITTED','request_id',p_request,'value',result);
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA gramsetu_e08_cash_review FROM PUBLIC,anonymous,authenticated;
-- No server deployment role grants made here. Legacy TEST browser RPCs remain
-- unchanged for other exact fixtures; this candidate does not expose them.
COMMIT;
