-- Disposable TEST only, separate from 0184 applicant policy, no canonical changes.
BEGIN;
DO $$ BEGIN
 IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN RAISE EXCEPTION 'disposable_test_required'; END IF;
 CREATE ROLE gs_test_complaint_photo NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
END $$;
CREATE SCHEMA gramsetu_complaint_photo_test;
REVOKE ALL ON SCHEMA gramsetu_complaint_photo_test FROM PUBLIC,anonymous,authenticated;
GRANT USAGE ON SCHEMA gramsetu_complaint_photo_test TO gs_test_complaint_photo;
ALTER DEFAULT PRIVILEGES IN SCHEMA gramsetu_complaint_photo_test REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
CREATE TABLE gramsetu_complaint_photo_test.policy (
 ticket_id uuid PRIMARY KEY REFERENCES marketplace.city_commercial_support_cases(ticket_id),
 owner_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 approval_sha256 text NOT NULL CHECK(approval_sha256~'^[a-f0-9]{64}$'),
 enabled boolean NOT NULL DEFAULT false, revoked_at timestamptz,
 expires_at timestamptz NOT NULL CHECK(isfinite(expires_at)),
 retention_until timestamptz NOT NULL CHECK(isfinite(retention_until) AND retention_until>=expires_at),
 CHECK(revoked_at IS NULL OR NOT enabled)
);
CREATE TABLE gramsetu_complaint_photo_test.intent (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), ticket_id uuid NOT NULL REFERENCES gramsetu_complaint_photo_test.policy(ticket_id), owner_id uuid NOT NULL,
 request_id uuid NOT NULL, mime text NOT NULL CHECK(mime IN('image/png','image/jpeg','image/webp')),
 bytes integer NOT NULL CHECK(bytes BETWEEN 1 AND 2097152), sha256 text NOT NULL CHECK(sha256~'^[a-f0-9]{64}$'),
 expires_at timestamptz NOT NULL CHECK(isfinite(expires_at)), UNIQUE(owner_id,request_id)
);
CREATE TABLE gramsetu_complaint_photo_test.receipt (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), intent_id uuid NOT NULL UNIQUE REFERENCES gramsetu_complaint_photo_test.intent(id),
 received_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
DO $$ DECLARE n text; BEGIN FOREACH n IN ARRAY ARRAY['policy','intent','receipt'] LOOP
 EXECUTE format('ALTER TABLE gramsetu_complaint_photo_test.%I ENABLE ROW LEVEL SECURITY',n);
 EXECUTE format('ALTER TABLE gramsetu_complaint_photo_test.%I FORCE ROW LEVEL SECURITY',n);
 EXECUTE format('REVOKE ALL ON gramsetu_complaint_photo_test.%I FROM PUBLIC,anonymous,authenticated,gs_test_complaint_photo',n);
 END LOOP; FOREACH n IN ARRAY ARRAY['intent','receipt'] LOOP
 EXECUTE format('CREATE TRIGGER immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON gramsetu_complaint_photo_test.%I FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite()',n);
 END LOOP; END $$;
-- Authenticated actor must be established by separately approved signed host lane.
-- Never grant this role to anonymous/authenticated or a shared runtime.
CREATE FUNCTION gramsetu_complaint_photo_test.allowed(p_ticket uuid,p_actor uuid,p_write boolean) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t marketplace.support_tickets;c marketplace.city_commercial_support_cases;p gramsetu_complaint_photo_test.policy;
BEGIN
 IF p_actor IS NULL OR current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN RETURN false; END IF;
 SELECT * INTO t FROM marketplace.support_tickets WHERE id=p_ticket FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO c FROM marketplace.city_commercial_support_cases WHERE ticket_id=p_ticket AND mode='test' FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO p FROM gramsetu_complaint_photo_test.policy WHERE ticket_id=p_ticket AND owner_id=c.owner_user_id AND enabled AND revoked_at IS NULL AND expires_at>clock_timestamp() AND retention_until>clock_timestamp() FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 IF p_actor=c.owner_user_id THEN RETURN NOT p_write OR t.ticket_status<>'CLOSED'; END IF;
 IF p_write OR t.assigned_to IS DISTINCT FROM p_actor THEN RETURN false; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=p_actor AND platform_role='SUPPORT' AND revoked_at IS NULL FOR SHARE;
 RETURN FOUND AND marketplace.city_commercial_support_actor_independent(p_ticket,p_actor);
END $$;
CREATE FUNCTION gramsetu_complaint_photo_test.create_intent(p_ticket uuid,p_request uuid,p_mime text,p_bytes integer,p_sha text,p_confirmed boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE a uuid:=auth.uid(); i gramsetu_complaint_photo_test.intent; p gramsetu_complaint_photo_test.policy;
BEGIN
 IF p_confirmed IS DISTINCT FROM true OR p_request IS NULL OR p_mime IS NULL OR p_mime NOT IN('image/png','image/jpeg','image/webp') OR p_bytes IS NULL OR p_bytes NOT BETWEEN 1 AND 2097152 OR p_sha IS NULL OR p_sha!~'^[a-f0-9]{64}$' THEN RAISE EXCEPTION 'invalid' USING ERRCODE='22023'; END IF;
 IF NOT gramsetu_complaint_photo_test.allowed(p_ticket,a,true) THEN RAISE EXCEPTION 'unavailable' USING ERRCODE='42501'; END IF;
 -- Owner locks after ticket locks, consistent with canonical support operations.
 PERFORM 1 FROM neon_auth."user" WHERE id=a FOR UPDATE;
 SELECT * INTO i FROM gramsetu_complaint_photo_test.intent WHERE owner_id=a AND request_id=p_request;
 IF FOUND THEN
  IF (i.ticket_id,i.mime,i.bytes,i.sha256) IS DISTINCT FROM (p_ticket,p_mime,p_bytes,p_sha) THEN RAISE EXCEPTION 'invalid' USING ERRCODE='22023'; END IF;
 ELSE
  IF (SELECT count(*) FROM gramsetu_complaint_photo_test.intent WHERE ticket_id=p_ticket)>=3 THEN RAISE EXCEPTION 'limit' USING ERRCODE='55000'; END IF;
  SELECT * INTO p FROM gramsetu_complaint_photo_test.policy WHERE ticket_id=p_ticket;
  INSERT INTO gramsetu_complaint_photo_test.intent(ticket_id,owner_id,request_id,mime,bytes,sha256,expires_at) VALUES(p_ticket,a,p_request,p_mime,p_bytes,p_sha,least(clock_timestamp()+interval '10 minutes',p.expires_at)) RETURNING * INTO i;
 END IF;
 RETURN jsonb_build_object('intentId',i.id,'expiresAt',i.expires_at,'status',CASE WHEN EXISTS(SELECT 1 FROM gramsetu_complaint_photo_test.receipt WHERE intent_id=i.id) THEN 'PENDING_REVIEW' WHEN i.expires_at<=clock_timestamp() THEN 'EXPIRED' ELSE 'AWAITING_PRIVATE_UPLOAD' END);
END $$;
CREATE FUNCTION gramsetu_complaint_photo_test.authorize_upload(p_ticket uuid,p_intent uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE a uuid:=auth.uid(); i gramsetu_complaint_photo_test.intent;r gramsetu_complaint_photo_test.receipt;
BEGIN
 IF NOT gramsetu_complaint_photo_test.allowed(p_ticket,a,true) THEN RAISE EXCEPTION 'unavailable' USING ERRCODE='42501'; END IF;
 SELECT * INTO i FROM gramsetu_complaint_photo_test.intent WHERE id=p_intent AND ticket_id=p_ticket AND owner_id=a FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'unavailable' USING ERRCODE='42501'; END IF;
 SELECT * INTO r FROM gramsetu_complaint_photo_test.receipt WHERE intent_id=p_intent;
 IF r.id IS NULL AND i.expires_at<=clock_timestamp() THEN RAISE EXCEPTION 'expired' USING ERRCODE='55000'; END IF;
 RETURN jsonb_build_object('intentId',i.id,'logicalKey','private-evidence-intake/'||i.id,'mimeType',i.mime,'byteCount',i.bytes,'sha256',i.sha256,'receiptId',r.id,'status',CASE WHEN r.id IS NULL THEN 'AWAITING_PRIVATE_UPLOAD' ELSE 'PENDING_REVIEW' END);
END $$;
CREATE FUNCTION gramsetu_complaint_photo_test.commit_upload(p_ticket uuid,p_intent uuid,p_sha text,p_mime text,p_bytes integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE d jsonb;r gramsetu_complaint_photo_test.receipt;
BEGIN
 -- Same ticket→intent lock order as authorize; exclusive intent serializes replay.
 IF NOT gramsetu_complaint_photo_test.allowed(p_ticket,auth.uid(),true) THEN RAISE EXCEPTION 'unavailable' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM gramsetu_complaint_photo_test.intent WHERE id=p_intent AND ticket_id=p_ticket AND owner_id=auth.uid() FOR UPDATE;
 d:=gramsetu_complaint_photo_test.authorize_upload(p_ticket,p_intent);
 IF (d->>'sha256',d->>'mimeType',(d->>'byteCount')::integer) IS DISTINCT FROM (p_sha,p_mime,p_bytes) THEN RAISE EXCEPTION 'invalid' USING ERRCODE='22023'; END IF;
 SELECT * INTO r FROM gramsetu_complaint_photo_test.receipt WHERE intent_id=p_intent;
 IF NOT FOUND THEN INSERT INTO gramsetu_complaint_photo_test.receipt(intent_id) VALUES(p_intent) RETURNING * INTO r; END IF;
 RETURN jsonb_build_object('intentId',p_intent,'receiptId',r.id,'receivedAt',r.received_at,'status','PENDING_REVIEW');
END $$;
CREATE FUNCTION gramsetu_complaint_photo_test.list_receipts(p_ticket uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF NOT gramsetu_complaint_photo_test.allowed(p_ticket,auth.uid(),false) THEN RAISE EXCEPTION 'unavailable' USING ERRCODE='42501'; END IF;
 RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('receiptId',r.id,'receivedAt',r.received_at,'status','PENDING_REVIEW') ORDER BY r.received_at,r.id),'[]') FROM gramsetu_complaint_photo_test.receipt r JOIN gramsetu_complaint_photo_test.intent i ON i.id=r.intent_id WHERE i.ticket_id=p_ticket);
END $$;
CREATE FUNCTION gramsetu_complaint_photo_test.authorize_read(p_ticket uuid,p_receipt uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE result jsonb;
BEGIN
 IF NOT gramsetu_complaint_photo_test.allowed(p_ticket,auth.uid(),false) THEN RAISE EXCEPTION 'unavailable' USING ERRCODE='42501'; END IF;
 SELECT jsonb_build_object('receiptId',r.id,'logicalKey','private-evidence-intake/'||i.id,'sha256',i.sha256,'mimeType',i.mime,'byteCount',i.bytes)
 INTO result FROM gramsetu_complaint_photo_test.receipt r JOIN gramsetu_complaint_photo_test.intent i ON i.id=r.intent_id WHERE r.id=p_receipt AND i.ticket_id=p_ticket;
 IF result IS NULL THEN RAISE EXCEPTION 'unavailable' USING ERRCODE='42501'; END IF; RETURN result;
END $$;
GRANT EXECUTE ON FUNCTION gramsetu_complaint_photo_test.create_intent(uuid,uuid,text,integer,text,boolean),gramsetu_complaint_photo_test.authorize_upload(uuid,uuid),gramsetu_complaint_photo_test.commit_upload(uuid,uuid,text,text,integer),gramsetu_complaint_photo_test.list_receipts(uuid),gramsetu_complaint_photo_test.authorize_read(uuid,uuid) TO gs_test_complaint_photo;
COMMIT;
