-- Timetable: class sessions and exam sittings per subject and class, pasted from FLM/FAP by admins.
-- Only new tables; nothing existing is changed.
CREATE TABLE IF NOT EXISTS "timetable_settings" (
  "university_id" text PRIMARY KEY NOT NULL REFERENCES "universities"("id") ON DELETE CASCADE,
  "data" jsonb NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "lecturer_links" (
  "university_id" text NOT NULL REFERENCES "universities"("id") ON DELETE CASCADE,
  "code" varchar(32) NOT NULL,
  "url" text NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY ("university_id", "code")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "class_sessions" (
  "id" text PRIMARY KEY NOT NULL,
  "subject_id" text NOT NULL REFERENCES "subjects"("id") ON DELETE CASCADE,
  "class_code" varchar(40) NOT NULL,
  "term_code" varchar(16) NOT NULL,
  "date" date NOT NULL,
  "start_min" integer NOT NULL,
  "end_min" integer NOT NULL,
  "room" varchar(32),
  "lecturer_code" varchar(32),
  "link" text,
  "note" text,
  "import_id" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "class_sessions_key_idx" ON "class_sessions" ("subject_id", "class_code", "date", "start_min");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "class_sessions_class_date_idx" ON "class_sessions" ("class_code", "date");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "exam_sessions" (
  "id" text PRIMARY KEY NOT NULL,
  "subject_id" text NOT NULL REFERENCES "subjects"("id") ON DELETE CASCADE,
  "class_code" varchar(40) NOT NULL,
  "term_code" varchar(16) NOT NULL,
  "date" date NOT NULL,
  "start_min" integer NOT NULL,
  "end_min" integer NOT NULL,
  "room" varchar(32),
  "form" varchar(40) DEFAULT '' NOT NULL,
  "exam_type" varchar(20) DEFAULT '' NOT NULL,
  "grade_date" date,
  "attendance_note" text,
  "note" text,
  "import_id" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "exam_sessions_key_idx" ON "exam_sessions" ("subject_id", "class_code", "date", "start_min", "form", "exam_type");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "exam_sessions_class_date_idx" ON "exam_sessions" ("class_code", "date");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "timetable_imports" (
  "id" text PRIMARY KEY NOT NULL,
  "kind" varchar(10) NOT NULL,
  "subject_id" text NOT NULL REFERENCES "subjects"("id") ON DELETE CASCADE,
  "actor_id" text REFERENCES "users"("id") ON DELETE SET NULL,
  "added" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "previous" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "undone_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "user_classes" (
  "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "class_code" varchar(40) NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY ("user_id", "class_code")
);
