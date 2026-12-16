-- Offices (phòng ban) get an English name, and the Vietnamese name becomes optional like every other field.
-- Nothing is dropped: existing names stay as they are.
ALTER TABLE "departments" ADD COLUMN IF NOT EXISTS "name_en" varchar(160);
--> statement-breakpoint
ALTER TABLE "departments" ALTER COLUMN "name" DROP NOT NULL;
