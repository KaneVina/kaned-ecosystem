ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "visibility" varchar(10) DEFAULT 'public' NOT NULL;--> statement-breakpoint
ALTER TABLE "decks" ADD COLUMN IF NOT EXISTS "visibility" varchar(10) DEFAULT 'public' NOT NULL;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "content_viewers" (
  "kind" varchar(8) NOT NULL,
  "item_id" text NOT NULL,
  "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "added_by" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY ("kind", "item_id", "user_id")
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "content_viewers_user_idx" ON "content_viewers" ("user_id");
