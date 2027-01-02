-- Bind every successful membership-document request key to its canonical document.
-- Existing issued documents and audit history remain unchanged.
BEGIN;
ALTER TABLE marketplace.city_commercial_membership_documents
 ADD CONSTRAINT city_membership_document_id_owner_unique UNIQUE(id,owner_user_id);
CREATE TABLE marketplace.city_commercial_membership_document_requests (
 owner_user_id uuid NOT NULL,
 request_id uuid NOT NULL,
 document_id uuid NOT NULL,
 PRIMARY KEY(owner_user_id,request_id),
 FOREIGN KEY(document_id,owner_user_id) REFERENCES marketplace.city_commercial_membership_documents(id,owner_user_id)
);
ALTER TABLE marketplace.city_commercial_membership_document_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_commercial_membership_document_requests FORCE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.city_commercial_membership_document_requests FROM PUBLIC,anonymous,authenticated;
CREATE TRIGGER city_membership_document_request_immutable BEFORE UPDATE OR DELETE OR TRUNCATE
 ON marketplace.city_commercial_membership_document_requests FOR EACH STATEMENT
 EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();
INSERT INTO marketplace.city_commercial_membership_document_requests(owner_user_id,request_id,document_id)
 SELECT owner_user_id,request_id,id FROM marketplace.city_commercial_membership_documents;
CREATE OR REPLACE FUNCTION marketplace.issue_my_city_commercial_membership_document(p_enrollment_id uuid,p_document_policy_id uuid,p_request_id uuid,p_confirmed boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=auth.uid();e marketplace.city_commercial_enrollments;t marketplace.city_commercial_membership_document_policies;
 a uuid; prior marketplace.city_commercial_membership_documents; doc uuid; mapped_doc uuid;
BEGIN
 IF actor IS NULL OR p_enrollment_id IS NULL OR p_document_policy_id IS NULL OR p_request_id IS NULL OR p_confirmed IS DISTINCT FROM true THEN
  RAISE EXCEPTION 'city_membership_document_confirmation_required' USING ERRCODE='22023'; END IF;
 -- Serialize only the same actor/request key; collisions in the advisory hash
 -- merely serialize unrelated keys. Distinct keys can race for one document.
 PERFORM pg_advisory_xact_lock(hashtextextended('city-membership-request:'||actor::text||':'||p_request_id::text,0));
 SELECT * INTO e FROM marketplace.city_commercial_enrollments WHERE id=p_enrollment_id AND applicant_id=actor FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_membership_document_owner_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO t FROM marketplace.city_commercial_membership_document_policies WHERE id=p_document_policy_id AND enrollment_policy_id=e.policy_id
 AND enabled AND revoked_at IS NULL AND effective_at<=clock_timestamp() AND expires_at>clock_timestamp() FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_membership_template_unavailable' USING ERRCODE='55000'; END IF;
 IF t.kind<>'AGREEMENT_RECEIPT' THEN
  SELECT id INTO a FROM marketplace.city_commercial_actor_activations WHERE enrollment_id=e.id AND actor_user_id=actor AND role=e.role;
  IF a IS NULL OR NOT marketplace.lock_city_commercial_actor_activation_current(a) THEN RAISE EXCEPTION 'city_membership_current_role_required' USING ERRCODE='55000'; END IF;
 END IF;
 SELECT d.* INTO prior FROM marketplace.city_commercial_membership_document_requests r
 JOIN marketplace.city_commercial_membership_documents d ON d.id=r.document_id AND d.owner_user_id=r.owner_user_id
 WHERE r.owner_user_id=actor AND r.request_id=p_request_id;
 IF FOUND THEN IF (prior.enrollment_id,prior.document_policy_id) IS DISTINCT FROM (e.id,t.id) THEN RAISE EXCEPTION 'city_membership_document_conflicting_replay' USING ERRCODE='22023'; END IF; RETURN prior.id; END IF;
 INSERT INTO marketplace.city_commercial_membership_documents(enrollment_id,document_policy_id,owner_user_id,activation_id,request_id)
 VALUES(e.id,t.id,actor,a,p_request_id) ON CONFLICT(enrollment_id,document_policy_id) DO NOTHING RETURNING id INTO doc;
 IF doc IS NULL THEN
  SELECT id INTO doc FROM marketplace.city_commercial_membership_documents WHERE enrollment_id=e.id AND document_policy_id=t.id AND owner_user_id=actor;
  IF doc IS NULL THEN RAISE EXCEPTION 'city_membership_document_owner_required' USING ERRCODE='42501'; END IF;
 ELSE
 INSERT INTO marketplace.audit_events(actor_user_id,action,target_type,target_id,request_id,event_metadata)
 VALUES(actor,'CITY_COMMERCIAL_MEMBERSHIP_DOCUMENT_ISSUED','city_membership_document',doc,p_request_id::text,jsonb_build_object('kind',t.kind,'template_version',t.template_version));
 END IF;
 INSERT INTO marketplace.city_commercial_membership_document_requests(owner_user_id,request_id,document_id)
 VALUES(actor,p_request_id,doc) ON CONFLICT(owner_user_id,request_id) DO NOTHING;
 SELECT document_id INTO mapped_doc FROM marketplace.city_commercial_membership_document_requests
 WHERE owner_user_id=actor AND request_id=p_request_id;
 IF mapped_doc IS DISTINCT FROM doc THEN RAISE EXCEPTION 'city_membership_document_conflicting_replay' USING ERRCODE='22023'; END IF;
 RETURN doc;
END $$;

COMMIT;
