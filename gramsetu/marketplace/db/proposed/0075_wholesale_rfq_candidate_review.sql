-- Read-only Operations review of existing seller records for a wholesale inquiry.
BEGIN;

CREATE FUNCTION marketplace.require_wholesale_candidate_review(p_rfq_id uuid)
RETURNS marketplace.wholesale_rfqs
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, marketplace AS $$
DECLARE
  v_actor uuid := marketplace.wholesale_rfq_sandbox_actor();
  v_request marketplace.wholesale_rfqs;
  v_buyer uuid;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM marketplace.platform_roles role
     WHERE role.user_id=v_actor AND role.platform_role IN ('OPERATIONS_ADMIN','SUPER_ADMIN')
       AND role.revoked_at IS NULL
  ) THEN
    RAISE EXCEPTION 'wholesale_rfq_candidate_review_denied' USING ERRCODE='42501';
  END IF;

  SELECT request.* INTO v_request FROM marketplace.wholesale_rfqs request WHERE request.id=p_rfq_id;
  IF NOT FOUND OR v_request.buyer_request_id IS NULL THEN
    RAISE EXCEPTION 'wholesale_rfq_unavailable' USING ERRCODE='42501';
  END IF;
  SELECT customer.user_id INTO STRICT v_buyer FROM marketplace.customer_profiles customer
   WHERE customer.id=v_request.customer_profile_id;
  IF v_buyer=v_actor OR marketplace.wholesale_invited_seller_membership_count(p_rfq_id,v_actor)<>0
     OR EXISTS (
       SELECT 1
         FROM marketplace.organisation_members member
         JOIN marketplace.seller_listings listing ON listing.organisation_id=member.organisation_id
        WHERE member.user_id=v_actor AND member.membership_status='ACTIVE'
          AND listing.product_sku_id=v_request.product_sku_id AND listing.listing_status IN ('APPROVED','PUBLISHED')
     ) THEN
    RAISE EXCEPTION 'wholesale_rfq_candidate_review_denied' USING ERRCODE='42501';
  END IF;
  RETURN v_request;
END;
$$;

CREATE FUNCTION marketplace.list_wholesale_rfq_candidate_sellers(p_rfq_id uuid)
RETURNS TABLE (seller_id uuid,seller_name text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp AS $$
DECLARE
  v_actor uuid := marketplace.wholesale_rfq_sandbox_actor();
  v_today date := (statement_timestamp() AT TIME ZONE 'Asia/Kolkata')::date;
  v_request marketplace.wholesale_rfqs := marketplace.require_wholesale_candidate_review(p_rfq_id);
  v_buyer uuid;
  v_district text;
BEGIN
  SELECT customer.user_id INTO STRICT v_buyer FROM marketplace.customer_profiles customer
   WHERE customer.id=v_request.customer_profile_id;
  IF v_request.response_deadline<=statement_timestamp() OR v_request.needed_on<v_today OR EXISTS (
    SELECT 1 FROM marketplace.wholesale_rfq_invitations invitation WHERE invitation.rfq_id=p_rfq_id
  ) THEN
    RETURN;
  END IF;
  SELECT district.district_name INTO STRICT v_district FROM marketplace.gaon_saathi_district_reference district
   WHERE district.lgd_district_code=v_request.lgd_district_code;

  RETURN QUERY
  WITH eligible AS (
    SELECT organisation.id,organisation.public_name
      FROM marketplace.seller_listings listing
      JOIN marketplace.organisations organisation ON organisation.id=listing.organisation_id
      JOIN marketplace.seller_profiles profile ON profile.organisation_id=organisation.id
      JOIN marketplace.product_skus sku ON sku.id=listing.product_sku_id
      JOIN marketplace.product_specifications spec ON spec.product_sku_id=sku.id
      JOIN marketplace.fulfilment_handling_policies handling ON handling.product_sku_id=sku.id
      JOIN marketplace.origin_claims origin ON origin.id=listing.origin_claim_id
        AND origin.organisation_id=organisation.id AND origin.product_sku_id=sku.id
      JOIN marketplace.producer_sites site ON site.id=origin.producer_site_id AND site.organisation_id=organisation.id
     WHERE sku.id=v_request.product_sku_id AND sku.product_status='ACTIVE'
       AND organisation.organisation_status IN ('ACTIVE','VERIFIED') AND profile.verification_status='VERIFIED'
       AND NULLIF(btrim(organisation.legal_name),'') IS NOT NULL
       AND listing.listing_status IN ('APPROVED','PUBLISHED')
       AND spec.reviewed_status='APPROVED' AND handling.verification_status='VERIFIED'
       AND origin.claim_status='VERIFIED' AND (origin.valid_until IS NULL OR origin.valid_until>=v_request.needed_on)
       AND site.site_status='VERIFIED' AND origin.state='Madhya Pradesh' AND site.state=origin.state
       AND lower(btrim(site.district))=lower(btrim(origin.district))
       AND lower(btrim(site.village))=lower(btrim(origin.village))
       AND EXISTS (
         SELECT 1 FROM marketplace.origin_evidence evidence
          WHERE evidence.origin_claim_id=origin.id AND evidence.evidence_status='ACCEPTED'
            AND COALESCE(NULLIF(btrim(evidence.source_url),''),NULLIF(btrim(evidence.private_object_key),'')) IS NOT NULL
            AND (evidence.issued_on IS NULL OR evidence.issued_on<=v_today)
            AND (evidence.expires_on IS NULL OR evidence.expires_on>=v_request.needed_on)
       )
       AND marketplace.seller_sku_compliance_is_current(organisation.id,sku.id,v_today)
       AND marketplace.seller_sku_compliance_is_current(organisation.id,sku.id,v_request.needed_on)
       AND NOT EXISTS (
         SELECT 1 FROM marketplace.organisation_members member
          WHERE member.organisation_id=organisation.id AND member.membership_status='ACTIVE'
            AND member.user_id IN (v_buyer,v_actor)
       )
       AND EXISTS (
         SELECT 1 FROM marketplace.organisation_members member
          WHERE member.organisation_id=organisation.id AND member.membership_status='ACTIVE'
            AND member.member_role IN ('OWNER','ADMIN','SELLER_OPERATOR')
       )
       AND EXISTS (
         SELECT 1 FROM marketplace.inventory_lots lot
           JOIN marketplace.inventory_locations location ON location.id=lot.inventory_location_id
             AND location.organisation_id=organisation.id
           JOIN marketplace.fulfilment_routes route ON route.inventory_location_id=location.id
           JOIN marketplace.service_areas area ON area.id=route.service_area_id AND area.organisation_id=organisation.id
          WHERE lot.organisation_id=organisation.id AND lot.product_sku_id=sku.id
            AND lot.lot_status='AVAILABLE' AND lot.quantity_available<>'NaN'::numeric
            AND lot.quantity_available>=v_request.quantity
            AND (lot.expires_on IS NULL OR lot.expires_on>v_request.needed_on)
            AND (lot.expires_on IS NOT NULL OR
                 (NOT handling.requires_lot_expiry AND handling.handling_class NOT IN ('FRESH','CHILLED')))
            AND location.location_status='ACTIVE' AND route.route_status='VERIFIED' AND route.packaging_verified
            AND (handling.handling_class<>'FRESH' OR route.is_local_route)
            AND (handling.handling_class<>'CHILLED' OR route.supports_cold_chain)
            AND (handling.handling_class<>'FRAGILE' OR route.supports_fragile)
            AND area.partner_profile_id IS NULL AND area.service_status='ACTIVE' AND area.state='Madhya Pradesh'
            AND area.pincode ~ '^[1-9][0-9]{5}$' AND COALESCE(area.daily_capacity,0)>0
            AND lower(btrim(area.district))=lower(btrim(v_district))
       )
  )
  SELECT candidate.id,candidate.public_name FROM eligible candidate
   WHERE NOT EXISTS (
     SELECT 1 FROM marketplace.organisation_members member
       JOIN marketplace.organisation_members peer
         ON peer.user_id=member.user_id AND peer.membership_status='ACTIVE'
       JOIN eligible other ON other.id=peer.organisation_id AND other.id<>candidate.id
      WHERE member.organisation_id=candidate.id AND member.membership_status='ACTIVE'
   )
   ORDER BY candidate.public_name,candidate.id LIMIT 3;
END;
$$;

REVOKE ALL ON FUNCTION marketplace.require_wholesale_candidate_review(uuid),
  marketplace.list_wholesale_rfq_candidate_sellers(uuid) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.list_wholesale_rfq_candidate_sellers(uuid) TO authenticated;

COMMIT;
