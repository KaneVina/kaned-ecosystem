-- A document can belong to several subjects (max 5, one university) and have several lecturers (max 5).
-- documents.subject_id / folder_id / lecturer / lecturer_id keep mirroring position 0, so old code and links still work.
CREATE TABLE IF NOT EXISTS "document_subjects" (
  "document_id" text NOT NULL REFERENCES "documents"("id") ON DELETE CASCADE,
  "subject_id" text NOT NULL REFERENCES "subjects"("id") ON DELETE CASCADE,
  "folder_id" text REFERENCES "subject_folders"("id") ON DELETE SET NULL,
  "position" smallint DEFAULT 0 NOT NULL,
  PRIMARY KEY ("document_id", "subject_id")
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "document_subjects_subject_idx" ON "document_subjects" ("subject_id", "document_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "document_subjects_folder_idx" ON "document_subjects" ("folder_id") WHERE "folder_id" IS NOT NULL;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "document_lecturers" (
  "document_id" text NOT NULL REFERENCES "documents"("id") ON DELETE CASCADE,
  "position" smallint NOT NULL,
  "lecturer_id" text REFERENCES "lecturers"("id") ON DELETE SET NULL,
  "name" varchar(120) NOT NULL,
  PRIMARY KEY ("document_id", "position")
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "document_lecturers_lecturer_idx" ON "document_lecturers" ("lecturer_id") WHERE "lecturer_id" IS NOT NULL;
--> statement-breakpoint
INSERT INTO "document_subjects" ("document_id", "subject_id", "folder_id", "position")
SELECT "id", "subject_id", "folder_id", 0 FROM "documents" WHERE "subject_id" IS NOT NULL
ON CONFLICT DO NOTHING;
--> statement-breakpoint
INSERT INTO "document_lecturers" ("document_id", "position", "lecturer_id", "name")
SELECT "id", 0, "lecturer_id", left("lecturer", 120) FROM "documents" WHERE coalesce(trim("lecturer"), '') <> ''
ON CONFLICT DO NOTHING;
--> statement-breakpoint
-- Deleting a subject must never delete a document: the service moves the document to its next subject first,
-- and refuses when it is the only one.
ALTER TABLE "documents" DROP CONSTRAINT IF EXISTS "documents_subject_id_subjects_id_fk";
--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "subjects"("id") ON DELETE RESTRICT;
