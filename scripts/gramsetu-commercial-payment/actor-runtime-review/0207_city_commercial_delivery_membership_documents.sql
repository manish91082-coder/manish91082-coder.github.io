-- Delivery partner membership documents use the independently reviewed 0165
-- admission, not a forged generic activation. Documents never authorize service
-- coverage, dispatch, sales, payment or any official credential. Forward only.
BEGIN;
ALTER TABLE marketplace.city_commercial_delivery_admissions
 ADD CONSTRAINT city_delivery_admission_document_identity_unique UNIQUE(id,enrollment_id,actor_user_id);
ALTER TABLE marketplace.city_commercial_membership_documents
 ADD COLUMN delivery_admission_id uuid,
 ADD CONSTRAINT city_membership_one_admission_type CHECK(activation_id IS NULL OR delivery_admission_id IS NULL),
 ADD CONSTRAINT city_membership_document_delivery_identity FOREIGN KEY(delivery_admission_id,enrollment_id,owner_user_id)
 REFERENCES marketplace.city_commercial_delivery_admissions(id,enrollment_id,actor_user_id);
CREATE OR REPLACE FUNCTION marketplace.list_my_city_commercial_membership_documents()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object(
  'enrollment_id',e.id,'role',e.role,'accepted_at',e.accepted_at,
  'terms_version',p.terms_version,'terms_sha256',p.terms_sha256,'privacy_version',p.privacy_version,
  'policy_id',p.id,'role_current',(CASE WHEN e.role='DELIVERY' THEN coalesce(marketplace.city_commercial_delivery_admission_is_current(da.id),false) ELSE coalesce(marketplace.city_commercial_actor_activation_is_current(a.id),false) END),
  'templates',(SELECT coalesce(jsonb_agg(jsonb_build_object('document_policy_id',t.id,'kind',t.kind,
    'template_version',t.template_version,'template_sha256',t.template_sha256,
    'can_issue',t.enabled AND t.revoked_at IS NULL AND t.effective_at<=clock_timestamp() AND t.expires_at>clock_timestamp()
      AND (t.kind='AGREEMENT_RECEIPT' OR (CASE WHEN e.role='DELIVERY' THEN coalesce(marketplace.city_commercial_delivery_admission_is_current(da.id),false) ELSE coalesce(marketplace.city_commercial_actor_activation_is_current(a.id),false) END)),
    'document_id',d.id,'issued_at',d.issued_at) ORDER BY t.kind,t.effective_at,t.id),'[]'::jsonb)
    FROM marketplace.city_commercial_membership_document_policies t
    LEFT JOIN marketplace.city_commercial_membership_documents d ON d.document_policy_id=t.id AND d.enrollment_id=e.id AND d.owner_user_id=e.applicant_id
    WHERE t.enrollment_policy_id=p.id AND (d.id IS NOT NULL OR (t.enabled AND t.revoked_at IS NULL AND t.effective_at<=clock_timestamp() AND t.expires_at>clock_timestamp()))))
 ORDER BY e.accepted_at,e.id),'[]'::jsonb)
 FROM marketplace.city_commercial_enrollments e JOIN marketplace.city_commercial_enrollment_policies p ON p.id=e.policy_id
 LEFT JOIN marketplace.city_commercial_actor_activations a ON a.enrollment_id=e.id AND a.actor_user_id=e.applicant_id
 LEFT JOIN marketplace.city_commercial_delivery_admissions da ON da.enrollment_id=e.id AND da.actor_user_id=e.applicant_id AND e.role='DELIVERY'
 WHERE e.applicant_id=marketplace.current_auth_user_id()
$$;
CREATE OR REPLACE FUNCTION marketplace.issue_my_city_commercial_membership_document(p_enrollment_id uuid,p_document_policy_id uuid,p_request_id uuid,p_confirmed boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=marketplace.current_auth_user_id();e marketplace.city_commercial_enrollments;t marketplace.city_commercial_membership_document_policies;
 a uuid; delivery uuid; prior marketplace.city_commercial_membership_documents; doc uuid; mapped_doc uuid;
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
  IF e.role='DELIVERY' THEN
   SELECT id INTO delivery FROM marketplace.city_commercial_delivery_admissions
   WHERE enrollment_id=e.id AND actor_user_id=actor;
   IF delivery IS NULL OR NOT marketplace.lock_city_commercial_delivery_admission_current(delivery) THEN RAISE EXCEPTION 'city_membership_current_role_required' USING ERRCODE='55000'; END IF;
  ELSE
   SELECT id INTO a FROM marketplace.city_commercial_actor_activations WHERE enrollment_id=e.id AND actor_user_id=actor AND role=e.role;
   IF a IS NULL OR NOT marketplace.lock_city_commercial_actor_activation_current(a) THEN RAISE EXCEPTION 'city_membership_current_role_required' USING ERRCODE='55000'; END IF;
  END IF;
 END IF;
 SELECT d.* INTO prior FROM marketplace.city_commercial_membership_document_requests r
 JOIN marketplace.city_commercial_membership_documents d ON d.id=r.document_id AND d.owner_user_id=r.owner_user_id
 WHERE r.owner_user_id=actor AND r.request_id=p_request_id;
 IF FOUND THEN IF (prior.enrollment_id,prior.document_policy_id) IS DISTINCT FROM (e.id,t.id) THEN RAISE EXCEPTION 'city_membership_document_conflicting_replay' USING ERRCODE='22023'; END IF; RETURN prior.id; END IF;
 INSERT INTO marketplace.city_commercial_membership_documents(enrollment_id,document_policy_id,owner_user_id,activation_id,delivery_admission_id,request_id)
 VALUES(e.id,t.id,actor,a,delivery,p_request_id) ON CONFLICT(enrollment_id,document_policy_id) DO NOTHING RETURNING id INTO doc;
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

CREATE OR REPLACE FUNCTION marketplace.read_my_city_commercial_membership_document(p_document_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
 SELECT jsonb_build_object('document_id',d.id,'kind',t.kind,'template_version',t.template_version,'template_sha256',t.template_sha256,
  'role',e.role,'issued_at',d.issued_at,'accepted_at',e.accepted_at,'activated_at',CASE WHEN e.role='DELIVERY' THEN da.approved_at ELSE a.activated_at END,
  'organisation_display_name',o.public_name,'policy_id',p.id,'terms_version',p.terms_version,'terms_sha256',p.terms_sha256,
  'privacy_version',p.privacy_version,'status',
   CASE WHEN NOT t.enabled OR t.revoked_at IS NOT NULL OR t.effective_at>clock_timestamp() OR t.expires_at<=clock_timestamp() THEN 'INACTIVE'
   WHEN t.kind='AGREEMENT_RECEIPT' THEN 'ACCEPTANCE_RECEIPT'
   WHEN e.role='DELIVERY' AND marketplace.city_commercial_delivery_admission_is_current(da.id) THEN 'CURRENT_GRAMSETU_ROLE'
   WHEN e.role<>'DELIVERY' AND marketplace.city_commercial_actor_activation_is_current(a.id) THEN 'CURRENT_GRAMSETU_ROLE'
   ELSE 'INACTIVE' END,
  'official_government_credential',false,'digital_signature',false)
 FROM marketplace.city_commercial_membership_documents d JOIN marketplace.city_commercial_enrollments e ON e.id=d.enrollment_id AND e.applicant_id=d.owner_user_id
 JOIN marketplace.city_commercial_membership_document_policies t ON t.id=d.document_policy_id AND t.enrollment_policy_id=e.policy_id
 JOIN marketplace.city_commercial_enrollment_policies p ON p.id=e.policy_id
 LEFT JOIN marketplace.city_commercial_actor_activations a ON a.id=d.activation_id AND a.enrollment_id=e.id AND a.actor_user_id=d.owner_user_id
 LEFT JOIN marketplace.city_commercial_delivery_admissions da ON da.id=d.delivery_admission_id AND da.enrollment_id=e.id AND da.actor_user_id=d.owner_user_id AND e.role='DELIVERY'
 LEFT JOIN marketplace.organisations o ON o.id=CASE WHEN e.role='DELIVERY' THEN da.organisation_id ELSE a.organisation_id END
 WHERE d.id=p_document_id AND d.owner_user_id=marketplace.current_auth_user_id()
$$;
COMMIT;
