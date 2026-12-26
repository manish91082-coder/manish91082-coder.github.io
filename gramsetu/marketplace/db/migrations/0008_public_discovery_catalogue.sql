-- GramSetu marketplace migration 0008
-- Public-safe projection of imported discovery references.
-- Development-first migration. It MUST NOT turn a seed reference into a seller listing,
-- approved SKU, price, stock, serviceable offer, or orderable product.

BEGIN;

CREATE OR REPLACE VIEW marketplace.public_discovery_catalogue
WITH (security_barrier = true)
AS
SELECT
  f.seed_record_id AS source_record_id,
  f.family_name,
  f.category_code,
  f.category_group,
  f.district_reference,
  f.record_class,
  i.source_version AS seed_source_version,
  NULLIF(r.raw_record ->> 'name', '') AS source_name,
  NULLIF(r.raw_record ->> 'name_hi', '') AS source_name_hi,
  NULLIF(r.raw_record ->> 'category', '') AS source_category_label,
  NULLIF(r.raw_record ->> 'kind', '') AS source_kind,
  NULLIF(r.raw_record ->> 'description', '') AS source_description,
  NULLIF(r.raw_record ->> 'description_hi', '') AS source_description_hi,
  COALESCE(NULLIF(r.raw_record ->> 'description_status', ''), 'RESEARCH_PENDING') AS description_status,
  CASE
    WHEN r.raw_record #>> '{image_evidence,match_status}' = 'AI_GENERATED_PRODUCT_CONCEPT'
      THEN 'AI_CONCEPT_ONLY_NOT_A_SELLER_PHOTO'
    WHEN r.raw_record #>> '{image_evidence,match_status}' = 'RECONCILIATION_REQUIRED'
      THEN 'IMAGE_SOURCE_RECONCILIATION_REQUIRED'
    ELSE 'NO_APPROVED_SELLER_PHOTO'
  END AS media_review_state,
  'NOT_VERIFIED'::text AS seller_verification_state,
  'DISCOVERY_ONLY'::text AS product_state,
  'NOT_PUBLISHED'::text AS listing_state,
  'NO_AUTHORISED_OFFER'::text AS price_state,
  'NOT_RECORDED'::text AS inventory_state,
  'NOT_ORDERABLE'::text AS orderability_state
FROM marketplace.catalogue_families AS f
JOIN marketplace.catalogue_seed_records AS r
  ON r.seed_import_id = f.seed_import_id
 AND r.source_record_id = f.seed_record_id
JOIN marketplace.catalogue_seed_imports AS i
  ON i.id = f.seed_import_id
WHERE f.family_status = 'DISCOVERY_ONLY'
  AND f.category_code <> 'services'
  AND r.raw_record ->> 'seller_verified' = 'false';

REVOKE ALL PRIVILEGES ON TABLE marketplace.public_discovery_catalogue
  FROM PUBLIC, anonymous, authenticated;
GRANT SELECT ON TABLE marketplace.public_discovery_catalogue
  TO anonymous, authenticated;

COMMENT ON VIEW marketplace.public_discovery_catalogue IS
  'Public-safe discovery references only. No seller identity, raw evidence URLs, private intake data, exact SKU, authorised price, inventory, serviceability, or orderable offer. Every row is explicitly NOT_VERIFIED / DISCOVERY_ONLY / NOT_ORDERABLE.';

COMMENT ON COLUMN marketplace.public_discovery_catalogue.source_record_id IS
  'Source catalogue reference ID, not an issued SKU.';
COMMENT ON COLUMN marketplace.public_discovery_catalogue.media_review_state IS
  'Media status label only. This view does not publish image URLs or approve commercial photo rights.';
COMMENT ON COLUMN marketplace.public_discovery_catalogue.orderability_state IS
  'Always NOT_ORDERABLE for discovery seed references.';

-- The migration runner records version/description/repository_path/git_blob_sha
-- in marketplace.schema_migrations after applying this file. Its git_blob_sha is
-- supplied from the committed file object, so it is not self-referential.

COMMIT;
