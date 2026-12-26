-- City MVP disposable path: a separately reviewed draft can be materialized as
-- a canonical non-food SKU and seller listing DRAFT only, never marketable stock.
BEGIN;
DO $$ BEGIN
 IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
   RAISE EXCEPTION 'city_p0_variant_sandbox_only' USING ERRCODE='42501';
 END IF;
END $$;

CREATE TABLE marketplace.city_p0_reviewed_variant_drafts (
 draft_id uuid NOT NULL,
 revision integer NOT NULL,
 variant_key text NOT NULL CHECK (length(variant_key) BETWEEN 1 AND 80),
 sku_id uuid NOT NULL UNIQUE REFERENCES marketplace.product_skus(id),
 listing_id uuid NOT NULL UNIQUE REFERENCES marketplace.seller_listings(id),
 origin_claim_id uuid NOT NULL UNIQUE REFERENCES marketplace.origin_claims(id),
 approved_by uuid NOT NULL REFERENCES neon_auth."user"(id),
 request_id uuid NOT NULL,
 pack_snapshot jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(draft_id,revision,variant_key),
 FOREIGN KEY(draft_id,revision) REFERENCES marketplace.listing_draft_reviews(draft_id,revision),
 UNIQUE(approved_by,request_id)
);
ALTER TABLE marketplace.city_p0_reviewed_variant_drafts ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_p0_reviewed_variant_drafts FORCE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.city_p0_reviewed_variant_drafts FROM PUBLIC,anonymous,authenticated;
CREATE TRIGGER city_p0_reviewed_variant_drafts_append_only
 BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.city_p0_reviewed_variant_drafts
 FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();

CREATE FUNCTION marketplace.materialize_city_p0_test_variant_draft(
 p_draft uuid,p_revision integer,p_variant text,p_pack_quantity integer,p_pack_unit text,p_request_id uuid,p_confirmed boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE
 actor uuid := auth.uid(); v_intake_id uuid; d marketplace.listing_drafts;
 family marketplace.catalogue_families; authored marketplace.listing_draft_revisions;
 review marketplace.listing_draft_reviews; prior marketplace.city_p0_reviewed_variant_drafts;
 v_variant_key text; snapshot jsonb; sku uuid; producer_site uuid; origin uuid; listing uuid;
BEGIN
 IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' OR actor IS NULL THEN
   RAISE EXCEPTION 'city_p0_variant_sandbox_only' USING ERRCODE='42501';
 END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=actor
  AND platform_role IN ('OPERATIONS_ADMIN','SUPER_ADMIN') AND revoked_at IS NULL FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_p0_variant_operations_required' USING ERRCODE='42501'; END IF;
 IF p_draft IS NULL OR p_revision IS NULL OR p_revision<1 OR p_request_id IS NULL
    OR p_variant IS NULL OR length(btrim(p_variant)) NOT BETWEEN 1 AND 80
    OR p_pack_quantity IS NULL OR p_pack_quantity NOT BETWEEN 1 AND 1000
    OR p_pack_unit IS NULL OR p_pack_unit NOT IN ('piece','set')
    OR p_confirmed IS DISTINCT FROM true THEN
   RAISE EXCEPTION 'city_p0_variant_confirmation_required' USING ERRCODE='22023';
 END IF;
 -- Acquire intake before draft/role locks, matching rejection and site approval.
 SELECT site.intake_id INTO v_intake_id FROM marketplace.listing_drafts ld
 JOIN marketplace.city_p0_seller_draft_sites site ON site.location_id=ld.location_id
 WHERE ld.id=p_draft;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_p0_variant_draft_unavailable' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM marketplace.registration_intakes intake WHERE intake.id=v_intake_id
   AND intake.application_status='APPROVED_IN_PRINCIPLE' AND intake.applicant_user_id<>actor FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_p0_variant_draft_unavailable' USING ERRCODE='42501'; END IF;
 SELECT * INTO d FROM marketplace.listing_drafts WHERE id=p_draft FOR UPDATE;
 IF NOT FOUND OR d.latest_revision IS DISTINCT FROM p_revision THEN
   RAISE EXCEPTION 'city_p0_variant_revision_stale' USING ERRCODE='55000';
 END IF;
 SELECT * INTO authored FROM marketplace.listing_draft_revisions WHERE draft_id=d.id AND revision=p_revision
   AND submitted AND evidence_reference IS NOT NULL;
 SELECT * INTO review FROM marketplace.listing_draft_reviews WHERE draft_id=d.id AND revision=p_revision AND decision='REVIEWED';
 IF authored.draft_id IS NULL OR review.draft_id IS NULL THEN
   RAISE EXCEPTION 'city_p0_variant_review_required' USING ERRCODE='55000';
 END IF;
 IF actor IN(authored.author_user_id,review.reviewer_user_id) THEN
   RAISE EXCEPTION 'city_p0_variant_independent_operations_required' USING ERRCODE='42501';
 END IF;
 PERFORM 1 FROM marketplace.city_p0_seller_draft_sites site
 JOIN marketplace.city_p0_seller_admissions admission ON admission.intake_id=site.intake_id AND admission.organisation_id=d.organisation_id
 JOIN marketplace.inventory_locations location ON location.id=site.location_id AND location.organisation_id=d.organisation_id
 JOIN marketplace.organisations org ON org.id=d.organisation_id
 JOIN marketplace.seller_profiles seller ON seller.organisation_id=org.id
 JOIN marketplace.organisation_members member ON member.organisation_id=org.id AND member.user_id=authored.author_user_id
 JOIN marketplace.listing_draft_site_access author_grant ON author_grant.location_id=location.id
   AND author_grant.user_id=authored.author_user_id AND author_grant.capability='AUTHOR' AND author_grant.revoked_at IS NULL
 JOIN marketplace.listing_draft_site_access review_grant ON review_grant.location_id=location.id
   AND review_grant.user_id=review.reviewer_user_id AND review_grant.capability='REVIEWER' AND review_grant.revoked_at IS NULL
 JOIN marketplace.platform_roles reviewer_role ON reviewer_role.user_id=review.reviewer_user_id
   AND reviewer_role.platform_role='VERIFIER' AND reviewer_role.revoked_at IS NULL
 WHERE site.intake_id=v_intake_id AND site.location_id=d.location_id AND location.location_status='ACTIVE'
   AND org.organisation_status='VERIFIED' AND seller.verification_status='VERIFIED'
   AND member.membership_status='ACTIVE' AND member.member_role='OWNER'
 FOR SHARE OF location,org,seller,member,author_grant,review_grant,reviewer_role;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_p0_variant_draft_unavailable' USING ERRCODE='42501'; END IF;
 SELECT * INTO family FROM marketplace.catalogue_families WHERE id=d.catalogue_family_id
   AND category_code='ART' AND family_status<>'ARCHIVED' FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_p0_variant_art_only' USING ERRCODE='55000'; END IF;
 v_variant_key := lower(btrim(p_variant));
 IF position(v_variant_key IN lower(authored.specifications))=0 THEN
   RAISE EXCEPTION 'city_p0_variant_not_in_reviewed_draft' USING ERRCODE='55000';
 END IF;
 snapshot := jsonb_build_object('variant',btrim(p_variant),'pack_quantity',p_pack_quantity,'pack_unit',p_pack_unit);
 SELECT * INTO prior FROM marketplace.city_p0_reviewed_variant_drafts v WHERE v.draft_id=d.id
  AND v.revision=p_revision AND v.variant_key=v_variant_key;
 IF FOUND THEN
   IF (prior.approved_by,prior.request_id,prior.pack_snapshot) IS DISTINCT FROM (actor,p_request_id,snapshot) THEN
      RAISE EXCEPTION 'city_p0_variant_replay_conflict' USING ERRCODE='22023';
   END IF;
   RETURN jsonb_build_object('sku_id',prior.sku_id,'listing_id',prior.listing_id,'synthetic_only',true,'replayed',true,'sale_ready',false);
 END IF;
 IF EXISTS(SELECT 1 FROM marketplace.city_p0_reviewed_variant_drafts WHERE approved_by=actor AND request_id=p_request_id) THEN
   RAISE EXCEPTION 'city_p0_variant_request_conflict' USING ERRCODE='22023';
 END IF;
 INSERT INTO marketplace.product_skus(catalogue_family_id,sku_code,product_name,category_code,category_group,variant_name,
   net_quantity,quantity_unit,product_status)
 VALUES(family.id,'TEST-CITY-'||p_request_id::text, family.family_name,'ART',family.category_group,btrim(p_variant),
   p_pack_quantity,p_pack_unit,'DRAFT') RETURNING id INTO sku;
 INSERT INTO marketplace.product_specifications(product_sku_id,specification_json,reviewed_status)
 VALUES(sku,snapshot||jsonb_build_object('source_draft_id',d.id,'source_revision',p_revision,'synthetic_only',true),'PENDING');
 -- No origin evidence is invented or marked verified. This placeholder binds a draft only.
 SELECT id INTO producer_site FROM marketplace.producer_sites
 WHERE organisation_id=d.organisation_id AND site_name='काल्पनिक QA प्रारूप' AND site_status='PENDING'
 ORDER BY id LIMIT 1;
 IF NOT FOUND THEN
   INSERT INTO marketplace.producer_sites(organisation_id,site_name,village,district,site_status)
   VALUES(d.organisation_id,'काल्पनिक QA प्रारूप','काल्पनिक QA गाँव','Ujjain','PENDING') RETURNING id INTO producer_site;
 END IF;
 INSERT INTO marketplace.origin_claims(organisation_id,producer_site_id,product_sku_id,activity_claim,village,district,claim_status)
 VALUES(d.organisation_id,producer_site,sku,'MADE','काल्पनिक QA गाँव','Ujjain','SUBMITTED') RETURNING id INTO origin;
 INSERT INTO marketplace.seller_listings(organisation_id,product_sku_id,origin_claim_id,listing_status)
 VALUES(d.organisation_id,sku,origin,'DRAFT') RETURNING id INTO listing;
 INSERT INTO marketplace.city_p0_reviewed_variant_drafts(draft_id,revision,variant_key,sku_id,listing_id,origin_claim_id,approved_by,request_id,pack_snapshot)
 VALUES(d.id,p_revision,v_variant_key,sku,listing,origin,actor,p_request_id,snapshot);
 INSERT INTO marketplace.audit_events(actor_user_id,organisation_id,action,target_type,target_id,request_id,event_metadata)
 VALUES(actor,d.organisation_id,'CITY_P0_SYNTHETIC_VARIANT_DRAFT_CREATED','seller_listing',listing,p_request_id::text,
   jsonb_build_object('draft_id',d.id,'revision',p_revision,'synthetic_only',true,'sale_ready',false));
 RETURN jsonb_build_object('sku_id',sku,'listing_id',listing,'synthetic_only',true,'replayed',false,'sale_ready',false);
END $$;
REVOKE ALL ON FUNCTION marketplace.materialize_city_p0_test_variant_draft(uuid,integer,text,integer,text,uuid,boolean)
 FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.materialize_city_p0_test_variant_draft(uuid,integer,text,integer,text,uuid,boolean) TO authenticated;
COMMIT;
