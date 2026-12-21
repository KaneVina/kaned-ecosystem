-- Two-step verification: school + student code against the roster, then a 5-character Kaned code.
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "student_verified_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "student_record_id" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "kaned_verified_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "kaned_verified_via" varchar(8);--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "invited_by_id" text;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "users" ADD CONSTRAINT "users_invited_by_id_users_id_fk" FOREIGN KEY ("invited_by_id") REFERENCES "users"("id") ON DELETE set null;
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "users" ADD CONSTRAINT "users_student_record_id_students_id_fk" FOREIGN KEY ("student_record_id") REFERENCES "students"("id") ON DELETE set null;
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "users_student_record_idx" ON "users" ("student_record_id") WHERE "student_record_id" IS NOT NULL;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "invite_codes" (
  "id" text PRIMARY KEY NOT NULL,
  "code" varchar(8) NOT NULL,
  "owner_id" text NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "by_admin" boolean DEFAULT false NOT NULL,
  "expires_at" timestamp with time zone NOT NULL,
  "used_at" timestamp with time zone,
  "used_by_id" text REFERENCES "users"("id") ON DELETE set null,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "invite_codes_code_idx" ON "invite_codes" ("code");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "invite_codes_owner_idx" ON "invite_codes" ("owner_id", "created_at");--> statement-breakpoint
-- Accounts from before verification keep using Kaned: step 2 counts as done for them (they can invite others).
UPDATE "users" SET "kaned_verified_at" = now(), "kaned_verified_via" = 'LEGACY' WHERE "kaned_verified_at" IS NULL;--> statement-breakpoint
-- Step 1 is done already where the profile's school and student code match a roster record (one account per record,
-- the oldest account wins).
UPDATE "users" u SET "student_verified_at" = now(), "student_record_id" = m."record_id"
FROM (
  SELECT DISTINCT ON (s."id") s."id" AS "record_id", x."id" AS "user_id"
  FROM "students" s
  JOIN "users" x ON x."university_id" = s."university_id" AND upper(x."student_code") = upper(s."student_code")
  WHERE s."student_code" IS NOT NULL AND s."blacklisted" = false
  ORDER BY s."id", x."created_at"
) m
WHERE u."id" = m."user_id" AND u."student_verified_at" IS NULL;
