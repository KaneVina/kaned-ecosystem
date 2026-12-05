CREATE TABLE IF NOT EXISTS "notice_stars" (
  "notice_id" text NOT NULL REFERENCES "notices"("id") ON DELETE CASCADE,
  "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "notice_stars_pk" PRIMARY KEY ("notice_id", "user_id")
);
