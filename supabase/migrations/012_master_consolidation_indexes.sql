-- ============================================================================
-- MIGRATION 012: Master Consolidation Composite Performance Indexes
-- Idempotent index additions aligning frequent user-scoped queries.
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_transactions_user_date_desc
  ON public.transactions (user_id, date DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_transactions_user_type_date
  ON public.transactions (user_id, type, date DESC);

CREATE INDEX IF NOT EXISTS idx_sips_user_active
  ON public.sips (user_id, active);

CREATE INDEX IF NOT EXISTS idx_debts_user_status
  ON public.debts (user_id, status);
