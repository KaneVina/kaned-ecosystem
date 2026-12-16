-- Quê quán (optional) on the student roster.
ALTER TABLE "students" ADD COLUMN IF NOT EXISTS "hometown" varchar(160);
