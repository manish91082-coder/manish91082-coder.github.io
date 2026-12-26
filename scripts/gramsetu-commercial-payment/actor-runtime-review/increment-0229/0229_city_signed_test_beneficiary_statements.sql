-- 0229 detached signed TEST-only beneficiary statements. No payout, provider,
-- mutation, new money entitlement, invoice or generic ledger query.
BEGIN;
DO $pin$ DECLARE r record; BEGIN
 IF EXISTS(SELECT 1 FROM gramsetu_test_private.profiles) OR gramsetu_actor_private.reviewed_actor_wiring() OR gramsetu_ops_private.reviewed_wiring() OR gramsetu_actor_private.live_core_cutover_enabled() THEN RAISE EXCEPTION '0229 closed empty baseline required'; END IF;
 FOR r IN SELECT * FROM(VALUES
('gramsetu_test_private.profile_current(text)','c50d6644cd4564ce9289912b062271da62ee3aac8f836a912cf85f71603354d2','{postgres=X/postgres,gs_ops_proof_owner=X/postgres,gs_live_actor_proof_owner=X/postgres,gs_live_actor_wrapper_owner=X/postgres}'),
('gramsetu_test_private.actor_allowed(text,uuid)','f28d56e46465fd11f618c2214904e59a45892d465bee9e666c3f7ad9e1fd35e2','{postgres=X/postgres,gs_ops_proof_owner=X/postgres,gs_live_actor_proof_owner=X/postgres}'),
('gramsetu_test_private.payment_order_matches(text,uuid)','a920e40eba39e3bbd00357c76b66e4ed91ddcfafbec7c9f12c3bcc6f027e7c55','{postgres=X/postgres}'),
('marketplace.city_commercial_settlement_actor(uuid,text,uuid)','925813965bfe311330359c28b9d15871091b885f6258ab856a47deb95cccffbe','{postgres=X/postgres}'),
('marketplace.city_commercial_settlement_allocation_current(uuid)','c59edbc32c3d4d21b37cd947639b4fa6eabd1609cb31c7706d2b372c1e39e638','{postgres=X/postgres}')
 )x(sig,h,acl_) LOOP
 IF NOT EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid=to_regprocedure(r.sig) AND encode(sha256(convert_to(pg_get_functiondef(p.oid),'UTF8')),'hex')=r.h AND p.proacl::text IS NOT DISTINCT FROM r.acl_ AND pg_get_userbyid(p.proowner)='postgres') THEN RAISE EXCEPTION '0229 source drift %',r.sig;END IF;
 END LOOP;
END $pin$;
CREATE ROLE gs_test_commercial_statement_read NOLOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS;
CREATE SCHEMA gramsetu_statement_private;
CREATE SCHEMA gramsetu_statement_runtime;
REVOKE ALL ON SCHEMA gramsetu_statement_private,gramsetu_statement_runtime FROM PUBLIC,anonymous,authenticated;
CREATE TABLE gramsetu_statement_private.keys(
 profile_id uuid PRIMARY KEY REFERENCES gramsetu_test_private.profiles(id),
 key_material bytea NOT NULL CHECK(octet_length(key_material)=32)
);
ALTER TABLE gramsetu_statement_private.keys ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON gramsetu_statement_private.keys FROM PUBLIC,anonymous,authenticated,gs_test_commercial_statement_read;
CREATE TRIGGER statement_key_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON gramsetu_statement_private.keys FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();

CREATE OR REPLACE FUNCTION gramsetu_test_private.profile_current(p_lane text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE p gramsetu_test_private.profiles; t gramsetu_test_private.authority_keys; a gramsetu_test_private.authority_keys;
 m jsonb; lane jsonb; now_s bigint:=floor(extract(epoch FROM clock_timestamp())); h text; msg text;
BEGIN
 IF p_lane IS NULL OR p_lane NOT IN('gs_live_customer_rpc','gs_live_seller_rpc','gs_ops_applicant_rpc','gs_ops_verifier_rpc','gs_ops_activator_rpc','gs_ops_catalogue_seller_rpc','gs_ops_catalogue_producer_rpc','gs_ops_catalogue_verifier_rpc','gs_ops_catalogue_publish_rpc','gs_ops_source_receive_rpc','gs_ops_source_inspect_rpc','gs_ops_custody_dispatch_rpc','gs_ops_custody_receive_rpc','gs_ops_aftercare_buyer_rpc','gs_ops_aftercare_seller_rpc','gs_ops_aftercare_counter_rpc','gs_ops_aftercare_support_rpc','gs_ops_aftercare_assign_rpc','gs_ops_packet_issuer','gs_payment_buyer_preflight','gs_refund_status_read','gs_refund_status_discovery','gs_public_collection_rpc','gs_test_commercial_statement_read') OR current_database()!~'^gramsetu_stock_test_[a-f0-9]{12}$' OR current_setting('transaction_isolation',true) IS DISTINCT FROM 'read committed'
 OR gramsetu_actor_private.reviewed_actor_wiring() OR gramsetu_ops_private.reviewed_wiring() OR gramsetu_actor_private.live_core_cutover_enabled()
 OR EXISTS(SELECT 1 FROM marketplace.city_commercial_live_launch_releases WHERE mode='live') THEN RAISE EXCEPTION '0225 isolated TEST profile only' USING ERRCODE='42501';END IF;
 SELECT * INTO STRICT p FROM gramsetu_test_private.profiles
 WHERE manifest->>'database'=current_database() AND NOT EXISTS(SELECT 1 FROM gramsetu_test_private.profile_revocations v WHERE v.profile_id=id) FOR SHARE;
 IF EXISTS(SELECT 1 FROM gramsetu_test_private.profile_revocations v WHERE v.profile_id=p.id) THEN RAISE EXCEPTION '0225 profile revoked' USING ERRCODE='42501';END IF;
 m:=p.manifest;
 IF jsonb_typeof(m) IS DISTINCT FROM 'object' OR (SELECT count(*) FROM jsonb_object_keys(m))<>22
 OR EXISTS(SELECT 1 FROM jsonb_each(m) x WHERE x.value='null'::jsonb)
 OR NOT (m ?& ARRAY['mode','profile_id','project','branch','database','hostname','origin','auth_base','auth_issuer','auth_audience','source_sha','archive_sha256','deployment_id','backend_binding_sha256','offer_scope_id','pickup_slot_id','max_quantity','merchant_account_id','provider_account_id','valid_from','valid_until','lanes']) THEN RAISE EXCEPTION '0225 profile shape' USING ERRCODE='42501';END IF;
 -- Exact field count above is 22 fields (including lanes).
 IF m->>'mode' IS DISTINCT FROM 'test' OR m->>'profile_id' IS DISTINCT FROM p.id::text OR m->>'project'!~'^[a-z0-9-]{5,100}$' OR m->>'branch'!~'^br-[a-z0-9-]{6,100}$'
 OR m->>'hostname'!~'^ep-[a-z0-9-]+\.(c-[0-9]+\.)?[a-z0-9-]+\.aws\.neon\.tech$' OR m->>'hostname' LIKE '%-pooler%'
 OR m->>'origin'!~'^https://[a-zA-Z0-9.-]+$' OR m->>'source_sha'!~'^[a-f0-9]{40}$' OR m->>'archive_sha256'!~'^[a-f0-9]{64}$' OR m->>'backend_binding_sha256'!~'^[a-f0-9]{64}$'
 OR m->>'deployment_id'!~'^(dpl_[A-Za-z0-9]+|cfw_[a-f0-9]{36})$' OR m->>'offer_scope_id'!~'^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
 OR m->>'pickup_slot_id'!~'^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' OR m->>'merchant_account_id'!~'^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
 OR m->>'provider_account_id'!~'^acc_[A-Za-z0-9]{3,100}$' OR m->>'max_quantity' IS DISTINCT FROM '1'
 OR m->>'auth_issuer' IS DISTINCT FROM 'https://'||regexp_replace(m->>'hostname','^(ep-[a-z0-9-]+)\.','\1.neonauth.')
 OR m->>'auth_audience' IS DISTINCT FROM m->>'auth_issuer' OR m->>'auth_base' IS DISTINCT FROM (m->>'auth_issuer')||'/'||current_database()||'/auth'
 OR m->>'valid_from'!~'^[0-9]{10}$' OR m->>'valid_until'!~'^[0-9]{10}$'
 OR (m->>'valid_from')::bigint>now_s OR (m->>'valid_until')::bigint<=now_s OR (m->>'valid_until')::bigint-(m->>'valid_from')::bigint>86400
 OR jsonb_typeof(m->'lanes') IS DISTINCT FROM 'object' THEN RAISE EXCEPTION '0225 profile pin/expiry mismatch' USING ERRCODE='42501';END IF;
 h:=encode(sha256(convert_to(gramsetu_actor_private.canonical_arg(m),'UTF8')),'hex');
 IF h IS DISTINCT FROM p.manifest_sha256 THEN RAISE EXCEPTION '0225 manifest hash mismatch' USING ERRCODE='42501';END IF;
 SELECT * INTO STRICT t FROM gramsetu_test_private.authority_keys WHERE id=p.reviewer_key_id FOR SHARE;
 SELECT * INTO STRICT a FROM gramsetu_test_private.authority_keys WHERE id=p.approver_key_id FOR SHARE;
 IF t.authority_role<>'VERIFIER' OR a.authority_role<>'OPERATIONS_ADMIN' OR t.authority_user_id=a.authority_user_id OR t.key_material=a.key_material
 OR t.valid_from>to_timestamp((m->>'valid_from')::bigint) OR a.valid_from>to_timestamp((m->>'valid_from')::bigint)
 OR least(t.valid_until,a.valid_until)<to_timestamp((m->>'valid_until')::bigint)
 OR NOT gramsetu_test_private.synthetic_actor_current(t.authority_user_id) OR NOT gramsetu_test_private.synthetic_actor_current(a.authority_user_id)
 OR NOT gramsetu_ops_private.independent_reviewers_current(t.authority_user_id,a.authority_user_id,to_timestamp((m->>'valid_from')::bigint))
 THEN RAISE EXCEPTION '0225 independent authority denied' USING ERRCODE='42501';END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=t.authority_user_id AND platform_role='VERIFIER' AND revoked_at IS NULL AND granted_at<=to_timestamp((m->>'valid_from')::bigint) FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION '0225 reviewer role revoked' USING ERRCODE='42501';END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=a.authority_user_id AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL AND granted_at<=to_timestamp((m->>'valid_from')::bigint) FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION '0225 approver role revoked' USING ERRCODE='42501';END IF;
 msg:='GS-TEST-PROFILE-v1|'||h||'|'||t.id::text||'|'||a.id::text;
 IF encode(gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),t.key_material,'sha256'),'hex') IS DISTINCT FROM p.reviewer_mac
 OR encode(gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),a.key_material,'sha256'),'hex') IS DISTINCT FROM p.approver_mac THEN RAISE EXCEPTION '0225 signed profile denied' USING ERRCODE='42501';END IF;
 IF (SELECT count(*) FROM jsonb_each(m->'lanes')) NOT BETWEEN 1 AND 30
 OR (SELECT count(DISTINCT x.value->>'key_id') FROM jsonb_each(m->'lanes') x)<>(SELECT count(*) FROM jsonb_each(m->'lanes'))
 OR (SELECT count(DISTINCT x.value->>'key_sha256') FROM jsonb_each(m->'lanes') x)<>(SELECT count(*) FROM jsonb_each(m->'lanes'))
 THEN RAISE EXCEPTION '0225 duplicate/missing lane key pin denied' USING ERRCODE='42501';END IF;
 lane:=m->'lanes'->p_lane;
 IF jsonb_typeof(lane) IS DISTINCT FROM 'object' OR NOT (lane ?& ARRAY['key_id','transport_review_sha256','role_review_sha256','allowlist_sha256','key_sha256','actors'])
 OR EXISTS(SELECT 1 FROM jsonb_each(lane) x WHERE x.value='null'::jsonb)
 OR (SELECT count(*) FROM jsonb_object_keys(lane))<>6 OR lane->>'key_id'!~'^[A-Za-z0-9_-]{8,64}$'
 OR lane->>'transport_review_sha256'!~'^[a-f0-9]{64}$' OR lane->>'role_review_sha256'!~'^[a-f0-9]{64}$'
 OR lane->>'allowlist_sha256' IS DISTINCT FROM gramsetu_actor_private.effective_allowlist_sha(p_lane)
 OR lane->>'key_sha256'!~'^[a-f0-9]{64}$'
 OR EXISTS(SELECT 1 FROM pg_auth_members WHERE member=(SELECT oid FROM pg_roles WHERE rolname=p_lane))
 OR NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname=p_lane AND NOT(rolsuper OR rolbypassrls OR rolcreatedb OR rolcreaterole OR rolreplication OR rolinherit))
 OR has_database_privilege(p_lane,current_database(),'CREATE')
 OR EXISTS(SELECT 1 FROM pg_namespace n WHERE n.nspname NOT IN('pg_catalog','pg_toast','information_schema') AND n.nspname!~'^pg_(toast_)?temp_[0-9]+$' AND has_schema_privilege(p_lane,n.oid,'CREATE'))
 OR EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname NOT IN('pg_catalog','pg_toast','information_schema') AND n.nspname!~'^pg_(toast_)?temp_[0-9]+$' AND CASE WHEN c.relkind IN('r','p','v','m','f') THEN has_table_privilege(p_lane,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') OR has_any_column_privilege(p_lane,c.oid,'SELECT,INSERT,UPDATE,REFERENCES') WHEN c.relkind='S' THEN has_sequence_privilege(p_lane,c.oid,'USAGE,SELECT,UPDATE') ELSE false END)
 OR jsonb_typeof(lane->'actors') IS DISTINCT FROM 'array' OR jsonb_array_length(lane->'actors')>20
 THEN RAISE EXCEPTION '0225 exact lane pin denied' USING ERRCODE='42501';END IF;
 RETURN m||jsonb_build_object('profile_sha256',h);
END $fn$;

CREATE FUNCTION gramsetu_statement_private.binding() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE m jsonb; k bytea;
BEGIN
 IF session_user<>'gs_test_commercial_statement_read' OR gramsetu_payment_buyer_private.reviewed_wiring() OR gramsetu_refund_read_private.reviewed_wiring() OR gramsetu_refund_discovery_private.reviewed_wiring() THEN RAISE EXCEPTION '0229 isolated read lane required' USING ERRCODE='42501';END IF;
 m:=gramsetu_test_private.profile_current(session_user);
 IF NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_offer_scopes s JOIN marketplace.commercial_merchant_seller_scopes ms ON ms.id=s.merchant_scope_id JOIN marketplace.commercial_merchant_accounts ma ON ma.id=ms.merchant_account_id WHERE s.id::text=m->>'offer_scope_id' AND s.mode='test' AND ma.mode='test' AND ma.id::text=m->>'merchant_account_id' AND ma.provider_account_id=m->>'provider_account_id') THEN RAISE EXCEPTION '0229 exact offer/merchant denied' USING ERRCODE='42501';END IF;
 SELECT key_material INTO k FROM gramsetu_statement_private.keys WHERE profile_id=(m->>'profile_id')::uuid FOR SHARE;
 IF k IS NULL OR encode(sha256(k),'hex') IS DISTINCT FROM m->'lanes'->session_user->>'key_sha256' OR m->'lanes'->session_user->>'allowlist_sha256' IS DISTINCT FROM 'e745865e707ccc305ba9b946c7073a9338b6ae7000943753e771426b81998cf3'
 THEN RAISE EXCEPTION '0229 exact proof pin denied' USING ERRCODE='42501';END IF;
 RETURN m;
END $$;
CREATE FUNCTION gramsetu_statement_runtime.challenge() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE m jsonb:=gramsetu_statement_private.binding();l jsonb:=m->'lanes'->session_user;
BEGIN RETURN jsonb_build_object('test_profile_sha256',m->>'profile_sha256','lane',session_user,'key_id',l->>'key_id','transport_review_sha256',l->>'transport_review_sha256','role_review_sha256',l->>'role_review_sha256','allowlist_sha256',l->>'allowlist_sha256','xid',pg_current_xact_id()::text,'pid',pg_backend_pid());END $$;
-- Lock and check exact current organization member, not merely actor role label.
CREATE FUNCTION gramsetu_statement_private.member_current(p_actor uuid,p_org uuid,p_roles text[]) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 PERFORM 1 FROM marketplace.organisation_members m JOIN marketplace.organisations o ON o.id=m.organisation_id WHERE m.user_id=p_actor AND m.organisation_id=p_org AND m.membership_status='ACTIVE' AND m.member_role=ANY(p_roles) AND o.organisation_status IN('ACTIVE','VERIFIED','SUSPENDED') FOR SHARE OF m,o;
 RETURN FOUND;
END $$;
CREATE FUNCTION gramsetu_statement_private.project(m jsonb,k bytea,p_actor uuid,p_session text,p_role text,p_offset integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE rec record; a marketplace.city_commercial_settlement_allocations; b marketplace.city_commercial_settlement_batches; ct marketplace.city_commercial_settlement_contracts; j marketplace.commercial_capture_journal; refunded bigint; current_ boolean; confirmed boolean; label text; entry jsonb; result jsonb:='[]'::jsonb; wholesale jsonb:='[]'::jsonb; seen integer:=0; w_seen integer:=0; kind text; amt bigint; state text; scope uuid:=(m->>'offer_scope_id')::uuid;
BEGIN
 IF gramsetu_test_private.actor_allowed(session_user,p_actor) IS DISTINCT FROM true OR p_role NOT IN('SELLER','FRANCHISE','COUNTER','PRODUCER','FINANCE') THEN RAISE EXCEPTION '0229 actor scope denied' USING ERRCODE='42501';END IF;
 IF p_role='FINANCE' THEN
  PERFORM 1 FROM marketplace.platform_roles WHERE user_id=p_actor AND platform_role='FINANCE' AND revoked_at IS NULL FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION '0229 finance denied' USING ERRCODE='42501';END IF;
 END IF;
 FOR rec IN SELECT c.order_id, c.offer_scope_id, c.seller_organisation_id, c.amount_minor, c.customer_profile_id, s.sale_model, supply.producer_organisation_id, counter.organisation_id counter_org
 FROM marketplace.city_commercial_checkout_orders c
 JOIN marketplace.city_commercial_offer_scopes s ON s.id=c.offer_scope_id
 JOIN marketplace.city_commercial_origin_supply_links supply ON supply.id=s.origin_supply_link_id
 JOIN marketplace.organisation_members counter ON counter.id=s.counter_member_id
 JOIN marketplace.orders ord ON ord.id=c.order_id AND ord.seller_organisation_id=c.seller_organisation_id AND ord.customer_profile_id=c.customer_profile_id AND ord.currency='INR' AND ord.grand_total*100=c.amount_minor
 WHERE c.offer_scope_id=scope AND c.mode='test' AND c.pickup_slot_id::text=m->>'pickup_slot_id' AND c.quantity=1
 AND EXISTS(SELECT 1 FROM marketplace.commercial_payment_intents i JOIN marketplace.commercial_capture_journal cj0 ON cj0.payment_id=i.payment_id AND cj0.credit_account='ORDER_FUNDS_PENDING_ALLOCATION' WHERE i.order_id=c.order_id AND i.merchant_account_id::text=m->>'merchant_account_id')
 AND NOT EXISTS(SELECT 1 FROM marketplace.customer_profiles cp WHERE cp.id=c.customer_profile_id AND cp.user_id=p_actor)
 AND gramsetu_test_private.payment_order_matches(session_user,c.order_id) IS TRUE
 AND (p_role='SELLER' AND s.sale_model='INDEPENDENT_SELLER_ONLINE' AND gramsetu_statement_private.member_current(p_actor,c.seller_organisation_id,ARRAY['OWNER','ADMIN','SELLER_OPERATOR'])
 OR p_role='FRANCHISE' AND s.sale_model='FRANCHISE_RETAIL_OWNED' AND gramsetu_statement_private.member_current(p_actor,c.seller_organisation_id,ARRAY['OWNER','ADMIN','SELLER_OPERATOR']) AND EXISTS(SELECT 1 FROM marketplace.city_commercial_retail_offer_bindings r WHERE r.offer_scope_id=c.offer_scope_id AND r.seller_of_record_id=c.seller_organisation_id AND r.merchandise_beneficiary_id=c.seller_organisation_id)
 OR p_role='COUNTER' AND gramsetu_statement_private.member_current(p_actor,counter.organisation_id,ARRAY['OWNER','ADMIN','PARTNER_OPERATOR'])
 OR p_role='PRODUCER' AND gramsetu_statement_private.member_current(p_actor,supply.producer_organisation_id,ARRAY['OWNER','ADMIN','PRODUCER_OPERATOR'])
 OR p_role='FINANCE' AND EXISTS(SELECT 1 FROM marketplace.city_commercial_settlement_allocations sa JOIN marketplace.city_commercial_settlement_batches sb ON sb.id=sa.batch_id JOIN marketplace.city_commercial_settlement_contracts sc0 ON sc0.id=sa.contract_id WHERE sa.order_id=c.order_id AND sb.finance_actor=p_actor AND NOT EXISTS(SELECT 1 FROM marketplace.organisation_members rel WHERE rel.user_id=p_actor AND rel.membership_status='ACTIVE' AND rel.organisation_id IN(sc0.seller_org_id,sc0.counter_org_id,sc0.commission_org_id,sc0.merchant_service_org_id,sc0.merchant_receiving_org_id,sc0.tax_liability_org_id))) AND marketplace.city_commercial_settlement_actor(p_actor,'FINANCE',c.order_id) IS TRUE)
 ORDER BY ord.created_at DESC,c.order_id OFFSET p_offset LIMIT 21
 LOOP
  seen:=seen+1;IF seen=21 THEN EXIT; END IF;
  IF gramsetu_test_private.payment_order_matches(session_user,rec.order_id) IS DISTINCT FROM true THEN CONTINUE; END IF;
  -- Role-specific beneficiary only, no generic multi-org financial read.
  IF p_role='SELLER' THEN
   IF rec.sale_model<>'INDEPENDENT_SELLER_ONLINE' OR NOT gramsetu_statement_private.member_current(p_actor,rec.seller_organisation_id,ARRAY['OWNER','ADMIN','SELLER_OPERATOR']) THEN CONTINUE; END IF;kind:='SELLER_PAYABLE';
  ELSIF p_role='FRANCHISE' THEN
   IF rec.sale_model<>'FRANCHISE_RETAIL_OWNED' OR NOT gramsetu_statement_private.member_current(p_actor,rec.seller_organisation_id,ARRAY['OWNER','ADMIN','SELLER_OPERATOR'])
   OR NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_retail_offer_bindings r WHERE r.offer_scope_id=rec.offer_scope_id AND r.seller_of_record_id=rec.seller_organisation_id AND r.merchandise_beneficiary_id=rec.seller_organisation_id) THEN CONTINUE; END IF;kind:='FRANCHISE_SELLER_PAYABLE';
  ELSIF p_role='COUNTER' THEN
   IF NOT gramsetu_statement_private.member_current(p_actor,rec.counter_org,ARRAY['OWNER','ADMIN','PARTNER_OPERATOR']) THEN CONTINUE; END IF;kind:='COUNTER_PAYABLE';
  ELSIF p_role='PRODUCER' THEN
   -- 0148 provenance requires separate producer and seller legal organizations.
   IF NOT gramsetu_statement_private.member_current(p_actor,rec.producer_organisation_id,ARRAY['OWNER','ADMIN','PRODUCER_OPERATOR']) THEN CONTINUE; END IF;kind:='PRODUCER_NO_DIRECT_ALLOCATION';
  ELSE kind:='FINANCE_ASSIGNED_ORDER'; END IF;
  IF EXISTS(SELECT 1 FROM marketplace.customer_profiles cp WHERE cp.id=rec.customer_profile_id AND cp.user_id=p_actor) THEN CONTINUE; END IF;
  SELECT * INTO a FROM marketplace.city_commercial_settlement_allocations WHERE order_id=rec.order_id FOR SHARE;
  SELECT * INTO b FROM marketplace.city_commercial_settlement_batches WHERE id=a.batch_id FOR SHARE;
  SELECT * INTO ct FROM marketplace.city_commercial_settlement_contracts WHERE id=a.contract_id FOR SHARE;
  IF p_role='FINANCE' AND (a.order_id IS NULL OR b.finance_actor IS DISTINCT FROM p_actor OR ct.id IS NULL OR marketplace.city_commercial_settlement_actor(p_actor,'FINANCE',rec.order_id) IS DISTINCT FROM true OR EXISTS(SELECT 1 FROM marketplace.organisation_members rel WHERE rel.user_id=p_actor AND rel.membership_status='ACTIVE' AND rel.organisation_id IN(ct.seller_org_id,ct.counter_org_id,ct.commission_org_id,ct.merchant_service_org_id,ct.merchant_receiving_org_id,ct.tax_liability_org_id))) THEN CONTINUE; END IF;
  label:='GS-ST-'||upper(substr(encode(gramsetu_actor_crypto.hmac(convert_to('GS-TEST-STATEMENT-LABEL-v1|'||(m->>'profile_sha256')||'|'||p_actor::text||'|'||p_session||'|'||p_role||'|'||rec.order_id::text,'UTF8'),k,'sha256'),'hex'),1,12));
  amt:=NULL;current_:=false;
  IF kind='PRODUCER_NO_DIRECT_ALLOCATION' THEN state:='NO_DIRECT_PRODUCER_ALLOCATION';
  ELSIF a.order_id IS NULL THEN state:='AWAITING_ALLOCATION';
  ELSE
   SELECT * INTO j FROM marketplace.commercial_capture_journal WHERE payment_event_id=a.capture_event_id AND payment_id=a.payment_id FOR SHARE;
   SELECT coalesce(sum(amount_minor),0) INTO refunded FROM marketplace.commercial_refund_journal WHERE capture_event_id=a.capture_event_id;
   IF b.id IS NULL OR ct.id IS NULL OR j.payment_event_id IS NULL OR ct.offer_scope_id<>scope OR ct.seller_org_id<>rec.seller_organisation_id OR ct.counter_org_id<>rec.counter_org OR ct.merchant_account_id::text<>m->>'merchant_account_id' OR b.merchant_account_id<>ct.merchant_account_id OR j.merchant_account_id<>ct.merchant_account_id OR j.amount_minor<>a.captured_minor OR j.credit_account<>'ORDER_FUNDS_PENDING_ALLOCATION' OR j.currency<>'INR' OR a.captured_minor<>rec.amount_minor THEN CONTINUE; END IF;
   confirmed:=EXISTS(SELECT 1 FROM marketplace.city_commercial_settlement_confirmations x WHERE x.batch_id=b.id);
   current_:=confirmed AND refunded=a.refunded_minor AND marketplace.city_commercial_settlement_allocation_current(rec.order_id) IS TRUE;
   state:=CASE WHEN NOT confirmed THEN 'AWAITING_OPS_CONFIRMATION' WHEN current_ THEN 'REVIEWED_STATEMENT_MATCH' ELSE 'HISTORICAL_REVIEW_REQUIRED' END;
   -- Immutable historical allocation; not proof of payment to beneficiary.
   amt:=CASE kind WHEN 'SELLER_PAYABLE' THEN a.seller_payable_minor WHEN 'FRANCHISE_SELLER_PAYABLE' THEN a.seller_payable_minor WHEN 'COUNTER_PAYABLE' THEN a.counter_payable_minor ELSE a.captured_minor-a.refunded_minor-a.provider_fee_minor-a.provider_fee_tax_minor END;
  END IF;
  entry:=jsonb_build_object('label',label,'kind',kind,'state',state,'amountMinor',amt,'currency','INR','reviewCurrent',current_,'paidBySystem',false);
  IF p_role='FINANCE' THEN
   entry:=entry||jsonb_build_object('capturedMinor',a.captured_minor,'refundedMinor',a.refunded_minor,'providerFeeMinor',a.provider_fee_minor,'providerFeeTaxMinor',a.provider_fee_tax_minor,'sellerPayableMinor',a.seller_payable_minor,'counterPayableMinor',a.counter_payable_minor,'commissionPayableMinor',a.commission_payable_minor,'merchantServicePayableMinor',a.merchant_service_payable_minor,'taxLiabilityMinor',a.tax_liability_minor);
  END IF;
  result:=result||jsonb_build_array(entry);
 END LOOP;
 -- Separate already-paid wholesale evidence, never aggregate with retail
 -- liabilities. Supplier and franchise only; no provenance-based producer pay.
 IF p_offset=0 AND p_role IN('SELLER','FRANCHISE') THEN
  FOR rec IN SELECT p.id,p.seller_organisation_id,p.franchise_organisation_id,p.paid_minor,p.currency,p.accepted_quantity,p.unit_minor,p.revoked_at,p.payment_reconciled_at,p.evidence_verified_at,t.converted_at
  FROM marketplace.city_commercial_wholesale_purchase_evidence p JOIN marketplace.city_commercial_wholesale_title_conversions t ON t.purchase_id=p.id AND t.source_lot_id=p.source_lot_id AND t.quantity=p.accepted_quantity
  JOIN marketplace.inventory_lots src ON src.id=t.source_lot_id AND src.organisation_id=p.seller_organisation_id
  JOIN marketplace.inventory_lots dst ON dst.id=t.destination_lot_id AND dst.organisation_id=p.franchise_organisation_id AND dst.product_sku_id=src.product_sku_id
  WHERE p.mode='test' AND p.currency='INR' AND p.paid_minor=p.unit_minor*p.accepted_quantity AND p.payment_reconciled_at<=p.evidence_verified_at AND p.evidence_verified_at<=t.converted_at
  AND (p_role='SELLER' AND p.source_offer_scope_id=scope AND gramsetu_statement_private.member_current(p_actor,p.seller_organisation_id,ARRAY['OWNER','ADMIN','SELLER_OPERATOR'])
       OR p_role='FRANCHISE' AND EXISTS(SELECT 1 FROM marketplace.city_commercial_retail_offer_bindings r JOIN marketplace.commercial_merchant_seller_scopes ms ON ms.id=p.franchise_merchant_scope_id WHERE r.offer_scope_id=scope AND r.title_purchase_id=p.id AND r.title_lot_id=t.destination_lot_id AND r.seller_of_record_id=p.franchise_organisation_id AND ms.merchant_account_id::text=m->>'merchant_account_id') AND gramsetu_statement_private.member_current(p_actor,p.franchise_organisation_id,ARRAY['OWNER','ADMIN','SELLER_OPERATOR']))
  ORDER BY t.converted_at DESC,p.id LIMIT 21
  LOOP
   w_seen:=w_seen+1;IF w_seen=21 THEN EXIT;END IF;
   label:='GS-WH-'||upper(substr(encode(gramsetu_actor_crypto.hmac(convert_to('GS-TEST-WHOLESALE-LABEL-v1|'||(m->>'profile_sha256')||'|'||p_actor::text||'|'||p_session||'|'||p_role||'|'||rec.id::text,'UTF8'),k,'sha256'),'hex'),1,12));
   wholesale:=wholesale||jsonb_build_array(jsonb_build_object('label',label,'kind',CASE p_role WHEN 'SELLER' THEN 'SUPPLIER_PAID_EVIDENCE' ELSE 'FRANCHISE_PURCHASE_EVIDENCE' END,'state',CASE WHEN rec.revoked_at IS NULL THEN 'RECORDED_PAID_TITLE' ELSE 'HISTORICAL_EVIDENCE_REVOKED' END,'amountMinor',rec.paid_minor,'currency','INR','paidBySystem',false));
  END LOOP;
 END IF;
 RETURN jsonb_build_object('testOnly',true,'scope','PICKUP_AND_EXACT_WHOLESALE','rows',result,'nextOffset',CASE WHEN seen=21 AND p_offset+20<=1000 THEN p_offset+20 ELSE NULL END,'wholesale',wholesale,'wholesaleTruncated',w_seen=21,'payoutsEnabled',false);
END $$;
CREATE FUNCTION gramsetu_statement_runtime.list_statements(p_actor uuid,p_session text,p_role text,p_offset integer,p_expiry bigint,p_mac text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE m jsonb:=gramsetu_statement_private.binding();l jsonb:=m->'lanes'->session_user;k bytea;now_s bigint:=floor(extract(epoch FROM clock_timestamp()));msg text;expected bytea;result jsonb;
BEGIN
 IF p_actor IS NULL OR coalesce(p_session,'')!~'^[a-f0-9]{64}$' OR coalesce(p_mac,'')!~'^[a-f0-9]{64}$' OR p_role IS NULL OR p_role NOT IN('SELLER','FRANCHISE','COUNTER','PRODUCER','FINANCE') OR p_offset IS NULL OR p_offset NOT BETWEEN 0 AND 1000 OR p_offset%20<>0 OR p_expiry IS NULL OR p_expiry<=now_s OR p_expiry>now_s+20 THEN RAISE EXCEPTION '0229 statement proof denied' USING ERRCODE='42501';END IF;
 SELECT key_material INTO STRICT k FROM gramsetu_statement_private.keys WHERE profile_id=(m->>'profile_id')::uuid FOR SHARE;
 msg:='GS-TEST-STATEMENT-v1|'||(m->>'profile_sha256')||'|'||session_user||'|'||(l->>'key_id')||'|'||(l->>'transport_review_sha256')||'|'||(l->>'role_review_sha256')||'|'||(l->>'allowlist_sha256')||'|'||pg_current_xact_id()::text||'|'||pg_backend_pid()::text||'|'||p_session||'|'||p_actor::text||'|'||p_role||'|'||p_offset::text||'|'||p_expiry::text;
 expected:=gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),k,'sha256');
 IF gramsetu_actor_crypto.digest(expected,'sha256')<>gramsetu_actor_crypto.digest(decode(p_mac,'hex'),'sha256') THEN RAISE EXCEPTION '0229 statement scope denied' USING ERRCODE='42501';END IF;
 result:=gramsetu_statement_private.project(m,k,p_actor,p_session,p_role,p_offset);
 RETURN jsonb_build_object('authorized',true,'userId',p_actor,'sessionSha256',p_session,'role',p_role,'offset',p_offset,'result',result);
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA gramsetu_statement_private,gramsetu_statement_runtime FROM PUBLIC,anonymous,authenticated,gs_test_commercial_statement_read;
GRANT USAGE ON SCHEMA gramsetu_statement_runtime TO gs_test_commercial_statement_read;
GRANT EXECUTE ON FUNCTION gramsetu_statement_runtime.challenge(),gramsetu_statement_runtime.list_statements(uuid,text,text,integer,bigint,text) TO gs_test_commercial_statement_read;
COMMIT;
