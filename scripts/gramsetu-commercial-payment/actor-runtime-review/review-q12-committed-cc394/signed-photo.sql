-- Detached independently signed TEST lane. No LIVE grants, no raw caller actor GUC.
BEGIN;
DO $$ BEGIN
 IF current_database()!~'^gramsetu_stock_test_[a-f0-9]{12}$' OR EXISTS(SELECT 1 FROM gramsetu_test_private.profiles) OR gramsetu_actor_private.reviewed_actor_wiring() OR gramsetu_ops_private.reviewed_wiring() OR gramsetu_actor_private.live_core_cutover_enabled() THEN RAISE EXCEPTION 'closed TEST baseline required'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('gramsetu_test_private.profile_current(text)') AND encode(sha256(convert_to(pg_get_functiondef(oid),'UTF8')),'hex')='47ef3f5947341122e349473c32037b651240a2cb6f477360ffee7383c14620e3' AND pg_get_userbyid(proowner)='postgres') THEN RAISE EXCEPTION 'profile predecessor drift'; END IF;
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA gramsetu_complaint_photo_test FROM gs_test_complaint_photo;
REVOKE USAGE ON SCHEMA gramsetu_complaint_photo_test FROM gs_test_complaint_photo;
CREATE SCHEMA gramsetu_complaint_photo_runtime;
REVOKE ALL ON SCHEMA gramsetu_complaint_photo_runtime FROM PUBLIC,anonymous,authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA gramsetu_complaint_photo_runtime REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
DO $$ DECLARE d text;c text;BEGIN
 d:=pg_get_functiondef('gramsetu_test_private.profile_current(text)'::regprocedure);
 c:=replace(d,'gramsetu_test_private.profile_current(p_lane text)','gramsetu_complaint_photo_test.profile_current(p_lane text)');
 IF c=d OR c!~'p_lane NOT IN\(' THEN RAISE EXCEPTION 'profile clone mismatch';END IF;
 c:=regexp_replace(c,'p_lane NOT IN\([^)]*\)','p_lane NOT IN(''gs_test_complaint_photo'')');
 IF c!~'p_lane NOT IN\(''gs_test_complaint_photo''\)' THEN RAISE EXCEPTION 'lane mismatch';END IF;EXECUTE c;
END $$;
CREATE TABLE gramsetu_complaint_photo_test.signed_admission(
 profile_id uuid PRIMARY KEY REFERENCES gramsetu_test_private.profiles(id), ticket_id uuid NOT NULL REFERENCES marketplace.city_commercial_support_cases(ticket_id),
 key_material bytea NOT NULL CHECK(octet_length(key_material)=32),expires_epoch bigint NOT NULL,
 reviewer_mac text NOT NULL CHECK(reviewer_mac~'^[a-f0-9]{64}$'),approver_mac text NOT NULL CHECK(approver_mac~'^[a-f0-9]{64}$'));
CREATE TABLE gramsetu_complaint_photo_test.used_transactions(profile_id uuid NOT NULL REFERENCES gramsetu_test_private.profiles(id), xid text NOT NULL,pid integer NOT NULL, PRIMARY KEY(profile_id,xid,pid));
CREATE TABLE gramsetu_complaint_photo_test.signed_revocations(profile_id uuid PRIMARY KEY REFERENCES gramsetu_complaint_photo_test.signed_admission(profile_id));
DO $$ DECLARE n text;BEGIN FOREACH n IN ARRAY ARRAY['signed_admission','signed_revocations','used_transactions'] LOOP
 EXECUTE format('ALTER TABLE gramsetu_complaint_photo_test.%I ENABLE ROW LEVEL SECURITY',n);
 EXECUTE format('REVOKE ALL ON gramsetu_complaint_photo_test.%I FROM PUBLIC,anonymous,authenticated,gs_test_complaint_photo',n);
 EXECUTE format('CREATE TRIGGER immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON gramsetu_complaint_photo_test.%I FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite()',n);
 END LOOP;END $$;
CREATE FUNCTION gramsetu_complaint_photo_test.lock_signed_revoke() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$BEGIN PERFORM 1 FROM gramsetu_complaint_photo_test.signed_admission WHERE profile_id=NEW.profile_id FOR UPDATE;RETURN NEW;END $$;
CREATE TRIGGER lock_signed_revoke BEFORE INSERT ON gramsetu_complaint_photo_test.signed_revocations FOR EACH ROW EXECUTE FUNCTION gramsetu_complaint_photo_test.lock_signed_revoke();
CREATE FUNCTION gramsetu_complaint_photo_test.binding() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE m jsonb;b gramsetu_complaint_photo_test.signed_admission;p gramsetu_test_private.profiles;rv bytea;ap bytea;msg text;
BEGIN
 IF session_user<>'gs_test_complaint_photo' THEN RAISE EXCEPTION 'photo lane denied' USING ERRCODE='42501';END IF;
 m:=gramsetu_complaint_photo_test.profile_current(session_user);
 SELECT * INTO b FROM gramsetu_complaint_photo_test.signed_admission WHERE profile_id=(m->>'profile_id')::uuid FOR SHARE;
 IF b.profile_id IS NULL OR b.expires_epoch<=floor(extract(epoch FROM clock_timestamp())) OR b.expires_epoch>(m->>'valid_until')::bigint OR encode(sha256(b.key_material),'hex') IS DISTINCT FROM m->'lanes'->session_user->>'key_sha256' OR EXISTS(SELECT 1 FROM gramsetu_complaint_photo_test.signed_revocations WHERE profile_id=b.profile_id) THEN RAISE EXCEPTION 'photo admission denied' USING ERRCODE='42501';END IF;
 SELECT * INTO STRICT p FROM gramsetu_test_private.profiles WHERE id=b.profile_id FOR SHARE;
 SELECT key_material INTO STRICT rv FROM gramsetu_test_private.authority_keys WHERE id=p.reviewer_key_id FOR SHARE;
 SELECT key_material INTO STRICT ap FROM gramsetu_test_private.authority_keys WHERE id=p.approver_key_id FOR SHARE;
 msg:='GS-TEST-COMPLAINT-PHOTO-ADMISSION-v1|'||(m->>'profile_sha256')||'|'||session_user||'|'||b.ticket_id::text||'|'||b.expires_epoch::text;
 IF encode(gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),rv,'sha256'),'hex') IS DISTINCT FROM b.reviewer_mac OR encode(gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),ap,'sha256'),'hex') IS DISTINCT FROM b.approver_mac THEN RAISE EXCEPTION 'photo admission proof denied' USING ERRCODE='42501';END IF;
 RETURN m||jsonb_build_object('ticket_id',b.ticket_id);
END $$;
CREATE FUNCTION gramsetu_complaint_photo_runtime.challenge() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE m jsonb:=gramsetu_complaint_photo_test.binding();l jsonb:=m->'lanes'->session_user;
BEGIN RETURN jsonb_build_object('profile_sha256',m->>'profile_sha256','deployment_id',m->>'deployment_id','project',m->>'project','branch',m->>'branch','database',m->>'database','lane',session_user,'key_id',l->>'key_id','transport_review_sha256',l->>'transport_review_sha256','role_review_sha256',l->>'role_review_sha256','allowlist_sha256',l->>'allowlist_sha256','xid',pg_current_xact_id()::text,'pid',pg_backend_pid(),'ticket_id',m->>'ticket_id');END $$;
-- One exact typed operation per transaction. Argument canonical digest bound to
-- profile/ticket/current authenticated actor/session hash, challenge xid and pid.
CREATE FUNCTION gramsetu_complaint_photo_runtime.execute(p_actor uuid,p_session_sha text,p_ticket uuid,p_operation text,p_args jsonb,p_expiry bigint,p_mac text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE m jsonb:=gramsetu_complaint_photo_test.binding();l jsonb:=m->'lanes'->session_user;k bytea;now_s bigint:=floor(extract(epoch FROM clock_timestamp()));msg text;h text;r jsonb;prev text;
BEGIN
 IF p_actor IS NULL OR NOT gramsetu_test_private.synthetic_actor_current(p_actor) OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements_text(l->'actors') a WHERE a=p_actor::text) OR p_ticket::text IS DISTINCT FROM m->>'ticket_id' OR coalesce(p_session_sha,'')!~'^[a-f0-9]{64}$' OR coalesce(p_mac,'')!~'^[a-f0-9]{64}$' OR p_expiry IS NULL OR p_expiry<=now_s OR p_expiry>now_s+20 OR jsonb_typeof(p_args) IS DISTINCT FROM 'object' OR length(p_args::text)>1000 OR coalesce(p_operation,'') NOT IN('CREATE','AUTHORIZE_UPLOAD','COMMIT','LIST','AUTHORIZE_READ') THEN RAISE EXCEPTION 'photo proof denied' USING ERRCODE='42501';END IF;
 h:=encode(sha256(convert_to(gramsetu_actor_private.canonical_arg(p_args),'UTF8')),'hex');
 SELECT key_material INTO STRICT k FROM gramsetu_complaint_photo_test.signed_admission WHERE profile_id=(m->>'profile_id')::uuid FOR SHARE;
 msg:='GS-TEST-COMPLAINT-PHOTO-v1|'||(m->>'profile_sha256')||'|'||(m->>'deployment_id')||'|'||(m->>'project')||'|'||(m->>'branch')||'|'||(m->>'database')||'|'||session_user||'|'||(l->>'key_id')||'|'||(l->>'transport_review_sha256')||'|'||(l->>'role_review_sha256')||'|'||(l->>'allowlist_sha256')||'|'||pg_current_xact_id()::text||'|'||pg_backend_pid()::text||'|'||p_actor::text||'|'||p_session_sha||'|'||p_ticket::text||'|'||p_operation||'|'||h||'|'||p_expiry::text;
 IF gramsetu_actor_crypto.digest(gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),k,'sha256'),'sha256')<>gramsetu_actor_crypto.digest(decode(p_mac,'hex'),'sha256') THEN RAISE EXCEPTION 'photo MAC denied' USING ERRCODE='42501';END IF;
 -- The reviewed role has no direct consumption-table privilege. One successful
 -- invocation consumes this native transaction even if another exact valid
 -- MAC for a different operation is subsequently presented. Failed calls roll
 -- back consumption with the statement; fresh transactions retain ordinary
 -- intent/receipt idempotence. No automatic purge in this disposable TEST lane.
 INSERT INTO gramsetu_complaint_photo_test.used_transactions(profile_id,xid,pid)
 VALUES((m->>'profile_id')::uuid,pg_current_xact_id()::text,pg_backend_pid()) ON CONFLICT DO NOTHING;
 IF NOT FOUND THEN RAISE EXCEPTION 'photo transaction already consumed' USING ERRCODE='42501'; END IF;
 -- No trust in caller-set claims: overwrite only within SECURITY DEFINER,
 -- reset before return; statement abort rolls back transaction-local change.
 prev:=current_setting('request.jwt.claim.sub',true);PERFORM set_config('request.jwt.claim.sub',p_actor::text,true);
 IF p_operation='CREATE' AND (SELECT count(*) FROM jsonb_object_keys(p_args))=5 AND p_args?&ARRAY['requestId','mime','byteCount','sha256','confirmed'] AND jsonb_typeof(p_args->'confirmed')='boolean' THEN
 r:=gramsetu_complaint_photo_test.create_intent(p_ticket,(p_args->>'requestId')::uuid,p_args->>'mime',(p_args->>'byteCount')::integer,p_args->>'sha256',(p_args->>'confirmed')::boolean);
 ELSIF p_operation='AUTHORIZE_UPLOAD' AND (SELECT count(*) FROM jsonb_object_keys(p_args))=1 AND p_args?'intentId' THEN r:=gramsetu_complaint_photo_test.authorize_upload(p_ticket,(p_args->>'intentId')::uuid);
 ELSIF p_operation='COMMIT' AND (SELECT count(*) FROM jsonb_object_keys(p_args))=4 AND p_args?&ARRAY['intentId','mime','byteCount','sha256'] THEN r:=gramsetu_complaint_photo_test.commit_upload(p_ticket,(p_args->>'intentId')::uuid,p_args->>'sha256',p_args->>'mime',(p_args->>'byteCount')::integer);
 ELSIF p_operation='LIST' AND p_args='{}'::jsonb THEN r:=gramsetu_complaint_photo_test.list_receipts(p_ticket);
 ELSIF p_operation='AUTHORIZE_READ' AND (SELECT count(*) FROM jsonb_object_keys(p_args))=1 AND p_args?'receiptId' THEN r:=gramsetu_complaint_photo_test.authorize_read(p_ticket,(p_args->>'receiptId')::uuid);
 ELSE RAISE EXCEPTION 'photo exact typed args denied' USING ERRCODE='42501';END IF;
 PERFORM set_config('request.jwt.claim.sub',coalesce(prev,''),true);RETURN r;
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA gramsetu_complaint_photo_test,gramsetu_complaint_photo_runtime FROM PUBLIC,anonymous,authenticated,gs_test_complaint_photo;
GRANT USAGE ON SCHEMA gramsetu_complaint_photo_runtime TO gs_test_complaint_photo;
GRANT EXECUTE ON FUNCTION gramsetu_complaint_photo_runtime.challenge(),gramsetu_complaint_photo_runtime.execute(uuid,text,uuid,text,jsonb,bigint,text) TO gs_test_complaint_photo;
COMMIT;
