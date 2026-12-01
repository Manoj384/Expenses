-- =============================================================================
-- Migration 014: Private Receipts Storage, Collaborator Passcode, Persistent
-- Metadata Tables (Debt Repayments & Goal Links), and Operating Summary RPC
-- =============================================================================

-- 1. Private Receipts Storage Bucket + strict owner-only RLS policies
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'receipts',
  'receipts',
  false,
  10485760,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = 10485760,
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

DROP POLICY IF EXISTS "Receipts Owner Select" ON storage.objects;
DROP POLICY IF EXISTS "Receipts Owner Insert" ON storage.objects;
DROP POLICY IF EXISTS "Receipts Owner Update" ON storage.objects;
DROP POLICY IF EXISTS "Receipts Owner Delete" ON storage.objects;

CREATE POLICY "Receipts Owner Select"
ON storage.objects FOR SELECT
TO authenticated
USING (
  bucket_id = 'receipts'
  AND (storage.foldername(name))[1] = auth.uid()::text
);

CREATE POLICY "Receipts Owner Insert"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'receipts'
  AND (storage.foldername(name))[1] = auth.uid()::text
);

CREATE POLICY "Receipts Owner Update"
ON storage.objects FOR UPDATE
TO authenticated
USING (
  bucket_id = 'receipts'
  AND (storage.foldername(name))[1] = auth.uid()::text
)
WITH CHECK (
  bucket_id = 'receipts'
  AND (storage.foldername(name))[1] = auth.uid()::text
);

CREATE POLICY "Receipts Owner Delete"
ON storage.objects FOR DELETE
TO authenticated
USING (
  bucket_id = 'receipts'
  AND (storage.foldername(name))[1] = auth.uid()::text
);

-- 2. Collaborator Passcode Hash for shared Splitwise trips
ALTER TABLE public.shared_splitwise_groups
  ADD COLUMN IF NOT EXISTS edit_passcode_hash text;

-- 3. Persistent Debt Repayments Table (multi-device history under RLS)
CREATE TABLE IF NOT EXISTS public.debt_repayments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  debt_id uuid NOT NULL REFERENCES public.debts(id) ON DELETE CASCADE,
  amount numeric NOT NULL CHECK (amount > 0),
  notes text,
  paid_at timestamptz NOT NULL DEFAULT now(),
  is_settlement boolean NOT NULL DEFAULT false,
  new_outstanding numeric NOT NULL DEFAULT 0,
  txn_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_debt_repayments_user_debt
  ON public.debt_repayments (user_id, debt_id, paid_at DESC);

ALTER TABLE public.debt_repayments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "debt_repayments_owner_all" ON public.debt_repayments;
CREATE POLICY "debt_repayments_owner_all"
  ON public.debt_repayments FOR ALL TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- 4. Persistent Goal Metadata Table (SIP linkage, notes & contribution audit log)
-- Uses dedicated RLS table to keep `public.goals` schema columns clean.
CREATE TABLE IF NOT EXISTS public.goal_metadata (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  goal_id uuid NOT NULL REFERENCES public.goals(id) ON DELETE CASCADE,
  sip_id uuid,
  notes text,
  contributions jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, goal_id)
);

CREATE INDEX IF NOT EXISTS idx_goal_metadata_user_goal
  ON public.goal_metadata (user_id, goal_id);

ALTER TABLE public.goal_metadata ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "goal_metadata_owner_all" ON public.goal_metadata;
CREATE POLICY "goal_metadata_owner_all"
  ON public.goal_metadata FOR ALL TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- 5. Server-side Operating Summary RPC (SECURITY INVOKER enforces RLS automatically)
CREATE OR REPLACE FUNCTION public.get_operating_summary(
  p_start_date date DEFAULT NULL,
  p_end_date date DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_total_income numeric := 0;
  v_operating_expenses numeric := 0;
  v_capital_transfers numeric := 0;
  v_sip_contributions numeric := 0;
  v_debt_principal_payments numeric := 0;
  v_tx_count integer := 0;
  v_categories jsonb := '[]'::jsonb;
  v_net_savings numeric := 0;
  v_savings_rate integer := 0;
BEGIN
  WITH scoped AS (
    SELECT
      t.id,
      t.amount,
      lower(coalesce(t.type, 'expense')) AS tx_type,
      lower(coalesce(t.note, '')) AS tx_note,
      c.id AS cat_id,
      coalesce(c.name, 'Uncategorized') AS cat_name,
      lower(coalesce(c.type, '')) AS cat_type
    FROM public.transactions t
    LEFT JOIN public.categories c ON c.id = t.category_id AND c.user_id = t.user_id
    WHERE t.user_id = auth.uid()
      AND t.amount > 0
      AND (p_start_date IS NULL OR t.date >= p_start_date)
      AND (p_end_date IS NULL OR t.date <= p_end_date)
  ),
  classified AS (
    SELECT
      *,
      CASE
        WHEN tx_type = 'income' THEN 'OPERATING_INCOME'
        WHEN tx_type IN ('transfer', 'investment', 'savings')
          OR cat_type IN ('debt', 'sip')
          OR tx_note LIKE '[savings]%'
          OR (
            cat_id IS NULL
            AND (
              tx_note LIKE '%debt repayment%'
              OR tx_note LIKE '%sip auto debit%'
              OR tx_note LIKE '%transfer to savings%'
            )
          )
          THEN 'CAPITAL_TRANSFER'
        ELSE 'OPERATING_EXPENSE'
      END AS flow_type
    FROM scoped
  )
  SELECT
    count(*)::integer,
    coalesce(sum(amount) FILTER (WHERE flow_type = 'OPERATING_INCOME'), 0),
    coalesce(sum(amount) FILTER (WHERE flow_type = 'OPERATING_EXPENSE'), 0),
    coalesce(sum(amount) FILTER (WHERE flow_type = 'CAPITAL_TRANSFER'), 0),
    coalesce(sum(amount) FILTER (
      WHERE flow_type = 'CAPITAL_TRANSFER'
        AND (cat_type = 'sip' OR tx_type = 'investment' OR tx_note LIKE '%sip%')
    ), 0),
    coalesce(sum(amount) FILTER (
      WHERE flow_type = 'CAPITAL_TRANSFER'
        AND (cat_type = 'debt' OR tx_note LIKE '%debt%' OR tx_note LIKE '%loan%' OR tx_note LIKE '%emi%')
    ), 0)
  INTO
    v_tx_count,
    v_total_income,
    v_operating_expenses,
    v_capital_transfers,
    v_sip_contributions,
    v_debt_principal_payments
  FROM classified;

  WITH scoped AS (
    SELECT
      t.amount,
      lower(coalesce(t.type, 'expense')) AS tx_type,
      lower(coalesce(t.note, '')) AS tx_note,
      c.id AS cat_id,
      coalesce(c.name, 'Uncategorized') AS cat_name,
      lower(coalesce(c.type, '')) AS cat_type
    FROM public.transactions t
    LEFT JOIN public.categories c ON c.id = t.category_id AND c.user_id = t.user_id
    WHERE t.user_id = auth.uid()
      AND t.amount > 0
      AND (p_start_date IS NULL OR t.date >= p_start_date)
      AND (p_end_date IS NULL OR t.date <= p_end_date)
  ),
  expense_cats AS (
    SELECT
      cat_name,
      sum(amount) AS total_amount
    FROM scoped
    WHERE tx_type <> 'income'
      AND NOT (
        tx_type IN ('transfer', 'investment', 'savings')
        OR cat_type IN ('debt', 'sip')
        OR tx_note LIKE '[savings]%'
        OR (
          cat_id IS NULL
          AND (
            tx_note LIKE '%debt repayment%'
            OR tx_note LIKE '%sip auto debit%'
            OR tx_note LIKE '%transfer to savings%'
          )
        )
      )
    GROUP BY cat_name
    ORDER BY total_amount DESC
    LIMIT 6
  )
  SELECT coalesce(
    jsonb_agg(jsonb_build_object('name', cat_name, 'amount', total_amount)),
    '[]'::jsonb
  )
  INTO v_categories
  FROM expense_cats;

  v_net_savings := v_total_income - v_operating_expenses;
  v_savings_rate := CASE
    WHEN v_total_income > 0 THEN round(((v_net_savings / v_total_income) * 100))::integer
    ELSE 0
  END;

  RETURN jsonb_build_object(
    'totalIncome', v_total_income,
    'operatingExpenses', v_operating_expenses,
    'capitalTransfers', v_capital_transfers,
    'sipContributions', v_sip_contributions,
    'debtPrincipalPayments', v_debt_principal_payments,
    'netSavings', v_net_savings,
    'savingsRate', v_savings_rate,
    'transactionCount', v_tx_count,
    'categoryBreakdown', v_categories
  );
END;
$$;
