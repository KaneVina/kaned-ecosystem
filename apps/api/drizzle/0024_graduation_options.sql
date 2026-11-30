-- SE_GRA_ELE (graduation project): choose one of EXE401, EXE402, GRC490, PIT490, SAP490, SEP490, SET490.
UPDATE "major_subjects" ms
SET "alternatives" = (
  SELECT array_agg(DISTINCT c ORDER BY c)
  FROM unnest(ms."alternatives" || ARRAY['EXE401','EXE402','GRC490','PIT490','SAP490','SEP490','SET490']::text[]) AS c
)
FROM "subjects" s
WHERE s."id" = ms."subject_id" AND s."code" = 'SE_GRA_ELE';
