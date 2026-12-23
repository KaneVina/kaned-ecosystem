-- "Video thành lời thoại": finished transcripts (text only), deleted for good one day after they are made.
CREATE TABLE IF NOT EXISTS "transcripts" (
  "id" text PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "title" varchar(160) NOT NULL,
  "seconds" real NOT NULL,
  "lang" varchar(8) NOT NULL,
  "lines" jsonb NOT NULL,
  "translated" boolean DEFAULT false NOT NULL,
  "expires_at" timestamp with time zone NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "transcripts_user_idx" ON "transcripts" ("user_id", "created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "transcripts_expires_idx" ON "transcripts" ("expires_at");
