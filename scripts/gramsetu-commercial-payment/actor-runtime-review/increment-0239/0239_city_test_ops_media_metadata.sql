-- 0239 only assigned signed TEST Ops metadata of exact canonical publication. No legacy image library.
BEGIN;
DO $pin$ DECLARE r record;BEGIN
 IF EXISTS(SELECT 1 FROM gramsetu_test_private.profiles) OR gramsetu_actor_private.reviewed_actor_wiring() OR gramsetu_ops_private.reviewed_wiring() OR gramsetu_actor_private.live_core_cutover_enabled() THEN RAISE EXCEPTION '0239 closed baseline required';END IF;
 FOR r IN SELECT * FROM(VALUES
 ('gramsetu_test_private.profile_current(text)','e44ef47e416421a791d04d2c0d378ef251bdbf3003f932563c6dfe5f6a50d06a','{postgres=X/postgres,gs_ops_proof_owner=X/postgres,gs_live_actor_proof_owner=X/postgres,gs_live_actor_wrapper_owner=X/postgres,gs_test_ops_grant_issuer_owner=X/postgres}'),
 ('marketplace.lock_city_commercial_catalogue_evidence(uuid,uuid)','1e3de45e63f8f18580999bd0364f63dd5fa3002e6ff3881c7140649542c8a160','{postgres=X/postgres}'),
 ('gramsetu_catalogue_evidence_runtime.authorize_review_artifacts(uuid,uuid,uuid)','647e3288949c22d2e92e90a23073bd4123bc658259f970031788569c93b12172','{postgres=X/postgres,gramsetu_commercial_catalogue_evidence_runtime=X/postgres}')
 )x(sig,h,acl_) LOOP
 IF NOT EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid=to_regprocedure(r.sig) AND encode(sha256(convert_to(pg_get_functiondef(p.oid),'UTF8')),'hex')=r.h AND p.proacl::text IS NOT DISTINCT FROM r.acl_ AND pg_get_userbyid(p.proowner)='postgres') THEN RAISE EXCEPTION '0239 source drift %',r.sig;END IF;END LOOP;
END $pin$;
CREATE ROLE gs_test_media_review NOLOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS;
CREATE SCHEMA gramsetu_media_review_private;CREATE SCHEMA gramsetu_media_review_runtime;
REVOKE ALL ON SCHEMA gramsetu_media_review_private,gramsetu_media_review_runtime FROM PUBLIC,anonymous,authenticated;
CREATE TABLE gramsetu_media_review_private.keys(profile_id uuid PRIMARY KEY REFERENCES gramsetu_test_private.profiles(id),key_material bytea NOT NULL CHECK(octet_length(key_material)=32));
ALTER TABLE gramsetu_media_review_private.keys ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON gramsetu_media_review_private.keys FROM PUBLIC,anonymous,authenticated,gs_test_media_review;
CREATE TRIGGER media_review_key_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON gramsetu_media_review_private.keys FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();
CREATE OR REPLACE FUNCTION gramsetu_test_private.profile_current(p_lane text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE p gramsetu_test_private.profiles; t gramsetu_test_private.authority_keys; a gramsetu_test_private.authority_keys;
 m jsonb; lane jsonb; now_s bigint:=floor(extract(epoch FROM clock_timestamp())); h text; msg text;
BEGIN
 IF p_lane IS NULL OR p_lane NOT IN('gs_live_customer_rpc','gs_live_seller_rpc','gs_ops_applicant_rpc','gs_ops_verifier_rpc','gs_ops_activator_rpc','gs_ops_catalogue_seller_rpc','gs_ops_catalogue_producer_rpc','gs_ops_catalogue_verifier_rpc','gs_ops_catalogue_publish_rpc','gs_ops_source_receive_rpc','gs_ops_source_inspect_rpc','gs_ops_custody_dispatch_rpc','gs_ops_custody_receive_rpc','gs_ops_aftercare_buyer_rpc','gs_ops_aftercare_seller_rpc','gs_ops_aftercare_counter_rpc','gs_ops_aftercare_support_rpc','gs_ops_aftercare_assign_rpc','gs_ops_packet_issuer','gs_payment_buyer_preflight','gs_refund_status_read','gs_refund_status_discovery','gs_public_collection_rpc','gs_test_commercial_statement_read','gs_test_ops_grant_issuer','gs_test_commercial_offer_preview','gs_test_saved_address_read','gs_test_commercial_ops_health','gs_test_wishlist','gs_test_commercial_ops_work_read','gs_test_media_review') OR current_database()!~'^gramsetu_stock_test_[a-f0-9]{12}$' OR current_setting('transaction_isolation',true) IS DISTINCT FROM 'read committed'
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

CREATE FUNCTION gramsetu_media_review_private.binding() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE m jsonb;k bytea;BEGIN IF session_user<>'gs_test_media_review' THEN RAISE EXCEPTION '0239 lane denied' USING ERRCODE='42501';END IF;
 m:=gramsetu_test_private.profile_current(session_user);SELECT key_material INTO k FROM gramsetu_media_review_private.keys WHERE profile_id=(m->>'profile_id')::uuid FOR SHARE;
 IF k IS NULL OR encode(sha256(k),'hex') IS DISTINCT FROM m->'lanes'->session_user->>'key_sha256' OR m->'lanes'->session_user->>'allowlist_sha256' IS DISTINCT FROM '490cefe96448ec74fb989cf4e4070efc15961b4feb1b0aeaca8916a8aa9bd4da' THEN RAISE EXCEPTION '0239 key denied' USING ERRCODE='42501';END IF;RETURN m;END $$;
CREATE FUNCTION gramsetu_media_review_runtime.challenge() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE m jsonb:=gramsetu_media_review_private.binding();l jsonb:=m->'lanes'->session_user;BEGIN RETURN jsonb_build_object('test_profile_sha256',m->>'profile_sha256','lane',session_user,'key_id',l->>'key_id','transport_review_sha256',l->>'transport_review_sha256','role_review_sha256',l->>'role_review_sha256','allowlist_sha256',l->>'allowlist_sha256','xid',pg_current_xact_id()::text,'pid',pg_backend_pid());END $$;
CREATE FUNCTION gramsetu_media_review_runtime.list_metadata(p_actor uuid,p_session text,p_expiry bigint,p_mac text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE m jsonb:=gramsetu_media_review_private.binding();l jsonb:=m->'lanes'->session_user;k bytea;now_s bigint:=floor(extract(epoch FROM clock_timestamp()));msg text;expected bytea;pid uuid:=(m->>'profile_id')::uuid;offer_ uuid:=(m->>'offer_scope_id')::uuid;slot_ uuid:=(m->>'pickup_slot_id')::uuid;merchant_ uuid:=(m->>'merchant_account_id')::uuid;assignment_ gramsetu_ops_health_private.assignments;q record;media_ marketplace.product_media;rows_ jsonb:='[]'::jsonb;registered_ boolean:=false;current_ boolean:=false;n integer;
BEGIN
 IF p_actor IS NULL OR coalesce(p_session,'')!~'^[a-f0-9]{64}$' OR coalesce(p_mac,'')!~'^[a-f0-9]{64}$' OR p_expiry IS NULL OR p_expiry<=now_s OR p_expiry>now_s+20 THEN RAISE EXCEPTION '0239 proof denied' USING ERRCODE='42501';END IF;
 SELECT key_material INTO STRICT k FROM gramsetu_media_review_private.keys WHERE profile_id=pid FOR SHARE;
 msg:='GS-TEST-MEDIA-METADATA-v1|'||(m->>'profile_sha256')||'|'||session_user||'|'||(l->>'key_id')||'|'||(l->>'transport_review_sha256')||'|'||(l->>'role_review_sha256')||'|'||(l->>'allowlist_sha256')||'|'||pg_current_xact_id()::text||'|'||pg_backend_pid()::text||'|'||p_session||'|'||p_actor::text||'|'||p_expiry::text;
 expected:=gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),k,'sha256');IF gramsetu_actor_crypto.digest(expected,'sha256')<>gramsetu_actor_crypto.digest(decode(p_mac,'hex'),'sha256') OR gramsetu_test_private.actor_allowed(session_user,p_actor) IS DISTINCT FROM true THEN RAISE EXCEPTION '0239 actor proof denied' USING ERRCODE='42501';END IF;
 -- Same exact independently reviewed Ops assignment as 0236; role alone is insufficient.
 SELECT * INTO assignment_ FROM gramsetu_ops_health_private.assignments WHERE profile_id=pid AND actor_id=p_actor AND offer_scope_id=offer_ AND pickup_slot_id=slot_ AND merchant_id=merchant_ AND valid_from<=clock_timestamp() AND valid_until>clock_timestamp() FOR SHARE;
 IF NOT FOUND OR EXISTS(SELECT 1 FROM gramsetu_ops_health_private.revocations WHERE assignment_id=assignment_.id) OR gramsetu_test_private.synthetic_actor_current(assignment_.reviewer_id) IS DISTINCT FROM true OR gramsetu_test_private.synthetic_actor_current(assignment_.approver_id) IS DISTINCT FROM true THEN RAISE EXCEPTION '0239 assignment denied' USING ERRCODE='42501';END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=p_actor AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL AND granted_at<=assignment_.valid_from FOR SHARE;IF NOT FOUND THEN RAISE EXCEPTION '0239 operator denied' USING ERRCODE='42501';END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=assignment_.reviewer_id AND platform_role='VERIFIER' AND revoked_at IS NULL AND granted_at<=assignment_.valid_from FOR SHARE;IF NOT FOUND THEN RAISE EXCEPTION '0239 reviewer denied' USING ERRCODE='42501';END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=assignment_.approver_id AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL AND granted_at<=assignment_.valid_from FOR SHARE;IF NOT FOUND THEN RAISE EXCEPTION '0239 approver denied' USING ERRCODE='42501';END IF;
 -- Exact signed physical scope and merchant; no sale/stock state requirement for historical metadata.
 SELECT sc.id,li.organisation_id AS seller_id,su.producer_organisation_id AS producer_id,cm.organisation_id AS counter_id,li.id AS listing_id,li.product_sku_id AS sku_id,sc.origin_supply_link_id AS source_id,li.origin_claim_id AS origin_id
 INTO q FROM marketplace.city_commercial_offer_scopes sc JOIN marketplace.seller_listings li ON li.id=sc.listing_id JOIN marketplace.city_commercial_origin_supply_links su ON su.id=sc.origin_supply_link_id AND su.seller_organisation_id=li.organisation_id AND su.product_sku_id=li.product_sku_id AND su.origin_claim_id=li.origin_claim_id
 JOIN marketplace.commercial_merchant_seller_scopes ms ON ms.id=sc.merchant_scope_id AND ms.seller_organisation_id=li.organisation_id JOIN marketplace.commercial_merchant_accounts ma ON ma.id=ms.merchant_account_id JOIN marketplace.partner_pickup_site_approvals pa ON pa.id=sc.pickup_approval_id JOIN marketplace.assisted_pickup_slots sl ON sl.pickup_location_id=pa.pickup_location_id JOIN marketplace.organisation_members cm ON cm.id=sc.counter_member_id
 WHERE sc.id=offer_ AND sc.mode='test' AND ma.mode='test' AND ma.id=merchant_ AND ma.provider_account_id=m->>'provider_account_id' AND sl.id=slot_ FOR SHARE OF sc,li,su,ms,ma,pa,sl,cm;
 IF NOT FOUND OR EXISTS(SELECT 1 FROM marketplace.organisation_members om WHERE om.organisation_id IN(q.seller_id,q.producer_id,q.counter_id) AND om.user_id IN(p_actor,assignment_.reviewer_id,assignment_.approver_id) AND om.membership_status='ACTIVE') THEN RAISE EXCEPTION '0239 exact independent scope denied' USING ERRCODE='42501';END IF;
 SELECT d.draft_id,d.product_name,d.seller_id,d.producer_id,d.author_id,d.seller_location_id,d.revision,pub.sku_id,pub.listing_id,pub.source_link_id,pub.approved_by,r.reviewer_id,man.id AS manifest_id,man.media_object_key,man.media_sha256,man.rights_evidence_sha256,man.manifest_sha256,man.origin_sha256,man.compliance_evidence,man.media_rights_basis,man.registered_at,man.expires_at,man.revoked_at
 INTO q FROM marketplace.city_commercial_catalogue_publications pub JOIN marketplace.city_commercial_catalogue_submissions d ON d.draft_id=pub.draft_id JOIN marketplace.city_commercial_catalogue_reviews r ON r.draft_id=pub.draft_id AND r.revision=d.revision JOIN marketplace.city_commercial_catalogue_evidence_manifests man ON man.id=r.evidence_manifest_id AND man.draft_id=d.draft_id
 WHERE pub.listing_id=q.listing_id AND pub.sku_id=q.sku_id AND pub.origin_claim_id=q.origin_id AND pub.source_link_id=q.source_id AND d.seller_id=q.seller_id AND d.producer_id=q.producer_id FOR SHARE OF pub,d,r,man;
 IF FOUND THEN
  IF p_actor IN(q.author_id,q.reviewer_id) OR assignment_.reviewer_id=q.author_id OR assignment_.approver_id=q.author_id THEN RAISE EXCEPTION '0239 unrelated reviewer required' USING ERRCODE='42501';END IF;
  -- Only the media row attached to exact reviewed publication, not alternate images/global media.
  PERFORM 1 FROM marketplace.product_media WHERE product_sku_id=q.sku_id AND organisation_id=q.seller_id AND object_key=q.media_object_key FOR SHARE;
  SELECT count(*) INTO n FROM marketplace.product_media WHERE product_sku_id=q.sku_id AND organisation_id=q.seller_id AND object_key=q.media_object_key;
  IF n=1 THEN SELECT * INTO media_ FROM marketplace.product_media WHERE product_sku_id=q.sku_id AND organisation_id=q.seller_id AND object_key=q.media_object_key FOR SHARE;END IF;
  -- Registered descriptor metadata is not proof actual bytes were fetched or independently validated.
  PERFORM 1 FROM marketplace.city_commercial_catalogue_artifact_locators WHERE manifest_id=q.manifest_id AND artifact_kind IN('MEDIA','RIGHTS') FOR SHARE;
  SELECT count(*)=2 INTO registered_ FROM marketplace.city_commercial_catalogue_artifact_locators a WHERE a.manifest_id=q.manifest_id AND a.compliance_type='' AND a.registered_at>=q.registered_at AND ((a.artifact_kind='MEDIA' AND a.artifact_sha256=q.media_sha256) OR (a.artifact_kind='RIGHTS' AND a.artifact_sha256=q.rights_evidence_sha256));
  current_:=registered_ IS TRUE AND (SELECT count(*) FROM marketplace.city_commercial_catalogue_artifact_locators a WHERE a.manifest_id=q.manifest_id)=4+(SELECT count(*) FROM jsonb_object_keys(q.compliance_evidence)) AND (SELECT count(*) FROM marketplace.city_commercial_catalogue_artifact_locators a WHERE a.manifest_id=q.manifest_id AND a.registered_at>=q.registered_at AND a.artifact_sha256=CASE a.artifact_kind WHEN 'MANIFEST' THEN q.manifest_sha256 WHEN 'ORIGIN' THEN q.origin_sha256 WHEN 'MEDIA' THEN q.media_sha256 WHEN 'RIGHTS' THEN q.rights_evidence_sha256 WHEN 'COMPLIANCE' THEN q.compliance_evidence->>a.compliance_type ELSE NULL END)=4+(SELECT count(*) FROM jsonb_object_keys(q.compliance_evidence)) AND (SELECT coalesce(sum(byte_count),0) FROM marketplace.city_commercial_catalogue_artifact_locators a WHERE a.manifest_id=q.manifest_id)<=12582912 AND media_.id IS NOT NULL AND media_.reviewed_by=q.reviewer_id AND media_.rights_basis=q.media_rights_basis AND media_.rights_status='CLEARED' AND media_.product_match_status='VERIFIED' AND media_.visual_status='APPROVED' AND media_.media_status='APPROVED_FOR_LISTING' AND q.revoked_at IS NULL AND q.registered_at<=clock_timestamp() AND q.expires_at>clock_timestamp() AND marketplace.lock_city_commercial_catalogue_evidence(q.draft_id,q.manifest_id) IS TRUE;
  IF current_ THEN PERFORM 1 FROM marketplace.platform_roles r JOIN marketplace.listing_draft_site_access ga ON ga.user_id=r.user_id AND ga.location_id=q.seller_location_id AND ga.capability='REVIEWER' AND ga.revoked_at IS NULL WHERE r.user_id=q.reviewer_id AND r.platform_role='VERIFIER' AND r.revoked_at IS NULL FOR SHARE OF r,ga;current_:=FOUND;END IF;
  IF current_ THEN PERFORM 1 FROM marketplace.platform_roles WHERE user_id=q.approved_by AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL FOR SHARE;current_:=FOUND;END IF;
  current_:=coalesce(current_,false);
  rows_:=jsonb_build_array(jsonb_build_object('productName',q.product_name,'label','GS-MED-'||upper(substr(encode(gramsetu_actor_crypto.hmac(convert_to('GS-TEST-MEDIA-LABEL-v1|'||(m->>'profile_sha256')||'|'||p_actor::text||'|'||q.draft_id::text,'UTF8'),k,'sha256'),'hex'),1,12)),'rightsStatus',media_.rights_status,'matchStatus',media_.product_match_status,'visualStatus',media_.visual_status,'mediaStatus',media_.media_status,'evidenceRegistered',registered_,'reviewCurrent',current_,'state',CASE WHEN current_ THEN 'REVIEW_CURRENT' ELSE 'REVIEW_REQUIRED' END));
 END IF;
 IF p_expiry<=floor(extract(epoch FROM clock_timestamp())) OR assignment_.valid_until<=clock_timestamp() OR (m->>'valid_until')::bigint<=floor(extract(epoch FROM clock_timestamp())) THEN RAISE EXCEPTION '0239 elapsed authority' USING ERRCODE='42501';END IF;
 RETURN jsonb_build_object('authorized',true,'userId',p_actor,'sessionSha256',p_session,'result',jsonb_build_object('testOnly',true,'readOnly',true,'scope','SIGNED_PICKUP_ONLY','rows',rows_));
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA gramsetu_media_review_private,gramsetu_media_review_runtime FROM PUBLIC,anonymous,authenticated,gs_test_media_review;
GRANT USAGE ON SCHEMA gramsetu_media_review_runtime TO gs_test_media_review;
GRANT EXECUTE ON FUNCTION gramsetu_media_review_runtime.challenge(),gramsetu_media_review_runtime.list_metadata(uuid,text,bigint,text) TO gs_test_media_review;
COMMIT;
