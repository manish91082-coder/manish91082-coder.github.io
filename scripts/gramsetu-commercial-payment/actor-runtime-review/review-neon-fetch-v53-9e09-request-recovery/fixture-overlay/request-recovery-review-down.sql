-- REVIEW cleanup ONLY, exact disposable empty lane; no production or populated data.
BEGIN;
DO $guard$ BEGIN
 IF current_database()!~'^gramsetu_stock_test_[a-f0-9]{12}$' OR EXISTS(SELECT 1 FROM gramsetu_test_private.profiles) OR gramsetu_actor_private.reviewed_actor_wiring() OR gramsetu_ops_private.reviewed_wiring() OR gramsetu_actor_private.live_core_cutover_enabled() OR EXISTS(SELECT 1 FROM marketplace.city_commercial_live_launch_releases WHERE mode='live') OR EXISTS(SELECT 1 FROM gramsetu_request_read_private.keys) OR EXISTS(SELECT 1 FROM gramsetu_request_read_private.admissions) OR EXISTS(SELECT 1 FROM gramsetu_request_read_private.revocations) THEN RAISE EXCEPTION 'only empty disposable recovery lane may be removed';END IF;
END $guard$;
DROP FUNCTION gramsetu_request_read_runtime.read_scoped(uuid,text,uuid,bigint,text);
DROP FUNCTION gramsetu_request_read_runtime.challenge();
DROP FUNCTION gramsetu_request_read_private.binding();
DROP TABLE gramsetu_request_read_private.revocations;
DROP TABLE gramsetu_request_read_private.admissions;
DROP TABLE gramsetu_request_read_private.keys;
DROP FUNCTION gramsetu_request_read_private.lock_revoke();
DROP FUNCTION gramsetu_request_read_private.profile_current(text);
DROP SCHEMA gramsetu_request_read_runtime RESTRICT;
DROP SCHEMA gramsetu_request_read_private RESTRICT;
DROP ROLE gs_test_pickup_request_read;
COMMIT;
