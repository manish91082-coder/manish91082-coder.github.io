-- Default-empty real-capable catalogue workflow. No policy/evidence/offer seeded.
BEGIN;
CREATE TABLE marketplace.city_commercial_catalogue_policies (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 mode text NOT NULL CHECK(mode IN('test','live')),
 category_code text NOT NULL CHECK(category_code IN('ART')),
 approval_sha256 text NOT NULL CHECK(approval_sha256~'^[a-f0-9]{64}$'),
 supply_terms_sha256 text NOT NULL CHECK(supply_terms_sha256~'^[a-f0-9]{64}$'),
 required_compliance_types text[] NOT NULL CHECK(cardinality(required_compliance_types) BETWEEN 1 AND 10),
 enabled boolean NOT NULL DEFAULT false,
 effective_at timestamptz NOT NULL CHECK(isfinite(effective_at)),
 expires_at timestamptz NOT NULL CHECK(isfinite(expires_at) AND expires_at>effective_at),
 revoked_at timestamptz,
 CHECK(revoked_at IS NULL OR NOT enabled)
);
CREATE UNIQUE INDEX city_commercial_catalogue_current_policy ON marketplace.city_commercial_catalogue_policies(mode,category_code) WHERE enabled AND revoked_at IS NULL;
CREATE TABLE marketplace.city_commercial_catalogue_submissions (
 draft_id uuid PRIMARY KEY REFERENCES marketplace.listing_drafts(id),
 revision integer NOT NULL,
 policy_id uuid NOT NULL REFERENCES marketplace.city_commercial_catalogue_policies(id),
 author_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 seller_id uuid NOT NULL REFERENCES marketplace.organisations(id),
 seller_location_id uuid NOT NULL REFERENCES marketplace.inventory_locations(id),
 producer_id uuid NOT NULL REFERENCES marketplace.organisations(id),
 producer_site_id uuid NOT NULL REFERENCES marketplace.producer_sites(id),
 family_id uuid NOT NULL REFERENCES marketplace.catalogue_families(id),
 product_name text NOT NULL CHECK(length(btrim(product_name)) BETWEEN 2 AND 160),
 variant_name text NOT NULL CHECK(length(btrim(variant_name)) BETWEEN 1 AND 80),
 pack_quantity integer NOT NULL CHECK(pack_quantity BETWEEN 1 AND 1000),
 pack_unit text NOT NULL CHECK(pack_unit IN('piece','set')),
 materials text NOT NULL CHECK(length(btrim(materials)) BETWEEN 2 AND 500),
 activity_claim text NOT NULL CHECK(activity_claim IN('MADE','PROCESSED','PACKED','ASSEMBLED')),
 price_minor bigint NOT NULL CHECK(price_minor BETWEEN 100 AND 999999999),
 submitted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(seller_id,family_id,product_name,variant_name,pack_quantity,pack_unit),
 FOREIGN KEY(draft_id,revision) REFERENCES marketplace.listing_draft_revisions(draft_id,revision),
 CHECK(seller_id<>producer_id)
);
CREATE TABLE marketplace.city_commercial_catalogue_producer_consents (
 draft_id uuid PRIMARY KEY REFERENCES marketplace.city_commercial_catalogue_submissions(draft_id),
 producer_actor_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 terms_sha256 text NOT NULL CHECK(terms_sha256~'^[a-f0-9]{64}$'),
 request_id uuid NOT NULL,
 accepted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(producer_actor_id,request_id)
);
-- Opaque, trusted upload/processing service creates this record. Clients never
-- provide or read a raw object key, document number, or evidence hash claim.
CREATE TABLE marketplace.city_commercial_catalogue_evidence_manifests (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 draft_id uuid NOT NULL REFERENCES marketplace.city_commercial_catalogue_submissions(draft_id),
 private_evidence_reference uuid NOT NULL UNIQUE,
 manifest_sha256 text NOT NULL CHECK(manifest_sha256~'^[a-f0-9]{64}$'),
 origin_private_object_key text NOT NULL CHECK(length(btrim(origin_private_object_key)) BETWEEN 5 AND 300),
 origin_sha256 text NOT NULL CHECK(origin_sha256~'^[a-f0-9]{64}$'),
 media_object_key text NOT NULL CHECK(length(btrim(media_object_key)) BETWEEN 5 AND 300),
 media_sha256 text NOT NULL CHECK(media_sha256~'^[a-f0-9]{64}$'),
 media_rights_basis text NOT NULL CHECK(length(btrim(media_rights_basis)) BETWEEN 4 AND 160),
 rights_evidence_sha256 text NOT NULL CHECK(rights_evidence_sha256~'^[a-f0-9]{64}$'),
 compliance_evidence jsonb NOT NULL CHECK(jsonb_typeof(compliance_evidence)='object'),
 registered_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 expires_at timestamptz NOT NULL CHECK(isfinite(expires_at)),
 revoked_at timestamptz,
 CHECK(expires_at>registered_at)
);
CREATE UNIQUE INDEX city_catalogue_current_manifest ON marketplace.city_commercial_catalogue_evidence_manifests(draft_id) WHERE revoked_at IS NULL;
CREATE TABLE marketplace.city_commercial_catalogue_reviews (
 draft_id uuid PRIMARY KEY REFERENCES marketplace.city_commercial_catalogue_submissions(draft_id),
 revision integer NOT NULL,
 evidence_manifest_id uuid NOT NULL REFERENCES marketplace.city_commercial_catalogue_evidence_manifests(id),
 reviewer_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 review_request_id uuid NOT NULL,
 reviewed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(reviewer_id,review_request_id),
 FOREIGN KEY(draft_id,revision) REFERENCES marketplace.listing_draft_reviews(draft_id,revision)
);
CREATE TABLE marketplace.city_commercial_catalogue_publications (
 draft_id uuid PRIMARY KEY REFERENCES marketplace.city_commercial_catalogue_reviews(draft_id),
 sku_id uuid NOT NULL UNIQUE REFERENCES marketplace.product_skus(id),
 listing_id uuid NOT NULL UNIQUE REFERENCES marketplace.seller_listings(id),
 origin_claim_id uuid NOT NULL UNIQUE REFERENCES marketplace.origin_claims(id),
 source_link_id uuid NOT NULL UNIQUE REFERENCES marketplace.city_commercial_origin_supply_links(id),
 approved_by uuid NOT NULL REFERENCES neon_auth."user"(id),
 request_id uuid NOT NULL,
 published_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(approved_by,request_id)
);
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['city_commercial_catalogue_policies','city_commercial_catalogue_submissions','city_commercial_catalogue_producer_consents','city_commercial_catalogue_evidence_manifests','city_commercial_catalogue_reviews','city_commercial_catalogue_publications'] LOOP
 EXECUTE format('ALTER TABLE marketplace.%I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('ALTER TABLE marketplace.%I FORCE ROW LEVEL SECURITY',t);
 EXECUTE format('REVOKE ALL ON marketplace.%I FROM PUBLIC,anonymous,authenticated',t);
 END LOOP;
 FOREACH t IN ARRAY ARRAY['city_commercial_catalogue_submissions','city_commercial_catalogue_producer_consents','city_commercial_catalogue_reviews','city_commercial_catalogue_publications'] LOOP
 EXECUTE format('CREATE TRIGGER catalogue_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.%I FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite()',t);
 END LOOP;
END $$;
CREATE TRIGGER city_catalogue_manifest_immutable BEFORE UPDATE OR DELETE ON marketplace.city_commercial_catalogue_evidence_manifests
 FOR EACH ROW EXECUTE FUNCTION marketplace.restrict_city_commercial_origin_supply_update();
CREATE TRIGGER city_catalogue_manifest_no_truncate BEFORE TRUNCATE ON marketplace.city_commercial_catalogue_evidence_manifests
 FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();
CREATE FUNCTION marketplace.guard_city_commercial_catalogue_policy() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF TG_OP<>'UPDATE' OR (to_jsonb(NEW)-ARRAY['enabled','revoked_at']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['enabled','revoked_at'])
 OR OLD.revoked_at IS NOT NULL THEN RAISE EXCEPTION 'catalogue_policy_history_immutable' USING ERRCODE='55000'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER city_catalogue_policy_immutable BEFORE UPDATE OR DELETE ON marketplace.city_commercial_catalogue_policies
 FOR EACH ROW EXECUTE FUNCTION marketplace.guard_city_commercial_catalogue_policy();
CREATE TRIGGER city_catalogue_policy_no_truncate BEFORE TRUNCATE ON marketplace.city_commercial_catalogue_policies
 FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();

CREATE FUNCTION marketplace.read_city_commercial_catalogue_policy(p_category text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
 SELECT jsonb_build_object('policy_id',id,'category',category_code,'mode',mode,'supply_terms_sha256',supply_terms_sha256,'required_compliance_types',required_compliance_types)
 FROM marketplace.city_commercial_catalogue_policies WHERE auth.uid() IS NOT NULL AND category_code=p_category AND enabled AND revoked_at IS NULL
 AND effective_at<=clock_timestamp() AND expires_at>clock_timestamp() AND marketplace.commercial_payment_mode_matches_database(mode)
$$;

-- Existing canonical draft/site ACL remains authoritative; new commercial
-- submission requires current verified real-capable seller AND producer.
CREATE FUNCTION marketplace.submit_city_commercial_catalogue_draft(p_draft uuid,p_policy uuid,p_location uuid,p_family uuid,p_producer_site uuid,
 p_name text,p_variant text,p_quantity integer,p_unit text,p_materials text,p_activity text,p_price_minor bigint,p_confirmed boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=auth.uid(); seller uuid; producer uuid; policy marketplace.city_commercial_catalogue_policies; prior marketplace.city_commercial_catalogue_submissions;
BEGIN
 IF actor IS NULL OR p_draft IS NULL OR p_policy IS NULL OR p_location IS NULL OR p_family IS NULL OR p_producer_site IS NULL
 OR p_name IS NULL OR p_variant IS NULL OR p_materials IS NULL OR p_quantity IS NULL OR p_unit IS NULL OR p_activity IS NULL OR p_price_minor IS NULL
 OR length(btrim(p_name)) NOT BETWEEN 2 AND 160 OR length(btrim(p_variant)) NOT BETWEEN 1 AND 80
 OR length(btrim(p_materials)) NOT BETWEEN 2 AND 500 OR p_quantity NOT BETWEEN 1 AND 1000 OR p_unit NOT IN('piece','set')
 OR p_activity NOT IN('MADE','PROCESSED','PACKED','ASSEMBLED') OR p_price_minor NOT BETWEEN 100 AND 999999999 OR p_confirmed IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'city_catalogue_confirmation_required' USING ERRCODE='22023'; END IF;
 SELECT * INTO policy FROM marketplace.city_commercial_catalogue_policies WHERE id=p_policy AND enabled AND revoked_at IS NULL
 AND effective_at<=clock_timestamp() AND expires_at>clock_timestamp() AND marketplace.commercial_payment_mode_matches_database(mode) FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_catalogue_policy_closed' USING ERRCODE='55000'; END IF;
 SELECT organisation_id INTO seller FROM marketplace.city_commercial_actor_activations WHERE role='SELLER' AND actor_user_id=actor AND inventory_location_id=p_location;
 SELECT organisation_id INTO producer FROM marketplace.producer_sites WHERE id=p_producer_site AND p_activity=ANY(activity_types);
 IF seller IS NULL OR producer IS NULL OR seller=producer OR NOT marketplace.lock_city_commercial_seller_site_current(seller,p_location)
 OR NOT marketplace.lock_city_commercial_producer_site_current(producer,p_producer_site)
 OR marketplace.listing_draft_site_organisation(p_location,'AUTHOR') IS DISTINCT FROM seller THEN
  RAISE EXCEPTION 'city_catalogue_actor_site_scope_required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM marketplace.catalogue_families WHERE id=p_family AND category_code=policy.category_code AND family_status<>'ARCHIVED' FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_catalogue_category_not_supported' USING ERRCODE='55000'; END IF;
 SELECT * INTO prior FROM marketplace.city_commercial_catalogue_submissions WHERE draft_id=p_draft;
 IF FOUND THEN
  IF (prior.policy_id,prior.author_id,prior.seller_id,prior.seller_location_id,prior.producer_id,prior.producer_site_id,prior.family_id,prior.product_name,prior.variant_name,prior.pack_quantity,prior.pack_unit,prior.materials,prior.activity_claim,prior.price_minor)
  IS DISTINCT FROM (p_policy,actor,seller,p_location,producer,p_producer_site,p_family,btrim(p_name),btrim(p_variant),p_quantity,p_unit,btrim(p_materials),p_activity,p_price_minor)
  THEN RAISE EXCEPTION 'city_catalogue_conflicting_replay' USING ERRCODE='22023'; END IF;
  RETURN prior.draft_id;
 END IF;
 -- A legacy draft cannot retrospectively be labelled real commercial.
 IF EXISTS(SELECT 1 FROM marketplace.listing_drafts WHERE id=p_draft) THEN RAISE EXCEPTION 'city_catalogue_prior_draft_denied' USING ERRCODE='22023'; END IF;
 PERFORM marketplace.save_listing_draft_revision(p_draft,p_location,p_family,0,left(btrim(p_name)||' · '||btrim(p_variant)||' · '||btrim(p_materials),500), 'COMMERCIAL-'||p_draft,true);
 INSERT INTO marketplace.city_commercial_catalogue_submissions(draft_id,revision,policy_id,author_id,seller_id,seller_location_id,producer_id,producer_site_id,family_id,product_name,variant_name,pack_quantity,pack_unit,materials,activity_claim,price_minor)
 VALUES(p_draft,1,p_policy,actor,seller,p_location,producer,p_producer_site,p_family,btrim(p_name),btrim(p_variant),p_quantity,p_unit,btrim(p_materials),p_activity,p_price_minor);
 INSERT INTO marketplace.audit_events(actor_user_id,action,target_type,target_id,request_id,event_metadata)
 VALUES(actor,'CITY_COMMERCIAL_CATALOGUE_SUBMITTED','listing_draft',p_draft,p_draft::text,jsonb_build_object('sale_ready',false));
 RETURN p_draft;
END $$;

CREATE FUNCTION marketplace.confirm_city_commercial_catalogue_producer(p_draft uuid,p_terms_sha256 text,p_request uuid,p_confirmed boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=auth.uid(); d marketplace.city_commercial_catalogue_submissions; p marketplace.city_commercial_catalogue_policies; old marketplace.city_commercial_catalogue_producer_consents;
BEGIN
 SELECT * INTO d FROM marketplace.city_commercial_catalogue_submissions WHERE draft_id=p_draft FOR SHARE;
 IF NOT FOUND OR actor IS NULL OR p_request IS NULL OR p_confirmed IS DISTINCT FROM true OR actor=d.author_id
 OR NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_actor_activations WHERE role='PRODUCER' AND actor_user_id=actor AND organisation_id=d.producer_id AND producer_site_id=d.producer_site_id)
 OR NOT marketplace.lock_city_commercial_producer_site_current(d.producer_id,d.producer_site_id) THEN RAISE EXCEPTION 'city_catalogue_producer_scope_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO p FROM marketplace.city_commercial_catalogue_policies WHERE id=d.policy_id AND enabled AND revoked_at IS NULL AND expires_at>clock_timestamp() FOR SHARE;
 IF NOT FOUND OR p_terms_sha256 IS DISTINCT FROM p.supply_terms_sha256 THEN RAISE EXCEPTION 'city_catalogue_producer_terms_mismatch' USING ERRCODE='42501'; END IF;
 SELECT * INTO old FROM marketplace.city_commercial_catalogue_producer_consents WHERE draft_id=d.draft_id;
 IF FOUND THEN IF (old.producer_actor_id,old.terms_sha256,old.request_id) IS DISTINCT FROM (actor,p_terms_sha256,p_request) THEN RAISE EXCEPTION 'city_catalogue_producer_conflicting_replay' USING ERRCODE='22023'; END IF; RETURN d.draft_id; END IF;
 INSERT INTO marketplace.city_commercial_catalogue_producer_consents(draft_id,producer_actor_id,terms_sha256,request_id) VALUES(d.draft_id,actor,p_terms_sha256,p_request);
 RETURN d.draft_id;
END $$;

-- Shared review/publication proof lock. Current exact approved artifact
-- reference is trusted; it does not itself assert reviewer acceptance.
CREATE FUNCTION marketplace.lock_city_commercial_catalogue_evidence(p_draft uuid,p_manifest uuid)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE d marketplace.city_commercial_catalogue_submissions; p marketplace.city_commercial_catalogue_policies; m marketplace.city_commercial_catalogue_evidence_manifests; c marketplace.city_commercial_catalogue_producer_consents;
BEGIN
 SELECT * INTO d FROM marketplace.city_commercial_catalogue_submissions WHERE draft_id=p_draft FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO p FROM marketplace.city_commercial_catalogue_policies WHERE id=d.policy_id AND enabled AND revoked_at IS NULL
 AND effective_at<=clock_timestamp() AND expires_at>clock_timestamp() AND marketplace.commercial_payment_mode_matches_database(mode) FOR SHARE;
 IF NOT FOUND OR NOT marketplace.lock_city_commercial_seller_site_current(d.seller_id,d.seller_location_id)
 OR NOT marketplace.lock_city_commercial_producer_site_current(d.producer_id,d.producer_site_id) THEN RETURN false; END IF;
 SELECT * INTO c FROM marketplace.city_commercial_catalogue_producer_consents WHERE draft_id=d.draft_id AND terms_sha256=p.supply_terms_sha256 FOR SHARE;
 IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_actor_activations WHERE role='PRODUCER' AND actor_user_id=c.producer_actor_id AND organisation_id=d.producer_id AND producer_site_id=d.producer_site_id) THEN RETURN false; END IF;
 SELECT * INTO m FROM marketplace.city_commercial_catalogue_evidence_manifests WHERE id=p_manifest AND draft_id=d.draft_id
 AND revoked_at IS NULL AND expires_at>clock_timestamp() AND registered_at>=d.submitted_at FOR SHARE;
 IF NOT FOUND OR EXISTS(SELECT 1 FROM unnest(p.required_compliance_types) k WHERE k IS NULL OR nullif(btrim(k),'') IS NULL OR NOT (m.compliance_evidence ? k) OR jsonb_typeof(m.compliance_evidence->k)<>'string' OR (m.compliance_evidence->>k)!~'^[a-f0-9]{64}$')
 OR EXISTS(SELECT 1 FROM jsonb_object_keys(m.compliance_evidence) k WHERE NOT k=ANY(p.required_compliance_types))
 THEN RETURN false; END IF;
 PERFORM 1 FROM marketplace.listing_drafts a JOIN marketplace.listing_draft_revisions r ON r.draft_id=a.id AND r.revision=a.latest_revision
 JOIN marketplace.listing_draft_site_access g ON g.location_id=a.location_id AND g.user_id=d.author_id AND g.capability='AUTHOR' AND g.revoked_at IS NULL
 WHERE a.id=d.draft_id AND a.latest_revision=d.revision AND r.submitted AND r.author_user_id=d.author_id FOR SHARE OF a,r,g;
 RETURN FOUND;
END $$;
CREATE FUNCTION marketplace.review_city_commercial_catalogue(p_draft uuid,p_manifest uuid,p_request uuid,p_confirmed boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=auth.uid(); d marketplace.city_commercial_catalogue_submissions; old marketplace.city_commercial_catalogue_reviews;
BEGIN
 IF actor IS NULL OR p_request IS NULL OR p_confirmed IS DISTINCT FROM true OR NOT marketplace.lock_city_commercial_catalogue_evidence(p_draft,p_manifest)
 THEN RAISE EXCEPTION 'city_catalogue_current_evidence_required' USING ERRCODE='55000'; END IF;
 SELECT * INTO d FROM marketplace.city_commercial_catalogue_submissions WHERE draft_id=p_draft;
 IF actor=d.author_id OR EXISTS(SELECT 1 FROM marketplace.organisation_members WHERE organisation_id IN(d.seller_id,d.producer_id) AND user_id=actor AND membership_status='ACTIVE')
 OR marketplace.listing_draft_site_organisation(d.seller_location_id,'REVIEWER') IS DISTINCT FROM d.seller_id THEN
 RAISE EXCEPTION 'city_catalogue_independent_reviewer_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO old FROM marketplace.city_commercial_catalogue_reviews WHERE draft_id=d.draft_id;
 IF FOUND THEN IF (old.evidence_manifest_id,old.reviewer_id,old.review_request_id) IS DISTINCT FROM (p_manifest,actor,p_request) THEN RAISE EXCEPTION 'city_catalogue_review_conflicting_replay' USING ERRCODE='22023'; END IF; RETURN d.draft_id; END IF;
 -- Cannot convert an already reviewed legacy draft into a commercial approval.
 IF EXISTS(SELECT 1 FROM marketplace.listing_draft_reviews WHERE draft_id=d.draft_id AND revision=d.revision) THEN RAISE EXCEPTION 'city_catalogue_prior_review_denied' USING ERRCODE='55000'; END IF;
 PERFORM marketplace.review_listing_draft_revision(d.draft_id,d.revision,'REVIEWED','Commercial exact evidence and producer consent reviewed');
 INSERT INTO marketplace.city_commercial_catalogue_reviews(draft_id,revision,evidence_manifest_id,reviewer_id,review_request_id) VALUES(d.draft_id,d.revision,p_manifest,actor,p_request);
 RETURN d.draft_id;
END $$;

CREATE FUNCTION marketplace.publish_city_commercial_catalogue(p_draft uuid,p_request uuid,p_confirmed boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=auth.uid(); d marketplace.city_commercial_catalogue_submissions; r marketplace.city_commercial_catalogue_reviews;
 m marketplace.city_commercial_catalogue_evidence_manifests; p marketplace.city_commercial_catalogue_policies; site marketplace.producer_sites;
 family marketplace.catalogue_families; old marketplace.city_commercial_catalogue_publications; sku uuid; claim uuid; listing uuid; link uuid; expiry timestamptz;
BEGIN
 SELECT * INTO r FROM marketplace.city_commercial_catalogue_reviews WHERE draft_id=p_draft FOR SHARE;
 IF NOT FOUND OR actor IS NULL OR p_request IS NULL OR p_confirmed IS DISTINCT FROM true OR NOT marketplace.lock_city_commercial_catalogue_evidence(p_draft,r.evidence_manifest_id)
 THEN RAISE EXCEPTION 'city_catalogue_publication_evidence_required' USING ERRCODE='55000'; END IF;
 SELECT * INTO d FROM marketplace.city_commercial_catalogue_submissions WHERE draft_id=p_draft;
 IF actor IN(d.author_id,r.reviewer_id) OR EXISTS(SELECT 1 FROM marketplace.organisation_members WHERE organisation_id IN(d.seller_id,d.producer_id) AND user_id=actor AND membership_status='ACTIVE')
 THEN RAISE EXCEPTION 'city_catalogue_independent_operations_required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=actor AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_catalogue_independent_operations_required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM marketplace.platform_roles role JOIN marketplace.listing_draft_site_access g ON g.user_id=role.user_id AND g.location_id=d.seller_location_id AND g.capability='REVIEWER' AND g.revoked_at IS NULL
 WHERE role.user_id=r.reviewer_id AND role.platform_role='VERIFIER' AND role.revoked_at IS NULL FOR SHARE OF role,g;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_catalogue_reviewer_revoked' USING ERRCODE='42501'; END IF;
 SELECT * INTO old FROM marketplace.city_commercial_catalogue_publications WHERE draft_id=d.draft_id;
 IF FOUND THEN IF (old.approved_by,old.request_id) IS DISTINCT FROM (actor,p_request) THEN RAISE EXCEPTION 'city_catalogue_publication_conflicting_replay' USING ERRCODE='22023'; END IF;
 RETURN jsonb_build_object('sku_id',old.sku_id,'listing_id',old.listing_id,'source_link_id',old.source_link_id,'sale_ready',false); END IF;
 SELECT * INTO m FROM marketplace.city_commercial_catalogue_evidence_manifests WHERE id=r.evidence_manifest_id;
 SELECT * INTO p FROM marketplace.city_commercial_catalogue_policies WHERE id=d.policy_id;
 SELECT * INTO site FROM marketplace.producer_sites WHERE id=d.producer_site_id;
 SELECT * INTO family FROM marketplace.catalogue_families WHERE id=d.family_id AND category_code=p.category_code AND family_status<>'ARCHIVED' FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_catalogue_category_not_supported' USING ERRCODE='55000'; END IF;
 expiry:=LEAST(m.expires_at,p.expires_at);
 INSERT INTO marketplace.product_skus(catalogue_family_id,sku_code,product_name,category_code,category_group,variant_name,net_quantity,quantity_unit,product_status)
 VALUES(d.family_id,'GS-COMM-'||d.draft_id,d.product_name,family.category_code,family.category_group,d.variant_name,d.pack_quantity,d.pack_unit,'ACTIVE') RETURNING id INTO sku;
 INSERT INTO marketplace.origin_claims(organisation_id,producer_site_id,product_sku_id,activity_claim,village,district,state,claim_status,verified_by,verified_at,valid_until)
 VALUES(d.seller_id,site.id,sku,d.activity_claim,site.village,site.district,site.state,'VERIFIED',r.reviewer_id,r.reviewed_at,(expiry AT TIME ZONE 'Asia/Kolkata')::date) RETURNING id INTO claim;
 INSERT INTO marketplace.origin_evidence(origin_claim_id,evidence_type,private_object_key,expires_on,evidence_status)
 VALUES(claim,'COMMERCIAL_PRIVATE_REVIEWED_ORIGIN',m.origin_private_object_key,(expiry AT TIME ZONE 'Asia/Kolkata')::date,'ACCEPTED');
 INSERT INTO marketplace.product_specifications(product_sku_id,ingredients_or_materials,specification_json,reviewed_status,reviewed_by)
 VALUES(sku,d.materials,jsonb_build_object('source_draft',d.draft_id,'source_revision',d.revision,'pack_quantity',d.pack_quantity,'pack_unit',d.pack_unit),'APPROVED',r.reviewer_id);
 INSERT INTO marketplace.product_compliance_records(product_sku_id,organisation_id,compliance_type,licence_or_certificate_hash,valid_until,review_status,reviewed_by)
 SELECT sku,d.seller_id,k,m.compliance_evidence->>k,(expiry AT TIME ZONE 'Asia/Kolkata')::date,'ACCEPTED',r.reviewer_id FROM unnest(p.required_compliance_types) k;
 INSERT INTO marketplace.product_media(product_sku_id,organisation_id,object_key,rights_basis,rights_status,product_match_status,visual_status,media_status,reviewed_by)
 VALUES(sku,d.seller_id,m.media_object_key,m.media_rights_basis,'CLEARED','VERIFIED','APPROVED','APPROVED_FOR_LISTING',r.reviewer_id);
 INSERT INTO marketplace.seller_listings(organisation_id,product_sku_id,origin_claim_id,currency,unit_price,listing_status,approved_by,approved_at,published_at)
 VALUES(d.seller_id,sku,claim,'INR',d.price_minor::numeric/100,'PUBLISHED',actor,clock_timestamp(),clock_timestamp()) RETURNING id INTO listing;
 INSERT INTO marketplace.city_commercial_origin_supply_links(seller_organisation_id,producer_organisation_id,producer_site_id,product_sku_id,origin_claim_id,agreement_sha256,evidence_sha256,verified_by,approved_by,verified_at,approved_at,expires_at)
 VALUES(d.seller_id,d.producer_id,site.id,sku,claim,p.supply_terms_sha256,m.manifest_sha256,r.reviewer_id,actor,r.reviewed_at,clock_timestamp(),expiry) RETURNING id INTO link;
 INSERT INTO marketplace.city_commercial_catalogue_publications(draft_id,sku_id,listing_id,origin_claim_id,source_link_id,approved_by,request_id) VALUES(d.draft_id,sku,listing,claim,link,actor,p_request);
 INSERT INTO marketplace.audit_events(actor_user_id,action,target_type,target_id,request_id,event_metadata)
 VALUES(actor,'CITY_COMMERCIAL_CATALOGUE_PUBLISHED','listing_draft',d.draft_id,p_request::text,jsonb_build_object('sku_id',sku,'listing_id',listing,'sale_ready',false));
 RETURN jsonb_build_object('sku_id',sku,'listing_id',listing,'source_link_id',link,'sale_ready',false);
END $$;

-- Fail closed on revoked trusted review/policy/site grants. Scope only this
-- workflow's own published canonical links. Existing stock/receipts/history
-- remain unchanged; a new approved release must use a fresh reviewed draft.
CREATE FUNCTION marketplace.stop_city_commercial_catalogue_publication(p_draft uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE pub marketplace.city_commercial_catalogue_publications;
BEGIN
 SELECT * INTO pub FROM marketplace.city_commercial_catalogue_publications WHERE draft_id=p_draft;
 IF NOT FOUND THEN RETURN; END IF;
 UPDATE marketplace.city_commercial_origin_supply_links SET revoked_at=clock_timestamp() WHERE id=pub.source_link_id AND revoked_at IS NULL;
 UPDATE marketplace.seller_listings SET listing_status='SUSPENDED' WHERE id=pub.listing_id AND listing_status IN('PUBLISHED','APPROVED','SOLD_OUT');
 UPDATE marketplace.product_skus SET product_status='SUSPENDED' WHERE id=pub.sku_id AND product_status='ACTIVE';
END $$;
CREATE FUNCTION marketplace.stop_city_commercial_catalogue_revocation() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE j record;
BEGIN
 IF TG_TABLE_NAME='city_commercial_catalogue_evidence_manifests' THEN
  FOR j IN SELECT draft_id FROM marketplace.city_commercial_catalogue_reviews WHERE evidence_manifest_id=OLD.id LOOP PERFORM marketplace.stop_city_commercial_catalogue_publication(j.draft_id); END LOOP;
 ELSIF TG_TABLE_NAME='city_commercial_catalogue_policies' THEN
  FOR j IN SELECT draft_id FROM marketplace.city_commercial_catalogue_submissions WHERE policy_id=OLD.id LOOP PERFORM marketplace.stop_city_commercial_catalogue_publication(j.draft_id); END LOOP;
 ELSE
  FOR j IN SELECT d.draft_id FROM marketplace.city_commercial_catalogue_submissions d JOIN marketplace.city_commercial_catalogue_reviews r ON r.draft_id=d.draft_id
   WHERE d.seller_location_id=OLD.location_id AND ((OLD.capability='AUTHOR' AND d.author_id=OLD.user_id) OR (OLD.capability='REVIEWER' AND r.reviewer_id=OLD.user_id))
   LOOP PERFORM marketplace.stop_city_commercial_catalogue_publication(j.draft_id); END LOOP;
 END IF;
 RETURN NULL;
END $$;
CREATE TRIGGER city_catalogue_manifest_stop AFTER UPDATE OF revoked_at ON marketplace.city_commercial_catalogue_evidence_manifests
 FOR EACH ROW WHEN(OLD.revoked_at IS NULL AND NEW.revoked_at IS NOT NULL) EXECUTE FUNCTION marketplace.stop_city_commercial_catalogue_revocation();
CREATE TRIGGER city_catalogue_policy_stop AFTER UPDATE OF enabled,revoked_at ON marketplace.city_commercial_catalogue_policies
 FOR EACH ROW WHEN(OLD.enabled AND (NOT NEW.enabled OR NEW.revoked_at IS NOT NULL)) EXECUTE FUNCTION marketplace.stop_city_commercial_catalogue_revocation();
CREATE TRIGGER city_catalogue_site_grant_stop AFTER UPDATE OF revoked_at ON marketplace.listing_draft_site_access
 FOR EACH ROW WHEN(OLD.revoked_at IS NULL AND NEW.revoked_at IS NOT NULL) EXECUTE FUNCTION marketplace.stop_city_commercial_catalogue_revocation();
CREATE TRIGGER city_catalogue_site_grant_delete_stop AFTER DELETE ON marketplace.listing_draft_site_access
 FOR EACH ROW EXECUTE FUNCTION marketplace.stop_city_commercial_catalogue_revocation();

-- Owner/producer or scoped independent staff queue; no private object keys or
-- evidence hashes exposed. Staff may see current manifest ID to select exact row.
CREATE FUNCTION marketplace.list_my_city_commercial_catalogue_work(p_limit integer DEFAULT 30)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=auth.uid(); result jsonb;
BEGIN
 IF actor IS NULL OR p_limit NOT BETWEEN 1 AND 50 THEN RAISE EXCEPTION 'city_catalogue_queue_scope_required' USING ERRCODE='42501'; END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(rowset)),'[]'::jsonb) INTO result FROM (
 SELECT d.draft_id,d.revision,d.product_name,d.variant_name,d.pack_quantity,d.pack_unit,d.price_minor,d.activity_claim,
  p.id policy_id,p.supply_terms_sha256,producer.public_name producer_name,seller.public_name seller_name,
  c.draft_id IS NOT NULL producer_confirmed,m.id IS NOT NULL evidence_available,CASE WHEN EXISTS(SELECT 1 FROM marketplace.platform_roles pr WHERE pr.user_id=actor AND pr.platform_role='OPERATIONS_ADMIN' AND pr.revoked_at IS NULL) OR EXISTS(SELECT 1 FROM marketplace.listing_draft_site_access g JOIN marketplace.platform_roles pr ON pr.user_id=g.user_id AND pr.platform_role='VERIFIER' AND pr.revoked_at IS NULL WHERE g.location_id=d.seller_location_id AND g.user_id=actor AND g.capability='REVIEWER' AND g.revoked_at IS NULL) THEN m.id ELSE NULL END manifest_id,r.draft_id IS NOT NULL reviewed,pub.sku_id,pub.listing_id,false sale_ready
 FROM marketplace.city_commercial_catalogue_submissions d
 JOIN marketplace.city_commercial_catalogue_policies p ON p.id=d.policy_id
 JOIN marketplace.organisations producer ON producer.id=d.producer_id JOIN marketplace.organisations seller ON seller.id=d.seller_id
 LEFT JOIN marketplace.city_commercial_catalogue_producer_consents c ON c.draft_id=d.draft_id
 LEFT JOIN marketplace.city_commercial_catalogue_evidence_manifests m ON m.draft_id=d.draft_id AND m.revoked_at IS NULL AND m.expires_at>clock_timestamp()
 LEFT JOIN marketplace.city_commercial_catalogue_reviews r ON r.draft_id=d.draft_id
 LEFT JOIN marketplace.city_commercial_catalogue_publications pub ON pub.draft_id=d.draft_id
 WHERE d.author_id=actor OR EXISTS(SELECT 1 FROM marketplace.city_commercial_actor_activations a WHERE a.role='PRODUCER' AND a.actor_user_id=actor AND a.organisation_id=d.producer_id AND a.producer_site_id=d.producer_site_id)
 OR EXISTS(SELECT 1 FROM marketplace.listing_draft_site_access g JOIN marketplace.platform_roles role ON role.user_id=g.user_id AND role.platform_role='VERIFIER' AND role.revoked_at IS NULL
 WHERE g.location_id=d.seller_location_id AND g.user_id=actor AND g.capability='REVIEWER' AND g.revoked_at IS NULL)
 OR EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=actor AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL)
 ORDER BY d.submitted_at DESC,d.draft_id LIMIT p_limit
 ) rowset;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION marketplace.guard_city_commercial_catalogue_policy(),marketplace.read_city_commercial_catalogue_policy(text),
 marketplace.submit_city_commercial_catalogue_draft(uuid,uuid,uuid,uuid,uuid,text,text,integer,text,text,text,bigint,boolean),
 marketplace.confirm_city_commercial_catalogue_producer(uuid,text,uuid,boolean),marketplace.lock_city_commercial_catalogue_evidence(uuid,uuid),
 marketplace.review_city_commercial_catalogue(uuid,uuid,uuid,boolean),marketplace.publish_city_commercial_catalogue(uuid,uuid,boolean),
 marketplace.list_my_city_commercial_catalogue_work(integer),marketplace.stop_city_commercial_catalogue_publication(uuid),marketplace.stop_city_commercial_catalogue_revocation() FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.read_city_commercial_catalogue_policy(text),
 marketplace.submit_city_commercial_catalogue_draft(uuid,uuid,uuid,uuid,uuid,text,text,integer,text,text,text,bigint,boolean),
 marketplace.confirm_city_commercial_catalogue_producer(uuid,text,uuid,boolean),marketplace.review_city_commercial_catalogue(uuid,uuid,uuid,boolean),
 marketplace.publish_city_commercial_catalogue(uuid,uuid,boolean),marketplace.list_my_city_commercial_catalogue_work(integer) TO authenticated;
COMMIT;
