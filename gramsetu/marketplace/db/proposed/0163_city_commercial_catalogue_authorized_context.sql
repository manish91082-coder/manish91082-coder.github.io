-- Scoped commercial catalogue reads, trusted discovery consent only; no
-- publication authority or client grants. Default empty.
BEGIN;
CREATE TABLE marketplace.city_commercial_catalogue_source_discovery_grants (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 seller_organisation_id uuid NOT NULL REFERENCES marketplace.organisations(id),
 seller_location_id uuid NOT NULL REFERENCES marketplace.inventory_locations(id),
 producer_organisation_id uuid NOT NULL REFERENCES marketplace.organisations(id),
 producer_site_id uuid NOT NULL REFERENCES marketplace.producer_sites(id),
 consent_evidence_sha256 text NOT NULL CHECK(consent_evidence_sha256~'^[a-f0-9]{64}$'),
 granted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 expires_at timestamptz NOT NULL CHECK(isfinite(expires_at) AND expires_at>granted_at),
 revoked_at timestamptz,
 CHECK(seller_organisation_id<>producer_organisation_id)
);
CREATE UNIQUE INDEX city_catalogue_source_current_grant ON marketplace.city_commercial_catalogue_source_discovery_grants(seller_location_id,producer_site_id) WHERE revoked_at IS NULL;
ALTER TABLE marketplace.city_commercial_catalogue_source_discovery_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_commercial_catalogue_source_discovery_grants FORCE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.city_commercial_catalogue_source_discovery_grants FROM PUBLIC,anonymous,authenticated;
CREATE TRIGGER city_catalogue_source_grant_immutable BEFORE UPDATE OR DELETE ON marketplace.city_commercial_catalogue_source_discovery_grants
 FOR EACH ROW EXECUTE FUNCTION marketplace.restrict_city_commercial_origin_supply_update();
CREATE TRIGGER city_catalogue_source_grant_no_truncate BEFORE TRUNCATE ON marketplace.city_commercial_catalogue_source_discovery_grants
 FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();

CREATE FUNCTION marketplace.read_my_city_commercial_catalogue_context(p_category text,p_search text,p_limit integer DEFAULT 20)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=auth.uid(); policy jsonb; seller_sites jsonb; sources jsonb; families jsonb;
BEGIN
 IF actor IS NULL OR p_category IS NULL OR p_search IS NULL OR length(p_search)>100 OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 50
 THEN RAISE EXCEPTION 'city_catalogue_context_scope_required' USING ERRCODE='42501'; END IF;
 policy:=marketplace.read_city_commercial_catalogue_policy(p_category);
 SELECT coalesce(jsonb_agg(to_jsonb(r)),'[]'::jsonb) INTO seller_sites FROM (
 SELECT a.inventory_location_id location_id,a.organisation_id,l.location_name
 FROM marketplace.city_commercial_actor_activations a
 JOIN marketplace.listing_draft_site_access g ON g.location_id=a.inventory_location_id AND g.user_id=actor AND g.capability='AUTHOR' AND g.revoked_at IS NULL
 JOIN marketplace.inventory_locations l ON l.id=a.inventory_location_id
 WHERE a.role='SELLER' AND a.actor_user_id=actor AND marketplace.city_commercial_actor_activation_is_current(a.id) AND policy IS NOT NULL
 ORDER BY l.location_name,a.id LIMIT 20
 ) r;
 SELECT coalesce(jsonb_agg(to_jsonb(r)),'[]'::jsonb) INTO sources FROM (
 SELECT g.seller_location_id location_id,g.producer_site_id,g.producer_organisation_id,o.public_name,l.site_name,l.district,l.activity_types
 FROM marketplace.city_commercial_catalogue_source_discovery_grants g
 JOIN marketplace.producer_sites l ON l.id=g.producer_site_id AND l.organisation_id=g.producer_organisation_id
 JOIN marketplace.organisations o ON o.id=g.producer_organisation_id
 JOIN marketplace.inventory_locations sellerloc ON sellerloc.id=g.seller_location_id AND sellerloc.organisation_id=g.seller_organisation_id
 WHERE policy IS NOT NULL AND g.revoked_at IS NULL AND g.expires_at>clock_timestamp()
 AND EXISTS(SELECT 1 FROM jsonb_array_elements(seller_sites) x WHERE x->>'location_id'=g.seller_location_id::text AND x->>'organisation_id'=g.seller_organisation_id::text)
 AND marketplace.city_commercial_producer_site_is_current(g.producer_organisation_id,g.producer_site_id)
 ORDER BY o.public_name,l.site_name,g.id LIMIT 50
 ) r;
 SELECT coalesce(jsonb_agg(to_jsonb(r)),'[]'::jsonb) INTO families FROM (
 SELECT id family_id,family_name,category_group FROM marketplace.catalogue_families
 WHERE policy IS NOT NULL AND jsonb_array_length(seller_sites)>0 AND category_code=p_category AND family_status<>'ARCHIVED'
 AND (p_search='' OR strpos(lower(family_name),lower(btrim(p_search)))>0)
 ORDER BY family_name,id LIMIT p_limit
 ) r;
 RETURN jsonb_build_object('policy',policy,'seller_sites',seller_sites,'sources',sources,'families',families);
END $$;

CREATE FUNCTION marketplace.read_my_city_commercial_catalogue_permissions(p_draft uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=auth.uid(); d marketplace.city_commercial_catalogue_submissions; r marketplace.city_commercial_catalogue_reviews; producer boolean; reviewer boolean; ops boolean;
BEGIN
 SELECT * INTO d FROM marketplace.city_commercial_catalogue_submissions WHERE draft_id=p_draft;
 IF actor IS NULL OR NOT FOUND THEN RETURN NULL; END IF;
 SELECT * INTO r FROM marketplace.city_commercial_catalogue_reviews WHERE draft_id=p_draft;
 producer:=actor<>d.author_id AND EXISTS(SELECT 1 FROM marketplace.city_commercial_actor_activations a WHERE a.role='PRODUCER' AND a.actor_user_id=actor AND a.organisation_id=d.producer_id AND a.producer_site_id=d.producer_site_id AND marketplace.city_commercial_actor_activation_is_current(a.id));
 reviewer:=actor<>d.author_id AND EXISTS(SELECT 1 FROM marketplace.listing_draft_site_access g JOIN marketplace.platform_roles pr ON pr.user_id=g.user_id AND pr.platform_role='VERIFIER' AND pr.revoked_at IS NULL WHERE g.location_id=d.seller_location_id AND g.user_id=actor AND g.capability='REVIEWER' AND g.revoked_at IS NULL)
 AND NOT EXISTS(SELECT 1 FROM marketplace.organisation_members WHERE organisation_id IN(d.seller_id,d.producer_id) AND user_id=actor AND membership_status='ACTIVE');
 ops:=actor<>d.author_id AND EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=actor AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL)
 AND NOT EXISTS(SELECT 1 FROM marketplace.organisation_members WHERE organisation_id IN(d.seller_id,d.producer_id) AND user_id=actor AND membership_status='ACTIVE');
 IF NOT (actor=d.author_id OR producer OR reviewer OR ops) THEN RETURN NULL; END IF;
 RETURN jsonb_build_object('draft_id',d.draft_id,'is_author',actor=d.author_id,'can_producer_confirm',producer,'can_review',reviewer,'can_publish',ops AND r.reviewer_id IS NOT NULL AND actor<>r.reviewer_id,'materials',d.materials,'activity_claim',d.activity_claim,'producer_site_name',(SELECT site_name FROM marketplace.producer_sites WHERE id=d.producer_site_id));
END $$;

-- Reviewer can request exact approved hashes for independently authenticated
-- evidence renderer; no object key, raw proof, document number or identity data.
CREATE FUNCTION marketplace.read_city_commercial_catalogue_review_evidence(p_draft uuid,p_manifest uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE a jsonb; m marketplace.city_commercial_catalogue_evidence_manifests; d marketplace.city_commercial_catalogue_submissions;
BEGIN
 a:=marketplace.read_my_city_commercial_catalogue_permissions(p_draft);
 IF coalesce((a->>'can_review')::boolean,false) IS NOT TRUE OR NOT marketplace.lock_city_commercial_catalogue_evidence(p_draft,p_manifest)
 THEN RAISE EXCEPTION 'city_catalogue_review_evidence_scope_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO m FROM marketplace.city_commercial_catalogue_evidence_manifests WHERE id=p_manifest AND draft_id=p_draft;
 SELECT * INTO d FROM marketplace.city_commercial_catalogue_submissions WHERE draft_id=p_draft;
 RETURN jsonb_build_object('draft_id',p_draft,'manifest_id',m.id,'manifest_sha256',m.manifest_sha256,'origin_sha256',m.origin_sha256,
 'media_sha256',m.media_sha256,'rights_sha256',m.rights_evidence_sha256,'compliance_sha256',m.compliance_evidence,
 'product_name',d.product_name,'variant_name',d.variant_name,'pack_quantity',d.pack_quantity,'pack_unit',d.pack_unit,'materials',d.materials,
 'activity_claim',d.activity_claim,'price_minor',d.price_minor,'producer_site_id',d.producer_site_id);
END $$;
REVOKE ALL ON FUNCTION marketplace.read_my_city_commercial_catalogue_context(text,text,integer),marketplace.read_my_city_commercial_catalogue_permissions(uuid),
 marketplace.read_city_commercial_catalogue_review_evidence(uuid,uuid) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.read_my_city_commercial_catalogue_context(text,text,integer),marketplace.read_my_city_commercial_catalogue_permissions(uuid),
 marketplace.read_city_commercial_catalogue_review_evidence(uuid,uuid) TO authenticated;
COMMIT;
