-- Exams are set per subject for every class (class_code '*'), and exam rooms go by list, not by class:
-- each learner keeps the room they were given. A new table only.
CREATE TABLE IF NOT EXISTS "user_exam_rooms" (
  "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "exam_id" text NOT NULL REFERENCES "exam_sessions"("id") ON DELETE CASCADE,
  "room" varchar(20) NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY ("user_id", "exam_id")
);
