-- Optional isolated TEST workflow. No hosted activation or seeded evidence.
BEGIN;
CREATE TABLE marketplace.city_test_locality_review_proposals (
 request_id uuid PRIMARY KEY,
 supply_link_id uuid NOT NULL REFERENCES marketplace.city_commercial_origin_supply_links(id),
 origin_claim_id uuid NOT NULL REFERENCES marketplace.origin_claims(id),
 scope_snapshot jsonb NOT NULL,
 jurisdiction text NOT NULL CHECK (jurisdiction IN ('RURAL','MUNICIPAL','UNKNOWN')),
 authority_reference text NOT NULL CHECK (length(btrim(authority_reference)) BETWEEN 1 AND 250),
 evidence_sha256 text NOT NULL CHECK (evidence_sha256 ~ '^[0-9a-f]{64}$'),
 verifier_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 assigned_approver_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 proposed_at timestamptz NOT NULL,
 valid_until timestamptz NOT NULL,
 reviewed_at timestamptz,
 revoked_by uuid REFERENCES neon_auth."user"(id),
 FOREIGN KEY (origin_claim_id,reviewed_at)
  REFERENCES marketplace.city_commercial_origin_locality_reviews(origin_claim_id,reviewed_at),
 CHECK (verifier_id<>assigned_approver_id AND valid_until>proposed_at),
 CHECK (revoked_by IS NULL OR (reviewed_at IS NOT NULL AND revoked_by=assigned_approver_id))
);
ALTER TABLE marketplace.city_test_locality_review_proposals ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_test_locality_review_proposals FORCE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.city_test_locality_review_proposals FROM PUBLIC,anonymous,authenticated,gs_public_collection_rpc;
CREATE FUNCTION marketplace.guard_city_test_locality_proposal_history()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF TG_OP<>'UPDATE'
  OR (to_jsonb(OLD)-'reviewed_at'-'revoked_by') IS DISTINCT FROM (to_jsonb(NEW)-'reviewed_at'-'revoked_by')
  OR NOT (
   (OLD.reviewed_at IS NULL AND NEW.reviewed_at IS NOT NULL AND NEW.revoked_by IS NULL)
   OR (OLD.reviewed_at IS NOT NULL AND NEW.reviewed_at=OLD.reviewed_at
    AND OLD.revoked_by IS NULL AND NEW.revoked_by IS NOT NULL)
  ) THEN
  RAISE EXCEPTION 'city_locality_proposal_history_immutable' USING ERRCODE='55000';
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION marketplace.guard_city_test_locality_proposal_history() FROM PUBLIC,anonymous,authenticated,gs_public_collection_rpc;
CREATE TRIGGER locality_proposal_history
 BEFORE UPDATE OR DELETE ON marketplace.city_test_locality_review_proposals
 FOR EACH ROW EXECUTE FUNCTION marketplace.guard_city_test_locality_proposal_history();
CREATE TRIGGER locality_proposal_no_truncate
 BEFORE TRUNCATE ON marketplace.city_test_locality_review_proposals
 FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();

-- Serializes review transitions for a claim and derives all identity/address
-- fields from canonical rows. The client supplies no site, role or SKU values.
CREATE FUNCTION marketplace.lock_city_test_locality_scope(p_link uuid,p_actor uuid,p_role text)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE binding marketplace.city_commercial_origin_supply_links; snapshot jsonb;
BEGIN
 IF p_actor IS NULL OR NOT marketplace.commercial_payment_mode_matches_database('test') THEN
  RAISE EXCEPTION 'city_locality_test_scope_required' USING ERRCODE='42501';
 END IF;
 SELECT * INTO binding FROM marketplace.city_commercial_origin_supply_links WHERE id=p_link;
 IF NOT FOUND OR NOT (
   (p_role='VERIFIER' AND p_actor=binding.verified_by)
   OR (p_role='OPERATIONS_ADMIN' AND p_actor=binding.approved_by)
  )
   OR EXISTS (SELECT 1 FROM marketplace.organisation_members
    WHERE user_id IN(binding.verified_by,binding.approved_by) AND membership_status='ACTIVE'
     AND organisation_id IN(binding.seller_organisation_id,binding.producer_organisation_id)) THEN
  RAISE EXCEPTION 'city_locality_assigned_independent_actor_required' USING ERRCODE='42501';
 END IF;
 SELECT jsonb_build_object(
  'claim',claim.id,'site',site.id,'sku',claim.product_sku_id,'activity',claim.activity_claim,
  'state',site.state,'district',site.district,'locality',site.village,'gram_panchayat',site.gram_panchayat,
  'block',site.block_or_tehsil,'pincode',site.pincode,
  'verifier',binding.verified_by,'approver',binding.approved_by,'link_valid_until_epoch',extract(epoch FROM binding.expires_at))
 INTO snapshot
 FROM marketplace.origin_claims claim
 JOIN marketplace.producer_sites site ON site.id=claim.producer_site_id
 JOIN marketplace.product_skus sku ON sku.id=claim.product_sku_id
 WHERE claim.id=binding.origin_claim_id AND claim.product_sku_id=binding.product_sku_id
  AND claim.organisation_id=binding.seller_organisation_id AND site.id=binding.producer_site_id
  AND site.organisation_id=binding.producer_organisation_id AND site.site_status='VERIFIED'
  AND claim.claim_status='VERIFIED' AND sku.product_status='ACTIVE'
  AND (claim.state,claim.district,claim.village)=(site.state,site.district,site.village)
  AND claim.activity_claim=ANY(site.activity_types)
  AND (claim.valid_until IS NULL OR claim.valid_until>=(clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::date)
 FOR NO KEY UPDATE OF claim FOR SHARE OF site,sku;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_locality_current_scope_required' USING ERRCODE='55000'; END IF;
 PERFORM 1 FROM marketplace.city_commercial_origin_supply_links
 WHERE id=binding.id AND revoked_at IS NULL AND approved_at<=clock_timestamp() AND expires_at>clock_timestamp()
 FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_locality_current_scope_required' USING ERRCODE='55000'; END IF;
 PERFORM 1 FROM marketplace.platform_roles v JOIN marketplace.platform_roles a ON a.user_id=binding.approved_by
 WHERE v.user_id=binding.verified_by AND v.platform_role='VERIFIER' AND v.revoked_at IS NULL
   AND a.platform_role='OPERATIONS_ADMIN' AND a.revoked_at IS NULL
   AND v.granted_at<=clock_timestamp() AND a.granted_at<=clock_timestamp() FOR SHARE OF v,a;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_locality_current_roles_required' USING ERRCODE='42501'; END IF;
 RETURN snapshot;
END $$;
REVOKE ALL ON FUNCTION marketplace.lock_city_test_locality_scope(uuid,uuid,text) FROM PUBLIC,anonymous,authenticated,gs_public_collection_rpc;

CREATE FUNCTION marketplace.propose_city_test_locality_review(
 p_link uuid,p_request uuid,p_jurisdiction text,p_authority text,p_evidence_sha256 text,p_valid_until timestamptz,p_confirmed boolean
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=auth.uid(); snapshot jsonb; prior marketplace.city_test_locality_review_proposals; proposed timestamptz;
BEGIN
 IF p_confirmed IS DISTINCT FROM true OR p_request IS NULL OR p_jurisdiction IS NULL
  OR p_jurisdiction NOT IN ('RURAL','MUNICIPAL','UNKNOWN') OR p_authority IS NULL
  OR length(btrim(p_authority)) NOT BETWEEN 1 AND 250 OR p_evidence_sha256 IS NULL
  OR p_evidence_sha256 !~ '^[0-9a-f]{64}$' OR p_valid_until IS NULL OR NOT isfinite(p_valid_until) THEN
  RAISE EXCEPTION 'city_locality_proposal_confirmation_required' USING ERRCODE='22023';
 END IF;
 snapshot:=marketplace.lock_city_test_locality_scope(p_link,actor,'VERIFIER');
 SELECT * INTO prior FROM marketplace.city_test_locality_review_proposals WHERE request_id=p_request;
 IF FOUND THEN
  IF (prior.supply_link_id,prior.verifier_id,prior.scope_snapshot,prior.jurisdiction,
      prior.authority_reference,prior.evidence_sha256,prior.valid_until)
    IS DISTINCT FROM (p_link,actor,snapshot,p_jurisdiction,btrim(p_authority),p_evidence_sha256,p_valid_until) THEN
   RAISE EXCEPTION 'city_locality_proposal_conflicting_replay' USING ERRCODE='22023';
  END IF;
  RETURN p_request;
 END IF;
 proposed:=clock_timestamp();
 IF p_valid_until<=proposed OR p_valid_until>least(proposed+interval '365 days',to_timestamp((snapshot->>'link_valid_until_epoch')::double precision)) THEN
  RAISE EXCEPTION 'city_locality_proposal_validity_required' USING ERRCODE='22023';
 END IF;
 INSERT INTO marketplace.city_test_locality_review_proposals
  (request_id,supply_link_id,origin_claim_id,scope_snapshot,jurisdiction,authority_reference,
   evidence_sha256,verifier_id,assigned_approver_id,proposed_at,valid_until)
 VALUES (p_request,p_link,(snapshot->>'claim')::uuid,snapshot,p_jurisdiction,btrim(p_authority),
   p_evidence_sha256,actor,(snapshot->>'approver')::uuid,proposed,p_valid_until);
 RETURN p_request;
END $$;

CREATE FUNCTION marketplace.approve_city_test_locality_review(p_request uuid,p_confirmed boolean)
RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=auth.uid(); proposal marketplace.city_test_locality_review_proposals; snapshot jsonb; reviewed timestamptz;
BEGIN
 IF p_confirmed IS DISTINCT FROM true OR actor IS NULL THEN
  RAISE EXCEPTION 'city_locality_approval_confirmation_required' USING ERRCODE='42501';
 END IF;
 SELECT * INTO proposal FROM marketplace.city_test_locality_review_proposals WHERE request_id=p_request AND assigned_approver_id=actor;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_locality_assigned_approver_required' USING ERRCODE='42501'; END IF;
 snapshot:=marketplace.lock_city_test_locality_scope(proposal.supply_link_id,actor,'OPERATIONS_ADMIN');
 SELECT * INTO proposal FROM marketplace.city_test_locality_review_proposals WHERE request_id=p_request FOR UPDATE;
 IF snapshot IS DISTINCT FROM proposal.scope_snapshot THEN
  RAISE EXCEPTION 'city_locality_scope_changed' USING ERRCODE='55000';
 END IF;
 IF proposal.reviewed_at IS NOT NULL THEN RETURN proposal.reviewed_at; END IF;
 reviewed:=clock_timestamp();
 IF proposal.valid_until<=reviewed OR EXISTS (
  SELECT 1 FROM marketplace.city_commercial_origin_locality_reviews
  WHERE origin_claim_id=proposal.origin_claim_id AND reviewed_at>=proposal.proposed_at
 ) THEN
  RAISE EXCEPTION 'city_locality_proposal_expired_or_superseded' USING ERRCODE='55000';
 END IF;
 INSERT INTO marketplace.city_commercial_origin_locality_reviews
  (origin_claim_id,producer_site_id,product_sku_id,activity_claim,state,district,locality,gram_panchayat,block_or_tehsil,pincode,
   jurisdiction,authority_reference,evidence_sha256,verifier_id,approver_id,reviewed_at,valid_until)
 VALUES (proposal.origin_claim_id,(snapshot->>'site')::uuid,(snapshot->>'sku')::uuid,snapshot->>'activity',
   snapshot->>'state',snapshot->>'district',snapshot->>'locality',snapshot->>'gram_panchayat',snapshot->>'block',snapshot->>'pincode',
   proposal.jurisdiction,proposal.authority_reference,proposal.evidence_sha256,proposal.verifier_id,actor,reviewed,proposal.valid_until);
 UPDATE marketplace.city_test_locality_review_proposals SET reviewed_at=reviewed WHERE request_id=p_request;
 RETURN reviewed;
END $$;

-- Invalidation remains possible after source scope expiry or address drift.
-- It uses the original assigned approver plus a current Operations role.
CREATE FUNCTION marketplace.revoke_city_test_locality_review(p_request uuid,p_confirmed boolean)
RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=auth.uid(); proposal marketplace.city_test_locality_review_proposals; revoked timestamptz;
BEGIN
 IF actor IS NULL OR p_confirmed IS DISTINCT FROM true OR NOT marketplace.commercial_payment_mode_matches_database('test') THEN
  RAISE EXCEPTION 'city_locality_revocation_confirmation_required' USING ERRCODE='42501';
 END IF;
 SELECT * INTO proposal FROM marketplace.city_test_locality_review_proposals WHERE request_id=p_request AND assigned_approver_id=actor;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_locality_assigned_approver_required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM marketplace.origin_claims WHERE id=proposal.origin_claim_id FOR NO KEY UPDATE;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=actor AND platform_role='OPERATIONS_ADMIN'
  AND revoked_at IS NULL FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_locality_current_operations_role_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO proposal FROM marketplace.city_test_locality_review_proposals WHERE request_id=p_request FOR UPDATE;
 IF proposal.reviewed_at IS NULL THEN RAISE EXCEPTION 'city_locality_approved_review_required' USING ERRCODE='55000'; END IF;
 SELECT revoked_at INTO revoked FROM marketplace.city_commercial_origin_locality_reviews
  WHERE origin_claim_id=proposal.origin_claim_id AND reviewed_at=proposal.reviewed_at FOR UPDATE;
 IF revoked IS NOT NULL THEN RETURN revoked; END IF;
 revoked:=clock_timestamp();
 UPDATE marketplace.city_commercial_origin_locality_reviews SET revoked_at=revoked
  WHERE origin_claim_id=proposal.origin_claim_id AND reviewed_at=proposal.reviewed_at;
 UPDATE marketplace.city_test_locality_review_proposals SET revoked_by=actor WHERE request_id=p_request;
 RETURN revoked;
END $$;

CREATE FUNCTION marketplace.read_city_test_locality_review(p_request uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=auth.uid(); response jsonb;
BEGIN
 IF actor IS NULL OR NOT marketplace.commercial_payment_mode_matches_database('test') THEN
  RAISE EXCEPTION 'city_locality_test_scope_required' USING ERRCODE='42501';
 END IF;
 SELECT jsonb_build_object(
   'request_id',p.request_id,'scope',p.scope_snapshot,'jurisdiction',p.jurisdiction,
   'authority_reference',p.authority_reference,'evidence_sha256',p.evidence_sha256,
   'proposed_at',p.proposed_at,'valid_until',p.valid_until,'reviewed_at',p.reviewed_at,
   'revoked_at',r.revoked_at
  )
 INTO response
 FROM marketplace.city_test_locality_review_proposals p
 JOIN marketplace.platform_roles role ON role.user_id=actor AND role.revoked_at IS NULL
  AND role.granted_at<=clock_timestamp()
  AND ((actor=p.verifier_id AND role.platform_role='VERIFIER')
   OR (actor=p.assigned_approver_id AND role.platform_role='OPERATIONS_ADMIN'))
 LEFT JOIN marketplace.city_commercial_origin_locality_reviews r
  ON (r.origin_claim_id,r.reviewed_at)=(p.origin_claim_id,p.reviewed_at)
 WHERE p.request_id=p_request;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_locality_assigned_actor_required' USING ERRCODE='42501'; END IF;
 RETURN response;
END $$;

REVOKE ALL ON FUNCTION
 marketplace.read_city_test_locality_review(uuid),
 marketplace.propose_city_test_locality_review(uuid,uuid,text,text,text,timestamptz,boolean),
 marketplace.approve_city_test_locality_review(uuid,boolean),
 marketplace.revoke_city_test_locality_review(uuid,boolean)
 FROM PUBLIC,anonymous,authenticated,gs_public_collection_rpc;
GRANT EXECUTE ON FUNCTION
 marketplace.read_city_test_locality_review(uuid),
 marketplace.propose_city_test_locality_review(uuid,uuid,text,text,text,timestamptz,boolean),
 marketplace.approve_city_test_locality_review(uuid,boolean),
 marketplace.revoke_city_test_locality_review(uuid,boolean)
 TO authenticated;
COMMIT;
