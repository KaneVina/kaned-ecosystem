ALTER TABLE "activity_sessions" ADD COLUMN IF NOT EXISTS "place" varchar(120);
--> statement-breakpoint
ALTER TABLE "activity_sessions" ADD COLUMN IF NOT EXISTS "place_precise" boolean DEFAULT false NOT NULL;
