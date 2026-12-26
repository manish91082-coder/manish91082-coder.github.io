-- Read-only TEST home work projection: recorded 0219 failure suspends
-- handover/proof prompts, without adding a permission or a recovery action.
-- The existing 0219 canonical order/stock/money guards remain unchanged.
BEGIN;
DO $patch$
DECLARE f oid:='marketplace.list_my_city_commercial_home_work(text,integer)'::regprocedure;
 src text; changed text; metadata jsonb; after_metadata jsonb;
 anchor text;
BEGIN
 SELECT pg_get_functiondef(f),jsonb_build_object('owner',proowner,'acl',proacl,'config',proconfig,'security',prosecdef,'volatility',provolatile,'parallel',proparallel,'strict',proisstrict,'rettype',prorettype)
 INTO src,metadata FROM pg_proc WHERE oid=f;
 IF encode(sha256(convert_to(src,'UTF8')),'hex')<>'ab070a23f9a96c8d26b6501e82ef3842510d6fedfef9c28c2717105d7af9854c' THEN
  RAISE EXCEPTION '0247 home work exact reviewed definition required';
 END IF;
 anchor:='action text; paid boolean; gate uuid;';
 IF (length(src)-length(replace(src,anchor,'')))/length(anchor)<>1 THEN RAISE EXCEPTION '0247 declaration anchor'; END IF;
 changed:=replace(src,anchor,anchor||' recovery_state text;');
 anchor:=' rows:=rows||jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(''order_id'',r.order_id';
 IF (length(changed)-length(replace(changed,anchor,'')))/length(anchor)<>1 THEN RAISE EXCEPTION '0247 projection anchor'; END IF;
 changed:=replace(changed,anchor,$body$
 -- Only the order already admitted by the unchanged actor/role predicates.
 -- Recovery is TEST-only; no private reason, evidence, receiver or address is projected.
 SELECT CASE WHEN EXISTS(SELECT 1 FROM marketplace.city_commercial_home_recovery_events e WHERE e.order_id=r.order_id AND e.operation='RETURN_RECEIVED') THEN 'RETURNED_TO_SOURCE_HELD'
 WHEN EXISTS(SELECT 1 FROM marketplace.city_commercial_home_recovery_events e WHERE e.order_id=r.order_id AND e.operation='RETURN_OFFER') THEN 'RETURN_OFFERED_HELD'
 WHEN EXISTS(SELECT 1 FROM marketplace.city_commercial_home_recovery_events e WHERE e.order_id=r.order_id AND e.operation='FAILED_ATTEMPT') THEN 'FAILED_HELD' ELSE NULL END INTO recovery_state;
 IF recovery_state IS NOT NULL THEN action:='NONE';gate:=NULL; END IF;
$body$||anchor);
 anchor:='''action'',action,''authorization_id'',gate,''eligible_until''';
 IF (length(changed)-length(replace(changed,anchor,'')))/length(anchor)<>1 THEN RAISE EXCEPTION '0247 status anchor'; END IF;
 changed:=replace(changed,anchor,'''action'',action,''authorization_id'',gate,''recovery_status'',recovery_state,''eligible_until''');
 EXECUTE changed;
 SELECT jsonb_build_object('owner',proowner,'acl',proacl,'config',proconfig,'security',prosecdef,'volatility',provolatile,'parallel',proparallel,'strict',proisstrict,'rettype',prorettype)
 INTO after_metadata FROM pg_proc WHERE oid=f;
 IF after_metadata IS DISTINCT FROM metadata THEN RAISE EXCEPTION '0247 existing owner/config/ACL changed'; END IF;
END $patch$;
COMMIT;
