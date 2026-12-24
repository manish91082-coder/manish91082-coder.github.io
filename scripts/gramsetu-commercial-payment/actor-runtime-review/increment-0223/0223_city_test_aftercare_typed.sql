-- 0223 detached minimal TEST-only aftercare typed wrapper candidate; closed, no host activation.
BEGIN;
DO $pin$ DECLARE r record;BEGIN IF gramsetu_ops_private.reviewed_wiring() OR EXISTS(SELECT 1 FROM gramsetu_ops_private.lane_binding) OR EXISTS(SELECT 1 FROM gramsetu_ops_private.operation_grants) THEN RAISE EXCEPTION '0223 requires closed empty registry';END IF; FOR r IN SELECT * FROM (VALUES
('marketplace.current_auth_user_id()','df928ad723edc3ee7e5d4fe4679ceea01b425e007f89c8a590e969d6049c6888','postgres','{postgres=X/postgres,authenticated=X/postgres,gs_live_actor_wrapper_owner=X/postgres,gs_ops_wrapper_owner=X/postgres}'),
('marketplace.pack_city_commercial_pickup(uuid,uuid,text,boolean)','9e8cdc4841a3f93b6eea932ad58fb1564f07689783e032e03d2e48611dc2150f','postgres','{postgres=X/postgres,authenticated=X/postgres}'),
('marketplace.handover_city_commercial_pickup(uuid,uuid,text,boolean)','342bcff9456074cf755af3f5164dc5059c5437b932821bc8d5f795935c8a036a','postgres','{postgres=X/postgres,authenticated=X/postgres}'),
('marketplace.list_my_city_commercial_operations_work(text,integer)','43a9e6e5a56cdd1a60b2c4c223f24e8cfc5831258d29c0ee8a21a71f470b6831','postgres','{postgres=X/postgres,authenticated=X/postgres}'),
('marketplace.request_my_city_commercial_return(uuid,uuid,integer,text,text,boolean)','41a2334b5eaf379f9aeac66fc812becde1cfe4beee1b8a1e9a63377fcf2cf023','postgres','{postgres=X/postgres,authenticated=X/postgres}'),
('marketplace.receive_city_commercial_return(uuid,uuid,uuid,integer,text,text,boolean)','253e4ad8a74129d52f3e7071edc553ddb7ea2d1680b54dd36a47be01fe5adf88','postgres','{postgres=X/postgres,authenticated=X/postgres}'),
('marketplace.approve_city_commercial_return(uuid,uuid,uuid,integer,text,boolean)','443537d0045102d9256a41d64ab4f1e03c55430299533a75c9abb08a25d0f686','postgres','{postgres=X/postgres,authenticated=X/postgres}'),
('marketplace.read_my_city_commercial_return(uuid)','fd1749743ca83bffc2d45617eaee9f2cd9c142344f8871f34c8e25561f61a449','postgres','{postgres=X/postgres,authenticated=X/postgres}'),
('marketplace.list_my_city_commercial_return_work(text,integer)','61338612eaa426fb8c88ee7bf256b8eb7ea71879c63cedaaa72c2207d6e2145b','postgres','{postgres=X/postgres,authenticated=X/postgres}'),
('marketplace.guard_city_commercial_support_ticket_update()','53dd3dfad8937b2023ac36b9607604d25a7164f5fd62b39335fc7e69196ad8f1','postgres','{postgres=X/postgres}'),
('marketplace.list_city_commercial_support_assignees(uuid)','4b4232c6984d4e053008ece5cb0377c286db7ef19b98028cecc44ce5d8a0c764','postgres','{postgres=X/postgres,authenticated=X/postgres}'),
('marketplace.open_my_city_commercial_support(uuid,uuid,text,text,boolean)','e11d1ddc065ae85199759925e2d9ae949b53cc9cf6cdc9882af05f8930597b52','postgres','{postgres=X/postgres,authenticated=X/postgres}'),
('marketplace.list_my_city_commercial_support(integer)','223fbe3031fab7551d6179a73f34f32b40c7cf6193d2a720c35391810e199ba8','postgres','{postgres=X/postgres,authenticated=X/postgres}'),
('marketplace.read_my_city_commercial_support_case(uuid)','8c631c275c01cca5bbaaaeb544ac0a43b5063af0f8e70a9cf62e778a0f141d7d','postgres','{postgres=X/postgres,authenticated=X/postgres}'),
('marketplace.act_my_city_commercial_support(uuid,uuid,integer,text,text,uuid,boolean)','f6019e634a08894db5019cc79571b20aae2a0d0a3f9745bf28f16225e72efd97','postgres','{postgres=X/postgres,authenticated=X/postgres}'),
('gramsetu_ops_private.staff_lane_current(uuid,text)','7577ea96406c9c73bafcb068b0d18d3b7da674754715a53a197b34cbaaf37eb6','postgres','{postgres=X/postgres,gs_ops_proof_owner=X/postgres}'),
('marketplace.list_my_city_commercial_customer_receipt_orders(integer)','e5a345e46317781ca0f7ec80ed9a51883bb1938a279bcfc092901b979b739c49','postgres','{postgres=X/postgres,authenticated=X/postgres}'),
('marketplace.read_my_city_commercial_customer_receipt(uuid)','d0fdc41480703ebe413701615a0ce7532729c107f2301b2a0db325f7fc2f94a4','postgres','{postgres=X/postgres,authenticated=X/postgres}'),
('gramsetu_ops_private.current_grant(uuid)','79e2719d76a9ae552cf62d4776bd86d7ddaa02f4bbaf8d5438e46fffb6a2f3b6','gs_ops_proof_owner','{gs_ops_proof_owner=X/gs_ops_proof_owner}'),
('gramsetu_ops_private.current_lane()','847c7609f850db4c5d2e17676fff35e21d4cabc6ea6df76c082098a3eeea581e','gs_ops_proof_owner','{gs_ops_proof_owner=X/gs_ops_proof_owner}')) x(sig,sha_,owner_,acl_) LOOP IF NOT EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid=to_regprocedure(r.sig) AND encode(sha256(convert_to(pg_get_functiondef(p.oid),'UTF8')),'hex')=r.sha_ AND pg_get_userbyid(p.proowner)=r.owner_ AND p.proacl::text IS NOT DISTINCT FROM r.acl_) THEN RAISE EXCEPTION '0223 prerequisite drift %',r.sig;END IF;END LOOP;END $pin$;
CREATE ROLE gs_ops_aftercare_buyer_rpc NOLOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
CREATE ROLE gs_ops_aftercare_seller_rpc NOLOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
CREATE ROLE gs_ops_aftercare_counter_rpc NOLOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
CREATE ROLE gs_ops_aftercare_support_rpc NOLOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
CREATE ROLE gs_ops_aftercare_assign_rpc NOLOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
CREATE ROLE gs_ops_aftercare_wrapper_owner NOLOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='gramsetu_ops_private.lane_binding'::regclass AND conname='lane_binding_lane_check' AND pg_get_constraintdef(oid)='CHECK ((lane = ANY (ARRAY[''gs_ops_applicant_rpc''::text, ''gs_ops_verifier_rpc''::text, ''gs_ops_activator_rpc''::text, ''gs_ops_catalogue_seller_rpc''::text, ''gs_ops_catalogue_producer_rpc''::text, ''gs_ops_catalogue_verifier_rpc''::text, ''gs_ops_catalogue_publish_rpc''::text, ''gs_ops_source_receive_rpc''::text, ''gs_ops_source_inspect_rpc''::text, ''gs_ops_custody_dispatch_rpc''::text, ''gs_ops_custody_receive_rpc''::text])))' AND convalidated) THEN RAISE EXCEPTION '0223 constraint drift';END IF;END $$;
ALTER TABLE gramsetu_ops_private.lane_binding DROP CONSTRAINT lane_binding_lane_check, ADD CONSTRAINT lane_binding_lane_check CHECK(lane IN('gs_ops_applicant_rpc','gs_ops_verifier_rpc','gs_ops_activator_rpc','gs_ops_catalogue_seller_rpc','gs_ops_catalogue_producer_rpc','gs_ops_catalogue_verifier_rpc','gs_ops_catalogue_publish_rpc','gs_ops_source_receive_rpc','gs_ops_source_inspect_rpc','gs_ops_custody_dispatch_rpc','gs_ops_custody_receive_rpc','gs_ops_aftercare_buyer_rpc','gs_ops_aftercare_seller_rpc','gs_ops_aftercare_counter_rpc','gs_ops_aftercare_support_rpc','gs_ops_aftercare_assign_rpc'));
DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='gramsetu_ops_private.operation_grants'::regclass AND conname='operation_grants_resource_kind_check' AND pg_get_constraintdef(oid)='CHECK ((resource_kind = ANY (ARRAY[''application_policy_role''::text, ''enrollment_policy''::text, ''self_list''::text, ''enrollment''::text, ''enrollment_document_policy''::text, ''document''::text, ''intake''::text, ''assigned_list''::text, ''assignment''::text, ''catalogue_policy''::text, ''catalogue_draft''::text, ''inbound_receipt''::text, ''custody_transfer''::text, ''reviewed_packet_action''::text])))' AND convalidated) THEN RAISE EXCEPTION '0223 constraint drift';END IF;END $$;
ALTER TABLE gramsetu_ops_private.operation_grants DROP CONSTRAINT operation_grants_resource_kind_check, ADD CONSTRAINT operation_grants_resource_kind_check CHECK(resource_kind IN('application_policy_role','enrollment_policy','self_list','enrollment','enrollment_document_policy','document','intake','assigned_list','assignment','catalogue_policy','catalogue_draft','inbound_receipt','custody_transfer','reviewed_packet_action','aftercare_order','aftercare_ticket','aftercare_return'));
CREATE OR REPLACE FUNCTION gramsetu_ops_private.current_lane()
 RETURNS gramsetu_ops_private.lane_binding
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE b gramsetu_ops_private.lane_binding;
BEGIN
 IF NOT gramsetu_ops_private.reviewed_wiring() OR session_user NOT IN('gs_ops_applicant_rpc','gs_ops_verifier_rpc','gs_ops_activator_rpc','gs_ops_catalogue_seller_rpc','gs_ops_catalogue_producer_rpc','gs_ops_catalogue_verifier_rpc','gs_ops_catalogue_publish_rpc','gs_ops_source_receive_rpc','gs_ops_source_inspect_rpc','gs_ops_custody_dispatch_rpc','gs_ops_custody_receive_rpc','gs_ops_aftercare_buyer_rpc','gs_ops_aftercare_seller_rpc','gs_ops_aftercare_counter_rpc','gs_ops_aftercare_support_rpc','gs_ops_aftercare_assign_rpc')
 OR current_database()~*'test|synthetic|qa|sandbox|disposable' THEN RAISE EXCEPTION '0209 wiring closed' USING ERRCODE='42501'; END IF;
 SELECT * INTO STRICT b FROM gramsetu_ops_private.lane_binding WHERE lane=session_user FOR SHARE;
 IF b.database_name<>current_database() OR b.revoked_at IS NOT NULL OR b.valid_from>clock_timestamp() OR b.valid_until<=clock_timestamp()
 OR b.allowlist_sha256 IS DISTINCT FROM gramsetu_ops_private.effective_allowlist_sha(b.lane)
 THEN RAISE EXCEPTION '0209 lane/key denied' USING ERRCODE='42501'; END IF;
 RETURN b;
END $function$;
CREATE OR REPLACE FUNCTION gramsetu_ops_private.staff_lane_current(p_actor uuid, p_lane text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'marketplace', 'pg_temp'
AS $function$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM neon_auth."user" u WHERE u.id=p_actor AND to_jsonb(u)->'emailVerified'='true'::jsonb) THEN RETURN false; END IF;
 IF p_lane IN('gs_ops_applicant_rpc','gs_ops_catalogue_seller_rpc','gs_ops_catalogue_producer_rpc','gs_ops_source_receive_rpc','gs_ops_custody_dispatch_rpc','gs_ops_custody_receive_rpc','gs_ops_aftercare_buyer_rpc','gs_ops_aftercare_seller_rpc','gs_ops_aftercare_counter_rpc') THEN RETURN true; END IF;
 RETURN EXISTS(SELECT 1 FROM marketplace.platform_roles r WHERE r.user_id=p_actor AND r.platform_role=CASE p_lane WHEN 'gs_ops_verifier_rpc' THEN 'VERIFIER' WHEN 'gs_ops_catalogue_verifier_rpc' THEN 'VERIFIER' WHEN 'gs_ops_source_inspect_rpc' THEN 'VERIFIER' WHEN 'gs_ops_activator_rpc' THEN 'OPERATIONS_ADMIN' WHEN 'gs_ops_catalogue_publish_rpc' THEN 'OPERATIONS_ADMIN' WHEN 'gs_ops_aftercare_support_rpc' THEN 'SUPPORT' WHEN 'gs_ops_aftercare_assign_rpc' THEN 'OPERATIONS_ADMIN' ELSE '' END AND r.revoked_at IS NULL);
END $function$;
CREATE OR REPLACE FUNCTION gramsetu_ops_private.current_grant(p_id uuid)
 RETURNS gramsetu_ops_private.operation_grants
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE b gramsetu_ops_private.lane_binding:=gramsetu_ops_private.current_lane(); g gramsetu_ops_private.operation_grants;
BEGIN
 SELECT * INTO STRICT g FROM gramsetu_ops_private.operation_grants WHERE id=p_id AND lane=b.lane FOR SHARE;
 IF g.revoked_at IS NOT NULL OR g.valid_from>clock_timestamp() OR g.valid_until<=clock_timestamp() OR g.valid_until>b.valid_until
 OR g.scope_sha256 IS DISTINCT FROM gramsetu_ops_private.grant_scope_sha(g) OR NOT gramsetu_ops_private.staff_lane_current(g.actor_user_id,g.lane)
 OR NOT gramsetu_ops_private.independent_reviewers_current(g.independent_reviewer_id,g.independent_approver_id,g.valid_from)
 OR NOT EXISTS(SELECT 1 FROM (VALUES
('gs_ops_applicant_rpc','read_city_commercial_enrollment_policy','application_policy_role'),
('gs_ops_applicant_rpc','submit_city_commercial_enrollment','enrollment_policy'),
('gs_ops_applicant_rpc','read_my_city_commercial_enrollments','self_list'),
('gs_ops_applicant_rpc','read_my_city_commercial_actor_activations','self_list'),
('gs_ops_applicant_rpc','list_my_city_commercial_membership_documents','self_list'),
('gs_ops_applicant_rpc','activate_my_city_commercial_buyer','enrollment'),
('gs_ops_applicant_rpc','issue_my_city_commercial_membership_document','enrollment_document_policy'),
('gs_ops_applicant_rpc','read_my_city_commercial_membership_document','document'),
('gs_ops_verifier_rpc','review_registration','intake'),
('gs_ops_verifier_rpc','list_my_city_commercial_enrollment_review_work','assigned_list'),
('gs_ops_activator_rpc','list_my_city_commercial_enrollment_review_work','assigned_list'),
('gs_ops_verifier_rpc','act_my_city_commercial_enrollment_review','assignment'),
('gs_ops_activator_rpc','act_my_city_commercial_enrollment_review','assignment'),
('gs_ops_catalogue_seller_rpc','read_city_commercial_catalogue_policy','catalogue_policy'),
('gs_ops_catalogue_producer_rpc','read_city_commercial_catalogue_policy','catalogue_policy'),
('gs_ops_catalogue_seller_rpc','list_my_city_commercial_catalogue_work','self_list'),
('gs_ops_catalogue_producer_rpc','list_my_city_commercial_catalogue_work','self_list'),
('gs_ops_catalogue_verifier_rpc','list_my_city_commercial_catalogue_work','self_list'),
('gs_ops_catalogue_publish_rpc','list_my_city_commercial_catalogue_work','self_list'),
('gs_ops_catalogue_seller_rpc','read_my_city_commercial_catalogue_context','self_list'),
('gs_ops_catalogue_producer_rpc','read_my_city_commercial_catalogue_context','self_list'),
('gs_ops_catalogue_seller_rpc','read_my_city_commercial_catalogue_permissions','catalogue_draft'),
('gs_ops_catalogue_producer_rpc','read_my_city_commercial_catalogue_permissions','catalogue_draft'),
('gs_ops_catalogue_verifier_rpc','read_my_city_commercial_catalogue_permissions','catalogue_draft'),
('gs_ops_catalogue_publish_rpc','read_my_city_commercial_catalogue_permissions','catalogue_draft'),
('gs_ops_catalogue_verifier_rpc','read_city_commercial_catalogue_review_evidence','catalogue_draft'),
('gs_ops_catalogue_seller_rpc','submit_city_commercial_catalogue_draft','catalogue_draft'),
('gs_ops_catalogue_producer_rpc','confirm_city_commercial_catalogue_producer','catalogue_draft'),
('gs_ops_catalogue_verifier_rpc','review_city_commercial_catalogue','catalogue_draft'),
('gs_ops_catalogue_publish_rpc','publish_city_commercial_catalogue','catalogue_draft'),
('gs_ops_source_receive_rpc','receive_city_commercial_source_inventory','inbound_receipt'),
('gs_ops_source_inspect_rpc','inspect_city_commercial_source_inventory','inbound_receipt'),
('gs_ops_custody_dispatch_rpc','dispatch_city_inventory_custody','custody_transfer'),
('gs_ops_custody_receive_rpc','receive_city_inventory_custody','custody_transfer'),
('gs_ops_custody_dispatch_rpc','list_city_inventory_custody_work','self_list'),
('gs_ops_custody_receive_rpc','list_city_inventory_custody_work','self_list'),
('gs_ops_catalogue_seller_rpc','list_my_city_commercial_stock_dashboard','self_list'),
('gs_ops_source_receive_rpc','list_my_city_commercial_stock_dashboard','self_list'),
('gs_ops_custody_dispatch_rpc','list_my_city_commercial_stock_dashboard','self_list'),
('gs_ops_custody_receive_rpc','list_my_city_commercial_stock_dashboard','self_list'),
('gs_ops_source_receive_rpc','list_my_reviewed_packet_actions','self_list'),
('gs_ops_source_receive_rpc','resolve_my_reviewed_packet_action','reviewed_packet_action'),
('gs_ops_source_inspect_rpc','list_my_reviewed_packet_actions','self_list'),
('gs_ops_source_inspect_rpc','resolve_my_reviewed_packet_action','reviewed_packet_action'),
('gs_ops_custody_dispatch_rpc','list_my_reviewed_packet_actions','self_list'),
('gs_ops_custody_dispatch_rpc','resolve_my_reviewed_packet_action','reviewed_packet_action'),
('gs_ops_custody_receive_rpc','list_my_reviewed_packet_actions','self_list'),
('gs_ops_custody_receive_rpc','resolve_my_reviewed_packet_action','reviewed_packet_action'),
('gs_ops_aftercare_buyer_rpc','list_my_city_commercial_customer_receipt_orders','self_list'),
('gs_ops_aftercare_buyer_rpc','read_my_city_commercial_customer_receipt','aftercare_order'),
('gs_ops_aftercare_buyer_rpc','list_my_city_commercial_support','self_list'),
('gs_ops_aftercare_support_rpc','list_my_city_commercial_support','self_list'),
('gs_ops_aftercare_assign_rpc','list_my_city_commercial_support','self_list'),
('gs_ops_aftercare_buyer_rpc','read_my_city_commercial_support_case','aftercare_ticket'),
('gs_ops_aftercare_support_rpc','read_my_city_commercial_support_case','aftercare_ticket'),
('gs_ops_aftercare_buyer_rpc','open_my_city_commercial_support','aftercare_order'),
('gs_ops_aftercare_buyer_rpc','act_my_city_commercial_support','aftercare_ticket'),
('gs_ops_aftercare_support_rpc','act_my_city_commercial_support','aftercare_ticket'),
('gs_ops_aftercare_assign_rpc','act_my_city_commercial_support','aftercare_ticket'),
('gs_ops_aftercare_assign_rpc','list_city_commercial_support_assignees','aftercare_ticket'),
('gs_ops_aftercare_buyer_rpc','list_my_city_commercial_return_work','self_list'),
('gs_ops_aftercare_seller_rpc','list_my_city_commercial_return_work','self_list'),
('gs_ops_aftercare_counter_rpc','list_my_city_commercial_return_work','self_list'),
('gs_ops_aftercare_buyer_rpc','request_my_city_commercial_return','aftercare_order'),
('gs_ops_aftercare_buyer_rpc','read_my_city_commercial_return','aftercare_return'),
('gs_ops_aftercare_seller_rpc','approve_city_commercial_return','aftercare_return'),
('gs_ops_aftercare_counter_rpc','receive_city_commercial_return','aftercare_return'),
('gs_ops_aftercare_seller_rpc','list_my_city_commercial_operations_work','self_list'),
('gs_ops_aftercare_counter_rpc','list_my_city_commercial_operations_work','self_list'),
('gs_ops_aftercare_seller_rpc','pack_city_commercial_pickup','aftercare_order'),
('gs_ops_aftercare_counter_rpc','handover_city_commercial_pickup','aftercare_order')
 ) AS v(lane,op,kind) WHERE (v.lane,v.op,v.kind)=(g.lane,g.operation,g.resource_kind))
 THEN RAISE EXCEPTION '0209 grant denied' USING ERRCODE='42501'; END IF;
 RETURN g;
END $function$;
CREATE OR REPLACE FUNCTION marketplace.current_auth_user_id()
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'marketplace', 'auth', 'pg_temp'
AS $function$
 SELECT CASE WHEN session_user IN ('gs_live_customer_rpc','gs_live_seller_rpc') THEN gramsetu_actor_private.verify_bound() WHEN session_user IN ('gs_ops_applicant_rpc','gs_ops_verifier_rpc','gs_ops_activator_rpc','gs_ops_catalogue_seller_rpc','gs_ops_catalogue_producer_rpc','gs_ops_catalogue_verifier_rpc','gs_ops_catalogue_publish_rpc','gs_ops_source_receive_rpc','gs_ops_source_inspect_rpc','gs_ops_custody_dispatch_rpc','gs_ops_custody_receive_rpc','gs_ops_aftercare_buyer_rpc','gs_ops_aftercare_seller_rpc','gs_ops_aftercare_counter_rpc','gs_ops_aftercare_support_rpc','gs_ops_aftercare_assign_rpc') THEN gramsetu_ops_private.verify_bound() ELSE auth.uid() END
$function$;
CREATE OR REPLACE FUNCTION marketplace.list_my_city_commercial_support(p_limit integer DEFAULT 30)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'marketplace', 'pg_temp'
AS $function$
DECLARE actor uuid:=marketplace.current_auth_user_id(); result jsonb; ops boolean; support boolean;
BEGIN
 IF actor IS NULL OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 50 THEN RAISE EXCEPTION 'city_support_owner_required' USING ERRCODE='42501'; END IF;
 ops:=EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=actor AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL);
 support:=EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=actor AND platform_role='SUPPORT' AND revoked_at IS NULL);
 SELECT coalesce(jsonb_agg(to_jsonb(r)),'[]'::jsonb) INTO result FROM (
  SELECT c.ticket_id,c.category,c.mode,c.created_at,t.ticket_status,t.triage_revision AS revision,t.assigned_to,
  c.owner_user_id=actor AS is_owner,
  CASE WHEN c.owner_user_id=actor OR (support AND t.assigned_to=actor AND marketplace.city_commercial_support_actor_independent(c.ticket_id,actor)) THEN c.order_id ELSE NULL END order_id,
  ops AND marketplace.city_commercial_support_actor_independent(c.ticket_id,actor) AS can_assign,
  support AND t.assigned_to=actor AND marketplace.city_commercial_support_actor_independent(c.ticket_id,actor) AS is_assigned_support
  FROM marketplace.city_commercial_support_cases c JOIN marketplace.support_tickets t ON t.id=c.ticket_id
  WHERE c.owner_user_id=actor OR ((ops OR (support AND t.assigned_to=actor)) AND marketplace.city_commercial_support_actor_independent(c.ticket_id,actor))
  ORDER BY c.created_at DESC,c.ticket_id LIMIT p_limit
 ) r;
 RETURN result;
END $function$;
CREATE OR REPLACE FUNCTION marketplace.read_my_city_commercial_support_case(p_ticket_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'marketplace', 'pg_temp'
AS $function$
DECLARE actor uuid:=marketplace.current_auth_user_id(); result jsonb;
BEGIN
 SELECT jsonb_build_object('ticket_id',c.ticket_id,'category',c.category,'order_id',c.order_id,'ticket_status',t.ticket_status,'revision',t.triage_revision,
  'is_owner',c.owner_user_id=actor,'history',(SELECT coalesce(jsonb_agg(jsonb_build_object('revision',e.revision,'action',e.action,'message',e.message,
    'actor_role',CASE WHEN e.actor_user_id=c.owner_user_id THEN 'CUSTOMER' WHEN e.action='ASSIGN' THEN 'OPERATIONS' ELSE 'SUPPORT' END,
    'created_at',e.created_at,'status',e.next_status) ORDER BY e.revision),'[]'::jsonb) FROM marketplace.city_commercial_support_events e WHERE e.ticket_id=c.ticket_id))
 INTO result FROM marketplace.city_commercial_support_cases c JOIN marketplace.support_tickets t ON t.id=c.ticket_id
 WHERE c.ticket_id=p_ticket_id AND (c.owner_user_id=actor OR (t.assigned_to=actor AND marketplace.city_commercial_support_actor_independent(c.ticket_id,actor)
 AND EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=actor AND platform_role='SUPPORT' AND revoked_at IS NULL)));
 RETURN result;
END $function$;
CREATE OR REPLACE FUNCTION marketplace.open_my_city_commercial_support(p_request_id uuid, p_order_id uuid, p_category text, p_message text, p_confirmed boolean)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'marketplace', 'pg_temp'
AS $function$
DECLARE actor uuid:=marketplace.current_auth_user_id();customer uuid;v_mode text; prior marketplace.city_commercial_support_cases; ticket uuid; digest text;
BEGIN
 IF actor IS NULL OR p_request_id IS NULL OR p_confirmed IS DISTINCT FROM true OR p_category IS NULL OR p_category NOT IN('PRODUCT','DELIVERY','PAYMENT','RETURN','ACCOUNT','OTHER')
  OR p_message IS NULL OR length(btrim(p_message)) NOT BETWEEN 1 AND 2000 OR (p_order_id IS NULL AND p_category NOT IN('ACCOUNT','OTHER'))
 THEN RAISE EXCEPTION 'city_support_confirmation_required' USING ERRCODE='22023'; END IF;
 -- Order-first matches settlement and payment locking; support creation
 -- freezes new settlement approval even if customer sales capability expired.
 IF p_order_id IS NOT NULL THEN PERFORM 1 FROM marketplace.orders WHERE id=p_order_id FOR UPDATE; END IF;
 -- Do not require current buying/sales capability for historical grievance.
 SELECT id INTO customer FROM marketplace.customer_profiles WHERE user_id=actor FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_support_owner_required' USING ERRCODE='42501'; END IF;
 IF p_order_id IS NOT NULL THEN
  SELECT c.mode INTO v_mode FROM marketplace.city_commercial_checkout_orders c JOIN marketplace.orders o ON o.id=c.order_id
  WHERE c.order_id=p_order_id AND c.customer_profile_id=customer AND o.customer_profile_id=customer FOR SHARE OF c,o;
  IF NOT FOUND THEN RAISE EXCEPTION 'city_support_owner_required' USING ERRCODE='42501'; END IF;
 ELSE v_mode:=CASE WHEN current_database()~'^gramsetu_stock_test_[0-9a-f]{12}$' THEN 'test' ELSE 'live' END; END IF;
 digest:=encode(sha256(convert_to(jsonb_build_object('order_id',p_order_id,'category',p_category,'message',btrim(p_message))::text,'UTF8')),'hex');
 SELECT * INTO prior FROM marketplace.city_commercial_support_cases WHERE owner_user_id=actor AND request_id=p_request_id;
 IF FOUND THEN IF prior.request_sha256<>digest THEN RAISE EXCEPTION 'city_support_conflicting_replay' USING ERRCODE='22023'; END IF; RETURN prior.ticket_id; END IF;
 PERFORM 1 FROM marketplace.city_commercial_support_policies p WHERE p.mode=v_mode AND p.enabled AND p.revoked_at IS NULL AND p.effective_at<=clock_timestamp()
 AND marketplace.commercial_payment_mode_matches_database(p.mode) FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_support_intake_unavailable' USING ERRCODE='55000'; END IF;
 IF (SELECT count(*) FROM marketplace.city_commercial_support_cases WHERE owner_user_id=actor AND created_at>clock_timestamp()-interval '1 hour')>=5
 OR (SELECT count(*) FROM marketplace.city_commercial_support_cases c JOIN marketplace.support_tickets t ON t.id=c.ticket_id WHERE c.owner_user_id=actor AND t.ticket_status<>'CLOSED')>=20
 THEN RAISE EXCEPTION 'city_support_case_limit' USING ERRCODE='55000'; END IF;
 INSERT INTO marketplace.support_tickets(created_by,customer_profile_id,order_id,subject,description)
 VALUES(actor,customer,p_order_id,'GramSetu City support','Private case: authorized support view only.') RETURNING id INTO ticket;
 INSERT INTO marketplace.city_commercial_support_cases(ticket_id,owner_user_id,customer_profile_id,order_id,request_id,category,request_sha256,mode)
 VALUES(ticket,actor,customer,p_order_id,p_request_id,p_category,digest,v_mode);
 INSERT INTO marketplace.city_commercial_support_events(ticket_id,revision,request_id,actor_user_id,action,message,next_status)
 VALUES(ticket,0,p_request_id,actor,'OPEN',btrim(p_message),'OPEN');
 RETURN ticket;
END $function$;
CREATE OR REPLACE FUNCTION marketplace.act_my_city_commercial_support(p_ticket_id uuid, p_request_id uuid, p_expected_revision integer, p_action text, p_message text, p_assignee_id uuid, p_confirmed boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'marketplace', 'pg_temp'
AS $function$
DECLARE actor uuid:=marketplace.current_auth_user_id(); c marketplace.city_commercial_support_cases; t marketplace.support_tickets; old marketplace.city_commercial_support_events;
 owner boolean; ops boolean; support boolean; v_status text; v_assignee uuid;
BEGIN
 IF actor IS NULL OR p_ticket_id IS NULL OR p_request_id IS NULL OR p_expected_revision IS NULL OR p_expected_revision<0 OR p_confirmed IS DISTINCT FROM true
 OR p_action IS NULL OR p_action NOT IN('ASSIGN','START','WAIT_CUSTOMER','RESOLVE','CUSTOMER_REPLY','REOPEN','ESCALATE','CLOSE')
 OR (p_assignee_id IS NOT NULL)<>(p_action='ASSIGN')
 OR (p_message IS NOT NULL AND length(btrim(p_message)) NOT BETWEEN 1 AND 2000)
 OR (p_action IN('WAIT_CUSTOMER','RESOLVE','CUSTOMER_REPLY','REOPEN','ESCALATE') AND p_message IS NULL)
 THEN RAISE EXCEPTION 'city_support_action_invalid' USING ERRCODE='22023'; END IF;
 SELECT * INTO t FROM marketplace.support_tickets WHERE id=p_ticket_id FOR UPDATE;
 SELECT * INTO c FROM marketplace.city_commercial_support_cases WHERE ticket_id=p_ticket_id FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_support_case_unavailable' USING ERRCODE='42501'; END IF;
 owner:=actor=c.owner_user_id;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id IN(actor,p_assignee_id) AND revoked_at IS NULL ORDER BY id FOR SHARE;
 ops:=EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=actor AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL) AND marketplace.city_commercial_support_actor_independent(c.ticket_id,actor);
 support:=t.assigned_to=actor AND EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=actor AND platform_role='SUPPORT' AND revoked_at IS NULL) AND marketplace.city_commercial_support_actor_independent(c.ticket_id,actor);
 IF (p_action='ASSIGN' AND NOT ops) OR (p_action IN('START','WAIT_CUSTOMER','RESOLVE') AND support IS NOT TRUE) OR (p_action IN('CUSTOMER_REPLY','REOPEN','ESCALATE','CLOSE') AND NOT owner)
 THEN RAISE EXCEPTION 'city_support_case_unavailable' USING ERRCODE='42501'; END IF;
 SELECT * INTO old FROM marketplace.city_commercial_support_events WHERE actor_user_id=actor AND request_id=p_request_id;
 IF FOUND THEN
  IF (old.ticket_id,old.revision,old.action,old.message) IS DISTINCT FROM (p_ticket_id,p_expected_revision+1,p_action,btrim(p_message))
    OR (p_action='ASSIGN' AND old.next_assignee IS DISTINCT FROM p_assignee_id) THEN RAISE EXCEPTION 'city_support_action_conflicting_replay' USING ERRCODE='22023'; END IF;
  RETURN jsonb_build_object('ticket_id',old.ticket_id,'revision',old.revision,'status',old.next_status);
 END IF;
 IF t.triage_revision<>p_expected_revision THEN RAISE EXCEPTION 'city_support_stale_revision' USING ERRCODE='55000'; END IF;
 v_assignee:=t.assigned_to;
 CASE p_action
 WHEN 'ASSIGN' THEN
  IF t.ticket_status<>'OPEN' OR actor=p_assignee_id OR NOT marketplace.city_commercial_support_actor_independent(c.ticket_id,p_assignee_id)
   OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=p_assignee_id AND platform_role='SUPPORT' AND revoked_at IS NULL)
   OR EXISTS(SELECT 1 FROM marketplace.city_commercial_support_events WHERE ticket_id=c.ticket_id AND action IN('ESCALATE','REOPEN') AND previous_assignee=p_assignee_id)
  THEN RAISE EXCEPTION 'city_support_independent_assignee_required' USING ERRCODE='42501'; END IF;
  v_status:='ASSIGNED';v_assignee:=p_assignee_id;
 WHEN 'START' THEN IF t.ticket_status='ASSIGNED' THEN v_status:='IN_PROGRESS'; END IF;
 WHEN 'WAIT_CUSTOMER' THEN IF t.ticket_status='IN_PROGRESS' THEN v_status:='WAITING_CUSTOMER'; END IF;
 WHEN 'RESOLVE' THEN IF t.ticket_status IN('IN_PROGRESS','WAITING_CUSTOMER') THEN v_status:='RESOLVED'; END IF;
 WHEN 'CUSTOMER_REPLY' THEN IF t.ticket_status IN('OPEN','ASSIGNED','IN_PROGRESS','WAITING_CUSTOMER') THEN v_status:=CASE WHEN t.ticket_status='WAITING_CUSTOMER' THEN 'IN_PROGRESS' ELSE t.ticket_status END; END IF;
 WHEN 'REOPEN' THEN IF t.ticket_status IN('RESOLVED','CLOSED') THEN v_status:='OPEN';v_assignee:=NULL; END IF;
 WHEN 'ESCALATE' THEN IF t.ticket_status IN('ASSIGNED','IN_PROGRESS','WAITING_CUSTOMER','RESOLVED') THEN v_status:='OPEN';v_assignee:=NULL; END IF;
 WHEN 'CLOSE' THEN IF t.ticket_status='RESOLVED' THEN v_status:='CLOSED'; END IF;
 END CASE;
 IF v_status IS NULL THEN RAISE EXCEPTION 'city_support_transition_unavailable' USING ERRCODE='55000'; END IF;
 INSERT INTO marketplace.city_commercial_support_events(ticket_id,revision,request_id,actor_user_id,action,message,next_status,next_assignee,previous_assignee)
 VALUES(c.ticket_id,t.triage_revision+1,p_request_id,actor,p_action,btrim(p_message),v_status,v_assignee,t.assigned_to);
 UPDATE marketplace.support_tickets SET ticket_status=v_status,assigned_to=v_assignee,triage_revision=t.triage_revision+1 WHERE id=c.ticket_id;
 RETURN jsonb_build_object('ticket_id',c.ticket_id,'revision',t.triage_revision+1,'status',v_status);
END $function$;
CREATE OR REPLACE FUNCTION marketplace.list_city_commercial_support_assignees(p_ticket_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'marketplace', 'pg_temp'
AS $function$
DECLARE actor uuid:=marketplace.current_auth_user_id(); result jsonb;
BEGIN
 IF NOT marketplace.city_commercial_support_actor_independent(p_ticket_id,actor)
 OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=actor AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL) THEN
  RAISE EXCEPTION 'city_support_assignment_required' USING ERRCODE='42501'; END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(r)),'[]'::jsonb) INTO result FROM (
 SELECT user_id assignee_id FROM marketplace.platform_roles p WHERE platform_role='SUPPORT' AND revoked_at IS NULL AND user_id<>actor
 AND marketplace.city_commercial_support_actor_independent(p_ticket_id,user_id)
 AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_support_events e WHERE e.ticket_id=p_ticket_id AND e.action IN('ESCALATE','REOPEN') AND e.previous_assignee=p.user_id)
 ORDER BY user_id LIMIT 50) r;
 RETURN result;
END $function$;
CREATE OR REPLACE FUNCTION marketplace.guard_city_commercial_support_ticket_update()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'marketplace', 'pg_temp'
AS $function$
BEGIN
 IF EXISTS(SELECT 1 FROM marketplace.city_commercial_support_cases WHERE ticket_id=OLD.id) THEN
  IF (to_jsonb(NEW)-ARRAY['ticket_status','assigned_to','triage_revision']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['ticket_status','assigned_to','triage_revision'])
   OR NEW.triage_revision<>OLD.triage_revision+1
   OR NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_support_events e WHERE e.ticket_id=OLD.id AND e.revision=NEW.triage_revision
    AND e.actor_user_id=marketplace.current_auth_user_id() AND e.next_status=NEW.ticket_status AND e.next_assignee IS NOT DISTINCT FROM NEW.assigned_to
    AND e.previous_assignee IS NOT DISTINCT FROM OLD.assigned_to)
  THEN RAISE EXCEPTION 'city_commercial_support_exact_event_required' USING ERRCODE='42501'; END IF;
 END IF;
 RETURN NEW;
END $function$;

CREATE FUNCTION gramsetu_ops_private.reviewed_aftercare_test_wiring() RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$ SELECT false $$;
CREATE FUNCTION gramsetu_ops_private.aftercare_test_scope(p_kind text,p_resource uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE g gramsetu_ops_private.operation_grants;v_order uuid; v_offer uuid;
BEGIN
 IF NOT gramsetu_ops_private.reviewed_aftercare_test_wiring() OR current_database()!~'^gramsetu_stock_test_[a-f0-9]{12}$' OR session_user NOT IN('gs_ops_aftercare_buyer_rpc','gs_ops_aftercare_seller_rpc','gs_ops_aftercare_counter_rpc','gs_ops_aftercare_support_rpc','gs_ops_aftercare_assign_rpc') THEN RAISE EXCEPTION '0223 TEST gate closed' USING ERRCODE='42501';END IF;
 PERFORM gramsetu_ops_private.verify_bound();g:=gramsetu_ops_private.current_grant(current_setting('gramsetu.ops_grant',true)::uuid);
 IF g.policy_id IS NULL OR g.approved_args_sha256 IS NULL THEN RAISE EXCEPTION '0223 reviewed offer/args required' USING ERRCODE='42501';END IF;
 IF p_kind='gate' AND p_resource IS NULL THEN RETURN true; END IF;
 IF p_kind='aftercare_order' THEN v_order:=p_resource;
 ELSIF p_kind='aftercare_ticket' THEN SELECT order_id INTO v_order FROM marketplace.city_commercial_support_cases WHERE ticket_id=p_resource AND mode='test';
 ELSIF p_kind='aftercare_return' THEN SELECT order_id INTO v_order FROM marketplace.returns WHERE id=p_resource;
 ELSE RETURN false;END IF;
 SELECT offer_scope_id INTO v_offer FROM marketplace.city_commercial_checkout_orders WHERE order_id=v_order AND mode='test';
 RETURN coalesce(v_offer=g.policy_id,false);
END $fn$;
CREATE FUNCTION gramsetu_ops_private.aftercare_support_reader_current(p_ticket uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE u uuid;BEGIN
 IF NOT gramsetu_ops_private.aftercare_test_scope('aftercare_ticket',p_ticket) THEN RETURN false;END IF;
 u:=gramsetu_ops_private.verify_bound();
 RETURN EXISTS(SELECT 1 FROM marketplace.city_commercial_support_cases c JOIN marketplace.support_tickets t ON t.id=c.ticket_id WHERE c.ticket_id=p_ticket AND ((session_user='gs_ops_aftercare_buyer_rpc' AND c.owner_user_id=u) OR (session_user='gs_ops_aftercare_support_rpc' AND c.owner_user_id<>u AND t.assigned_to=u)));
END $fn$;
CREATE FUNCTION gramsetu_ops_private.aftercare_review_evidence() RETURNS text LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE g gramsetu_ops_private.operation_grants;BEGIN
 IF NOT gramsetu_ops_private.aftercare_test_scope('gate',NULL) THEN RAISE EXCEPTION '0223 review evidence denied' USING ERRCODE='42501';END IF;
 g:=gramsetu_ops_private.current_grant(current_setting('gramsetu.ops_grant',true)::uuid);
 IF g.operation NOT IN('pack_city_commercial_pickup','approve_city_commercial_return','receive_city_commercial_return') OR g.review_evidence_sha256!~'^[a-f0-9]{64}$' THEN RAISE EXCEPTION '0223 review evidence denied' USING ERRCODE='42501';END IF; RETURN g.review_evidence_sha256;END $fn$;
REVOKE ALL ON FUNCTION gramsetu_ops_private.reviewed_aftercare_test_wiring(),gramsetu_ops_private.aftercare_test_scope(text,uuid),gramsetu_ops_private.aftercare_review_evidence(),gramsetu_ops_private.aftercare_support_reader_current(uuid) FROM PUBLIC,anonymous,authenticated;
GRANT USAGE ON SCHEMA marketplace,gramsetu_ops_private TO gs_ops_aftercare_wrapper_owner;
GRANT EXECUTE ON FUNCTION marketplace.current_auth_user_id(),gramsetu_ops_private.verify_bound(text,text,uuid,jsonb),gramsetu_ops_private.aftercare_test_scope(text,uuid),gramsetu_ops_private.aftercare_review_evidence(),gramsetu_ops_private.aftercare_support_reader_current(uuid) TO gs_ops_aftercare_wrapper_owner;
GRANT CREATE ON SCHEMA gramsetu_ops_runtime TO gs_ops_aftercare_wrapper_owner;

CREATE FUNCTION gramsetu_ops_runtime.list_my_city_commercial_customer_receipt_orders(p_limit integer) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE actor uuid:=gramsetu_ops_private.verify_bound('list_my_city_commercial_customer_receipt_orders','self_list',NULL::uuid,jsonb_build_object('p_limit',p_limit));v jsonb;
BEGIN
IF marketplace.current_auth_user_id() IS DISTINCT FROM actor OR NOT gramsetu_ops_private.aftercare_test_scope('gate',NULL) THEN RAISE EXCEPTION '0223 actor/gate denied' USING ERRCODE='42501';END IF; IF p_limit NOT BETWEEN 1 AND 20 OR p_limit IS NULL THEN RAISE EXCEPTION '0223 limit denied' USING ERRCODE='42501';END IF; v:=marketplace.list_my_city_commercial_customer_receipt_orders(p_limit);RETURN coalesce((SELECT jsonb_agg(x) FROM jsonb_array_elements(v) x WHERE gramsetu_ops_private.aftercare_test_scope('aftercare_order',(x->>'orderId')::uuid)),'[]'::jsonb);
END $fn$;
REVOKE ALL ON FUNCTION gramsetu_ops_runtime.list_my_city_commercial_customer_receipt_orders(integer) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.list_my_city_commercial_customer_receipt_orders(integer) TO gs_ops_aftercare_wrapper_owner;
ALTER FUNCTION gramsetu_ops_runtime.list_my_city_commercial_customer_receipt_orders(integer) OWNER TO gs_ops_aftercare_wrapper_owner;
GRANT EXECUTE ON FUNCTION gramsetu_ops_runtime.list_my_city_commercial_customer_receipt_orders(integer) TO gs_ops_aftercare_buyer_rpc;
CREATE FUNCTION gramsetu_ops_runtime.read_my_city_commercial_customer_receipt(p_order uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE actor uuid:=gramsetu_ops_private.verify_bound('read_my_city_commercial_customer_receipt','aftercare_order',p_order,jsonb_build_object('p_order',p_order));v jsonb;
BEGIN
IF marketplace.current_auth_user_id() IS DISTINCT FROM actor OR NOT gramsetu_ops_private.aftercare_test_scope('gate',NULL) THEN RAISE EXCEPTION '0223 actor/gate denied' USING ERRCODE='42501';END IF; IF NOT gramsetu_ops_private.aftercare_test_scope('aftercare_order',p_order) THEN RETURN NULL; END IF; RETURN marketplace.read_my_city_commercial_customer_receipt(p_order);
END $fn$;
REVOKE ALL ON FUNCTION gramsetu_ops_runtime.read_my_city_commercial_customer_receipt(uuid) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.read_my_city_commercial_customer_receipt(uuid) TO gs_ops_aftercare_wrapper_owner;
ALTER FUNCTION gramsetu_ops_runtime.read_my_city_commercial_customer_receipt(uuid) OWNER TO gs_ops_aftercare_wrapper_owner;
GRANT EXECUTE ON FUNCTION gramsetu_ops_runtime.read_my_city_commercial_customer_receipt(uuid) TO gs_ops_aftercare_buyer_rpc;
CREATE FUNCTION gramsetu_ops_runtime.list_my_city_commercial_support(p_limit integer) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE actor uuid:=gramsetu_ops_private.verify_bound('list_my_city_commercial_support','self_list',NULL::uuid,jsonb_build_object('p_limit',p_limit));v jsonb;
BEGIN
IF marketplace.current_auth_user_id() IS DISTINCT FROM actor OR NOT gramsetu_ops_private.aftercare_test_scope('gate',NULL) THEN RAISE EXCEPTION '0223 actor/gate denied' USING ERRCODE='42501';END IF; IF p_limit NOT BETWEEN 1 AND 20 OR p_limit IS NULL THEN RAISE EXCEPTION '0223 limit denied' USING ERRCODE='42501';END IF; v:=marketplace.list_my_city_commercial_support(p_limit);RETURN coalesce((SELECT jsonb_agg(x) FROM jsonb_array_elements(v) x WHERE gramsetu_ops_private.aftercare_test_scope('aftercare_ticket',(x->>'ticket_id')::uuid) AND ((session_user='gs_ops_aftercare_buyer_rpc' AND x->>'is_owner'='true') OR (session_user='gs_ops_aftercare_support_rpc' AND x->>'is_assigned_support'='true') OR (session_user='gs_ops_aftercare_assign_rpc' AND x->>'can_assign'='true'))),'[]'::jsonb);
END $fn$;
REVOKE ALL ON FUNCTION gramsetu_ops_runtime.list_my_city_commercial_support(integer) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.list_my_city_commercial_support(integer) TO gs_ops_aftercare_wrapper_owner;
ALTER FUNCTION gramsetu_ops_runtime.list_my_city_commercial_support(integer) OWNER TO gs_ops_aftercare_wrapper_owner;
GRANT EXECUTE ON FUNCTION gramsetu_ops_runtime.list_my_city_commercial_support(integer) TO gs_ops_aftercare_buyer_rpc,gs_ops_aftercare_support_rpc,gs_ops_aftercare_assign_rpc;
CREATE FUNCTION gramsetu_ops_runtime.read_my_city_commercial_support_case(p_ticket_id uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE actor uuid:=gramsetu_ops_private.verify_bound('read_my_city_commercial_support_case','aftercare_ticket',p_ticket_id,jsonb_build_object('p_ticket_id',p_ticket_id));v jsonb;
BEGIN
IF marketplace.current_auth_user_id() IS DISTINCT FROM actor OR NOT gramsetu_ops_private.aftercare_test_scope('gate',NULL) THEN RAISE EXCEPTION '0223 actor/gate denied' USING ERRCODE='42501';END IF; IF NOT gramsetu_ops_private.aftercare_test_scope('aftercare_ticket',p_ticket_id) THEN RETURN NULL; END IF; IF NOT gramsetu_ops_private.aftercare_support_reader_current(p_ticket_id) THEN RETURN NULL;END IF; RETURN marketplace.read_my_city_commercial_support_case(p_ticket_id);
END $fn$;
REVOKE ALL ON FUNCTION gramsetu_ops_runtime.read_my_city_commercial_support_case(uuid) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.read_my_city_commercial_support_case(uuid) TO gs_ops_aftercare_wrapper_owner;
ALTER FUNCTION gramsetu_ops_runtime.read_my_city_commercial_support_case(uuid) OWNER TO gs_ops_aftercare_wrapper_owner;
GRANT EXECUTE ON FUNCTION gramsetu_ops_runtime.read_my_city_commercial_support_case(uuid) TO gs_ops_aftercare_buyer_rpc,gs_ops_aftercare_support_rpc;
CREATE FUNCTION gramsetu_ops_runtime.open_my_city_commercial_support(p_request_id uuid,p_order_id uuid,p_category text,p_message text,p_confirmed boolean) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE actor uuid:=gramsetu_ops_private.verify_bound('open_my_city_commercial_support','aftercare_order',p_order_id,jsonb_build_object('p_request_id',p_request_id,'p_order_id',p_order_id,'p_category',p_category,'p_message',p_message,'p_confirmed',p_confirmed));v jsonb;
BEGIN
IF marketplace.current_auth_user_id() IS DISTINCT FROM actor OR NOT gramsetu_ops_private.aftercare_test_scope('gate',NULL) THEN RAISE EXCEPTION '0223 actor/gate denied' USING ERRCODE='42501';END IF; IF NOT gramsetu_ops_private.aftercare_test_scope('aftercare_order',p_order_id) THEN RAISE EXCEPTION '0223 scope denied' USING ERRCODE='42501';END IF; RETURN marketplace.open_my_city_commercial_support(p_request_id,p_order_id,p_category,p_message,p_confirmed);
END $fn$;
REVOKE ALL ON FUNCTION gramsetu_ops_runtime.open_my_city_commercial_support(uuid,uuid,text,text,boolean) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.open_my_city_commercial_support(uuid,uuid,text,text,boolean) TO gs_ops_aftercare_wrapper_owner;
ALTER FUNCTION gramsetu_ops_runtime.open_my_city_commercial_support(uuid,uuid,text,text,boolean) OWNER TO gs_ops_aftercare_wrapper_owner;
GRANT EXECUTE ON FUNCTION gramsetu_ops_runtime.open_my_city_commercial_support(uuid,uuid,text,text,boolean) TO gs_ops_aftercare_buyer_rpc;
CREATE FUNCTION gramsetu_ops_runtime.act_my_city_commercial_support(p_ticket_id uuid,p_request_id uuid,p_expected_revision integer,p_action text,p_message text,p_assignee_id uuid,p_confirmed boolean) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE actor uuid:=gramsetu_ops_private.verify_bound('act_my_city_commercial_support','aftercare_ticket',p_ticket_id,jsonb_build_object('p_ticket_id',p_ticket_id,'p_request_id',p_request_id,'p_expected_revision',p_expected_revision,'p_action',p_action,'p_message',p_message,'p_assignee_id',p_assignee_id,'p_confirmed',p_confirmed));v jsonb;
BEGIN
IF marketplace.current_auth_user_id() IS DISTINCT FROM actor OR NOT gramsetu_ops_private.aftercare_test_scope('gate',NULL) THEN RAISE EXCEPTION '0223 actor/gate denied' USING ERRCODE='42501';END IF; IF NOT gramsetu_ops_private.aftercare_test_scope('aftercare_ticket',p_ticket_id) THEN RAISE EXCEPTION '0223 scope denied' USING ERRCODE='42501';END IF; IF NOT coalesce((session_user='gs_ops_aftercare_buyer_rpc' AND p_action IN ('CUSTOMER_REPLY','REOPEN','ESCALATE','CLOSE')) OR (session_user='gs_ops_aftercare_support_rpc' AND p_action IN('START','WAIT_CUSTOMER','RESOLVE')) OR (session_user='gs_ops_aftercare_assign_rpc' AND p_action='ASSIGN'),false) THEN RAISE EXCEPTION '0223 support lane denied' USING ERRCODE='42501';END IF; RETURN marketplace.act_my_city_commercial_support(p_ticket_id,p_request_id,p_expected_revision,p_action,p_message,p_assignee_id,p_confirmed);
END $fn$;
REVOKE ALL ON FUNCTION gramsetu_ops_runtime.act_my_city_commercial_support(uuid,uuid,integer,text,text,uuid,boolean) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.act_my_city_commercial_support(uuid,uuid,integer,text,text,uuid,boolean) TO gs_ops_aftercare_wrapper_owner;
ALTER FUNCTION gramsetu_ops_runtime.act_my_city_commercial_support(uuid,uuid,integer,text,text,uuid,boolean) OWNER TO gs_ops_aftercare_wrapper_owner;
GRANT EXECUTE ON FUNCTION gramsetu_ops_runtime.act_my_city_commercial_support(uuid,uuid,integer,text,text,uuid,boolean) TO gs_ops_aftercare_buyer_rpc,gs_ops_aftercare_support_rpc,gs_ops_aftercare_assign_rpc;
CREATE FUNCTION gramsetu_ops_runtime.list_city_commercial_support_assignees(p_ticket_id uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE actor uuid:=gramsetu_ops_private.verify_bound('list_city_commercial_support_assignees','aftercare_ticket',p_ticket_id,jsonb_build_object('p_ticket_id',p_ticket_id));v jsonb;
BEGIN
IF marketplace.current_auth_user_id() IS DISTINCT FROM actor OR NOT gramsetu_ops_private.aftercare_test_scope('gate',NULL) THEN RAISE EXCEPTION '0223 actor/gate denied' USING ERRCODE='42501';END IF; IF NOT gramsetu_ops_private.aftercare_test_scope('aftercare_ticket',p_ticket_id) THEN RAISE EXCEPTION '0223 scope denied' USING ERRCODE='42501';END IF; RETURN marketplace.list_city_commercial_support_assignees(p_ticket_id);
END $fn$;
REVOKE ALL ON FUNCTION gramsetu_ops_runtime.list_city_commercial_support_assignees(uuid) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.list_city_commercial_support_assignees(uuid) TO gs_ops_aftercare_wrapper_owner;
ALTER FUNCTION gramsetu_ops_runtime.list_city_commercial_support_assignees(uuid) OWNER TO gs_ops_aftercare_wrapper_owner;
GRANT EXECUTE ON FUNCTION gramsetu_ops_runtime.list_city_commercial_support_assignees(uuid) TO gs_ops_aftercare_assign_rpc;
CREATE FUNCTION gramsetu_ops_runtime.list_my_city_commercial_return_work(p_operation text,p_limit integer) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE actor uuid:=gramsetu_ops_private.verify_bound('list_my_city_commercial_return_work','self_list',NULL::uuid,jsonb_build_object('p_operation',p_operation,'p_limit',p_limit));v jsonb;
BEGIN
IF marketplace.current_auth_user_id() IS DISTINCT FROM actor OR NOT gramsetu_ops_private.aftercare_test_scope('gate',NULL) THEN RAISE EXCEPTION '0223 actor/gate denied' USING ERRCODE='42501';END IF; IF p_limit NOT BETWEEN 1 AND 20 OR p_limit IS NULL THEN RAISE EXCEPTION '0223 limit denied' USING ERRCODE='42501';END IF; IF NOT coalesce((session_user='gs_ops_aftercare_buyer_rpc' AND p_operation='BUYER') OR (session_user='gs_ops_aftercare_seller_rpc' AND p_operation='REVIEW') OR (session_user='gs_ops_aftercare_counter_rpc' AND p_operation='RECEIVE'),false) THEN RAISE EXCEPTION '0223 return lane denied' USING ERRCODE='42501';END IF; v:=marketplace.list_my_city_commercial_return_work(p_operation,p_limit);IF v->>'mode' IS DISTINCT FROM 'test' THEN RAISE EXCEPTION '0223 TEST return mode denied' USING ERRCODE='42501';END IF;RETURN jsonb_set(v,'{rows}',coalesce((SELECT jsonb_agg(x) FROM jsonb_array_elements(v->'rows') x WHERE gramsetu_ops_private.aftercare_test_scope('aftercare_order',(x->>'order_id')::uuid)),'[]'::jsonb));
END $fn$;
REVOKE ALL ON FUNCTION gramsetu_ops_runtime.list_my_city_commercial_return_work(text,integer) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.list_my_city_commercial_return_work(text,integer) TO gs_ops_aftercare_wrapper_owner;
ALTER FUNCTION gramsetu_ops_runtime.list_my_city_commercial_return_work(text,integer) OWNER TO gs_ops_aftercare_wrapper_owner;
GRANT EXECUTE ON FUNCTION gramsetu_ops_runtime.list_my_city_commercial_return_work(text,integer) TO gs_ops_aftercare_buyer_rpc,gs_ops_aftercare_seller_rpc,gs_ops_aftercare_counter_rpc;
CREATE FUNCTION gramsetu_ops_runtime.request_my_city_commercial_return(p_order_id uuid,p_return_id uuid,p_quantity integer,p_reason_code text,p_note text,p_confirmed boolean) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE actor uuid:=gramsetu_ops_private.verify_bound('request_my_city_commercial_return','aftercare_order',p_order_id,jsonb_build_object('p_order_id',p_order_id,'p_return_id',p_return_id,'p_quantity',p_quantity,'p_reason_code',p_reason_code,'p_note',p_note,'p_confirmed',p_confirmed));v jsonb;
BEGIN
IF marketplace.current_auth_user_id() IS DISTINCT FROM actor OR NOT gramsetu_ops_private.aftercare_test_scope('gate',NULL) THEN RAISE EXCEPTION '0223 actor/gate denied' USING ERRCODE='42501';END IF; IF NOT gramsetu_ops_private.aftercare_test_scope('aftercare_order',p_order_id) THEN RAISE EXCEPTION '0223 scope denied' USING ERRCODE='42501';END IF; RETURN marketplace.request_my_city_commercial_return(p_order_id,p_return_id,p_quantity,p_reason_code,p_note,p_confirmed);
END $fn$;
REVOKE ALL ON FUNCTION gramsetu_ops_runtime.request_my_city_commercial_return(uuid,uuid,integer,text,text,boolean) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.request_my_city_commercial_return(uuid,uuid,integer,text,text,boolean) TO gs_ops_aftercare_wrapper_owner;
ALTER FUNCTION gramsetu_ops_runtime.request_my_city_commercial_return(uuid,uuid,integer,text,text,boolean) OWNER TO gs_ops_aftercare_wrapper_owner;
GRANT EXECUTE ON FUNCTION gramsetu_ops_runtime.request_my_city_commercial_return(uuid,uuid,integer,text,text,boolean) TO gs_ops_aftercare_buyer_rpc;
CREATE FUNCTION gramsetu_ops_runtime.read_my_city_commercial_return(p_return_id uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE actor uuid:=gramsetu_ops_private.verify_bound('read_my_city_commercial_return','aftercare_return',p_return_id,jsonb_build_object('p_return_id',p_return_id));v jsonb;
BEGIN
IF marketplace.current_auth_user_id() IS DISTINCT FROM actor OR NOT gramsetu_ops_private.aftercare_test_scope('gate',NULL) THEN RAISE EXCEPTION '0223 actor/gate denied' USING ERRCODE='42501';END IF; IF NOT gramsetu_ops_private.aftercare_test_scope('aftercare_return',p_return_id) THEN RETURN NULL; END IF; RETURN marketplace.read_my_city_commercial_return(p_return_id);
END $fn$;
REVOKE ALL ON FUNCTION gramsetu_ops_runtime.read_my_city_commercial_return(uuid) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.read_my_city_commercial_return(uuid) TO gs_ops_aftercare_wrapper_owner;
ALTER FUNCTION gramsetu_ops_runtime.read_my_city_commercial_return(uuid) OWNER TO gs_ops_aftercare_wrapper_owner;
GRANT EXECUTE ON FUNCTION gramsetu_ops_runtime.read_my_city_commercial_return(uuid) TO gs_ops_aftercare_buyer_rpc;
CREATE FUNCTION gramsetu_ops_runtime.approve_city_commercial_return(p_order_id uuid,p_return_id uuid,p_request_id uuid,p_quantity integer,p_confirmed boolean) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE actor uuid:=gramsetu_ops_private.verify_bound('approve_city_commercial_return','aftercare_return',p_return_id,jsonb_build_object('p_order_id',p_order_id,'p_return_id',p_return_id,'p_request_id',p_request_id,'p_quantity',p_quantity,'p_confirmed',p_confirmed));v jsonb;
BEGIN
IF marketplace.current_auth_user_id() IS DISTINCT FROM actor OR NOT gramsetu_ops_private.aftercare_test_scope('gate',NULL) THEN RAISE EXCEPTION '0223 actor/gate denied' USING ERRCODE='42501';END IF; IF NOT gramsetu_ops_private.aftercare_test_scope('aftercare_return',p_return_id) THEN RAISE EXCEPTION '0223 scope denied' USING ERRCODE='42501';END IF; IF NOT gramsetu_ops_private.aftercare_test_scope('aftercare_order',p_order_id) THEN RAISE EXCEPTION '0223 return order scope denied' USING ERRCODE='42501';END IF; RETURN marketplace.approve_city_commercial_return(p_order_id,p_return_id,p_request_id,p_quantity,gramsetu_ops_private.aftercare_review_evidence(),p_confirmed);
END $fn$;
REVOKE ALL ON FUNCTION gramsetu_ops_runtime.approve_city_commercial_return(uuid,uuid,uuid,integer,boolean) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.approve_city_commercial_return(uuid,uuid,uuid,integer,text,boolean) TO gs_ops_aftercare_wrapper_owner;
ALTER FUNCTION gramsetu_ops_runtime.approve_city_commercial_return(uuid,uuid,uuid,integer,boolean) OWNER TO gs_ops_aftercare_wrapper_owner;
GRANT EXECUTE ON FUNCTION gramsetu_ops_runtime.approve_city_commercial_return(uuid,uuid,uuid,integer,boolean) TO gs_ops_aftercare_seller_rpc;
CREATE FUNCTION gramsetu_ops_runtime.receive_city_commercial_return(p_order_id uuid,p_return_id uuid,p_request_id uuid,p_quantity integer,p_condition text,p_confirmed boolean) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE actor uuid:=gramsetu_ops_private.verify_bound('receive_city_commercial_return','aftercare_return',p_return_id,jsonb_build_object('p_order_id',p_order_id,'p_return_id',p_return_id,'p_request_id',p_request_id,'p_quantity',p_quantity,'p_condition',p_condition,'p_confirmed',p_confirmed));v jsonb;
BEGIN
IF marketplace.current_auth_user_id() IS DISTINCT FROM actor OR NOT gramsetu_ops_private.aftercare_test_scope('gate',NULL) THEN RAISE EXCEPTION '0223 actor/gate denied' USING ERRCODE='42501';END IF; IF NOT gramsetu_ops_private.aftercare_test_scope('aftercare_return',p_return_id) THEN RAISE EXCEPTION '0223 scope denied' USING ERRCODE='42501';END IF; IF NOT gramsetu_ops_private.aftercare_test_scope('aftercare_order',p_order_id) THEN RAISE EXCEPTION '0223 return order scope denied' USING ERRCODE='42501';END IF; RETURN marketplace.receive_city_commercial_return(p_order_id,p_return_id,p_request_id,p_quantity,p_condition,gramsetu_ops_private.aftercare_review_evidence(),p_confirmed);
END $fn$;
REVOKE ALL ON FUNCTION gramsetu_ops_runtime.receive_city_commercial_return(uuid,uuid,uuid,integer,text,boolean) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.receive_city_commercial_return(uuid,uuid,uuid,integer,text,text,boolean) TO gs_ops_aftercare_wrapper_owner;
ALTER FUNCTION gramsetu_ops_runtime.receive_city_commercial_return(uuid,uuid,uuid,integer,text,boolean) OWNER TO gs_ops_aftercare_wrapper_owner;
GRANT EXECUTE ON FUNCTION gramsetu_ops_runtime.receive_city_commercial_return(uuid,uuid,uuid,integer,text,boolean) TO gs_ops_aftercare_counter_rpc;
CREATE FUNCTION gramsetu_ops_runtime.list_my_city_commercial_operations_work(p_operation text,p_limit integer) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE actor uuid:=gramsetu_ops_private.verify_bound('list_my_city_commercial_operations_work','self_list',NULL::uuid,jsonb_build_object('p_operation',p_operation,'p_limit',p_limit));v jsonb;
BEGIN
IF marketplace.current_auth_user_id() IS DISTINCT FROM actor OR NOT gramsetu_ops_private.aftercare_test_scope('gate',NULL) THEN RAISE EXCEPTION '0223 actor/gate denied' USING ERRCODE='42501';END IF; IF p_limit NOT BETWEEN 1 AND 20 OR p_limit IS NULL THEN RAISE EXCEPTION '0223 limit denied' USING ERRCODE='42501';END IF; IF NOT coalesce((session_user='gs_ops_aftercare_seller_rpc' AND p_operation='PACK') OR (session_user='gs_ops_aftercare_counter_rpc' AND p_operation='HANDOVER'),false) THEN RAISE EXCEPTION '0223 pickup lane denied' USING ERRCODE='42501';END IF; v:=marketplace.list_my_city_commercial_operations_work(p_operation,p_limit);IF v->>'mode' IS DISTINCT FROM 'test' THEN RAISE EXCEPTION '0223 TEST pickup mode denied' USING ERRCODE='42501';END IF;RETURN jsonb_set(v,'{rows}',coalesce((SELECT jsonb_agg(x) FROM jsonb_array_elements(v->'rows') x WHERE gramsetu_ops_private.aftercare_test_scope('aftercare_order',(x->>'order_id')::uuid)),'[]'::jsonb));
END $fn$;
REVOKE ALL ON FUNCTION gramsetu_ops_runtime.list_my_city_commercial_operations_work(text,integer) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.list_my_city_commercial_operations_work(text,integer) TO gs_ops_aftercare_wrapper_owner;
ALTER FUNCTION gramsetu_ops_runtime.list_my_city_commercial_operations_work(text,integer) OWNER TO gs_ops_aftercare_wrapper_owner;
GRANT EXECUTE ON FUNCTION gramsetu_ops_runtime.list_my_city_commercial_operations_work(text,integer) TO gs_ops_aftercare_seller_rpc,gs_ops_aftercare_counter_rpc;
CREATE FUNCTION gramsetu_ops_runtime.pack_city_commercial_pickup(p_order_id uuid,p_request_id uuid,p_confirmed boolean) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE actor uuid:=gramsetu_ops_private.verify_bound('pack_city_commercial_pickup','aftercare_order',p_order_id,jsonb_build_object('p_order_id',p_order_id,'p_request_id',p_request_id,'p_confirmed',p_confirmed));v jsonb;
BEGIN
IF marketplace.current_auth_user_id() IS DISTINCT FROM actor OR NOT gramsetu_ops_private.aftercare_test_scope('gate',NULL) THEN RAISE EXCEPTION '0223 actor/gate denied' USING ERRCODE='42501';END IF; IF NOT gramsetu_ops_private.aftercare_test_scope('aftercare_order',p_order_id) THEN RAISE EXCEPTION '0223 scope denied' USING ERRCODE='42501';END IF; RETURN marketplace.pack_city_commercial_pickup(p_order_id,p_request_id,gramsetu_ops_private.aftercare_review_evidence(),p_confirmed);
END $fn$;
REVOKE ALL ON FUNCTION gramsetu_ops_runtime.pack_city_commercial_pickup(uuid,uuid,boolean) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.pack_city_commercial_pickup(uuid,uuid,text,boolean) TO gs_ops_aftercare_wrapper_owner;
ALTER FUNCTION gramsetu_ops_runtime.pack_city_commercial_pickup(uuid,uuid,boolean) OWNER TO gs_ops_aftercare_wrapper_owner;
GRANT EXECUTE ON FUNCTION gramsetu_ops_runtime.pack_city_commercial_pickup(uuid,uuid,boolean) TO gs_ops_aftercare_seller_rpc;
CREATE FUNCTION gramsetu_ops_runtime.handover_city_commercial_pickup(p_order_id uuid,p_handover_id uuid,p_raw_proof text,p_confirmed boolean) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE actor uuid:=gramsetu_ops_private.verify_bound('handover_city_commercial_pickup','aftercare_order',p_order_id,jsonb_build_object('p_order_id',p_order_id,'p_handover_id',p_handover_id,'p_raw_proof',p_raw_proof,'p_confirmed',p_confirmed));v jsonb;
BEGIN
IF marketplace.current_auth_user_id() IS DISTINCT FROM actor OR NOT gramsetu_ops_private.aftercare_test_scope('gate',NULL) THEN RAISE EXCEPTION '0223 actor/gate denied' USING ERRCODE='42501';END IF; IF NOT gramsetu_ops_private.aftercare_test_scope('aftercare_order',p_order_id) THEN RAISE EXCEPTION '0223 scope denied' USING ERRCODE='42501';END IF; RETURN marketplace.handover_city_commercial_pickup(p_order_id,p_handover_id,p_raw_proof,p_confirmed);
END $fn$;
REVOKE ALL ON FUNCTION gramsetu_ops_runtime.handover_city_commercial_pickup(uuid,uuid,text,boolean) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.handover_city_commercial_pickup(uuid,uuid,text,boolean) TO gs_ops_aftercare_wrapper_owner;
ALTER FUNCTION gramsetu_ops_runtime.handover_city_commercial_pickup(uuid,uuid,text,boolean) OWNER TO gs_ops_aftercare_wrapper_owner;
GRANT EXECUTE ON FUNCTION gramsetu_ops_runtime.handover_city_commercial_pickup(uuid,uuid,text,boolean) TO gs_ops_aftercare_counter_rpc;
GRANT USAGE ON SCHEMA gramsetu_ops_runtime TO gs_ops_aftercare_buyer_rpc; GRANT EXECUTE ON FUNCTION gramsetu_ops_runtime.challenge(uuid),gramsetu_ops_runtime.bind_actor(uuid,uuid,text,text,text,uuid,text,bigint,text),gramsetu_ops_runtime.confirm_actor() TO gs_ops_aftercare_buyer_rpc;
GRANT USAGE ON SCHEMA gramsetu_ops_runtime TO gs_ops_aftercare_seller_rpc; GRANT EXECUTE ON FUNCTION gramsetu_ops_runtime.challenge(uuid),gramsetu_ops_runtime.bind_actor(uuid,uuid,text,text,text,uuid,text,bigint,text),gramsetu_ops_runtime.confirm_actor() TO gs_ops_aftercare_seller_rpc;
GRANT USAGE ON SCHEMA gramsetu_ops_runtime TO gs_ops_aftercare_counter_rpc; GRANT EXECUTE ON FUNCTION gramsetu_ops_runtime.challenge(uuid),gramsetu_ops_runtime.bind_actor(uuid,uuid,text,text,text,uuid,text,bigint,text),gramsetu_ops_runtime.confirm_actor() TO gs_ops_aftercare_counter_rpc;
GRANT USAGE ON SCHEMA gramsetu_ops_runtime TO gs_ops_aftercare_support_rpc; GRANT EXECUTE ON FUNCTION gramsetu_ops_runtime.challenge(uuid),gramsetu_ops_runtime.bind_actor(uuid,uuid,text,text,text,uuid,text,bigint,text),gramsetu_ops_runtime.confirm_actor() TO gs_ops_aftercare_support_rpc;
GRANT USAGE ON SCHEMA gramsetu_ops_runtime TO gs_ops_aftercare_assign_rpc; GRANT EXECUTE ON FUNCTION gramsetu_ops_runtime.challenge(uuid),gramsetu_ops_runtime.bind_actor(uuid,uuid,text,text,text,uuid,text,bigint,text),gramsetu_ops_runtime.confirm_actor() TO gs_ops_aftercare_assign_rpc;
REVOKE CREATE ON SCHEMA gramsetu_ops_runtime FROM gs_ops_aftercare_wrapper_owner;
DO $$ BEGIN IF gramsetu_ops_private.reviewed_aftercare_test_wiring() OR gramsetu_ops_private.reviewed_wiring() OR EXISTS(SELECT 1 FROM gramsetu_ops_private.lane_binding) OR EXISTS(SELECT 1 FROM gramsetu_ops_private.operation_grants) THEN RAISE EXCEPTION '0223 closed invariant';END IF;END $$;
COMMIT;
