-- Commercial-capable, default-off custody gateway. Requires canonical 0021 and 0030.
-- Trusted deployment owner must provision specific route/member/direction scope, with
-- actual field proof and bounded validity. The migration enables no route or member.
BEGIN;
CREATE TABLE marketplace.city_inventory_custody_authorizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  route_id uuid NOT NULL REFERENCES marketplace.inventory_transfer_routes(id),
  organisation_member_id uuid NOT NULL REFERENCES marketplace.organisation_members(id),
  direction text NOT NULL CHECK(direction IN ('DISPATCH','RECEIVE')),
  approval_evidence_sha256 text NOT NULL CHECK(approval_evidence_sha256 ~ '^[0-9a-f]{64}$'),
  authorized_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  valid_until timestamptz NOT NULL,
  revoked_at timestamptz,
  CHECK (isfinite(valid_until) AND valid_until > authorized_at),
  CHECK (revoked_at IS NULL OR revoked_at >= authorized_at)
);
CREATE UNIQUE INDEX city_inventory_custody_current_grant_idx
 ON marketplace.city_inventory_custody_authorizations(route_id,organisation_member_id,direction) WHERE revoked_at IS NULL;
ALTER TABLE marketplace.city_inventory_custody_authorizations ENABLE ROW LEVEL SECURITY;
-- Preserve the authorized scope and evidence. Renewal explicitly revokes old
-- authorization and inserts the next reviewed grant; no rewriting history.
CREATE FUNCTION marketplace.guard_city_inventory_custody_authorization()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
BEGIN
 IF TG_OP<>'UPDATE' THEN RAISE EXCEPTION 'custody_authorization_history_immutable' USING ERRCODE='55000'; END IF;
 IF OLD.revoked_at IS NOT NULL OR NEW.revoked_at IS NULL OR
    (to_jsonb(NEW)-'revoked_at') IS DISTINCT FROM (to_jsonb(OLD)-'revoked_at') THEN
   RAISE EXCEPTION 'custody_authorization_history_immutable' USING ERRCODE='55000'; END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER city_inventory_custody_grant_guard BEFORE UPDATE OR DELETE
 ON marketplace.city_inventory_custody_authorizations FOR EACH ROW
 EXECUTE FUNCTION marketplace.guard_city_inventory_custody_authorization();
CREATE TRIGGER city_inventory_custody_grant_no_truncate BEFORE TRUNCATE
 ON marketplace.city_inventory_custody_authorizations FOR EACH STATEMENT
 EXECUTE FUNCTION marketplace.guard_city_inventory_custody_authorization();
REVOKE ALL ON FUNCTION marketplace.guard_city_inventory_custody_authorization() FROM PUBLIC,anonymous,authenticated;
REVOKE ALL ON marketplace.city_inventory_custody_authorizations FROM PUBLIC, anonymous, authenticated;

-- Resolve actor from verified API context and pin the explicit operational grant,
-- current site and organisation membership during canonical movement creation.
CREATE FUNCTION marketplace.lock_city_inventory_custody_scope(p_route uuid,p_direction text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, marketplace, pg_temp AS $$
DECLARE v_actor uuid := marketplace.current_auth_user_id();
BEGIN
  IF v_actor IS NULL OR p_direction IS NULL OR p_direction NOT IN ('DISPATCH','RECEIVE') THEN
    RAISE EXCEPTION 'city_inventory_custody_scope_required' USING ERRCODE='42501';
  END IF;
  PERFORM 1
  FROM marketplace.city_inventory_custody_authorizations grant_row
  JOIN marketplace.inventory_transfer_routes route ON route.id=grant_row.route_id
  JOIN marketplace.inventory_locations loc ON loc.id=CASE p_direction WHEN 'DISPATCH' THEN route.source_location_id ELSE route.destination_location_id END
  JOIN marketplace.organisations org ON org.id=loc.organisation_id
  JOIN marketplace.organisation_members member ON member.id=grant_row.organisation_member_id
  WHERE grant_row.route_id=p_route AND grant_row.direction=p_direction
    AND grant_row.revoked_at IS NULL AND grant_row.valid_until>clock_timestamp()
    AND member.user_id=v_actor AND member.organisation_id=loc.organisation_id
    AND member.membership_status='ACTIVE' AND member.member_role IN ('OWNER','ADMIN','INVENTORY_OPERATOR')
    AND loc.location_status='ACTIVE' AND org.organisation_status IN ('VERIFIED','ACTIVE')
  FOR SHARE OF grant_row,loc,org,member;
  IF NOT FOUND THEN RAISE EXCEPTION 'city_inventory_custody_scope_required' USING ERRCODE='42501'; END IF;
  RETURN v_actor;
END;
$$;
REVOKE ALL ON FUNCTION marketplace.lock_city_inventory_custody_scope(uuid,text) FROM PUBLIC, anonymous, authenticated;

-- A bounded operational queue. No customer/order/finance/identity data.
CREATE FUNCTION marketplace.list_city_inventory_custody_work(p_direction text,p_limit integer DEFAULT 30)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE v_actor uuid:=marketplace.current_auth_user_id(); v_rows jsonb;
BEGIN
 IF v_actor IS NULL OR p_direction IS NULL OR p_direction NOT IN ('DISPATCH','RECEIVE') THEN
   RAISE EXCEPTION 'city_inventory_custody_scope_required' USING ERRCODE='42501'; END IF;
 IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 50 THEN RAISE EXCEPTION 'invalid_custody_limit' USING ERRCODE='22023'; END IF;
 WITH allowed AS (
  SELECT route.*
  FROM marketplace.city_inventory_custody_authorizations grant_row
  JOIN marketplace.inventory_transfer_routes route ON route.id=grant_row.route_id
  JOIN marketplace.inventory_locations loc ON loc.id=CASE p_direction WHEN 'DISPATCH' THEN route.source_location_id ELSE route.destination_location_id END
  JOIN marketplace.organisations org ON org.id=loc.organisation_id
  JOIN marketplace.organisation_members member ON member.id=grant_row.organisation_member_id
  WHERE grant_row.direction=p_direction AND grant_row.revoked_at IS NULL AND grant_row.valid_until>clock_timestamp()
   AND member.user_id=v_actor AND member.organisation_id=loc.organisation_id AND member.membership_status='ACTIVE'
   AND member.member_role IN ('OWNER','ADMIN','INVENTORY_OPERATOR') AND loc.location_status='ACTIVE'
   AND org.organisation_status IN ('VERIFIED','ACTIVE')
 ), work AS (
   SELECT route.id route_id, lot.id source_lot_id,NULL::uuid transfer_id,lot.product_sku_id,
     lot.lot_code,src.location_name source_site,dst.location_name destination_site,
     lot.quantity_available quantity,'DISPATCH_READY' status
   FROM allowed route
   JOIN marketplace.inventory_lots lot ON lot.inventory_location_id=route.source_location_id
    AND lot.organisation_id=route.stock_owner_id AND lot.product_sku_id=route.product_sku_id
   JOIN marketplace.inventory_locations src ON src.id=route.source_location_id
   JOIN marketplace.inventory_locations dst ON dst.id=route.destination_location_id
   JOIN marketplace.organisations dest_org ON dest_org.id=dst.organisation_id
   JOIN marketplace.organisations owner ON owner.id=route.stock_owner_id
   JOIN marketplace.product_skus sku ON sku.id=route.product_sku_id
   JOIN marketplace.fulfilment_handling_policies handling ON handling.product_sku_id=sku.id
   WHERE p_direction='DISPATCH' AND route.authorisation_status='VERIFIED'
    AND lot.lot_status='AVAILABLE' AND lot.quantity_available>0 AND (lot.expires_on IS NULL OR lot.expires_on>current_date)
    AND dst.location_status='ACTIVE' AND dest_org.organisation_status IN ('VERIFIED','ACTIVE')
    AND owner.organisation_status IN ('VERIFIED','ACTIVE') AND sku.product_status='ACTIVE'
    AND handling.verification_status='VERIFIED' AND handling.handling_class='AMBIENT'
    AND (NOT handling.requires_lot_expiry OR lot.expires_on IS NOT NULL)
   UNION ALL
   SELECT route.id,NULL::uuid,dispatch.transfer_id,dispatch.product_sku_id,
     lot.lot_code,src.location_name,dst.location_name,dispatch.quantity,'RECEIPT_REQUIRED'
   FROM allowed route JOIN marketplace.inventory_transfer_dispatches dispatch ON dispatch.route_id=route.id
     AND dispatch.destination_location_id=route.destination_location_id
   JOIN marketplace.inventory_lots lot ON lot.id=dispatch.source_lot_id
   JOIN marketplace.inventory_locations src ON src.id=route.source_location_id
   JOIN marketplace.inventory_locations dst ON dst.id=route.destination_location_id
   WHERE p_direction='RECEIVE' AND dispatch.dispatcher_id<>v_actor
    AND NOT EXISTS (SELECT 1 FROM marketplace.inventory_transfer_receipts r WHERE r.transfer_id=dispatch.transfer_id)
    AND NOT EXISTS (SELECT 1 FROM marketplace.inventory_transfer_discrepancies d WHERE d.transfer_id=dispatch.transfer_id)
 )
 SELECT COALESCE(jsonb_agg(to_jsonb(eligible)),'[]'::jsonb) INTO v_rows
 FROM (SELECT * FROM work ORDER BY route_id,source_lot_id,transfer_id LIMIT p_limit) eligible;
 RETURN v_rows;
END;
$$;
REVOKE ALL ON FUNCTION marketplace.list_city_inventory_custody_work(text,integer) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.list_city_inventory_custody_work(text,integer) TO authenticated;

CREATE FUNCTION marketplace.dispatch_city_inventory_custody(
 p_transfer_id uuid,p_route_id uuid,p_source_lot_id uuid,p_quantity numeric,p_evidence_sha256 text,p_confirmed boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE v_actor uuid; v_route marketplace.inventory_transfer_routes; v_lot marketplace.inventory_lots; v_dispatch marketplace.inventory_transfer_dispatches;
BEGIN
  IF p_confirmed IS DISTINCT FROM true THEN RAISE EXCEPTION 'physical_dispatch_confirmation_required' USING ERRCODE='22023'; END IF;
  v_actor:=marketplace.lock_city_inventory_custody_scope(p_route_id,'DISPATCH');
  -- Match canonical source-lot/route lock order; no untrusted actor parameter.
  SELECT * INTO v_lot FROM marketplace.inventory_lots WHERE id=p_source_lot_id FOR UPDATE;
  SELECT * INTO v_route FROM marketplace.inventory_transfer_routes WHERE id=p_route_id FOR SHARE;
  IF v_route.id IS NULL OR v_lot.id IS NULL THEN RAISE EXCEPTION 'city_inventory_custody_scope_required' USING ERRCODE='42501'; END IF;
  v_actor:=marketplace.lock_city_inventory_custody_scope(p_route_id,'DISPATCH');
  IF v_lot.inventory_location_id<>v_route.source_location_id OR v_lot.organisation_id<>v_route.stock_owner_id OR v_lot.product_sku_id<>v_route.product_sku_id THEN
    RAISE EXCEPTION 'city_inventory_custody_scope_required' USING ERRCODE='42501';
  END IF;
  -- Stock owner must be current, not merely a custodian. Destination cannot be
  -- a suspended organisation even when its location record was left active.
  PERFORM 1 FROM marketplace.organisations owner,marketplace.inventory_locations dst
  JOIN marketplace.organisations dest_org ON dest_org.id=dst.organisation_id
  WHERE owner.id=v_lot.organisation_id AND owner.organisation_status IN ('VERIFIED','ACTIVE')
   AND dst.id=v_route.destination_location_id AND dst.location_status='ACTIVE'
   AND dest_org.organisation_status IN ('VERIFIED','ACTIVE')
  FOR SHARE OF owner,dst,dest_org;
  IF NOT FOUND THEN RAISE EXCEPTION 'city_inventory_custody_route_ineligible' USING ERRCODE='55000'; END IF;
  SELECT * INTO v_dispatch FROM marketplace.dispatch_inventory_transfer(p_transfer_id,p_route_id,p_source_lot_id,v_actor,p_quantity,p_evidence_sha256);
  RETURN jsonb_build_object('transfer_id',v_dispatch.transfer_id,'quantity',v_dispatch.quantity,'status','DISPATCHED');
END;
$$;

CREATE FUNCTION marketplace.receive_city_inventory_custody(
 p_transfer_id uuid,p_received_quantity numeric,p_received_intact boolean,p_evidence_sha256 text,p_confirmed boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE v_actor uuid; v_dispatch marketplace.inventory_transfer_dispatches; v_route marketplace.inventory_transfer_routes; v_lot marketplace.inventory_lots;
 v_receipt marketplace.inventory_transfer_receipts; v_short marketplace.inventory_transfer_discrepancies;
BEGIN
  IF p_confirmed IS DISTINCT FROM true OR p_received_quantity IS NULL OR p_received_quantity<0
   OR p_received_quantity<>round(p_received_quantity,3) OR p_received_intact IS NULL THEN
    RAISE EXCEPTION 'physical_receipt_confirmation_required' USING ERRCODE='22023';
  END IF;
  SELECT * INTO v_dispatch FROM marketplace.inventory_transfer_dispatches WHERE transfer_id=p_transfer_id;
  IF v_dispatch.transfer_id IS NULL THEN RAISE EXCEPTION 'city_inventory_custody_scope_required' USING ERRCODE='42501'; END IF;
  v_actor:=marketplace.lock_city_inventory_custody_scope(v_dispatch.route_id,'RECEIVE');
  SELECT * INTO v_lot FROM marketplace.inventory_lots WHERE id=v_dispatch.source_lot_id FOR UPDATE;
  SELECT * INTO v_route FROM marketplace.inventory_transfer_routes WHERE id=v_dispatch.route_id FOR SHARE;
  v_actor:=marketplace.lock_city_inventory_custody_scope(v_dispatch.route_id,'RECEIVE');
  IF v_actor=v_dispatch.dispatcher_id OR v_route.destination_location_id<>v_dispatch.destination_location_id
    OR v_lot.inventory_location_id<>v_route.source_location_id OR v_route.stock_owner_id<>v_dispatch.stock_owner_id
    OR v_route.product_sku_id<>v_dispatch.product_sku_id THEN
    RAISE EXCEPTION 'independent_destination_receiver_required' USING ERRCODE='42501';
  END IF;
  -- Reject surplus rather than silently creating unknown stock; exception handling
  -- may document it separately without changing this original dispatch.
  IF p_received_quantity>v_dispatch.quantity THEN RAISE EXCEPTION 'inventory_transfer_surplus_requires_review' USING ERRCODE='55000'; END IF;
  IF p_received_quantity<v_dispatch.quantity THEN
    IF p_received_intact THEN RAISE EXCEPTION 'short_inventory_receipt_cannot_be_intact' USING ERRCODE='22023'; END IF;
    SELECT * INTO v_short FROM marketplace.record_inventory_transfer_discrepancy(p_transfer_id,v_actor,p_received_quantity,p_evidence_sha256);
    RETURN jsonb_build_object('transfer_id',v_short.transfer_id,'received_quantity',v_short.received_quantity,
      'missing_quantity',v_short.missing_quantity,'status','SHORT_QUARANTINE');
  END IF;
  -- Current ownership/site status must permit receipt. Source recall, route
  -- suspension, handling failure or damaged packages remain quarantined under 0021.
  PERFORM 1 FROM marketplace.organisations owner WHERE owner.id=v_dispatch.stock_owner_id
    AND owner.organisation_status IN ('VERIFIED','ACTIVE') FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'city_inventory_custody_owner_ineligible' USING ERRCODE='55000'; END IF;
  SELECT * INTO v_receipt FROM marketplace.receive_inventory_transfer(p_transfer_id,v_actor,p_received_quantity,p_received_intact,p_evidence_sha256);
  RETURN jsonb_build_object('transfer_id',v_receipt.transfer_id,'received_quantity',v_dispatch.quantity,
    'missing_quantity',0,'status',v_receipt.disposition);
END;
$$;
REVOKE ALL ON FUNCTION marketplace.dispatch_city_inventory_custody(uuid,uuid,uuid,numeric,text,boolean),
 marketplace.receive_city_inventory_custody(uuid,numeric,boolean,text,boolean) FROM PUBLIC,anonymous,authenticated;
-- Authenticated API may call only this narrow, default-off gateway. No table or
-- primitive permissions; empty trusted authorization roster prevents any mutation.
GRANT EXECUTE ON FUNCTION marketplace.dispatch_city_inventory_custody(uuid,uuid,uuid,numeric,text,boolean),
 marketplace.receive_city_inventory_custody(uuid,numeric,boolean,text,boolean) TO authenticated;
COMMIT;
