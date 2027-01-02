-- Actual owner-private GramSetu acknowledgement/card records. No official,
-- government, regulatory or digitally signed certificate asserted or seeded.
BEGIN;
CREATE TABLE marketplace.city_commercial_membership_document_policies (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 enrollment_policy_id uuid NOT NULL REFERENCES marketplace.city_commercial_enrollment_policies(id),
 kind text NOT NULL CHECK(kind IN('AGREEMENT_RECEIPT','ROLE_CARD','MEMBERSHIP_CERTIFICATE')),
 template_version text NOT NULL CHECK(template_version~'^[A-Za-z0-9._/-]{1,100}$' AND template_version!~'^P0-'),
 template_sha256 text NOT NULL CHECK(template_sha256~'^[a-f0-9]{64}$'),
 business_approval_sha256 text NOT NULL CHECK(business_approval_sha256~'^[a-f0-9]{64}$'),
 enabled boolean NOT NULL DEFAULT false,
 effective_at timestamptz NOT NULL CHECK(isfinite(effective_at)),
 expires_at timestamptz NOT NULL CHECK(isfinite(expires_at) AND expires_at>effective_at),
 revoked_at timestamptz,
 CHECK(template_sha256<>business_approval_sha256 AND (revoked_at IS NULL OR NOT enabled)),
 UNIQUE(enrollment_policy_id,kind,template_version)
);
CREATE UNIQUE INDEX city_membership_one_current_template ON marketplace.city_commercial_membership_document_policies(enrollment_policy_id,kind) WHERE enabled AND revoked_at IS NULL;
CREATE TABLE marketplace.city_commercial_membership_documents (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 enrollment_id uuid NOT NULL REFERENCES marketplace.city_commercial_enrollments(id),
 document_policy_id uuid NOT NULL REFERENCES marketplace.city_commercial_membership_document_policies(id),
 owner_user_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 activation_id uuid REFERENCES marketplace.city_commercial_actor_activations(id),
 request_id uuid NOT NULL,
 issued_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(enrollment_id,document_policy_id),UNIQUE(owner_user_id,request_id)
);
ALTER TABLE marketplace.city_commercial_membership_document_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_commercial_membership_document_policies FORCE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_commercial_membership_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_commercial_membership_documents FORCE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.city_commercial_membership_document_policies,marketplace.city_commercial_membership_documents FROM PUBLIC,anonymous,authenticated;
CREATE FUNCTION marketplace.guard_city_commercial_membership_template() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF TG_OP<>'UPDATE' OR (to_jsonb(NEW)-ARRAY['enabled','revoked_at']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['enabled','revoked_at'])
 OR OLD.revoked_at IS NOT NULL THEN RAISE EXCEPTION 'city_membership_template_immutable' USING ERRCODE='55000'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER city_membership_template_immutable BEFORE UPDATE OR DELETE ON marketplace.city_commercial_membership_document_policies
 FOR EACH ROW EXECUTE FUNCTION marketplace.guard_city_commercial_membership_template();
CREATE TRIGGER city_membership_template_no_truncate BEFORE TRUNCATE ON marketplace.city_commercial_membership_document_policies
 FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();
CREATE TRIGGER city_membership_document_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.city_commercial_membership_documents
 FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();

CREATE FUNCTION marketplace.list_my_city_commercial_membership_documents()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object(
  'enrollment_id',e.id,'role',e.role,'accepted_at',e.accepted_at,
  'terms_version',p.terms_version,'terms_sha256',p.terms_sha256,'privacy_version',p.privacy_version,
  'policy_id',p.id,'role_current',coalesce(marketplace.city_commercial_actor_activation_is_current(a.id),false),
  'templates',(SELECT coalesce(jsonb_agg(jsonb_build_object('document_policy_id',t.id,'kind',t.kind,
    'template_version',t.template_version,'template_sha256',t.template_sha256,
    'can_issue',t.enabled AND t.revoked_at IS NULL AND t.effective_at<=clock_timestamp() AND t.expires_at>clock_timestamp()
      AND (t.kind='AGREEMENT_RECEIPT' OR coalesce(marketplace.city_commercial_actor_activation_is_current(a.id),false)),
    'document_id',d.id,'issued_at',d.issued_at) ORDER BY t.kind,t.effective_at,t.id),'[]'::jsonb)
    FROM marketplace.city_commercial_membership_document_policies t
    LEFT JOIN marketplace.city_commercial_membership_documents d ON d.document_policy_id=t.id AND d.enrollment_id=e.id AND d.owner_user_id=e.applicant_id
    WHERE t.enrollment_policy_id=p.id AND (d.id IS NOT NULL OR (t.enabled AND t.revoked_at IS NULL AND t.effective_at<=clock_timestamp() AND t.expires_at>clock_timestamp()))))
 ORDER BY e.accepted_at,e.id),'[]'::jsonb)
 FROM marketplace.city_commercial_enrollments e JOIN marketplace.city_commercial_enrollment_policies p ON p.id=e.policy_id
 LEFT JOIN marketplace.city_commercial_actor_activations a ON a.enrollment_id=e.id AND a.actor_user_id=e.applicant_id
 WHERE e.applicant_id=auth.uid()
$$;
CREATE FUNCTION marketplace.issue_my_city_commercial_membership_document(p_enrollment_id uuid,p_document_policy_id uuid,p_request_id uuid,p_confirmed boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=auth.uid();e marketplace.city_commercial_enrollments;t marketplace.city_commercial_membership_document_policies;
 a uuid; prior marketplace.city_commercial_membership_documents; doc uuid;
BEGIN
 IF actor IS NULL OR p_enrollment_id IS NULL OR p_document_policy_id IS NULL OR p_request_id IS NULL OR p_confirmed IS DISTINCT FROM true THEN
  RAISE EXCEPTION 'city_membership_document_confirmation_required' USING ERRCODE='22023'; END IF;
 SELECT * INTO e FROM marketplace.city_commercial_enrollments WHERE id=p_enrollment_id AND applicant_id=actor FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_membership_document_owner_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO t FROM marketplace.city_commercial_membership_document_policies WHERE id=p_document_policy_id AND enrollment_policy_id=e.policy_id
 AND enabled AND revoked_at IS NULL AND effective_at<=clock_timestamp() AND expires_at>clock_timestamp() FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_membership_template_unavailable' USING ERRCODE='55000'; END IF;
 IF t.kind<>'AGREEMENT_RECEIPT' THEN
  SELECT id INTO a FROM marketplace.city_commercial_actor_activations WHERE enrollment_id=e.id AND actor_user_id=actor AND role=e.role;
  IF a IS NULL OR NOT marketplace.lock_city_commercial_actor_activation_current(a) THEN RAISE EXCEPTION 'city_membership_current_role_required' USING ERRCODE='55000'; END IF;
 END IF;
 SELECT * INTO prior FROM marketplace.city_commercial_membership_documents WHERE owner_user_id=actor AND request_id=p_request_id;
 IF FOUND THEN IF (prior.enrollment_id,prior.document_policy_id) IS DISTINCT FROM (e.id,t.id) THEN RAISE EXCEPTION 'city_membership_document_conflicting_replay' USING ERRCODE='22023'; END IF; RETURN prior.id; END IF;
 INSERT INTO marketplace.city_commercial_membership_documents(enrollment_id,document_policy_id,owner_user_id,activation_id,request_id)
 VALUES(e.id,t.id,actor,a,p_request_id) ON CONFLICT(enrollment_id,document_policy_id) DO NOTHING RETURNING id INTO doc;
 IF doc IS NULL THEN SELECT id INTO doc FROM marketplace.city_commercial_membership_documents WHERE enrollment_id=e.id AND document_policy_id=t.id AND owner_user_id=actor; RETURN doc; END IF;
 INSERT INTO marketplace.audit_events(actor_user_id,action,target_type,target_id,request_id,event_metadata)
 VALUES(actor,'CITY_COMMERCIAL_MEMBERSHIP_DOCUMENT_ISSUED','city_membership_document',doc,p_request_id::text,jsonb_build_object('kind',t.kind,'template_version',t.template_version));
 RETURN doc;
END $$;

-- Minimal printable metadata, never raw auth/customer/org/KYC identifiers or
-- private evidence. Download requester verifies approved content separately.
CREATE FUNCTION marketplace.read_my_city_commercial_membership_document(p_document_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
 SELECT jsonb_build_object('document_id',d.id,'kind',t.kind,'template_version',t.template_version,'template_sha256',t.template_sha256,
  'role',e.role,'issued_at',d.issued_at,'accepted_at',e.accepted_at,'activated_at',a.activated_at,
  'organisation_display_name',o.public_name,'policy_id',p.id,'terms_version',p.terms_version,'terms_sha256',p.terms_sha256,
  'privacy_version',p.privacy_version,'status',
   CASE WHEN NOT t.enabled OR t.revoked_at IS NOT NULL OR t.effective_at>clock_timestamp() OR t.expires_at<=clock_timestamp() THEN 'INACTIVE'
   WHEN t.kind='AGREEMENT_RECEIPT' THEN 'ACCEPTANCE_RECEIPT'
   WHEN marketplace.city_commercial_actor_activation_is_current(a.id) THEN 'CURRENT_GRAMSETU_ROLE'
   ELSE 'INACTIVE' END,
  'official_government_credential',false,'digital_signature',false)
 FROM marketplace.city_commercial_membership_documents d JOIN marketplace.city_commercial_enrollments e ON e.id=d.enrollment_id AND e.applicant_id=d.owner_user_id
 JOIN marketplace.city_commercial_membership_document_policies t ON t.id=d.document_policy_id AND t.enrollment_policy_id=e.policy_id
 JOIN marketplace.city_commercial_enrollment_policies p ON p.id=e.policy_id
 LEFT JOIN marketplace.city_commercial_actor_activations a ON a.id=d.activation_id AND a.enrollment_id=e.id AND a.actor_user_id=d.owner_user_id
 LEFT JOIN marketplace.organisations o ON o.id=a.organisation_id
 WHERE d.id=p_document_id AND d.owner_user_id=auth.uid()
$$;
REVOKE ALL ON FUNCTION marketplace.guard_city_commercial_membership_template(),marketplace.list_my_city_commercial_membership_documents(),
 marketplace.issue_my_city_commercial_membership_document(uuid,uuid,uuid,boolean),marketplace.read_my_city_commercial_membership_document(uuid) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.list_my_city_commercial_membership_documents(),
 marketplace.issue_my_city_commercial_membership_document(uuid,uuid,uuid,boolean),marketplace.read_my_city_commercial_membership_document(uuid) TO authenticated;
COMMIT;
