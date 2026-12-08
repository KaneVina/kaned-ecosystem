-- Staff can put a learner in a class for all its subjects (subject_ids null) or only some of them.
-- Two nullable columns on an existing table; rows already there keep meaning "all subjects".
ALTER TABLE "user_classes" ADD COLUMN IF NOT EXISTS "subject_ids" text[];
--> statement-breakpoint
ALTER TABLE "user_classes" ADD COLUMN IF NOT EXISTS "assigned_by" text REFERENCES "users"("id") ON DELETE SET NULL;
