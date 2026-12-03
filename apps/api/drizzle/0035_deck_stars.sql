CREATE TABLE IF NOT EXISTS "deck_stars" (
  "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "deck_id" text NOT NULL REFERENCES "decks"("id") ON DELETE CASCADE,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "deck_stars_pk" PRIMARY KEY ("user_id", "deck_id")
);
