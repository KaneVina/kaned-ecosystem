-- Classes of a school in a term (SE1903 in SP27), each studying several subjects. Sessions and exams keep
-- their subject, class code and term; these tables record which classes exist and what they study.
-- Only new tables, one relaxed column, and a backfill from what is already saved.
CREATE TABLE IF NOT EXISTS "timetable_classes" (
  "id" text PRIMARY KEY NOT NULL,
  "university_id" text NOT NULL REFERENCES "universities"("id") ON DELETE CASCADE,
  "term_code" varchar(16) NOT NULL,
  "code" varchar(40) NOT NULL,
  "major_id" text REFERENCES "majors"("id") ON DELETE SET NULL,
  "term_no" integer,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "timetable_classes_key_idx" ON "timetable_classes" ("university_id", "term_code", "code");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "timetable_class_subjects" (
  "class_id" text NOT NULL REFERENCES "timetable_classes"("id") ON DELETE CASCADE,
  "subject_id" text NOT NULL REFERENCES "subjects"("id") ON DELETE CASCADE,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY ("class_id", "subject_id")
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "timetable_class_subjects_subject_idx" ON "timetable_class_subjects" ("subject_id");
--> statement-breakpoint
-- A class's exam paste covers several subjects, so an import no longer always belongs to one subject.
ALTER TABLE "timetable_imports" ALTER COLUMN "subject_id" DROP NOT NULL;
--> statement-breakpoint
INSERT INTO "timetable_classes" ("id", "university_id", "term_code", "code")
SELECT gen_random_uuid()::text, d."university_id", d."term_code", d."class_code"
FROM (
  SELECT DISTINCT s."university_id", x."term_code", x."class_code"
  FROM (
    SELECT "subject_id", "term_code", "class_code" FROM "class_sessions"
    UNION
    SELECT "subject_id", "term_code", "class_code" FROM "exam_sessions"
  ) x
  JOIN "subjects" s ON s."id" = x."subject_id"
) d
ON CONFLICT DO NOTHING;
--> statement-breakpoint
INSERT INTO "timetable_class_subjects" ("class_id", "subject_id")
SELECT DISTINCT c."id", x."subject_id"
FROM (
  SELECT "subject_id", "term_code", "class_code" FROM "class_sessions"
  UNION
  SELECT "subject_id", "term_code", "class_code" FROM "exam_sessions"
) x
JOIN "subjects" s ON s."id" = x."subject_id"
JOIN "timetable_classes" c ON c."university_id" = s."university_id" AND c."term_code" = x."term_code" AND c."code" = x."class_code"
ON CONFLICT DO NOTHING;
