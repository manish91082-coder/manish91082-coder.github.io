-- Default-empty, reviewed physical and financial evidence for LIVE pickup.
-- Trusted reviewer provisioning only. Existing TEST flows and historical
-- aftercare entitlement remain; new live evidence is not a caller assertion.
BEGIN;
CREATE TABLE marketplace.city_commercial_live_pickup_action_packets(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 order_id uuid NOT NULL REFERENCES marketplace.city_commercial_checkout_orders(order_id),
 return_id uuid REFERENCES marketplace.city_commercial_return_requests(return_id),
 operation text NOT NULL CHECK(operation IN('PACK','RETURN_REVIEW','RETURN_RECEIPT','RETURN_REFUND')),
 actor_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 reviewer_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 pack_staff_id uuid REFERENCES marketplace.city_commercial_pickup_staff_authorizations(id),
 return_staff_id uuid REFERENCES marketplace.city_commercial_return_staff_authorizations(id),
 quantity numeric(12,3) NOT NULL CHECK(quantity BETWEEN 1 AND 100 AND quantity=trunc(quantity)),
 physical_condition text CHECK(physical_condition IN('INTACT','DAMAGED','WRONG_ITEM','SAFETY_HOLD')),
 amount_minor bigint CHECK(amount_minor>0),
 evidence_sha256 text NOT NULL CHECK(evidence_sha256~'^[a-f0-9]{64}$'),
 private_reviewed_evidence_reference uuid NOT NULL UNIQUE,
 reviewed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 valid_until timestamptz NOT NULL,
 CHECK(reviewer_id<>actor_id AND isfinite(reviewed_at) AND isfinite(valid_until) AND valid_until>reviewed_at AND valid_until<=reviewed_at+interval '1 day'),
 CHECK((operation='PACK' AND return_id IS NULL AND pack_staff_id IS NOT NULL AND return_staff_id IS NULL AND physical_condition IS NULL AND amount_minor IS NULL)
 OR (operation='RETURN_REVIEW' AND return_id IS NOT NULL AND pack_staff_id IS NULL AND return_staff_id IS NOT NULL AND physical_condition IS NULL AND amount_minor IS NULL)
 OR (operation='RETURN_RECEIPT' AND return_id IS NOT NULL AND pack_staff_id IS NULL AND return_staff_id IS NOT NULL AND physical_condition IS NOT NULL AND amount_minor IS NULL)
 OR (operation='RETURN_REFUND' AND return_id IS NOT NULL AND pack_staff_id IS NULL AND return_staff_id IS NULL AND physical_condition IS NULL AND amount_minor IS NOT NULL))
);
CREATE TABLE marketplace.city_commercial_live_pickup_packet_revocations(
 packet_id uuid PRIMARY KEY REFERENCES marketplace.city_commercial_live_pickup_action_packets(id),
 reason_sha256 text NOT NULL CHECK(reason_sha256~'^[a-f0-9]{64}$'),
 revoked_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['city_commercial_live_pickup_action_packets','city_commercial_live_pickup_packet_revocations'] LOOP
 EXECUTE format('ALTER TABLE marketplace.%I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('REVOKE ALL ON marketplace.%I FROM PUBLIC,anonymous,authenticated',t);
 EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.%I FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_checkout_rewrite()',t||'_immutable',t);
 END LOOP;
END $$;
CREATE FUNCTION marketplace.lock_live_pickup_packet_revocation() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
BEGIN PERFORM 1 FROM marketplace.city_commercial_live_pickup_action_packets WHERE id=NEW.packet_id FOR UPDATE; RETURN NEW; END $$;
CREATE TRIGGER live_pickup_packet_revocation_lock BEFORE INSERT ON marketplace.city_commercial_live_pickup_packet_revocations
 FOR EACH ROW EXECUTE FUNCTION marketplace.lock_live_pickup_packet_revocation();

-- No new client grant. Exact binding including canonical return/order owner,
-- independently reviewed scope and active reviewer. The parent RPC already
-- checks the actor's current operation-specific staff or Finance authority.
-- This function deliberately has no current sales/launch flag: aftercare must
-- survive sale revocation. No raw evidence/PII is exposed.
CREATE FUNCTION marketplace.require_city_commercial_pickup_action_packet(
 p_packet uuid,p_order uuid,p_return uuid,p_operation text,p_actor uuid,p_pack_staff uuid,p_return_staff uuid,
 p_quantity numeric,p_condition text,p_amount bigint,p_digest text)
RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE c marketplace.city_commercial_checkout_orders; p marketplace.city_commercial_live_pickup_action_packets;
 buyer uuid; counter_org uuid;
BEGIN
 SELECT * INTO c FROM marketplace.city_commercial_checkout_orders WHERE order_id=p_order FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'reviewed_pickup_packet_required' USING ERRCODE='42501'; END IF;
 SELECT user_id INTO buyer FROM marketplace.customer_profiles WHERE id=c.customer_profile_id FOR SHARE;
 SELECT organisation_id INTO counter_org FROM marketplace.inventory_locations WHERE id=c.pickup_location_id FOR SHARE;
 SELECT * INTO p FROM marketplace.city_commercial_live_pickup_action_packets WHERE id=p_packet FOR UPDATE;
 IF NOT FOUND OR buyer IS NULL OR counter_org IS NULL OR
 (p.order_id,p.return_id,p.operation,p.actor_id,p.pack_staff_id,p.return_staff_id,p.quantity,p.physical_condition,p.amount_minor,p.evidence_sha256)
 IS DISTINCT FROM (p_order,p_return,p_operation,p_actor,p_pack_staff,p_return_staff,p_quantity,p_condition,p_amount,p_digest)
 OR p.actor_id=buyer OR p.reviewer_id=buyer OR p.reviewed_at>clock_timestamp() OR p.valid_until<=clock_timestamp()
 OR p.quantity>c.quantity OR (p_operation='PACK' AND p.quantity<>c.quantity)
 OR EXISTS(SELECT 1 FROM marketplace.city_commercial_live_pickup_packet_revocations WHERE packet_id=p.id)
 OR (p_return IS NOT NULL AND NOT EXISTS(SELECT 1 FROM marketplace.returns r JOIN marketplace.city_commercial_return_requests q ON q.return_id=r.id WHERE r.id=p_return AND r.order_id=p_order AND r.customer_profile_id=c.customer_profile_id AND q.requested_quantity>=p.quantity))
 THEN RAISE EXCEPTION 'reviewed_pickup_packet_required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=p.reviewer_id AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL FOR SHARE;
 IF NOT FOUND OR EXISTS(SELECT 1 FROM marketplace.organisation_members WHERE user_id=p.reviewer_id AND organisation_id IN(c.seller_organisation_id,counter_org) AND membership_status='ACTIVE') THEN
 RAISE EXCEPTION 'independent_pickup_packet_review_required' USING ERRCODE='42501'; END IF;
END $$;

-- At the canonical append boundary, not just UI. Earlier statements in the
-- same transaction (including quarantine movements and order state) roll back
-- on denial. Exact replay of an already-recorded canonical action is unchanged.
CREATE FUNCTION marketplace.guard_city_commercial_live_pickup_action_packet()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE c marketplace.city_commercial_checkout_orders; ord uuid; ret uuid; op text; actor uuid; ps uuid; rs uuid; qty numeric; cond text; amount bigint; digest text;
BEGIN
 IF TG_TABLE_NAME='city_commercial_pickup_pack_evidence' THEN
  ord:=NEW.order_id;op:='PACK';actor:=NEW.actor_user_id;ps:=NEW.staff_authorization_id;digest:=NEW.evidence_sha256;
 ELSIF TG_TABLE_NAME='city_commercial_return_reviews' THEN
  ret:=NEW.return_id;op:='RETURN_REVIEW';actor:=NEW.reviewer_user_id;rs:=NEW.staff_authorization_id;qty:=NEW.reviewed_quantity;digest:=NEW.approval_evidence_sha256;
 ELSIF TG_TABLE_NAME='city_commercial_return_receipt_attestations' THEN
  ret:=NEW.return_id;op:='RETURN_RECEIPT';actor:=NEW.receiver_user_id;rs:=NEW.staff_authorization_id;qty:=NEW.received_quantity;cond:=NEW.physical_condition;digest:=NEW.evidence_sha256;
 ELSIF TG_TABLE_NAME='city_commercial_refund_intents' THEN
  -- Shared table: this lane covers pickup delivered-return only, not home
  -- or separate pre-delivery cancellation/recovery.
  IF NEW.return_id IS NULL THEN RETURN NEW; END IF;
  ret:=NEW.return_id;op:='RETURN_REFUND';actor:=NEW.approved_by;qty:=NEW.approved_quantity;amount:=NEW.amount_minor;digest:=NEW.approval_sha256;
 ELSE RAISE EXCEPTION 'unknown_pickup_packet_boundary' USING ERRCODE='42501'; END IF;
 IF ret IS NOT NULL THEN SELECT order_id INTO ord FROM marketplace.returns WHERE id=ret; END IF;
 SELECT * INTO c FROM marketplace.city_commercial_checkout_orders WHERE order_id=ord FOR SHARE;
 IF NOT FOUND THEN
  IF TG_TABLE_NAME='city_commercial_refund_intents' AND EXISTS(SELECT 1 FROM marketplace.city_commercial_home_checkout_orders WHERE order_id=ord) THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'canonical_pickup_packet_scope_required' USING ERRCODE='42501';
 END IF;
 IF c.mode='test' THEN RETURN NEW; END IF;
 IF c.mode<>'live' OR actor IS DISTINCT FROM marketplace.current_auth_user_id() THEN RAISE EXCEPTION 'reviewed_pickup_packet_required' USING ERRCODE='42501'; END IF;
 IF op='PACK' THEN
  qty:=c.quantity;
  IF NEW.stock_reservation_id<>c.stock_reservation_id THEN RAISE EXCEPTION 'reviewed_pickup_packet_required' USING ERRCODE='42501'; END IF;
 END IF;
 PERFORM marketplace.require_city_commercial_pickup_action_packet(NEW.request_id,ord,ret,op,actor,ps,rs,qty,cond,amount,digest);
 RETURN NEW;
END $$;
CREATE TRIGGER live_pickup_pack_packet BEFORE INSERT ON marketplace.city_commercial_pickup_pack_evidence FOR EACH ROW EXECUTE FUNCTION marketplace.guard_city_commercial_live_pickup_action_packet();
CREATE TRIGGER live_pickup_return_review_packet BEFORE INSERT ON marketplace.city_commercial_return_reviews FOR EACH ROW EXECUTE FUNCTION marketplace.guard_city_commercial_live_pickup_action_packet();
CREATE TRIGGER live_pickup_return_receipt_packet BEFORE INSERT ON marketplace.city_commercial_return_receipt_attestations FOR EACH ROW EXECUTE FUNCTION marketplace.guard_city_commercial_live_pickup_action_packet();
CREATE TRIGGER live_pickup_return_refund_packet BEFORE INSERT ON marketplace.city_commercial_refund_intents FOR EACH ROW EXECUTE FUNCTION marketplace.guard_city_commercial_live_pickup_action_packet();
REVOKE ALL ON FUNCTION marketplace.lock_live_pickup_packet_revocation(),marketplace.require_city_commercial_pickup_action_packet(uuid,uuid,uuid,text,uuid,uuid,uuid,numeric,text,bigint,text),marketplace.guard_city_commercial_live_pickup_action_packet() FROM PUBLIC,anonymous,authenticated;
COMMIT;
