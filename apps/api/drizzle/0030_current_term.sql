ALTER TABLE "universities" ADD COLUMN IF NOT EXISTS "current_term_id" text REFERENCES "academic_terms"("id") ON DELETE set null;
--> statement-breakpoint
ALTER TABLE "universities" ADD COLUMN IF NOT EXISTS "current_term_pinned_on" date;
