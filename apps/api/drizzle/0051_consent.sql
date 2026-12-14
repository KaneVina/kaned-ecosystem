-- Onboarding consent: only the accepted version and when, plus whether the welcome step was seen.
-- Existing accounts are treated as having accepted the current version; only new accounts see /onboarding.
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "consent_version" varchar(16);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "consent_accepted_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "welcome_seen_at" timestamp with time zone;
--> statement-breakpoint
UPDATE "users" SET "consent_version" = '2026-12', "consent_accepted_at" = COALESCE("consent_accepted_at", "created_at"), "welcome_seen_at" = COALESCE("welcome_seen_at", "created_at")
WHERE "consent_version" IS NULL;
