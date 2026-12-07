-- A document can be written in several languages: "languages" holds codes (vi, en, fr, ja, ko, zh, de) in
-- display order. It replaces the single "language" text. The old column is kept, unchanged and no longer
-- read or written by the app, so no stored value is lost and an app instance still on the previous release
-- keeps working during the switch-over.
-- Runs once: the column is added and filled only when it is not there yet, so re-running never overwrites
-- languages an admin has changed since.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = current_schema() AND table_name = 'documents' AND column_name = 'languages'
  ) THEN
    ALTER TABLE "documents" ADD COLUMN "languages" text[] DEFAULT '{vi}'::text[] NOT NULL;
    UPDATE "documents" SET "languages" = CASE lower(btrim(coalesce("language", '')))
      WHEN 'vi' THEN '{vi}'::text[] WHEN 'vietnamese' THEN '{vi}'::text[] WHEN 'tiếng việt' THEN '{vi}'::text[] WHEN 'tieng viet' THEN '{vi}'::text[]
      WHEN 'en' THEN '{en}'::text[] WHEN 'english' THEN '{en}'::text[] WHEN 'tiếng anh' THEN '{en}'::text[] WHEN 'tieng anh' THEN '{en}'::text[]
      WHEN 'fr' THEN '{fr}'::text[] WHEN 'french' THEN '{fr}'::text[] WHEN 'tiếng pháp' THEN '{fr}'::text[]
      WHEN 'ja' THEN '{ja}'::text[] WHEN 'japanese' THEN '{ja}'::text[] WHEN 'tiếng nhật' THEN '{ja}'::text[]
      WHEN 'ko' THEN '{ko}'::text[] WHEN 'korean' THEN '{ko}'::text[] WHEN 'tiếng hàn' THEN '{ko}'::text[]
      WHEN 'zh' THEN '{zh}'::text[] WHEN 'chinese' THEN '{zh}'::text[] WHEN 'tiếng trung' THEN '{zh}'::text[]
      WHEN 'de' THEN '{de}'::text[] WHEN 'german' THEN '{de}'::text[] WHEN 'tiếng đức' THEN '{de}'::text[]
      ELSE '{vi}'::text[]
    END;
  END IF;
END $$;
--> statement-breakpoint
COMMENT ON COLUMN "documents"."language" IS 'Deprecated by "languages" (0040_document_languages); no longer read or written by the app.';
