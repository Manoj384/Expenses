-- =============================================================================
-- Migration 016: Persist Transaction Time & Private Receipt Paths in Postgres
-- Migrates browser-only time & fallback receipt references onto `public.transactions`
-- under existing owner-scoped RLS policies for seamless cross-device sync.
-- =============================================================================

ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS tx_time text,
  ADD COLUMN IF NOT EXISTS receipt_path text;

COMMENT ON COLUMN public.transactions.tx_time IS 'Optional HH:MM local transaction time string synced across devices.';
COMMENT ON COLUMN public.transactions.receipt_path IS 'Optional private storage reference (e.g. receipts://<uid>/<file>) resolved via signed URLs.';
