-- A student code (MSSV) belongs to one record only, whatever the school. Kept per school if codes already repeat.
DO $$ BEGIN
  CREATE UNIQUE INDEX IF NOT EXISTS "students_code_idx" ON "students" ("student_code") WHERE "student_code" IS NOT NULL;
  DROP INDEX IF EXISTS "students_school_code_idx";
EXCEPTION WHEN unique_violation THEN
  RAISE NOTICE 'students: some codes repeat across schools; the per-school index stays';
END $$;
