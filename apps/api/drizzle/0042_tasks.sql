-- Tasks of study groups. Only new tables; the five built-in types are added once.
CREATE TABLE IF NOT EXISTS "task_types" (
  "letter" varchar(1) PRIMARY KEY NOT NULL,
  "name" text NOT NULL,
  "builtin" boolean DEFAULT false NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
INSERT INTO "task_types" ("letter", "name", "builtin") VALUES
  ('T', 'Thuyết trình', true), ('P', 'Phản biện', true), ('B', 'Bài tập', true), ('H', 'Họp hội', true), ('K', 'Kiểm tra', true)
ON CONFLICT ("letter") DO NOTHING;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "task_counters" (
  "letter" varchar(1) PRIMARY KEY NOT NULL,
  "last" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "task_groups" (
  "id" text PRIMARY KEY NOT NULL,
  "name" text NOT NULL,
  "description" text,
  "created_by" text REFERENCES "users"("id") ON DELETE SET NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "task_group_members" (
  "group_id" text NOT NULL REFERENCES "task_groups"("id") ON DELETE CASCADE,
  "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "role" varchar(10) DEFAULT 'MEMBER' NOT NULL,
  "added_at" timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY ("group_id", "user_id")
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "task_group_members_user_idx" ON "task_group_members" ("user_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "tasks" (
  "id" text PRIMARY KEY NOT NULL,
  "code" varchar(16) NOT NULL UNIQUE,
  "type_letter" varchar(1) NOT NULL REFERENCES "task_types"("letter"),
  "group_id" text NOT NULL REFERENCES "task_groups"("id") ON DELETE CASCADE,
  "content" text NOT NULL,
  "details" text,
  "event_at" timestamp with time zone,
  "deadline_at" timestamp with time zone,
  "status" varchar(12) DEFAULT 'NOT_STARTED' NOT NULL,
  "link" text,
  "created_by" text REFERENCES "users"("id") ON DELETE SET NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tasks_group_idx" ON "tasks" ("group_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "task_assignees" (
  "task_id" text NOT NULL REFERENCES "tasks"("id") ON DELETE CASCADE,
  "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "added_at" timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY ("task_id", "user_id")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "task_work" (
  "id" text PRIMARY KEY NOT NULL,
  "task_id" text NOT NULL REFERENCES "tasks"("id") ON DELETE CASCADE,
  "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "parent_id" text REFERENCES "task_work"("id") ON DELETE CASCADE,
  "title" text NOT NULL,
  "done" boolean DEFAULT false NOT NULL,
  "position" integer DEFAULT 0 NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "task_work_task_idx" ON "task_work" ("task_id");
