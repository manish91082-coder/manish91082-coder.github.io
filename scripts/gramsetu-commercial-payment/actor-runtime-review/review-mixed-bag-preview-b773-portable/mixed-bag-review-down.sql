BEGIN;
DO $$ BEGIN IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN RAISE EXCEPTION 'mixed_review_disposable_only' USING ERRCODE='42501'; END IF; END $$;
DROP FUNCTION gs_mixed_bag_review.read_quote(uuid,uuid,integer,uuid,uuid,uuid,integer) RESTRICT;
DROP SCHEMA gs_mixed_bag_review RESTRICT;
COMMIT;
