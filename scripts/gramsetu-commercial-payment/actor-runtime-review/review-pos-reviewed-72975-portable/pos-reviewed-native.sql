-- Disposable TEST only, separate exact signed title POS read/close; no client or live grants.
BEGIN;
DO $$BEGIN IF current_database()!~'^gramsetu_stock_test_[a-f0-9]{12}$' OR gramsetu_actor_private.reviewed_actor_wiring() OR gramsetu_ops_private.reviewed_wiring() THEN RAISE EXCEPTION 'pos_review_closed' USING ERRCODE='42501'; END IF;END$$;
CREATE ROLE gs_test_pos_review NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE SCHEMA gs_pos_review_private;CREATE SCHEMA gs_pos_review_runtime;
REVOKE ALL ON SCHEMA gs_pos_review_private,gs_pos_review_runtime FROM PUBLIC,anonymous,authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA gs_pos_review_private REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA gs_pos_review_runtime REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
CREATE TABLE gs_pos_review_private.packets(
 id uuid PRIMARY KEY,allotment_id uuid NOT NULL UNIQUE REFERENCES marketplace.city_commercial_pos_test_allocations(allotment_id),
 ops_actor uuid NOT NULL,reviewer uuid NOT NULL,close_id uuid NOT NULL UNIQUE,evidence_ref uuid NOT NULL UNIQUE,evidence_sha256 text NOT NULL CHECK(evidence_sha256~'^[a-f0-9]{64}$'),
 allocated integer NOT NULL CHECK(allocated BETWEEN 1 AND 100),recorded integer NOT NULL CHECK(recorded BETWEEN 0 AND 100),counted integer NOT NULL CHECK(counted BETWEEN 0 AND 100),expires_at bigint NOT NULL,
 CHECK(recorded+counted=allocated),CHECK(reviewer<>ops_actor)
);
CREATE TABLE gs_pos_review_private.packet_revocations(packet_id uuid PRIMARY KEY REFERENCES gs_pos_review_private.packets(id));
CREATE TABLE gs_pos_review_private.profiles(
 id uuid PRIMARY KEY,actor uuid NOT NULL,session_sha text NOT NULL CHECK(session_sha~'^[a-f0-9]{64}$'),role text NOT NULL CHECK(role IN('SELLER','OPS')),operation text NOT NULL CHECK(operation IN('READ','CLOSE')),
 allotment_id uuid NOT NULL,packet_id uuid REFERENCES gs_pos_review_private.packets(id),packet_sha text NOT NULL CHECK(packet_sha~'^[a-f0-9]{64}$'),
 source_sha text NOT NULL CHECK(source_sha='72975fa90604c6e550518d8f64f4971e88adb976'),archive_sha text NOT NULL CHECK(archive_sha='03f4b68e25f1123a061949b4ebf72acdfe92c4485059fa225192f58360e26fb7'),manifest_sha text NOT NULL CHECK(manifest_sha='23d9880cd9bf99dfc9dc12f34a92b9ec9db5a9bd5c8d2b3c3b83b117b5e09241'),origin text NOT NULL CHECK(origin='https://gs-pos-reviewed.invalid'),database_name text NOT NULL,
 reviewer uuid NOT NULL,approver uuid NOT NULL,expires_at bigint NOT NULL,key bytea NOT NULL CHECK(octet_length(key)=32),reviewer_key bytea NOT NULL CHECK(octet_length(reviewer_key)=32),approver_key bytea NOT NULL CHECK(octet_length(approver_key)=32),
 reviewer_mac text NOT NULL CHECK(reviewer_mac~'^[a-f0-9]{64}$'),approver_mac text NOT NULL CHECK(approver_mac~'^[a-f0-9]{64}$'),
 CHECK(reviewer<>approver AND actor<>reviewer AND key<>reviewer_key AND key<>approver_key AND reviewer_key<>approver_key),
 CHECK((operation='READ' AND packet_id IS NULL AND packet_sha=repeat('0',64)) OR (operation='CLOSE' AND role='OPS' AND packet_id IS NOT NULL))
);
CREATE TABLE gs_pos_review_private.revocations(profile_id uuid PRIMARY KEY REFERENCES gs_pos_review_private.profiles(id));
CREATE TABLE gs_pos_review_private.used_nonce(profile_id uuid NOT NULL REFERENCES gs_pos_review_private.profiles(id),nonce uuid NOT NULL,PRIMARY KEY(profile_id,nonce));
DO $$DECLARE t text;BEGIN FOREACH t IN ARRAY ARRAY['packets','packet_revocations','profiles','revocations','used_nonce'] LOOP
 EXECUTE format('ALTER TABLE gs_pos_review_private.%I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('REVOKE ALL ON TABLE gs_pos_review_private.%I FROM PUBLIC,anonymous,authenticated,gs_test_pos_review',t);
 EXECUTE format('CREATE TRIGGER immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON gs_pos_review_private.%I FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite()',t);
END LOOP;END$$;
CREATE FUNCTION gs_pos_review_private.lock_packet_revoke() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$BEGIN PERFORM 1 FROM gs_pos_review_private.packets WHERE id=NEW.packet_id FOR UPDATE;RETURN NEW;END$$;
CREATE TRIGGER lock_packet_revoke BEFORE INSERT ON gs_pos_review_private.packet_revocations FOR EACH ROW EXECUTE FUNCTION gs_pos_review_private.lock_packet_revoke();
CREATE FUNCTION gs_pos_review_private.lock_profile_revoke() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$BEGIN PERFORM 1 FROM gs_pos_review_private.profiles WHERE id=NEW.profile_id FOR UPDATE;RETURN NEW;END$$;
CREATE TRIGGER lock_profile_revoke BEFORE INSERT ON gs_pos_review_private.revocations FOR EACH ROW EXECUTE FUNCTION gs_pos_review_private.lock_profile_revoke();
CREATE FUNCTION gs_pos_review_private.packet_digest(x gs_pos_review_private.packets) RETURNS text LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$SELECT encode(sha256(convert_to(concat_ws('|',x.id,x.allotment_id,x.ops_actor,x.reviewer,x.close_id,x.evidence_ref,x.evidence_sha256,x.allocated,x.recorded,x.counted,x.expires_at),'UTF8')),'hex')$$;
CREATE FUNCTION gs_pos_review_private.binding(pid uuid) RETURNS gs_pos_review_private.profiles LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE p gs_pos_review_private.profiles;x gs_pos_review_private.packets;n bigint:=floor(extract(epoch FROM clock_timestamp()));msg text;
BEGIN
 IF session_user<>'gs_test_pos_review' OR current_database()!~'^gramsetu_stock_test_[a-f0-9]{12}$' OR gramsetu_actor_private.reviewed_actor_wiring() OR gramsetu_ops_private.reviewed_wiring() THEN RAISE EXCEPTION 'pos_review_closed' USING ERRCODE='42501';END IF;
 SELECT * INTO p FROM gs_pos_review_private.profiles WHERE id=pid FOR SHARE;
 IF p.id IS NULL OR p.database_name<>current_database() OR p.expires_at<=n OR p.expires_at>n+300 OR EXISTS(SELECT 1 FROM gs_pos_review_private.revocations WHERE profile_id=p.id)
 OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=p.reviewer AND platform_role='VERIFIER' AND revoked_at IS NULL FOR SHARE)
 OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=p.approver AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL FOR SHARE) THEN RAISE EXCEPTION 'pos_profile_denied' USING ERRCODE='42501';END IF;
 msg:=concat_ws('|','GS-POS-PROFILE-v1',p.id,p.actor,p.session_sha,p.role,p.operation,p.allotment_id,coalesce(p.packet_id::text,'-'),p.packet_sha,p.source_sha,p.archive_sha,p.manifest_sha,p.origin,p.database_name,p.reviewer,p.approver,p.expires_at,encode(sha256(p.key),'hex'));
 IF encode(gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),p.reviewer_key,'sha256'),'hex') IS DISTINCT FROM p.reviewer_mac OR encode(gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),p.approver_key,'sha256'),'hex') IS DISTINCT FROM p.approver_mac THEN RAISE EXCEPTION 'pos_profile_denied' USING ERRCODE='42501';END IF;
 IF p.operation='CLOSE' THEN
 SELECT * INTO x FROM gs_pos_review_private.packets WHERE id=p.packet_id FOR SHARE;
 IF x.id IS NULL OR x.ops_actor<>p.actor OR x.reviewer<>p.reviewer OR x.allotment_id<>p.allotment_id OR x.expires_at<=n OR gs_pos_review_private.packet_digest(x)<>p.packet_sha OR EXISTS(SELECT 1 FROM gs_pos_review_private.packet_revocations WHERE packet_id=x.id) THEN RAISE EXCEPTION 'pos_packet_denied' USING ERRCODE='42501';END IF;
 END IF;RETURN p;
END$$;
CREATE FUNCTION gs_pos_review_runtime.challenge(pid uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE p gs_pos_review_private.profiles:=gs_pos_review_private.binding(pid);BEGIN RETURN jsonb_build_object('profile',p.id,'actor',p.actor,'session',p.session_sha,'source',p.source_sha,'archive',p.archive_sha,'manifest',p.manifest_sha,'origin',p.origin,'database',p.database_name,'xid',pg_current_xact_id()::text,'pid',pg_backend_pid());END$$;
CREATE FUNCTION gs_pos_review_runtime.execute(pid uuid,actor uuid,sid text,op text,args jsonb,nonce uuid,expiry bigint,mac text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE p gs_pos_review_private.profiles;x gs_pos_review_private.packets;z jsonb;row jsonb;r jsonb;prev text;n bigint:=floor(extract(epoch FROM clock_timestamp()));msg text;argsha text;closed_id uuid;
BEGIN
 p:=gs_pos_review_private.binding(pid);
 IF actor IS DISTINCT FROM p.actor OR sid IS DISTINCT FROM p.session_sha OR op IS NULL OR op NOT IN('LIST','CLOSE') OR (op='CLOSE' AND p.operation<>'CLOSE') OR expiry IS NULL OR expiry<=n OR expiry>least(n+20,p.expires_at) OR nonce IS NULL OR coalesce(mac,'')!~'^[a-f0-9]{64}$' OR jsonb_typeof(args) IS DISTINCT FROM 'object' OR octet_length(args::text)>2048 THEN RAISE EXCEPTION 'pos_transport_denied' USING ERRCODE='42501';END IF;
 argsha:=encode(sha256(convert_to(gramsetu_actor_private.canonical_arg(args),'UTF8')),'hex');
 msg:=concat_ws('|','GS-POS-CALL-v1',p.id,p.actor,p.session_sha,p.source_sha,p.archive_sha,p.manifest_sha,p.origin,p.database_name,pg_current_xact_id()::text,pg_backend_pid(),op,argsha,nonce,expiry);
 IF gramsetu_actor_crypto.digest(gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),p.key,'sha256'),'sha256') IS DISTINCT FROM gramsetu_actor_crypto.digest(decode(mac,'hex'),'sha256') THEN RAISE EXCEPTION 'pos_transport_denied' USING ERRCODE='42501';END IF;
 INSERT INTO gs_pos_review_private.used_nonce VALUES(p.id,nonce) ON CONFLICT DO NOTHING;IF NOT FOUND THEN RAISE EXCEPTION 'pos_nonce_consumed' USING ERRCODE='42501';END IF;
 prev:=current_setting('request.jwt.claim.sub',true);PERFORM set_config('request.jwt.claim.sub',p.actor::text,true);
 IF op='LIST' THEN
  IF args<>'{}'::jsonb THEN RAISE EXCEPTION 'pos_args_denied' USING ERRCODE='42501';END IF;
  z:=marketplace.list_my_city_commercial_pos_test_work(p.role,20);
  SELECT e INTO row FROM jsonb_array_elements(z->'rows') e WHERE e->>'allotment_id'=p.allotment_id::text;
  IF row IS NULL THEN r:=jsonb_build_object('mode','test','actor',p.actor,'role',p.role,'rows','[]'::jsonb);ELSE
   SELECT id INTO closed_id FROM marketplace.city_pos_test_closures WHERE allotment_id=p.allotment_id;
   IF p.operation='CLOSE' AND row->>'status'='COUNT_REQUIRED' AND row->>'can_reconcile'='true' THEN
    SELECT * INTO x FROM gs_pos_review_private.packets WHERE id=p.packet_id FOR SHARE;
    IF x.allocated<>(row->>'allocated_quantity')::int OR x.recorded<>(row->>'recorded_quantity')::int THEN x.id:=NULL;END IF;
   END IF;
   r:=jsonb_build_object('mode','test','actor',p.actor,'role',p.role,'rows',jsonb_build_array(jsonb_build_object('allotmentId',p.allotment_id,'productName',row->>'product_name','siteName',row->>'site_name','allocated',(row->>'allocated_quantity')::int,'recorded',(row->>'recorded_quantity')::int,'held',(row->>'held_quantity')::int,'returned',(row->>'returned_quantity')::int,'state',row->>'status','closeId',closed_id,'packet',CASE WHEN x.id IS NULL THEN NULL ELSE jsonb_build_object('packetId',x.id,'counted',x.counted,'validUntilMs',least(p.expires_at,x.expires_at)*1000) END)));
  END IF;
 ELSE
  IF args<>jsonb_build_object('packetId',p.packet_id,'confirmed',true) THEN RAISE EXCEPTION 'pos_args_denied' USING ERRCODE='42501';END IF;
  SELECT * INTO x FROM gs_pos_review_private.packets WHERE id=p.packet_id FOR SHARE;
  PERFORM 1 FROM marketplace.city_pos_stock_allotments WHERE id=x.allotment_id FOR UPDATE;
  IF EXISTS(SELECT 1 FROM marketplace.city_pos_test_closures WHERE allotment_id=x.allotment_id) THEN RAISE EXCEPTION 'pos_close_status_only' USING ERRCODE='55000';END IF;
  z:=marketplace.confirm_city_commercial_pos_test_reconciliation(x.close_id,x.allotment_id,x.allocated,x.recorded,x.counted,x.evidence_ref,x.evidence_sha256,true);
  IF z->>'id'<>x.close_id::text OR z->>'test_only'<>'true' OR z->>'payment_recorded'<>'false' OR (z->>'returned_quantity')::int<>x.counted OR (z->>'receipt_quantity')::int<>x.recorded THEN RAISE EXCEPTION 'pos_close_parity' USING ERRCODE='55000';END IF;
  r:=jsonb_build_object('status','CLOSE_RECORDED_STATUS_ONLY','mode','test','allotmentId',x.allotment_id,'packetId',x.id,'closeId',x.close_id,'returned',x.counted,'recorded',x.recorded,'paymentRecorded',false,'retryAllowed',false);
 END IF;
 PERFORM set_config('request.jwt.claim.sub',coalesce(prev,''),true);RETURN r;
END$$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA gs_pos_review_private,gs_pos_review_runtime FROM PUBLIC,anonymous,authenticated;
GRANT USAGE ON SCHEMA gs_pos_review_runtime TO gs_test_pos_review;
GRANT EXECUTE ON FUNCTION gs_pos_review_runtime.challenge(uuid),gs_pos_review_runtime.execute(uuid,uuid,text,text,jsonb,uuid,bigint,text) TO gs_test_pos_review;
COMMIT;
