-- DETACHED owner pending address metadata read; not registered or deployable. Requires exact V2 private roots/revisions.
BEGIN;
DO $guard$ BEGIN
 IF current_database()!~'^gramsetu_stock_test_[a-f0-9]{12}$' OR EXISTS(SELECT 1 FROM gramsetu_test_private.profiles) OR gramsetu_actor_private.reviewed_actor_wiring() OR gramsetu_ops_private.reviewed_wiring() OR gramsetu_actor_private.live_core_cutover_enabled() OR EXISTS(SELECT 1 FROM marketplace.city_commercial_live_launch_releases WHERE mode='live') OR to_regclass('gramsetu_pending_address_private.roots') IS NULL OR to_regclass('gramsetu_pending_address_private.revisions') IS NULL THEN RAISE EXCEPTION 'pending status closed predecessor required';END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('gramsetu_test_private.profile_current(text)') AND encode(sha256(convert_to(pg_get_functiondef(oid),'UTF8')),'hex')='47ef3f5947341122e349473c32037b651240a2cb6f477360ffee7383c14620e3' AND proacl::text='{postgres=X/postgres,gs_ops_proof_owner=X/postgres,gs_live_actor_proof_owner=X/postgres,gs_live_actor_wrapper_owner=X/postgres,gs_test_ops_grant_issuer_owner=X/postgres}' AND pg_get_userbyid(proowner)='postgres') THEN RAISE EXCEPTION 'pending status exact profile predecessor drift';END IF;
END $guard$;
CREATE ROLE gs_test_pending_address_status NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE SCHEMA gramsetu_pending_status_private;
CREATE SCHEMA gramsetu_pending_status_runtime;
REVOKE ALL ON SCHEMA gramsetu_pending_status_private,gramsetu_pending_status_runtime FROM PUBLIC,anonymous,authenticated,gs_test_pending_address_status;
DO $clone$ DECLARE d text;c text;BEGIN
 d:=pg_get_functiondef('gramsetu_test_private.profile_current(text)'::regprocedure);
 c:=replace(d,'gramsetu_test_private.profile_current(p_lane text)','gramsetu_pending_status_private.profile_current(p_lane text)');
 IF c=d OR c!~'p_lane NOT IN\(' THEN RAISE EXCEPTION 'pending status clone mismatch';END IF;
 c:=regexp_replace(c,'p_lane NOT IN\([^)]*\)','p_lane IS DISTINCT FROM ''gs_test_pending_address_status''');
 IF c~'p_lane NOT IN\(' OR c!~'p_lane IS DISTINCT FROM ''gs_test_pending_address_status''' THEN RAISE EXCEPTION 'pending status lane mismatch';END IF;EXECUTE c;
END $clone$;
CREATE TABLE gramsetu_pending_status_private.keys(profile_id uuid PRIMARY KEY REFERENCES gramsetu_test_private.profiles(id),proof_key bytea NOT NULL CHECK(octet_length(proof_key)=32));
CREATE TABLE gramsetu_pending_status_private.admissions(
 profile_id uuid NOT NULL REFERENCES gramsetu_test_private.profiles(id),actor_id uuid NOT NULL REFERENCES neon_auth."user"(id),session_sha text NOT NULL CHECK(session_sha~'^[a-f0-9]{64}$'),expires_epoch bigint NOT NULL,
 reviewer_mac text NOT NULL CHECK(reviewer_mac~'^[a-f0-9]{64}$'),approver_mac text NOT NULL CHECK(approver_mac~'^[a-f0-9]{64}$'),PRIMARY KEY(profile_id,actor_id,session_sha));
CREATE TABLE gramsetu_pending_status_private.revocations(profile_id uuid NOT NULL,actor_id uuid NOT NULL,session_sha text NOT NULL,revoked_at timestamptz NOT NULL DEFAULT clock_timestamp(),PRIMARY KEY(profile_id,actor_id,session_sha),FOREIGN KEY(profile_id,actor_id,session_sha) REFERENCES gramsetu_pending_status_private.admissions(profile_id,actor_id,session_sha));
DO $tables$ DECLARE t text;BEGIN FOREACH t IN ARRAY ARRAY['keys','admissions','revocations'] LOOP
 EXECUTE format('ALTER TABLE gramsetu_pending_status_private.%I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('REVOKE ALL ON gramsetu_pending_status_private.%I FROM PUBLIC,anonymous,authenticated,gs_test_pending_address_status',t);
 EXECUTE format('CREATE TRIGGER pending_status_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON gramsetu_pending_status_private.%I FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite()',t);
END LOOP;END $tables$;
CREATE FUNCTION gramsetu_pending_status_private.lock_revocation() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$BEGIN PERFORM 1 FROM gramsetu_pending_status_private.admissions WHERE profile_id=NEW.profile_id AND actor_id=NEW.actor_id AND session_sha=NEW.session_sha FOR UPDATE;IF NOT FOUND THEN RAISE EXCEPTION 'pending status admission missing';END IF;RETURN NEW;END $$;
CREATE TRIGGER pending_status_revocation_lock BEFORE INSERT ON gramsetu_pending_status_private.revocations FOR EACH ROW EXECUTE FUNCTION gramsetu_pending_status_private.lock_revocation();
CREATE FUNCTION gramsetu_pending_status_private.binding() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE m jsonb;k bytea;
BEGIN
 IF session_user<>'gs_test_pending_address_status' THEN RAISE EXCEPTION 'pending status lane denied' USING ERRCODE='42501';END IF;
 m:=gramsetu_pending_status_private.profile_current(session_user);
 SELECT proof_key INTO k FROM gramsetu_pending_status_private.keys WHERE profile_id=(m->>'profile_id')::uuid FOR SHARE;
 IF k IS NULL OR encode(sha256(k),'hex') IS DISTINCT FROM m->'lanes'->session_user->>'key_sha256' THEN RAISE EXCEPTION 'pending status key denied' USING ERRCODE='42501';END IF;
 RETURN m;
END $fn$;
CREATE FUNCTION gramsetu_pending_status_runtime.challenge() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE m jsonb:=gramsetu_pending_status_private.binding();l jsonb:=m->'lanes'->session_user;
BEGIN RETURN jsonb_build_object('test_profile_sha256',m->>'profile_sha256','lane',session_user,'key_id',l->>'key_id','transport_review_sha256',l->>'transport_review_sha256','role_review_sha256',l->>'role_review_sha256','allowlist_sha256',l->>'allowlist_sha256','xid',pg_current_xact_id()::text,'pid',pg_backend_pid());END $fn$;
CREATE FUNCTION gramsetu_pending_status_runtime.read(p_actor uuid,p_session text,p_action text,p_draft uuid,p_request uuid,p_offset integer,p_expiry bigint,p_mac text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,marketplace,pg_temp AS $fn$
DECLARE m jsonb:=gramsetu_pending_status_private.binding();l jsonb:=m->'lanes'->session_user;pid uuid:=(m->>'profile_id')::uuid;k bytea;now_s bigint:=floor(extract(epoch FROM clock_timestamp()));msg text;expected bytea;ad gramsetu_pending_status_private.admissions;pr gramsetu_test_private.profiles;rv bytea;ap bytea;buyer uuid;v record;latest record;result jsonb;rows_ jsonb:='[]'::jsonb;count_ integer:=0;next_ integer:=NULL;
BEGIN
 IF p_actor IS NULL OR p_action IS NULL OR p_action NOT IN('LOOKUP','LIST') OR (p_action='LOOKUP' AND (p_draft IS NULL OR p_request IS NULL OR p_offset IS NOT NULL)) OR (p_action='LIST' AND (p_draft IS NOT NULL OR p_request IS NOT NULL OR p_offset IS NULL OR p_offset NOT BETWEEN 0 AND 1000 OR p_offset%20<>0)) OR coalesce(p_session,'')!~'^[a-f0-9]{64}$' OR coalesce(p_mac,'')!~'^[a-f0-9]{64}$' OR p_expiry IS NULL OR p_expiry<=now_s OR p_expiry>now_s+20 THEN RAISE EXCEPTION 'pending status proof denied' USING ERRCODE='42501';END IF;
 SELECT proof_key INTO STRICT k FROM gramsetu_pending_status_private.keys WHERE profile_id=pid FOR SHARE;
 msg:='GS-TEST-PENDING-ADDRESS-STATUS-v1|'||(m->>'profile_sha256')||'|'||session_user||'|'||(l->>'key_id')||'|'||(l->>'transport_review_sha256')||'|'||(l->>'role_review_sha256')||'|'||(l->>'allowlist_sha256')||'|'||pg_current_xact_id()::text||'|'||pg_backend_pid()::text||'|'||p_session||'|'||p_actor::text||'|'||p_action||'|'||coalesce(p_draft::text,'-')||'|'||coalesce(p_request::text,'-')||'|'||coalesce(p_offset::text,'-')||'|'||p_expiry::text;
 expected:=gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),k,'sha256');
 IF gramsetu_actor_crypto.digest(expected,'sha256')<>gramsetu_actor_crypto.digest(decode(p_mac,'hex'),'sha256') OR gramsetu_test_private.synthetic_actor_current(p_actor) IS DISTINCT FROM true OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements_text(l->'actors') x WHERE x=p_actor::text) THEN RAISE EXCEPTION 'pending status actor proof denied' USING ERRCODE='42501';END IF;
 SELECT * INTO ad FROM gramsetu_pending_status_private.admissions WHERE profile_id=pid AND actor_id=p_actor AND session_sha=p_session FOR SHARE;
 IF NOT FOUND OR ad.expires_epoch<=now_s OR ad.expires_epoch>(m->>'valid_until')::bigint OR EXISTS(SELECT 1 FROM gramsetu_pending_status_private.revocations WHERE profile_id=pid AND actor_id=p_actor AND session_sha=p_session) THEN RAISE EXCEPTION 'pending status session denied' USING ERRCODE='42501';END IF;
 SELECT * INTO STRICT pr FROM gramsetu_test_private.profiles WHERE id=pid FOR SHARE;
 SELECT key_material INTO STRICT rv FROM gramsetu_test_private.authority_keys WHERE id=pr.reviewer_key_id FOR SHARE;
 SELECT key_material INTO STRICT ap FROM gramsetu_test_private.authority_keys WHERE id=pr.approver_key_id FOR SHARE;
 msg:='GS-TEST-PENDING-ADDRESS-STATUS-ADMISSION-v1|'||(m->>'profile_sha256')||'|'||session_user||'|'||p_actor::text||'|'||p_session||'|'||ad.expires_epoch::text;
 IF encode(gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),rv,'sha256'),'hex') IS DISTINCT FROM ad.reviewer_mac OR encode(gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),ap,'sha256'),'hex') IS DISTINCT FROM ad.approver_mac THEN RAISE EXCEPTION 'pending status admission proof denied' USING ERRCODE='42501';END IF;
 SELECT id INTO buyer FROM marketplace.customer_profiles WHERE user_id=p_actor FOR SHARE;
 IF buyer IS NULL OR marketplace.lock_city_commercial_buyer_current(buyer) IS DISTINCT FROM true THEN RAISE EXCEPTION 'pending status buyer denied' USING ERRCODE='42501';END IF;
 IF p_action='LOOKUP' THEN
  SELECT r.draft_id,r.request_id,r.revision,r.action INTO v FROM gramsetu_pending_address_private.revisions r JOIN gramsetu_pending_address_private.roots d ON (d.profile_id,d.draft_id,d.actor_id)=(r.profile_id,r.draft_id,r.actor_id) WHERE r.profile_id=pid AND r.actor_id=p_actor AND d.customer_profile_id=buyer AND r.draft_id=p_draft AND r.request_id=p_request FOR SHARE OF d,r;
  IF NOT FOUND THEN result:=jsonb_build_object('operation','LOOKUP','outcome','UNKNOWN_NOT_PROVEN','record',NULL,'current',NULL);
  ELSE
   SELECT r.draft_id,r.request_id,r.revision,r.action INTO STRICT latest FROM gramsetu_pending_address_private.revisions r WHERE profile_id=pid AND actor_id=p_actor AND draft_id=p_draft ORDER BY revision DESC LIMIT 1 FOR SHARE;
   result:=jsonb_build_object('operation','LOOKUP','outcome','COMMITTED','record',jsonb_build_object('draftId',v.draft_id,'requestId',v.request_id,'revision',v.revision,'status',CASE v.action WHEN 'SUBMIT' THEN 'PENDING_INDEPENDENT_REVIEW' ELSE 'REVOKED_PENDING_DRAFT' END),'current',jsonb_build_object('draftId',latest.draft_id,'requestId',latest.request_id,'revision',latest.revision,'status',CASE latest.action WHEN 'SUBMIT' THEN 'PENDING_INDEPENDENT_REVIEW' ELSE 'REVOKED_PENDING_DRAFT' END));
  END IF;
 ELSE
  FOR v IN SELECT d.draft_id,r.request_id,r.revision,r.action FROM gramsetu_pending_address_private.roots d CROSS JOIN LATERAL(SELECT x.request_id,x.revision,x.action FROM gramsetu_pending_address_private.revisions x WHERE (x.profile_id,x.draft_id,x.actor_id)=(d.profile_id,d.draft_id,d.actor_id) ORDER BY x.revision DESC LIMIT 1) r WHERE d.profile_id=pid AND d.actor_id=p_actor AND d.customer_profile_id=buyer ORDER BY d.draft_id OFFSET p_offset LIMIT 21 FOR SHARE OF d LOOP
   count_:=count_+1;IF count_>20 THEN IF p_offset<1000 THEN next_:=p_offset+20;END IF;EXIT;END IF;
   rows_:=rows_||jsonb_build_array(jsonb_build_object('draftId',v.draft_id,'requestId',v.request_id,'revision',v.revision,'status',CASE v.action WHEN 'SUBMIT' THEN 'PENDING_INDEPENDENT_REVIEW' ELSE 'REVOKED_PENDING_DRAFT' END));
  END LOOP;
  result:=jsonb_build_object('operation','LIST','rows',rows_,'nextOffset',next_);
 END IF;
 IF least(p_expiry,ad.expires_epoch,(m->>'valid_until')::bigint)<=floor(extract(epoch FROM clock_timestamp())) THEN RAISE EXCEPTION 'pending status proof expired' USING ERRCODE='42501';END IF;
 RETURN jsonb_build_object('authorized',true,'userId',p_actor,'sessionSha256',p_session,'result',result||jsonb_build_object('testOnly',true,'homeBookingEnabled',false));
END $fn$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA gramsetu_pending_status_private,gramsetu_pending_status_runtime FROM PUBLIC,anonymous,authenticated,gs_test_pending_address_status;
-- No GRANT, no private address content, no write path, no status guarantee of rejected absent intent.
COMMIT;
