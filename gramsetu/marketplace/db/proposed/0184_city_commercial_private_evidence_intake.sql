-- Deferred, private applicant evidence upload inbox. No verification or rights
-- approval, OCR, public storage link, actual provider or credential.
BEGIN;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='gramsetu_commercial_evidence_intake_runtime') THEN
  RAISE EXCEPTION 'preexisting_evidence_intake_runtime_role_requires_manual_review';
 END IF;
 CREATE ROLE gramsetu_commercial_evidence_intake_runtime NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
END $$;
CREATE SCHEMA gramsetu_evidence_intake_runtime;
REVOKE ALL ON SCHEMA gramsetu_evidence_intake_runtime FROM PUBLIC,anonymous,authenticated;
GRANT USAGE ON SCHEMA gramsetu_evidence_intake_runtime TO gramsetu_commercial_evidence_intake_runtime;
ALTER DEFAULT PRIVILEGES IN SCHEMA gramsetu_evidence_intake_runtime REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

CREATE TABLE marketplace.city_commercial_evidence_upload_policies (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 mode text NOT NULL CHECK(mode IN('test','live')),
 target_kind text NOT NULL CHECK(target_kind IN('ENROLLMENT','CATALOGUE')),
 file_kind text NOT NULL CHECK(file_kind IN('IDENTITY_DOCUMENT','BUSINESS_DOCUMENT','ORIGIN','MEDIA','RIGHTS','COMPLIANCE')),
 mime_type text NOT NULL CHECK(mime_type IN('image/png','image/jpeg','image/webp','application/pdf')),
 max_bytes integer NOT NULL CHECK(max_bytes BETWEEN 1 AND 8388608),
 approval_sha256 text NOT NULL CHECK(approval_sha256~'^[a-f0-9]{64}$'),
 enabled boolean NOT NULL DEFAULT false,
 effective_at timestamptz NOT NULL CHECK(isfinite(effective_at)),
 expires_at timestamptz NOT NULL CHECK(isfinite(expires_at) AND expires_at>effective_at),
 revoked_at timestamptz,
 CHECK((target_kind='ENROLLMENT' AND file_kind IN('IDENTITY_DOCUMENT','BUSINESS_DOCUMENT') AND max_bytes<=5242880)
 OR (target_kind='CATALOGUE' AND file_kind IN('ORIGIN','MEDIA','RIGHTS','COMPLIANCE'))),
 CHECK(file_kind<>'MEDIA' OR mime_type IN('image/png','image/jpeg','image/webp')),
 CHECK(revoked_at IS NULL OR NOT enabled)
);
CREATE UNIQUE INDEX city_evidence_upload_one_policy ON marketplace.city_commercial_evidence_upload_policies(mode,target_kind,file_kind,mime_type) WHERE enabled AND revoked_at IS NULL;
CREATE TABLE marketplace.city_commercial_evidence_upload_intents (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 owner_user_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 policy_id uuid NOT NULL REFERENCES marketplace.city_commercial_evidence_upload_policies(id),
 enrollment_id uuid REFERENCES marketplace.city_commercial_enrollments(id),
 catalogue_draft_id uuid REFERENCES marketplace.city_commercial_catalogue_submissions(draft_id),
 request_id uuid NOT NULL,
 declared_mime text NOT NULL,
 declared_bytes integer NOT NULL CHECK(declared_bytes BETWEEN 1 AND 8388608),
 declared_sha256 text NOT NULL CHECK(declared_sha256~'^[a-f0-9]{64}$'),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 expires_at timestamptz NOT NULL CHECK(isfinite(expires_at)),
 CHECK((enrollment_id IS NULL)<>(catalogue_draft_id IS NULL)),
 CHECK(expires_at>created_at AND expires_at<=created_at+interval '10 minutes'),
 UNIQUE(owner_user_id,request_id)
);
CREATE TABLE marketplace.city_commercial_evidence_upload_receipts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 intent_id uuid NOT NULL UNIQUE REFERENCES marketplace.city_commercial_evidence_upload_intents(id),
 logical_key text NOT NULL UNIQUE,
 observed_mime text NOT NULL,
 observed_bytes integer NOT NULL CHECK(observed_bytes BETWEEN 1 AND 8388608),
 observed_sha256 text NOT NULL CHECK(observed_sha256~'^[a-f0-9]{64}$'),
 received_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK(logical_key='private-evidence-intake/'||intent_id::text)
);
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['city_commercial_evidence_upload_policies','city_commercial_evidence_upload_intents','city_commercial_evidence_upload_receipts'] LOOP
 EXECUTE format('ALTER TABLE marketplace.%I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('ALTER TABLE marketplace.%I FORCE ROW LEVEL SECURITY',t);
 EXECUTE format('REVOKE ALL ON marketplace.%I FROM PUBLIC,anonymous,authenticated,gramsetu_commercial_evidence_intake_runtime',t);
 END LOOP;
 FOREACH t IN ARRAY ARRAY['city_commercial_evidence_upload_intents','city_commercial_evidence_upload_receipts'] LOOP
 EXECUTE format('CREATE TRIGGER evidence_intake_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.%I FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite()',t);
 END LOOP;
END $$;
CREATE FUNCTION marketplace.guard_city_evidence_upload_policy() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF TG_OP<>'UPDATE' OR (to_jsonb(NEW)-ARRAY['enabled','revoked_at']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['enabled','revoked_at'])
 OR OLD.revoked_at IS NOT NULL THEN RAISE EXCEPTION 'city_evidence_upload_policy_immutable' USING ERRCODE='55000'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER evidence_upload_policy_immutable BEFORE UPDATE OR DELETE ON marketplace.city_commercial_evidence_upload_policies
 FOR EACH ROW EXECUTE FUNCTION marketplace.guard_city_evidence_upload_policy();
CREATE TRIGGER evidence_upload_policy_no_truncate BEFORE TRUNCATE ON marketplace.city_commercial_evidence_upload_policies
 FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();

-- Exact legitimate applicant: accepted enrollment can be pending identity;
-- never demand active identity in order to submit initial verification files.
-- Product evidence only current actual owner/consenting maker, prior to review.
CREATE FUNCTION marketplace.lock_city_evidence_upload_target(p_owner uuid,p_target_kind text,p_target uuid)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE d marketplace.city_commercial_catalogue_submissions;
BEGIN
 IF p_owner IS NULL OR p_target IS NULL THEN RETURN false; END IF;
 IF p_target_kind='ENROLLMENT' THEN
  PERFORM 1 FROM marketplace.city_commercial_enrollments e JOIN marketplace.city_commercial_enrollment_policies p ON p.id=e.policy_id
  LEFT JOIN marketplace.registration_intakes i ON i.id=e.intake_id
  WHERE e.id=p_target AND e.applicant_id=p_owner AND p.enabled AND p.revoked_at IS NULL AND p.effective_at<=clock_timestamp()
  AND (e.role='BUYER' OR i.application_status NOT IN('REJECTED','WITHDRAWN')) FOR SHARE OF e,p;
  IF NOT FOUND THEN RETURN false; END IF;
  PERFORM 1 FROM marketplace.registration_intakes WHERE id=(SELECT intake_id FROM marketplace.city_commercial_enrollments WHERE id=p_target)
  AND application_status NOT IN('REJECTED','WITHDRAWN') FOR SHARE;
  RETURN FOUND OR EXISTS(SELECT 1 FROM marketplace.city_commercial_enrollments WHERE id=p_target AND role='BUYER');
 ELSIF p_target_kind='CATALOGUE' THEN
  SELECT * INTO d FROM marketplace.city_commercial_catalogue_submissions WHERE draft_id=p_target FOR SHARE;
  IF NOT FOUND OR EXISTS(SELECT 1 FROM marketplace.city_commercial_catalogue_reviews WHERE draft_id=p_target) THEN RETURN false; END IF;
  PERFORM 1 FROM marketplace.city_commercial_catalogue_policies WHERE id=d.policy_id AND enabled AND revoked_at IS NULL AND effective_at<=clock_timestamp() AND expires_at>clock_timestamp() FOR SHARE;
  IF NOT FOUND THEN RETURN false; END IF;
  PERFORM 1 FROM marketplace.listing_drafts WHERE id=d.draft_id AND latest_revision=d.revision FOR SHARE;
  IF NOT FOUND THEN RETURN false; END IF;
  IF p_owner=d.author_id THEN RETURN marketplace.lock_city_commercial_seller_site_current(d.seller_id,d.seller_location_id); END IF;
  RETURN EXISTS(SELECT 1 FROM marketplace.city_commercial_catalogue_producer_consents WHERE draft_id=d.draft_id AND producer_actor_id=p_owner)
   AND EXISTS(SELECT 1 FROM marketplace.city_commercial_actor_activations WHERE role='PRODUCER' AND organisation_id=d.producer_id AND producer_site_id=d.producer_site_id AND actor_user_id=p_owner)
   AND marketplace.lock_city_commercial_producer_site_current(d.producer_id,d.producer_site_id);
 END IF;
 RETURN false;
END $$;
CREATE FUNCTION marketplace.create_my_city_commercial_evidence_upload_intent(p_request_id uuid,p_target_kind text,p_target_id uuid,p_file_kind text,p_mime text,p_byte_count integer,p_sha256 text,p_confirmed boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=auth.uid(); p marketplace.city_commercial_evidence_upload_policies; i marketplace.city_commercial_evidence_upload_intents; r marketplace.city_commercial_evidence_upload_receipts; v_now timestamptz;
BEGIN
 IF actor IS NULL OR p_request_id IS NULL OR p_target_id IS NULL OR p_confirmed IS DISTINCT FROM true OR p_target_kind IS NULL OR p_file_kind IS NULL OR p_mime IS NULL
 OR p_byte_count IS NULL OR p_byte_count NOT BETWEEN 1 AND 8388608 OR p_sha256 IS NULL OR p_sha256!~'^[a-f0-9]{64}$'
 THEN RAISE EXCEPTION 'city_evidence_upload_intent_invalid' USING ERRCODE='22023'; END IF;
 -- Owner-first serialization for duplicate requests and simple intake caps.
 PERFORM 1 FROM neon_auth."user" WHERE id=actor FOR UPDATE;
 IF NOT marketplace.lock_city_evidence_upload_target(actor,p_target_kind,p_target_id) THEN RAISE EXCEPTION 'city_evidence_upload_owner_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO p FROM marketplace.city_commercial_evidence_upload_policies WHERE target_kind=p_target_kind AND file_kind=p_file_kind AND mime_type=p_mime
 AND enabled AND revoked_at IS NULL AND effective_at<=clock_timestamp() AND expires_at>clock_timestamp() AND p_byte_count<=max_bytes
 AND marketplace.commercial_payment_mode_matches_database(mode) FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_evidence_upload_policy_unavailable' USING ERRCODE='55000'; END IF;
 SELECT * INTO i FROM marketplace.city_commercial_evidence_upload_intents WHERE owner_user_id=actor AND request_id=p_request_id;
 IF FOUND THEN
  IF (i.policy_id,i.enrollment_id,i.catalogue_draft_id,i.declared_mime,i.declared_bytes,i.declared_sha256) IS DISTINCT FROM
   (p.id,CASE WHEN p_target_kind='ENROLLMENT' THEN p_target_id ELSE NULL END,CASE WHEN p_target_kind='CATALOGUE' THEN p_target_id ELSE NULL END,p_mime,p_byte_count,p_sha256)
  THEN RAISE EXCEPTION 'city_evidence_upload_conflicting_replay' USING ERRCODE='22023'; END IF;
  SELECT * INTO r FROM marketplace.city_commercial_evidence_upload_receipts WHERE intent_id=i.id;
  RETURN jsonb_build_object('intentId',i.id,'expiresAt',i.expires_at,'status',CASE WHEN r.id IS NOT NULL THEN 'PENDING_REVIEW' WHEN i.expires_at<=clock_timestamp() THEN 'EXPIRED' ELSE 'AWAITING_PRIVATE_UPLOAD' END);
 END IF;
 IF (SELECT count(*) FROM marketplace.city_commercial_evidence_upload_intents WHERE owner_user_id=actor AND created_at>clock_timestamp()-interval '1 hour')>=10
 OR (SELECT count(*) FROM marketplace.city_commercial_evidence_upload_intents x WHERE x.owner_user_id=actor AND (x.enrollment_id=p_target_id OR x.catalogue_draft_id=p_target_id))>=30
 THEN RAISE EXCEPTION 'city_evidence_upload_limit' USING ERRCODE='55000'; END IF;
 v_now:=clock_timestamp();
 INSERT INTO marketplace.city_commercial_evidence_upload_intents(owner_user_id,policy_id,enrollment_id,catalogue_draft_id,request_id,declared_mime,declared_bytes,declared_sha256,created_at,expires_at)
 VALUES(actor,p.id,CASE WHEN p_target_kind='ENROLLMENT' THEN p_target_id END,CASE WHEN p_target_kind='CATALOGUE' THEN p_target_id END,p_request_id,p_mime,p_byte_count,p_sha256,v_now,LEAST(v_now+interval '10 minutes',p.expires_at))
 RETURNING * INTO i;
 RETURN jsonb_build_object('intentId',i.id,'expiresAt',i.expires_at,'status','AWAITING_PRIVATE_UPLOAD');
END $$;
CREATE FUNCTION marketplace.list_my_city_commercial_evidence_uploads(p_limit integer DEFAULT 30)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY created_at DESC,intent_id),'[]'::jsonb) FROM (
 SELECT i.id intent_id,p.target_kind,p.file_kind,i.enrollment_id,i.catalogue_draft_id,i.created_at,i.expires_at,r.id receipt_id,r.received_at,
 CASE WHEN r.id IS NOT NULL THEN 'PENDING_REVIEW' WHEN i.expires_at<=clock_timestamp() THEN 'EXPIRED' ELSE 'AWAITING_PRIVATE_UPLOAD' END status
 FROM marketplace.city_commercial_evidence_upload_intents i JOIN marketplace.city_commercial_evidence_upload_policies p ON p.id=i.policy_id
 LEFT JOIN marketplace.city_commercial_evidence_upload_receipts r ON r.intent_id=i.id WHERE i.owner_user_id=auth.uid()
 ORDER BY i.created_at DESC,i.id LIMIT LEAST(GREATEST(coalesce(p_limit,30),1),50)) x
$$;

CREATE FUNCTION gramsetu_evidence_intake_runtime.authorize_upload(p_owner_user_id uuid,p_intent_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE i marketplace.city_commercial_evidence_upload_intents;p marketplace.city_commercial_evidence_upload_policies;r marketplace.city_commercial_evidence_upload_receipts;
BEGIN
 SELECT * INTO i FROM marketplace.city_commercial_evidence_upload_intents WHERE id=p_intent_id AND owner_user_id=p_owner_user_id FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_evidence_upload_owner_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO p FROM marketplace.city_commercial_evidence_upload_policies WHERE id=i.policy_id AND enabled AND revoked_at IS NULL
 AND effective_at<=clock_timestamp() AND expires_at>clock_timestamp() AND marketplace.commercial_payment_mode_matches_database(mode) FOR SHARE;
 IF NOT FOUND OR NOT marketplace.lock_city_evidence_upload_target(p_owner_user_id,p.target_kind,coalesce(i.enrollment_id,i.catalogue_draft_id)) THEN
  RAISE EXCEPTION 'city_evidence_upload_target_unavailable' USING ERRCODE='42501'; END IF;
 SELECT * INTO r FROM marketplace.city_commercial_evidence_upload_receipts WHERE intent_id=i.id;
 IF r.id IS NULL AND i.expires_at<=clock_timestamp() THEN RAISE EXCEPTION 'city_evidence_upload_expired' USING ERRCODE='55000'; END IF;
 RETURN jsonb_build_object('intentId',i.id,'logicalKey','private-evidence-intake/'||i.id,'mimeType',i.declared_mime,
  'byteCount',i.declared_bytes,'sha256',i.declared_sha256,'receiptId',r.id,'status',CASE WHEN r.id IS NOT NULL THEN 'PENDING_REVIEW' ELSE 'AWAITING_PRIVATE_UPLOAD' END);
END $$;
CREATE FUNCTION gramsetu_evidence_intake_runtime.commit_upload(p_owner_user_id uuid,p_intent_id uuid,p_observed_sha256 text,p_mime text,p_byte_count integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE i marketplace.city_commercial_evidence_upload_intents;r marketplace.city_commercial_evidence_upload_receipts; authorized jsonb;
BEGIN
 SELECT * INTO i FROM marketplace.city_commercial_evidence_upload_intents WHERE id=p_intent_id AND owner_user_id=p_owner_user_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_evidence_upload_owner_required' USING ERRCODE='42501'; END IF;
 authorized:=gramsetu_evidence_intake_runtime.authorize_upload(p_owner_user_id,p_intent_id);
 IF (i.declared_sha256,i.declared_mime,i.declared_bytes) IS DISTINCT FROM (p_observed_sha256,p_mime,p_byte_count) THEN
  RAISE EXCEPTION 'city_evidence_upload_bytes_mismatch' USING ERRCODE='22023'; END IF;
 SELECT * INTO r FROM marketplace.city_commercial_evidence_upload_receipts WHERE intent_id=i.id;
 IF NOT FOUND THEN
  INSERT INTO marketplace.city_commercial_evidence_upload_receipts(intent_id,logical_key,observed_mime,observed_bytes,observed_sha256)
  VALUES(i.id,'private-evidence-intake/'||i.id,p_mime,p_byte_count,p_observed_sha256) RETURNING * INTO r;
 END IF;
 -- Never register an approved manifest/identity/site/rights/evidence record.
 RETURN jsonb_build_object('intentId',i.id,'receiptId',r.id,'status','PENDING_REVIEW','receivedAt',r.received_at);
END $$;
REVOKE ALL ON FUNCTION marketplace.guard_city_evidence_upload_policy(),marketplace.lock_city_evidence_upload_target(uuid,text,uuid),
 marketplace.create_my_city_commercial_evidence_upload_intent(uuid,text,uuid,text,text,integer,text,boolean),
 marketplace.list_my_city_commercial_evidence_uploads(integer),
 gramsetu_evidence_intake_runtime.authorize_upload(uuid,uuid),gramsetu_evidence_intake_runtime.commit_upload(uuid,uuid,text,text,integer) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.create_my_city_commercial_evidence_upload_intent(uuid,text,uuid,text,text,integer,text,boolean),
 marketplace.list_my_city_commercial_evidence_uploads(integer) TO authenticated;
GRANT EXECUTE ON FUNCTION gramsetu_evidence_intake_runtime.authorize_upload(uuid,uuid),gramsetu_evidence_intake_runtime.commit_upload(uuid,uuid,text,text,integer)
 TO gramsetu_commercial_evidence_intake_runtime;
COMMIT;
