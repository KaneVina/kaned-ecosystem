-- Email verification: six-digit codes (hashed) and when an address was proven.
CREATE TABLE IF NOT EXISTS "email_otps" (
  "id" text PRIMARY KEY NOT NULL,
  "email" varchar(190) NOT NULL,
  "purpose" varchar(16) NOT NULL,
  "code_hash" text NOT NULL,
  "attempts" integer DEFAULT 0 NOT NULL,
  "expires_at" timestamp with time zone NOT NULL,
  "used_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "email_otps_email_idx" ON "email_otps" ("email", "purpose");
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "email_verified_at" timestamp with time zone;
--> statement-breakpoint
-- Accounts made before codes existed keep working.
UPDATE "users" SET "email_verified_at" = COALESCE("created_at", now()) WHERE "email_verified_at" IS NULL;
