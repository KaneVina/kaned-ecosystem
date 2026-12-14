-- Biểu quyết cộng đồng (was "Hẹn họp nhóm"): polls and small forms shared by link.
-- Every existing meeting is copied into a vote with one "Chọn thời gian họp" question, keeping its id, slug,
-- participants (ids, names, PINs, browser tokens) and answers, so old /m/<slug> links and saved PINs keep working.
-- The meet_* tables are left untouched.
CREATE TABLE IF NOT EXISTS "votes" (
  "id" text PRIMARY KEY NOT NULL,
  "slug" varchar(16) NOT NULL,
  "owner_id" text NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "community_id" text REFERENCES "task_groups"("id") ON DELETE SET NULL,
  "title" varchar(200) NOT NULL,
  "description" text DEFAULT '' NOT NULL,
  "questions" jsonb NOT NULL,
  "settings" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "status" varchar(8) DEFAULT 'open' NOT NULL,
  "deadline" timestamp with time zone,
  "closed_at" timestamp with time zone,
  "final" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "version" integer DEFAULT 1 NOT NULL,
  "reminded_24h_at" timestamp with time zone,
  "last_remind_at" timestamp with time zone,
  "notified_votes_at" timestamp with time zone,
  "legacy_meet_id" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "votes_slug_idx" ON "votes" ("slug");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "votes_owner_idx" ON "votes" ("owner_id", "updated_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "votes_community_idx" ON "votes" ("community_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "votes_deadline_idx" ON "votes" ("status", "deadline");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "vote_voters" (
  "id" text PRIMARY KEY NOT NULL,
  "vote_id" text NOT NULL REFERENCES "votes"("id") ON DELETE CASCADE,
  "user_id" text REFERENCES "users"("id") ON DELETE SET NULL,
  "token_hash" varchar(64),
  "name" varchar(60) NOT NULL,
  "name_key" varchar(80) NOT NULL,
  "pin_hash" varchar(64),
  "pin_fails" integer DEFAULT 0 NOT NULL,
  "locked_until" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "vote_voters_name_idx" ON "vote_voters" ("vote_id", "name_key");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "vote_voters_token_idx" ON "vote_voters" ("token_hash");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "vote_voters_user_idx" ON "vote_voters" ("user_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "vote_responses" (
  "voter_id" text PRIMARY KEY NOT NULL REFERENCES "vote_voters"("id") ON DELETE CASCADE,
  "vote_id" text NOT NULL REFERENCES "votes"("id") ON DELETE CASCADE,
  "answers" jsonb NOT NULL,
  "changes" integer DEFAULT 0 NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "vote_responses_vote_idx" ON "vote_responses" ("vote_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "vote_claims" (
  "vote_id" text NOT NULL REFERENCES "votes"("id") ON DELETE CASCADE,
  "question_id" varchar(24) NOT NULL,
  "entry_id" varchar(24) NOT NULL,
  "voter_id" text NOT NULL REFERENCES "vote_voters"("id") ON DELETE CASCADE,
  "pin_hash" varchar(64) NOT NULL,
  "pin_fails" integer DEFAULT 0 NOT NULL,
  "locked_until" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "vote_claims_pk" PRIMARY KEY ("vote_id", "question_id", "entry_id")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "vote_activity" (
  "id" text PRIMARY KEY NOT NULL,
  "vote_id" text NOT NULL REFERENCES "votes"("id") ON DELETE CASCADE,
  "kind" varchar(16) NOT NULL,
  "text" varchar(300) NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "vote_activity_vote_idx" ON "vote_activity" ("vote_id", "created_at");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "user_notifications" (
  "id" text PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "kind" varchar(24) NOT NULL,
  "ref_id" text,
  "title" varchar(200) NOT NULL,
  "body" varchar(400) DEFAULT '' NOT NULL,
  "link" varchar(300),
  "read_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "user_notifications_user_idx" ON "user_notifications" ("user_id", "created_at");
--> statement-breakpoint
-- Copy the meetings. FINAL meetings become closed votes with their confirmed time.
INSERT INTO "votes" ("id", "slug", "owner_id", "title", "description", "questions", "settings", "status", "closed_at", "final", "version", "legacy_meet_id", "created_at", "updated_at")
SELECT
  e."id", e."slug", e."owner_id", e."title", e."description",
  jsonb_build_array(jsonb_build_object(
    'id', 'q1', 'type', 'meet', 'title', 'Chọn thời gian họp', 'description', '', 'required', true,
    'allowOther', false, 'maxPick', 0, 'allowNotListed', false,
    'meet', jsonb_build_object('mode', e."mode", 'days', e."days", 'slotMin', e."slot_min", 'durationMin', e."duration_min",
      'blocked', e."blocked", 'blockedLabel', e."blocked_label", 'location', e."location")
  )),
  '{"pinned":false,"votersAddOptions":false,"hideResultsUntilVoted":false,"anonymous":false,"allowChange":true,"showResults":true}'::jsonb,
  CASE WHEN e."status" = 'FINAL' THEN 'closed' ELSE 'open' END,
  CASE WHEN e."status" = 'FINAL' THEN e."updated_at" ELSE NULL END,
  CASE WHEN e."final" IS NOT NULL THEN jsonb_build_object('q1', e."final" || jsonb_build_object('by', '')) ELSE '{}'::jsonb END,
  e."version", e."id", e."created_at", e."updated_at"
FROM "meet_events" e
ON CONFLICT ("id") DO NOTHING;
--> statement-breakpoint
INSERT INTO "vote_voters" ("id", "vote_id", "user_id", "token_hash", "name", "name_key", "pin_hash", "created_at", "updated_at")
SELECT p."id", p."event_id", p."user_id", p."token_hash", p."name", p."name_key", p."pin_hash", p."created_at", p."updated_at"
FROM "meet_participants" p
WHERE EXISTS (SELECT 1 FROM "votes" v WHERE v."id" = p."event_id")
ON CONFLICT ("id") DO NOTHING;
--> statement-breakpoint
INSERT INTO "vote_responses" ("voter_id", "vote_id", "answers", "created_at", "updated_at")
SELECT p."id", p."event_id",
  jsonb_build_object('q1', jsonb_build_object('free', p."free", 'maybe', '{}'::jsonb, 'busy', p."busy", 'busyNote', p."busy_note")),
  COALESCE(p."saved_at", p."created_at"), COALESCE(p."saved_at", p."updated_at")
FROM "meet_participants" p
WHERE (p."saved_at" IS NOT NULL OR p."free" <> '{}'::jsonb OR p."busy" <> '{}'::jsonb)
  AND EXISTS (SELECT 1 FROM "vote_voters" v WHERE v."id" = p."id")
ON CONFLICT ("voter_id") DO NOTHING;
