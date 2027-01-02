-- 0218 REVIEW ONLY: bind physical typed mutations to still-current issued packet in the SAME native transaction.
-- Exact 0215 0f25fe6ecf9a9de5f6cbeba116f6d177ee9358c3c4bc56b4241f54d17f4af059. No rollout, no new runtime privilege.
BEGIN;
DO $pin$ DECLARE r record; BEGIN
 IF gramsetu_ops_private.reviewed_wiring() OR EXISTS(SELECT 1 FROM gramsetu_ops_private.operation_grants) OR EXISTS(SELECT 1 FROM gramsetu_ops_private.reviewed_packet_actions) THEN RAISE EXCEPTION '0218 requires closed empty ops registry';END IF;
 FOR r IN SELECT * FROM(VALUES ('gramsetu_ops_private.current_grant(uuid)','79e2719d76a9ae552cf62d4776bd86d7ddaa02f4bbaf8d5438e46fffb6a2f3b6','{gs_ops_proof_owner=X/gs_ops_proof_owner}','gs_ops_proof_owner'),
('gramsetu_ops_private.lock_custody_packet_revocation()','703340af5e335fc6e8610874ee9b90417f5cd6fa069270989794219a1d90115f','{postgres=X/postgres}','postgres'),
('gramsetu_ops_private.packet_action_data(uuid,uuid)','bfac0bd3d65b4940b6cd144e081b91d6b54416235a74f11774934c70001613d7','{postgres=X/postgres}','postgres'),
('gramsetu_ops_private.verify_bound(text,text,uuid,jsonb)','f8376caa29b9ce546b0bf8ec7033a28a6404bf19602d47d90361d015ede23394','{gs_ops_proof_owner=X/gs_ops_proof_owner,gs_ops_wrapper_owner=X/gs_ops_proof_owner}','gs_ops_proof_owner'),
('gramsetu_ops_runtime.dispatch_city_inventory_custody(uuid,uuid,uuid,integer,boolean)','afad897a6e4a6cb5b9c2ec0b5268b52ed4650116f471d781112ba75bfa7b83b0','{gs_ops_wrapper_owner=X/gs_ops_wrapper_owner,gs_ops_custody_dispatch_rpc=X/gs_ops_wrapper_owner}','gs_ops_wrapper_owner'),
('gramsetu_ops_runtime.inspect_city_commercial_source_inventory(uuid,uuid,integer,integer,boolean)','03ec8cbb606c18f772a465b23827307e3f4b2af2169fa81f07c0f23b6c1af8f5','{gs_ops_wrapper_owner=X/gs_ops_wrapper_owner,gs_ops_source_inspect_rpc=X/gs_ops_wrapper_owner}','gs_ops_wrapper_owner'),
('gramsetu_ops_runtime.receive_city_commercial_source_inventory(uuid,uuid,uuid,uuid,integer,boolean)','688f3bcbbf77b6d3aceeb7331ae7795fd92065ce6598d9c79a03020ad2dfed2e','{gs_ops_wrapper_owner=X/gs_ops_wrapper_owner,gs_ops_source_receive_rpc=X/gs_ops_wrapper_owner}','gs_ops_wrapper_owner'),
('gramsetu_ops_runtime.receive_city_inventory_custody(uuid,integer,boolean,boolean)','027e39886f63509c644936a300334ca73db8c7f0d9b6f201a47a8222a2e8f36b','{gs_ops_wrapper_owner=X/gs_ops_wrapper_owner,gs_ops_custody_receive_rpc=X/gs_ops_wrapper_owner}','gs_ops_wrapper_owner'),
('marketplace.lock_city_commercial_inbound_packet_revocation()','1d27fa98bb09201bdb10f88e8db1658b1f708cc3d6f5c8240a7cffa4e1f6e8ce','{postgres=X/postgres}','postgres'))x(sig,h,acl_,owner_) LOOP
 IF to_regprocedure(r.sig) IS NULL OR NOT EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid=to_regprocedure(r.sig) AND encode(sha256(convert_to(pg_get_functiondef(p.oid),'UTF8')),'hex')=r.h AND p.proacl::text IS NOT DISTINCT FROM r.acl_ AND pg_get_userbyid(p.proowner)=r.owner_) THEN RAISE EXCEPTION '0218 exact function drift %',r.sig;END IF;
 END LOOP;
 FOR r IN SELECT * FROM(VALUES ('custody_packet_revocation_lock','c50d1ad83c93020472eda0c9ef7d0fbf609a5ac2c4426ff748c5ea243763e6e2','O'),
('inbound_packet_revocation_lock','ba22887e8a298cc369a730ef2cf720ff2b501297282b721a117e4b6d8531e111','O'))x(n,h,e) LOOP
 IF (SELECT count(*) FROM pg_trigger t WHERE t.tgname=r.n AND encode(sha256(convert_to(pg_get_triggerdef(t.oid),'UTF8')),'hex')=r.h AND t.tgenabled::text=r.e)<>1 THEN RAISE EXCEPTION '0218 exact revocation trigger drift %',r.n;END IF;
 END LOOP;
END $pin$;
-- The only new permission is to the existing nonlogin wrapper owner. No browser access.
-- packet_action_data locks the exact existing grant, binding, and reviewed physical packet FOR SHARE,
-- then checks append-only revocation AFTER the lock in a separate statement. Revocation INSERT
-- must acquire the SAME packet row FOR UPDATE via the pinned trigger even when no revoke row exists.
-- These locks last through the canonical write and COMMIT/ROLLBACK, not the prior resolver call.
CREATE FUNCTION gramsetu_ops_private.require_current_reviewed_packet(p_operation text,p_actor uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE v_actor uuid:=gramsetu_ops_private.verify_bound(); g gramsetu_ops_private.operation_grants; a gramsetu_ops_private.reviewed_packet_actions; d jsonb;
BEGIN
 IF p_actor IS DISTINCT FROM v_actor OR p_operation NOT IN('receive_city_commercial_source_inventory','inspect_city_commercial_source_inventory','dispatch_city_inventory_custody','receive_city_inventory_custody') THEN RAISE EXCEPTION '0218 reviewed packet actor/operation denied' USING ERRCODE='42501';END IF;
 g:=gramsetu_ops_private.current_grant(current_setting('gramsetu.ops_grant',true)::uuid);
 IF g.actor_user_id IS DISTINCT FROM v_actor OR g.operation IS DISTINCT FROM p_operation THEN RAISE EXCEPTION '0218 reviewed packet grant mismatch' USING ERRCODE='42501';END IF;
 SELECT * INTO a FROM gramsetu_ops_private.reviewed_packet_actions WHERE grant_id=g.id AND actor_id=v_actor AND lane=session_user AND operation=p_operation AND expires_at>clock_timestamp() FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION '0218 current issued reviewed packet required' USING ERRCODE='42501';END IF;
 d:=gramsetu_ops_private.packet_action_data(a.grant_id,a.source_id);
 IF d->>'grant_id' IS DISTINCT FROM g.id::text OR d->>'actor' IS DISTINCT FROM v_actor::text OR d->>'lane' IS DISTINCT FROM session_user::text OR d->>'operation' IS DISTINCT FROM p_operation OR d->>'status' NOT IN('PENDING','ALREADY_APPLIED') THEN RAISE EXCEPTION '0218 current issued packet scope mismatch' USING ERRCODE='42501';END IF;
END $fn$;
REVOKE ALL ON FUNCTION gramsetu_ops_private.require_current_reviewed_packet(text,uuid) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION gramsetu_ops_private.require_current_reviewed_packet(text,uuid) TO gs_ops_wrapper_owner;
CREATE OR REPLACE FUNCTION gramsetu_ops_runtime.dispatch_city_inventory_custody(p_transfer_id uuid, p_route_id uuid, p_source_lot_id uuid, p_quantity integer, p_confirmed boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE v_actor uuid:=gramsetu_ops_private.verify_bound('dispatch_city_inventory_custody','custody_transfer',p_transfer_id,jsonb_build_object('p_transfer_id',p_transfer_id,'p_route_id',p_route_id,'p_source_lot_id',p_source_lot_id,'p_quantity',p_quantity,'p_confirmed',p_confirmed));v_scope jsonb:=gramsetu_ops_private.bound_scope();v_result jsonb;
BEGIN
 IF marketplace.current_auth_user_id() IS DISTINCT FROM v_actor THEN RAISE EXCEPTION '0212 actor denied' USING ERRCODE='42501';END IF;
 IF p_confirmed IS DISTINCT FROM true THEN RAISE EXCEPTION '0212 explicit confirmation required' USING ERRCODE='42501';END IF; IF p_route_id::text IS DISTINCT FROM v_scope->>'aux_id' OR p_source_lot_id::text IS DISTINCT FROM v_scope->>'policy_id' OR p_quantity NOT BETWEEN 1 AND 1000 THEN RAISE EXCEPTION '0212 custody route/lot scope' USING ERRCODE='42501';END IF; IF NOT gramsetu_ops_private.custody_source_current(p_source_lot_id) THEN RAISE EXCEPTION '0212 reviewed source lineage required' USING ERRCODE='42501';END IF; PERFORM gramsetu_ops_private.require_current_reviewed_packet('dispatch_city_inventory_custody',v_actor); RETURN marketplace.dispatch_city_inventory_custody(p_transfer_id,p_route_id,p_source_lot_id,p_quantity,gramsetu_ops_private.custody_evidence(),p_confirmed);
END $function$;
CREATE OR REPLACE FUNCTION gramsetu_ops_runtime.inspect_city_commercial_source_inventory(p_receipt uuid, p_inspection uuid, p_counted integer, p_accepted integer, p_confirmed boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE v_actor uuid:=gramsetu_ops_private.verify_bound('inspect_city_commercial_source_inventory','inbound_receipt',p_receipt,jsonb_build_object('p_receipt',p_receipt,'p_inspection',p_inspection,'p_counted',p_counted,'p_accepted',p_accepted,'p_confirmed',p_confirmed));v_scope jsonb:=gramsetu_ops_private.bound_scope();v_result jsonb;
BEGIN
 IF marketplace.current_auth_user_id() IS DISTINCT FROM v_actor THEN RAISE EXCEPTION '0212 actor denied' USING ERRCODE='42501';END IF;
 IF p_confirmed IS DISTINCT FROM true THEN RAISE EXCEPTION '0212 explicit confirmation required' USING ERRCODE='42501';END IF; IF p_inspection::text IS DISTINCT FROM v_scope->>'aux_id' THEN RAISE EXCEPTION '0212 inspection packet scope' USING ERRCODE='42501';END IF; PERFORM gramsetu_ops_private.require_current_reviewed_packet('inspect_city_commercial_source_inventory',v_actor); RETURN marketplace.inspect_city_commercial_source_inventory(p_receipt,p_inspection,p_counted,p_accepted,p_confirmed);
END $function$;
CREATE OR REPLACE FUNCTION gramsetu_ops_runtime.receive_city_commercial_source_inventory(p_listing uuid, p_location uuid, p_receipt uuid, p_shipment_ref uuid, p_quantity integer, p_confirmed boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE v_actor uuid:=gramsetu_ops_private.verify_bound('receive_city_commercial_source_inventory','inbound_receipt',p_receipt,jsonb_build_object('p_listing',p_listing,'p_location',p_location,'p_receipt',p_receipt,'p_shipment_ref',p_shipment_ref,'p_quantity',p_quantity,'p_confirmed',p_confirmed));v_scope jsonb:=gramsetu_ops_private.bound_scope();v_result jsonb;
BEGIN
 IF marketplace.current_auth_user_id() IS DISTINCT FROM v_actor THEN RAISE EXCEPTION '0212 actor denied' USING ERRCODE='42501';END IF;
 IF p_confirmed IS DISTINCT FROM true THEN RAISE EXCEPTION '0212 explicit confirmation required' USING ERRCODE='42501';END IF; IF p_listing::text IS DISTINCT FROM v_scope->>'aux_id' OR p_location::text IS DISTINCT FROM v_scope->>'policy_id' THEN RAISE EXCEPTION '0212 source listing/site scope' USING ERRCODE='42501';END IF; PERFORM gramsetu_ops_private.require_current_reviewed_packet('receive_city_commercial_source_inventory',v_actor); RETURN marketplace.receive_city_commercial_source_inventory(p_listing,p_location,p_receipt,p_shipment_ref,p_quantity,p_confirmed);
END $function$;
CREATE OR REPLACE FUNCTION gramsetu_ops_runtime.receive_city_inventory_custody(p_transfer_id uuid, p_received_quantity integer, p_received_intact boolean, p_confirmed boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE v_actor uuid:=gramsetu_ops_private.verify_bound('receive_city_inventory_custody','custody_transfer',p_transfer_id,jsonb_build_object('p_transfer_id',p_transfer_id,'p_received_quantity',p_received_quantity,'p_received_intact',p_received_intact,'p_confirmed',p_confirmed));v_scope jsonb:=gramsetu_ops_private.bound_scope();v_result jsonb;
BEGIN
 IF marketplace.current_auth_user_id() IS DISTINCT FROM v_actor THEN RAISE EXCEPTION '0212 actor denied' USING ERRCODE='42501';END IF;
 IF p_confirmed IS DISTINCT FROM true THEN RAISE EXCEPTION '0212 explicit confirmation required' USING ERRCODE='42501';END IF; IF p_received_quantity NOT BETWEEN 0 AND 1000 THEN RAISE EXCEPTION '0212 custody count scope' USING ERRCODE='42501';END IF; PERFORM gramsetu_ops_private.require_current_reviewed_packet('receive_city_inventory_custody',v_actor); RETURN marketplace.receive_city_inventory_custody(p_transfer_id,p_received_quantity,p_received_intact,gramsetu_ops_private.custody_evidence(),p_confirmed);
END $function$;

DO $closed$ BEGIN
 IF gramsetu_ops_private.reviewed_wiring() OR EXISTS(SELECT 1 FROM gramsetu_ops_private.operation_grants) OR EXISTS(SELECT 1 FROM gramsetu_ops_private.reviewed_packet_actions) THEN RAISE EXCEPTION '0218 closed invariant';END IF;
END $closed$;
COMMIT;
