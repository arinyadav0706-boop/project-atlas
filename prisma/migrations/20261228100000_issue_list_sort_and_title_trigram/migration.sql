-- ADR-0102 (PERF-27): index the cross-project Issues list's default order and
-- its substring title search.

-- The default order, `updatedAt DESC, id` (22_saved_views BR-15).
CREATE INDEX "issues_updatedAt_id_idx" ON "issues"("updatedAt" DESC, "id");

-- `ILIKE '%…%'` on title needs trigrams. pg_trgm ships with Postgres
-- (contrib) and is available on Supabase.
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- A host may already have pg_trgm in another schema (Supabase keeps
-- extensions in `extensions`), which may not be on this session's
-- search_path, so name the operator class's schema explicitly.
DO $$
DECLARE
  opclass_schema text;
BEGIN
  SELECT n.nspname INTO opclass_schema
  FROM pg_opclass c
  JOIN pg_namespace n ON n.oid = c.opcnamespace
  JOIN pg_am am ON am.oid = c.opcmethod
  WHERE c.opcname = 'gin_trgm_ops' AND am.amname = 'gin'
  LIMIT 1;
  IF opclass_schema IS NULL THEN
    RAISE EXCEPTION 'pg_trgm operator class gin_trgm_ops not found';
  END IF;
  EXECUTE format(
    'CREATE INDEX "issues_title_idx" ON "issues" USING GIN ("title" %I.gin_trgm_ops)',
    opclass_schema
  );
END
$$;
