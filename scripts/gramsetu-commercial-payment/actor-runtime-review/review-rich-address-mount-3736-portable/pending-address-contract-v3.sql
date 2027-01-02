-- DETACHED CONTRACT ONLY. Not an ordered migration. No host, role grant or profile whitelist modification.
-- Apply only disposable TEST with exact closed baseline. All runtime execution remains denied until independently reviewed lane.
BEGIN;
DO $pin$ BEGIN
 IF current_database()!~'^gramsetu_stock_test_[a-f0-9]{12}$' OR EXISTS(SELECT 1 FROM gramsetu_test_private.profiles) OR gramsetu_actor_private.reviewed_actor_wiring() OR gramsetu_ops_private.reviewed_wiring() OR gramsetu_actor_private.live_core_cutover_enabled() OR EXISTS(SELECT 1 FROM marketplace.city_commercial_live_launch_releases WHERE mode='live') THEN RAISE EXCEPTION 'pending address closed baseline required';END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid=to_regprocedure('gramsetu_test_private.profile_current(text)') AND encode(sha256(convert_to(pg_get_functiondef(p.oid),'UTF8')),'hex')='47ef3f5947341122e349473c32037b651240a2cb6f477360ffee7383c14620e3' AND p.proacl::text='{postgres=X/postgres,gs_ops_proof_owner=X/postgres,gs_live_actor_proof_owner=X/postgres,gs_live_actor_wrapper_owner=X/postgres,gs_test_ops_grant_issuer_owner=X/postgres}' AND pg_get_userbyid(p.proowner)='postgres') THEN RAISE EXCEPTION 'pending address predecessor drift';END IF;
END $pin$;
CREATE ROLE gs_test_pending_address_write NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE SCHEMA gramsetu_pending_address_private;
CREATE SCHEMA gramsetu_pending_address_runtime;
REVOKE ALL ON SCHEMA gramsetu_pending_address_private,gramsetu_pending_address_runtime FROM PUBLIC,anonymous,authenticated,gs_test_pending_address_write;
-- Exact independent private clone; original 0245 profile verifier remains byte-identical.
DO $clone$ DECLARE d text;c text;BEGIN
 d:=pg_get_functiondef('gramsetu_test_private.profile_current(text)'::regprocedure);
 c:=replace(d,'gramsetu_test_private.profile_current(p_lane text)','gramsetu_pending_address_private.profile_current(p_lane text)');
 IF c=d OR c!~'p_lane NOT IN\(' THEN RAISE EXCEPTION 'pending profile clone mismatch';END IF;
 c:=regexp_replace(c,'p_lane NOT IN\([^)]*\)','p_lane IS DISTINCT FROM ''gs_test_pending_address_write''');
 IF c~'p_lane NOT IN\(' OR c!~'p_lane IS DISTINCT FROM ''gs_test_pending_address_write''' THEN RAISE EXCEPTION 'pending profile lane mismatch';END IF;EXECUTE c;
END $clone$;
CREATE TABLE gramsetu_pending_address_private.keys(
 profile_id uuid PRIMARY KEY REFERENCES gramsetu_test_private.profiles(id),
 proof_key bytea NOT NULL CHECK(octet_length(proof_key)=32),
 encryption_key_id text NOT NULL CHECK(encryption_key_id~'^[A-Za-z0-9_-]{8,64}$'),
 encryption_key_sha256 text NOT NULL CHECK(encryption_key_sha256~'^[a-f0-9]{64}$'),
 CHECK(encode(sha256(proof_key),'hex')<>encryption_key_sha256));
CREATE TABLE gramsetu_pending_address_private.admissions(
 profile_id uuid NOT NULL REFERENCES gramsetu_test_private.profiles(id),actor_id uuid NOT NULL REFERENCES neon_auth."user"(id),session_sha text NOT NULL CHECK(session_sha~'^[a-f0-9]{64}$'),expires_epoch bigint NOT NULL,
 reviewer_mac text NOT NULL CHECK(reviewer_mac~'^[a-f0-9]{64}$'),approver_mac text NOT NULL CHECK(approver_mac~'^[a-f0-9]{64}$'),PRIMARY KEY(profile_id,actor_id,session_sha));
CREATE TABLE gramsetu_pending_address_private.admission_revocations(profile_id uuid NOT NULL,actor_id uuid NOT NULL,session_sha text NOT NULL,revoked_at timestamptz NOT NULL DEFAULT clock_timestamp(),PRIMARY KEY(profile_id,actor_id,session_sha),FOREIGN KEY(profile_id,actor_id,session_sha) REFERENCES gramsetu_pending_address_private.admissions(profile_id,actor_id,session_sha));
CREATE TABLE gramsetu_pending_address_private.roots(
 profile_id uuid NOT NULL REFERENCES gramsetu_test_private.profiles(id),
 draft_id uuid NOT NULL,actor_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 customer_profile_id uuid NOT NULL REFERENCES marketplace.customer_profiles(id),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(profile_id,draft_id),UNIQUE(profile_id,draft_id,actor_id));
CREATE TABLE gramsetu_pending_address_private.revisions(
 profile_id uuid NOT NULL,draft_id uuid NOT NULL,actor_id uuid NOT NULL,
 revision integer NOT NULL CHECK(revision BETWEEN 1 AND 100),
 request_id uuid NOT NULL,action text NOT NULL CHECK(action IN('SUBMIT','REVOKE')),
 fingerprint text NOT NULL CHECK(fingerprint~'^[a-f0-9]{64}$'),
 envelope jsonb,
 consent_recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(profile_id,draft_id,revision),UNIQUE(profile_id,actor_id,request_id),
 FOREIGN KEY(profile_id,draft_id,actor_id) REFERENCES gramsetu_pending_address_private.roots(profile_id,draft_id,actor_id),
 CHECK((action='SUBMIT' AND envelope IS NOT NULL) OR (action='REVOKE' AND envelope IS NULL)));
DO $$DECLARE t text;BEGIN FOREACH t IN ARRAY ARRAY['keys','admissions','admission_revocations','roots','revisions'] LOOP
 EXECUTE format('ALTER TABLE gramsetu_pending_address_private.%I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('REVOKE ALL ON gramsetu_pending_address_private.%I FROM PUBLIC,anonymous,authenticated,gs_test_pending_address_write',t);
 EXECUTE format('CREATE TRIGGER pending_address_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON gramsetu_pending_address_private.%I FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite()',t);
END LOOP;END $$;
CREATE FUNCTION gramsetu_pending_address_private.lock_admission_revocation() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $fn$ BEGIN PERFORM 1 FROM gramsetu_pending_address_private.admissions WHERE profile_id=NEW.profile_id AND actor_id=NEW.actor_id AND session_sha=NEW.session_sha FOR UPDATE;IF NOT FOUND THEN RAISE EXCEPTION 'pending admission missing';END IF;RETURN NEW;END $fn$;
CREATE TRIGGER pending_admission_revocation_lock BEFORE INSERT ON gramsetu_pending_address_private.admission_revocations FOR EACH ROW EXECUTE FUNCTION gramsetu_pending_address_private.lock_admission_revocation();
CREATE FUNCTION gramsetu_pending_address_private.binding() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE m jsonb;k gramsetu_pending_address_private.keys;
BEGIN
 IF session_user<>'gs_test_pending_address_write' THEN RAISE EXCEPTION 'pending address lane denied' USING ERRCODE='42501';END IF;
 -- Exact private clone requires independently signed profile for this lane.
 m:=gramsetu_pending_address_private.profile_current(session_user);
 SELECT * INTO k FROM gramsetu_pending_address_private.keys WHERE profile_id=(m->>'profile_id')::uuid FOR SHARE;
 IF NOT FOUND OR encode(sha256(k.proof_key),'hex') IS DISTINCT FROM m->'lanes'->session_user->>'key_sha256' THEN RAISE EXCEPTION 'pending address key denied' USING ERRCODE='42501';END IF;
 RETURN m;
END $fn$;
CREATE FUNCTION gramsetu_pending_address_runtime.challenge() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE m jsonb:=gramsetu_pending_address_private.binding();l jsonb:=m->'lanes'->session_user;k gramsetu_pending_address_private.keys;
BEGIN
 SELECT * INTO STRICT k FROM gramsetu_pending_address_private.keys WHERE profile_id=(m->>'profile_id')::uuid FOR SHARE;
 RETURN jsonb_build_object('test_profile_sha256',m->>'profile_sha256','lane',session_user,'key_id',l->>'key_id','transport_review_sha256',l->>'transport_review_sha256','role_review_sha256',l->>'role_review_sha256','allowlist_sha256',l->>'allowlist_sha256','encryption_key_id',k.encryption_key_id,'encryption_key_sha256',k.encryption_key_sha256,'xid',pg_current_xact_id()::text,'pid',pg_backend_pid());
END $fn$;
CREATE FUNCTION gramsetu_pending_address_runtime.act(p_actor uuid,p_session text,p_draft uuid,p_request uuid,p_expected integer,p_action text,p_confirmed boolean,p_fingerprint text,p_envelope jsonb,p_expiry bigint,p_mac text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,marketplace,pg_temp AS $fn$
DECLARE m jsonb:=gramsetu_pending_address_private.binding();l jsonb:=m->'lanes'->session_user;pid uuid:=(m->>'profile_id')::uuid;k gramsetu_pending_address_private.keys;now_s bigint:=floor(extract(epoch FROM clock_timestamp()));msg text;expected bytea;buyer uuid;root_ gramsetu_pending_address_private.roots;old_ gramsetu_pending_address_private.revisions;latest_ gramsetu_pending_address_private.revisions;env_sha text;ad gramsetu_pending_address_private.admissions;pr gramsetu_test_private.profiles;rv bytea;ap bytea;ad_msg text;
BEGIN
 IF p_actor IS NULL OR p_draft IS NULL OR p_request IS NULL OR p_expected IS NULL OR p_expected NOT BETWEEN 0 AND 99 OR p_action IS NULL OR p_action NOT IN('SUBMIT','REVOKE') OR p_confirmed IS DISTINCT FROM true OR coalesce(p_session,'')!~'^[a-f0-9]{64}$' OR coalesce(p_fingerprint,'')!~'^[a-f0-9]{64}$' OR coalesce(p_mac,'')!~'^[a-f0-9]{64}$' OR p_expiry IS NULL OR p_expiry<=now_s OR p_expiry>now_s+20 THEN RAISE EXCEPTION 'pending address proof denied' USING ERRCODE='42501';END IF;
 SELECT * INTO STRICT k FROM gramsetu_pending_address_private.keys WHERE profile_id=pid FOR SHARE;
 IF p_action='SUBMIT' THEN
  IF jsonb_typeof(p_envelope) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'pending address envelope denied' USING ERRCODE='22023';END IF;
  IF (SELECT count(*) FROM jsonb_object_keys(p_envelope))<>5 OR NOT(p_envelope?&ARRAY['version','keyId','iv','tag','ciphertext']) OR p_envelope->'version' IS DISTINCT FROM '1'::jsonb OR jsonb_typeof(p_envelope->'keyId') IS DISTINCT FROM 'string' OR p_envelope->>'keyId' IS DISTINCT FROM k.encryption_key_id OR jsonb_typeof(p_envelope->'iv') IS DISTINCT FROM 'string' OR coalesce(p_envelope->>'iv','')!~'^[a-f0-9]{24}$' OR jsonb_typeof(p_envelope->'tag') IS DISTINCT FROM 'string' OR coalesce(p_envelope->>'tag','')!~'^[a-f0-9]{32}$' OR jsonb_typeof(p_envelope->'ciphertext') IS DISTINCT FROM 'string' OR coalesce(p_envelope->>'ciphertext','')!~'^[a-f0-9]+$' OR length(p_envelope->>'ciphertext') NOT BETWEEN 2 AND 1024 OR length(p_envelope->>'ciphertext')%2<>0 THEN RAISE EXCEPTION 'pending address envelope denied' USING ERRCODE='22023';END IF;
 ELSE
  IF p_expected=0 OR p_envelope IS NOT NULL THEN RAISE EXCEPTION 'pending revoke denied' USING ERRCODE='22023';END IF;
 END IF;
 env_sha:=CASE WHEN p_envelope IS NULL THEN '-' ELSE encode(sha256(convert_to(gramsetu_actor_private.canonical_arg(p_envelope),'UTF8')),'hex') END;
 msg:='GS-TEST-PENDING-ADDRESS-ACT-v1|'||(m->>'profile_sha256')||'|'||session_user||'|'||(l->>'key_id')||'|'||(l->>'transport_review_sha256')||'|'||(l->>'role_review_sha256')||'|'||(l->>'allowlist_sha256')||'|'||k.encryption_key_id||'|'||k.encryption_key_sha256||'|'||pg_current_xact_id()::text||'|'||pg_backend_pid()::text||'|'||p_session||'|'||p_actor::text||'|'||p_draft::text||'|'||p_request::text||'|'||p_expected::text||'|'||p_action||'|true|'||p_fingerprint||'|'||env_sha||'|'||p_expiry::text;
 expected:=gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),k.proof_key,'sha256');
 IF gramsetu_actor_crypto.digest(expected,'sha256')<>gramsetu_actor_crypto.digest(decode(p_mac,'hex'),'sha256') OR gramsetu_test_private.synthetic_actor_current(p_actor) IS DISTINCT FROM true OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements_text(l->'actors') x WHERE x=p_actor::text) THEN RAISE EXCEPTION 'pending address actor proof denied' USING ERRCODE='42501';END IF;
 SELECT * INTO ad FROM gramsetu_pending_address_private.admissions WHERE profile_id=pid AND actor_id=p_actor AND session_sha=p_session FOR SHARE;
 IF NOT FOUND OR ad.expires_epoch<=now_s OR ad.expires_epoch>(m->>'valid_until')::bigint OR EXISTS(SELECT 1 FROM gramsetu_pending_address_private.admission_revocations WHERE profile_id=pid AND actor_id=p_actor AND session_sha=p_session) THEN RAISE EXCEPTION 'pending session admission denied' USING ERRCODE='42501';END IF;
 SELECT * INTO STRICT pr FROM gramsetu_test_private.profiles WHERE id=pid FOR SHARE;
 SELECT key_material INTO STRICT rv FROM gramsetu_test_private.authority_keys WHERE id=pr.reviewer_key_id FOR SHARE;
 SELECT key_material INTO STRICT ap FROM gramsetu_test_private.authority_keys WHERE id=pr.approver_key_id FOR SHARE;
 ad_msg:='GS-TEST-PENDING-ADDRESS-ADMISSION-v1|'||(m->>'profile_sha256')||'|'||session_user||'|'||p_actor::text||'|'||p_session||'|'||k.encryption_key_id||'|'||k.encryption_key_sha256||'|'||ad.expires_epoch::text;
 IF encode(gramsetu_actor_crypto.hmac(convert_to(ad_msg,'UTF8'),rv,'sha256'),'hex') IS DISTINCT FROM ad.reviewer_mac OR encode(gramsetu_actor_crypto.hmac(convert_to(ad_msg,'UTF8'),ap,'sha256'),'hex') IS DISTINCT FROM ad.approver_mac THEN RAISE EXCEPTION 'pending session admission proof denied' USING ERRCODE='42501';END IF;
 -- Actor row serializes request CAS across all own drafts; independent current BUYER admission locks.
 SELECT id INTO buyer FROM marketplace.customer_profiles WHERE user_id=p_actor FOR UPDATE;
 IF buyer IS NULL OR marketplace.lock_city_commercial_buyer_current(buyer) IS DISTINCT FROM true THEN RAISE EXCEPTION 'pending buyer denied' USING ERRCODE='42501';END IF;
 SELECT * INTO old_ FROM gramsetu_pending_address_private.revisions WHERE profile_id=pid AND actor_id=p_actor AND request_id=p_request FOR SHARE;
 IF FOUND THEN
  IF (old_.draft_id,old_.revision,old_.action,old_.fingerprint) IS DISTINCT FROM (p_draft,p_expected+1,p_action,p_fingerprint) THEN RAISE EXCEPTION 'pending request conflict' USING ERRCODE='22023';END IF;
 ELSE
  SELECT * INTO root_ FROM gramsetu_pending_address_private.roots WHERE profile_id=pid AND draft_id=p_draft FOR UPDATE;
  IF NOT FOUND THEN
   IF p_expected<>0 OR p_action<>'SUBMIT' THEN RAISE EXCEPTION 'pending revision denied' USING ERRCODE='42501';END IF;
   -- One unresolved owner draft per signed profile. Buyer row lock above serializes this check.
   IF EXISTS(SELECT 1 FROM gramsetu_pending_address_private.roots d CROSS JOIN LATERAL(SELECT x.action FROM gramsetu_pending_address_private.revisions x WHERE (x.profile_id,x.draft_id,x.actor_id)=(d.profile_id,d.draft_id,d.actor_id) ORDER BY x.revision DESC LIMIT 1) r WHERE d.profile_id=pid AND d.actor_id=p_actor AND d.customer_profile_id=buyer AND r.action='SUBMIT') THEN RAISE EXCEPTION 'pending owner draft already exists; resolve status first' USING ERRCODE='22023';END IF;
   INSERT INTO gramsetu_pending_address_private.roots(profile_id,draft_id,actor_id,customer_profile_id) VALUES(pid,p_draft,p_actor,buyer);
  ELSE
   IF (root_.actor_id,root_.customer_profile_id) IS DISTINCT FROM (p_actor,buyer) THEN RAISE EXCEPTION 'pending owner denied' USING ERRCODE='42501';END IF;
   SELECT * INTO latest_ FROM gramsetu_pending_address_private.revisions WHERE profile_id=pid AND draft_id=p_draft AND actor_id=p_actor ORDER BY revision DESC LIMIT 1 FOR SHARE;
   IF NOT FOUND OR latest_.revision<>p_expected OR latest_.action='REVOKE' THEN RAISE EXCEPTION 'pending revision conflict' USING ERRCODE='22023';END IF;
  END IF;
  IF least(p_expiry,ad.expires_epoch,(m->>'valid_until')::bigint)<=floor(extract(epoch FROM clock_timestamp())) THEN RAISE EXCEPTION 'pending proof expired' USING ERRCODE='42501';END IF;
  INSERT INTO gramsetu_pending_address_private.revisions(profile_id,draft_id,actor_id,revision,request_id,action,fingerprint,envelope) VALUES(pid,p_draft,p_actor,p_expected+1,p_request,p_action,p_fingerprint,p_envelope);
 END IF;
 IF least(p_expiry,ad.expires_epoch,(m->>'valid_until')::bigint)<=floor(extract(epoch FROM clock_timestamp())) THEN RAISE EXCEPTION 'pending proof expired' USING ERRCODE='42501';END IF;
 RETURN jsonb_build_object('authorized',true,'userId',p_actor,'sessionSha256',p_session,'result',jsonb_build_object('draftId',p_draft,'requestId',p_request,'revision',p_expected+1,'status',CASE p_action WHEN 'SUBMIT' THEN 'PENDING_INDEPENDENT_REVIEW' ELSE 'REVOKED_PENDING_DRAFT' END,'testOnly',true,'homeBookingEnabled',false));
END $fn$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA gramsetu_pending_address_private,gramsetu_pending_address_runtime FROM PUBLIC,anonymous,authenticated,gs_test_pending_address_write;
-- Intentionally no GRANT, no profile_current replacement, no route or key seed.
COMMIT;
