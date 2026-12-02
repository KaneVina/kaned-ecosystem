ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "archived_seconds" integer DEFAULT 0 NOT NULL;
