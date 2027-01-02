-- Detached independently signed TEST lane. No LIVE grants, no raw caller actor GUC.
BEGIN;
DO $$ BEGIN
 IF current_database()!~'^gramsetu_stock_test_[a-f0-9]{12}$' OR EXISTS(SELECT 1 FROM gramsetu_test_private.profiles) OR gramsetu_actor_private.reviewed_actor_wiring() OR gramsetu_ops_private.reviewed_wiring() OR gramsetu_actor_private.live_core_cutover_enabled() THEN RAISE EXCEPTION 'closed TEST baseline required'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('gramsetu_test_private.profile_current(text)') AND encode(sha256(convert_to(pg_get_functiondef(oid),'UTF8')),'hex')='47ef3f5947341122e349473c32037b651240a2cb6f477360ffee7383c14620e3' AND pg_get_userbyid(proowner)='postgres') THEN RAISE EXCEPTION 'profile predecessor drift'; END IF;
END $$;
CREATE ROLE gs_test_title_finance NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE ROLE gs_test_title_ops NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE SCHEMA gramsetu_franchise_title_test;
REVOKE ALL ON SCHEMA gramsetu_franchise_title_test FROM PUBLIC,anonymous,authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA gramsetu_franchise_title_test REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
CREATE SCHEMA gramsetu_franchise_title_runtime;
REVOKE ALL ON SCHEMA gramsetu_franchise_title_runtime FROM PUBLIC,anonymous,authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA gramsetu_franchise_title_runtime REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
DO $$ DECLARE d text;c text;BEGIN
 d:=pg_get_functiondef('gramsetu_test_private.profile_current(text)'::regprocedure);
 c:=replace(d,'gramsetu_test_private.profile_current(p_lane text)','gramsetu_franchise_title_test.profile_current(p_lane text)');
 IF c=d OR c!~'p_lane NOT IN\(' THEN RAISE EXCEPTION 'profile clone mismatch';END IF;
 c:=regexp_replace(c,'p_lane NOT IN\([^)]*\)','p_lane NOT IN(''gs_test_title_finance'',''gs_test_title_ops'')');
 IF c!~'p_lane NOT IN\(''gs_test_title_finance'',''gs_test_title_ops''\)' THEN RAISE EXCEPTION 'lane mismatch';END IF;EXECUTE c;
END $$;
CREATE TABLE gramsetu_franchise_title_test.signed_admission(
 profile_id uuid REFERENCES gramsetu_test_private.profiles(id),lane text CHECK(lane IN('gs_test_title_finance','gs_test_title_ops')),
 purchase_id uuid NOT NULL REFERENCES marketplace.city_commercial_wholesale_purchase_evidence(id),
 review_id uuid NOT NULL REFERENCES marketplace.city_commercial_franchise_retail_reviews(id),
 key_material bytea NOT NULL CHECK(octet_length(key_material)=32),expires_epoch bigint NOT NULL,
 reviewer_mac text NOT NULL CHECK(reviewer_mac~'^[a-f0-9]{64}$'),approver_mac text NOT NULL CHECK(approver_mac~'^[a-f0-9]{64}$'),
 PRIMARY KEY(profile_id,lane));
CREATE TABLE gramsetu_franchise_title_test.used_transactions(profile_id uuid NOT NULL REFERENCES gramsetu_test_private.profiles(id), xid text NOT NULL,pid integer NOT NULL, PRIMARY KEY(profile_id,xid,pid));
CREATE TABLE gramsetu_franchise_title_test.signed_revocations(profile_id uuid NOT NULL,lane text NOT NULL,PRIMARY KEY(profile_id,lane),FOREIGN KEY(profile_id,lane) REFERENCES gramsetu_franchise_title_test.signed_admission(profile_id,lane));
CREATE TABLE gramsetu_franchise_title_test.finance_confirmation(profile_id uuid NOT NULL REFERENCES gramsetu_test_private.profiles(id),profile_sha256 text NOT NULL CHECK(profile_sha256~'^[a-f0-9]{64}$'),purchase_id uuid NOT NULL UNIQUE REFERENCES marketplace.city_commercial_wholesale_purchase_evidence(id),review_id uuid NOT NULL REFERENCES marketplace.city_commercial_franchise_retail_reviews(id),actor uuid NOT NULL REFERENCES neon_auth."user"(id),request_id uuid NOT NULL, PRIMARY KEY(profile_id,purchase_id,review_id), UNIQUE(actor,request_id),confirmed_at timestamptz NOT NULL DEFAULT clock_timestamp());
CREATE TABLE gramsetu_franchise_title_test.dispatch_intents(
 scope_sha256 text NOT NULL CHECK(scope_sha256~'^[a-f0-9]{64}$'),profile_id uuid NOT NULL REFERENCES gramsetu_test_private.profiles(id),
 purchase_id uuid NOT NULL REFERENCES marketplace.city_commercial_wholesale_purchase_evidence(id),review_id uuid NOT NULL REFERENCES marketplace.city_commercial_franchise_retail_reviews(id),
 actor uuid NOT NULL REFERENCES neon_auth."user"(id),operation text NOT NULL CHECK(operation IN('CONFIRM_PAID_REVIEW','APPROVE_RETAIL','CONVERT_TITLE')),request_id uuid NOT NULL,PRIMARY KEY(scope_sha256,operation),UNIQUE(profile_id,purchase_id,review_id,operation),UNIQUE(actor,request_id));
CREATE TABLE gramsetu_franchise_title_test.dispatch_acks(scope_sha256 text NOT NULL,operation text NOT NULL,PRIMARY KEY(scope_sha256,operation),FOREIGN KEY(scope_sha256,operation) REFERENCES gramsetu_franchise_title_test.dispatch_intents(scope_sha256,operation));
DO $$ DECLARE n text;BEGIN FOREACH n IN ARRAY ARRAY['signed_admission','signed_revocations','used_transactions','finance_confirmation','dispatch_intents','dispatch_acks'] LOOP
 EXECUTE format('ALTER TABLE gramsetu_franchise_title_test.%I ENABLE ROW LEVEL SECURITY',n);
 EXECUTE format('REVOKE ALL ON gramsetu_franchise_title_test.%I FROM PUBLIC,anonymous,authenticated,gs_test_title_finance,gs_test_title_ops',n);
 EXECUTE format('CREATE TRIGGER immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON gramsetu_franchise_title_test.%I FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite()',n);
 END LOOP;END $$;
CREATE FUNCTION gramsetu_franchise_title_test.lock_signed_revoke() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$BEGIN PERFORM 1 FROM gramsetu_franchise_title_test.signed_admission WHERE profile_id=NEW.profile_id AND lane=NEW.lane FOR UPDATE;RETURN NEW;END $$;
CREATE TRIGGER lock_signed_revoke BEFORE INSERT ON gramsetu_franchise_title_test.signed_revocations FOR EACH ROW EXECUTE FUNCTION gramsetu_franchise_title_test.lock_signed_revoke();
CREATE FUNCTION gramsetu_franchise_title_test.binding() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE m jsonb;b gramsetu_franchise_title_test.signed_admission;other_lane gramsetu_franchise_title_test.signed_admission;item gramsetu_franchise_title_test.signed_admission;p gramsetu_test_private.profiles;rv bytea;ap bytea;msg text;seen integer:=0;
BEGIN
 IF session_user NOT IN('gs_test_title_finance','gs_test_title_ops') THEN RAISE EXCEPTION 'title lane denied' USING ERRCODE='42501';END IF;
 m:=gramsetu_franchise_title_test.profile_current(session_user);
 SELECT * INTO STRICT p FROM gramsetu_test_private.profiles WHERE id=(m->>'profile_id')::uuid FOR SHARE;
 SELECT key_material INTO STRICT rv FROM gramsetu_test_private.authority_keys WHERE id=p.reviewer_key_id FOR SHARE;
 SELECT key_material INTO STRICT ap FROM gramsetu_test_private.authority_keys WHERE id=p.approver_key_id FOR SHARE;
 -- Both admissions are locked in deterministic lane order, verified against
 -- the same current profile authorities, independently keyed and exact packet.
 FOR item IN SELECT * FROM gramsetu_franchise_title_test.signed_admission WHERE profile_id=p.id ORDER BY lane FOR SHARE LOOP
  seen:=seen+1;
  IF item.expires_epoch<=floor(extract(epoch FROM clock_timestamp())) OR item.expires_epoch>(m->>'valid_until')::bigint
   OR item.key_material IN(rv,ap) OR m->'lanes'->item.lane->>'allowlist_sha256' IS DISTINCT FROM gramsetu_actor_private.effective_allowlist_sha(item.lane) OR encode(sha256(item.key_material),'hex') IS DISTINCT FROM m->'lanes'->item.lane->>'key_sha256'
   OR EXISTS(SELECT 1 FROM gramsetu_franchise_title_test.signed_revocations WHERE profile_id=item.profile_id AND lane=item.lane)
   THEN RAISE EXCEPTION 'title admission denied' USING ERRCODE='42501';END IF;
  msg:='GS-TEST-FRANCHISE-TITLE-ADMISSION-v3|'||(m->>'profile_sha256')||'|'||item.lane||'|'||item.purchase_id::text||'|'||item.review_id::text||'|'||item.expires_epoch::text;
  IF encode(gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),rv,'sha256'),'hex') IS DISTINCT FROM item.reviewer_mac OR encode(gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),ap,'sha256'),'hex') IS DISTINCT FROM item.approver_mac THEN RAISE EXCEPTION 'title admission proof denied' USING ERRCODE='42501';END IF;
  IF item.lane=session_user THEN b:=item;ELSE other_lane:=item;END IF;
 END LOOP;
 IF seen<>2 OR b.profile_id IS NULL OR other_lane.profile_id IS NULL OR (b.purchase_id,b.review_id) IS DISTINCT FROM (other_lane.purchase_id,other_lane.review_id) OR b.key_material=other_lane.key_material THEN RAISE EXCEPTION 'title independent exact scope denied' USING ERRCODE='42501';END IF;
 RETURN m||jsonb_build_object('purchase_id',b.purchase_id,'review_id',b.review_id);
END $$;
CREATE FUNCTION gramsetu_franchise_title_runtime.challenge() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE m jsonb:=gramsetu_franchise_title_test.binding();l jsonb:=m->'lanes'->session_user;
BEGIN RETURN jsonb_build_object('profile_sha256',m->>'profile_sha256','deployment_id',m->>'deployment_id','project',m->>'project','branch',m->>'branch','database',m->>'database','lane',session_user,'key_id',l->>'key_id','transport_review_sha256',l->>'transport_review_sha256','role_review_sha256',l->>'role_review_sha256','allowlist_sha256',l->>'allowlist_sha256','xid',pg_current_xact_id()::text,'pid',pg_backend_pid(),'purchase_id',m->>'purchase_id','review_id',m->>'review_id');END $$;
-- A session change must not replace an unacknowledged original operation.
-- Match exact committed canonical actor/request; mere state or another
-- operation's result is not evidence of disposition. The unique global
-- constraint also fences two concurrent preparations. No automatic retries,
-- cancellation, deletion or reassignment of a global intent are granted.
CREATE FUNCTION gramsetu_franchise_title_test.exact_result_current(i gramsetu_franchise_title_test.dispatch_intents,p_profile_sha text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT CASE i.operation
 WHEN 'CONFIRM_PAID_REVIEW' THEN EXISTS(SELECT 1 FROM gramsetu_franchise_title_test.finance_confirmation f WHERE f.profile_id=i.profile_id AND f.profile_sha256=p_profile_sha AND f.purchase_id=i.purchase_id AND f.review_id=i.review_id AND f.actor=i.actor AND f.request_id=i.request_id)
 WHEN 'APPROVE_RETAIL' THEN EXISTS(SELECT 1 FROM marketplace.city_commercial_franchise_retail_approvals a WHERE a.review_id=i.review_id AND a.approved_by=i.actor AND a.request_id=i.request_id)
 WHEN 'CONVERT_TITLE' THEN EXISTS(SELECT 1 FROM marketplace.city_commercial_wholesale_title_conversions t WHERE t.purchase_id=i.purchase_id AND t.approved_by=i.actor AND t.request_id=i.request_id)
 ELSE false END
$$;
CREATE FUNCTION gramsetu_franchise_title_test.unresolved_global(p_profile uuid,p_purchase uuid,p_review uuid,p_profile_sha text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT EXISTS(SELECT 1 FROM gramsetu_franchise_title_test.dispatch_intents i WHERE i.profile_id=p_profile AND i.purchase_id=p_purchase AND i.review_id=p_review AND NOT EXISTS(SELECT 1 FROM gramsetu_franchise_title_test.dispatch_acks a WHERE a.scope_sha256=i.scope_sha256 AND a.operation=i.operation) AND NOT gramsetu_franchise_title_test.exact_result_current(i,p_profile_sha))
$$;
CREATE FUNCTION gramsetu_franchise_title_runtime.execute(p_actor uuid,p_session_sha text,p_purchase uuid,p_review uuid,p_operation text,p_args jsonb,p_expiry bigint,p_mac text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE m jsonb:=gramsetu_franchise_title_test.binding();l jsonb:=m->'lanes'->session_user;k bytea;now_s bigint:=floor(extract(epoch FROM clock_timestamp()));msg text;h text;out jsonb;prev text;
 p marketplace.city_commercial_wholesale_purchase_evidence;r marketplace.city_commercial_franchise_retail_reviews;f gramsetu_franchise_title_test.finance_confirmation; req uuid; result_id uuid; scope_sha text; role_name text; path_name text; target_op text; pending gramsetu_franchise_title_test.dispatch_intents;
BEGIN
 IF p_actor IS NULL OR NOT gramsetu_test_private.synthetic_actor_current(p_actor) OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements_text(l->'actors') a WHERE a=p_actor::text)
 OR p_purchase::text IS DISTINCT FROM m->>'purchase_id' OR p_review::text IS DISTINCT FROM m->>'review_id'
 OR coalesce(p_session_sha,'')!~'^[a-f0-9]{64}$' OR coalesce(p_mac,'')!~'^[a-f0-9]{64}$' OR p_expiry IS NULL OR p_expiry<=now_s OR p_expiry>now_s+20
 OR jsonb_typeof(p_args) IS DISTINCT FROM 'object' OR length(p_args::text)>400
 OR (session_user='gs_test_title_finance' AND coalesce(p_operation,'') NOT IN('ADMIT','READ','PREPARE','ACK','CONFIRM_PAID_REVIEW'))
 OR (session_user='gs_test_title_ops' AND coalesce(p_operation,'') NOT IN('ADMIT','READ','PREPARE','ACK','APPROVE_RETAIL','CONVERT_TITLE')) THEN RAISE EXCEPTION 'title proof denied' USING ERRCODE='42501';END IF;
 h:=encode(sha256(convert_to(gramsetu_actor_private.canonical_arg(p_args),'UTF8')),'hex');
 SELECT key_material INTO STRICT k FROM gramsetu_franchise_title_test.signed_admission WHERE profile_id=(m->>'profile_id')::uuid AND lane=session_user FOR SHARE;
 msg:='GS-TEST-FRANCHISE-TITLE-v3|'||(m->>'profile_sha256')||'|'||(m->>'deployment_id')||'|'||(m->>'project')||'|'||(m->>'branch')||'|'||(m->>'database')||'|'||session_user||'|'||(l->>'key_id')||'|'||(l->>'transport_review_sha256')||'|'||(l->>'role_review_sha256')||'|'||(l->>'allowlist_sha256')||'|'||pg_current_xact_id()::text||'|'||pg_backend_pid()::text||'|'||p_actor::text||'|'||p_session_sha||'|'||p_purchase::text||'|'||p_review::text||'|'||p_operation||'|'||h||'|'||p_expiry::text;
 IF gramsetu_actor_crypto.digest(gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),k,'sha256'),'sha256')<>gramsetu_actor_crypto.digest(decode(p_mac,'hex'),'sha256') THEN RAISE EXCEPTION 'title MAC denied' USING ERRCODE='42501';END IF;
 INSERT INTO gramsetu_franchise_title_test.used_transactions(profile_id,xid,pid) VALUES((m->>'profile_id')::uuid,pg_current_xact_id()::text,pg_backend_pid()) ON CONFLICT DO NOTHING;
 IF NOT FOUND THEN RAISE EXCEPTION 'title transaction already consumed' USING ERRCODE='42501'; END IF;
 SELECT * INTO p FROM marketplace.city_commercial_wholesale_purchase_evidence WHERE id=p_purchase AND mode='test' AND title_authorized AND revoked_at IS NULL AND evidence_verified_at<=clock_timestamp() AND expires_at>clock_timestamp();
 SELECT * INTO r FROM marketplace.city_commercial_franchise_retail_reviews WHERE id=p_review AND mode='test' AND retail_authorized AND revoked_at IS NULL AND expires_at>clock_timestamp();
 IF p.id IS NULL OR r.id IS NULL OR p.franchise_merchant_scope_id<>r.merchant_scope_id OR p.source_offer_scope_id::text IS DISTINCT FROM m->>'offer_scope_id'
 OR NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_actor_activations a WHERE a.id=r.franchise_activation_id AND a.organisation_id=p.franchise_organisation_id)
 OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles x WHERE x.user_id=p_actor AND x.platform_role=CASE WHEN session_user='gs_test_title_finance' THEN 'FINANCE' ELSE 'OPERATIONS_ADMIN' END AND x.revoked_at IS NULL)
 OR EXISTS(SELECT 1 FROM marketplace.organisation_members x WHERE x.user_id=p_actor AND x.organisation_id IN(p.seller_organisation_id,p.franchise_organisation_id) AND x.membership_status='ACTIVE')
 OR (session_user='gs_test_title_finance' AND p_actor<>p.finance_verified_by) OR (session_user='gs_test_title_ops' AND (p_actor=p.finance_verified_by OR p_actor=r.verifier_id))
 THEN RAISE EXCEPTION 'title actor or reviewed packet denied' USING ERRCODE='42501';END IF;
 role_name:=CASE WHEN session_user='gs_test_title_finance' THEN 'FINANCE' ELSE 'OPS' END;
 path_name:=CASE WHEN role_name='FINANCE' THEN '/workspace/ops/franchise-title-finance' ELSE '/workspace/ops/franchise-title-ops' END;
 scope_sha:=encode(sha256(convert_to('GS-TEST-TITLE-SCOPE-v3|'||(m->>'profile_sha256')||'|'||p.id::text||'|'||r.id::text||'|'||role_name||'|'||path_name||'|'||p_actor::text||'|'||p_session_sha,'UTF8')),'hex');
 IF p_operation='ADMIT' AND p_args='{}'::jsonb THEN
  RETURN jsonb_build_object('testOnly',true,'actor',p_actor,'role',role_name,'path',path_name,'scopeSha256',scope_sha,'readbackOnly',EXISTS(SELECT 1 FROM gramsetu_franchise_title_test.dispatch_intents i WHERE i.scope_sha256=scope_sha AND NOT EXISTS(SELECT 1 FROM gramsetu_franchise_title_test.dispatch_acks a WHERE a.scope_sha256=i.scope_sha256 AND a.operation=i.operation)) OR gramsetu_franchise_title_test.unresolved_global((m->>'profile_id')::uuid,p.id,r.id,m->>'profile_sha256'));
 END IF;
 IF p_operation='READ' AND p_args='{}'::jsonb THEN
  -- Bounded projection; never expose private evidence hashes/references, keys or payment IDs.
  RETURN jsonb_build_object('testOnly',true,'scopeSha256',scope_sha,'quantity',p.accepted_quantity,'paidMinor',p.paid_minor,'currency','INR','financeConfirmed',EXISTS(SELECT 1 FROM gramsetu_franchise_title_test.finance_confirmation WHERE profile_id=(m->>'profile_id')::uuid AND profile_sha256=m->>'profile_sha256' AND purchase_id=p.id AND review_id=r.id),'retailApproved',EXISTS(SELECT 1 FROM marketplace.city_commercial_franchise_retail_approvals WHERE review_id=r.id),'titleConverted',EXISTS(SELECT 1 FROM marketplace.city_commercial_wholesale_title_conversions WHERE purchase_id=p.id));
 END IF;
 -- Pre-dispatch reservation is committed in a separate signed transaction.
 -- Only an exact acknowledged canonical result clears the readback-only latch.
 IF p_operation IN('PREPARE','ACK') THEN
  IF (SELECT count(*) FROM jsonb_object_keys(p_args))<>2 OR NOT p_args?&ARRAY['operation','requestId'] OR coalesce(p_args->>'requestId','')!~'^[a-f0-9-]{36}$' THEN RAISE EXCEPTION 'title dispatch exact args denied' USING ERRCODE='42501';END IF;
  target_op:=p_args->>'operation'; req:=(p_args->>'requestId')::uuid;
  IF (role_name='FINANCE' AND target_op IS DISTINCT FROM 'CONFIRM_PAID_REVIEW') OR (role_name='OPS' AND coalesce(target_op,'') NOT IN('APPROVE_RETAIL','CONVERT_TITLE')) THEN RAISE EXCEPTION 'title dispatch role denied' USING ERRCODE='42501';END IF;
  -- Serialize preparation across one signed actor/scope, no new caller grant.
  PERFORM 1 FROM neon_auth."user" WHERE id=p_actor FOR UPDATE;
  SELECT * INTO pending FROM gramsetu_franchise_title_test.dispatch_intents WHERE scope_sha256=scope_sha AND operation=target_op;
  IF p_operation='PREPARE' THEN
   IF target_op IN('APPROVE_RETAIL','CONVERT_TITLE') AND NOT EXISTS(SELECT 1 FROM gramsetu_franchise_title_test.finance_confirmation WHERE profile_id=(m->>'profile_id')::uuid AND profile_sha256=m->>'profile_sha256' AND purchase_id=p.id AND review_id=r.id AND actor=p.finance_verified_by) THEN RAISE EXCEPTION 'title independent Finance confirmation first' USING ERRCODE='42501';END IF;
   IF target_op='CONVERT_TITLE' AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_franchise_retail_approvals WHERE review_id=r.id AND approved_by=p_actor) THEN RAISE EXCEPTION 'title retail approval first' USING ERRCODE='42501';END IF;
   IF pending.scope_sha256 IS NOT NULL THEN
    IF pending.request_id<>req THEN RAISE EXCEPTION 'title conflicting dispatch' USING ERRCODE='22023';END IF;
   ELSE
    -- Same operation is globally immutable, across all sessions (including
    -- after ACK). No fresh-cookie recreation or duplicate canonical attempt.
    IF EXISTS(SELECT 1 FROM gramsetu_franchise_title_test.dispatch_intents i WHERE i.profile_id=(m->>'profile_id')::uuid AND i.purchase_id=p.id AND i.review_id=r.id AND i.operation=target_op) THEN RAISE EXCEPTION 'title global operation already prepared, readback only' USING ERRCODE='42501';END IF;
    IF gramsetu_franchise_title_test.unresolved_global((m->>'profile_id')::uuid,p.id,r.id,m->>'profile_sha256') OR EXISTS(SELECT 1 FROM gramsetu_franchise_title_test.dispatch_intents i WHERE i.scope_sha256=scope_sha AND NOT EXISTS(SELECT 1 FROM gramsetu_franchise_title_test.dispatch_acks a WHERE a.scope_sha256=i.scope_sha256 AND a.operation=i.operation)) THEN RAISE EXCEPTION 'title unresolved dispatch, readback only' USING ERRCODE='42501';END IF;
    -- Unique profile/purchase/review/operation covers a competing actor or
    -- concurrent transaction even if its snapshot observed no prior intent.
    INSERT INTO gramsetu_franchise_title_test.dispatch_intents VALUES(scope_sha,(m->>'profile_id')::uuid,p.id,r.id,p_actor,target_op,req)
      ON CONFLICT(profile_id,purchase_id,review_id,operation) DO NOTHING;
    IF NOT FOUND THEN RAISE EXCEPTION 'title global operation already prepared, readback only' USING ERRCODE='42501';END IF;
   END IF;
   RETURN jsonb_build_object('testOnly',true,'scopeSha256',scope_sha,'state','PREPARED');
  END IF;
  IF pending.scope_sha256 IS NULL OR pending.request_id<>req THEN RAISE EXCEPTION 'title ack scope denied' USING ERRCODE='42501';END IF;
  IF NOT gramsetu_franchise_title_test.exact_result_current(pending,m->>'profile_sha256') THEN RAISE EXCEPTION 'title ack native result missing' USING ERRCODE='42501';END IF;
  INSERT INTO gramsetu_franchise_title_test.dispatch_acks VALUES(scope_sha,target_op) ON CONFLICT DO NOTHING;
  RETURN jsonb_build_object('testOnly',true,'scopeSha256',scope_sha,'state','ACKNOWLEDGED');
 END IF;
 IF (SELECT count(*) FROM jsonb_object_keys(p_args))<>2 OR NOT p_args?&ARRAY['requestId','confirmed'] OR p_args->'confirmed' IS DISTINCT FROM 'true'::jsonb OR coalesce(p_args->>'requestId','')!~'^[a-f0-9-]{36}$' THEN RAISE EXCEPTION 'title exact confirmation required' USING ERRCODE='42501';END IF;
 req:=(p_args->>'requestId')::uuid;
 SELECT * INTO pending FROM gramsetu_franchise_title_test.dispatch_intents WHERE scope_sha256=scope_sha AND operation=p_operation AND profile_id=(m->>'profile_id')::uuid AND purchase_id=p.id AND review_id=r.id AND actor=p_actor FOR SHARE;
 IF pending.scope_sha256 IS NULL THEN RAISE EXCEPTION 'title prepared dispatch missing' USING ERRCODE='42501';END IF;
 IF pending.request_id<>req THEN RAISE EXCEPTION 'title dispatch request changed' USING ERRCODE='22023';END IF;
 IF p_operation='CONFIRM_PAID_REVIEW' THEN
  -- The exact packet is independently prepared; the signed Finance action does
  -- not write/change evidence, claim payment, or move money or stock.
  PERFORM 1 FROM marketplace.city_commercial_franchise_retail_reviews WHERE id=r.id AND mode='test' AND retail_authorized AND revoked_at IS NULL AND expires_at>clock_timestamp() AND merchant_scope_id=p.franchise_merchant_scope_id FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'title retail review stale' USING ERRCODE='42501';END IF;
  PERFORM 1 FROM marketplace.city_commercial_wholesale_purchase_evidence WHERE id=p.id AND revoked_at IS NULL AND expires_at>clock_timestamp() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'title evidence stale' USING ERRCODE='42501';END IF;
  PERFORM 1 FROM marketplace.platform_roles WHERE user_id=p_actor AND platform_role='FINANCE' AND revoked_at IS NULL FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'title finance role revoked' USING ERRCODE='42501';END IF;
  SELECT * INTO f FROM gramsetu_franchise_title_test.finance_confirmation WHERE purchase_id=p.id;
  IF FOUND AND (f.actor<>p_actor OR f.request_id<>req OR f.profile_id<>(m->>'profile_id')::uuid OR f.profile_sha256<>m->>'profile_sha256' OR f.review_id<>r.id) THEN RAISE EXCEPTION 'title conflicting confirmation replay' USING ERRCODE='22023';END IF;
  IF NOT FOUND THEN INSERT INTO gramsetu_franchise_title_test.finance_confirmation(profile_id,profile_sha256,purchase_id,review_id,actor,request_id) VALUES((m->>'profile_id')::uuid,m->>'profile_sha256',p.id,r.id,p_actor,req);END IF;
  RETURN jsonb_build_object('testOnly',true,'scopeSha256',scope_sha,'state','FINANCE_CONFIRMED');
 END IF;
 SELECT * INTO f FROM gramsetu_franchise_title_test.finance_confirmation WHERE profile_id=(m->>'profile_id')::uuid AND profile_sha256=m->>'profile_sha256' AND purchase_id=p.id AND review_id=r.id AND actor=p.finance_verified_by FOR SHARE;
 IF NOT FOUND OR f.actor=p_actor THEN RAISE EXCEPTION 'title independent Finance confirmation first' USING ERRCODE='42501';END IF;
 prev:=current_setting('request.jwt.claim.sub',true);PERFORM set_config('request.jwt.claim.sub',p_actor::text,true);
 IF p_operation='APPROVE_RETAIL' THEN
  result_id:=marketplace.approve_city_commercial_franchise_retail(r.id,req,true);
  IF result_id IS NULL THEN RAISE EXCEPTION 'title retail approval missing';END IF;
  out:=jsonb_build_object('testOnly',true,'scopeSha256',scope_sha,'state','RETAIL_APPROVED');
 ELSIF p_operation='CONVERT_TITLE' THEN
  IF NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_franchise_retail_approvals WHERE review_id=r.id AND approved_by=p_actor) THEN RAISE EXCEPTION 'title retail approval first' USING ERRCODE='42501';END IF;
  result_id:=marketplace.convert_city_commercial_wholesale_title(p.id,req,true);
  IF result_id IS NULL THEN RAISE EXCEPTION 'title conversion missing';END IF;
  out:=jsonb_build_object('testOnly',true,'scopeSha256',scope_sha,'state','TITLE_CONVERTED');
 ELSE RAISE EXCEPTION 'title action denied' USING ERRCODE='42501';END IF;
 PERFORM set_config('request.jwt.claim.sub',coalesce(prev,''),true);RETURN out;
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA gramsetu_franchise_title_test,gramsetu_franchise_title_runtime FROM PUBLIC,anonymous,authenticated,gs_test_title_finance,gs_test_title_ops;
GRANT USAGE ON SCHEMA gramsetu_franchise_title_runtime TO gs_test_title_finance,gs_test_title_ops;
GRANT EXECUTE ON FUNCTION gramsetu_franchise_title_runtime.challenge(),gramsetu_franchise_title_runtime.execute(uuid,text,uuid,uuid,text,jsonb,bigint,text) TO gs_test_title_finance,gs_test_title_ops;
COMMIT;
