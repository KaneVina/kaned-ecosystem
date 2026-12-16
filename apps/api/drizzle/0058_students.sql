-- Hồ sơ sinh viên kept by admins: name, code, school, contact, birth date, gender, latest study status and term,
-- notes, and a blacklist with its reason. A new table; nothing else changes.
CREATE TABLE IF NOT EXISTS "students" (
  "id" text PRIMARY KEY NOT NULL,
  "full_name" text NOT NULL,
  "student_code" varchar(32),
  "university_id" text,
  "email" varchar(160),
  "phone" varchar(32),
  "gender" varchar(8),
  "birth_date" varchar(10),
  "study_status" varchar(12),
  "term" smallint,
  "note" text,
  "blacklisted" boolean DEFAULT false NOT NULL,
  "blacklist_reason" text,
  "blacklisted_at" timestamp with time zone,
  "blacklisted_by" text,
  "search" text DEFAULT '' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "students" ADD CONSTRAINT "students_university_id_universities_id_fk" FOREIGN KEY ("university_id") REFERENCES "public"."universities"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "students" ADD CONSTRAINT "students_blacklisted_by_users_id_fk" FOREIGN KEY ("blacklisted_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "students_name_idx" ON "students" USING btree ("full_name");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "students_blacklisted_idx" ON "students" USING btree ("blacklisted");
--> statement-breakpoint
-- One record per student code at a school (codes without a school are unique among themselves).
CREATE UNIQUE INDEX IF NOT EXISTS "students_school_code_idx" ON "students" (coalesce("university_id", ''), "student_code") WHERE "student_code" IS NOT NULL;
