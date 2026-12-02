CREATE TABLE IF NOT EXISTS "eye_breaks" (
  "id" bigserial PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "kind" varchar(12) NOT NULL,
  "at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "eye_breaks_user_at_idx" ON "eye_breaks" ("user_id","at");
