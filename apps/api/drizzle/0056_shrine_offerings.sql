-- Offerings at Miếu Qua Môn, kept so admins can see who lit incense, their wish and when.
CREATE TABLE IF NOT EXISTS "shrine_offerings" (
  "id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
  "user_id" text,
  "name" varchar(60) NOT NULL,
  "prayer" varchar(160) DEFAULT '' NOT NULL,
  "fortune" integer NOT NULL,
  "grade" varchar(24) NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "shrine_offerings" ADD CONSTRAINT "shrine_offerings_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "shrine_offerings_created_idx" ON "shrine_offerings" USING btree ("created_at");
