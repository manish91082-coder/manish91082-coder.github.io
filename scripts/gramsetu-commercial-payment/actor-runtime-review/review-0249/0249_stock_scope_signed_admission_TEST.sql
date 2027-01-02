-- TEST-only fail-closed signed boundary for 0248; no external grant, issuer,
-- allowlist or legacy route change. Existing reviewed grammar cannot issue v1.
BEGIN;
DO $$ BEGIN
 IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$'
 OR gramsetu_actor_private.reviewed_actor_wiring()
 OR gramsetu_ops_private.reviewed_wiring()
 OR gramsetu_actor_private.live_core_cutover_enabled()
 OR EXISTS(SELECT 1 FROM marketplace.city_commercial_live_launch_releases WHERE mode='live')
 OR to_regprocedure('gramsetu_stock_scope_review_private.read_bound_lot_v1(uuid,uuid)') IS NULL
 THEN RAISE EXCEPTION '0249 isolated closed TEST stack required' USING ERRCODE='42501';END IF;
END $$;
-- Immutable v1 review hash binds every capability field, not just the handle.
CREATE FUNCTION gramsetu_stock_scope_review_private.scope_args_v1(b gramsetu_stock_scope_review_private.bindings)
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
 SELECT jsonb_build_object('version',b.version,'handle',b.id,'actor',b.actor_id,'activation',b.activation_id,
 'operator_member',b.member_id,'site',b.site_id,'lot',b.lot_id,'scope_kind',b.scope_kind,
 'custody_authorization',b.custody_authorization_id,'review_evidence_sha256',b.review_sha256,
 'valid_from_us',floor(extract(epoch FROM b.valid_from)*1000000)::bigint,
 'valid_until_us',floor(extract(epoch FROM b.valid_until)*1000000)::bigint)
$$;
CREATE FUNCTION gramsetu_stock_scope_review_private.scope_sha_v1(b gramsetu_stock_scope_review_private.bindings)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
 SELECT encode(sha256(convert_to(gramsetu_actor_private.canonical_arg(gramsetu_stock_scope_review_private.scope_args_v1(b)),'UTF8')),'hex')
$$;
-- Scope reviewer may design a new issuer later; the issuer must create an
-- exact independently reviewed operation grant. No old self_list is admissible.
-- This boolean is diagnostic ONLY, not a grant or authorization.
CREATE FUNCTION gramsetu_stock_scope_review_private.scope_grant_matches_v1(
 b gramsetu_stock_scope_review_private.bindings,g gramsetu_ops_private.operation_grants)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
 SELECT coalesce(
 b.version=1 AND b.revoked_at IS NULL AND g.revoked_at IS NULL
 AND g.operation='read_my_city_stock_role_scope_v1' AND g.resource_kind='stock_scope_v1' AND g.resource_id=b.id
 AND g.actor_user_id=b.actor_id AND g.policy_id=b.site_id AND g.aux_id=b.lot_id
 AND g.review_evidence_sha256=gramsetu_stock_scope_review_private.scope_sha_v1(b)
 AND g.approved_args_sha256=encode(sha256(convert_to(gramsetu_actor_private.canonical_arg(jsonb_build_object('p_handle',b.id)),'UTF8')),'hex')
 AND g.valid_from>=b.valid_from AND g.valid_until<=b.valid_until
 AND (
 (b.scope_kind='SELLER_ORIGINAL' AND g.application_role='SELLER' AND g.lane='gs_ops_catalogue_seller_rpc')
 OR (b.scope_kind='FRANCHISE_TITLE' AND g.application_role='FRANCHISE' AND g.lane='gs_ops_catalogue_seller_rpc')
 OR (b.scope_kind='FRANCHISE_CUSTODY' AND g.application_role='FRANCHISE' AND g.lane='gs_ops_custody_receive_rpc')
 OR (b.scope_kind='DISTRIBUTOR_CUSTODY' AND g.application_role='DISTRIBUTOR' AND g.lane='gs_ops_custody_receive_rpc'))
 ,false)
$$;
-- NOT a runtime RPC: the current signed proof verifier intentionally refuses
-- all new operations and stock_scope_v1. Owner-only review function; live
-- issuer and dedicated least privilege definer split must precede any mount.
CREATE FUNCTION gramsetu_stock_scope_review_private.read_exact_signed_scope_v1(p_handle uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor uuid; b gramsetu_stock_scope_review_private.bindings; g gramsetu_ops_private.operation_grants;
BEGIN
 IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' OR p_handle IS NULL
 OR gramsetu_actor_private.reviewed_actor_wiring() OR gramsetu_ops_private.reviewed_wiring()
 OR gramsetu_actor_private.live_core_cutover_enabled() THEN RAISE EXCEPTION '0249 scope denied' USING ERRCODE='42501';END IF;
 -- Critical check precedes registry lookup: no probing with legacy grant.
 actor:=gramsetu_ops_private.verify_bound('read_my_city_stock_role_scope_v1','stock_scope_v1',p_handle,jsonb_build_object('p_handle',p_handle));
 SELECT * INTO b FROM gramsetu_stock_scope_review_private.bindings WHERE id=p_handle FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION '0249 scope denied' USING ERRCODE='42501';END IF;
 g:=gramsetu_ops_private.current_grant(current_setting('gramsetu.ops_grant',true)::uuid);
 IF actor IS DISTINCT FROM b.actor_id OR NOT gramsetu_stock_scope_review_private.scope_grant_matches_v1(b,g)
 THEN RAISE EXCEPTION '0249 scope denied' USING ERRCODE='42501';END IF;
 RETURN gramsetu_stock_scope_review_private.read_bound_lot_v1(b.id,actor);
END $$;
REVOKE ALL ON FUNCTION
 gramsetu_stock_scope_review_private.scope_args_v1(gramsetu_stock_scope_review_private.bindings),
 gramsetu_stock_scope_review_private.scope_sha_v1(gramsetu_stock_scope_review_private.bindings),
 gramsetu_stock_scope_review_private.scope_grant_matches_v1(gramsetu_stock_scope_review_private.bindings,gramsetu_ops_private.operation_grants),
 gramsetu_stock_scope_review_private.read_exact_signed_scope_v1(uuid)
 FROM PUBLIC,anonymous,authenticated;
COMMIT;
