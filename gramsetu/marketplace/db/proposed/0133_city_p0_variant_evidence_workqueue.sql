-- Disposable evidence workqueue: seller only sees own variants, scoped verifier
-- sees assigned variants, independent Operations sees publication candidates.
BEGIN;
DO $$ BEGIN
 IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
  RAISE EXCEPTION 'city_p0_variant_evidence_sandbox_only' USING ERRCODE='42501';
 END IF;
END $$;
CREATE FUNCTION marketplace.list_city_p0_test_variant_evidence_queue(p_limit integer)
RETURNS TABLE(listing_id uuid,sku_id uuid,variant_name text,pack_snapshot jsonb,specification_ref text,
 status text,submission_id uuid,evidence jsonb,unit_price numeric,
 can_submit boolean,can_review boolean,can_publish boolean,can_revoke boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=auth.uid(); is_ops boolean;
BEGIN
 IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' OR actor IS NULL THEN
   RAISE EXCEPTION 'city_p0_variant_evidence_sandbox_only' USING ERRCODE='42501';
 END IF;
 IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 20 THEN
   RAISE EXCEPTION 'city_p0_variant_queue_limit_invalid' USING ERRCODE='22023';
 END IF;
 SELECT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=actor
    AND platform_role IN ('OPERATIONS_ADMIN','SUPER_ADMIN') AND revoked_at IS NULL) INTO is_ops;
 RETURN QUERY SELECT v.listing_id,v.sku_id,sku.variant_name,v.pack_snapshot,a.evidence_reference,
   listing.listing_status,s.id,s.evidence,s.unit_price,
   actor=a.author_user_id AND listing.listing_status='DRAFT' AND s.id IS NULL,
   actor=review.reviewer_user_id AND actor<>a.author_user_id AND actor<>v.approved_by
     AND listing.listing_status='SUBMITTED' AND s.id IS NOT NULL AND er.submission_id IS NULL,
   is_ops AND actor NOT IN (a.author_user_id,review.reviewer_user_id)
     AND listing.listing_status='APPROVED' AND er.submission_id IS NOT NULL
     AND marketplace.city_p0_test_variant_evidence_is_current(v.listing_id),
   actor=review.reviewer_user_id AND er.submission_id IS NOT NULL AND rv.submission_id IS NULL
     AND listing.listing_status IN ('APPROVED','PUBLISHED')
 FROM marketplace.city_p0_reviewed_variant_drafts v
 JOIN marketplace.listing_drafts d ON d.id=v.draft_id AND d.latest_revision=v.revision
 JOIN marketplace.listing_draft_revisions a ON a.draft_id=d.id AND a.revision=v.revision AND a.submitted AND a.evidence_reference IS NOT NULL
 JOIN marketplace.listing_draft_reviews review ON review.draft_id=d.id AND review.revision=v.revision AND review.decision='REVIEWED'
 JOIN marketplace.city_p0_seller_draft_sites site ON site.location_id=d.location_id
 JOIN marketplace.registration_intakes intake ON intake.id=site.intake_id AND intake.application_status='APPROVED_IN_PRINCIPLE'
 JOIN marketplace.city_p0_seller_admissions admission ON admission.intake_id=site.intake_id AND admission.organisation_id=d.organisation_id
 JOIN marketplace.inventory_locations loc ON loc.id=d.location_id AND loc.location_status='ACTIVE' AND loc.organisation_id=d.organisation_id
 JOIN marketplace.organisations org ON org.id=d.organisation_id AND org.organisation_status='VERIFIED'
 JOIN marketplace.seller_profiles seller ON seller.organisation_id=org.id AND seller.verification_status='VERIFIED'
 JOIN marketplace.organisation_members member ON member.organisation_id=org.id AND member.user_id=a.author_user_id
  AND member.member_role='OWNER' AND member.membership_status='ACTIVE'
 JOIN marketplace.listing_draft_site_access aa ON aa.location_id=loc.id AND aa.user_id=a.author_user_id AND aa.capability='AUTHOR' AND aa.revoked_at IS NULL
 JOIN marketplace.listing_draft_site_access rr ON rr.location_id=loc.id AND rr.user_id=review.reviewer_user_id AND rr.capability='REVIEWER' AND rr.revoked_at IS NULL
 JOIN marketplace.platform_roles vr ON vr.user_id=review.reviewer_user_id AND vr.platform_role='VERIFIER' AND vr.revoked_at IS NULL
 JOIN marketplace.seller_listings listing ON listing.id=v.listing_id AND listing.organisation_id=org.id AND listing.product_sku_id=v.sku_id
 JOIN marketplace.product_skus sku ON sku.id=v.sku_id AND sku.category_code='ART'
 LEFT JOIN marketplace.city_p0_test_variant_evidence_submissions s ON s.listing_id=v.listing_id
 LEFT JOIN marketplace.city_p0_test_variant_evidence_reviews er ON er.submission_id=s.id
 LEFT JOIN marketplace.city_p0_test_variant_evidence_revocations rv ON rv.submission_id=s.id
 WHERE actor=a.author_user_id OR actor=review.reviewer_user_id OR (is_ops AND actor NOT IN(a.author_user_id,review.reviewer_user_id))
 ORDER BY v.created_at DESC,v.listing_id LIMIT p_limit;
END $$;
REVOKE ALL ON FUNCTION marketplace.list_city_p0_test_variant_evidence_queue(integer) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.list_city_p0_test_variant_evidence_queue(integer) TO authenticated;
COMMIT;
