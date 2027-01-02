-- Contribution approval and allocation for disposable offer previews.
BEGIN;
DO $$
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'offer_funding_requires_disposable_database' USING ERRCODE='42501';
  END IF;
END;
$$;

ALTER TABLE marketplace.franchise_p0_test_offers
  ADD COLUMN seller_contribution_minor bigint NOT NULL DEFAULT 0
    CHECK (seller_contribution_minor BETWEEN 0 AND discount_minor),
  ADD COLUMN funding_revision bigint NOT NULL DEFAULT 1;

CREATE TABLE marketplace.franchise_p0_offer_seller_approvals (
  offer_id uuid NOT NULL REFERENCES marketplace.franchise_p0_test_offers(id),
  funding_revision bigint NOT NULL,
  seller_id uuid NOT NULL REFERENCES marketplace.organisations(id),
  terms jsonb NOT NULL,
  approved_by uuid NOT NULL REFERENCES neon_auth."user"(id),
  approved_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  revoked_by uuid REFERENCES neon_auth."user"(id),
  revoked_at timestamptz,
  PRIMARY KEY (offer_id,funding_revision),
  CHECK ((revoked_by IS NULL)=(revoked_at IS NULL))
);
ALTER TABLE marketplace.franchise_p0_offer_seller_approvals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.franchise_p0_offer_seller_approvals FROM PUBLIC,anonymous,authenticated;

CREATE FUNCTION marketplace.version_p0_offer_funding_terms()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
BEGIN
  NEW.funding_revision := OLD.funding_revision;
  IF ROW(NEW.handoff_id,NEW.slot_id,NEW.title,NEW.minimum_quantity,NEW.discount_minor,NEW.seller_contribution_minor,
         NEW.starts_at,NEW.ends_at) IS DISTINCT FROM
     ROW(OLD.handoff_id,OLD.slot_id,OLD.title,OLD.minimum_quantity,OLD.discount_minor,OLD.seller_contribution_minor,
         OLD.starts_at,OLD.ends_at) OR (NEW.review_status='WITHDRAWN' AND OLD.review_status<>'WITHDRAWN') THEN
    NEW.funding_revision := OLD.funding_revision+1;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER version_p0_offer_funding_terms BEFORE UPDATE ON marketplace.franchise_p0_test_offers
FOR EACH ROW EXECUTE FUNCTION marketplace.version_p0_offer_funding_terms();

CREATE FUNCTION marketplace.p0_offer_funding_terms(p_offer marketplace.franchise_p0_test_offers)
RETURNS jsonb LANGUAGE sql STABLE SET TimeZone='UTC' SET search_path=pg_catalog,marketplace,pg_temp AS $$
  SELECT to_jsonb(p_offer)-'review_status'-'position'-'campaign_managed' || jsonb_build_object(
    'gramsetu_contribution_minor',p_offer.discount_minor-p_offer.seller_contribution_minor,'currency','INR');
$$;

CREATE FUNCTION marketplace.p0_offer_funding_approval(p_offer marketplace.franchise_p0_test_offers,p_seller_id uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,marketplace,pg_temp AS $$
  SELECT p_offer.seller_contribution_minor=0 OR EXISTS (
    SELECT 1 FROM marketplace.franchise_p0_offer_seller_approvals approval
    WHERE approval.offer_id=p_offer.id AND approval.funding_revision=p_offer.funding_revision
      AND approval.seller_id=p_seller_id AND approval.terms=marketplace.p0_offer_funding_terms(p_offer)
      AND approval.revoked_at IS NULL
  );
$$;

CREATE FUNCTION marketplace.read_franchise_p0_offer_funding(p_offer_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE
  v_offer marketplace.franchise_p0_test_offers;
  v_seller uuid;
  v_product text;
BEGIN
  SELECT * INTO v_offer FROM marketplace.franchise_p0_test_offers WHERE id=p_offer_id;
  SELECT listing.organisation_id,handoff.sku_snapshot->>'product_name' INTO v_seller,v_product
  FROM marketplace.franchise_reviewed_listing_handoffs handoff
  JOIN marketplace.seller_listings listing ON listing.id=handoff.listing_id WHERE handoff.id=v_offer.handoff_id;
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' OR v_seller IS NULL OR NOT (
    marketplace.has_platform_role('FINANCE') OR EXISTS (
      SELECT 1 FROM marketplace.organisation_members member WHERE member.user_id=auth.uid()
        AND member.organisation_id=v_seller AND member.membership_status='ACTIVE' AND member.member_role IN ('OWNER','ADMIN')
    )
  ) THEN RAISE EXCEPTION 'offer_funding_scope_required' USING ERRCODE='42501'; END IF;
  RETURN jsonb_build_object('terms',marketplace.p0_offer_funding_terms(v_offer),'review_status',v_offer.review_status,'product_name',v_product,
    'funding_status',CASE WHEN v_offer.seller_contribution_minor=0 THEN 'GRAMSETU_ONLY'
      WHEN marketplace.p0_offer_funding_approval(v_offer,v_seller) THEN 'SELLER_APPROVED'
      WHEN EXISTS (SELECT 1 FROM marketplace.franchise_p0_offer_seller_approvals approval
        WHERE approval.offer_id=v_offer.id AND approval.funding_revision=v_offer.funding_revision
          AND approval.seller_id=v_seller AND approval.revoked_at IS NOT NULL) THEN 'SELLER_REVOKED'
      ELSE 'SELLER_CONSENT_REQUIRED' END);
END;
$$;

CREATE FUNCTION marketplace.set_my_franchise_p0_seller_funding(
  p_offer_id uuid,p_reviewed_terms jsonb,p_approved boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE
  v_offer marketplace.franchise_p0_test_offers;
  v_seller uuid;
  v_terms jsonb;
BEGIN
  SELECT offer.* INTO v_offer
  FROM marketplace.franchise_p0_test_offers offer
  JOIN marketplace.franchise_reviewed_listing_handoffs handoff ON handoff.id=offer.handoff_id
  JOIN marketplace.seller_listings listing ON listing.id=handoff.listing_id
  WHERE offer.id=p_offer_id FOR UPDATE OF offer FOR SHARE OF listing;
  SELECT listing.organisation_id INTO v_seller
  FROM marketplace.franchise_reviewed_listing_handoffs handoff
  JOIN marketplace.seller_listings listing ON listing.id=handoff.listing_id WHERE handoff.id=v_offer.handoff_id;
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' OR NOT EXISTS (
    SELECT 1 FROM marketplace.organisation_members member WHERE member.user_id=auth.uid()
      AND member.organisation_id=v_seller AND member.membership_status='ACTIVE' AND member.member_role IN ('OWNER','ADMIN')
  ) THEN RAISE EXCEPTION 'offer_funding_scope_required' USING ERRCODE='42501'; END IF;
  v_terms := marketplace.p0_offer_funding_terms(v_offer);
  IF p_approved IS NULL OR p_reviewed_terms IS DISTINCT FROM v_terms OR v_offer.seller_contribution_minor=0 OR
     v_offer.review_status='WITHDRAWN' OR v_offer.ends_at<=statement_timestamp() THEN
    RAISE EXCEPTION 'offer_funding_terms_changed' USING ERRCODE='55000';
  END IF;
  IF p_approved THEN
    INSERT INTO marketplace.franchise_p0_offer_seller_approvals (offer_id,funding_revision,seller_id,terms,approved_by)
    VALUES (v_offer.id,v_offer.funding_revision,v_seller,v_terms,auth.uid()) ON CONFLICT DO NOTHING;
    IF NOT marketplace.p0_offer_funding_approval(v_offer,v_seller) THEN
      RAISE EXCEPTION 'offer_funding_approval_revoked' USING ERRCODE='55000';
    END IF;
  ELSE
    UPDATE marketplace.franchise_p0_offer_seller_approvals SET revoked_by=auth.uid(),revoked_at=clock_timestamp()
    WHERE offer_id=v_offer.id AND funding_revision=v_offer.funding_revision AND seller_id=v_seller AND revoked_at IS NULL;
  END IF;
  RETURN marketplace.read_franchise_p0_offer_funding(v_offer.id);
END;
$$;

REVOKE ALL ON FUNCTION marketplace.version_p0_offer_funding_terms(),
  marketplace.p0_offer_funding_terms(marketplace.franchise_p0_test_offers),
  marketplace.p0_offer_funding_approval(marketplace.franchise_p0_test_offers,uuid),
  marketplace.read_franchise_p0_offer_funding(uuid),marketplace.set_my_franchise_p0_seller_funding(uuid,jsonb,boolean)
  FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.read_franchise_p0_offer_funding(uuid),
  marketplace.set_my_franchise_p0_seller_funding(uuid,jsonb,boolean) TO authenticated;

CREATE FUNCTION marketplace.p0_offer_review_until(
  p_offer marketplace.franchise_p0_test_offers,p_seller_id uuid,p_quantity integer
) RETURNS timestamptz LANGUAGE sql STABLE SET search_path=pg_catalog,marketplace,pg_temp AS $$
  SELECT CASE WHEN marketplace.p0_offer_funding_approval(p_offer,p_seller_id) THEN p_offer.ends_at END;
$$;
REVOKE ALL ON FUNCTION marketplace.p0_offer_review_until(marketplace.franchise_p0_test_offers,uuid,integer)
  FROM PUBLIC,anonymous,authenticated;

CREATE OR REPLACE FUNCTION marketplace.review_my_franchise_p0_offers(
  p_handoff_id uuid,p_slot_id uuid,p_quantity integer,p_reviewed_quote jsonb,p_selected_offer jsonb DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
DECLARE
  v_quote jsonb;
  v_base_minor bigint;
  v_subtotal_minor bigint;
  v_offers jsonb;
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'p0_offer_review_requires_disposable_database' USING ERRCODE='42501';
  END IF;
  IF marketplace.read_my_franchise_p0_buyer() IS NULL THEN
    RAISE EXCEPTION 'franchise_p0_terms_required' USING ERRCODE='42501';
  END IF;
  v_quote := marketplace.read_my_reviewed_franchise_pickup(p_handoff_id,p_slot_id,p_quantity);
  IF v_quote IS NULL OR v_quote IS DISTINCT FROM p_reviewed_quote THEN
    RAISE EXCEPTION 'franchise_p0_offer_quote_changed' USING ERRCODE='55000';
  END IF;
  v_base_minor := ((v_quote->>'grand_total')::numeric * 100)::bigint;
  v_subtotal_minor := ((v_quote->>'subtotal')::numeric * 100)::bigint;
  SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id',offer.id,'title',offer.title,'minimum_quantity',offer.minimum_quantity,
      'discount_minor',offer.discount_minor,'payable_minor',v_base_minor-offer.discount_minor,
      'valid_until',eligibility.until_at,'combinable',false,'funding_revision',offer.funding_revision,
      'gramsetu_contribution_minor',offer.discount_minor-offer.seller_contribution_minor,
      'seller_contribution_minor',offer.seller_contribution_minor
    ) ORDER BY offer.discount_minor DESC,offer.id),'[]'::jsonb)
    INTO v_offers FROM marketplace.franchise_p0_test_offers offer
   CROSS JOIN LATERAL (SELECT marketplace.p0_offer_review_until(offer,(v_quote->>'seller_id')::uuid,p_quantity) AS until_at
     OFFSET 0) eligibility
   WHERE offer.handoff_id=p_handoff_id AND (offer.slot_id IS NULL OR offer.slot_id=p_slot_id)
     AND offer.review_status='APPROVED' AND offer.minimum_quantity<=p_quantity
     AND offer.starts_at<=statement_timestamp() AND offer.ends_at>statement_timestamp()
     AND offer.discount_minor<=v_subtotal_minor AND offer.discount_minor<v_base_minor
     AND eligibility.until_at>statement_timestamp();
  IF p_selected_offer IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_offers) AS available(snapshot) WHERE snapshot=p_selected_offer
  ) THEN
    RAISE EXCEPTION 'franchise_p0_offer_changed' USING ERRCODE='55000';
  END IF;

  RETURN jsonb_build_object(
    'base_total_minor',v_base_minor,'currency','INR','offers',v_offers,'selected',p_selected_offer
  );
END;
$$;
COMMIT;
