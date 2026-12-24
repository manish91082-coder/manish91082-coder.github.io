-- 0242 signed TEST training assessment only; no official qualification or role activation.
-- Fixed validated 16-scenario bank: training-content-v1.mjs SHA256 42c5ffd97779d206403512c3dd36b80419e95fbe4f3dfefb0918968ab965fe87; practice engine SHA1346ed0e030dbac3cd7e66c6f4b6d88cffac1ebf49a7eba4a35d27b83e2b85b0.
BEGIN;
DO $pin$ DECLARE r record;BEGIN
 IF EXISTS(SELECT 1 FROM gramsetu_test_private.profiles) OR gramsetu_actor_private.reviewed_actor_wiring() OR gramsetu_ops_private.reviewed_wiring() OR gramsetu_actor_private.live_core_cutover_enabled() THEN RAISE EXCEPTION '0242 closed baseline required';END IF;
 FOR r IN SELECT * FROM(VALUES
 ('gramsetu_test_private.profile_current(text)','919f69d50b37e79330708995235f3c4691d3724bda0fe76563dbe366a2fb6e91','{postgres=X/postgres,gs_ops_proof_owner=X/postgres,gs_live_actor_proof_owner=X/postgres,gs_live_actor_wrapper_owner=X/postgres,gs_test_ops_grant_issuer_owner=X/postgres}'),
 ('marketplace.lock_city_commercial_actor_activation_current(uuid)','fdbcc9f9db66e595a3081dd5900f4c0806bc599d5b9e7095b34cba9be53cde65','{postgres=X/postgres}'),
 ('marketplace.lock_city_commercial_delivery_admission_current(uuid)','aeef45b33c097e97ab3a3ef4d1744ede3dde3a5e1ac22c8287c3db3968b3902f','{postgres=X/postgres}'),
 ('marketplace.city_commercial_delivery_coverage_is_reviewed(uuid)','82a7e68a3eae6ad47eff3ddc9e5834ba2ed805b43918d85268a1d55b245a161f','{postgres=X/postgres}')
 )x(sig,h,acl_) LOOP IF NOT EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid=to_regprocedure(r.sig) AND encode(sha256(convert_to(pg_get_functiondef(p.oid),'UTF8')),'hex')=r.h AND p.proacl::text IS NOT DISTINCT FROM r.acl_ AND pg_get_userbyid(p.proowner)='postgres') THEN RAISE EXCEPTION '0242 source drift %',r.sig;END IF;END LOOP;
END $pin$;
CREATE ROLE gs_test_training_assessment NOLOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS;
CREATE SCHEMA gramsetu_training_private;CREATE SCHEMA gramsetu_training_runtime;
REVOKE ALL ON SCHEMA gramsetu_training_private,gramsetu_training_runtime FROM PUBLIC,anonymous,authenticated;
CREATE TABLE gramsetu_training_private.keys(profile_id uuid PRIMARY KEY REFERENCES gramsetu_test_private.profiles(id),key_material bytea NOT NULL CHECK(octet_length(key_material)=32));
CREATE TABLE gramsetu_training_private.assignments(id uuid PRIMARY KEY,profile_id uuid NOT NULL REFERENCES gramsetu_test_private.profiles(id),actor_id uuid NOT NULL REFERENCES neon_auth."user"(id),role text NOT NULL CHECK(role IN('PARTNER','FRANCHISE')),delivery_admission_id uuid REFERENCES marketplace.city_commercial_delivery_admissions(id),delivery_coverage_id uuid REFERENCES marketplace.city_commercial_delivery_coverage_reviews(id),franchise_activation_id uuid REFERENCES marketplace.city_commercial_actor_activations(id),reviewer_id uuid NOT NULL REFERENCES neon_auth."user"(id),approver_id uuid NOT NULL REFERENCES neon_auth."user"(id),evidence_sha256 text NOT NULL CHECK(evidence_sha256~'^[a-f0-9]{64}$'),valid_from timestamptz NOT NULL CHECK(isfinite(valid_from)),valid_until timestamptz NOT NULL CHECK(isfinite(valid_until)),CHECK(valid_until>valid_from),CHECK(actor_id<>reviewer_id AND actor_id<>approver_id AND reviewer_id<>approver_id),CHECK((role='PARTNER' AND delivery_admission_id IS NOT NULL AND delivery_coverage_id IS NOT NULL AND franchise_activation_id IS NULL) OR (role='FRANCHISE' AND delivery_admission_id IS NULL AND delivery_coverage_id IS NULL AND franchise_activation_id IS NOT NULL)),UNIQUE(profile_id,actor_id,role));
CREATE TABLE gramsetu_training_private.revocations(assignment_id uuid PRIMARY KEY REFERENCES gramsetu_training_private.assignments(id),revoked_at timestamptz NOT NULL DEFAULT clock_timestamp());
CREATE TABLE gramsetu_training_private.receipts(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),assignment_id uuid NOT NULL REFERENCES gramsetu_training_private.assignments(id),profile_id uuid NOT NULL REFERENCES gramsetu_test_private.profiles(id),actor_id uuid NOT NULL REFERENCES neon_auth."user"(id),role text NOT NULL CHECK(role IN('PARTNER','FRANCHISE')),version text NOT NULL CHECK(version='GS_ROLE_PRACTICE_HI_V1_DRAFT'),request_id uuid NOT NULL,answer_sha256 text NOT NULL CHECK(answer_sha256~'^[a-f0-9]{64}$'),score integer NOT NULL CHECK(score BETWEEN 0 AND 8),critical_missed integer NOT NULL CHECK(critical_missed BETWEEN 0 AND 8 AND critical_missed<=8-score),completed_at timestamptz NOT NULL DEFAULT clock_timestamp(),UNIQUE(profile_id,actor_id,role,request_id));
DO $$DECLARE n text;BEGIN FOREACH n IN ARRAY ARRAY['keys','assignments','revocations','receipts'] LOOP EXECUTE format('ALTER TABLE gramsetu_training_private.%I ENABLE ROW LEVEL SECURITY',n);EXECUTE format('REVOKE ALL ON gramsetu_training_private.%I FROM PUBLIC,anonymous,authenticated,gs_test_training_assessment',n);EXECUTE format('CREATE TRIGGER training_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON gramsetu_training_private.%I FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite()',n);END LOOP;END $$;
CREATE FUNCTION gramsetu_training_private.lock_revocation() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$BEGIN PERFORM 1 FROM gramsetu_training_private.assignments WHERE id=NEW.assignment_id FOR UPDATE;IF NOT FOUND THEN RAISE EXCEPTION '0242 missing assignment';END IF;RETURN NEW;END $$;
CREATE TRIGGER training_revocation_lock BEFORE INSERT ON gramsetu_training_private.revocations FOR EACH ROW EXECUTE FUNCTION gramsetu_training_private.lock_revocation();
CREATE OR REPLACE FUNCTION gramsetu_test_private.profile_current(p_lane text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE p gramsetu_test_private.profiles; t gramsetu_test_private.authority_keys; a gramsetu_test_private.authority_keys;
 m jsonb; lane jsonb; now_s bigint:=floor(extract(epoch FROM clock_timestamp())); h text; msg text;
BEGIN
 IF p_lane IS NULL OR p_lane NOT IN('gs_live_customer_rpc','gs_live_seller_rpc','gs_ops_applicant_rpc','gs_ops_verifier_rpc','gs_ops_activator_rpc','gs_ops_catalogue_seller_rpc','gs_ops_catalogue_producer_rpc','gs_ops_catalogue_verifier_rpc','gs_ops_catalogue_publish_rpc','gs_ops_source_receive_rpc','gs_ops_source_inspect_rpc','gs_ops_custody_dispatch_rpc','gs_ops_custody_receive_rpc','gs_ops_aftercare_buyer_rpc','gs_ops_aftercare_seller_rpc','gs_ops_aftercare_counter_rpc','gs_ops_aftercare_support_rpc','gs_ops_aftercare_assign_rpc','gs_ops_packet_issuer','gs_payment_buyer_preflight','gs_refund_status_read','gs_refund_status_discovery','gs_public_collection_rpc','gs_test_commercial_statement_read','gs_test_ops_grant_issuer','gs_test_commercial_offer_preview','gs_test_saved_address_read','gs_test_commercial_ops_health','gs_test_wishlist','gs_test_commercial_ops_work_read','gs_test_media_review','gs_test_ops_audit_read','gs_test_training_assessment') OR current_database()!~'^gramsetu_stock_test_[a-f0-9]{12}$' OR current_setting('transaction_isolation',true) IS DISTINCT FROM 'read committed'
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
END $function$;

CREATE FUNCTION gramsetu_training_private.binding() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $$DECLARE m jsonb;k bytea;BEGIN IF session_user<>'gs_test_training_assessment' THEN RAISE EXCEPTION '0242 lane denied' USING ERRCODE='42501';END IF;m:=gramsetu_test_private.profile_current(session_user);SELECT key_material INTO k FROM gramsetu_training_private.keys WHERE profile_id=(m->>'profile_id')::uuid FOR SHARE;IF k IS NULL OR encode(sha256(k),'hex') IS DISTINCT FROM m->'lanes'->session_user->>'key_sha256' OR m->'lanes'->session_user->>'allowlist_sha256' IS DISTINCT FROM '042166167a3e926a494410183dedc21374819eb9362b09caefaae8bf9c9057a9' THEN RAISE EXCEPTION '0242 key denied' USING ERRCODE='42501';END IF;RETURN m;END $$;
CREATE FUNCTION gramsetu_training_runtime.challenge() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $$DECLARE m jsonb:=gramsetu_training_private.binding();l jsonb:=m->'lanes'->session_user;BEGIN RETURN jsonb_build_object('test_profile_sha256',m->>'profile_sha256','lane',session_user,'key_id',l->>'key_id','transport_review_sha256',l->>'transport_review_sha256','role_review_sha256',l->>'role_review_sha256','allowlist_sha256',l->>'allowlist_sha256','xid',pg_current_xact_id()::text,'pid',pg_backend_pid());END $$;
CREATE FUNCTION gramsetu_training_private.receipt(r gramsetu_training_private.receipts,k bytea) RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$SELECT jsonb_build_object('label','GS-TRN-'||upper(substr(encode(gramsetu_actor_crypto.hmac(convert_to('GS-TEST-TRAINING-RECEIPT-v1|'||r.profile_id::text||'|'||r.actor_id::text||'|'||r.id::text,'UTF8'),k,'sha256'),'hex'),1,12)),'total',8,'score',r.score,'criticalMissed',r.critical_missed,'outcome',CASE WHEN r.score>=7 AND r.critical_missed=0 THEN 'PRACTICE_THRESHOLD_MET' ELSE 'PRACTICE_AGAIN' END,'official',false,'authorizesWork',false)$$;
CREATE FUNCTION gramsetu_training_runtime.assess(p_actor uuid,p_session text,p_role text,p_action text,p_offset integer,p_version text,p_answers integer[],p_request uuid,p_expiry bigint,p_mac text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE m jsonb:=gramsetu_training_private.binding();l jsonb:=m->'lanes'->session_user;k bytea;now_s bigint:=floor(extract(epoch FROM clock_timestamp()));msg text;expected bytea;pid uuid:=(m->>'profile_id')::uuid;a gramsetu_training_private.assignments;q record;org uuid;rr gramsetu_training_private.receipts;score_ integer:=0;missed_ integer:=0;answers_ integer[];critical_ boolean[];answer_sha text;i integer;rows_ jsonb:='[]'::jsonb;submitted_ jsonb:=NULL;count_ integer:=0;next_ integer:=NULL;
BEGIN
 IF p_actor IS NULL OR coalesce(p_session,'')!~'^[a-f0-9]{64}$' OR coalesce(p_mac,'')!~'^[a-f0-9]{64}$' OR p_role IS NULL OR p_role NOT IN('PARTNER','FRANCHISE') OR p_action IS NULL OR p_action NOT IN('LIST','SUBMIT') OR p_expiry IS NULL OR p_expiry<=now_s OR p_expiry>now_s+20 OR p_offset IS NULL OR p_offset NOT BETWEEN 0 AND 1000 OR p_offset%20<>0 OR (p_action='LIST' AND (p_version IS NOT NULL OR p_answers IS NOT NULL OR p_request IS NOT NULL)) OR (p_action='SUBMIT' AND (p_offset<>0 OR p_version IS DISTINCT FROM 'GS_ROLE_PRACTICE_HI_V1_DRAFT' OR p_request IS NULL OR p_answers IS NULL OR array_ndims(p_answers) IS DISTINCT FROM 1 OR array_lower(p_answers,1) IS DISTINCT FROM 1 OR cardinality(p_answers)<>8 OR EXISTS(SELECT 1 FROM unnest(p_answers) x WHERE x IS NULL OR x NOT BETWEEN 0 AND 2))) THEN RAISE EXCEPTION '0242 proof denied' USING ERRCODE='42501';END IF;
 SELECT key_material INTO STRICT k FROM gramsetu_training_private.keys WHERE profile_id=pid FOR SHARE;
 msg:='GS-TEST-TRAINING-v1|'||(m->>'profile_sha256')||'|'||session_user||'|'||(l->>'key_id')||'|'||(l->>'transport_review_sha256')||'|'||(l->>'role_review_sha256')||'|'||(l->>'allowlist_sha256')||'|'||pg_current_xact_id()::text||'|'||pg_backend_pid()::text||'|'||p_session||'|'||p_actor::text||'|'||p_role||'|'||p_action||'|'||p_offset::text||'|'||coalesce(p_version,'-')||'|'||coalesce(array_to_string(p_answers,','),'-')||'|'||coalesce(p_request::text,'-')||'|'||p_expiry::text;
 expected:=gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),k,'sha256');IF gramsetu_actor_crypto.digest(expected,'sha256')<>gramsetu_actor_crypto.digest(decode(p_mac,'hex'),'sha256') OR gramsetu_test_private.actor_allowed(session_user,p_actor) IS DISTINCT FROM true THEN RAISE EXCEPTION '0242 actor proof denied' USING ERRCODE='42501';END IF;
 -- Serialize attempts and revocation using exact assignment; no generic role mutation.
 SELECT * INTO a FROM gramsetu_training_private.assignments WHERE profile_id=pid AND actor_id=p_actor AND role=p_role AND valid_from<=clock_timestamp() AND valid_until>clock_timestamp() FOR UPDATE;
 IF NOT FOUND OR EXISTS(SELECT 1 FROM gramsetu_training_private.revocations WHERE assignment_id=a.id) OR gramsetu_test_private.synthetic_actor_current(a.reviewer_id) IS DISTINCT FROM true OR gramsetu_test_private.synthetic_actor_current(a.approver_id) IS DISTINCT FROM true THEN RAISE EXCEPTION '0242 assignment denied' USING ERRCODE='42501';END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=a.reviewer_id AND platform_role='VERIFIER' AND revoked_at IS NULL AND granted_at<=a.valid_from FOR SHARE;IF NOT FOUND THEN RAISE EXCEPTION '0242 reviewer denied' USING ERRCODE='42501';END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=a.approver_id AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL AND granted_at<=a.valid_from FOR SHARE;IF NOT FOUND THEN RAISE EXCEPTION '0242 approver denied' USING ERRCODE='42501';END IF;
 SELECT sc.pincode,pa.pickup_location_id,pa.pickup_partner_id,li.organisation_id seller_id,su.producer_organisation_id producer_id,cm.organisation_id counter_org INTO q FROM marketplace.city_commercial_offer_scopes sc JOIN marketplace.seller_listings li ON li.id=sc.listing_id JOIN marketplace.city_commercial_origin_supply_links su ON su.id=sc.origin_supply_link_id JOIN marketplace.commercial_merchant_seller_scopes ms ON ms.id=sc.merchant_scope_id AND ms.seller_organisation_id=li.organisation_id JOIN marketplace.commercial_merchant_accounts ma ON ma.id=ms.merchant_account_id JOIN marketplace.partner_pickup_site_approvals pa ON pa.id=sc.pickup_approval_id JOIN marketplace.assisted_pickup_slots sl ON sl.pickup_location_id=pa.pickup_location_id JOIN marketplace.organisation_members cm ON cm.id=sc.counter_member_id WHERE sc.id::text=m->>'offer_scope_id' AND sc.mode='test' AND ma.mode='test' AND ma.id::text=m->>'merchant_account_id' AND ma.provider_account_id=m->>'provider_account_id' AND sl.id::text=m->>'pickup_slot_id' FOR SHARE OF sc,li,su,ms,ma,pa,sl,cm;
 IF NOT FOUND THEN RAISE EXCEPTION '0242 exact scope denied' USING ERRCODE='42501';END IF;
 IF p_role='FRANCHISE' THEN
  SELECT ac.organisation_id INTO org FROM marketplace.city_commercial_actor_activations ac WHERE ac.id=a.franchise_activation_id AND ac.role='FRANCHISE' AND ac.actor_user_id=p_actor AND ac.inventory_location_id=q.pickup_location_id AND ac.partner_profile_id=q.pickup_partner_id AND ac.organisation_id=q.counter_org FOR SHARE;
  IF org IS NULL OR marketplace.lock_city_commercial_actor_activation_current(a.franchise_activation_id) IS DISTINCT FROM true THEN RAISE EXCEPTION '0242 franchise denied' USING ERRCODE='42501';END IF;
 ELSE
  SELECT d.organisation_id INTO org FROM marketplace.city_commercial_delivery_admissions d JOIN marketplace.city_commercial_delivery_coverage_reviews cr ON cr.admission_id=d.id JOIN marketplace.city_commercial_delivery_coverage_approvals ca ON ca.review_id=cr.id WHERE d.id=a.delivery_admission_id AND d.actor_user_id=p_actor AND cr.id=a.delivery_coverage_id AND cr.pincode=q.pincode AND marketplace.city_commercial_delivery_coverage_is_reviewed(ca.service_area_id) IS TRUE FOR SHARE OF d,cr,ca;
  IF org IS NULL OR marketplace.lock_city_commercial_delivery_admission_current(a.delivery_admission_id) IS DISTINCT FROM true THEN RAISE EXCEPTION '0242 delivery role denied' USING ERRCODE='42501';END IF;
 END IF;
 IF EXISTS(SELECT 1 FROM marketplace.organisation_members om WHERE om.organisation_id IN(org,q.seller_id,q.producer_id,q.counter_org) AND om.user_id IN(a.reviewer_id,a.approver_id) AND om.membership_status='ACTIVE') THEN RAISE EXCEPTION '0242 role review independence denied' USING ERRCODE='42501';END IF;
 IF p_action='SUBMIT' THEN
  answer_sha:=encode(sha256(convert_to(p_version||'|'||p_role||'|'||array_to_string(p_answers,','),'UTF8')),'hex');
  SELECT * INTO rr FROM gramsetu_training_private.receipts WHERE profile_id=pid AND actor_id=p_actor AND role=p_role AND request_id=p_request FOR SHARE;
  IF FOUND THEN IF rr.assignment_id<>a.id OR rr.answer_sha256 IS DISTINCT FROM answer_sha OR rr.version<>p_version THEN RAISE EXCEPTION '0242 conflicting replay' USING ERRCODE='22023';END IF;
  ELSE
   IF (SELECT count(*) FROM gramsetu_training_private.receipts WHERE assignment_id=a.id)>=100 THEN RAISE EXCEPTION '0242 attempt limit' USING ERRCODE='42501';END IF;
   IF p_role='PARTNER' THEN answers_:=ARRAY[1,0,2,1,0,2,1,0];critical_:=ARRAY[false,true,true,true,true,true,true,true];ELSE answers_:=ARRAY[2,0,1,2,0,1,2,0];critical_:=ARRAY[false,true,true,false,true,true,true,true];END IF;
   FOR i IN 1..8 LOOP IF p_answers[i]=answers_[i] THEN score_:=score_+1;ELSIF critical_[i] THEN missed_:=missed_+1;END IF;END LOOP;
   INSERT INTO gramsetu_training_private.receipts(assignment_id,profile_id,actor_id,role,version,request_id,answer_sha256,score,critical_missed) VALUES(a.id,pid,p_actor,p_role,p_version,p_request,answer_sha,score_,missed_) RETURNING * INTO rr;
  END IF;submitted_:=gramsetu_training_private.receipt(rr,k);
 END IF;
 FOR rr IN SELECT * FROM gramsetu_training_private.receipts WHERE assignment_id=a.id AND profile_id=pid AND actor_id=p_actor AND role=p_role ORDER BY completed_at DESC,id OFFSET p_offset LIMIT 21 FOR SHARE LOOP count_:=count_+1;IF count_>20 THEN IF p_offset<1000 THEN next_:=p_offset+20;END IF;EXIT;END IF;rows_:=rows_||jsonb_build_array(gramsetu_training_private.receipt(rr,k));END LOOP;
 IF p_expiry<=floor(extract(epoch FROM clock_timestamp())) OR a.valid_until<=clock_timestamp() OR (m->>'valid_until')::bigint<=floor(extract(epoch FROM clock_timestamp())) THEN RAISE EXCEPTION '0242 elapsed authority' USING ERRCODE='42501';END IF;
 RETURN jsonb_build_object('authorized',true,'userId',p_actor,'sessionSha256',p_session,'role',p_role,'action',p_action,'offset',p_offset,'requestId',p_request,'result',jsonb_build_object('testOnly',true,'role',p_role,'version','GS_ROLE_PRACTICE_HI_V1_DRAFT','rows',rows_,'nextOffset',next_,'submitted',submitted_,'official',false,'authorizesWork',false));
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA gramsetu_training_private,gramsetu_training_runtime FROM PUBLIC,anonymous,authenticated,gs_test_training_assessment;
GRANT USAGE ON SCHEMA gramsetu_training_runtime TO gs_test_training_assessment;
GRANT EXECUTE ON FUNCTION gramsetu_training_runtime.challenge(),gramsetu_training_runtime.assess(uuid,text,text,text,integer,text,integer[],uuid,bigint,text) TO gs_test_training_assessment;
COMMIT;
