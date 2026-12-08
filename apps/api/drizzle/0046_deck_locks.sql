ALTER TABLE "decks" ADD COLUMN IF NOT EXISTS "lock_cert_subject_ids" text[] NOT NULL DEFAULT '{}';
--> statement-breakpoint
ALTER TABLE "decks" ADD COLUMN IF NOT EXISTS "lock_key" boolean NOT NULL DEFAULT false;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "deck_keys" (
  "deck_id" text PRIMARY KEY NOT NULL REFERENCES "decks"("id") ON DELETE CASCADE,
  "key" varchar(6) NOT NULL,
  "expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "deck_unlocks" (
  "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "deck_id" text NOT NULL REFERENCES "decks"("id") ON DELETE CASCADE,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "deck_unlocks_pk" PRIMARY KEY ("user_id", "deck_id")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "deck_key_tries" (
  "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "deck_id" text NOT NULL REFERENCES "decks"("id") ON DELETE CASCADE,
  "misses" integer NOT NULL DEFAULT 0,
  "since" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "deck_key_tries_pk" PRIMARY KEY ("user_id", "deck_id")
);
