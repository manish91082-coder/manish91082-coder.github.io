-- Detached additive review ONLY, not production or canonical migration.
BEGIN;
DO $$ BEGIN
 IF current_database() !~ '^gramsetu_stock_test_[a-f0-9]{12}$' THEN RAISE EXCEPTION 'disposable_test_required'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('gramsetu_complaint_photo_test.create_intent(uuid,uuid,text,integer,text,boolean)') AND encode(sha256(convert_to(prosrc,'UTF8')),'hex')='6742b0f7a907467e96a7a1b5bed3fe710f3b270e6d2860a4ad9491737c383f8c' AND pg_get_userbyid(proowner)='postgres' AND prosecdef) THEN RAISE EXCEPTION 'exact_photo_predecessor_required'; END IF;
END $$;
CREATE OR REPLACE FUNCTION gramsetu_complaint_photo_test.create_intent(p_ticket uuid,p_request uuid,p_mime text,p_bytes integer,p_sha text,p_confirmed boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE a uuid:=auth.uid(); i gramsetu_complaint_photo_test.intent; p gramsetu_complaint_photo_test.policy;
BEGIN
 IF current_setting('transaction_isolation') IS DISTINCT FROM 'read committed' THEN RAISE EXCEPTION 'photo_recovery_read_committed_required' USING ERRCODE='55000'; END IF;
 IF p_confirmed IS DISTINCT FROM true OR p_request IS NULL OR p_mime IS NULL OR p_mime NOT IN('image/png','image/jpeg','image/webp') OR p_bytes IS NULL OR p_bytes NOT BETWEEN 1 AND 2097152 OR p_sha IS NULL OR p_sha!~'^[a-f0-9]{64}$' THEN RAISE EXCEPTION 'invalid' USING ERRCODE='22023'; END IF;
 IF NOT gramsetu_complaint_photo_test.allowed(p_ticket,a,true) THEN RAISE EXCEPTION 'unavailable' USING ERRCODE='42501'; END IF;
 -- Owner locks after ticket locks, consistent with canonical support operations.
 PERFORM 1 FROM neon_auth."user" WHERE id=a FOR UPDATE;
 SELECT * INTO i FROM gramsetu_complaint_photo_test.intent WHERE owner_id=a AND request_id=p_request;
 IF FOUND THEN
  IF (i.ticket_id,i.mime,i.bytes,i.sha256) IS DISTINCT FROM (p_ticket,p_mime,p_bytes,p_sha) THEN RAISE EXCEPTION 'invalid' USING ERRCODE='22023'; END IF;
 ELSE
  -- A new request cannot displace an unresolved current intent. Exact prior
  -- request replay remains available above; old expired intents stay immutable.
  IF EXISTS(SELECT 1 FROM gramsetu_complaint_photo_test.intent x LEFT JOIN gramsetu_complaint_photo_test.receipt r ON r.intent_id=x.id WHERE x.ticket_id=p_ticket AND x.owner_id=a AND r.id IS NULL AND x.expires_at>clock_timestamp()) THEN RAISE EXCEPTION 'prior_photo_unresolved' USING ERRCODE='55000'; END IF;
  IF (SELECT count(*) FROM gramsetu_complaint_photo_test.intent WHERE ticket_id=p_ticket)>=3 THEN RAISE EXCEPTION 'limit' USING ERRCODE='55000'; END IF;
  SELECT * INTO p FROM gramsetu_complaint_photo_test.policy WHERE ticket_id=p_ticket;
  INSERT INTO gramsetu_complaint_photo_test.intent(ticket_id,owner_id,request_id,mime,bytes,sha256,expires_at) VALUES(p_ticket,a,p_request,p_mime,p_bytes,p_sha,least(clock_timestamp()+interval '10 minutes',p.expires_at)) RETURNING * INTO i;
 END IF;
 RETURN jsonb_build_object('intentId',i.id,'expiresAt',i.expires_at,'status',CASE WHEN EXISTS(SELECT 1 FROM gramsetu_complaint_photo_test.receipt WHERE intent_id=i.id) THEN 'PENDING_REVIEW' WHEN i.expires_at<=clock_timestamp() THEN 'EXPIRED' ELSE 'AWAITING_PRIVATE_UPLOAD' END);
END $$;
-- No role is granted this new function. Future independently reviewed signed
-- owner-only ticket recovery is required. This projection never sees a browser
-- supplied actor; existing private auth gate and exact ticket policy apply.
CREATE FUNCTION gramsetu_complaint_photo_test.read_my_intent_recovery(p_ticket uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE a uuid:=auth.uid(); out jsonb;
BEGIN
 IF current_setting('transaction_isolation') IS DISTINCT FROM 'read committed' THEN RAISE EXCEPTION 'photo_recovery_read_committed_required' USING ERRCODE='55000'; END IF;
 IF NOT gramsetu_complaint_photo_test.allowed(p_ticket,a,false) OR NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_support_cases c WHERE c.ticket_id=p_ticket AND c.owner_user_id=a AND c.mode='test') THEN RAISE EXCEPTION 'unavailable' USING ERRCODE='42501'; END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('intentId',i.id,'status',CASE WHEN r.id IS NOT NULL THEN 'PENDING_REVIEW' WHEN i.expires_at<=clock_timestamp() THEN 'EXPIRED' ELSE 'AWAITING_PRIVATE_UPLOAD' END,'expiresAt',i.expires_at,'receiptId',r.id) ORDER BY i.expires_at,i.id),'[]') INTO out
 FROM gramsetu_complaint_photo_test.intent i LEFT JOIN gramsetu_complaint_photo_test.receipt r ON r.intent_id=i.id WHERE i.ticket_id=p_ticket AND i.owner_id=a;
 IF jsonb_array_length(out)>3 THEN RAISE EXCEPTION 'unavailable' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object('attempts',out,'absenceIsNotProof',true);
END $$;
REVOKE ALL ON FUNCTION gramsetu_complaint_photo_test.read_my_intent_recovery(uuid) FROM PUBLIC,anonymous,authenticated,gs_test_complaint_photo;
COMMIT;
