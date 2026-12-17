-- Links on the student roster (GitHub, LinkedIn, portfolio…), optional, as many as needed.
ALTER TABLE "students" ADD COLUMN IF NOT EXISTS "links" jsonb DEFAULT '[]'::jsonb NOT NULL;
