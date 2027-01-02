-- 0185 home aftercare queue and privately reviewed, typed action packets.
-- No upload-to-approval promotion. Test only, separate trusted evidence review.
BEGIN;
CREATE TABLE marketplace.city_commercial_home_return_action_packets(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),return_id uuid NOT NULL REFERENCES marketplace.city_commercial_home_return_requests(return_id),
 operation text NOT NULL CHECK(operation IN('SELLER_REVIEW','CENTER_RECEIPT','FINANCE_REFUND','OPS_REFUND')),
 actor_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 quantity integer CHECK(quantity BETWEEN 1 AND 100),condition text CHECK(condition IN('INTACT','DAMAGED','WRONG_ITEM','SAFETY_HOLD')),
 amount_minor bigint CHECK(amount_minor>0),private_reviewed_evidence_reference uuid NOT NULL UNIQUE,
 evidence_sha256 text NOT NULL CHECK(evidence_sha256~'^[a-f0-9]{64}$'),
 reviewed_at timestamptz NOT NULL DEFAULT clock_timestamp(),valid_until timestamptz NOT NULL CHECK(isfinite(valid_until)),
 CHECK(valid_until>reviewed_at AND valid_until<=reviewed_at+interval '1 day'),
 CHECK((operation='SELLER_REVIEW' AND quantity IS NOT NULL AND condition IS NULL AND amount_minor IS NULL)
 OR (operation='CENTER_RECEIPT' AND quantity IS NOT NULL AND condition IS NOT NULL AND amount_minor IS NULL)
 OR (operation IN('FINANCE_REFUND','OPS_REFUND') AND quantity IS NULL AND condition IS NULL AND amount_minor IS NOT NULL))
);
CREATE TABLE marketplace.city_commercial_home_return_action_packet_results(
 packet_id uuid PRIMARY KEY REFERENCES marketplace.city_commercial_home_return_action_packets(id),
 return_id uuid NOT NULL REFERENCES marketplace.city_commercial_home_return_requests(return_id),
 result jsonb NOT NULL CHECK(jsonb_typeof(result)='object'),recorded_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE marketplace.city_commercial_home_return_action_packet_revocations(
 packet_id uuid PRIMARY KEY REFERENCES marketplace.city_commercial_home_return_action_packets(id),
 reason_sha256 text NOT NULL CHECK(reason_sha256~'^[a-f0-9]{64}$'),revoked_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
DO $$ DECLARE n text;BEGIN
 FOREACH n IN ARRAY ARRAY['city_commercial_home_return_action_packets','city_commercial_home_return_action_packet_results','city_commercial_home_return_action_packet_revocations'] LOOP
 EXECUTE format('ALTER TABLE marketplace.%I ENABLE ROW LEVEL SECURITY',n);
 EXECUTE format('REVOKE ALL ON marketplace.%I FROM PUBLIC,anonymous,authenticated',n);
 EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.%I FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_checkout_rewrite()',n||'_immutable',n);
 END LOOP;
END $$;
CREATE FUNCTION marketplace.lock_home_return_packet_revocation() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,marketplace AS $$
BEGIN PERFORM 1 FROM marketplace.city_commercial_home_return_action_packets WHERE id=NEW.packet_id FOR UPDATE;RETURN NEW;END $$;
CREATE TRIGGER home_return_packet_revocation_lock BEFORE INSERT ON marketplace.city_commercial_home_return_action_packet_revocations FOR EACH ROW EXECUTE FUNCTION marketplace.lock_home_return_packet_revocation();

-- Role scope independent from commerce sale availability. Private exact
-- pending actor/return binding. No user-selected arbitrary evidence.
CREATE FUNCTION marketplace.home_return_packet_actor_current(p_return uuid,p_actor uuid,p_operation text) RETURNS boolean
LANGUAGE plpgsql SET search_path=pg_catalog,marketplace AS $$
DECLARE r marketplace.city_commercial_home_return_requests;h marketplace.city_commercial_home_checkout_orders;site_org uuid;org uuid;op text;
BEGIN
 IF p_actor IS NULL OR NOT marketplace.commercial_payment_mode_matches_database('test') THEN RETURN false;END IF;
 SELECT * INTO r FROM marketplace.city_commercial_home_return_requests WHERE return_id=p_return;
 IF NOT FOUND OR p_actor=r.buyer_user_id THEN RETURN false;END IF;
 IF p_operation IN('FINANCE_REFUND','OPS_REFUND') THEN RETURN marketplace.city_commercial_home_refund_actor(p_return,p_actor,CASE WHEN p_operation='FINANCE_REFUND' THEN 'FINANCE' ELSE 'OPERATIONS_ADMIN' END);END IF;
 IF p_operation NOT IN('SELLER_REVIEW','CENTER_RECEIPT') THEN RETURN false;END IF;
 SELECT * INTO h FROM marketplace.city_commercial_home_checkout_orders WHERE order_id=r.order_id AND mode='test';
 IF NOT FOUND THEN RETURN false;END IF;
 SELECT loc.organisation_id INTO site_org FROM marketplace.city_commercial_offer_scopes s JOIN marketplace.partner_pickup_site_approvals a ON a.id=s.pickup_approval_id JOIN marketplace.inventory_locations loc ON loc.id=a.pickup_location_id WHERE s.id=h.source_offer_scope_id;
 org:=CASE WHEN p_operation='SELLER_REVIEW' THEN h.seller_org_id ELSE site_org END;
 op:=CASE WHEN p_operation='SELLER_REVIEW' THEN 'REVIEW' ELSE 'RECEIVE' END;
 IF p_operation='CENTER_RECEIPT' AND EXISTS(SELECT 1 FROM marketplace.city_commercial_home_return_reviews WHERE return_id=p_return AND reviewer_id=p_actor) THEN RETURN false;END IF;
 RETURN EXISTS(SELECT 1 FROM marketplace.city_commercial_home_return_staff s JOIN marketplace.organisation_members m ON m.id=s.member_id WHERE s.policy_id=r.policy_id AND s.operation=op AND s.revoked_at IS NULL AND s.approved_at<=clock_timestamp() AND s.valid_until>clock_timestamp() AND m.organisation_id=org AND m.user_id=p_actor AND m.membership_status='ACTIVE' AND m.member_role IN('OWNER','ADMIN','SELLER_OPERATOR','INVENTORY_OPERATOR','PARTNER_OPERATOR'));
END $$;

CREATE FUNCTION marketplace.apply_my_city_commercial_home_return_packet(p_packet_id uuid,p_confirmed boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE u uuid:=marketplace.current_auth_user_id();p marketplace.city_commercial_home_return_action_packets;r marketplace.city_commercial_home_return_requests;prior marketplace.city_commercial_home_return_action_packet_results;v uuid;result jsonb;
BEGIN
 IF u IS NULL OR p_confirmed IS DISTINCT FROM true OR NOT marketplace.commercial_payment_mode_matches_database('test') THEN RAISE EXCEPTION 'home_return_packet_denied' USING ERRCODE='42501';END IF;
 SELECT * INTO p FROM marketplace.city_commercial_home_return_action_packets WHERE id=p_packet_id;
 IF NOT FOUND OR p.actor_id<>u THEN RAISE EXCEPTION 'home_return_packet_denied' USING ERRCODE='42501';END IF;
 SELECT * INTO STRICT r FROM marketplace.city_commercial_home_return_requests WHERE return_id=p.return_id;
 PERFORM 1 FROM marketplace.orders WHERE id=r.order_id FOR UPDATE;
 SELECT * INTO STRICT p FROM marketplace.city_commercial_home_return_action_packets WHERE id=p_packet_id FOR UPDATE;
 IF p.reviewed_at>clock_timestamp() OR NOT marketplace.home_return_packet_actor_current(p.return_id,u,p.operation) OR EXISTS(SELECT 1 FROM marketplace.city_commercial_home_return_action_packet_revocations WHERE packet_id=p.id)
 THEN RAISE EXCEPTION 'home_return_packet_denied' USING ERRCODE='42501';END IF;
 SELECT * INTO prior FROM marketplace.city_commercial_home_return_action_packet_results WHERE packet_id=p.id;
 IF FOUND THEN RETURN prior.result;END IF;
 IF p.valid_until<=clock_timestamp() THEN RAISE EXCEPTION 'home_return_packet_expired' USING ERRCODE='55000';END IF;
 IF p.operation='SELLER_REVIEW' THEN
  v:=marketplace.approve_city_commercial_home_return(r.order_id,r.return_id,p.id,p.quantity,p.evidence_sha256,true);
  result:=jsonb_build_object('status','RETURN_REVIEWED','refundId',NULL);
 ELSIF p.operation='CENTER_RECEIPT' THEN
  v:=marketplace.receive_city_commercial_home_return(r.order_id,r.return_id,p.id,p.quantity,p.condition,p.evidence_sha256,true);
  result:=jsonb_build_object('status','RETURN_RECEIVED_QUARANTINE','refundId',NULL);
 ELSE
  v:=marketplace.approve_my_city_commercial_home_refund(r.return_id,p.id,CASE WHEN p.operation='FINANCE_REFUND' THEN 'FINANCE' ELSE 'OPERATIONS_ADMIN' END,p.amount_minor,p.evidence_sha256,true);
  result:=jsonb_build_object('status',CASE WHEN v IS NULL THEN 'AWAITING_INDEPENDENT_REFUND_REVIEW' ELSE 'REFUND_AUTHORIZED_NOT_PAID' END,'refundId',v);
 END IF;
 result:=result||jsonb_build_object('packetId',p.id,'returnId',r.return_id,'operation',p.operation,'testOnly',true);
 INSERT INTO marketplace.city_commercial_home_return_action_packet_results(packet_id,return_id,result) VALUES(p.id,r.return_id,result);
 RETURN result;
END $$;

CREATE FUNCTION marketplace.list_my_city_commercial_home_return_work(p_role text,p_limit integer DEFAULT 20) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE u uuid:=marketplace.current_auth_user_id();r record;op text;packet marketplace.city_commercial_home_return_action_packets;rows jsonb:='[]';state text;status text;deadline timestamptz;refund_state text;
BEGIN
 IF u IS NULL OR p_role NOT IN('BUYER','SELLER','CENTER','FINANCE','OPERATIONS_ADMIN') OR p_role IS NULL OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 30 OR NOT marketplace.commercial_payment_mode_matches_database('test') THEN RAISE EXCEPTION 'home_return_queue_denied' USING ERRCODE='42501';END IF;
 IF p_role IN('FINANCE','OPERATIONS_ADMIN') AND NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=u AND platform_role=p_role AND revoked_at IS NULL) THEN RAISE EXCEPTION 'home_return_queue_denied' USING ERRCODE='42501';END IF;
 op:=CASE p_role WHEN 'SELLER' THEN 'SELLER_REVIEW' WHEN 'CENTER' THEN 'CENTER_RECEIPT' WHEN 'FINANCE' THEN 'FINANCE_REFUND' WHEN 'OPERATIONS_ADMIN' THEN 'OPS_REFUND' ELSE NULL END;
 FOR r IN SELECT h.order_id,h.quantity AS order_quantity,ln.product_name_snapshot AS product_name,hand.handed_over_at,
  buyer.user_id AS buyer_id,policy.id AS policy_id,policy.general_days,policy.wrong_damaged_days,
  req.return_id,req.quantity AS return_quantity,req.reason,ret.return_status,rf.refund_status,rf.amount AS refund_amount,
  EXISTS(SELECT 1 FROM marketplace.city_commercial_settlement_allocations WHERE order_id=h.order_id) AS allocated
 FROM marketplace.city_commercial_home_checkout_orders h JOIN marketplace.orders o ON o.id=h.order_id JOIN marketplace.customer_profiles buyer ON buyer.id=h.customer_profile_id
 JOIN marketplace.order_lines ln ON ln.id=h.order_line_id JOIN marketplace.city_commercial_home_handovers hand ON hand.order_id=h.order_id
 LEFT JOIN marketplace.city_commercial_home_return_policies policy ON policy.contract_id=h.contract_id AND policy.recorded_at<=h.created_at AND policy.valid_until>=h.created_at
 LEFT JOIN marketplace.city_commercial_home_return_requests req ON req.order_id=h.order_id LEFT JOIN marketplace.returns ret ON ret.id=req.return_id
 LEFT JOIN marketplace.city_commercial_home_refund_authorizations a ON a.return_id=req.return_id LEFT JOIN marketplace.refunds rf ON rf.id=a.refund_id
 WHERE h.mode='test' AND o.order_status IN('DELIVERED','RETURN_REQUESTED')
 AND ((p_role='BUYER' AND buyer.user_id=u) OR (p_role<>'BUYER' AND req.return_id IS NOT NULL AND marketplace.home_return_packet_actor_current(req.return_id,u,op)))
 ORDER BY hand.handed_over_at DESC,h.order_id LIMIT p_limit LOOP
  status:=COALESCE(r.return_status,'NO_RETURN');refund_state:=COALESCE(r.refund_status,CASE WHEN r.return_id IS NOT NULL AND r.allocated THEN 'SETTLEMENT_CORRECTION_REVIEW_REQUIRED' WHEN r.return_id IS NULL THEN 'NONE' ELSE 'REVIEW_REQUIRED' END);
  state:='NONE';deadline:=CASE WHEN r.policy_id IS NULL THEN NULL ELSE r.handed_over_at+make_interval(days=>r.wrong_damaged_days) END;
  packet:=NULL;
  IF p_role='BUYER' AND r.return_id IS NULL AND r.policy_id IS NOT NULL AND deadline>=clock_timestamp() THEN state:='REQUEST_RETURN';
  ELSIF p_role<>'BUYER' AND ((op='SELLER_REVIEW' AND status='REQUESTED') OR (op='CENTER_RECEIPT' AND status='APPROVED')
  OR (op IN('FINANCE_REFUND','OPS_REFUND') AND status='RECEIVED' AND NOT r.allocated AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_home_refund_reviews WHERE return_id=r.return_id AND review_role=p_role))) THEN
   state:='AWAITING_PRIVATE_REVIEW';
   SELECT * INTO packet FROM marketplace.city_commercial_home_return_action_packets pa WHERE pa.return_id=r.return_id AND pa.actor_id=u AND pa.operation=op AND pa.reviewed_at<=clock_timestamp() AND pa.valid_until>clock_timestamp() AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_home_return_action_packet_revocations WHERE packet_id=pa.id) AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_home_return_action_packet_results WHERE packet_id=pa.id)
   ORDER BY pa.reviewed_at DESC,pa.id LIMIT 1;
   IF FOUND THEN state:='APPLY_PACKET';END IF;
  END IF;
  rows:=rows||jsonb_build_array(jsonb_build_object('orderId',r.order_id,'productName',r.product_name,'orderQuantity',r.order_quantity,'deliveredAt',r.handed_over_at,'returnId',r.return_id,'returnQuantity',r.return_quantity,'returnReason',r.reason,'returnStatus',status,'refundStatus',refund_state,'refundAmountMinor',CASE WHEN r.refund_amount IS NULL THEN NULL ELSE (r.refund_amount*100)::bigint END,'returnDeadline',deadline,'changeMindDeadline',CASE WHEN r.policy_id IS NULL THEN NULL ELSE r.handed_over_at+make_interval(days=>r.general_days) END,'action',state,
   'packet',CASE WHEN packet.id IS NULL THEN NULL ELSE jsonb_build_object('packetId',packet.id,'operation',packet.operation,'quantity',packet.quantity,'condition',packet.condition,'amountMinor',packet.amount_minor,'reviewedAt',packet.reviewed_at,'validUntil',packet.valid_until) END,'testOnly',true));
 END LOOP;
 RETURN jsonb_build_object('mode','test','actorId',u,'role',p_role,'rows',rows);
END $$;
REVOKE ALL ON FUNCTION marketplace.lock_home_return_packet_revocation(),marketplace.home_return_packet_actor_current(uuid,uuid,text),marketplace.apply_my_city_commercial_home_return_packet(uuid,boolean),marketplace.list_my_city_commercial_home_return_work(text,integer),marketplace.approve_city_commercial_home_return(uuid,uuid,uuid,integer,text,boolean),marketplace.receive_city_commercial_home_return(uuid,uuid,uuid,integer,text,text,boolean),marketplace.approve_my_city_commercial_home_refund(uuid,uuid,text,bigint,text,boolean) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.apply_my_city_commercial_home_return_packet(uuid,boolean),marketplace.list_my_city_commercial_home_return_work(text,integer) TO authenticated;
COMMIT;
