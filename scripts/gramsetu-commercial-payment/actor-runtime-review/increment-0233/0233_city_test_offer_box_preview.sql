-- 0233 TEST-only reviewed offer/box cart preview. No order, price override,
-- reservation, payment, seller charge, ledger, actual campaign or live grant.
BEGIN;
DO $pin$ DECLARE r record; BEGIN
 IF EXISTS(SELECT 1 FROM gramsetu_test_private.profiles) OR gramsetu_actor_private.reviewed_actor_wiring() OR gramsetu_ops_private.reviewed_wiring() OR gramsetu_actor_private.live_core_cutover_enabled() THEN RAISE EXCEPTION '0233 closed empty baseline required';END IF;
 FOR r IN SELECT * FROM(VALUES
('gramsetu_test_private.profile_current(text)','ddc5250247ff0e2bf546c6ad51672bfec6466dd339f6ac032f31f223567e8319','{postgres=X/postgres,gs_ops_proof_owner=X/postgres,gs_live_actor_proof_owner=X/postgres,gs_live_actor_wrapper_owner=X/postgres,gs_test_ops_grant_issuer_owner=X/postgres}'),
('marketplace.city_commercial_pickup_quote(uuid,uuid,integer)','530ed0a8379f31bfaa2c72f5724dfa3b348924fc1e8ccd78ee1ea974706d59da','{postgres=X/postgres}'),
('marketplace.lock_city_commercial_buyer_current(uuid)','4cfbbd52b3f2c33e0934d6052bebc3cf65f135c16b996df99e5369a92f87084f','{postgres=X/postgres}'),
('marketplace.city_commercial_offer_scope_is_current(uuid,boolean)','757d4e5598b870358e9d0ee2525caccd42ff6c02d35dd1177dc422a410c23cd3','{postgres=X/postgres}')
 )x(sig,h,acl_) LOOP
 IF NOT EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid=to_regprocedure(r.sig) AND encode(sha256(convert_to(pg_get_functiondef(p.oid),'UTF8')),'hex')=r.h AND p.proacl::text IS NOT DISTINCT FROM r.acl_ AND pg_get_userbyid(p.proowner)='postgres') THEN RAISE EXCEPTION '0233 source drift %',r.sig;END IF;
 END LOOP;
END $pin$;
CREATE ROLE gs_test_commercial_offer_preview NOLOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS;
CREATE SCHEMA gramsetu_offer_preview_private;
CREATE SCHEMA gramsetu_offer_preview_runtime;
REVOKE ALL ON SCHEMA gramsetu_offer_preview_private,gramsetu_offer_preview_runtime FROM PUBLIC,anonymous,authenticated;
CREATE TABLE gramsetu_offer_preview_private.keys(profile_id uuid PRIMARY KEY REFERENCES gramsetu_test_private.profiles(id),key_material bytea NOT NULL CHECK(octet_length(key_material)=32));
CREATE TABLE gramsetu_offer_preview_private.campaigns(
 id uuid PRIMARY KEY, scope_id uuid NOT NULL REFERENCES marketplace.city_commercial_offer_scopes(id), slot_id uuid NOT NULL REFERENCES marketplace.assisted_pickup_slots(id),
 title text NOT NULL CHECK(length(btrim(title)) BETWEEN 1 AND 120), category text NOT NULL CHECK(category IN('FESTIVAL','WEEKEND','MONTHLY_CLEARANCE','YEARLY_CLEARANCE','LOCAL')),
 revision bigint NOT NULL CHECK(revision>0),terms_sha256 text NOT NULL CHECK(terms_sha256~'^[a-f0-9]{64}$'),unit_minor bigint NOT NULL CHECK(unit_minor>0),tax_minor bigint NOT NULL CHECK(tax_minor>=0),pickup_minor bigint NOT NULL CHECK(pickup_minor>=0),
 discount_minor bigint NOT NULL CHECK(discount_minor>0),gramsetu_minor bigint NOT NULL CHECK(gramsetu_minor>=0), seller_minor bigint NOT NULL CHECK(seller_minor>=0),
 approval_evidence_sha256 text NOT NULL CHECK(approval_evidence_sha256~'^[a-f0-9]{64}$'),finance_actor uuid NOT NULL REFERENCES neon_auth."user"(id),ops_actor uuid NOT NULL REFERENCES neon_auth."user"(id),
 reviewed_at timestamptz NOT NULL CHECK(isfinite(reviewed_at)),starts_at timestamptz NOT NULL CHECK(isfinite(starts_at)),ends_at timestamptz NOT NULL CHECK(isfinite(ends_at)),
 CHECK(finance_actor<>ops_actor AND reviewed_at<=starts_at AND ends_at>starts_at AND gramsetu_minor+seller_minor=discount_minor AND discount_minor<=unit_minor AND unit_minor+tax_minor+pickup_minor-discount_minor>=100)
);
CREATE TABLE gramsetu_offer_preview_private.seller_consent(
 campaign_id uuid PRIMARY KEY REFERENCES gramsetu_offer_preview_private.campaigns(id), member_id uuid NOT NULL REFERENCES marketplace.organisation_members(id),
 exact_terms_sha256 text NOT NULL CHECK(exact_terms_sha256~'^[a-f0-9]{64}$'),evidence_sha256 text NOT NULL CHECK(evidence_sha256~'^[a-f0-9]{64}$'),
 approved_at timestamptz NOT NULL CHECK(isfinite(approved_at)),valid_until timestamptz NOT NULL CHECK(isfinite(valid_until)),CHECK(valid_until>approved_at)
);
CREATE TABLE gramsetu_offer_preview_private.boxes(
 id uuid PRIMARY KEY,anchor_scope_id uuid NOT NULL REFERENCES marketplace.city_commercial_offer_scopes(id),slot_id uuid NOT NULL REFERENCES marketplace.assisted_pickup_slots(id),
 title text NOT NULL CHECK(length(btrim(title)) BETWEEN 1 AND 120),category text NOT NULL CHECK(category IN('BUDGET','LOCAL','EARLY')),
 components jsonb NOT NULL CHECK(jsonb_typeof(components)='array' AND jsonb_array_length(components) BETWEEN 2 AND 5),
 evidence_sha256 text NOT NULL CHECK(evidence_sha256~'^[a-f0-9]{64}$'),reviewer_id uuid NOT NULL REFERENCES neon_auth."user"(id),ops_actor uuid NOT NULL REFERENCES neon_auth."user"(id),
 reviewed_at timestamptz NOT NULL CHECK(isfinite(reviewed_at)),starts_at timestamptz NOT NULL CHECK(isfinite(starts_at)),ends_at timestamptz NOT NULL CHECK(isfinite(ends_at)),
 CHECK(reviewer_id<>ops_actor AND reviewed_at<=starts_at AND ends_at>starts_at)
);
CREATE TABLE gramsetu_offer_preview_private.revocations(
 kind text NOT NULL CHECK(kind IN('CAMPAIGN','SELLER_CONSENT','BOX')),item_id uuid NOT NULL,revoked_at timestamptz NOT NULL DEFAULT clock_timestamp(),PRIMARY KEY(kind,item_id)
);
DO $$ DECLARE n text;BEGIN FOREACH n IN ARRAY ARRAY['keys','campaigns','seller_consent','boxes','revocations'] LOOP
 EXECUTE format('ALTER TABLE gramsetu_offer_preview_private.%I ENABLE ROW LEVEL SECURITY',n);
 EXECUTE format('REVOKE ALL ON gramsetu_offer_preview_private.%I FROM PUBLIC,anonymous,authenticated,gs_test_commercial_offer_preview',n);
 EXECUTE format('CREATE TRIGGER offer_preview_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON gramsetu_offer_preview_private.%I FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite()',n);
 END LOOP;END $$;
CREATE FUNCTION gramsetu_offer_preview_private.lock_revocation() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF NEW.kind='BOX' THEN PERFORM 1 FROM gramsetu_offer_preview_private.boxes WHERE id=NEW.item_id FOR UPDATE;
 ELSE PERFORM 1 FROM gramsetu_offer_preview_private.campaigns WHERE id=NEW.item_id FOR UPDATE;END IF;
 IF NOT FOUND THEN RAISE EXCEPTION '0233 exact reviewed item required';END IF;RETURN NEW;
END $$;
CREATE TRIGGER offer_preview_revocation_lock BEFORE INSERT ON gramsetu_offer_preview_private.revocations FOR EACH ROW EXECUTE FUNCTION gramsetu_offer_preview_private.lock_revocation();

CREATE OR REPLACE FUNCTION gramsetu_test_private.profile_current(p_lane text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE p gramsetu_test_private.profiles; t gramsetu_test_private.authority_keys; a gramsetu_test_private.authority_keys;
 m jsonb; lane jsonb; now_s bigint:=floor(extract(epoch FROM clock_timestamp())); h text; msg text;
BEGIN
 IF p_lane IS NULL OR p_lane NOT IN('gs_live_customer_rpc','gs_live_seller_rpc','gs_ops_applicant_rpc','gs_ops_verifier_rpc','gs_ops_activator_rpc','gs_ops_catalogue_seller_rpc','gs_ops_catalogue_producer_rpc','gs_ops_catalogue_verifier_rpc','gs_ops_catalogue_publish_rpc','gs_ops_source_receive_rpc','gs_ops_source_inspect_rpc','gs_ops_custody_dispatch_rpc','gs_ops_custody_receive_rpc','gs_ops_aftercare_buyer_rpc','gs_ops_aftercare_seller_rpc','gs_ops_aftercare_counter_rpc','gs_ops_aftercare_support_rpc','gs_ops_aftercare_assign_rpc','gs_ops_packet_issuer','gs_payment_buyer_preflight','gs_refund_status_read','gs_refund_status_discovery','gs_public_collection_rpc','gs_test_commercial_statement_read','gs_test_ops_grant_issuer','gs_test_commercial_offer_preview') OR current_database()!~'^gramsetu_stock_test_[a-f0-9]{12}$' OR current_setting('transaction_isolation',true) IS DISTINCT FROM 'read committed'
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
END $function$
;

CREATE FUNCTION gramsetu_offer_preview_private.binding() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE m jsonb; k bytea;
BEGIN
 IF session_user<>'gs_test_commercial_offer_preview' OR gramsetu_payment_buyer_private.reviewed_wiring() OR gramsetu_refund_read_private.reviewed_wiring() OR gramsetu_refund_discovery_private.reviewed_wiring() THEN RAISE EXCEPTION '0233 isolated lane required' USING ERRCODE='42501';END IF;
 m:=gramsetu_test_private.profile_current(session_user);
 SELECT key_material INTO k FROM gramsetu_offer_preview_private.keys WHERE profile_id=(m->>'profile_id')::uuid FOR SHARE;
 IF k IS NULL OR encode(sha256(k),'hex') IS DISTINCT FROM m->'lanes'->session_user->>'key_sha256' OR m->'lanes'->session_user->>'allowlist_sha256' IS DISTINCT FROM 'ccd00021699839ac7c32a1ad22b3a70b7cd792ca774b5b102f0a90576f1daf41'
 THEN RAISE EXCEPTION '0233 proof pin denied' USING ERRCODE='42501';END IF; RETURN m;
END $$;
CREATE FUNCTION gramsetu_offer_preview_runtime.challenge() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE m jsonb:=gramsetu_offer_preview_private.binding();l jsonb:=m->'lanes'->session_user;
BEGIN RETURN jsonb_build_object('test_profile_sha256',m->>'profile_sha256','lane',session_user,'key_id',l->>'key_id','transport_review_sha256',l->>'transport_review_sha256','role_review_sha256',l->>'role_review_sha256','allowlist_sha256',l->>'allowlist_sha256','xid',pg_current_xact_id()::text,'pid',pg_backend_pid());END $$;
-- No seller contribution without exact immutable consent for these terms.
CREATE FUNCTION gramsetu_offer_preview_private.campaign_terms(c gramsetu_offer_preview_private.campaigns) RETURNS text LANGUAGE sql STABLE SET TimeZone='UTC' SET search_path=pg_catalog,pg_temp AS $$
 SELECT encode(sha256(convert_to(to_jsonb(c)::text,'UTF8')),'hex')
$$;
CREATE FUNCTION gramsetu_offer_preview_private.reviewers_current(p_review uuid,p_role text,p_ops uuid,p_at timestamptz,p_scope uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,marketplace,pg_temp AS $$
BEGIN
 IF p_review=p_ops OR p_role NOT IN('VERIFIER','FINANCE') OR gramsetu_test_private.synthetic_actor_current(p_review) IS DISTINCT FROM true OR gramsetu_test_private.synthetic_actor_current(p_ops) IS DISTINCT FROM true THEN RETURN false;END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=p_review AND platform_role=p_role AND revoked_at IS NULL AND granted_at<=p_at FOR SHARE;
 IF NOT FOUND THEN RETURN false;END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=p_ops AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL AND granted_at<=p_at FOR SHARE;
 IF NOT FOUND THEN RETURN false;END IF;
 RETURN NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_offer_scopes s JOIN marketplace.seller_listings l ON l.id=s.listing_id JOIN marketplace.city_commercial_origin_supply_links supply ON supply.id=s.origin_supply_link_id JOIN marketplace.organisation_members cm ON cm.id=s.counter_member_id JOIN marketplace.organisation_members m ON m.organisation_id IN(l.organisation_id,supply.producer_organisation_id,cm.organisation_id) WHERE s.id=p_scope AND m.user_id IN(p_review,p_ops) AND m.membership_status='ACTIVE');
END $$;
CREATE FUNCTION gramsetu_offer_preview_private.public_quote(q jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
 SELECT jsonb_build_object('productName',q->>'product_name','quantity',q->'quantity','unitMinor',q->'unit_price_minor','taxMinor',q->'tax_minor','pickupMinor',q->'pickup_fee_minor','totalMinor',q->'total_minor','currency','INR')
$$;
CREATE FUNCTION gramsetu_offer_preview_private.scope_quote(m jsonb,p_scope uuid,p_slot uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE q jsonb;s marketplace.city_commercial_offer_scopes;anchor marketplace.city_commercial_offer_scopes;
BEGIN
 SELECT * INTO s FROM marketplace.city_commercial_offer_scopes WHERE id=p_scope FOR SHARE;
 SELECT * INTO anchor FROM marketplace.city_commercial_offer_scopes WHERE id=(m->>'offer_scope_id')::uuid FOR SHARE;
 IF s.id IS NULL OR anchor.id IS NULL OR s.mode<>'test' OR anchor.mode<>'test' OR s.pincode<>anchor.pincode OR p_slot::text IS DISTINCT FROM m->>'pickup_slot_id'
 OR NOT EXISTS(SELECT 1 FROM marketplace.commercial_merchant_seller_scopes ms JOIN marketplace.commercial_merchant_accounts ma ON ma.id=ms.merchant_account_id WHERE ms.id=s.merchant_scope_id AND ma.mode='test' AND ma.id::text=m->>'merchant_account_id' AND ma.provider_account_id=m->>'provider_account_id')
 OR NOT EXISTS(SELECT 1 FROM marketplace.partner_pickup_site_approvals a JOIN marketplace.partner_pickup_site_approvals b ON b.pickup_location_id=a.pickup_location_id WHERE a.id=s.pickup_approval_id AND b.id=anchor.pickup_approval_id) THEN RETURN NULL;END IF;
 q:=marketplace.city_commercial_pickup_quote(p_scope,p_slot,1);
 IF q IS NULL OR q->>'mode' IS DISTINCT FROM 'test' OR q->>'currency' IS DISTINCT FROM 'INR' OR q->>'quantity' IS DISTINCT FROM '1' THEN RETURN NULL;END IF;
 RETURN q;
END $$;
CREATE FUNCTION gramsetu_offer_preview_private.options(m jsonb,k bytea,p_actor uuid,p_session text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE a uuid:=(m->>'offer_scope_id')::uuid; sl uuid:=(m->>'pickup_slot_id')::uuid;c gramsetu_offer_preview_private.campaigns; box gramsetu_offer_preview_private.boxes; consent gramsetu_offer_preview_private.seller_consent;
 q jsonb; cq jsonb; comp jsonb; row_ jsonb; components jsonb; raw_components jsonb; options jsonb:='[]'::jsonb; sku_seen text[]; scope_seen text[]; h text; token text; base bigint; valid_ boolean; total bigint; buyer uuid; remaining integer;
BEGIN
 IF gramsetu_test_private.actor_allowed(session_user,p_actor) IS DISTINCT FROM true THEN RAISE EXCEPTION '0233 TEST actor denied' USING ERRCODE='42501';END IF;
 SELECT id INTO buyer FROM marketplace.customer_profiles WHERE user_id=p_actor FOR SHARE;
 IF buyer IS NULL OR marketplace.lock_city_commercial_buyer_current(buyer) IS DISTINCT FROM true THEN RAISE EXCEPTION '0233 buyer terms required' USING ERRCODE='42501';END IF;
 q:=gramsetu_offer_preview_private.scope_quote(m,a,sl);
 IF q IS NULL THEN RETURN jsonb_build_object('testOnly',true,'base',NULL,'offers',options,'selected',NULL,'checkoutAllowed',false);END IF;
 IF EXISTS(SELECT 1 FROM marketplace.organisation_members om WHERE om.user_id=p_actor AND om.organisation_id=(q->>'seller_id')::uuid AND om.membership_status='ACTIVE') THEN RAISE EXCEPTION '0233 buyer/seller separation' USING ERRCODE='42501';END IF;
 FOR c IN SELECT * FROM gramsetu_offer_preview_private.campaigns WHERE scope_id=a AND slot_id=sl AND starts_at<=clock_timestamp() AND ends_at>clock_timestamp() ORDER BY ends_at,id LIMIT 12 FOR SHARE
 LOOP
  IF jsonb_array_length(options)>=3 THEN EXIT;END IF;
  IF EXISTS(SELECT 1 FROM gramsetu_offer_preview_private.revocations r WHERE r.kind='CAMPAIGN' AND r.item_id=c.id)
  OR (c.revision,c.terms_sha256,c.unit_minor,c.tax_minor,c.pickup_minor) IS DISTINCT FROM ((q->>'revision')::bigint,q->>'terms_sha256',(q->>'unit_price_minor')::bigint,(q->>'tax_minor')::bigint,(q->>'pickup_fee_minor')::bigint)
  OR gramsetu_offer_preview_private.reviewers_current(c.finance_actor,'FINANCE',c.ops_actor,c.reviewed_at,c.scope_id) IS DISTINCT FROM true THEN CONTINUE;END IF;
  IF c.seller_minor>0 THEN
   SELECT * INTO consent FROM gramsetu_offer_preview_private.seller_consent WHERE campaign_id=c.id FOR SHARE;
   IF NOT FOUND OR consent.exact_terms_sha256 IS DISTINCT FROM gramsetu_offer_preview_private.campaign_terms(c) OR consent.approved_at>clock_timestamp() OR consent.valid_until<=clock_timestamp()
   OR EXISTS(SELECT 1 FROM gramsetu_offer_preview_private.revocations r WHERE r.kind='SELLER_CONSENT' AND r.item_id=c.id) THEN CONTINUE;END IF;
   PERFORM 1 FROM marketplace.organisation_members om WHERE om.id=consent.member_id AND om.organisation_id=(q->>'seller_id')::uuid AND om.membership_status='ACTIVE' AND om.member_role IN('OWNER','ADMIN') AND gramsetu_test_private.synthetic_actor_current(om.user_id) IS TRUE FOR SHARE;
   IF NOT FOUND THEN CONTINUE;END IF;
  END IF;
  base:=(q->>'total_minor')::bigint;
  h:=encode(gramsetu_actor_crypto.hmac(convert_to('GS-TEST-CART-HANDLE-v1|'||(m->>'profile_sha256')||'|'||p_actor::text||'|'||p_session||'|CAMPAIGN|'||c.id::text,'UTF8'),k,'sha256'),'hex');
  token:=encode(gramsetu_actor_crypto.hmac(convert_to('GS-TEST-CART-QUOTE-v1|'||h||'|'||q::text||'|'||gramsetu_offer_preview_private.campaign_terms(c)||'|'||coalesce(CASE WHEN c.seller_minor>0 THEN consent.exact_terms_sha256 END,'-'),'UTF8'),k,'sha256'),'hex');
  options:=options||jsonb_build_array(jsonb_build_object('handle',h,'quoteHash',token,'kind','OFFER','category',c.category,'title',c.title,'components',jsonb_build_array(gramsetu_offer_preview_private.public_quote(q)),'baseMinor',base,'discountMinor',c.discount_minor,'gramsetuMinor',c.gramsetu_minor,'sellerMinor',c.seller_minor,'previewMinor',base-c.discount_minor,'currency','INR','checkoutAllowed',false,'state','PREVIEW_ONLY'));
 END LOOP;
 SELECT marketplace.pickup_public_remaining(slot) INTO remaining FROM marketplace.assisted_pickup_slots slot WHERE slot.id=sl;
 FOR box IN SELECT * FROM gramsetu_offer_preview_private.boxes WHERE anchor_scope_id=a AND slot_id=sl AND starts_at<=clock_timestamp() AND ends_at>clock_timestamp() ORDER BY category,id LIMIT 9 FOR SHARE
 LOOP
  IF (SELECT count(*) FROM jsonb_array_elements(options) e WHERE e->>'kind'='BOX')>=3 THEN EXIT;END IF;
  IF EXISTS(SELECT 1 FROM gramsetu_offer_preview_private.revocations r WHERE r.kind='BOX' AND r.item_id=box.id) OR remaining IS NULL OR remaining<jsonb_array_length(box.components) THEN CONTINUE;END IF;
  components:='[]'::jsonb;raw_components:='[]'::jsonb;sku_seen:='{}';scope_seen:='{}';valid_:=true;total:=0;
  FOR comp IN SELECT value FROM jsonb_array_elements(box.components) LOOP
   IF jsonb_typeof(comp) IS DISTINCT FROM 'object' OR (SELECT count(*) FROM jsonb_object_keys(comp))<>6 OR NOT(comp ?& ARRAY['scopeId','revision','termsSha256','unitMinor','taxMinor','pickupMinor'])
   OR coalesce(comp->>'scopeId','')!~'^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' OR comp->>'scopeId'=ANY(scope_seen) THEN valid_:=false;EXIT;END IF;
   cq:=gramsetu_offer_preview_private.scope_quote(m,(comp->>'scopeId')::uuid,sl);
   IF cq IS NULL OR cq->>'sku_id'=ANY(sku_seen) OR gramsetu_offer_preview_private.reviewers_current(box.reviewer_id,'VERIFIER',box.ops_actor,box.reviewed_at,(comp->>'scopeId')::uuid) IS DISTINCT FROM true
   OR (comp->>'revision',comp->>'termsSha256',comp->>'unitMinor',comp->>'taxMinor',comp->>'pickupMinor') IS DISTINCT FROM (cq->>'revision',cq->>'terms_sha256',cq->>'unit_price_minor',cq->>'tax_minor',cq->>'pickup_fee_minor')
   OR EXISTS(SELECT 1 FROM marketplace.organisation_members om WHERE om.user_id=p_actor AND om.organisation_id=(cq->>'seller_id')::uuid AND om.membership_status='ACTIVE') THEN valid_:=false;EXIT;END IF;
   scope_seen:=array_append(scope_seen,comp->>'scopeId');sku_seen:=array_append(sku_seen,cq->>'sku_id');components:=components||jsonb_build_array(gramsetu_offer_preview_private.public_quote(cq));raw_components:=raw_components||jsonb_build_array(cq);total:=total+(cq->>'total_minor')::bigint;
  END LOOP;
  IF NOT valid_ OR NOT(a::text=ANY(scope_seen)) THEN CONTINUE;END IF;
  h:=encode(gramsetu_actor_crypto.hmac(convert_to('GS-TEST-CART-HANDLE-v1|'||(m->>'profile_sha256')||'|'||p_actor::text||'|'||p_session||'|BOX|'||box.id::text,'UTF8'),k,'sha256'),'hex');
  token:=encode(gramsetu_actor_crypto.hmac(convert_to('GS-TEST-CART-QUOTE-v1|'||h||'|'||raw_components::text||'|'||box.evidence_sha256||'|'||box.components::text,'UTF8'),k,'sha256'),'hex');
  options:=options||jsonb_build_array(jsonb_build_object('handle',h,'quoteHash',token,'kind','BOX','category',box.category,'title',box.title,'components',components,'baseMinor',total,'discountMinor',0,'gramsetuMinor',0,'sellerMinor',0,'previewMinor',total,'currency','INR','checkoutAllowed',false,'state','PREVIEW_ONLY'));
 END LOOP;
 RETURN jsonb_build_object('testOnly',true,'base',gramsetu_offer_preview_private.public_quote(q),'offers',options,'selected',NULL,'checkoutAllowed',false);
END $$;
CREATE FUNCTION gramsetu_offer_preview_runtime.review_cart(p_actor uuid,p_session text,p_action text,p_handle text,p_quote_hash text,p_expiry bigint,p_mac text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE m jsonb:=gramsetu_offer_preview_private.binding();l jsonb:=m->'lanes'->session_user;k bytea;now_s bigint:=floor(extract(epoch FROM clock_timestamp()));msg text;expected bytea; result jsonb; chosen jsonb;
BEGIN
 IF p_actor IS NULL OR coalesce(p_session,'')!~'^[a-f0-9]{64}$' OR coalesce(p_mac,'')!~'^[a-f0-9]{64}$' OR p_action IS NULL OR p_action NOT IN('LIST','APPLY') OR p_action='LIST' AND (p_handle IS NOT NULL OR p_quote_hash IS NOT NULL) OR p_action='APPLY' AND (coalesce(p_handle,'')!~'^[a-f0-9]{64}$' OR coalesce(p_quote_hash,'')!~'^[a-f0-9]{64}$') OR p_expiry IS NULL OR p_expiry<=now_s OR p_expiry>now_s+20 THEN RAISE EXCEPTION '0233 proof denied' USING ERRCODE='42501';END IF;
 SELECT key_material INTO STRICT k FROM gramsetu_offer_preview_private.keys WHERE profile_id=(m->>'profile_id')::uuid FOR SHARE;
 msg:='GS-TEST-CART-PREVIEW-v1|'||(m->>'profile_sha256')||'|'||session_user||'|'||(l->>'key_id')||'|'||(l->>'transport_review_sha256')||'|'||(l->>'role_review_sha256')||'|'||(l->>'allowlist_sha256')||'|'||pg_current_xact_id()::text||'|'||pg_backend_pid()::text||'|'||p_session||'|'||p_actor::text||'|'||p_action||'|'||coalesce(p_handle,'-')||'|'||coalesce(p_quote_hash,'-')||'|'||p_expiry::text;
 expected:=gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),k,'sha256');
 IF gramsetu_actor_crypto.digest(expected,'sha256')<>gramsetu_actor_crypto.digest(decode(p_mac,'hex'),'sha256') THEN RAISE EXCEPTION '0233 proof scope denied' USING ERRCODE='42501';END IF;
 result:=gramsetu_offer_preview_private.options(m,k,p_actor,p_session);
 IF p_action='APPLY' THEN
  SELECT x INTO chosen FROM jsonb_array_elements(result->'offers') x WHERE x->>'handle'=p_handle AND x->>'quoteHash'=p_quote_hash;
  IF chosen IS NULL THEN RAISE EXCEPTION '0233 preview changed' USING ERRCODE='42501';END IF;
  result:=jsonb_set(result,'{selected}',chosen);
 END IF;
 RETURN jsonb_build_object('authorized',true,'userId',p_actor,'sessionSha256',p_session,'action',p_action,'result',result);
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA gramsetu_offer_preview_private,gramsetu_offer_preview_runtime FROM PUBLIC,anonymous,authenticated,gs_test_commercial_offer_preview;
GRANT USAGE ON SCHEMA gramsetu_offer_preview_runtime TO gs_test_commercial_offer_preview;
GRANT EXECUTE ON FUNCTION gramsetu_offer_preview_runtime.challenge(),gramsetu_offer_preview_runtime.review_cart(uuid,text,text,text,text,bigint,text) TO gs_test_commercial_offer_preview;
COMMIT;
