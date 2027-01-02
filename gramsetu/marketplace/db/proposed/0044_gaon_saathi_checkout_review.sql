-- Private supplies checkout review. Neither an order nor a stock or payment operation.
BEGIN;

CREATE TABLE marketplace.gaon_saathi_checkout_offers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_approval_id uuid NOT NULL REFERENCES marketplace.gaon_saathi_request_approvals(id),
  listing_id uuid NOT NULL REFERENCES marketplace.seller_listings(id),
  pickup_approval_id uuid NOT NULL REFERENCES marketplace.partner_pickup_site_approvals(id),
  offer_status text NOT NULL DEFAULT 'PENDING' CHECK (offer_status IN ('PENDING','VERIFIED','SUSPENDED')),
  UNIQUE (request_approval_id,listing_id,pickup_approval_id)
);

CREATE TABLE marketplace.gaon_saathi_checkout_drafts (
  id uuid PRIMARY KEY,
  request_id uuid NOT NULL REFERENCES marketplace.gaon_saathi_assisted_drafts(id),
  offer_id uuid NOT NULL REFERENCES marketplace.gaon_saathi_checkout_offers(id),
  terms jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (request_id,id)
);

CREATE TABLE marketplace.gaon_saathi_checkout_confirmations (
  request_id uuid PRIMARY KEY,
  checkout_id uuid NOT NULL UNIQUE,
  confirmed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (request_id,checkout_id) REFERENCES marketplace.gaon_saathi_checkout_drafts(request_id,id)
);

ALTER TABLE marketplace.gaon_saathi_checkout_offers ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.gaon_saathi_checkout_drafts ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.gaon_saathi_checkout_confirmations ENABLE ROW LEVEL SECURITY;

CREATE TRIGGER gaon_saathi_checkout_drafts_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.gaon_saathi_checkout_drafts
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();

CREATE TRIGGER gaon_saathi_checkout_confirmations_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.gaon_saathi_checkout_confirmations
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();

CREATE FUNCTION marketplace.lock_gaon_saathi_checkout_terms(
  p_request marketplace.gaon_saathi_assisted_drafts,p_offer_id uuid
) RETURNS jsonb
LANGUAGE plpgsql SET search_path = pg_catalog, marketplace
AS $$
DECLARE
  v_terms jsonb;
BEGIN
  PERFORM 1 FROM marketplace.consent_records consent
   WHERE consent.id=p_request.consent_record_id AND consent.user_id=p_request.customer_user_id
     AND consent.purpose='GAON_SAATHI_DRAFT_REVIEW' AND consent.consent_state='GRANTED'
   FOR SHARE;
  IF NOT FOUND OR p_request.request_kind<>'supplies' OR p_request.quantity IS NULL THEN
    RAISE EXCEPTION 'gaon_saathi_checkout_consent_required' USING ERRCODE='55000';
  END IF;
  IF marketplace.lock_eligible_gaon_saathi_draft_policy(p_request,p_request.operator_user_id)
     IS DISTINCT FROM p_request.site_policy_version THEN
    RAISE EXCEPTION 'gaon_saathi_draft_policy_changed' USING ERRCODE='55000';
  END IF;

  SELECT jsonb_build_object(
    'offer_id',offer.id,'listing_id',listing.id,'product_sku_id',sku.id,'sku_code',sku.sku_code,
    'product_name',sku.product_name,'seller_name',seller.public_name,
    'pickup_location_id',site.id,'pickup_location_name',site.location_name,
    'quantity',p_request.quantity,'unit_price',listing.unit_price,'currency',listing.currency,
    'item_subtotal',listing.unit_price*p_request.quantity,'site_policy_version',approval.policy_version
  ) INTO v_terms
    FROM marketplace.gaon_saathi_checkout_offers offer
    JOIN marketplace.gaon_saathi_request_approvals approval ON approval.id=offer.request_approval_id
    JOIN marketplace.inventory_locations site ON site.id=approval.site_location_id
    JOIN marketplace.service_areas area ON area.id=approval.service_area_id
    JOIN marketplace.seller_listings listing ON listing.id=offer.listing_id
    JOIN marketplace.product_skus sku ON sku.id=listing.product_sku_id
    JOIN marketplace.organisations seller ON seller.id=listing.organisation_id
    JOIN marketplace.seller_profiles profile ON profile.organisation_id=seller.id
    JOIN marketplace.origin_claims origin ON origin.id=listing.origin_claim_id
      AND origin.organisation_id=seller.id AND origin.product_sku_id=sku.id
    JOIN marketplace.producer_sites source ON source.id=origin.producer_site_id AND source.organisation_id=seller.id
    JOIN marketplace.fulfilment_handling_policies handling ON handling.product_sku_id=sku.id
    JOIN marketplace.partner_pickup_site_approvals pickup ON pickup.id=offer.pickup_approval_id
      AND pickup.product_sku_id=sku.id AND pickup.seller_organisation_id=seller.id
      AND pickup.pickup_location_id=site.id AND pickup.pickup_partner_id=area.partner_profile_id
   WHERE offer.id=p_offer_id AND offer.request_approval_id=p_request.approval_id
     AND offer.offer_status='VERIFIED' AND pickup.approval_status='VERIFIED'
     AND listing.listing_status='PUBLISHED' AND listing.published_at IS NOT NULL
     AND listing.currency='INR' AND listing.unit_price>0
     AND (listing.price_valid_from IS NULL OR listing.price_valid_from<=clock_timestamp())
     AND (listing.price_valid_until IS NULL OR listing.price_valid_until>clock_timestamp())
     AND seller.organisation_status IN ('VERIFIED','ACTIVE') AND profile.verification_status='VERIFIED'
     AND sku.product_status='ACTIVE' AND origin.claim_status='VERIFIED' AND source.site_status='VERIFIED'
     AND (origin.valid_until IS NULL OR origin.valid_until>=(clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::date)
     AND handling.verification_status='VERIFIED' AND handling.handling_class='AMBIENT'
     AND EXISTS (
       SELECT 1 FROM marketplace.inventory_lots lot
        WHERE lot.organisation_id=seller.id AND lot.product_sku_id=sku.id
          AND lot.inventory_location_id=site.id AND lot.lot_status='AVAILABLE'
          AND lot.quantity_available>=p_request.quantity
          AND (NOT handling.requires_lot_expiry OR lot.expires_on IS NOT NULL)
          AND (lot.expires_on IS NULL OR lot.expires_on>(clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::date)
     )
   FOR SHARE OF offer,listing,sku,seller,profile,origin,source,handling,pickup;
  IF v_terms IS NULL THEN
    RAISE EXCEPTION 'gaon_saathi_checkout_offer_unavailable' USING ERRCODE='55000';
  END IF;
  RETURN v_terms;
END;
$$;

CREATE FUNCTION marketplace.list_my_gaon_saathi_checkout_offers(
  p_request_id uuid,p_after_offer_id uuid DEFAULT NULL,p_limit integer DEFAULT 20
) RETURNS TABLE (offer_id uuid,terms jsonb)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp
AS $$
DECLARE
  v_request marketplace.gaon_saathi_assisted_drafts;
  v_offer_id uuid;
  v_count integer := 0;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'gaon_saathi_auth_required' USING ERRCODE='28000';
  END IF;
  IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 50 THEN
    RAISE EXCEPTION 'invalid_gaon_saathi_checkout' USING ERRCODE='22023';
  END IF;
  SELECT * INTO v_request FROM marketplace.gaon_saathi_assisted_drafts
   WHERE id=p_request_id AND customer_user_id=auth.uid() FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'gaon_saathi_checkout_unavailable' USING ERRCODE='42501';
  END IF;
  IF EXISTS (SELECT 1 FROM marketplace.gaon_saathi_checkout_confirmations WHERE request_id=p_request_id) THEN
    RETURN;
  END IF;
  FOR v_offer_id IN SELECT offer.id FROM marketplace.gaon_saathi_checkout_offers offer
    WHERE offer.request_approval_id=v_request.approval_id AND offer.offer_status='VERIFIED'
      AND (p_after_offer_id IS NULL OR offer.id>p_after_offer_id) ORDER BY offer.id
  LOOP
    BEGIN
      terms := marketplace.lock_gaon_saathi_checkout_terms(v_request,v_offer_id);
    EXCEPTION WHEN SQLSTATE '55000' THEN
      -- Ineligible offers and withdrawn or stale intake give no current checkout options.
      CONTINUE;
    END;
    offer_id := v_offer_id;
    RETURN NEXT;
    v_count := v_count+1;
    EXIT WHEN v_count=p_limit;
  END LOOP;
END;
$$;

CREATE FUNCTION marketplace.prepare_my_gaon_saathi_checkout(
  p_checkout_id uuid,p_request_id uuid,p_offer_id uuid
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp
AS $$
DECLARE
  v_request marketplace.gaon_saathi_assisted_drafts;
  v_draft marketplace.gaon_saathi_checkout_drafts;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'gaon_saathi_auth_required' USING ERRCODE='28000';
  END IF;
  IF p_checkout_id IS NULL OR p_request_id IS NULL OR p_offer_id IS NULL THEN
    RAISE EXCEPTION 'invalid_gaon_saathi_checkout' USING ERRCODE='22023';
  END IF;
  SELECT * INTO v_request FROM marketplace.gaon_saathi_assisted_drafts
   WHERE id=p_request_id AND customer_user_id=auth.uid() FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'gaon_saathi_checkout_unavailable' USING ERRCODE='42501';
  END IF;

  SELECT * INTO v_draft FROM marketplace.gaon_saathi_checkout_drafts WHERE id=p_checkout_id;
  IF NOT FOUND THEN
    IF EXISTS (SELECT 1 FROM marketplace.gaon_saathi_checkout_confirmations WHERE request_id=p_request_id) THEN
      RAISE EXCEPTION 'gaon_saathi_checkout_already_confirmed' USING ERRCODE='55000';
    END IF;
    INSERT INTO marketplace.gaon_saathi_checkout_drafts (id,request_id,offer_id,terms)
    VALUES (p_checkout_id,p_request_id,p_offer_id,marketplace.lock_gaon_saathi_checkout_terms(v_request,p_offer_id))
    ON CONFLICT DO NOTHING RETURNING * INTO v_draft;
    IF NOT FOUND THEN
      SELECT * INTO v_draft FROM marketplace.gaon_saathi_checkout_drafts WHERE id=p_checkout_id;
    END IF;
  END IF;
  IF v_draft.request_id IS DISTINCT FROM p_request_id THEN
    RAISE EXCEPTION 'gaon_saathi_checkout_unavailable' USING ERRCODE='42501';
  END IF;
  IF v_draft.offer_id IS DISTINCT FROM p_offer_id THEN
    RAISE EXCEPTION 'conflicting_gaon_saathi_checkout' USING ERRCODE='22023';
  END IF;
  RETURN v_draft.id;
END;
$$;

CREATE FUNCTION marketplace.read_my_gaon_saathi_checkout(p_checkout_id uuid)
RETURNS TABLE (checkout_id uuid,terms jsonb,confirmed_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp
AS $$
  SELECT checkout.id,checkout.terms,confirmation.confirmed_at
    FROM marketplace.gaon_saathi_checkout_drafts checkout
    JOIN marketplace.gaon_saathi_assisted_drafts request ON request.id=checkout.request_id
    LEFT JOIN marketplace.gaon_saathi_checkout_confirmations confirmation ON confirmation.checkout_id=checkout.id
   WHERE checkout.id=p_checkout_id AND request.customer_user_id=auth.uid();
$$;

CREATE FUNCTION marketplace.confirm_my_gaon_saathi_checkout(
  p_checkout_id uuid,p_reviewed_terms jsonb,p_customer_confirmed boolean
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp
AS $$
DECLARE
  v_request marketplace.gaon_saathi_assisted_drafts;
  v_draft marketplace.gaon_saathi_checkout_drafts;
  v_confirmed uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'gaon_saathi_auth_required' USING ERRCODE='28000';
  END IF;
  SELECT request.* INTO v_request FROM marketplace.gaon_saathi_assisted_drafts request
    JOIN marketplace.gaon_saathi_checkout_drafts checkout ON checkout.request_id=request.id
   WHERE checkout.id=p_checkout_id AND request.customer_user_id=auth.uid() FOR UPDATE OF request;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'gaon_saathi_checkout_unavailable' USING ERRCODE='42501';
  END IF;
  SELECT * INTO STRICT v_draft FROM marketplace.gaon_saathi_checkout_drafts WHERE id=p_checkout_id;
  IF p_customer_confirmed IS DISTINCT FROM true OR p_reviewed_terms IS DISTINCT FROM v_draft.terms THEN
    RAISE EXCEPTION 'gaon_saathi_checkout_confirmation_mismatch' USING ERRCODE='22023';
  END IF;

  SELECT checkout_id INTO v_confirmed FROM marketplace.gaon_saathi_checkout_confirmations WHERE request_id=v_request.id;
  IF FOUND THEN
    IF v_confirmed<>v_draft.id THEN
      RAISE EXCEPTION 'gaon_saathi_checkout_already_confirmed' USING ERRCODE='55000';
    END IF;
    RETURN v_confirmed;
  END IF;
  IF marketplace.lock_gaon_saathi_checkout_terms(v_request,v_draft.offer_id) IS DISTINCT FROM v_draft.terms THEN
    RAISE EXCEPTION 'gaon_saathi_checkout_terms_changed' USING ERRCODE='55000';
  END IF;
  INSERT INTO marketplace.gaon_saathi_checkout_confirmations (request_id,checkout_id) VALUES (v_request.id,v_draft.id);
  RETURN v_draft.id;
END;
$$;

REVOKE ALL ON marketplace.gaon_saathi_checkout_offers, marketplace.gaon_saathi_checkout_drafts,
  marketplace.gaon_saathi_checkout_confirmations FROM PUBLIC,anonymous,authenticated;
REVOKE ALL ON FUNCTION marketplace.lock_gaon_saathi_checkout_terms(marketplace.gaon_saathi_assisted_drafts,uuid),
  marketplace.list_my_gaon_saathi_checkout_offers(uuid,uuid,integer),
  marketplace.prepare_my_gaon_saathi_checkout(uuid,uuid,uuid), marketplace.read_my_gaon_saathi_checkout(uuid),
  marketplace.confirm_my_gaon_saathi_checkout(uuid,jsonb,boolean) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.list_my_gaon_saathi_checkout_offers(uuid,uuid,integer),
  marketplace.prepare_my_gaon_saathi_checkout(uuid,uuid,uuid),
  marketplace.read_my_gaon_saathi_checkout(uuid), marketplace.confirm_my_gaon_saathi_checkout(uuid,jsonb,boolean)
  TO authenticated;

COMMIT;
