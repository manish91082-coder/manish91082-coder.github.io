-- Protected center cash test review packet boundary. No client-supplied raw
-- evidence, observed amount, payment/capture edit or home COD.
BEGIN;
CREATE TABLE marketplace.city_commercial_center_cash_review_packets(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), order_id uuid NOT NULL REFERENCES marketplace.city_commercial_center_cash_orders(order_id),
 stage text NOT NULL CHECK(stage IN('COLLECTED','COUNTED','FINANCE')), expected_actor uuid NOT NULL REFERENCES neon_auth."user"(id), observed_minor bigint NOT NULL CHECK(observed_minor BETWEEN 0 AND 999999999),
 evidence_sha256 text NOT NULL CHECK(evidence_sha256~'^[0-9a-f]{64}$'), private_evidence_reference uuid NOT NULL UNIQUE, independent_reviewer_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 reviewed_at timestamptz NOT NULL CHECK(isfinite(reviewed_at)), expires_at timestamptz NOT NULL CHECK(isfinite(expires_at)), revoked_at timestamptz,
 CHECK(expected_actor<>independent_reviewer_id AND reviewed_at<expires_at)
);
CREATE UNIQUE INDEX center_cash_one_current_packet ON marketplace.city_commercial_center_cash_review_packets(order_id,stage) WHERE revoked_at IS NULL;
CREATE TABLE marketplace.city_commercial_center_cash_packet_applications(
 packet_id uuid PRIMARY KEY REFERENCES marketplace.city_commercial_center_cash_review_packets(id), request_id uuid NOT NULL UNIQUE, actor_user_id uuid NOT NULL REFERENCES neon_auth."user"(id), payment_event_id uuid NOT NULL UNIQUE REFERENCES marketplace.payment_events(id), applied_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE marketplace.city_commercial_center_cash_review_packets ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_commercial_center_cash_packet_applications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.city_commercial_center_cash_review_packets,marketplace.city_commercial_center_cash_packet_applications FROM PUBLIC,anonymous,authenticated;
CREATE TRIGGER center_cash_packet_history BEFORE UPDATE ON marketplace.city_commercial_center_cash_review_packets FOR EACH ROW EXECUTE FUNCTION marketplace.guard_city_commercial_activation_proof();
CREATE TRIGGER center_cash_packet_no_delete BEFORE DELETE OR TRUNCATE ON marketplace.city_commercial_center_cash_review_packets FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();
CREATE TRIGGER center_cash_packet_application_history BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.city_commercial_center_cash_packet_applications FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();
CREATE FUNCTION marketplace.city_commercial_center_cash_stage_actor(p_order uuid,p_stage text) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
 SELECT CASE p_stage WHEN 'COLLECTED' THEN collector.user_id WHEN 'COUNTED' THEN receiver.user_id WHEN 'FINANCE' THEN g.finance_reviewer_id ELSE NULL END
 FROM marketplace.city_commercial_center_cash_orders co JOIN marketplace.city_commercial_center_cash_authorizations g ON g.id=co.authorization_id JOIN marketplace.organisation_members collector ON collector.id=g.collector_member_id JOIN marketplace.organisation_members receiver ON receiver.id=g.receiver_member_id WHERE co.order_id=p_order
 AND (CASE p_stage WHEN 'COLLECTED' THEN collector.membership_status='ACTIVE' WHEN 'COUNTED' THEN receiver.membership_status='ACTIVE' WHEN 'FINANCE' THEN EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=g.finance_reviewer_id AND platform_role='FINANCE' AND revoked_at IS NULL) ELSE false END)
$$;
CREATE FUNCTION marketplace.city_commercial_center_cash_packet_current(p_id uuid) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE p marketplace.city_commercial_center_cash_review_packets; co marketplace.city_commercial_center_cash_orders; c marketplace.city_commercial_checkout_orders; g marketplace.city_commercial_center_cash_authorizations; center uuid;
BEGIN
 IF current_database()!~'^gramsetu_stock_test_[0-9a-f]{12}$' THEN RETURN false; END IF;
 SELECT * INTO p FROM marketplace.city_commercial_center_cash_review_packets WHERE id=p_id FOR SHARE;
 SELECT * INTO co FROM marketplace.city_commercial_center_cash_orders WHERE order_id=p.order_id FOR SHARE;
 SELECT * INTO c FROM marketplace.city_commercial_checkout_orders WHERE order_id=p.order_id FOR SHARE;
 SELECT * INTO g FROM marketplace.city_commercial_center_cash_authorizations WHERE id=co.authorization_id FOR SHARE;
 SELECT organisation_id INTO center FROM marketplace.partner_profiles WHERE id=c.pickup_partner_id FOR SHARE;
 IF p.id IS NULL OR co.order_id IS NULL OR c.order_id IS NULL OR g.id IS NULL OR p.revoked_at IS NOT NULL OR p.reviewed_at>clock_timestamp() OR p.expires_at<=clock_timestamp() OR p.expires_at>g.valid_until OR p.expected_actor IS DISTINCT FROM marketplace.city_commercial_center_cash_stage_actor(p.order_id,p.stage) OR p.independent_reviewer_id IN(co.buyer_user_id,g.finance_reviewer_id) OR p.independent_reviewer_id=marketplace.city_commercial_center_cash_stage_actor(p.order_id,'COLLECTED') OR p.independent_reviewer_id=marketplace.city_commercial_center_cash_stage_actor(p.order_id,'COUNTED') OR NOT marketplace.city_commercial_center_cash_scope(p.order_id,g.id,false) THEN RETURN false; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=p.independent_reviewer_id AND platform_role IN('OPERATIONS_ADMIN','VERIFIER') AND revoked_at IS NULL FOR SHARE;
 IF NOT FOUND OR EXISTS(SELECT 1 FROM marketplace.organisation_members WHERE user_id=p.independent_reviewer_id AND organisation_id IN(center,c.seller_organisation_id) AND membership_status='ACTIVE') THEN RETURN false; END IF;
 IF p.stage IN('COUNTED','FINANCE') AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_center_cash_journal WHERE order_id=p.order_id AND event_type='COLLECTED') THEN RETURN false; END IF;
 IF p.stage='FINANCE' AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_center_cash_journal WHERE order_id=p.order_id AND event_type='COUNTED') THEN RETURN false; END IF;
 RETURN true;
END $$;
-- Trusted reviewer provisions a private evidence reference, not just a caller
-- assertion. Until a real evidence provider exists, only synthetic DB fixtures.
CREATE FUNCTION marketplace.validate_city_commercial_center_cash_packet() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
BEGIN
 IF NOT marketplace.city_commercial_center_cash_packet_current(NEW.id) OR EXISTS(SELECT 1 FROM marketplace.city_commercial_center_cash_journal WHERE order_id=NEW.order_id AND (event_type=NEW.stage OR (NEW.stage='FINANCE' AND event_type IN('FINANCE_MATCHED','FINANCE_DISCREPANCY')))) THEN RAISE EXCEPTION 'center_cash_review_packet_invalid' USING ERRCODE='55000'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER center_cash_packet_validate AFTER INSERT ON marketplace.city_commercial_center_cash_review_packets FOR EACH ROW EXECUTE FUNCTION marketplace.validate_city_commercial_center_cash_packet();
CREATE FUNCTION marketplace.apply_my_city_commercial_center_cash_packet(p_packet uuid,p_request uuid,p_confirmed boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=marketplace.current_auth_user_id(); p marketplace.city_commercial_center_cash_review_packets; app marketplace.city_commercial_center_cash_packet_applications; j marketplace.city_commercial_center_cash_journal; result jsonb;
BEGIN
 IF actor IS NULL OR p_request IS NULL OR p_confirmed IS DISTINCT FROM true OR current_database()!~'^gramsetu_stock_test_[0-9a-f]{12}$' THEN RAISE EXCEPTION 'center_cash_packet_confirmation_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO p FROM marketplace.city_commercial_center_cash_review_packets WHERE id=p_packet AND expected_actor=actor;
 IF NOT FOUND THEN RAISE EXCEPTION 'center_cash_packet_actor_required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM marketplace.orders WHERE id=p.order_id FOR UPDATE;
 SELECT * INTO p FROM marketplace.city_commercial_center_cash_review_packets WHERE id=p_packet AND expected_actor=actor FOR UPDATE;
 SELECT * INTO app FROM marketplace.city_commercial_center_cash_packet_applications WHERE packet_id=p.id;
 IF FOUND THEN IF app.request_id<>p_request OR app.actor_user_id<>actor THEN RAISE EXCEPTION 'center_cash_packet_replay_conflict' USING ERRCODE='22023'; END IF;
 IF actor IS DISTINCT FROM marketplace.city_commercial_center_cash_stage_actor(p.order_id,p.stage) THEN RAISE EXCEPTION 'center_cash_packet_actor_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO j FROM marketplace.city_commercial_center_cash_journal WHERE payment_event_id=app.payment_event_id;
 RETURN jsonb_build_object('order_id',p.order_id,'stage',j.event_type,'test_only',true,'packet_id',p.id); END IF;
 IF NOT marketplace.city_commercial_center_cash_packet_current(p.id) THEN RAISE EXCEPTION 'center_cash_packet_not_current' USING ERRCODE='55000'; END IF;
 result:=marketplace.record_city_commercial_center_cash(p.order_id,p_request,p.stage,p.observed_minor,p.evidence_sha256,true);
 SELECT * INTO j FROM marketplace.city_commercial_center_cash_journal WHERE request_id=p_request AND order_id=p.order_id AND actor_user_id=actor;
 IF NOT FOUND OR j.observed_minor<>p.observed_minor OR j.evidence_sha256<>p.evidence_sha256 THEN RAISE EXCEPTION 'center_cash_packet_application_mismatch' USING ERRCODE='55000'; END IF;
 INSERT INTO marketplace.city_commercial_center_cash_packet_applications(packet_id,request_id,actor_user_id,payment_event_id) VALUES(p.id,p_request,actor,j.payment_event_id);
 RETURN result||jsonb_build_object('packet_id',p.id);
END $$;
-- Buyer sees own order only. Work roles see exact assigned order+packet only.
-- No raw evidence digest, storage reference, payment provider or private actor IDs.
CREATE FUNCTION marketplace.list_my_city_commercial_center_cash_work(p_role text,p_limit integer DEFAULT 20) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=marketplace.current_auth_user_id(); r record; rows jsonb:='[]'; state text; packet uuid; observed bigint; gate uuid; kind text;
BEGIN
 IF current_database()!~'^gramsetu_stock_test_[0-9a-f]{12}$' OR actor IS NULL OR p_role IS NULL OR p_role NOT IN('BUYER','COLLECTED','COUNTED','FINANCE') OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 20 THEN RAISE EXCEPTION 'center_cash_ui_scope_required' USING ERRCODE='42501'; END IF;
 FOR r IN SELECT c.order_id,c.offer_scope_id,c.pickup_approval_id,c.amount_minor,o.order_status,l.product_name_snapshot,loc.location_name,co.authorization_id,co.payment_id,p.payment_status
 FROM marketplace.city_commercial_checkout_orders c JOIN marketplace.orders o ON o.id=c.order_id JOIN marketplace.order_lines l ON l.order_id=c.order_id JOIN marketplace.inventory_locations loc ON loc.id=c.pickup_location_id LEFT JOIN marketplace.city_commercial_center_cash_orders co ON co.order_id=c.order_id LEFT JOIN marketplace.payments p ON p.id=co.payment_id
 WHERE c.mode='test' AND ((p_role='BUYER' AND EXISTS(SELECT 1 FROM marketplace.customer_profiles cp WHERE cp.id=c.customer_profile_id AND cp.user_id=actor) AND (co.order_id IS NOT NULL OR (o.order_status='SELLER_ACCEPTED' AND NOT EXISTS(SELECT 1 FROM marketplace.payments px WHERE px.order_id=o.id) AND NOT EXISTS(SELECT 1 FROM marketplace.commercial_payment_intents i WHERE i.order_id=o.id)))) OR (p_role<>'BUYER' AND co.order_id IS NOT NULL AND marketplace.city_commercial_center_cash_stage_actor(o.id,p_role)=actor))
 ORDER BY c.created_at DESC,c.order_id LIMIT p_limit
 LOOP
 state:='NONE';packet:=NULL;observed:=NULL;gate:=NULL;kind:=NULL;
 IF r.payment_id IS NULL THEN
  SELECT g.id INTO gate FROM marketplace.city_commercial_center_cash_authorizations g WHERE g.offer_scope_id=r.offer_scope_id AND g.pickup_approval_id=r.pickup_approval_id AND marketplace.city_commercial_center_cash_scope(r.order_id,g.id,true) LIMIT 1;
  IF gate IS NULL THEN CONTINUE; END IF;state:='CHOOSE';
 ELSE
  IF EXISTS(SELECT 1 FROM marketplace.city_commercial_center_cash_journal WHERE order_id=r.order_id AND event_type='FINANCE_DISCREPANCY') THEN state:='DISCREPANCY_REVIEW';
  ELSIF r.payment_status='CAPTURED' THEN state:='MATCHED_TEST';
  ELSE state:='PENDING_REVIEW'; END IF;
  IF p_role<>'BUYER' AND state='PENDING_REVIEW' THEN
   SELECT p.id,p.observed_minor INTO packet,observed FROM marketplace.city_commercial_center_cash_review_packets p WHERE p.order_id=r.order_id AND p.stage=p_role AND p.expected_actor=actor AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_center_cash_packet_applications WHERE packet_id=p.id) AND marketplace.city_commercial_center_cash_packet_current(p.id) LIMIT 1;
   IF packet IS NOT NULL THEN state:='APPLY_PACKET';kind:=p_role; END IF;
  END IF;
 END IF;
 rows:=rows||jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('order_id',r.order_id,'product_name',r.product_name_snapshot,'site_name',r.location_name,'total_minor',r.amount_minor,'state',state,'authorization_id',gate,'packet_id',packet,'observed_minor',observed,'stage',kind,'order_status',r.order_status)));
 END LOOP;
 RETURN jsonb_build_object('test_only',true,'actor_id',actor,'role',p_role,'rows',rows);
END $$;
-- The old raw evidence function is now only an internal service primitive.
REVOKE ALL ON FUNCTION marketplace.record_city_commercial_center_cash(uuid,uuid,text,bigint,text,boolean) FROM PUBLIC,anonymous,authenticated;
REVOKE ALL ON FUNCTION marketplace.city_commercial_center_cash_stage_actor(uuid,text),marketplace.city_commercial_center_cash_packet_current(uuid),marketplace.validate_city_commercial_center_cash_packet(),marketplace.apply_my_city_commercial_center_cash_packet(uuid,uuid,boolean),marketplace.list_my_city_commercial_center_cash_work(text,integer) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.apply_my_city_commercial_center_cash_packet(uuid,uuid,boolean),marketplace.list_my_city_commercial_center_cash_work(text,integer) TO authenticated;
COMMIT;
