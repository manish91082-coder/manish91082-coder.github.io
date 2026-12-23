-- Disposable Operations reviewed-variant workqueue, scoped to current admitted seller.
BEGIN;
DO $$ BEGIN
 IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
   RAISE EXCEPTION 'city_p0_variant_sandbox_only' USING ERRCODE='42501';
 END IF;
END $$;
CREATE FUNCTION marketplace.list_city_p0_test_reviewed_variant_queue(p_limit integer)
RETURNS TABLE(draft_id uuid,revision integer,family_name text,specifications text,variants jsonb)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=auth.uid();
BEGIN
 IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' OR actor IS NULL OR NOT EXISTS(
    SELECT 1 FROM marketplace.platform_roles r WHERE r.user_id=actor
      AND r.platform_role IN ('OPERATIONS_ADMIN','SUPER_ADMIN') AND r.revoked_at IS NULL
 ) THEN RAISE EXCEPTION 'city_p0_variant_operations_required' USING ERRCODE='42501'; END IF;
 IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 20 THEN
   RAISE EXCEPTION 'city_p0_variant_queue_limit_invalid' USING ERRCODE='22023';
 END IF;
 RETURN QUERY
 SELECT d.id,d.latest_revision,f.family_name,a.specifications,
   coalesce((SELECT jsonb_agg(jsonb_build_object('sku_id',v.sku_id,'listing_id',v.listing_id,
     'variant',v.pack_snapshot->>'variant','pack_quantity',v.pack_snapshot->'pack_quantity','pack_unit',v.pack_snapshot->>'pack_unit')
     ORDER BY v.created_at,v.sku_id)
     FROM marketplace.city_p0_reviewed_variant_drafts v WHERE v.draft_id=d.id AND v.revision=d.latest_revision),'[]'::jsonb)
 FROM marketplace.listing_drafts d
 JOIN marketplace.listing_draft_revisions a ON a.draft_id=d.id AND a.revision=d.latest_revision AND a.submitted AND a.evidence_reference IS NOT NULL
 JOIN marketplace.listing_draft_reviews review ON review.draft_id=d.id AND review.revision=d.latest_revision AND review.decision='REVIEWED'
 JOIN marketplace.catalogue_families f ON f.id=d.catalogue_family_id AND f.category_code='ART' AND f.family_status<>'ARCHIVED'
 JOIN marketplace.city_p0_seller_draft_sites site ON site.location_id=d.location_id
 JOIN marketplace.city_p0_seller_admissions admission ON admission.intake_id=site.intake_id AND admission.organisation_id=d.organisation_id
 JOIN marketplace.registration_intakes intake ON intake.id=site.intake_id AND intake.application_status='APPROVED_IN_PRINCIPLE'
 JOIN marketplace.inventory_locations loc ON loc.id=d.location_id AND loc.organisation_id=d.organisation_id AND loc.location_status='ACTIVE'
 JOIN marketplace.organisations org ON org.id=d.organisation_id AND org.organisation_status='VERIFIED'
 JOIN marketplace.seller_profiles seller ON seller.organisation_id=org.id AND seller.verification_status='VERIFIED'
 JOIN marketplace.organisation_members member ON member.organisation_id=org.id AND member.user_id=a.author_user_id
  AND member.member_role='OWNER' AND member.membership_status='ACTIVE'
 JOIN marketplace.listing_draft_site_access aa ON aa.location_id=loc.id AND aa.user_id=a.author_user_id AND aa.capability='AUTHOR' AND aa.revoked_at IS NULL
 JOIN marketplace.listing_draft_site_access rr ON rr.location_id=loc.id AND rr.user_id=review.reviewer_user_id AND rr.capability='REVIEWER' AND rr.revoked_at IS NULL
 JOIN marketplace.platform_roles vr ON vr.user_id=review.reviewer_user_id AND vr.platform_role='VERIFIER' AND vr.revoked_at IS NULL
 WHERE actor NOT IN (a.author_user_id,review.reviewer_user_id,intake.applicant_user_id)
 ORDER BY review.created_at DESC,d.id LIMIT p_limit;
END $$;
REVOKE ALL ON FUNCTION marketplace.list_city_p0_test_reviewed_variant_queue(integer) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.list_city_p0_test_reviewed_variant_queue(integer) TO authenticated;
COMMIT;
