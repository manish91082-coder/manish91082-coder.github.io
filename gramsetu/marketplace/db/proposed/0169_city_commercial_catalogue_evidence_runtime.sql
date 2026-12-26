-- Dormant private artifact lookup. Separate read-only, server-verified reviewer
-- runtime; no client-issued grants, no provider credentials or external access.
BEGIN;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='gramsetu_commercial_catalogue_evidence_runtime') THEN
  RAISE EXCEPTION 'preexisting_catalogue_evidence_runtime_role_requires_manual_review';
 END IF;
 CREATE ROLE gramsetu_commercial_catalogue_evidence_runtime NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
END $$;
CREATE SCHEMA gramsetu_catalogue_evidence_runtime;
REVOKE ALL ON SCHEMA gramsetu_catalogue_evidence_runtime FROM PUBLIC,anonymous,authenticated;
GRANT USAGE ON SCHEMA gramsetu_catalogue_evidence_runtime TO gramsetu_commercial_catalogue_evidence_runtime;
ALTER DEFAULT PRIVILEGES IN SCHEMA gramsetu_catalogue_evidence_runtime REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
CREATE TABLE marketplace.city_commercial_catalogue_artifact_locators (
 manifest_id uuid NOT NULL REFERENCES marketplace.city_commercial_catalogue_evidence_manifests(id),
 artifact_kind text NOT NULL CHECK(artifact_kind IN('MANIFEST','ORIGIN','MEDIA','RIGHTS','COMPLIANCE')),
 compliance_type text NOT NULL DEFAULT '',
 logical_key text NOT NULL UNIQUE,
 artifact_sha256 text NOT NULL CHECK(artifact_sha256~'^[a-f0-9]{64}$'),
 mime_type text NOT NULL,
 byte_count integer NOT NULL,
 registered_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(manifest_id,artifact_kind,compliance_type),
 CHECK((artifact_kind='COMPLIANCE' AND length(btrim(compliance_type)) BETWEEN 1 AND 80) OR (artifact_kind<>'COMPLIANCE' AND compliance_type='')),
 CHECK(logical_key~('^catalogue-evidence/'||manifest_id::text||'/[A-Za-z0-9_-]{1,100}$')),
 CHECK((artifact_kind='MEDIA' AND mime_type IN('image/png','image/jpeg','image/webp') AND byte_count BETWEEN 1 AND 8388608)
 OR (artifact_kind<>'MEDIA' AND mime_type='text/plain' AND byte_count BETWEEN 1 AND 256000))
);
ALTER TABLE marketplace.city_commercial_catalogue_artifact_locators ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_commercial_catalogue_artifact_locators FORCE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.city_commercial_catalogue_artifact_locators FROM PUBLIC,anonymous,authenticated,gramsetu_commercial_catalogue_evidence_runtime;
CREATE TRIGGER city_catalogue_artifact_locator_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.city_commercial_catalogue_artifact_locators
 FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();

CREATE FUNCTION gramsetu_catalogue_evidence_runtime.authorize_review_artifacts(p_reviewer_user_id uuid,p_draft_id uuid,p_manifest_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE d marketplace.city_commercial_catalogue_submissions; m marketplace.city_commercial_catalogue_evidence_manifests;
 expected integer; descriptors jsonb; total_size bigint; n integer;
BEGIN
 IF p_reviewer_user_id IS NULL OR p_draft_id IS NULL OR p_manifest_id IS NULL THEN
  RAISE EXCEPTION 'city_catalogue_artifact_scope_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO d FROM marketplace.city_commercial_catalogue_submissions WHERE draft_id=p_draft_id FOR SHARE;
 IF NOT FOUND OR p_reviewer_user_id=d.author_id OR EXISTS(SELECT 1 FROM marketplace.organisation_members WHERE organisation_id IN(d.seller_id,d.producer_id) AND user_id=p_reviewer_user_id AND membership_status='ACTIVE')
 THEN RAISE EXCEPTION 'city_catalogue_artifact_scope_required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM marketplace.platform_roles r
 JOIN marketplace.listing_draft_site_access g ON g.user_id=r.user_id AND g.location_id=d.seller_location_id AND g.capability='REVIEWER' AND g.revoked_at IS NULL
 WHERE r.user_id=p_reviewer_user_id AND r.platform_role='VERIFIER' AND r.revoked_at IS NULL FOR SHARE OF r,g;
 IF NOT FOUND OR NOT marketplace.lock_city_commercial_catalogue_evidence(d.draft_id,p_manifest_id) THEN
  RAISE EXCEPTION 'city_catalogue_artifact_scope_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO m FROM marketplace.city_commercial_catalogue_evidence_manifests WHERE id=p_manifest_id AND draft_id=d.draft_id FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_catalogue_artifact_scope_required' USING ERRCODE='42501'; END IF;
 SELECT count(*)::integer+4 INTO expected FROM jsonb_object_keys(m.compliance_evidence);
 IF expected NOT BETWEEN 5 AND 14 THEN RAISE EXCEPTION 'city_catalogue_artifact_manifest_invalid' USING ERRCODE='55000'; END IF;
 -- Lock immutable descriptors; exact completeness and hash matching. No
 -- original canonical object keys or arbitrary storage locations are returned.
 PERFORM 1 FROM marketplace.city_commercial_catalogue_artifact_locators WHERE manifest_id=m.id ORDER BY artifact_kind,compliance_type FOR SHARE;
 SELECT count(*),coalesce(sum(byte_count),0),coalesce(jsonb_agg(jsonb_build_object('kind',artifact_kind,'complianceType',compliance_type,'logicalKey',logical_key,'sha256',artifact_sha256,'mimeType',mime_type,'byteCount',byte_count) ORDER BY artifact_kind,compliance_type),'[]'::jsonb)
 INTO n,total_size,descriptors FROM marketplace.city_commercial_catalogue_artifact_locators a
 WHERE a.manifest_id=m.id AND a.registered_at>=m.registered_at AND a.artifact_sha256=CASE a.artifact_kind
  WHEN 'MANIFEST' THEN m.manifest_sha256 WHEN 'ORIGIN' THEN m.origin_sha256 WHEN 'MEDIA' THEN m.media_sha256 WHEN 'RIGHTS' THEN m.rights_evidence_sha256
  WHEN 'COMPLIANCE' THEN m.compliance_evidence->>a.compliance_type ELSE NULL END;
 IF n<>expected OR total_size>12582912 OR (SELECT count(*) FROM marketplace.city_commercial_catalogue_artifact_locators WHERE manifest_id=m.id)<>expected
 THEN RAISE EXCEPTION 'city_catalogue_artifact_manifest_incomplete' USING ERRCODE='55000'; END IF;
 RETURN jsonb_build_object('draftId',d.draft_id,'manifestId',m.id,'artifacts',descriptors);
END $$;
REVOKE ALL ON FUNCTION gramsetu_catalogue_evidence_runtime.authorize_review_artifacts(uuid,uuid,uuid) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION gramsetu_catalogue_evidence_runtime.authorize_review_artifacts(uuid,uuid,uuid)
 TO gramsetu_commercial_catalogue_evidence_runtime;
COMMIT;
