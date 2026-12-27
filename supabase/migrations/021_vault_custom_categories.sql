-- =============================================================================
-- Migration 021: Allow Custom User-Defined Categories in Universal Notes Vault
-- Replaces the fixed enum CHECK constraint on public.vault_notes.category with
-- a safe length check (1..60 chars) so users can add any custom category.
-- =============================================================================

DO $$
DECLARE
  v_constraint text;
BEGIN
  FOR v_constraint IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON c.conrelid = t.oid
    JOIN pg_namespace n ON t.relnamespace = n.oid
    WHERE n.nspname = 'public'
      AND t.relname = 'vault_notes'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%category%'
  LOOP
    EXECUTE format('ALTER TABLE public.vault_notes DROP CONSTRAINT %I', v_constraint);
  END LOOP;
END;
$$;

ALTER TABLE public.vault_notes
  ADD CONSTRAINT vault_notes_category_length_chk
  CHECK (char_length(btrim(category)) BETWEEN 1 AND 60);
