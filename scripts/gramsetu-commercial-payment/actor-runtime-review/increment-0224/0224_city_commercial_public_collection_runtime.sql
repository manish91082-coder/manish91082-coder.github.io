-- Dedicated read-only guest page capability. Default empty, no LOGIN,
-- membership, password, data, activation, or arbitrary marketplace query.
BEGIN;
CREATE ROLE gs_public_collection_rpc NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
CREATE SCHEMA gramsetu_public_collection_runtime;
REVOKE ALL ON SCHEMA gramsetu_public_collection_runtime FROM PUBLIC,anonymous,authenticated;
CREATE TABLE gramsetu_public_collection_runtime.review_bindings(
 id uuid PRIMARY KEY, mode text NOT NULL CHECK(mode IN('test','live')),
 database_name text NOT NULL, project_id text NOT NULL, branch_id text NOT NULL,
 source_sha text NOT NULL CHECK(source_sha~'^[0-9a-f]{40}$'),
 binding_sha text NOT NULL CHECK(binding_sha~'^[0-9a-f]{64}$'),
 scope_sha text NOT NULL CHECK(scope_sha~'^[0-9a-f]{64}$'),
 review_sha text NOT NULL CHECK(review_sha~'^[0-9a-f]{64}$'),
 tech_reviewer_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 ops_approver_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 reviewed_at timestamptz NOT NULL DEFAULT clock_timestamp(),valid_until timestamptz NOT NULL,revoked_at timestamptz,
 CHECK(tech_reviewer_id<>ops_approver_id AND isfinite(reviewed_at) AND isfinite(valid_until) AND valid_until>reviewed_at AND valid_until<=reviewed_at+interval '1 day'));
CREATE TABLE gramsetu_public_collection_runtime.review_scopes(
 binding_id uuid NOT NULL REFERENCES gramsetu_public_collection_runtime.review_bindings(id),
 pincode text NOT NULL CHECK(pincode~'^[1-9][0-9]{5}$'),
 collection text NOT NULL CHECK(collection IN('ALL','VILLAGE_ORIGIN','MP_LOCAL_FOOD','MP_ART_HANDLOOM','VILLAGE_COW_BASED')),
 PRIMARY KEY(binding_id,pincode,collection));
ALTER TABLE gramsetu_public_collection_runtime.review_bindings ENABLE ROW LEVEL SECURITY;
ALTER TABLE gramsetu_public_collection_runtime.review_scopes ENABLE ROW LEVEL SECURITY;
ALTER TABLE gramsetu_public_collection_runtime.review_bindings FORCE ROW LEVEL SECURITY;
ALTER TABLE gramsetu_public_collection_runtime.review_scopes FORCE ROW LEVEL SECURITY;
REVOKE ALL ON gramsetu_public_collection_runtime.review_bindings,gramsetu_public_collection_runtime.review_scopes FROM PUBLIC,anonymous,authenticated,gs_public_collection_rpc;
CREATE TRIGGER guest_collection_binding_history BEFORE UPDATE OR DELETE ON gramsetu_public_collection_runtime.review_bindings FOR EACH ROW EXECUTE FUNCTION marketplace.restrict_city_commercial_origin_supply_update();
CREATE TRIGGER guest_collection_binding_no_truncate BEFORE TRUNCATE ON gramsetu_public_collection_runtime.review_bindings FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();
CREATE TRIGGER guest_collection_scope_history BEFORE UPDATE OR DELETE OR TRUNCATE ON gramsetu_public_collection_runtime.review_scopes FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();
CREATE FUNCTION gramsetu_public_collection_runtime.lock_scope_binding_for_insert() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
BEGIN PERFORM 1 FROM gramsetu_public_collection_runtime.review_bindings WHERE id=NEW.binding_id FOR UPDATE; RETURN NEW; END $$;
CREATE TRIGGER guest_collection_scope_insert_lock BEFORE INSERT ON gramsetu_public_collection_runtime.review_scopes FOR EACH ROW EXECUTE FUNCTION gramsetu_public_collection_runtime.lock_scope_binding_for_insert();
REVOKE ALL ON FUNCTION gramsetu_public_collection_runtime.lock_scope_binding_for_insert() FROM PUBLIC,anonymous,authenticated;
CREATE FUNCTION gramsetu_public_collection_runtime.collection_page(
 p_binding uuid,p_binding_sha text,p_pin text,p_collection text,p_mode text,p_search text,p_origin text,p_cursor text,p_limit integer)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE b gramsetu_public_collection_runtime.review_bindings; actual_scope text; n integer;
BEGIN
 IF session_user<>'gs_public_collection_rpc' OR NOT marketplace.commercial_payment_mode_matches_database(p_mode) THEN RAISE EXCEPTION 'public_collection_runtime_scope_denied' USING ERRCODE='42501'; END IF;
 SELECT * INTO b FROM gramsetu_public_collection_runtime.review_bindings WHERE id=p_binding FOR SHARE;
 IF NOT FOUND OR b.database_name<>current_database() OR b.mode<>p_mode OR b.binding_sha IS DISTINCT FROM p_binding_sha OR b.revoked_at IS NOT NULL OR b.reviewed_at>clock_timestamp() OR b.valid_until<=clock_timestamp() THEN RAISE EXCEPTION 'public_collection_review_required' USING ERRCODE='42501'; END IF;
 SELECT count(*),encode(sha256(convert_to(coalesce(string_agg(pincode||':'||collection,'|' ORDER BY pincode COLLATE "C",collection COLLATE "C"),''),'UTF8')),'hex') INTO n,actual_scope FROM gramsetu_public_collection_runtime.review_scopes WHERE binding_id=b.id;
 IF n NOT BETWEEN 1 AND 100 OR actual_scope IS DISTINCT FROM b.scope_sha
 OR NOT EXISTS(SELECT 1 FROM gramsetu_public_collection_runtime.review_scopes WHERE binding_id=b.id AND pincode=p_pin AND collection=p_collection)
 THEN RAISE EXCEPTION 'public_collection_exact_scope_required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=b.tech_reviewer_id AND platform_role='SUPER_ADMIN' AND revoked_at IS NULL AND granted_at<=b.reviewed_at FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'public_collection_review_required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=b.ops_approver_id AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL AND granted_at<=b.reviewed_at FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'public_collection_review_required' USING ERRCODE='42501'; END IF;
 RETURN marketplace.list_city_commercial_pickup_collection_page(p_pin,p_collection,p_mode,p_search,p_origin,p_cursor,p_limit);
END $$;
REVOKE ALL ON FUNCTION gramsetu_public_collection_runtime.collection_page(uuid,text,text,text,text,text,text,text,integer) FROM PUBLIC,anonymous,authenticated;
GRANT USAGE ON SCHEMA gramsetu_public_collection_runtime TO gs_public_collection_rpc;
GRANT EXECUTE ON FUNCTION gramsetu_public_collection_runtime.collection_page(uuid,text,text,text,text,text,text,text,integer) TO gs_public_collection_rpc;
-- New page RPC is server-only after 0224; old 0155/0203 APIs unchanged.
REVOKE EXECUTE ON FUNCTION marketplace.list_city_commercial_pickup_collection_page(text,text,text,text,text,text,integer) FROM PUBLIC,anonymous,authenticated,gs_public_collection_rpc;
COMMIT;
