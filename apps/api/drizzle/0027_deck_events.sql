CREATE TABLE IF NOT EXISTS "deck_events" (
  "id" bigserial PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "deck_id" text NOT NULL REFERENCES "decks"("id") ON DELETE cascade,
  "kind" varchar(16) NOT NULL,
  "detail" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "deck_events_deck_at_idx" ON "deck_events" ("deck_id","at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "deck_events_user_at_idx" ON "deck_events" ("user_id","at");
