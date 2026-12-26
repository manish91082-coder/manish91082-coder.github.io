-- Default-off 24x7 intake; canonical support ticket state plus private case
-- message history. Never initiates refund/payment or outbound contact.
BEGIN;
CREATE TABLE marketplace.city_commercial_support_policies (
 mode text PRIMARY KEY CHECK(mode IN('test','live')),
 enabled boolean NOT NULL DEFAULT false,
 approval_sha256 text NOT NULL CHECK(approval_sha256~'^[a-f0-9]{64}$'),
 effective_at timestamptz NOT NULL CHECK(isfinite(effective_at)),
 revoked_at timestamptz,
 CHECK(revoked_at IS NULL OR NOT enabled)
);
CREATE TABLE marketplace.city_commercial_support_cases (
 ticket_id uuid PRIMARY KEY REFERENCES marketplace.support_tickets(id),
 owner_user_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 customer_profile_id uuid NOT NULL REFERENCES marketplace.customer_profiles(id),
 order_id uuid REFERENCES marketplace.city_commercial_checkout_orders(order_id),
 request_id uuid NOT NULL,
 category text NOT NULL CHECK(category IN('PRODUCT','DELIVERY','PAYMENT','RETURN','ACCOUNT','OTHER')),
 request_sha256 text NOT NULL CHECK(request_sha256~'^[a-f0-9]{64}$'),
 mode text NOT NULL CHECK(mode IN('test','live')),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(owner_user_id,request_id)
);
CREATE TABLE marketplace.city_commercial_support_events (
 ticket_id uuid NOT NULL REFERENCES marketplace.city_commercial_support_cases(ticket_id),
 revision integer NOT NULL CHECK(revision>=0),
 request_id uuid NOT NULL,
 actor_user_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 action text NOT NULL CHECK(action IN('OPEN','ASSIGN','START','WAIT_CUSTOMER','RESOLVE','CUSTOMER_REPLY','REOPEN','ESCALATE','CLOSE')),
 message text CHECK(length(btrim(message)) BETWEEN 1 AND 2000),
 next_status text NOT NULL CHECK(next_status IN('OPEN','ASSIGNED','IN_PROGRESS','WAITING_CUSTOMER','RESOLVED','CLOSED')),
 next_assignee uuid REFERENCES neon_auth."user"(id),
 previous_assignee uuid REFERENCES neon_auth."user"(id),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(ticket_id,revision),UNIQUE(actor_user_id,request_id)
);
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['city_commercial_support_policies','city_commercial_support_cases','city_commercial_support_events'] LOOP
 EXECUTE format('ALTER TABLE marketplace.%I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('ALTER TABLE marketplace.%I FORCE ROW LEVEL SECURITY',t);
 EXECUTE format('REVOKE ALL ON marketplace.%I FROM PUBLIC,anonymous,authenticated',t);
 END LOOP;
 FOREACH t IN ARRAY ARRAY['city_commercial_support_cases','city_commercial_support_events'] LOOP
 EXECUTE format('CREATE TRIGGER city_support_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.%I FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite()',t);
 END LOOP;
END $$;

-- A commercial case must not be silently modified through the old generic
-- triage RPC. The new exact append-only event authorizes precisely one next
-- canonical ticket revision; ordinary legacy ticket paths stay unchanged.
CREATE FUNCTION marketplace.guard_city_commercial_support_ticket_update()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM marketplace.city_commercial_support_cases WHERE ticket_id=OLD.id) THEN
  IF (to_jsonb(NEW)-ARRAY['ticket_status','assigned_to','triage_revision']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['ticket_status','assigned_to','triage_revision'])
   OR NEW.triage_revision<>OLD.triage_revision+1
   OR NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_support_events e WHERE e.ticket_id=OLD.id AND e.revision=NEW.triage_revision
    AND e.actor_user_id=auth.uid() AND e.next_status=NEW.ticket_status AND e.next_assignee IS NOT DISTINCT FROM NEW.assigned_to
    AND e.previous_assignee IS NOT DISTINCT FROM OLD.assigned_to)
  THEN RAISE EXCEPTION 'city_commercial_support_exact_event_required' USING ERRCODE='42501'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER city_commercial_support_ticket_guard BEFORE UPDATE ON marketplace.support_tickets FOR EACH ROW EXECUTE FUNCTION marketplace.guard_city_commercial_support_ticket_update();

-- Staff must not own the issue or belong to the exact commercial seller/counter.
CREATE FUNCTION marketplace.city_commercial_support_actor_independent(p_ticket uuid,p_actor uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
 SELECT EXISTS(SELECT 1 FROM marketplace.city_commercial_support_cases c
 LEFT JOIN marketplace.city_commercial_checkout_orders o ON o.order_id=c.order_id
 LEFT JOIN marketplace.partner_profiles partner ON partner.id=o.pickup_partner_id
 WHERE c.ticket_id=p_ticket AND c.owner_user_id<>p_actor AND p_actor IS NOT NULL
 AND NOT EXISTS(SELECT 1 FROM marketplace.organisation_members m WHERE m.user_id=p_actor AND m.membership_status='ACTIVE'
 AND m.organisation_id IN(o.seller_organisation_id,partner.organisation_id)))
$$;
CREATE FUNCTION marketplace.open_my_city_commercial_support(p_request_id uuid,p_order_id uuid,p_category text,p_message text,p_confirmed boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=auth.uid();customer uuid;v_mode text; prior marketplace.city_commercial_support_cases; ticket uuid; digest text;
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
END $$;

CREATE FUNCTION marketplace.list_my_city_commercial_support(p_limit integer DEFAULT 30)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=auth.uid(); result jsonb; ops boolean; support boolean;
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
END $$;
CREATE FUNCTION marketplace.read_my_city_commercial_support_case(p_ticket_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=auth.uid(); result jsonb;
BEGIN
 SELECT jsonb_build_object('ticket_id',c.ticket_id,'category',c.category,'order_id',c.order_id,'ticket_status',t.ticket_status,'revision',t.triage_revision,
  'is_owner',c.owner_user_id=actor,'history',(SELECT coalesce(jsonb_agg(jsonb_build_object('revision',e.revision,'action',e.action,'message',e.message,
    'actor_role',CASE WHEN e.actor_user_id=c.owner_user_id THEN 'CUSTOMER' WHEN e.action='ASSIGN' THEN 'OPERATIONS' ELSE 'SUPPORT' END,
    'created_at',e.created_at,'status',e.next_status) ORDER BY e.revision),'[]'::jsonb) FROM marketplace.city_commercial_support_events e WHERE e.ticket_id=c.ticket_id))
 INTO result FROM marketplace.city_commercial_support_cases c JOIN marketplace.support_tickets t ON t.id=c.ticket_id
 WHERE c.ticket_id=p_ticket_id AND (c.owner_user_id=actor OR (t.assigned_to=actor AND marketplace.city_commercial_support_actor_independent(c.ticket_id,actor)
 AND EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=actor AND platform_role='SUPPORT' AND revoked_at IS NULL)));
 RETURN result;
END $$;
CREATE FUNCTION marketplace.list_city_commercial_support_assignees(p_ticket_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=auth.uid(); result jsonb;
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
END $$;
CREATE FUNCTION marketplace.act_my_city_commercial_support(p_ticket_id uuid,p_request_id uuid,p_expected_revision integer,p_action text,p_message text,p_assignee_id uuid,p_confirmed boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=auth.uid(); c marketplace.city_commercial_support_cases; t marketplace.support_tickets; old marketplace.city_commercial_support_events;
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
END $$;
REVOKE ALL ON FUNCTION marketplace.guard_city_commercial_support_ticket_update(),marketplace.city_commercial_support_actor_independent(uuid,uuid),
 marketplace.open_my_city_commercial_support(uuid,uuid,text,text,boolean),marketplace.list_my_city_commercial_support(integer),
 marketplace.read_my_city_commercial_support_case(uuid),marketplace.list_city_commercial_support_assignees(uuid),
 marketplace.act_my_city_commercial_support(uuid,uuid,integer,text,text,uuid,boolean) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.open_my_city_commercial_support(uuid,uuid,text,text,boolean),marketplace.list_my_city_commercial_support(integer),
 marketplace.read_my_city_commercial_support_case(uuid),marketplace.list_city_commercial_support_assignees(uuid),
 marketplace.act_my_city_commercial_support(uuid,uuid,integer,text,text,uuid,boolean) TO authenticated;
COMMIT;
