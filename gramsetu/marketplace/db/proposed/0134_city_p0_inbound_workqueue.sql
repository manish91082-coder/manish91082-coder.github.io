-- Read-only synthetic City P0 inbound receiving and inspection work queues.
BEGIN;
DO $$ BEGIN
 IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
   RAISE EXCEPTION 'city_p0_inbound_sandbox_only' USING ERRCODE='42501';
 END IF;
END $$;
CREATE FUNCTION marketplace.list_city_p0_test_inbound_work(p_role text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=auth.uid(); choices jsonb; receipts jsonb;
BEGIN
 IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' OR actor IS NULL THEN
   RAISE EXCEPTION 'city_p0_inbound_sandbox_only' USING ERRCODE='42501';
 END IF;
 IF p_role IS NULL OR p_role NOT IN ('SELLER','VERIFIER') THEN
   RAISE EXCEPTION 'city_p0_inbound_role_invalid' USING ERRCODE='22023';
 END IF;
 -- Active canonical site grants determine visibility, never the client page role alone.
 IF NOT EXISTS (
   SELECT 1 FROM marketplace.city_p0_seller_draft_sites site
   JOIN marketplace.city_p0_seller_admissions admission ON admission.intake_id=site.intake_id
   JOIN marketplace.registration_intakes intake ON intake.id=site.intake_id AND intake.application_status='APPROVED_IN_PRINCIPLE'
   JOIN marketplace.inventory_locations loc ON loc.id=site.location_id AND loc.organisation_id=admission.organisation_id
   JOIN marketplace.organisations org ON org.id=admission.organisation_id AND org.organisation_status='VERIFIED'
   JOIN marketplace.seller_profiles seller ON seller.organisation_id=org.id AND seller.verification_status='VERIFIED'
   JOIN marketplace.listing_draft_site_access access ON access.location_id=loc.id AND access.user_id=actor AND access.revoked_at IS NULL
   WHERE loc.location_status='ACTIVE' AND
    ((p_role='SELLER' AND access.capability='AUTHOR' AND EXISTS(SELECT 1 FROM marketplace.organisation_members m
       WHERE m.organisation_id=org.id AND m.user_id=actor AND m.membership_status='ACTIVE'
        AND m.member_role IN ('OWNER','ADMIN','SELLER_OPERATOR','INVENTORY_OPERATOR')))
     OR(p_role='VERIFIER' AND access.capability='REVIEWER' AND EXISTS(SELECT 1 FROM marketplace.platform_roles r
       WHERE r.user_id=actor AND r.platform_role='VERIFIER' AND r.revoked_at IS NULL)
       AND NOT EXISTS(SELECT 1 FROM marketplace.organisation_members m
        WHERE m.organisation_id=org.id AND m.user_id=actor AND m.membership_status='ACTIVE')))
 ) THEN RAISE EXCEPTION 'city_p0_inbound_work_unavailable' USING ERRCODE='42501'; END IF;
 WITH scoped AS (
   SELECT v.listing_id,d.location_id,sku.product_name,sku.variant_name,loc.location_name,
     l.listing_status,sku.product_status,
     (l.listing_status='PUBLISHED' AND sku.product_status='ACTIVE'
       AND marketplace.city_p0_test_variant_evidence_is_current(l.id)) AS can_accept
   FROM marketplace.city_p0_reviewed_variant_drafts v
   JOIN marketplace.listing_drafts d ON d.id=v.draft_id AND d.latest_revision=v.revision
   JOIN marketplace.listing_draft_reviews reviewed ON reviewed.draft_id=d.id AND reviewed.revision=v.revision AND reviewed.decision='REVIEWED'
   JOIN marketplace.listing_draft_revisions authored ON authored.draft_id=d.id AND authored.revision=v.revision AND authored.submitted
   JOIN marketplace.city_p0_seller_draft_sites site ON site.location_id=d.location_id
   JOIN marketplace.city_p0_seller_admissions admission ON admission.intake_id=site.intake_id AND admission.organisation_id=d.organisation_id
   JOIN marketplace.registration_intakes intake ON intake.id=site.intake_id AND intake.application_status='APPROVED_IN_PRINCIPLE'
   JOIN marketplace.inventory_locations loc ON loc.id=d.location_id AND loc.organisation_id=admission.organisation_id
   JOIN marketplace.organisations org ON org.id=d.organisation_id AND org.organisation_status='VERIFIED'
   JOIN marketplace.seller_profiles seller ON seller.organisation_id=org.id AND seller.verification_status='VERIFIED'
   JOIN marketplace.seller_listings l ON l.id=v.listing_id AND l.organisation_id=org.id AND l.product_sku_id=v.sku_id AND l.origin_claim_id=v.origin_claim_id
   JOIN marketplace.product_skus sku ON sku.id=v.sku_id AND sku.catalogue_family_id=d.catalogue_family_id
   JOIN marketplace.listing_draft_site_access access ON access.location_id=d.location_id AND access.user_id=actor AND access.revoked_at IS NULL
   WHERE loc.location_status='ACTIVE' AND sku.category_code='ART'
    AND l.listing_status IN ('DRAFT','SUBMITTED','APPROVED','PUBLISHED') AND sku.product_status IN ('DRAFT','SUBMITTED','APPROVED','ACTIVE')
    AND ((p_role='SELLER' AND access.capability='AUTHOR' AND EXISTS(SELECT 1 FROM marketplace.organisation_members m
        WHERE m.organisation_id=org.id AND m.user_id=actor AND m.membership_status='ACTIVE'
         AND m.member_role IN('OWNER','ADMIN','SELLER_OPERATOR','INVENTORY_OPERATOR')))
      OR(p_role='VERIFIER' AND access.capability='REVIEWER' AND EXISTS(SELECT 1 FROM marketplace.platform_roles r
        WHERE r.user_id=actor AND r.platform_role='VERIFIER' AND r.revoked_at IS NULL)
        AND NOT EXISTS(SELECT 1 FROM marketplace.organisation_members m
         WHERE m.organisation_id=org.id AND m.user_id=actor AND m.membership_status='ACTIVE')))
 ), limited_choices AS (
   SELECT listing_id,location_id,product_name,variant_name,location_name FROM scoped
   WHERE p_role='SELLER' ORDER BY product_name,variant_name,listing_id LIMIT 50
 ), limited_receipts AS (
   SELECT r.id AS receipt_id,r.listing_id,r.inventory_location_id AS location_id,
     scope.product_name,scope.variant_name,scope.location_name,r.received_quantity,
     COALESCE(i.disposition,'PENDING_INSPECTION') AS disposition,
     i.physically_counted_quantity AS counted_quantity,i.accepted_quantity,
     COALESCE(i.quarantine_quantity,r.received_quantity) AS quarantine_quantity,
     (p_role='VERIFIER' AND r.received_by<>actor AND i.id IS NULL) AS can_inspect,
     scope.can_accept
   FROM marketplace.city_p0_inbound_receipts r JOIN scoped scope ON scope.listing_id=r.listing_id
     AND scope.location_id=r.inventory_location_id
   LEFT JOIN marketplace.city_p0_inbound_inspections i ON i.receipt_id=r.id
   ORDER BY r.received_at DESC,r.id LIMIT 50
 )
 SELECT COALESCE((SELECT jsonb_agg(to_jsonb(c)) FROM limited_choices c),'[]'::jsonb),
        COALESCE((SELECT jsonb_agg(to_jsonb(r)) FROM limited_receipts r),'[]'::jsonb)
 INTO choices,receipts;
 RETURN jsonb_build_object('synthetic_only',true,'actor_id',actor,'role',p_role,'choices',choices,'receipts',receipts);
END $$;
REVOKE ALL ON FUNCTION marketplace.list_city_p0_test_inbound_work(text) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.list_city_p0_test_inbound_work(text) TO authenticated;
COMMIT;
