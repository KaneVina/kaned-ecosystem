-- "Nhắc lịch mỗi ngày": the devices that take notifications, and when each account wants its day.
CREATE TABLE IF NOT EXISTS "push_devices" (
  "id" text PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "endpoint" text NOT NULL UNIQUE,
  "p256dh" varchar(100) NOT NULL,
  "auth" varchar(40) NOT NULL,
  "label" varchar(60) NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "push_devices_user_idx" ON "push_devices" ("user_id");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "reminder_prefs" (
  "user_id" text PRIMARY KEY NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "mode" varchar(8) DEFAULT 'lead' NOT NULL,
  "lead" integer DEFAULT 20 NOT NULL,
  "time" integer DEFAULT 360 NOT NULL,
  "kinds" text[] DEFAULT '{class,exam,task}' NOT NULL,
  "last_day" date,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
