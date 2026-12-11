CREATE TABLE marketplace.schema_migrations (
  version text PRIMARY KEY,
  description text NOT NULL,
  repository_path text NOT NULL,
  git_blob_sha text NOT NULL,
  applied_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE marketplace.schema_migrations ENABLE ROW LEVEL SECURITY;
INSERT INTO marketplace.schema_migrations(version,description,repository_path,git_blob_sha)
VALUES
('0001','Marketplace core data model, RLS and member access policies','gramsetu/marketplace/db/migrations/0001_marketplace_core.sql','f0a87beadb6441fc23e602a3daa4168ab69f7c8f'),
('0002','Strict public listing release gates and operational indexes','gramsetu/marketplace/db/migrations/0002_public_listing_release_gates.sql','ebc5754e13c7206a71e1adfe5b05aa4f4bb0b762');
