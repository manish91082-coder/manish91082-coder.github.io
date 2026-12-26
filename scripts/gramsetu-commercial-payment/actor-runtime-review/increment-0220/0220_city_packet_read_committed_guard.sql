-- 0220 REVIEW ONLY: enforce explicit READ COMMITTED native write transaction for four physical reviewed packet actions.
-- 0218 exact 2ee78f63fe3438ec7f061be4548cebf4b31684d24a64f8c1c099865b14a0fb48; no rollout, no new grants.
BEGIN;
DO $pin$ DECLARE r record; BEGIN
 IF gramsetu_ops_private.reviewed_wiring() OR EXISTS(SELECT 1 FROM gramsetu_ops_private.operation_grants) OR EXISTS(SELECT 1 FROM gramsetu_ops_private.reviewed_packet_actions) THEN RAISE EXCEPTION '0220 requires closed empty ops registry';END IF;
 FOR r IN SELECT * FROM (VALUES ('gramsetu_ops_private.packet_action_data(uuid,uuid)','bfac0bd3d65b4940b6cd144e081b91d6b54416235a74f11774934c70001613d7','{postgres=X/postgres}','postgres'),
('gramsetu_ops_private.require_current_reviewed_packet(text,uuid)','e1963a29a89c511fe24f98b5d37e00208eca3ada0bfa3eb10fc50583a316c841','{postgres=X/postgres,gs_ops_wrapper_owner=X/postgres}','postgres'),
('marketplace.inspect_city_commercial_source_inventory(uuid,uuid,integer,integer,boolean)','74d19f8bd40185245187a4c03f9877a15bac236be9c04f777515c04ceb253249','{postgres=X/postgres,authenticated=X/postgres,gs_ops_wrapper_owner=X/postgres}','postgres'),
('marketplace.lock_city_commercial_inbound_packet(uuid,uuid,uuid,uuid,uuid,uuid,text,integer,integer)','3bfb5bb3da7b81beb5feac1d064f689a1ac4fbc30949ac10a3e569903d49134e','{postgres=X/postgres}','postgres'),
('marketplace.receive_city_commercial_source_inventory(uuid,uuid,uuid,uuid,integer,boolean)','50cda3555b39cd3932e9a224f58e9ebf9e6d06b547bf2105a26180e85942a8e1','{postgres=X/postgres,authenticated=X/postgres,gs_ops_wrapper_owner=X/postgres}','postgres'))x(sig,h,acl_,owner_) LOOP
 IF to_regprocedure(r.sig) IS NULL OR NOT EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid=to_regprocedure(r.sig) AND encode(sha256(convert_to(pg_get_functiondef(p.oid),'UTF8')),'hex')=r.h AND p.proacl::text IS NOT DISTINCT FROM r.acl_ AND pg_get_userbyid(p.proowner)=r.owner_) THEN RAISE EXCEPTION '0220 exact source drift %',r.sig;END IF;
 END LOOP;
END $pin$;
CREATE OR REPLACE FUNCTION gramsetu_ops_private.require_current_reviewed_packet(p_operation text, p_actor uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE v_actor uuid; g gramsetu_ops_private.operation_grants; a gramsetu_ops_private.reviewed_packet_actions; d jsonb;
BEGIN
 -- PostgreSQL VOLATILE statements get fresh snapshots only under READ COMMITTED;
 -- a prior REPEATABLE READ/SERIALIZABLE snapshot can miss the committed revocation row.
 IF current_setting('transaction_isolation',true) IS DISTINCT FROM 'read committed'
 OR session_user::text IS DISTINCT FROM (CASE p_operation
   WHEN 'receive_city_commercial_source_inventory' THEN 'gs_ops_source_receive_rpc'
   WHEN 'inspect_city_commercial_source_inventory' THEN 'gs_ops_source_inspect_rpc'
   WHEN 'dispatch_city_inventory_custody' THEN 'gs_ops_custody_dispatch_rpc'
   WHEN 'receive_city_inventory_custody' THEN 'gs_ops_custody_receive_rpc'
   ELSE NULL END)
 THEN RAISE EXCEPTION '0220 reviewed packet requires read committed exact physical lane' USING ERRCODE='42501';END IF;
 v_actor:=gramsetu_ops_private.verify_bound();
 IF p_actor IS DISTINCT FROM v_actor OR p_operation NOT IN('receive_city_commercial_source_inventory','inspect_city_commercial_source_inventory','dispatch_city_inventory_custody','receive_city_inventory_custody') THEN RAISE EXCEPTION '0218 reviewed packet actor/operation denied' USING ERRCODE='42501';END IF;
 g:=gramsetu_ops_private.current_grant(current_setting('gramsetu.ops_grant',true)::uuid);
 IF g.actor_user_id IS DISTINCT FROM v_actor OR g.operation IS DISTINCT FROM p_operation THEN RAISE EXCEPTION '0218 reviewed packet grant mismatch' USING ERRCODE='42501';END IF;
 SELECT * INTO a FROM gramsetu_ops_private.reviewed_packet_actions WHERE grant_id=g.id AND actor_id=v_actor AND lane=session_user AND operation=p_operation AND expires_at>clock_timestamp() FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION '0218 current issued reviewed packet required' USING ERRCODE='42501';END IF;
 d:=gramsetu_ops_private.packet_action_data(a.grant_id,a.source_id);
 IF d->>'grant_id' IS DISTINCT FROM g.id::text OR d->>'actor' IS DISTINCT FROM v_actor::text OR d->>'lane' IS DISTINCT FROM session_user::text OR d->>'operation' IS DISTINCT FROM p_operation OR d->>'status' NOT IN('PENDING','ALREADY_APPLIED') THEN RAISE EXCEPTION '0218 current issued packet scope mismatch' USING ERRCODE='42501';END IF;
END $function$;
COMMIT;
