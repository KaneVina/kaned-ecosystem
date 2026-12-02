CREATE TABLE IF NOT EXISTS "certificates" (
  "id" text PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "deck_id" text REFERENCES "decks"("id") ON DELETE set null,
  "kind" varchar(16) NOT NULL,
  "code" varchar(24) NOT NULL,
  "holder_name" text NOT NULL,
  "subject_code" varchar(32) NOT NULL,
  "subject_name" text NOT NULL,
  "deck_title" text NOT NULL,
  "question_count" integer NOT NULL,
  "chapter_count" integer NOT NULL,
  "issued_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "certificates_code_idx" ON "certificates" ("code");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "certificates_user_deck_kind_idx" ON "certificates" ("user_id","deck_id","kind");
