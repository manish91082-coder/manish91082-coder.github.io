-- Detached review-only TEST adjunct for ebf31cd8; not a canonical migration.
-- Deliberately no runtime route or grant. Do not apply to a hosted DB.
BEGIN;
DO $$ BEGIN
 IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
  RAISE EXCEPTION '0248 disposable TEST database required' USING ERRCODE='42501';
 END IF;
END $$;
CREATE SCHEMA gramsetu_stock_scope_review_private;
REVOKE ALL ON SCHEMA gramsetu_stock_scope_review_private FROM PUBLIC,anonymous,authenticated;
CREATE TABLE gramsetu_stock_scope_review_private.bindings(
 id uuid PRIMARY KEY,
 version integer NOT NULL CHECK(version=1),
 actor_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 activation_id uuid NOT NULL REFERENCES marketplace.city_commercial_actor_activations(id),
 member_id uuid NOT NULL REFERENCES marketplace.organisation_members(id),
 site_id uuid NOT NULL REFERENCES marketplace.inventory_locations(id),
 lot_id uuid NOT NULL REFERENCES marketplace.inventory_lots(id),
 scope_kind text NOT NULL CHECK(scope_kind IN ('SELLER_ORIGINAL','FRANCHISE_TITLE','FRANCHISE_CUSTODY','DISTRIBUTOR_CUSTODY')),
 custody_authorization_id uuid REFERENCES marketplace.city_inventory_custody_authorizations(id),
 review_sha256 text NOT NULL CHECK(review_sha256 ~ '^[0-9a-f]{64}$'),
 valid_from timestamptz NOT NULL CHECK(isfinite(valid_from)),
 valid_until timestamptz NOT NULL CHECK(isfinite(valid_until)),
 revoked_at timestamptz,
 CHECK(valid_until>valid_from),
 CHECK(revoked_at IS NULL OR (isfinite(revoked_at) AND revoked_at>=valid_from)),
 CHECK((scope_kind IN ('FRANCHISE_CUSTODY','DISTRIBUTOR_CUSTODY'))=(custody_authorization_id IS NOT NULL))
);
REVOKE ALL ON gramsetu_stock_scope_review_private.bindings FROM PUBLIC,anonymous,authenticated;
CREATE FUNCTION gramsetu_stock_scope_review_private.protect_binding()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF TG_OP <> 'UPDATE' OR OLD.revoked_at IS NOT NULL OR NEW.revoked_at IS NULL
  OR (to_jsonb(OLD)-'revoked_at') IS DISTINCT FROM (to_jsonb(NEW)-'revoked_at') THEN
  RAISE EXCEPTION '0248 immutable scope binding' USING ERRCODE='55000';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER protect_binding BEFORE UPDATE OR DELETE ON gramsetu_stock_scope_review_private.bindings
 FOR EACH ROW EXECUTE FUNCTION gramsetu_stock_scope_review_private.protect_binding();
CREATE TRIGGER protect_binding_truncate BEFORE TRUNCATE ON gramsetu_stock_scope_review_private.bindings
 FOR EACH STATEMENT EXECUTE FUNCTION gramsetu_stock_scope_review_private.protect_binding();

-- Owner-only review function. p_actor is NOT trusted from a browser: future
-- signed issuer must derive it from a new independent route and bind handle v1.
-- No old self_list grant authorizes this function. No sale/reservation authority.
CREATE FUNCTION gramsetu_stock_scope_review_private.read_bound_lot_v1(p_handle uuid,p_actor uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE b gramsetu_stock_scope_review_private.bindings; a marketplace.city_commercial_actor_activations;
 m marketplace.organisation_members; lot marketplace.inventory_lots; rroute marketplace.inventory_transfer_routes;
 site marketplace.inventory_locations; c marketplace.city_inventory_custody_authorizations;
 allowed boolean:=false; owner_flag boolean; title_flag boolean; 
BEGIN
 IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' OR p_actor IS NULL OR p_handle IS NULL THEN
  RAISE EXCEPTION '0248 scope denied' USING ERRCODE='42501';
 END IF;
 SELECT * INTO b FROM gramsetu_stock_scope_review_private.bindings WHERE id=p_handle FOR SHARE;
 IF NOT FOUND OR b.actor_id IS DISTINCT FROM p_actor OR b.version<>1 OR b.revoked_at IS NOT NULL
    OR b.valid_from>clock_timestamp() OR b.valid_until<=clock_timestamp() THEN
  RAISE EXCEPTION '0248 scope denied' USING ERRCODE='42501';
 END IF;
 SELECT * INTO a FROM marketplace.city_commercial_actor_activations WHERE id=b.activation_id FOR SHARE;
 SELECT * INTO m FROM marketplace.organisation_members WHERE id=b.member_id FOR SHARE;
 SELECT * INTO site FROM marketplace.inventory_locations WHERE id=b.site_id FOR SHARE;
 SELECT * INTO lot FROM marketplace.inventory_lots WHERE id=b.lot_id FOR SHARE;
 IF a.id IS NULL OR m.id IS NULL OR site.id IS NULL OR lot.id IS NULL
    OR m.user_id IS DISTINCT FROM p_actor OR m.membership_status<>'ACTIVE'
    OR m.organisation_id IS DISTINCT FROM a.organisation_id OR site.organisation_id IS DISTINCT FROM a.organisation_id
    OR site.id IS DISTINCT FROM a.inventory_location_id OR site.location_status<>'ACTIVE'
    OR lot.inventory_location_id IS DISTINCT FROM site.id
    OR a.role IS DISTINCT FROM (CASE b.scope_kind WHEN 'SELLER_ORIGINAL' THEN 'SELLER' WHEN 'DISTRIBUTOR_CUSTODY' THEN 'DISTRIBUTOR' ELSE 'FRANCHISE' END)
    OR NOT marketplace.lock_city_commercial_actor_activation_current(a.id) THEN
  RAISE EXCEPTION '0248 scope denied' USING ERRCODE='42501';
 END IF;
 SELECT EXISTS(SELECT 1 FROM marketplace.city_commercial_wholesale_title_conversions t WHERE t.destination_lot_id=lot.id) INTO title_flag;
 owner_flag:=lot.organisation_id=a.organisation_id;
 CASE b.scope_kind
 WHEN 'SELLER_ORIGINAL' THEN
  allowed:=owner_flag AND NOT title_flag AND m.member_role IN ('OWNER','ADMIN','INVENTORY_OPERATOR','SELLER_OPERATOR');
 WHEN 'FRANCHISE_TITLE' THEN
  allowed:=owner_flag AND title_flag AND m.member_role='SELLER_OPERATOR' AND EXISTS(
   SELECT 1 FROM marketplace.city_commercial_wholesale_title_conversions t
   JOIN marketplace.city_commercial_wholesale_purchase_evidence p ON p.id=t.purchase_id AND p.franchise_organisation_id=a.organisation_id
     AND p.franchise_location_id=site.id AND p.mode='test'
   JOIN marketplace.city_commercial_franchise_retail_reviews r ON r.merchant_scope_id=p.franchise_merchant_scope_id
     AND r.mode='test' AND r.franchise_activation_id=a.id AND r.seller_operator_member_id=m.id
   JOIN marketplace.city_commercial_franchise_retail_approvals ap ON ap.review_id=r.id
   WHERE t.destination_lot_id=lot.id AND marketplace.city_commercial_franchise_retail_review_is_current(r.id,ap.approved_by)
     AND marketplace.city_commercial_wholesale_title_lot_is_current(lot.id,a.organisation_id,site.id,p.franchise_merchant_scope_id,'test'));
 ELSE
  SELECT * INTO c FROM marketplace.city_inventory_custody_authorizations WHERE id=b.custody_authorization_id FOR SHARE;
  SELECT * INTO rroute FROM marketplace.inventory_transfer_routes WHERE id=c.route_id FOR SHARE;
  allowed:=NOT owner_flag AND NOT title_flag AND rroute.id IS NOT NULL AND rroute.authorisation_status='VERIFIED' AND m.member_role IN ('OWNER','ADMIN','INVENTORY_OPERATOR')
   AND c.id IS NOT NULL AND c.organisation_member_id=m.id AND c.direction='RECEIVE'
   AND c.revoked_at IS NULL AND c.authorized_at<=clock_timestamp() AND c.valid_until>clock_timestamp()
   AND EXISTS(
    SELECT 1 FROM marketplace.inventory_transfer_receipts receipt
    JOIN marketplace.inventory_transfer_dispatches dispatch ON dispatch.transfer_id=receipt.transfer_id
    JOIN marketplace.inventory_transfer_routes route ON route.id=dispatch.route_id
      AND route.destination_location_id=dispatch.destination_location_id AND route.stock_owner_id=dispatch.stock_owner_id
      AND route.product_sku_id=dispatch.product_sku_id
    WHERE receipt.destination_lot_id=lot.id AND route.id=c.route_id AND route.destination_location_id=site.id
      AND route.stock_owner_id=lot.organisation_id AND route.product_sku_id=lot.product_sku_id);
 END CASE;
 IF allowed IS DISTINCT FROM true THEN RAISE EXCEPTION '0248 scope denied' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object('scope_version',1,'scope_kind',b.scope_kind,'lot_id',lot.id,
  'ownership_model',CASE WHEN title_flag THEN 'FRANCHISE_TITLE_OWNED' ELSE 'ORIGINAL_OWNER' END,
  'view_scope',CASE WHEN owner_flag THEN 'OWNER' ELSE 'CUSTODY' END,'lot_status',lot.lot_status,
  'quantity_received',lot.quantity_received,'recorded_available_quantity',lot.quantity_available,
  'sale_scope_status','NOT_EVALUATED_NO_SALE_AUTHORITY','mode','test');
END $$;
REVOKE ALL ON FUNCTION gramsetu_stock_scope_review_private.protect_binding(),
 gramsetu_stock_scope_review_private.read_bound_lot_v1(uuid,uuid) FROM PUBLIC,anonymous,authenticated;
COMMIT;
