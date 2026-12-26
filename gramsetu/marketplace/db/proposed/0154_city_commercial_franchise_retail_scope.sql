-- Default-empty dual retail capability. No organisation rewrite, title, stock
-- or merchant/config enable. Commercial test fixtures remain disposable.
BEGIN;
CREATE TABLE marketplace.city_commercial_franchise_retail_reviews (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 franchise_activation_id uuid NOT NULL REFERENCES marketplace.city_commercial_actor_activations(id),
 seller_operator_member_id uuid NOT NULL REFERENCES marketplace.organisation_members(id),
 merchant_scope_id uuid NOT NULL REFERENCES marketplace.commercial_merchant_seller_scopes(id),
 mode text NOT NULL CHECK(mode IN('test','live')),
 private_legal_evidence_reference uuid NOT NULL UNIQUE,
 legal_tax_service_contract_sha256 text NOT NULL CHECK(legal_tax_service_contract_sha256 ~ '^[0-9a-f]{64}$'),
 operator_authority_evidence_sha256 text NOT NULL CHECK(operator_authority_evidence_sha256 ~ '^[0-9a-f]{64}$'),
 verifier_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 verified_at timestamptz NOT NULL,
 expires_at timestamptz NOT NULL,
 retail_authorized boolean NOT NULL DEFAULT false,
 revoked_at timestamptz,
 CHECK(isfinite(verified_at) AND isfinite(expires_at) AND expires_at>verified_at),
 CHECK(revoked_at IS NULL OR (isfinite(revoked_at) AND revoked_at>=verified_at))
);
CREATE UNIQUE INDEX city_franchise_retail_one_current_review ON marketplace.city_commercial_franchise_retail_reviews(franchise_activation_id)
 WHERE revoked_at IS NULL;
CREATE TABLE marketplace.city_commercial_franchise_retail_approvals (
 review_id uuid PRIMARY KEY REFERENCES marketplace.city_commercial_franchise_retail_reviews(id),
 approved_by uuid NOT NULL REFERENCES neon_auth."user"(id),
 request_id uuid NOT NULL,
 approved_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(approved_by,request_id)
);
ALTER TABLE marketplace.city_commercial_franchise_retail_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_commercial_franchise_retail_reviews FORCE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_commercial_franchise_retail_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_commercial_franchise_retail_approvals FORCE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.city_commercial_franchise_retail_reviews,marketplace.city_commercial_franchise_retail_approvals FROM PUBLIC,anonymous,authenticated;
CREATE FUNCTION marketplace.guard_city_franchise_retail_review()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF TG_OP<>'UPDATE' OR (to_jsonb(NEW)-'revoked_at') IS DISTINCT FROM (to_jsonb(OLD)-'revoked_at')
 OR OLD.revoked_at IS NOT NULL OR NEW.revoked_at IS NULL THEN
  RAISE EXCEPTION 'city_franchise_retail_review_immutable' USING ERRCODE='55000';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER city_franchise_retail_review_immutable BEFORE UPDATE OR DELETE ON marketplace.city_commercial_franchise_retail_reviews
 FOR EACH ROW EXECUTE FUNCTION marketplace.guard_city_franchise_retail_review();
CREATE TRIGGER city_franchise_retail_review_no_truncate BEFORE TRUNCATE ON marketplace.city_commercial_franchise_retail_reviews
 FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();
CREATE TRIGGER city_franchise_retail_approval_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.city_commercial_franchise_retail_approvals
 FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();

-- Pending merchant review uses the exact existing 0144 scope/account and
-- independent Finance reviewers, not seller profile (which does not yet exist).
-- It never enables account sales/verification or seller scope.
CREATE FUNCTION marketplace.city_commercial_franchise_retail_review_is_current(p_review_id uuid,p_approver uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
 SELECT EXISTS(
  SELECT 1 FROM marketplace.city_commercial_franchise_retail_reviews r
  JOIN marketplace.city_commercial_actor_activations a ON a.id=r.franchise_activation_id AND a.role='FRANCHISE'
  JOIN marketplace.organisation_members m ON m.id=r.seller_operator_member_id AND m.organisation_id=a.organisation_id
   AND m.member_role='SELLER_OPERATOR' AND m.membership_status='ACTIVE' AND m.user_id<>a.actor_user_id
  JOIN marketplace.commercial_merchant_seller_scopes s ON s.id=r.merchant_scope_id AND s.seller_organisation_id=a.organisation_id
  JOIN marketplace.commercial_merchant_accounts ma ON ma.id=s.merchant_account_id AND ma.mode=r.mode
  WHERE r.id=p_review_id AND r.retail_authorized AND r.revoked_at IS NULL AND r.verified_at<=statement_timestamp()
   AND r.expires_at>statement_timestamp() AND a.actor_user_id NOT IN(r.verifier_id,p_approver)
   AND m.user_id NOT IN(r.verifier_id,p_approver) AND r.verifier_id<>p_approver
   AND marketplace.city_commercial_actor_activation_is_current(a.id)
   AND EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=r.verifier_id AND platform_role='VERIFIER' AND revoked_at IS NULL AND granted_at<=r.verified_at)
   AND EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=p_approver AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL)
   AND NOT EXISTS(SELECT 1 FROM marketplace.organisation_members x WHERE x.organisation_id=a.organisation_id
     AND x.user_id IN(r.verifier_id,p_approver,s.verified_by,s.approved_by) AND x.membership_status='ACTIVE')
   AND s.active AND s.revoked_at IS NULL AND s.approved_at<=clock_timestamp()
   AND marketplace.commercial_finance_review_current(s.verified_by,s.approved_by,s.approved_at)
   AND marketplace.commercial_merchant_account_is_current(ma.id,r.mode,false)
 )
$$;
CREATE FUNCTION marketplace.lock_city_commercial_franchise_retail_review_current(p_review_id uuid,p_approver uuid)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE r marketplace.city_commercial_franchise_retail_reviews; s marketplace.commercial_merchant_seller_scopes; ma marketplace.commercial_merchant_accounts;
BEGIN
 -- Match the merchant→actor lock order used by commercial payment. Admin
 -- revocation touches just one exact review/merchant/identity/member row.
 SELECT * INTO r FROM marketplace.city_commercial_franchise_retail_reviews WHERE id=p_review_id;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO s FROM marketplace.commercial_merchant_seller_scopes WHERE id=r.merchant_scope_id FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO ma FROM marketplace.commercial_merchant_accounts WHERE id=s.merchant_account_id FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM 1 FROM marketplace.city_commercial_franchise_retail_reviews WHERE id=r.id FOR SHARE;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id IN(r.verifier_id,p_approver,s.verified_by,s.approved_by,ma.verified_by,ma.approved_by) ORDER BY id FOR SHARE;
 IF NOT marketplace.lock_city_commercial_actor_activation_current(r.franchise_activation_id) THEN RETURN false; END IF;
 PERFORM 1 FROM marketplace.organisation_members WHERE id=r.seller_operator_member_id FOR SHARE;
 RETURN marketplace.city_commercial_franchise_retail_review_is_current(p_review_id,p_approver);
END $$;
CREATE FUNCTION marketplace.approve_city_commercial_franchise_retail(p_review_id uuid,p_request_id uuid,p_confirmed boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=auth.uid(); r marketplace.city_commercial_franchise_retail_reviews; a marketplace.city_commercial_actor_activations;
 prior marketplace.city_commercial_franchise_retail_approvals; profile marketplace.seller_profiles; merchant uuid;
BEGIN
 IF actor IS NULL OR p_review_id IS NULL OR p_request_id IS NULL OR p_confirmed IS DISTINCT FROM true THEN
  RAISE EXCEPTION 'city_franchise_retail_confirmation_required' USING ERRCODE='22023'; END IF;
 -- Serializes same exact approval even without an existing approval row.
 SELECT * INTO r FROM marketplace.city_commercial_franchise_retail_reviews WHERE id=p_review_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_franchise_retail_review_unavailable' USING ERRCODE='42501'; END IF;
 SELECT merchant_account_id INTO merchant FROM marketplace.commercial_merchant_seller_scopes WHERE id=r.merchant_scope_id FOR SHARE;
 PERFORM 1 FROM marketplace.commercial_merchant_accounts WHERE id=merchant FOR SHARE;
 SELECT * INTO r FROM marketplace.city_commercial_franchise_retail_reviews WHERE id=p_review_id FOR UPDATE;
 IF NOT FOUND OR NOT marketplace.lock_city_commercial_franchise_retail_review_current(p_review_id,actor) THEN
  RAISE EXCEPTION 'city_franchise_retail_review_unavailable' USING ERRCODE='42501'; END IF;
 SELECT * INTO a FROM marketplace.city_commercial_actor_activations WHERE id=r.franchise_activation_id;
 SELECT * INTO prior FROM marketplace.city_commercial_franchise_retail_approvals WHERE review_id=r.id;
 IF FOUND THEN
  IF prior.approved_by<>actor OR prior.request_id<>p_request_id THEN RAISE EXCEPTION 'city_franchise_retail_conflicting_replay' USING ERRCODE='22023'; END IF;
  RETURN prior.review_id;
 END IF;
 SELECT * INTO profile FROM marketplace.seller_profiles WHERE organisation_id=a.organisation_id FOR UPDATE;
 IF FOUND THEN
  IF profile.verification_status<>'VERIFIED' OR NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_franchise_retail_approvals q
    JOIN marketplace.city_commercial_franchise_retail_reviews old ON old.id=q.review_id
    WHERE old.franchise_activation_id=a.id AND old.revoked_at IS NOT NULL) THEN
   RAISE EXCEPTION 'city_franchise_retail_existing_seller_profile_unverified' USING ERRCODE='55000'; END IF;
 ELSE
  INSERT INTO marketplace.seller_profiles(organisation_id,verification_status,verified_at)
  VALUES(a.organisation_id,'VERIFIED',clock_timestamp());
 END IF;
 IF NOT marketplace.lock_commercial_merchant_scope_current(r.merchant_scope_id,a.organisation_id,r.mode,false) THEN
  RAISE EXCEPTION 'city_franchise_retail_merchant_scope_denied' USING ERRCODE='42501'; END IF;
 INSERT INTO marketplace.city_commercial_franchise_retail_approvals(review_id,approved_by,request_id) VALUES(r.id,actor,p_request_id);
 INSERT INTO marketplace.audit_events(actor_user_id,action,target_type,target_id,request_id,event_metadata)
 VALUES(actor,'CITY_COMMERCIAL_FRANCHISE_RETAIL_APPROVED','city_commercial_franchise_retail',r.id,p_request_id::text,
  jsonb_build_object('organisation_id',a.organisation_id,'location_id',a.inventory_location_id,'no_title_stock_or_payment',true));
 RETURN r.id;
END $$;

-- Exact merchant/seller/location/mode proof; no assumption from an active
-- counter. A subsequent title/offer pipeline must consume this exact predicate.
CREATE FUNCTION marketplace.city_commercial_franchise_retail_scope_is_current(p_org uuid,p_site uuid,p_merchant_scope uuid,p_mode text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
 SELECT EXISTS(SELECT 1 FROM marketplace.city_commercial_franchise_retail_reviews r
 JOIN marketplace.city_commercial_franchise_retail_approvals p ON p.review_id=r.id
 JOIN marketplace.city_commercial_actor_activations a ON a.id=r.franchise_activation_id
 WHERE a.organisation_id=p_org AND a.inventory_location_id=p_site AND r.merchant_scope_id=p_merchant_scope AND r.mode=p_mode
  AND p.approved_at<=statement_timestamp()
  AND marketplace.city_commercial_franchise_retail_review_is_current(r.id,p.approved_by)
  AND marketplace.commercial_merchant_scope_is_current(r.merchant_scope_id,p_org,r.mode,true))
$$;
CREATE FUNCTION marketplace.lock_city_commercial_franchise_retail_scope_current(p_org uuid,p_site uuid,p_merchant_scope uuid,p_mode text)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE v_review uuid; v_approver uuid;
BEGIN
 SELECT r.id,p.approved_by INTO v_review,v_approver FROM marketplace.city_commercial_franchise_retail_reviews r
 JOIN marketplace.city_commercial_franchise_retail_approvals p ON p.review_id=r.id
 JOIN marketplace.city_commercial_actor_activations a ON a.id=r.franchise_activation_id
 WHERE a.organisation_id=p_org AND a.inventory_location_id=p_site AND r.merchant_scope_id=p_merchant_scope AND r.mode=p_mode
 AND r.revoked_at IS NULL;
 IF NOT FOUND OR NOT marketplace.lock_city_commercial_franchise_retail_review_current(v_review,v_approver)
  OR NOT marketplace.lock_commercial_merchant_scope_current(p_merchant_scope,p_org,p_mode,true) THEN RETURN false; END IF;
 RETURN marketplace.city_commercial_franchise_retail_scope_is_current(p_org,p_site,p_merchant_scope,p_mode);
END $$;
CREATE FUNCTION marketplace.city_commercial_franchise_retail_operator_is_current(p_org uuid,p_site uuid,p_user uuid,p_merchant_scope uuid,p_mode text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
 SELECT EXISTS(SELECT 1 FROM marketplace.city_commercial_franchise_retail_reviews r
 JOIN marketplace.city_commercial_actor_activations a ON a.id=r.franchise_activation_id
 JOIN marketplace.organisation_members m ON m.id=r.seller_operator_member_id
 WHERE a.organisation_id=p_org AND a.inventory_location_id=p_site AND r.merchant_scope_id=p_merchant_scope AND r.mode=p_mode
 AND r.revoked_at IS NULL AND m.user_id=p_user AND marketplace.city_commercial_franchise_retail_scope_is_current(p_org,p_site,p_merchant_scope,p_mode))
$$;

-- Keep native SELLER branch untouched and add only exact approved dual scope.
CREATE OR REPLACE FUNCTION marketplace.city_commercial_seller_is_current(p_organisation_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
 SELECT EXISTS(SELECT 1 FROM marketplace.city_commercial_actor_activations a WHERE a.role='SELLER' AND a.organisation_id=p_organisation_id
 AND marketplace.city_commercial_actor_activation_is_current(a.id))
 OR EXISTS(SELECT 1 FROM marketplace.city_commercial_franchise_retail_reviews r JOIN marketplace.city_commercial_actor_activations a ON a.id=r.franchise_activation_id
 WHERE a.organisation_id=p_organisation_id AND r.revoked_at IS NULL
 AND marketplace.city_commercial_franchise_retail_scope_is_current(a.organisation_id,a.inventory_location_id,r.merchant_scope_id,r.mode))
$$;
CREATE OR REPLACE FUNCTION marketplace.city_commercial_seller_site_is_current(p_organisation_id uuid,p_location_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
 SELECT EXISTS(SELECT 1 FROM marketplace.city_commercial_actor_activations a WHERE a.role='SELLER' AND a.organisation_id=p_organisation_id
 AND a.inventory_location_id=p_location_id AND marketplace.city_commercial_actor_activation_is_current(a.id))
 OR EXISTS(SELECT 1 FROM marketplace.city_commercial_franchise_retail_reviews r JOIN marketplace.city_commercial_actor_activations a ON a.id=r.franchise_activation_id
 WHERE a.organisation_id=p_organisation_id AND a.inventory_location_id=p_location_id AND r.revoked_at IS NULL
 AND marketplace.city_commercial_franchise_retail_scope_is_current(a.organisation_id,a.inventory_location_id,r.merchant_scope_id,r.mode))
$$;
CREATE OR REPLACE FUNCTION marketplace.lock_city_commercial_seller_current(p_organisation_id uuid)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE activation uuid; d record;
BEGIN
 SELECT a.id INTO activation FROM marketplace.city_commercial_actor_activations a WHERE a.role='SELLER' AND a.organisation_id=p_organisation_id
 AND marketplace.city_commercial_actor_activation_is_current(a.id) ORDER BY a.activated_at DESC,a.id LIMIT 1;
 IF activation IS NOT NULL THEN RETURN marketplace.lock_city_commercial_actor_activation_current(activation); END IF;
 SELECT a.inventory_location_id site,r.merchant_scope_id scope,r.mode INTO d FROM marketplace.city_commercial_franchise_retail_reviews r
 JOIN marketplace.city_commercial_actor_activations a ON a.id=r.franchise_activation_id WHERE a.organisation_id=p_organisation_id AND r.revoked_at IS NULL;
 IF NOT FOUND THEN RETURN false; END IF;
 RETURN marketplace.lock_city_commercial_franchise_retail_scope_current(p_organisation_id,d.site,d.scope,d.mode);
END $$;
CREATE OR REPLACE FUNCTION marketplace.lock_city_commercial_seller_site_current(p_organisation_id uuid,p_location_id uuid)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE activation uuid; d record;
BEGIN
 SELECT a.id INTO activation FROM marketplace.city_commercial_actor_activations a WHERE a.role='SELLER' AND a.organisation_id=p_organisation_id AND a.inventory_location_id=p_location_id
 AND marketplace.city_commercial_actor_activation_is_current(a.id) ORDER BY a.activated_at DESC,a.id LIMIT 1;
 IF activation IS NOT NULL THEN RETURN marketplace.lock_city_commercial_actor_activation_current(activation); END IF;
 SELECT r.merchant_scope_id scope,r.mode INTO d FROM marketplace.city_commercial_franchise_retail_reviews r
 JOIN marketplace.city_commercial_actor_activations a ON a.id=r.franchise_activation_id
 WHERE a.organisation_id=p_organisation_id AND a.inventory_location_id=p_location_id AND r.revoked_at IS NULL;
 IF NOT FOUND THEN RETURN false; END IF;
 RETURN marketplace.lock_city_commercial_franchise_retail_scope_current(p_organisation_id,p_location_id,d.scope,d.mode);
END $$;
REVOKE ALL ON FUNCTION marketplace.guard_city_franchise_retail_review(),marketplace.city_commercial_franchise_retail_review_is_current(uuid,uuid),
 marketplace.lock_city_commercial_franchise_retail_review_current(uuid,uuid),marketplace.approve_city_commercial_franchise_retail(uuid,uuid,boolean),
 marketplace.city_commercial_franchise_retail_scope_is_current(uuid,uuid,uuid,text),marketplace.lock_city_commercial_franchise_retail_scope_current(uuid,uuid,uuid,text),
 marketplace.city_commercial_franchise_retail_operator_is_current(uuid,uuid,uuid,uuid,text),
 marketplace.city_commercial_seller_is_current(uuid),marketplace.city_commercial_seller_site_is_current(uuid,uuid),
 marketplace.lock_city_commercial_seller_current(uuid),marketplace.lock_city_commercial_seller_site_current(uuid,uuid)
 FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.approve_city_commercial_franchise_retail(uuid,uuid,boolean) TO authenticated;
COMMIT;
