-- =============================================================================
-- Migration 020: Universal Notes & Multi-Format Protected Files Vault
-- 1) Expands `loan-documents` bucket to accept PDFs, images, DOC/DOCX, PPT/PPTX,
--    XLS/XLSX, TXT, CSV, JSON, ZIP (up to 25 MB each).
-- 2) Creates private `notes-vault` bucket + `vault_notes` & `vault_note_files`
--    with permanent delete protection (ON DELETE RESTRICT + trigger + typed DELETE RPC).
-- =============================================================================

-- 1. Expand existing loan-documents bucket limits & MIME types
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'loan-documents',
  'loan-documents',
  false,
  26214400,
  ARRAY[
    'application/pdf',
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'text/plain',
    'text/csv',
    'text/markdown',
    'application/json',
    'application/zip',
    'application/x-zip-compressed',
    'application/octet-stream'
  ]
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = 26214400,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- 2. Private Storage Bucket for Universal Notes Vault
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'notes-vault',
  'notes-vault',
  false,
  26214400,
  ARRAY[
    'application/pdf',
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'text/plain',
    'text/csv',
    'text/markdown',
    'application/json',
    'application/zip',
    'application/x-zip-compressed',
    'application/octet-stream'
  ]
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = 26214400,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "NotesVault Owner Select" ON storage.objects;
DROP POLICY IF EXISTS "NotesVault Owner Insert" ON storage.objects;
DROP POLICY IF EXISTS "NotesVault Owner Update" ON storage.objects;
DROP POLICY IF EXISTS "NotesVault Owner Delete" ON storage.objects;

CREATE POLICY "NotesVault Owner Select"
  ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'notes-vault' AND (storage.foldername(name))[1] = auth.uid()::text);

CREATE POLICY "NotesVault Owner Insert"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'notes-vault' AND (storage.foldername(name))[1] = auth.uid()::text);

CREATE POLICY "NotesVault Owner Update"
  ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'notes-vault' AND (storage.foldername(name))[1] = auth.uid()::text)
  WITH CHECK (bucket_id = 'notes-vault' AND (storage.foldername(name))[1] = auth.uid()::text);

CREATE POLICY "NotesVault Owner Delete"
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'notes-vault' AND (storage.foldername(name))[1] = auth.uid()::text);

-- 3. public.vault_notes
CREATE TABLE IF NOT EXISTS public.vault_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 180),
  content text NOT NULL DEFAULT '',
  category text NOT NULL DEFAULT 'general'
    CHECK (category IN ('general', 'finance', 'loans', 'tax', 'property', 'insurance', 'work', 'personal', 'other')),
  tags text[] NOT NULL DEFAULT ARRAY[]::text[],
  linked_loan_id uuid REFERENCES public.loans(id) ON DELETE SET NULL,
  is_pinned boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_vault_notes_user_updated
  ON public.vault_notes (user_id, is_pinned DESC, updated_at DESC);

CREATE OR REPLACE FUNCTION public.set_vault_note_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_vault_notes_updated_at ON public.vault_notes;
CREATE TRIGGER trg_vault_notes_updated_at BEFORE UPDATE ON public.vault_notes
  FOR EACH ROW EXECUTE FUNCTION public.set_vault_note_updated_at();

ALTER TABLE public.vault_notes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "vault_notes_owner_all" ON public.vault_notes;
CREATE POLICY "vault_notes_owner_all" ON public.vault_notes FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- 4. public.vault_note_files (protected permanently via ON DELETE RESTRICT + trigger)
CREATE TABLE IF NOT EXISTS public.vault_note_files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  note_id uuid NOT NULL REFERENCES public.vault_notes(id) ON DELETE RESTRICT,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  file_name text NOT NULL CHECK (char_length(btrim(file_name)) BETWEEN 1 AND 220),
  file_path text NOT NULL,
  mime_type text,
  file_size bigint CHECK (file_size IS NULL OR file_size >= 0),
  file_kind text NOT NULL DEFAULT 'other'
    CHECK (file_kind IN ('pdf', 'image', 'doc', 'ppt', 'sheet', 'text', 'archive', 'other')),
  is_protected boolean NOT NULL DEFAULT true,
  uploaded_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_vault_note_files_user_note
  ON public.vault_note_files (user_id, note_id, uploaded_at DESC);

ALTER TABLE public.vault_note_files ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "vault_note_files_owner_all" ON public.vault_note_files;
CREATE POLICY "vault_note_files_owner_all" ON public.vault_note_files FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- Trigger blocking ANY unconfirmed deletion of protected vault files
CREATE OR REPLACE FUNCTION public.prevent_protected_vault_file_delete()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF coalesce(OLD.is_protected, true)
     AND current_setting('app.allow_protected_vault_delete', true) IS DISTINCT FROM 'on' THEN
    RAISE EXCEPTION 'Protected note attachment (%) cannot be deleted without explicit DELETE confirmation.', OLD.file_name
      USING ERRCODE = '42501';
  END IF;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_vault_files ON public.vault_note_files;
CREATE TRIGGER trg_protect_vault_files
  BEFORE DELETE ON public.vault_note_files
  FOR EACH ROW EXECUTE FUNCTION public.prevent_protected_vault_file_delete();

REVOKE DELETE ON public.vault_note_files FROM authenticated, anon, PUBLIC;

-- 5. Explicit owner-only RPC to unlock & delete a protected vault file
CREATE OR REPLACE FUNCTION public.delete_protected_vault_file(
  p_file_id uuid,
  p_confirm_phrase text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_file public.vault_note_files%ROWTYPE;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  IF upper(btrim(coalesce(p_confirm_phrase, ''))) <> 'DELETE' THEN
    RAISE EXCEPTION 'Explicit confirmation phrase DELETE is required to erase a protected file.'
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_file
  FROM public.vault_note_files
  WHERE id = p_file_id AND user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Vault file not found or access denied.' USING ERRCODE = 'P0002';
  END IF;

  PERFORM set_config('app.allow_protected_vault_delete', 'on', true);

  DELETE FROM public.vault_note_files
  WHERE id = p_file_id AND user_id = v_user_id;

  RETURN jsonb_build_object(
    'deletedFileId', p_file_id,
    'filePath', v_file.file_path,
    'fileName', v_file.file_name
  );
END;
$$;

REVOKE ALL ON FUNCTION public.delete_protected_vault_file(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_protected_vault_file(uuid, text) TO authenticated;
