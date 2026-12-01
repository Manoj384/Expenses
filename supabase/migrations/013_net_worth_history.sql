-- ============================================================================
-- MIGRATION 013: Historical Net Worth Snapshots
-- Stores monthly user-scoped net worth snapshots so trajectory charts plot
-- real historical data instead of synthetic estimates.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.net_worth_history (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  snapshot_month    text NOT NULL CHECK (snapshot_month ~ '^\d{4}-\d{2}$'),
  recorded_at       date NOT NULL DEFAULT CURRENT_DATE,
  total_assets      numeric(14, 2) NOT NULL DEFAULT 0,
  total_liabilities numeric(14, 2) NOT NULL DEFAULT 0,
  net_worth         numeric(14, 2) NOT NULL DEFAULT 0,
  created_at        timestamptz DEFAULT now(),
  updated_at        timestamptz DEFAULT now(),
  UNIQUE (user_id, snapshot_month)
);

CREATE INDEX IF NOT EXISTS idx_net_worth_history_user_month
  ON public.net_worth_history (user_id, snapshot_month ASC);

ALTER TABLE public.net_worth_history ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  CREATE POLICY "net_worth_history_all"
    ON public.net_worth_history
    FOR ALL
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
