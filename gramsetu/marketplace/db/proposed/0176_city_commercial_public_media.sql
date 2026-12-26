-- Separately approved PUBLIC derivatives only. No public access to source/private evidence.
BEGIN;
CREATE TABLE marketplace.city_commercial_public_media (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 offer_scope_id uuid NOT NULL REFERENCES marketplace.city_commercial_offer_scopes(id),
 source_media_id uuid NOT NULL REFERENCES marketplace.product_media(id),
 revision bigint NOT NULL CHECK(revision>0),
 mode text NOT NULL CHECK(mode IN('test','live')),
 public_object_key text NOT NULL UNIQUE CHECK(public_object_key~'^commercial-public/[a-f0-9-]{36}/[a-f0-9]{64}[.](webp|png|jpg)$'),
 content_sha256 text NOT NULL CHECK(content_sha256~'^[a-f0-9]{64}$'),
 mime_type text NOT NULL CHECK(mime_type IN('image/webp','image/png','image/jpeg')),
 byte_count integer NOT NULL CHECK(byte_count BETWEEN 1 AND 2000000),
 width integer NOT NULL CHECK(width=800),
 height integer NOT NULL CHECK(height=600),
 review_evidence_sha256 text NOT NULL CHECK(review_evidence_sha256~'^[a-f0-9]{64}$'),
 verified_by uuid NOT NULL REFERENCES neon_auth."user"(id),
 approved_by uuid NOT NULL REFERENCES neon_auth."user"(id),
 approved_at timestamptz NOT NULL CHECK(isfinite(approved_at)),
 expires_at timestamptz NOT NULL CHECK(isfinite(expires_at) AND expires_at>approved_at),
 revoked_at timestamptz,
 CHECK(verified_by<>approved_by),UNIQUE(offer_scope_id,revision,source_media_id),
 CHECK(public_object_key='commercial-public/'||id::text||'/'||content_sha256||CASE mime_type WHEN 'image/webp' THEN '.webp' WHEN 'image/png' THEN '.png' ELSE '.jpg' END)
);
ALTER TABLE marketplace.city_commercial_public_media ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_commercial_public_media FORCE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.city_commercial_public_media FROM PUBLIC,anonymous,authenticated;
CREATE FUNCTION marketplace.guard_city_commercial_public_media_history() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF TG_OP<>'UPDATE' OR OLD.revoked_at IS NOT NULL OR NEW.revoked_at IS NULL OR (to_jsonb(OLD)-'revoked_at') IS DISTINCT FROM (to_jsonb(NEW)-'revoked_at') THEN RAISE EXCEPTION 'commercial_public_media_history_immutable' USING ERRCODE='55000'; END IF;RETURN NEW;
END $$;
CREATE TRIGGER commercial_public_media_history BEFORE UPDATE OR DELETE ON marketplace.city_commercial_public_media FOR EACH ROW EXECUTE FUNCTION marketplace.guard_city_commercial_public_media_history();
CREATE TRIGGER commercial_public_media_no_truncate BEFORE TRUNCATE ON marketplace.city_commercial_public_media FOR EACH STATEMENT EXECUTE FUNCTION marketplace.guard_city_commercial_public_media_history();
REVOKE ALL ON FUNCTION marketplace.guard_city_commercial_public_media_history() FROM PUBLIC,anonymous,authenticated;
CREATE FUNCTION marketplace.city_commercial_public_media_current(p_id uuid,p_mode text) RETURNS boolean
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE v marketplace.city_commercial_public_media;
BEGIN
 SELECT * INTO v FROM marketplace.city_commercial_public_media WHERE id=p_id AND mode=p_mode AND revoked_at IS NULL AND approved_at<=clock_timestamp() AND expires_at>clock_timestamp() FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM 1 FROM marketplace.city_commercial_offer_scopes s
 JOIN marketplace.seller_listings l ON l.id=s.listing_id
 JOIN marketplace.product_media m ON m.id=v.source_media_id AND m.product_sku_id=l.product_sku_id AND m.organisation_id=l.organisation_id
 JOIN marketplace.platform_roles r ON r.user_id=v.verified_by AND r.platform_role='VERIFIER' AND r.revoked_at IS NULL
 JOIN marketplace.platform_roles op ON op.user_id=v.approved_by AND op.platform_role='OPERATIONS_ADMIN' AND op.revoked_at IS NULL
 JOIN marketplace.platform_roles source_r ON source_r.user_id=m.reviewed_by AND source_r.platform_role='VERIFIER' AND source_r.revoked_at IS NULL
 WHERE s.id=v.offer_scope_id AND s.revision=v.revision AND s.mode=v.mode
 AND m.media_status='APPROVED_FOR_LISTING' AND m.rights_status='CLEARED' AND m.product_match_status='VERIFIED' AND m.visual_status='APPROVED'
 AND nullif(btrim(m.rights_basis),'') IS NOT NULL
 AND NOT EXISTS(SELECT 1 FROM marketplace.organisation_members member WHERE member.organisation_id=l.organisation_id AND member.user_id IN(v.verified_by,v.approved_by) AND member.membership_status='ACTIVE')
 FOR SHARE OF s,l,m,r,op,source_r;
 IF NOT FOUND THEN RETURN false; END IF;
 RETURN marketplace.city_commercial_offer_scope_is_current(v.offer_scope_id,true);
END $$;
REVOKE ALL ON FUNCTION marketplace.city_commercial_public_media_current(uuid,text) FROM PUBLIC,anonymous,authenticated;
CREATE FUNCTION marketplace.list_city_commercial_offer_media(p_scope_ids uuid[],p_mode text) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE v marketplace.city_commercial_public_media; output jsonb:='[]'::jsonb;
BEGIN
 IF p_mode NOT IN ('test','live') OR p_mode IS NULL OR coalesce(cardinality(p_scope_ids),0) NOT BETWEEN 1 AND 20 OR array_position(p_scope_ids,NULL) IS NOT NULL THEN RAISE EXCEPTION 'commercial_public_media_scope_invalid' USING ERRCODE='22023'; END IF;
 FOR v IN SELECT m.* FROM marketplace.city_commercial_public_media m WHERE m.offer_scope_id=ANY(p_scope_ids) AND m.mode=p_mode ORDER BY m.offer_scope_id,m.id LOOP
  IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(output) x WHERE x->>'scope_id'=v.offer_scope_id::text) AND marketplace.city_commercial_public_media_current(v.id,p_mode) THEN
   output:=output||jsonb_build_array(jsonb_build_object('scope_id',v.offer_scope_id,'asset_id',v.id,'sha256',v.content_sha256,'width',v.width,'height',v.height,'mime_type',v.mime_type));
  END IF;
 END LOOP;
 RETURN output;
END $$;
REVOKE ALL ON FUNCTION marketplace.list_city_commercial_offer_media(uuid[],text) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.list_city_commercial_offer_media(uuid[],text) TO anonymous,authenticated;
CREATE ROLE gramsetu_commercial_public_media_runtime NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE SCHEMA gramsetu_public_media_runtime;
REVOKE ALL ON SCHEMA gramsetu_public_media_runtime FROM PUBLIC;
GRANT USAGE ON SCHEMA gramsetu_public_media_runtime TO gramsetu_commercial_public_media_runtime;
CREATE FUNCTION gramsetu_public_media_runtime.authorize_asset(p_asset_id uuid,p_mode text) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE v marketplace.city_commercial_public_media;
BEGIN
 IF NOT marketplace.city_commercial_public_media_current(p_asset_id,p_mode) THEN RETURN NULL; END IF;
 SELECT * INTO v FROM marketplace.city_commercial_public_media WHERE id=p_asset_id;
 RETURN jsonb_build_object('assetId',v.id,'logicalKey',v.public_object_key,'sha256',v.content_sha256,'mimeType',v.mime_type,'byteCount',v.byte_count,'width',v.width,'height',v.height);
END $$;
REVOKE ALL ON FUNCTION gramsetu_public_media_runtime.authorize_asset(uuid,text) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION gramsetu_public_media_runtime.authorize_asset(uuid,text) TO gramsetu_commercial_public_media_runtime;
ALTER TABLE gramsetu_runtime_security.budgets DROP CONSTRAINT budgets_scope_check;
ALTER TABLE gramsetu_runtime_security.budgets ADD CONSTRAINT budgets_scope_check CHECK(scope IN('buyer_auth','buyer_payment','webhook_ingress','webhook_verified','auth_signin_global','auth_signin_subject','auth_otp_global','auth_otp_subject','auth_session_global','auth_logout_global','public_media_global'));
CREATE OR REPLACE FUNCTION gramsetu_runtime_security.consume(p_scope text,p_subject_hash text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE b gramsetu_runtime_security.budgets; w timestamptz:=date_trunc('minute',clock_timestamp(),'UTC'); n integer;
BEGIN
 IF p_scope IS NULL OR p_subject_hash IS NULL OR
  (p_scope IN ('buyer_auth','webhook_ingress','auth_signin_global','auth_otp_global','auth_session_global','auth_logout_global','public_media_global') AND p_subject_hash<>'shared') OR
  (p_scope IN ('buyer_payment','webhook_verified','auth_signin_subject','auth_otp_subject') AND p_subject_hash!~'^[0-9a-f]{64}$')
 THEN RETURN false; END IF;
 SELECT * INTO b FROM gramsetu_runtime_security.budgets WHERE scope=p_scope FOR SHARE;
 IF NOT FOUND OR NOT b.enabled THEN RETURN false; END IF;
 INSERT INTO gramsetu_runtime_security.windows(scope,subject_hash,window_start,used) VALUES(p_scope,p_subject_hash,w,1)
 ON CONFLICT(scope,subject_hash,window_start) DO UPDATE SET used=gramsetu_runtime_security.windows.used+1
 WHERE gramsetu_runtime_security.windows.used<b.requests_per_minute
 RETURNING used INTO n;
 RETURN n IS NOT NULL AND n<=b.requests_per_minute;
END $$;
COMMIT;
