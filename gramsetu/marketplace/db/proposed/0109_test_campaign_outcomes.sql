-- Pre-agreed campaign measures and observed safety evidence in disposable QA only.
BEGIN;
DO $$
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'campaign_outcomes_require_disposable_database' USING ERRCODE='42501';
  END IF;
END;
$$;

CREATE TABLE marketplace.test_campaign_outcome_plans (
  offer_id uuid PRIMARY KEY REFERENCES marketplace.franchise_p0_test_campaigns(offer_id),
  campaign_snapshot jsonb NOT NULL,
  metric text NOT NULL CHECK (metric IN ('REPEAT_BUYERS','NEW_BUYERS','SAFE_UNITS_ROTATED','SUCCESSFUL_QUOTES')),
  target_count integer NOT NULL CHECK (target_count>0),
  approved_at timestamptz NOT NULL CHECK (isfinite(approved_at)),
  starts_at timestamptz NOT NULL CHECK (isfinite(starts_at) AND approved_at<starts_at),
  ends_at timestamptz NOT NULL CHECK (isfinite(ends_at) AND starts_at<ends_at)
);

CREATE TABLE marketplace.test_campaign_outcome_observations (
  offer_id uuid PRIMARY KEY REFERENCES marketplace.test_campaign_outcome_plans(offer_id),
  observed_at timestamptz NOT NULL CHECK (isfinite(observed_at)),
  actual_count integer CHECK (actual_count>=0),
  price_ok boolean,
  fees_ok boolean,
  food_safety_ok boolean,
  complaints_ok boolean,
  seller_accounting_ok boolean
);

ALTER TABLE marketplace.test_campaign_outcome_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.test_campaign_outcome_observations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.test_campaign_outcome_plans,marketplace.test_campaign_outcome_observations
  FROM PUBLIC,anonymous,authenticated;
CREATE TRIGGER test_campaign_outcome_plans_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.test_campaign_outcome_plans
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();
CREATE TRIGGER test_campaign_outcome_observations_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.test_campaign_outcome_observations
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();

CREATE FUNCTION marketplace.list_ops_test_campaign_outcomes()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE
  v_now timestamptz := statement_timestamp();
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' OR NOT marketplace.has_platform_role('OPERATIONS_ADMIN') THEN
    RAISE EXCEPTION 'campaign_outcomes_operations_required' USING ERRCODE='42501';
  END IF;

  RETURN (SELECT coalesce(jsonb_agg(entry ORDER BY entry->>'ends_at' DESC,entry->>'title'),'[]'::jsonb) FROM (
    SELECT jsonb_build_object('title',offer.title,'metric',plan.metric,'target_count',plan.target_count,
      'approved_at',plan.approved_at,'ends_at',plan.ends_at,'actual_count',decision.actual_count,
      'status',CASE WHEN NOT decision.same_campaign THEN 'PLAN_CHANGED'
        WHEN NOT campaign.approved OR NOT offer.campaign_managed OR offer.review_status<>'APPROVED' THEN 'PLAN_WITHDRAWN'
        WHEN NOT marketplace.p0_offer_funding_approval(offer,listing.organisation_id) THEN 'PLAN_WITHDRAWN'
        WHEN false=ANY(checks.verified_values) THEN 'SAFETY_BLOCKED'
        WHEN plan.ends_at>v_now THEN 'IN_PROGRESS'
        WHEN decision.actual_count IS NULL OR array_position(checks.verified_values,NULL) IS NOT NULL THEN 'EVIDENCE_MISSING'
        WHEN decision.actual_count>=plan.target_count THEN 'TARGET_MET'
        ELSE 'TARGET_BELOW' END,
      'failed_checks',CASE WHEN decision.same_campaign AND evidence.observed_at<=v_now THEN checks.failed ELSE '[]'::jsonb END) AS entry
    FROM marketplace.test_campaign_outcome_plans plan
    JOIN marketplace.franchise_p0_test_campaigns campaign ON campaign.offer_id=plan.offer_id
    JOIN marketplace.franchise_p0_test_offers offer ON offer.id=plan.offer_id
    JOIN marketplace.franchise_reviewed_listing_handoffs handoff ON handoff.id=offer.handoff_id
    JOIN marketplace.seller_listings listing ON listing.id=handoff.listing_id
    LEFT JOIN marketplace.test_campaign_outcome_observations evidence ON evidence.offer_id=plan.offer_id AND evidence.observed_at<=v_now
    CROSS JOIN LATERAL (SELECT (plan.campaign_snapshot=to_jsonb(campaign)-'rehearsal_spent_minor' AND
        offer.funding_revision=campaign.funding_revision AND plan.starts_at=campaign.starts_at AND plan.ends_at=campaign.ends_at) AS same_campaign,
        CASE WHEN evidence.observed_at>=plan.ends_at THEN evidence.actual_count END AS actual_count) decision
    CROSS JOIN LATERAL (SELECT array_agg(verified ORDER BY code) AS verified_values,
        coalesce(jsonb_agg(code ORDER BY code) FILTER (WHERE NOT verified),'[]'::jsonb) AS failed
      FROM (VALUES ('PRICE',evidence.price_ok),('FEES',evidence.fees_ok),('FOOD',evidence.food_safety_ok),
                   ('COMPLAINTS',evidence.complaints_ok),('SELLER_ACCOUNTING',evidence.seller_accounting_ok)) gates(code,verified)) checks
    ORDER BY plan.ends_at DESC,offer.id LIMIT 40
  ) sample);
END;
$$;
REVOKE ALL ON FUNCTION marketplace.list_ops_test_campaign_outcomes() FROM PUBLIC,anonymous;
GRANT EXECUTE ON FUNCTION marketplace.list_ops_test_campaign_outcomes() TO authenticated;
COMMIT;
