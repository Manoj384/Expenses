-- =============================================================================
-- Migration 017: Atomic Debt Repayments, Extended Debt Metadata & RLS Hardening
-- Guarantees ACID consistency across debts, debt_repayments, and linked
-- transactions inside authenticated PostgreSQL SECURITY DEFINER RPCs.
-- =============================================================================

-- 1. Extend public.debts with institution, interest_rate, start_date & reopen tracking
ALTER TABLE public.debts
  ADD COLUMN IF NOT EXISTS institution text,
  ADD COLUMN IF NOT EXISTS interest_rate numeric(6, 2),
  ADD COLUMN IF NOT EXISTS start_date date,
  ADD COLUMN IF NOT EXISTS reopened_at timestamptz,
  ADD COLUMN IF NOT EXISTS reopened_outstanding numeric(14, 2);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'debts_interest_rate_range_check'
  ) THEN
    ALTER TABLE public.debts
      ADD CONSTRAINT debts_interest_rate_range_check
      CHECK (interest_rate IS NULL OR (interest_rate >= 0 AND interest_rate <= 100));
  END IF;
END $$;

-- 2. Extend public.debt_repayments with updated_at, legacy_client_id, and txn lookup index
ALTER TABLE public.debt_repayments
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS legacy_client_id text;

CREATE INDEX IF NOT EXISTS idx_debt_repayments_txn_id
  ON public.debt_repayments (txn_id)
  WHERE txn_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_debt_repayments_user_debt_legacy_id
  ON public.debt_repayments (user_id, debt_id, legacy_client_id)
  WHERE legacy_client_id IS NOT NULL;

-- Ensure RLS remains strictly enforced on both tables
ALTER TABLE public.debts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.debt_repayments ENABLE ROW LEVEL SECURITY;

-- Restrict authenticated clients to SELECT-only on debt_repayments; all writes must go through validated SECURITY DEFINER RPCs
DROP POLICY IF EXISTS "debt_repayments_owner_all" ON public.debt_repayments;
DROP POLICY IF EXISTS "debt_repayments_owner_select" ON public.debt_repayments;
CREATE POLICY "debt_repayments_owner_select"
  ON public.debt_repayments FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

REVOKE INSERT, UPDATE, DELETE ON public.debt_repayments FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.debt_repayments TO authenticated;

-- 3. Atomic RPC: record_debt_repayment
DROP FUNCTION IF EXISTS public.record_debt_repayment(uuid, numeric, timestamptz, text, boolean);
DROP FUNCTION IF EXISTS public.record_debt_repayment(uuid, numeric, timestamptz, text, boolean, date);
CREATE OR REPLACE FUNCTION public.record_debt_repayment(
  p_debt_id uuid,
  p_amount numeric,
  p_paid_at timestamptz DEFAULT now(),
  p_notes text DEFAULT '',
  p_log_txn boolean DEFAULT true,
  p_txn_date date DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_debt public.debts%ROWTYPE;
  v_clean_amt numeric;
  v_new_outstanding numeric;
  v_is_settlement boolean;
  v_is_lent boolean;
  v_clean_notes text;
  v_txn_note text;
  v_txn_type text;
  v_txn_id uuid := NULL;
  v_rep public.debt_repayments%ROWTYPE;
  v_paid_ts timestamptz := coalesce(p_paid_at, now());
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  v_clean_amt := round(coalesce(p_amount, 0)::numeric, 2);
  IF v_clean_amt <= 0 THEN
    RAISE EXCEPTION 'Repayment amount must be greater than zero.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_debt
  FROM public.debts
  WHERE id = p_debt_id AND user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Debt record not found or access denied.' USING ERRCODE = 'P0002';
  END IF;

  IF coalesce(v_debt.status, 'active') = 'cleared' OR round(v_debt.outstanding, 2) <= 0 THEN
    RAISE EXCEPTION 'This record is already settled. Reopen it before logging new payments.' USING ERRCODE = '22023';
  END IF;

  IF v_clean_amt > round(v_debt.outstanding, 2) THEN
    RAISE EXCEPTION 'Amount (%) exceeds remaining balance (%).', v_clean_amt, round(v_debt.outstanding, 2)
      USING ERRCODE = '22023';
  END IF;

  v_new_outstanding := round(GREATEST(0, v_debt.outstanding - v_clean_amt), 2);
  v_is_settlement := (v_new_outstanding <= 0);
  v_is_lent := (lower(coalesce(v_debt.debt_type, 'personal')) = 'lent');
  v_clean_notes := btrim(coalesce(p_notes, ''));

  UPDATE public.debts
  SET
    outstanding = v_new_outstanding,
    status = CASE WHEN v_is_settlement THEN 'cleared' ELSE 'active' END,
    cleared_at = CASE WHEN v_is_settlement THEN now() ELSE NULL END
  WHERE id = v_debt.id AND user_id = v_user_id
  RETURNING * INTO v_debt;

  IF coalesce(p_log_txn, true) THEN
    v_txn_type := CASE WHEN v_is_lent THEN 'transfer' ELSE 'expense' END;
    v_txn_note := CASE
      WHEN v_is_lent THEN
        'Money collected from ' || v_debt.name || CASE WHEN v_clean_notes <> '' THEN ' (' || v_clean_notes || ')' ELSE '' END
      ELSE
        'Debt repayment for ' || v_debt.name || CASE WHEN v_clean_notes <> '' THEN ' (' || v_clean_notes || ')' ELSE '' END
    END;

    INSERT INTO public.transactions (user_id, type, amount, note, date, created_at)
    VALUES (
      v_user_id,
      v_txn_type,
      v_clean_amt,
      v_txn_note,
      coalesce(p_txn_date, (v_paid_ts AT TIME ZONE 'UTC')::date),
      v_paid_ts
    )
    RETURNING id INTO v_txn_id;
  END IF;

  INSERT INTO public.debt_repayments (
    user_id,
    debt_id,
    amount,
    notes,
    paid_at,
    is_settlement,
    new_outstanding,
    txn_id,
    updated_at
  )
  VALUES (
    v_user_id,
    v_debt.id,
    v_clean_amt,
    CASE
      WHEN v_clean_notes <> '' THEN v_clean_notes
      WHEN v_is_settlement THEN CASE WHEN v_is_lent THEN 'Full Collection / Settled' ELSE 'Full Settlement / Cleared' END
      ELSE CASE WHEN v_is_lent THEN 'Partial Collection' ELSE 'Partial Repayment' END
    END,
    v_paid_ts,
    v_is_settlement,
    v_new_outstanding,
    v_txn_id,
    now()
  )
  RETURNING * INTO v_rep;

  RETURN jsonb_build_object(
    'debt', to_jsonb(v_debt),
    'repayment', to_jsonb(v_rep),
    'transactionId', v_txn_id
  );
END;
$$;

-- 4. Atomic RPC: edit_debt_repayment
DROP FUNCTION IF EXISTS public.edit_debt_repayment(uuid, uuid, numeric, timestamptz, text);
DROP FUNCTION IF EXISTS public.edit_debt_repayment(uuid, uuid, numeric, timestamptz, text, date);
CREATE OR REPLACE FUNCTION public.edit_debt_repayment(
  p_debt_id uuid,
  p_repayment_id uuid,
  p_amount numeric,
  p_paid_at timestamptz,
  p_notes text DEFAULT '',
  p_txn_date date DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_debt public.debts%ROWTYPE;
  v_rep public.debt_repayments%ROWTYPE;
  v_new_amt numeric;
  v_diff numeric;
  v_new_outstanding numeric;
  v_is_settlement boolean;
  v_is_lent boolean;
  v_clean_notes text;
  v_txn_note text;
  v_paid_ts timestamptz := coalesce(p_paid_at, now());
  v_txn_updated integer := 0;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  v_new_amt := round(coalesce(p_amount, 0)::numeric, 2);
  IF v_new_amt <= 0 THEN
    RAISE EXCEPTION 'Repayment amount must be greater than zero.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_debt
  FROM public.debts
  WHERE id = p_debt_id AND user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Debt record not found or access denied.' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_rep
  FROM public.debt_repayments
  WHERE id = p_repayment_id AND debt_id = p_debt_id AND user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Repayment record not found or access denied.' USING ERRCODE = 'P0002';
  END IF;

  v_diff := round(v_new_amt - v_rep.amount, 2);
  v_new_outstanding := round(v_debt.outstanding - v_diff, 2);

  IF v_new_outstanding < 0 THEN
    RAISE EXCEPTION 'Edited payment exceeds available remaining balance.' USING ERRCODE = '22023';
  END IF;

  IF v_new_outstanding > round(v_debt.principal, 2) THEN
    RAISE EXCEPTION 'Edited payment cannot raise outstanding balance above original principal (%).', round(v_debt.principal, 2)
      USING ERRCODE = '22023';
  END IF;

  v_is_settlement := (v_new_outstanding <= 0);
  v_is_lent := (lower(coalesce(v_debt.debt_type, 'personal')) = 'lent');
  v_clean_notes := btrim(coalesce(p_notes, ''));

  UPDATE public.debts
  SET
    outstanding = v_new_outstanding,
    status = CASE WHEN v_is_settlement THEN 'cleared' ELSE 'active' END,
    cleared_at = CASE WHEN v_is_settlement THEN coalesce(v_debt.cleared_at, now()) ELSE NULL END
  WHERE id = v_debt.id AND user_id = v_user_id
  RETURNING * INTO v_debt;

  UPDATE public.debt_repayments
  SET
    amount = v_new_amt,
    notes = v_clean_notes,
    paid_at = v_paid_ts,
    is_settlement = v_is_settlement,
    new_outstanding = v_new_outstanding,
    updated_at = now()
  WHERE id = v_rep.id AND user_id = v_user_id
  RETURNING * INTO v_rep;

  IF v_rep.txn_id IS NOT NULL THEN
    v_txn_note := CASE
      WHEN v_is_lent THEN
        'Money collected from ' || v_debt.name || CASE WHEN v_clean_notes <> '' THEN ' (' || v_clean_notes || ')' ELSE '' END
      ELSE
        'Debt repayment for ' || v_debt.name || CASE WHEN v_clean_notes <> '' THEN ' (' || v_clean_notes || ')' ELSE '' END
    END;

    UPDATE public.transactions
    SET
      amount = v_new_amt,
      note = v_txn_note,
      date = coalesce(p_txn_date, (v_paid_ts AT TIME ZONE 'UTC')::date)
    WHERE id = v_rep.txn_id AND user_id = v_user_id;

    GET DIAGNOSTICS v_txn_updated = ROW_COUNT;
    IF v_txn_updated <> 1 THEN
      RAISE EXCEPTION 'Linked transaction (%) no longer exists or could not be updated. Revert this repayment instead.', v_rep.txn_id
        USING ERRCODE = 'P0002';
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'debt', to_jsonb(v_debt),
    'repayment', to_jsonb(v_rep)
  );
END;
$$;

-- 5. Atomic RPC: delete_debt_repayment
DROP FUNCTION IF EXISTS public.delete_debt_repayment(uuid, uuid);
CREATE OR REPLACE FUNCTION public.delete_debt_repayment(
  p_debt_id uuid,
  p_repayment_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_debt public.debts%ROWTYPE;
  v_rep public.debt_repayments%ROWTYPE;
  v_restored numeric;
  v_new_status text;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_debt
  FROM public.debts
  WHERE id = p_debt_id AND user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Debt record not found or access denied.' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_rep
  FROM public.debt_repayments
  WHERE id = p_repayment_id AND debt_id = p_debt_id AND user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Repayment record not found or access denied.' USING ERRCODE = 'P0002';
  END IF;

  v_restored := LEAST(round(v_debt.principal, 2), round(v_debt.outstanding + v_rep.amount, 2));
  v_new_status := CASE WHEN v_restored > 0 THEN 'active' ELSE 'cleared' END;

  UPDATE public.debts
  SET
    outstanding = v_restored,
    status = v_new_status,
    cleared_at = CASE WHEN v_new_status = 'cleared' THEN v_debt.cleared_at ELSE NULL END
  WHERE id = v_debt.id AND user_id = v_user_id
  RETURNING * INTO v_debt;

  IF v_rep.txn_id IS NOT NULL THEN
    DELETE FROM public.transactions
    WHERE id = v_rep.txn_id AND user_id = v_user_id;
  END IF;

  DELETE FROM public.debt_repayments
  WHERE id = v_rep.id AND debt_id = p_debt_id AND user_id = v_user_id;

  RETURN jsonb_build_object(
    'debt', to_jsonb(v_debt),
    'revertedAmount', v_rep.amount
  );
END;
$$;

-- 6. Atomic RPC: reopen_debt
DROP FUNCTION IF EXISTS public.reopen_debt(uuid, numeric);
CREATE OR REPLACE FUNCTION public.reopen_debt(
  p_debt_id uuid,
  p_new_outstanding numeric
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_debt public.debts%ROWTYPE;
  v_clean_amt numeric;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  v_clean_amt := round(coalesce(p_new_outstanding, 0)::numeric, 2);
  IF v_clean_amt <= 0 THEN
    RAISE EXCEPTION 'Reopened balance must be greater than zero.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_debt
  FROM public.debts
  WHERE id = p_debt_id AND user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Debt record not found or access denied.' USING ERRCODE = 'P0002';
  END IF;

  IF v_debt.status IS DISTINCT FROM 'cleared' THEN
    RAISE EXCEPTION 'Only settled debts (status = cleared) can be reopened.' USING ERRCODE = '22023';
  END IF;

  IF v_clean_amt > round(v_debt.principal, 2) THEN
    RAISE EXCEPTION 'Reopened balance cannot exceed original principal (%).', round(v_debt.principal, 2)
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.debts
  SET
    outstanding = v_clean_amt,
    status = 'active',
    cleared_at = NULL,
    reopened_at = now(),
    reopened_outstanding = v_clean_amt
  WHERE id = v_debt.id AND user_id = v_user_id
  RETURNING * INTO v_debt;

  RETURN jsonb_build_object('debt', to_jsonb(v_debt));
END;
$$;

-- 7. Atomic RPC: delete_debt_record (eliminates orphaned transactions cleanly)
DROP FUNCTION IF EXISTS public.delete_debt_record(uuid, boolean);
CREATE OR REPLACE FUNCTION public.delete_debt_record(
  p_debt_id uuid,
  p_delete_linked_txns boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_debt public.debts%ROWTYPE;
  v_txn_ids uuid[];
  v_deleted_txns integer := 0;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_debt
  FROM public.debts
  WHERE id = p_debt_id AND user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Debt record not found or access denied.' USING ERRCODE = 'P0002';
  END IF;

  IF coalesce(p_delete_linked_txns, true) THEN
    SELECT array_agg(txn_id)
    INTO v_txn_ids
    FROM public.debt_repayments
    WHERE debt_id = p_debt_id AND user_id = v_user_id AND txn_id IS NOT NULL;

    IF v_txn_ids IS NOT NULL AND array_length(v_txn_ids, 1) > 0 THEN
      DELETE FROM public.transactions
      WHERE user_id = v_user_id AND id = ANY(v_txn_ids);
      GET DIAGNOSTICS v_deleted_txns = ROW_COUNT;
    END IF;
  END IF;

  DELETE FROM public.debts
  WHERE id = p_debt_id AND user_id = v_user_id;

  RETURN jsonb_build_object(
    'deletedDebtId', p_debt_id,
    'deletedLinkedTransactions', v_deleted_txns
  );
END;
$$;

-- 8. Server-side RPC: migrate_legacy_debt_repayments
-- Handles legacy localStorage migration safely without granting client INSERT on debt_repayments.
DROP FUNCTION IF EXISTS public.migrate_legacy_debt_repayments(uuid, jsonb);
CREATE OR REPLACE FUNCTION public.migrate_legacy_debt_repayments(
  p_debt_id uuid,
  p_entries jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_debt public.debts%ROWTYPE;
  v_entry jsonb;
  v_legacy_id text;
  v_amount numeric;
  v_notes text;
  v_paid_at timestamptz;
  v_local_date text;
  v_is_settlement boolean;
  v_new_outstanding numeric;
  v_raw_txn text;
  v_txn_id uuid;
  v_exists boolean;
  v_inserted integer := 0;
  v_skipped integer := 0;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  IF jsonb_typeof(coalesce(p_entries, '[]'::jsonb)) <> 'array' THEN
    RAISE EXCEPTION 'p_entries must be a JSON array.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_debt
  FROM public.debts
  WHERE id = p_debt_id AND user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Debt record not found or access denied.' USING ERRCODE = 'P0002';
  END IF;

  FOR v_entry IN SELECT * FROM jsonb_array_elements(coalesce(p_entries, '[]'::jsonb))
  LOOP
    v_amount := round(coalesce(NULLIF(v_entry->>'amount', '')::numeric, 0), 2);
    IF v_amount <= 0 THEN
      v_skipped := v_skipped + 1;
      CONTINUE;
    END IF;

    v_legacy_id := NULLIF(btrim(coalesce(v_entry->>'legacy_id', '')), '');
    v_notes := coalesce(btrim(v_entry->>'notes'), 'Migrated repayment record');
    IF v_notes = '' THEN
      v_notes := 'Migrated repayment record';
    END IF;

    v_paid_at := coalesce(NULLIF(v_entry->>'paid_at', '')::timestamptz, now());
    v_local_date := NULLIF(btrim(coalesce(v_entry->>'local_date', '')), '');
    v_is_settlement := coalesce((v_entry->>'is_settlement')::boolean, false);
    v_new_outstanding := GREATEST(0, round(coalesce(NULLIF(v_entry->>'new_outstanding', '')::numeric, 0), 2));

    v_raw_txn := NULLIF(btrim(coalesce(v_entry->>'txn_id', '')), '');
    v_txn_id := NULL;
    IF v_raw_txn ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-5][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$' THEN
      SELECT id INTO v_txn_id
      FROM public.transactions
      WHERE id = v_raw_txn::uuid AND user_id = v_user_id;
    END IF;

    v_exists := false;
    IF v_txn_id IS NOT NULL THEN
      SELECT EXISTS (
        SELECT 1 FROM public.debt_repayments
        WHERE user_id = v_user_id AND debt_id = p_debt_id AND txn_id = v_txn_id
      ) INTO v_exists;
    END IF;

    IF NOT v_exists AND v_legacy_id IS NOT NULL THEN
      -- Primary idempotency key: stable legacy repayment ID (allows identical-day/amount/note payments with distinct IDs)
      SELECT EXISTS (
        SELECT 1 FROM public.debt_repayments
        WHERE user_id = v_user_id AND debt_id = p_debt_id AND legacy_client_id = v_legacy_id
      ) INTO v_exists;
    ELSIF NOT v_exists THEN
      -- Fallback deduplication only for un-IDed legacy rows
      SELECT EXISTS (
        SELECT 1 FROM public.debt_repayments
        WHERE user_id = v_user_id
          AND debt_id = p_debt_id
          AND round(amount, 2) = v_amount
          AND lower(btrim(coalesce(notes, ''))) = lower(v_notes)
          AND (
            (v_local_date IS NOT NULL AND to_char((paid_at AT TIME ZONE 'UTC')::date, 'YYYY-MM-DD') = v_local_date)
            OR (paid_at AT TIME ZONE 'UTC')::date = (v_paid_at AT TIME ZONE 'UTC')::date
          )
      ) INTO v_exists;
    END IF;

    IF v_exists THEN
      v_skipped := v_skipped + 1;
      CONTINUE;
    END IF;

    INSERT INTO public.debt_repayments (
      user_id,
      debt_id,
      amount,
      notes,
      paid_at,
      is_settlement,
      new_outstanding,
      txn_id,
      legacy_client_id,
      updated_at
    )
    VALUES (
      v_user_id,
      p_debt_id,
      v_amount,
      v_notes,
      v_paid_at,
      v_is_settlement,
      v_new_outstanding,
      v_txn_id,
      v_legacy_id,
      now()
    )
    ON CONFLICT DO NOTHING;

    v_inserted := v_inserted + 1;
  END LOOP;

  RETURN jsonb_build_object(
    'insertedCount', v_inserted,
    'skippedCount', v_skipped
  );
END;
$$;

REVOKE ALL ON FUNCTION public.record_debt_repayment(uuid, numeric, timestamptz, text, boolean, date) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.edit_debt_repayment(uuid, uuid, numeric, timestamptz, text, date) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.delete_debt_repayment(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.reopen_debt(uuid, numeric) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.delete_debt_record(uuid, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.migrate_legacy_debt_repayments(uuid, jsonb) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.record_debt_repayment(uuid, numeric, timestamptz, text, boolean, date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.edit_debt_repayment(uuid, uuid, numeric, timestamptz, text, date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_debt_repayment(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reopen_debt(uuid, numeric) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_debt_record(uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.migrate_legacy_debt_repayments(uuid, jsonb) TO authenticated;
