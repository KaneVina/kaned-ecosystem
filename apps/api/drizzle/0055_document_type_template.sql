-- New document type "Mẫu biểu" (report templates, forms, study sheets).
ALTER TYPE "public"."document_type" ADD VALUE IF NOT EXISTS 'TEMPLATE';
