-- 0228: current signed dashboard queue role-scope follow-up.
-- No new routes/roles/permissions, no record mutation; preserve own historical
-- authenticated author access and all separate orders/aftercare.
BEGIN;
DO $guard$
DECLARE s text;
BEGIN
 SELECT prosrc INTO STRICT s FROM pg_catalog.pg_proc WHERE oid='marketplace.list_my_city_commercial_catalogue_work(integer)'::regprocedure;
 IF encode(pg_catalog.sha256(convert_to(s,'UTF8')),'hex') IS DISTINCT FROM '56a41a3046c976d398f55809070dc81628a5716b00e5853789c425026e6f4b63' THEN
  RAISE EXCEPTION '0228 exact catalogue predecessor required';
 END IF;
END $guard$;
CREATE OR REPLACE FUNCTION marketplace.list_my_city_commercial_catalogue_work(p_limit integer DEFAULT 30)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $function$
DECLARE actor uuid:=marketplace.current_auth_user_id(); result jsonb;
 legacy_lane boolean:=session_user NOT IN ('gs_ops_catalogue_seller_rpc','gs_ops_catalogue_producer_rpc','gs_ops_catalogue_verifier_rpc','gs_ops_catalogue_publish_rpc');
BEGIN
 IF actor IS NULL OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 50 THEN RAISE EXCEPTION 'city_catalogue_queue_scope_required' USING ERRCODE='42501'; END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(rowset)),'[]'::jsonb) INTO result FROM (
 SELECT d.draft_id,d.revision,d.product_name,d.variant_name,d.pack_quantity,d.pack_unit,d.price_minor,d.activity_claim,
  p.id policy_id,p.supply_terms_sha256,producer.public_name producer_name,seller.public_name seller_name,
  c.draft_id IS NOT NULL producer_confirmed,m.id IS NOT NULL evidence_available,CASE WHEN (legacy_lane OR session_user IN ('gs_ops_catalogue_verifier_rpc','gs_ops_catalogue_publish_rpc')) AND (EXISTS(SELECT 1 FROM marketplace.platform_roles pr WHERE pr.user_id=actor AND pr.platform_role='OPERATIONS_ADMIN' AND pr.revoked_at IS NULL) OR EXISTS(SELECT 1 FROM marketplace.listing_draft_site_access g JOIN marketplace.platform_roles pr ON pr.user_id=g.user_id AND pr.platform_role='VERIFIER' AND pr.revoked_at IS NULL WHERE g.location_id=d.seller_location_id AND g.user_id=actor AND g.capability='REVIEWER' AND g.revoked_at IS NULL)) THEN m.id ELSE NULL END manifest_id,r.draft_id IS NOT NULL reviewed,pub.sku_id,pub.listing_id,false sale_ready
 FROM marketplace.city_commercial_catalogue_submissions d
 JOIN marketplace.city_commercial_catalogue_policies p ON p.id=d.policy_id
 JOIN marketplace.organisations producer ON producer.id=d.producer_id JOIN marketplace.organisations seller ON seller.id=d.seller_id
 LEFT JOIN marketplace.city_commercial_catalogue_producer_consents c ON c.draft_id=d.draft_id
 LEFT JOIN marketplace.city_commercial_catalogue_evidence_manifests m ON m.draft_id=d.draft_id AND m.revoked_at IS NULL AND m.expires_at>clock_timestamp()
 LEFT JOIN marketplace.city_commercial_catalogue_reviews r ON r.draft_id=d.draft_id
 LEFT JOIN marketplace.city_commercial_catalogue_publications pub ON pub.draft_id=d.draft_id
 WHERE
 -- Existing authenticated historical author visibility remains intact; signed
 -- operational seller dashboard is current exact site/organisation only.
 (d.author_id=actor AND (legacy_lane OR (session_user='gs_ops_catalogue_seller_rpc' AND EXISTS(
  SELECT 1 FROM marketplace.city_commercial_actor_activations a
  JOIN marketplace.organisation_members om ON om.organisation_id=a.organisation_id AND om.user_id=actor AND om.membership_status='ACTIVE'
  JOIN marketplace.listing_draft_site_access access ON access.location_id=a.inventory_location_id AND access.user_id=actor AND access.capability='AUTHOR' AND access.revoked_at IS NULL
  WHERE a.role='SELLER' AND a.organisation_id=d.seller_id AND a.inventory_location_id=d.seller_location_id
   AND om.member_role IN('OWNER','ADMIN','SELLER_OPERATOR','INVENTORY_OPERATOR') AND marketplace.city_commercial_actor_activation_is_current(a.id)))))
 OR ((legacy_lane OR session_user='gs_ops_catalogue_producer_rpc') AND EXISTS(
  SELECT 1 FROM marketplace.city_commercial_actor_activations a WHERE a.role='PRODUCER' AND a.actor_user_id=actor AND a.organisation_id=d.producer_id AND a.producer_site_id=d.producer_site_id
  AND marketplace.city_commercial_actor_activation_is_current(a.id)))
 OR ((legacy_lane OR session_user='gs_ops_catalogue_verifier_rpc') AND EXISTS(
  SELECT 1 FROM marketplace.listing_draft_site_access g JOIN marketplace.platform_roles role ON role.user_id=g.user_id AND role.platform_role='VERIFIER' AND role.revoked_at IS NULL
  WHERE g.location_id=d.seller_location_id AND g.user_id=actor AND g.capability='REVIEWER' AND g.revoked_at IS NULL))
 OR ((legacy_lane OR session_user='gs_ops_catalogue_publish_rpc') AND EXISTS(
  SELECT 1 FROM marketplace.platform_roles WHERE user_id=actor AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL))
 ORDER BY d.submitted_at DESC,d.draft_id LIMIT p_limit
 ) rowset;
 RETURN result;
END $function$;
COMMIT;
