-- Applied to the selected rchive. project.
ALTER TABLE public.capsule_items
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'yearbook-private',
  'yearbook-private',
  false,
  26214400,
  ARRAY['image/jpeg','image/png','image/gif','image/webp','application/pdf','audio/webm','audio/wav','audio/mpeg','audio/mp4']
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- No anon/authenticated policies: the backend checks membership and uses the
-- service-role key for private upload/download/delete operations.

-- The reused project also contained a legacy public bucket with sample files.
-- Preserve its objects, but close public access and remove its old public-role
-- object policies. The app writes only to yearbook-private.
UPDATE storage.buckets SET public = false WHERE id = 'rchive';
DROP POLICY IF EXISTS "Allow public read" ON storage.objects;
DROP POLICY IF EXISTS "Allow service role upload" ON storage.objects;
DROP POLICY IF EXISTS "Allow service role update" ON storage.objects;
DROP POLICY IF EXISTS "Allow service role delete" ON storage.objects;

-- The app is backend-only; browser roles cannot query or modify Storage files.
