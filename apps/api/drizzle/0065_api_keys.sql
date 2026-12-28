-- Kaned API (a tool): read-only keys for other sites and apps, and the log of their calls.
CREATE TABLE IF NOT EXISTS "api_keys" (
  "id" text PRIMARY KEY NOT NULL,
  "owner_id" text NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "name" varchar(80) NOT NULL,
  "client_id" varchar(40) NOT NULL CONSTRAINT "api_keys_client_id_unique" UNIQUE,
  "secret_hash" varchar(64) NOT NULL CONSTRAINT "api_keys_secret_hash_unique" UNIQUE,
  "secret_last4" varchar(4) NOT NULL,
  "datasets" jsonb NOT NULL,
  "university_ids" text[] DEFAULT '{}'::text[] NOT NULL,
  "allowed_ips" text[] DEFAULT '{}'::text[] NOT NULL,
  "expires_at" timestamp with time zone,
  "revoked_at" timestamp with time zone,
  "revoked_by" text REFERENCES "users"("id") ON DELETE set null,
  "rotated_at" timestamp with time zone,
  "last_used_at" timestamp with time zone,
  "last_used_ip" varchar(64),
  "use_count" integer DEFAULT 0 NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "api_keys_owner_idx" ON "api_keys" ("owner_id", "created_at");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "api_key_requests" (
  "id" text PRIMARY KEY NOT NULL,
  "key_id" text NOT NULL REFERENCES "api_keys"("id") ON DELETE cascade,
  "method" varchar(8) NOT NULL,
  "path" varchar(300) NOT NULL,
  "status" smallint NOT NULL,
  "rows" integer,
  "ip" varchar(64),
  "ms" integer NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "api_key_requests_key_idx" ON "api_key_requests" ("key_id", "created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "api_key_requests_created_idx" ON "api_key_requests" ("created_at");
