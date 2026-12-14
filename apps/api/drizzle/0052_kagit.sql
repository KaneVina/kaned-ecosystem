-- KaGit: setup guides for public GitHub repositories, cached per repository, folder and commit.
CREATE TABLE IF NOT EXISTS "kagit_guides" (
  "key" text PRIMARY KEY NOT NULL,
  "repo" varchar(160) NOT NULL,
  "path" text DEFAULT '' NOT NULL,
  "commit_sha" varchar(40) NOT NULL,
  "data" jsonb NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "kagit_guides_repo_idx" ON "kagit_guides" ("repo", "path", "created_at");
