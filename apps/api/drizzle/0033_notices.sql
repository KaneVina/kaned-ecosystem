CREATE TABLE IF NOT EXISTS "notices" (
  "id" text PRIMARY KEY NOT NULL,
  "title" varchar(160) NOT NULL,
  "body" text NOT NULL,
  "link" text,
  "deadline" timestamp with time zone NOT NULL,
  "kind" varchar(16) NOT NULL,
  "pinned" boolean DEFAULT false NOT NULL,
  "university_id" text REFERENCES "universities"("id") ON DELETE cascade,
  "author_id" text REFERENCES "users"("id") ON DELETE set null,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "notices_deadline_idx" ON "notices" ("deadline");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "notice_reads" (
  "notice_id" text NOT NULL REFERENCES "notices"("id") ON DELETE cascade,
  "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "read_at" timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY ("notice_id","user_id")
);
