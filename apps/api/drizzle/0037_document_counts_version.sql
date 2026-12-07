ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "file_count" integer;
--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "version" varchar(16);
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "documents" ADD CONSTRAINT "documents_one_count_chk" CHECK ("pages" IS NULL OR "file_count" IS NULL);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
