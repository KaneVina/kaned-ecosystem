-- Files a document used before "Thay tệp": kept until an admin deletes them for good.
CREATE TABLE IF NOT EXISTS "document_file_versions" (
  "id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
  "document_id" text NOT NULL REFERENCES "documents"("id") ON DELETE CASCADE,
  "format" "file_format" NOT NULL,
  "file_url" text NOT NULL,
  "file_public_id" text,
  "bytes" integer,
  "pages" integer,
  "replaced_at" timestamp with time zone DEFAULT now() NOT NULL,
  "replaced_by" text REFERENCES "users"("id") ON DELETE SET NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "document_file_versions_doc_idx" ON "document_file_versions" ("document_id", "replaced_at");
