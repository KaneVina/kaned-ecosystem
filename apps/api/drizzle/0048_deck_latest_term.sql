-- Newest exam term tagged in a deck ("FA26"). Derived from the content on every save; existing decks
-- are filled in by the API on start (decks.service backfillLatestTerms), since the tags are parsed in code.
ALTER TABLE "decks" ADD COLUMN IF NOT EXISTS "latest_term" varchar(8);
