-- Tra cứu thông tin học đường: school logo and website, campuses, administrative offices (phòng ban),
-- the office a staff member belongs to, and useful links (tài nguyên). No existing data changes.
ALTER TABLE "universities" ADD COLUMN IF NOT EXISTS "logo_url" text;
--> statement-breakpoint
ALTER TABLE "universities" ADD COLUMN IF NOT EXISTS "website" text;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "university_campuses" (
  "id" text PRIMARY KEY NOT NULL,
  "university_id" text NOT NULL REFERENCES "universities"("id") ON DELETE CASCADE,
  "name" varchar(120) NOT NULL,
  "address" varchar(300),
  "map_url" text,
  "is_main" boolean DEFAULT false NOT NULL,
  "sort_order" integer DEFAULT 0 NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "university_campuses_uni_idx" ON "university_campuses" ("university_id", "sort_order");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "departments" (
  "id" text PRIMARY KEY NOT NULL,
  "university_id" text NOT NULL REFERENCES "universities"("id") ON DELETE CASCADE,
  "name" varchar(160) NOT NULL,
  "code" varchar(32),
  "description" text,
  "email" varchar(160),
  "phone" varchar(40),
  "website" text,
  "location" varchar(200),
  "sort_order" integer DEFAULT 0 NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "departments_uni_name_idx" ON "departments" ("university_id", lower("name"));
--> statement-breakpoint
ALTER TABLE "lecturers" ADD COLUMN IF NOT EXISTS "department_id" text REFERENCES "departments"("id") ON DELETE SET NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "lecturers_department_idx" ON "lecturers" ("department_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "university_resources" (
  "id" text PRIMARY KEY NOT NULL,
  "university_id" text NOT NULL REFERENCES "universities"("id") ON DELETE CASCADE,
  "title" varchar(160) NOT NULL,
  "url" text NOT NULL,
  "category" varchar(16) DEFAULT 'OTHER' NOT NULL,
  "description" varchar(500),
  "sort_order" integer DEFAULT 0 NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "university_resources_uni_idx" ON "university_resources" ("university_id", "category", "sort_order");
--> statement-breakpoint
-- Offices come from the office names staff (cán bộ) already have; each staff member is linked to theirs by name.
-- Lecturers' "bộ môn" text is left as it is (academic, not an office).
INSERT INTO "departments" ("id", "university_id", "name")
SELECT gen_random_uuid()::text, l."university_id", min(trim(l."department"))
FROM "lecturers" l
WHERE l."kind" = 'STAFF' AND l."department" IS NOT NULL AND trim(l."department") <> ''
GROUP BY l."university_id", lower(trim(l."department"))
ON CONFLICT DO NOTHING;
--> statement-breakpoint
UPDATE "lecturers" l SET "department_id" = d."id"
FROM "departments" d
WHERE l."department_id" IS NULL AND l."kind" = 'STAFF' AND d."university_id" = l."university_id" AND lower(d."name") = lower(trim(l."department"));
--> statement-breakpoint
-- Verified public facts for FPT University only (daihoc.fpt.edu.vn; five campuses). Nothing is invented for other schools.
UPDATE "universities" SET "website" = 'https://daihoc.fpt.edu.vn' WHERE "code" = 'FPTU' AND "website" IS NULL;
--> statement-breakpoint
INSERT INTO "university_campuses" ("id", "university_id", "name", "address", "map_url", "is_main", "sort_order")
SELECT gen_random_uuid()::text, u."id", c.name, c.address, 'https://www.google.com/maps/search/?api=1&query=' || replace(c.query, ' ', '+'), c.main, c.ord
FROM "universities" u
CROSS JOIN (VALUES
  ('Hà Nội', 'Khu Công nghệ cao Hòa Lạc, Km29 Đại lộ Thăng Long, Thạch Thất, Hà Nội', 'Trường Đại học FPT Hà Nội', true, 0),
  ('TP. Hồ Chí Minh', 'Lô E2a-7, Đường D1, Khu Công nghệ cao, P. Long Thạnh Mỹ, TP. Thủ Đức, TP. Hồ Chí Minh', 'Trường Đại học FPT TP Hồ Chí Minh', false, 1),
  ('Đà Nẵng', 'Khu đô thị công nghệ FPT Đà Nẵng, P. Hòa Hải, Q. Ngũ Hành Sơn, Đà Nẵng', 'Trường Đại học FPT Đà Nẵng', false, 2),
  ('Cần Thơ', '600 Nguyễn Văn Cừ (nối dài), P. An Bình, Q. Ninh Kiều, Cần Thơ', 'Trường Đại học FPT Cần Thơ', false, 3),
  ('Quy Nhơn', 'Khu đô thị mới An Phú Thịnh, TP. Quy Nhơn, Bình Định', 'Trường Đại học FPT Quy Nhơn', false, 4)
) AS c(name, address, query, main, ord)
WHERE u."code" = 'FPTU' AND NOT EXISTS (SELECT 1 FROM "university_campuses" x WHERE x."university_id" = u."id");
