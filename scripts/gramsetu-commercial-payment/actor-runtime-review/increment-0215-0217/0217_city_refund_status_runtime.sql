-- Detached 0217 read-only refund status; NO payment/refund/provider grant.
BEGIN;
DO $source$ DECLARE v record; BEGIN
 IF to_regnamespace('gramsetu_refund_read_private') IS NOT NULL OR to_regnamespace('gramsetu_refund_read_runtime') IS NOT NULL THEN RAISE EXCEPTION '0217 source mismatch'; END IF;
 FOR v IN SELECT * FROM (VALUES
('marketplace.commercial_refund_worker_view(uuid,text,text)','4a1b6e73639fe8473b42be8d65c217c5cbe2c62c380e738f44b3297500bd5408'),
('marketplace.city_pickup_aftercare_recovery_packet(uuid,text,text)','e9c92ef7d1de77accfc8d5d2c215f961b1e13c2b70c305631a3b1d93e19008e0'),
('marketplace.read_my_city_pickup_aftercare(jsonb,uuid,integer)','8300f917150be35cf09e1e459b61045a68e0a01ed09a67f00624aef4636afe36'),
('marketplace.commercial_payment_mode_matches_database(text)','00e1a6c4c38f60605ce88ff2a62511057a117ec2cdba668e959b918b85e0003b'),
('gramsetu_actor_private.effective_allowlist_sha(text)','907c52b8fd942f662ab69a00ea7cca64f08835f5fc3e1687bc28f5bdc18d6cb9')
 ) AS x(sig,h) LOOP
 IF to_regprocedure(v.sig) IS NULL OR encode(sha256(convert_to(pg_get_functiondef(to_regprocedure(v.sig)),'UTF8')),'hex') IS DISTINCT FROM v.h THEN RAISE EXCEPTION '0217 canonical source drift %',v.sig; END IF;
 END LOOP;
END $source$;
CREATE ROLE gs_refund_status_read NOLOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
CREATE SCHEMA gramsetu_refund_read_private;
CREATE SCHEMA gramsetu_refund_read_runtime;
REVOKE ALL ON SCHEMA gramsetu_refund_read_private,gramsetu_refund_read_runtime FROM PUBLIC,anonymous,authenticated;
CREATE TABLE gramsetu_refund_read_private.binding(
 lane text PRIMARY KEY CHECK(lane='gs_refund_status_read'),
 project_id text NOT NULL CHECK(project_id~'^[a-z0-9-]{5,100}$'),
 branch_id text NOT NULL CHECK(branch_id~'^br-[a-z0-9-]{6,100}$'),
 database_name text NOT NULL CHECK(database_name~'^[a-zA-Z0-9_-]{3,63}$'),
 deployment_id text NOT NULL CHECK(deployment_id~'^(dpl_[A-Za-z0-9]+|cfw_[a-f0-9-]{36})$'),
 source_sha text NOT NULL CHECK(source_sha~'^[a-f0-9]{40}$'),
 hostname text NOT NULL CHECK(hostname~'^[a-z0-9]([a-z0-9.-]{0,250}[a-z0-9])?$' AND hostname LIKE '%.%' AND hostname NOT LIKE '%..%'),
 backend_binding_sha256 text NOT NULL CHECK(backend_binding_sha256~'^[a-f0-9]{64}$'),
 mode text NOT NULL CHECK(mode IN('live','test')),
 release_id uuid REFERENCES marketplace.city_commercial_live_launch_releases(id),
 test_offer_scope_id uuid REFERENCES marketplace.city_commercial_offer_scopes(id),
 provider_account_id text NOT NULL CHECK(provider_account_id~'^acc_[A-Za-z0-9]{1,100}$'),
 merchant_account_id uuid NOT NULL REFERENCES marketplace.commercial_merchant_accounts(id),
 key_id text NOT NULL UNIQUE CHECK(key_id~'^[A-Za-z0-9_-]{8,64}$'),
 key_material bytea NOT NULL CHECK(octet_length(key_material)=32),
 transport_review_sha256 text NOT NULL CHECK(transport_review_sha256~'^[a-f0-9]{64}$'),
 role_review_sha256 text NOT NULL CHECK(role_review_sha256~'^[a-f0-9]{64}$'),
 allowlist_sha256 text NOT NULL CHECK(allowlist_sha256='ac3b42808549f5d75d0f27d1742594efa081786cbd6081d268efd37bfcd5a5b3'),
 reviewer_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 approver_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 valid_from timestamptz NOT NULL CHECK(isfinite(valid_from)),valid_until timestamptz NOT NULL CHECK(isfinite(valid_until)),
 revoked_at timestamptz,
 CHECK(valid_until>valid_from AND reviewer_id<>approver_id AND (revoked_at IS NULL OR revoked_at>=valid_from)),
 CHECK((mode='test' AND database_name~'^gramsetu_stock_test_[a-f0-9]{12}$' AND release_id IS NULL AND test_offer_scope_id IS NOT NULL)
 OR (mode='live' AND database_name!~*'test|synthetic|qa|sandbox|disposable' AND release_id IS NOT NULL AND test_offer_scope_id IS NULL))
);
ALTER TABLE gramsetu_refund_read_private.binding ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON gramsetu_refund_read_private.binding FROM PUBLIC,anonymous,authenticated,gs_refund_status_read;
CREATE FUNCTION gramsetu_refund_read_private.reviewed_wiring() RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$ SELECT false $$;
-- Runtime lane has no underlying table/sequence permissions or additional callable
-- functions; additionally checked by the native TLS connector before every use.
CREATE FUNCTION gramsetu_refund_read_private.current_binding() RETURNS gramsetu_refund_read_private.binding
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE b gramsetu_refund_read_private.binding; r marketplace.city_commercial_live_launch_releases;
BEGIN
 IF NOT gramsetu_refund_read_private.reviewed_wiring() OR session_user<>'gs_refund_status_read' THEN RAISE EXCEPTION '0217 closed' USING ERRCODE='42501'; END IF;
 SELECT * INTO b FROM gramsetu_refund_read_private.binding WHERE lane=session_user FOR SHARE;
 IF NOT FOUND OR b.database_name<>current_database() OR b.revoked_at IS NOT NULL OR b.valid_from>clock_timestamp() OR b.valid_until<=clock_timestamp()
 OR marketplace.commercial_payment_mode_matches_database(b.mode) IS DISTINCT FROM true
 OR b.allowlist_sha256 IS DISTINCT FROM gramsetu_actor_private.effective_allowlist_sha(b.lane)
 OR has_database_privilege(b.lane,current_database(),'CREATE') OR EXISTS(SELECT 1 FROM pg_namespace n WHERE n.nspname NOT IN('pg_catalog','pg_toast','information_schema') AND n.nspname!~'^pg_(toast_)?temp_[0-9]+$' AND has_schema_privilege(b.lane,n.oid,'CREATE'))
 OR EXISTS(SELECT 1 FROM pg_auth_members WHERE member=(SELECT oid FROM pg_roles WHERE rolname=b.lane))
 OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname=b.lane AND (rolsuper OR rolbypassrls OR rolcreatedb OR rolcreaterole OR rolreplication OR rolinherit))
 OR EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname NOT IN('pg_catalog','pg_toast','information_schema') AND n.nspname!~'^pg_(toast_)?temp_[0-9]+$'
 AND CASE WHEN c.relkind IN('r','p','v','m','f') THEN has_table_privilege(b.lane,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') OR has_any_column_privilege(b.lane,c.oid,'SELECT,INSERT,UPDATE,REFERENCES') WHEN c.relkind='S' THEN has_sequence_privilege(b.lane,c.oid,'USAGE,SELECT,UPDATE') ELSE false END)
 THEN RAISE EXCEPTION '0217 binding denied' USING ERRCODE='42501'; END IF;
 -- A live readback can remain after sales revocation; no new START is admitted
 -- by that historical identity. Binding itself and merchant proof are separate.
 IF b.mode='live' THEN
  SELECT * INTO r FROM marketplace.city_commercial_live_launch_releases WHERE id=b.release_id FOR SHARE;
  IF NOT FOUND OR r.database_name<>b.database_name OR r.neon_project_id<>b.project_id OR r.neon_branch_id<>b.branch_id OR r.deployment_id<>b.deployment_id
  OR r.source_sha<>b.source_sha OR r.hostname<>b.hostname OR r.backend_binding_sha256<>b.backend_binding_sha256
  OR r.provider_account_id<>b.provider_account_id OR r.merchant_account_id<>b.merchant_account_id
  OR r.technical_reviewer_id<>b.reviewer_id OR r.operations_approver_id<>b.approver_id
  OR r.activated_at IS NULL OR r.activated_at>clock_timestamp() THEN RAISE EXCEPTION '0217 release identity denied' USING ERRCODE='42501'; END IF;
 END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=b.reviewer_id AND platform_role=CASE b.mode WHEN 'live' THEN 'SUPER_ADMIN' ELSE 'VERIFIER' END AND revoked_at IS NULL AND granted_at<=b.valid_from FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION '0217 reviewer denied' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=b.approver_id AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL AND granted_at<=b.valid_from FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION '0217 approver denied' USING ERRCODE='42501'; END IF;
 RETURN b;
END $$;
CREATE FUNCTION gramsetu_refund_read_runtime.challenge() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE b gramsetu_refund_read_private.binding:=gramsetu_refund_read_private.current_binding();
BEGIN RETURN jsonb_build_object('project',b.project_id,'branch',b.branch_id,'database',b.database_name,'deploymentId',b.deployment_id,'sourceSha',b.source_sha,'hostname',b.hostname,'backendBindingSha256',b.backend_binding_sha256,'releaseId',b.release_id,'testOfferScopeId',b.test_offer_scope_id,'mode',b.mode,'accountId',b.provider_account_id,'merchantId',b.merchant_account_id,'keyId',b.key_id,'lane',b.lane,'transportReviewSha256',b.transport_review_sha256,'roleReviewSha256',b.role_review_sha256,'allowlistSha256',b.allowlist_sha256,'xid',pg_current_xact_id()::text,'pid',pg_backend_pid()); END $$;

-- Independently reviewed exact Finance read assignment, never financial approval.
CREATE TABLE gramsetu_refund_read_private.staff_scope(
 user_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 refund_id uuid NOT NULL REFERENCES marketplace.refunds(id),
 merchant_account_id uuid NOT NULL REFERENCES marketplace.commercial_merchant_accounts(id),
 evidence_sha256 text NOT NULL CHECK(evidence_sha256~'^[a-f0-9]{64}$'),
 reviewer_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 approver_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 valid_from timestamptz NOT NULL CHECK(isfinite(valid_from)),
 valid_until timestamptz NOT NULL CHECK(isfinite(valid_until)),
 revoked_at timestamptz,
 PRIMARY KEY(user_id,refund_id),
 CHECK(user_id<>reviewer_id AND user_id<>approver_id AND reviewer_id<>approver_id AND valid_until>valid_from AND (revoked_at IS NULL OR revoked_at>=valid_from))
);
ALTER TABLE gramsetu_refund_read_private.staff_scope ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON gramsetu_refund_read_private.staff_scope FROM PUBLIC,anonymous,authenticated,gs_refund_status_read;
CREATE FUNCTION gramsetu_refund_read_private.project_status(b gramsetu_refund_read_private.binding,p_actor uuid,p_order uuid,p_refund uuid,p_role text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE o marketplace.orders; c marketplace.city_commercial_checkout_orders; a marketplace.commercial_merchant_accounts; m marketplace.commercial_merchant_seller_scopes;
 i marketplace.commercial_payment_intents; p marketplace.payments; l marketplace.city_commercial_live_launch_orders; r marketplace.city_commercial_live_launch_releases; f marketplace.refunds; ri marketplace.city_commercial_refund_intents; j marketplace.commercial_capture_journal; w jsonb; refund_minor bigint; buyer uuid; staff gramsetu_refund_read_private.staff_scope;
BEGIN
 IF p_actor IS NULL OR p_role NOT IN('OWNER','FINANCE_STATUS')
 OR NOT EXISTS(SELECT 1 FROM neon_auth."user" u WHERE u.id=p_actor AND to_jsonb(u)->'emailVerified'='true'::jsonb AND coalesce(to_jsonb(u)->'banned','false'::jsonb) IS DISTINCT FROM 'true'::jsonb AND coalesce(to_jsonb(u)->'isAnonymous','false'::jsonb) IS DISTINCT FROM 'true'::jsonb)
 THEN RETURN NULL; END IF;
 SELECT * INTO o FROM marketplace.orders WHERE id=p_order FOR SHARE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT user_id INTO buyer FROM marketplace.customer_profiles WHERE id=o.customer_profile_id FOR SHARE;
 IF buyer IS NULL THEN RETURN NULL; END IF;
 SELECT * INTO c FROM marketplace.city_commercial_checkout_orders WHERE order_id=o.id FOR SHARE;
 SELECT * INTO m FROM marketplace.commercial_merchant_seller_scopes WHERE id=c.merchant_scope_id FOR SHARE;
 SELECT * INTO a FROM marketplace.commercial_merchant_accounts WHERE id=b.merchant_account_id FOR SHARE;
 IF c.order_id IS NULL OR m.id IS NULL OR a.id IS NULL OR c.mode<>b.mode OR c.customer_profile_id<>o.customer_profile_id OR c.seller_organisation_id<>o.seller_organisation_id
 OR c.amount_minor<>o.grand_total*100 OR o.currency<>'INR' OR m.seller_organisation_id<>o.seller_organisation_id OR m.merchant_account_id<>a.id OR a.mode<>b.mode OR a.provider<>'RAZORPAY' OR a.provider_account_id<>b.provider_account_id THEN RETURN NULL; END IF;
 IF b.mode='test' THEN IF c.offer_scope_id IS DISTINCT FROM b.test_offer_scope_id THEN RETURN NULL; END IF;
 ELSE
  SELECT * INTO l FROM marketplace.city_commercial_live_launch_orders WHERE order_id=o.id FOR SHARE;
  SELECT * INTO r FROM marketplace.city_commercial_live_launch_releases WHERE id=b.release_id FOR SHARE;
  IF l.order_id IS NULL OR r.id IS NULL OR l.release_id<>r.id OR (l.offer_scope_id,l.quantity,l.amount_minor) IS DISTINCT FROM (c.offer_scope_id,c.quantity,c.amount_minor)
  OR l.bound_at<r.activated_at OR l.bound_at>=r.valid_until OR l.bound_at>coalesce(r.revoked_at,'infinity'::timestamptz)
  OR NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_live_launch_offer_scopes s WHERE s.release_id=r.id AND s.offer_scope_id=c.offer_scope_id AND s.merchant_scope_id=m.id AND s.seller_organisation_id=o.seller_organisation_id AND s.pickup_approval_id=c.pickup_approval_id)
  THEN RETURN NULL; END IF;
 END IF;
 SELECT * INTO i FROM marketplace.commercial_payment_intents WHERE order_id=o.id FOR SHARE;
 SELECT * INTO p FROM marketplace.payments WHERE id=i.payment_id FOR SHARE;
 SELECT * INTO f FROM marketplace.refunds WHERE id=p_refund AND order_id=o.id AND payment_id=p.id FOR SHARE;
 SELECT * INTO ri FROM marketplace.city_commercial_refund_intents WHERE refund_id=f.id FOR SHARE;
 SELECT * INTO j FROM marketplace.commercial_capture_journal WHERE payment_event_id=ri.capture_event_id AND payment_id=p.id FOR SHARE;
 IF i.payment_id IS NULL OR p.id IS NULL OR f.id IS NULL OR ri.refund_id IS NULL OR j.payment_event_id IS NULL
 OR i.buyer_user_id<>buyer OR i.merchant_scope_id<>m.id OR i.merchant_account_id<>a.id OR ri.merchant_account_id<>a.id OR j.merchant_account_id<>a.id
 OR p.order_id<>o.id OR p.payment_provider<>'RAZORPAY' OR p.amount*100<>c.amount_minor OR p.currency<>o.currency OR j.amount_minor<>c.amount_minor OR j.currency<>o.currency
 OR j.credit_account<>'ORDER_FUNDS_PENDING_ALLOCATION' OR j.provider_payment_id IS DISTINCT FROM p.provider_payment_reference
 OR f.amount*100<>ri.amount_minor OR ri.prior_refunded_minor+ri.amount_minor>j.amount_minor
 OR (ri.return_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM marketplace.returns WHERE id=ri.return_id AND order_id=o.id AND customer_profile_id=o.customer_profile_id))
 OR (ri.return_id IS NULL AND ri.cancellation_order_id IS DISTINCT FROM o.id) THEN RETURN NULL; END IF;
 IF p_role='OWNER' THEN IF p_actor<>buyer THEN RETURN NULL; END IF;
 ELSE
  SELECT * INTO staff FROM gramsetu_refund_read_private.staff_scope WHERE user_id=p_actor AND refund_id=f.id FOR SHARE;
  IF staff.user_id IS NULL OR staff.merchant_account_id<>a.id OR staff.reviewer_id<>b.reviewer_id OR staff.approver_id<>b.approver_id
  OR staff.revoked_at IS NOT NULL OR staff.valid_from>clock_timestamp() OR staff.valid_until<=clock_timestamp()
  OR p_actor IN(buyer,b.reviewer_id,b.approver_id)
  OR EXISTS(SELECT 1 FROM marketplace.organisation_members om JOIN marketplace.inventory_locations loc ON loc.id=c.pickup_location_id WHERE om.user_id=p_actor AND om.membership_status='ACTIVE' AND om.organisation_id IN(o.seller_organisation_id,loc.organisation_id))
  THEN RETURN NULL; END IF;
  PERFORM 1 FROM marketplace.platform_roles WHERE user_id=p_actor AND platform_role='FINANCE' AND revoked_at IS NULL AND granted_at<=staff.valid_from FOR SHARE;
  IF NOT FOUND THEN RETURN NULL; END IF;
 END IF;
 w:=marketplace.commercial_refund_worker_view(f.id,b.provider_account_id,b.mode);
 IF w IS NULL OR w->>'orderId' IS DISTINCT FROM o.id::text OR w->>'refundId' IS DISTINCT FROM f.id::text OR w->>'state' NOT IN('APPROVED','WORKING','REVIEW','BOUND','REFUNDED') THEN RETURN NULL; END IF;
 SELECT coalesce(sum(amount_minor),0) INTO refund_minor FROM marketplace.commercial_refund_journal WHERE refund_id=f.id;
 IF (w->>'state'='REFUNDED' AND refund_minor<>ri.amount_minor) OR (w->>'state'<>'REFUNDED' AND refund_minor<>0) THEN RETURN NULL; END IF;
 RETURN jsonb_build_object('orderId',o.id,'refundId',f.id,'state',w->>'state','amountMinor',ri.amount_minor,'recordedRefundMinor',refund_minor,'currency','INR','kind',CASE WHEN ri.return_id IS NULL THEN 'CANCELLATION' ELSE 'RETURN' END,
 'canonicalRecorded',refund_minor=ri.amount_minor);
END $$;
CREATE FUNCTION gramsetu_refund_read_runtime.status(p_actor uuid,p_session_sha text,p_order uuid,p_refund uuid,p_role text,p_mode text,p_account text,p_expiry bigint,p_mac text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE b gramsetu_refund_read_private.binding:=gramsetu_refund_read_private.current_binding(); now_sec bigint:=floor(extract(epoch FROM clock_timestamp())); msg text; expected bytea; result jsonb;
BEGIN
 IF p_actor IS NULL OR p_order IS NULL OR p_refund IS NULL OR coalesce(p_session_sha,'')!~'^[a-f0-9]{64}$' OR coalesce(p_mac,'')!~'^[a-f0-9]{64}$'
 OR p_role IS NULL OR p_role NOT IN('OWNER','FINANCE_STATUS') OR p_mode IS DISTINCT FROM b.mode OR p_account IS DISTINCT FROM b.provider_account_id
 OR p_expiry IS NULL OR p_expiry<=now_sec OR p_expiry>now_sec+20 THEN RAISE EXCEPTION '0217 proof denied' USING ERRCODE='42501'; END IF;
 msg:='GS-REFUND-STATUS-v1|'||b.deployment_id||'|'||b.project_id||'|'||b.branch_id||'|'||b.database_name||'|'||b.source_sha||'|'||b.hostname||'|'||b.backend_binding_sha256||'|'||coalesce(b.release_id::text,'-')||'|'||coalesce(b.test_offer_scope_id::text,'-')||'|'||b.mode||'|'||b.provider_account_id||'|'||b.merchant_account_id::text||'|'||b.lane||'|'||b.key_id||'|'||b.transport_review_sha256||'|'||b.role_review_sha256||'|'||b.allowlist_sha256||'|'||pg_current_xact_id()::text||'|'||pg_backend_pid()::text||'|'||p_session_sha||'|'||p_actor::text||'|'||p_order::text||'|'||p_refund::text||'|'||p_role||'|'||p_expiry::text;
 expected:=gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),b.key_material,'sha256');
 IF gramsetu_actor_crypto.digest(expected,'sha256')<>gramsetu_actor_crypto.digest(decode(p_mac,'hex'),'sha256') THEN RAISE EXCEPTION '0217 scope denied' USING ERRCODE='42501'; END IF;
 result:=gramsetu_refund_read_private.project_status(b,p_actor,p_order,p_refund,p_role);
 IF result IS NULL THEN RAISE EXCEPTION '0217 scope denied' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object('authorized',true,'provider','RAZORPAY','mode',b.mode,'accountId',b.provider_account_id,'userId',p_actor,'sessionSha256',p_session_sha,'orderId',p_order,'refundId',p_refund,'role',p_role,'status',result);
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA gramsetu_refund_read_private,gramsetu_refund_read_runtime FROM PUBLIC,anonymous,authenticated,gs_refund_status_read;
GRANT USAGE ON SCHEMA gramsetu_refund_read_runtime TO gs_refund_status_read;
GRANT EXECUTE ON FUNCTION gramsetu_refund_read_runtime.challenge(),gramsetu_refund_read_runtime.status(uuid,text,uuid,uuid,text,text,text,bigint,text) TO gs_refund_status_read;
COMMIT;
