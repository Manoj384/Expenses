-- =============================================================================
-- Migration 019: Loan Notes & Permanently Protected PDF/Image Attachments
-- Guarantees that attached images and PDFs CANNOT be deleted accidentally
-- (not by deleting a note, not by deleting a loan, and not by an unconfirmed
-- DELETE statement) unless the owner explicitly unlocks via RPC with 'DELETE'.
-- =============================================================================

-- 1. public.loan_notes
CREATE TABLE IF NOT EXISTS public.loan_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  loan_id uuid NOT NULL REFERENCES public.loans(id) ON DELETE RESTRICT,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 180),
  content text NOT NULL DEFAULT '',
  note_category text NOT NULL DEFAULT 'general'
    CHECK (note_category IN ('general', 'sanction', 'payment_proof', 'fee_tax', 'prepayment', 'rate_revision', 'legal', 'closure_noc')),
  is_pinned boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_loan_notes_user_loan_updated
  ON public.loan_notes (user_id, loan_id, is_pinned DESC, updated_at DESC);

DROP TRIGGER IF EXISTS trg_loan_notes_updated_at ON public.loan_notes;
CREATE TRIGGER trg_loan_notes_updated_at BEFORE UPDATE ON public.loan_notes
  FOR EACH ROW EXECUTE FUNCTION public.set_loan_updated_at();

ALTER TABLE public.loan_notes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "loan_notes_owner_all" ON public.loan_notes;
CREATE POLICY "loan_notes_owner_all" ON public.loan_notes FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- 2. Extend public.loan_documents with note_id (ON DELETE RESTRICT) & protection flag
ALTER TABLE public.loan_documents
  ADD COLUMN IF NOT EXISTS note_id uuid REFERENCES public.loan_notes(id) ON DELETE RESTRICT;

ALTER TABLE public.loan_documents
  ADD COLUMN IF NOT EXISTS is_protected boolean NOT NULL DEFAULT true;

UPDATE public.loan_documents SET is_protected = true WHERE is_protected IS DISTINCT FROM true;

CREATE INDEX IF NOT EXISTS idx_loan_documents_note_id
  ON public.loan_documents (user_id, note_id, uploaded_at DESC)
  WHERE note_id IS NOT NULL;

-- Switch loan_documents.loan_id FK from ON DELETE CASCADE -> ON DELETE RESTRICT
DO $$
DECLARE
  v_constraint_name text;
BEGIN
  SELECT tc.constraint_name INTO v_constraint_name
  FROM information_schema.table_constraints tc
  JOIN information_schema.key_column_usage kcu
    ON tc.constraint_name = kcu.constraint_name
   AND tc.constraint_schema = kcu.constraint_schema
   AND tc.table_name = kcu.table_name
  JOIN information_schema.referential_constraints rc
    ON tc.constraint_name = rc.constraint_name
   AND tc.constraint_schema = rc.constraint_schema
  WHERE tc.table_schema = 'public'
    AND tc.table_name = 'loan_documents'
    AND tc.constraint_type = 'FOREIGN KEY'
    AND kcu.column_name = 'loan_id'
    AND rc.delete_rule <> 'RESTRICT'
  LIMIT 1;

  IF v_constraint_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.loan_documents DROP CONSTRAINT %I', v_constraint_name);
    ALTER TABLE public.loan_documents
      ADD CONSTRAINT loan_documents_loan_id_fkey
      FOREIGN KEY (loan_id) REFERENCES public.loans(id) ON DELETE RESTRICT;
  END IF;
END;
$$;

-- 3. Trigger blocking ANY accidental delete of protected images/PDFs
CREATE OR REPLACE FUNCTION public.prevent_protected_loan_document_delete()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF coalesce(OLD.is_protected, true)
     AND current_setting('app.allow_protected_doc_delete', true) IS DISTINCT FROM 'on' THEN
    RAISE EXCEPTION 'Protected loan attachment (%) cannot be deleted without explicit DELETE confirmation.', OLD.document_name
      USING ERRCODE = '42501';
  END IF;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_loan_documents ON public.loan_documents;
CREATE TRIGGER trg_protect_loan_documents
  BEFORE DELETE ON public.loan_documents
  FOR EACH ROW EXECUTE FUNCTION public.prevent_protected_loan_document_delete();

-- Revoke direct DELETE on loan_documents from authenticated clients so deletes
-- MUST go through delete_protected_loan_document with explicit confirmation phrase.
REVOKE DELETE ON public.loan_documents FROM authenticated, anon, PUBLIC;

-- 4. Explicit owner-only RPC to unlock & delete a protected image/PDF
CREATE OR REPLACE FUNCTION public.delete_protected_loan_document(
  p_document_id uuid,
  p_confirm_phrase text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_doc public.loan_documents%ROWTYPE;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  IF upper(btrim(coalesce(p_confirm_phrase, ''))) <> 'DELETE' THEN
    RAISE EXCEPTION 'Explicit confirmation phrase DELETE is required to erase a protected loan image or PDF.'
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_doc
  FROM public.loan_documents
  WHERE id = p_document_id AND user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Loan document not found or access denied.' USING ERRCODE = 'P0002';
  END IF;

  -- Transaction-local unlock flag honored strictly inside this confirmed RPC
  PERFORM set_config('app.allow_protected_doc_delete', 'on', true);

  DELETE FROM public.loan_documents
  WHERE id = p_document_id AND user_id = v_user_id;

  RETURN jsonb_build_object(
    'deletedDocumentId', p_document_id,
    'filePath', v_doc.file_path,
    'documentName', v_doc.document_name
  );
END;
$$;

REVOKE ALL ON FUNCTION public.delete_protected_loan_document(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_protected_loan_document(uuid, text) TO authenticated;

-- 5. Harden delete_loan_record so deleting a loan NEVER erases protected PDFs/images or notes
CREATE OR REPLACE FUNCTION public.delete_loan_record(
  p_loan_id uuid,
  p_archive_only boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_loan public.loans%ROWTYPE;
  v_txn_ids uuid[];
  v_deleted_txns integer := 0;
  v_protected_docs integer := 0;
  v_notes_count integer := 0;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_loan FROM public.loans WHERE id = p_loan_id AND user_id = v_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Loan record not found or access denied.' USING ERRCODE = 'P0002';
  END IF;

  IF coalesce(p_archive_only, false) THEN
    UPDATE public.loans
    SET status = 'archived', archived_at = now()
    WHERE id = p_loan_id AND user_id = v_user_id
    RETURNING * INTO v_loan;
    RETURN jsonb_build_object('archived', true, 'loan', to_jsonb(v_loan), 'deletedLinkedTransactions', 0);
  END IF;

  SELECT count(*) INTO v_protected_docs
  FROM public.loan_documents
  WHERE loan_id = p_loan_id AND user_id = v_user_id;

  IF v_protected_docs > 0 THEN
    RAISE EXCEPTION 'This loan has % protected PDF/image attachment(s). Archive the loan instead to keep all files safe, or explicitly delete those attachments first.', v_protected_docs
      USING ERRCODE = '23503';
  END IF;

  SELECT count(*) INTO v_notes_count
  FROM public.loan_notes
  WHERE loan_id = p_loan_id AND user_id = v_user_id;

  IF v_notes_count > 0 THEN
    RAISE EXCEPTION 'This loan has % saved note(s). Archive the loan instead to keep notes safe, or delete the notes first.', v_notes_count
      USING ERRCODE = '23503';
  END IF;

  SELECT array_agg(DISTINCT tid)
  INTO v_txn_ids
  FROM (
    SELECT transaction_id AS tid FROM public.loan_payments WHERE loan_id = p_loan_id AND user_id = v_user_id AND transaction_id IS NOT NULL
    UNION ALL
    SELECT transaction_id AS tid FROM public.loan_expenses WHERE loan_id = p_loan_id AND user_id = v_user_id AND transaction_id IS NOT NULL
    UNION ALL
    SELECT transaction_id AS tid FROM public.loan_prepayments WHERE loan_id = p_loan_id AND user_id = v_user_id AND transaction_id IS NOT NULL
  ) all_txns;

  IF v_txn_ids IS NOT NULL AND array_length(v_txn_ids, 1) > 0 THEN
    DELETE FROM public.transactions WHERE user_id = v_user_id AND id = ANY(v_txn_ids);
    GET DIAGNOSTICS v_deleted_txns = ROW_COUNT;
  END IF;

  DELETE FROM public.loans WHERE id = p_loan_id AND user_id = v_user_id;
  RETURN jsonb_build_object('archived', false, 'deletedLoanId', p_loan_id, 'deletedLinkedTransactions', v_deleted_txns);
END;
$$;

REVOKE ALL ON FUNCTION public.delete_loan_record(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_loan_record(uuid, boolean) TO authenticated;
