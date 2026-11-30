-- Programme table details: difficulty (1–5), Coursera certificate (required / with bonus),
-- few or no classes in block 3, hard to pass, and the alternative subjects (take only one).
ALTER TABLE "subjects" ADD COLUMN IF NOT EXISTS "difficulty" smallint;
--> statement-breakpoint
ALTER TABLE "subjects" ADD COLUMN IF NOT EXISTS "coursera" varchar(8);
--> statement-breakpoint
ALTER TABLE "subjects" ADD COLUMN IF NOT EXISTS "block3_rare" boolean NOT NULL DEFAULT false;
--> statement-breakpoint
ALTER TABLE "subjects" ADD COLUMN IF NOT EXISTS "hard_pass" boolean NOT NULL DEFAULT false;
--> statement-breakpoint
ALTER TABLE "major_subjects" ADD COLUMN IF NOT EXISTS "alternatives" text[] NOT NULL DEFAULT '{}'::text[];
--> statement-breakpoint
ALTER TABLE "grades" ADD COLUMN IF NOT EXISTS "taken_as" varchar(24);
--> statement-breakpoint
WITH v(code, difficulty, coursera, block3, hard, alts) AS (VALUES
  ('PRF192', 3::smallint, NULL, false, false, ARRAY[]::text[]),
  ('MAE101', 2::smallint, NULL, false, false, ARRAY[]::text[]),
  ('CSI106', 2::smallint, NULL, false, false, ARRAY['CSI101','CSI101b','CSI101x','CSI102','CSI104','CSI105']::text[]),
  ('CSI104', 2::smallint, NULL, false, false, ARRAY['CSI106','CSI101','CSI101b','CSI101x','CSI102','CSI105']::text[]),
  ('CEA201', 2::smallint, NULL, false, false, ARRAY[]::text[]),
  ('SSL101c', 1::smallint, 'bonus', false, false, ARRAY['SSA101','SSC102','SSL101']::text[]),
  ('PRO192', 3::smallint, NULL, false, false, ARRAY[]::text[]),
  ('OSG202', 2::smallint, NULL, false, false, ARRAY['OSG203']::text[]),
  ('NWC204', 2::smallint, NULL, false, false, ARRAY['NWC202','NWC203','NWC203c']::text[]),
  ('MAD101', 2::smallint, NULL, false, false, ARRAY[]::text[]),
  ('SSG104', 1::smallint, 'bonus', false, false, ARRAY['SSG101','SSG103','SSG105']::text[]),
  ('LAB211', 4::smallint, NULL, false, true, ARRAY[]::text[]),
  ('CSD201', 2::smallint, NULL, true, false, ARRAY['CSD201b']::text[]),
  ('DBI202', 3::smallint, NULL, false, false, ARRAY[]::text[]),
  ('JPD113', 2::smallint, NULL, false, false, ARRAY['JPD111']::text[]),
  ('WED201c', 2::smallint, 'bonus', false, false, ARRAY[]::text[]),
  ('PRJ301', 3::smallint, NULL, false, false, ARRAY[]::text[]),
  ('IOT102', 2::smallint, NULL, false, false, ARRAY[]::text[]),
  ('MAS291', 3::smallint, NULL, false, false, ARRAY[]::text[]),
  ('JPD123', 3::smallint, NULL, false, false, ARRAY[]::text[]),
  ('SWE201c', 3::smallint, 'bonus', false, false, ARRAY['SWE102','SWE202c']::text[]),
  ('SWP391', 5::smallint, NULL, false, true, ARRAY[]::text[]),
  ('SWR302', 2::smallint, NULL, true, false, ARRAY[]::text[]),
  ('SWT301', 2::smallint, NULL, true, false, ARRAY[]::text[]),
  ('FER202', 3::smallint, NULL, false, false, ARRAY['FER201m','PRU221m']::text[]),
  ('WDU203c', 1::smallint, 'bonus', false, false, ARRAY[]::text[]),
  ('ENW493c', 3::smallint, 'bonus', false, false, ARRAY[]::text[]),
  ('OJT202', NULL::smallint, NULL, false, false, ARRAY[]::text[]),
  ('SWD392', 2::smallint, NULL, true, false, ARRAY[]::text[]),
  ('MMA301', 2::smallint, NULL, true, false, ARRAY[]::text[]),
  ('SDN302', 2::smallint, NULL, true, false, ARRAY[]::text[]),
  ('EXE101', 2::smallint, NULL, true, false, ARRAY[]::text[]),
  ('PMG201c', 4::smallint, 'bonus', false, false, ARRAY[]::text[]),
  ('WDP301', 3::smallint, NULL, true, false, ARRAY[]::text[]),
  ('PRM393', 3::smallint, NULL, true, false, ARRAY[]::text[]),
  ('MLN111', 2::smallint, 'required', false, false, ARRAY[]::text[]),
  ('EXE201', 2::smallint, NULL, true, false, ARRAY[]::text[]),
  ('MLN122', 2::smallint, 'required', false, false, ARRAY[]::text[]),
  ('ITE302c', 2::smallint, 'required', false, false, ARRAY[]::text[]),
  ('VNR202', 2::smallint, NULL, false, false, ARRAY[]::text[]),
  ('HCM202', 2::smallint, NULL, false, false, ARRAY[]::text[]),
  ('MLN131', 2::smallint, 'required', false, false, ARRAY[]::text[]),
  ('SE_GRA_ELE', 5::smallint, NULL, false, false, ARRAY['EXE402','GRC490','PIT490','SAP490','SEP490','SET490']::text[]),
  ('EXE404', 5::smallint, NULL, false, false, ARRAY[]::text[])
), fpt AS (SELECT id FROM universities WHERE code = 'FPTU')
UPDATE subjects s SET difficulty = v.difficulty, coursera = v.coursera, block3_rare = v.block3, hard_pass = v.hard
FROM v, fpt WHERE s.code = v.code AND s.university_id = fpt.id;
--> statement-breakpoint
WITH v(code, difficulty, coursera, block3, hard, alts) AS (VALUES
  ('PRF192', 3::smallint, NULL, false, false, ARRAY[]::text[]),
  ('MAE101', 2::smallint, NULL, false, false, ARRAY[]::text[]),
  ('CSI106', 2::smallint, NULL, false, false, ARRAY['CSI101','CSI101b','CSI101x','CSI102','CSI104','CSI105']::text[]),
  ('CSI104', 2::smallint, NULL, false, false, ARRAY['CSI106','CSI101','CSI101b','CSI101x','CSI102','CSI105']::text[]),
  ('CEA201', 2::smallint, NULL, false, false, ARRAY[]::text[]),
  ('SSL101c', 1::smallint, 'bonus', false, false, ARRAY['SSA101','SSC102','SSL101']::text[]),
  ('PRO192', 3::smallint, NULL, false, false, ARRAY[]::text[]),
  ('OSG202', 2::smallint, NULL, false, false, ARRAY['OSG203']::text[]),
  ('NWC204', 2::smallint, NULL, false, false, ARRAY['NWC202','NWC203','NWC203c']::text[]),
  ('MAD101', 2::smallint, NULL, false, false, ARRAY[]::text[]),
  ('SSG104', 1::smallint, 'bonus', false, false, ARRAY['SSG101','SSG103','SSG105']::text[]),
  ('LAB211', 4::smallint, NULL, false, true, ARRAY[]::text[]),
  ('CSD201', 2::smallint, NULL, true, false, ARRAY['CSD201b']::text[]),
  ('DBI202', 3::smallint, NULL, false, false, ARRAY[]::text[]),
  ('JPD113', 2::smallint, NULL, false, false, ARRAY['JPD111']::text[]),
  ('WED201c', 2::smallint, 'bonus', false, false, ARRAY[]::text[]),
  ('PRJ301', 3::smallint, NULL, false, false, ARRAY[]::text[]),
  ('IOT102', 2::smallint, NULL, false, false, ARRAY[]::text[]),
  ('MAS291', 3::smallint, NULL, false, false, ARRAY[]::text[]),
  ('JPD123', 3::smallint, NULL, false, false, ARRAY[]::text[]),
  ('SWE201c', 3::smallint, 'bonus', false, false, ARRAY['SWE102','SWE202c']::text[]),
  ('SWP391', 5::smallint, NULL, false, true, ARRAY[]::text[]),
  ('SWR302', 2::smallint, NULL, true, false, ARRAY[]::text[]),
  ('SWT301', 2::smallint, NULL, true, false, ARRAY[]::text[]),
  ('FER202', 3::smallint, NULL, false, false, ARRAY['FER201m','PRU221m']::text[]),
  ('WDU203c', 1::smallint, 'bonus', false, false, ARRAY[]::text[]),
  ('ENW493c', 3::smallint, 'bonus', false, false, ARRAY[]::text[]),
  ('OJT202', NULL::smallint, NULL, false, false, ARRAY[]::text[]),
  ('SWD392', 2::smallint, NULL, true, false, ARRAY[]::text[]),
  ('MMA301', 2::smallint, NULL, true, false, ARRAY[]::text[]),
  ('SDN302', 2::smallint, NULL, true, false, ARRAY[]::text[]),
  ('EXE101', 2::smallint, NULL, true, false, ARRAY[]::text[]),
  ('PMG201c', 4::smallint, 'bonus', false, false, ARRAY[]::text[]),
  ('WDP301', 3::smallint, NULL, true, false, ARRAY[]::text[]),
  ('PRM393', 3::smallint, NULL, true, false, ARRAY[]::text[]),
  ('MLN111', 2::smallint, 'required', false, false, ARRAY[]::text[]),
  ('EXE201', 2::smallint, NULL, true, false, ARRAY[]::text[]),
  ('MLN122', 2::smallint, 'required', false, false, ARRAY[]::text[]),
  ('ITE302c', 2::smallint, 'required', false, false, ARRAY[]::text[]),
  ('VNR202', 2::smallint, NULL, false, false, ARRAY[]::text[]),
  ('HCM202', 2::smallint, NULL, false, false, ARRAY[]::text[]),
  ('MLN131', 2::smallint, 'required', false, false, ARRAY[]::text[]),
  ('SE_GRA_ELE', 5::smallint, NULL, false, false, ARRAY['EXE402','GRC490','PIT490','SAP490','SEP490','SET490']::text[]),
  ('EXE404', 5::smallint, NULL, false, false, ARRAY[]::text[])
), fpt AS (SELECT id FROM universities WHERE code = 'FPTU')
UPDATE major_subjects ms SET alternatives = v.alts
FROM v, fpt, subjects s WHERE ms.subject_id = s.id AND s.code = v.code AND s.university_id = fpt.id;
