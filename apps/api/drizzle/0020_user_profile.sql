-- Student profile: optional contact details next to the student number.
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "secondary_email" varchar(190);
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "birth_date" varchar(10);
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "gender" varchar(8);
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "phone" varchar(24);
