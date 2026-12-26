-- A read-time campaign calendar for approved, disposable city pickup offers.
BEGIN;
DO $$
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'campaign_calendar_requires_disposable_database' USING ERRCODE='42501';
  END IF;
END;
$$;

ALTER TABLE marketplace.franchise_p0_test_offers ADD COLUMN campaign_managed boolean NOT NULL DEFAULT false;

CREATE TABLE marketplace.franchise_p0_test_campaigns (
  offer_id uuid PRIMARY KEY REFERENCES marketplace.franchise_p0_test_offers(id),
  calendar text NOT NULL CHECK (calendar IN ('FESTIVAL','WEEKEND','MONTHLY','CLEARANCE')),
  lot_id uuid NOT NULL REFERENCES marketplace.inventory_lots(id),
  funding_revision bigint NOT NULL CHECK (funding_revision>0),
  starts_at timestamptz NOT NULL CHECK (isfinite(starts_at)),
  ends_at timestamptz NOT NULL CHECK (isfinite(ends_at) AND ends_at>starts_at),
  approved boolean NOT NULL DEFAULT false,
  budget_minor bigint NOT NULL CHECK (budget_minor>0),
  rehearsal_spent_minor bigint NOT NULL DEFAULT 0 CHECK (rehearsal_spent_minor BETWEEN 0 AND budget_minor)
);
ALTER TABLE marketplace.franchise_p0_test_campaigns ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.franchise_p0_test_campaigns FROM PUBLIC,anonymous,authenticated;

CREATE FUNCTION marketplace.p0_test_campaign_status(
  p_offer marketplace.franchise_p0_test_offers,p_campaign marketplace.franchise_p0_test_campaigns,p_quantity integer
) RETURNS TABLE (status text,reason text,visible_until timestamptz)
LANGUAGE sql STABLE SET search_path=pg_catalog,marketplace,pg_temp AS $$
  SELECT CASE WHEN rules.reason IS NOT NULL THEN 'STOPPED'
              WHEN statement_timestamp()<p_campaign.starts_at THEN 'UPCOMING'
              WHEN statement_timestamp()>=p_campaign.ends_at THEN 'ENDED' ELSE 'ACTIVE' END,
         rules.reason,
         least(p_campaign.ends_at,p_offer.ends_at,lot.expires_on::timestamp AT TIME ZONE 'Asia/Kolkata')
    FROM marketplace.franchise_reviewed_listing_handoffs handoff
    JOIN marketplace.seller_listings listing ON listing.id=handoff.listing_id
    JOIN marketplace.inventory_lots lot ON lot.id=p_campaign.lot_id
    LEFT JOIN marketplace.fulfilment_handling_policies handling ON handling.product_sku_id=handoff.sku_id
    CROSS JOIN LATERAL (SELECT CASE
      WHEN statement_timestamp()>=p_campaign.ends_at THEN NULL
      WHEN NOT p_offer.campaign_managed OR NOT p_campaign.approved OR p_offer.review_status<>'APPROVED' THEN 'REVIEW'
      WHEN p_campaign.funding_revision<>p_offer.funding_revision OR p_campaign.starts_at<p_offer.starts_at OR
           p_campaign.ends_at>p_offer.ends_at THEN 'TERMS'
      WHEN NOT marketplace.p0_offer_funding_approval(p_offer,listing.organisation_id) THEN 'FUNDING'
      WHEN p_campaign.budget_minor-p_campaign.rehearsal_spent_minor<p_offer.discount_minor THEN 'BUDGET'
      WHEN lot.product_sku_id<>handoff.sku_id OR lot.organisation_id<>listing.organisation_id OR
           lot.inventory_location_id<>handoff.pickup_site_id OR lot.lot_status<>'AVAILABLE' OR
           lot.quantity_available<greatest(p_quantity,p_offer.minimum_quantity) OR
           handling.verification_status IS DISTINCT FROM 'VERIFIED' OR
           (handling.requires_lot_expiry AND lot.expires_on IS NULL) OR
           lot.expires_on<=(statement_timestamp() AT TIME ZONE 'Asia/Kolkata')::date THEN 'LOT'
    END AS reason) rules
    WHERE handoff.id=p_offer.handoff_id;
$$;
REVOKE ALL ON FUNCTION marketplace.p0_test_campaign_status(
  marketplace.franchise_p0_test_offers,marketplace.franchise_p0_test_campaigns,integer) FROM PUBLIC,anonymous,authenticated;

CREATE OR REPLACE FUNCTION marketplace.p0_offer_review_until(
  p_offer marketplace.franchise_p0_test_offers,p_seller_id uuid,p_quantity integer
) RETURNS timestamptz LANGUAGE sql STABLE SET search_path=pg_catalog,marketplace,pg_temp AS $$
  SELECT CASE WHEN NOT p_offer.campaign_managed THEN
      CASE WHEN marketplace.p0_offer_funding_approval(p_offer,p_seller_id) THEN p_offer.ends_at END
    ELSE (SELECT current_campaign.visible_until FROM marketplace.franchise_p0_test_campaigns campaign
      CROSS JOIN LATERAL marketplace.p0_test_campaign_status(p_offer,campaign,p_quantity) current_campaign
      WHERE campaign.offer_id=p_offer.id AND current_campaign.status='ACTIVE') END;
$$;

CREATE FUNCTION marketplace.list_franchise_p0_test_campaigns()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' OR NOT marketplace.has_platform_role('OPERATIONS_ADMIN') THEN
    RAISE EXCEPTION 'campaign_calendar_operations_required' USING ERRCODE='42501';
  END IF;
  RETURN (SELECT coalesce(jsonb_agg(row ORDER BY row->>'starts_at',row->>'title'),'[]'::jsonb) FROM (
    SELECT jsonb_build_object('calendar',campaign.calendar,'title',offer.title,'status',current_campaign.status,
      'reason',current_campaign.reason,'starts_at',campaign.starts_at,'ends_at',campaign.ends_at,
      'discount_minor',offer.discount_minor,'budget_remaining_minor',campaign.budget_minor-campaign.rehearsal_spent_minor,
      'seller_contribution_minor',offer.seller_contribution_minor) AS row
    FROM marketplace.franchise_p0_test_campaigns campaign
    JOIN marketplace.franchise_p0_test_offers offer ON offer.id=campaign.offer_id
    CROSS JOIN LATERAL marketplace.p0_test_campaign_status(offer,campaign,offer.minimum_quantity) current_campaign
    ORDER BY campaign.starts_at DESC,campaign.offer_id LIMIT 40
  ) sample);
END;
$$;
REVOKE ALL ON FUNCTION marketplace.list_franchise_p0_test_campaigns() FROM PUBLIC,anonymous;
GRANT EXECUTE ON FUNCTION marketplace.list_franchise_p0_test_campaigns() TO authenticated;
COMMIT;
