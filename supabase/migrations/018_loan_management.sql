-- =============================================================================
-- Migration 018: Comprehensive Loan Management Module
-- Tables: loans, loan_installments, loan_payments, loan_expenses,
--         loan_prepayments, loan_interest_history, loan_documents
-- Storage: Private `loan-documents` bucket with owner-only folder policies
-- Security: Strict RLS + atomic SECURITY DEFINER RPCs for multi-table updates
-- =============================================================================

-- 1. Helper trigger for updated_at timestamps
CREATE OR REPLACE FUNCTION public.set_loan_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

-- 2. public.loans
CREATE TABLE IF NOT EXISTS public.loans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  loan_name text NOT NULL CHECK (char_length(btrim(loan_name)) BETWEEN 1 AND 160),
  loan_type text NOT NULL CHECK (loan_type IN ('home', 'personal', 'vehicle', 'education', 'business', 'gold', 'other')),
  lender_name text NOT NULL CHECK (char_length(btrim(lender_name)) BETWEEN 1 AND 160),
  account_reference text,
  sanctioned_amount numeric(14, 2) NOT NULL CHECK (sanctioned_amount > 0),
  disbursed_amount numeric(14, 2) NOT NULL CHECK (disbursed_amount > 0),
  current_principal numeric(14, 2) NOT NULL CHECK (current_principal >= 0),
  interest_rate numeric(6, 3) NOT NULL CHECK (interest_rate >= 0 AND interest_rate <= 100),
  interest_type text NOT NULL DEFAULT 'fixed' CHECK (interest_type IN ('fixed', 'floating')),
  interest_method text NOT NULL DEFAULT 'reducing_monthly' CHECK (interest_method IN ('reducing_monthly', 'flat', 'zero_interest')),
  tenure_months integer NOT NULL CHECK (tenure_months >= 1 AND tenure_months <= 600),
  payment_frequency text NOT NULL DEFAULT 'monthly' CHECK (payment_frequency IN ('monthly', 'quarterly', 'biweekly')),
  emi_amount numeric(14, 2) NOT NULL CHECK (emi_amount >= 0),
  emi_manual_override boolean NOT NULL DEFAULT false,
  start_date date NOT NULL,
  disbursement_date date,
  emi_start_date date NOT NULL,
  due_day integer NOT NULL DEFAULT 5 CHECK (due_day BETWEEN 1 AND 31),
  end_date date,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'closed', 'archived')),
  notes text,
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_loans_user_status ON public.loans (user_id, status, created_at DESC);
DROP TRIGGER IF EXISTS trg_loans_updated_at ON public.loans;
CREATE TRIGGER trg_loans_updated_at BEFORE UPDATE ON public.loans
  FOR EACH ROW EXECUTE FUNCTION public.set_loan_updated_at();

-- 3. public.loan_installments
CREATE TABLE IF NOT EXISTS public.loan_installments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  loan_id uuid NOT NULL REFERENCES public.loans(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  installment_number integer NOT NULL CHECK (installment_number >= 1),
  due_date date NOT NULL,
  opening_balance numeric(14, 2) NOT NULL CHECK (opening_balance >= 0),
  emi_amount numeric(14, 2) NOT NULL CHECK (emi_amount >= 0),
  principal_component numeric(14, 2) NOT NULL CHECK (principal_component >= 0),
  interest_component numeric(14, 2) NOT NULL CHECK (interest_component >= 0),
  additional_charges numeric(14, 2) NOT NULL DEFAULT 0 CHECK (additional_charges >= 0),
  closing_balance numeric(14, 2) NOT NULL CHECK (closing_balance >= 0),
  payment_status text NOT NULL DEFAULT 'upcoming' CHECK (payment_status IN ('upcoming', 'paid', 'partial', 'overdue', 'skipped')),
  amount_paid_total numeric(14, 2) NOT NULL DEFAULT 0 CHECK (amount_paid_total >= 0),
  is_historical_locked boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (loan_id, installment_number)
);

CREATE INDEX IF NOT EXISTS idx_loan_installments_user_loan_due ON public.loan_installments (user_id, loan_id, due_date);
CREATE INDEX IF NOT EXISTS idx_loan_installments_user_status ON public.loan_installments (user_id, payment_status, due_date);
DROP TRIGGER IF EXISTS trg_loan_installments_updated_at ON public.loan_installments;
CREATE TRIGGER trg_loan_installments_updated_at BEFORE UPDATE ON public.loan_installments
  FOR EACH ROW EXECUTE FUNCTION public.set_loan_updated_at();

-- 4. public.loan_payments
CREATE TABLE IF NOT EXISTS public.loan_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  loan_id uuid NOT NULL REFERENCES public.loans(id) ON DELETE CASCADE,
  installment_id uuid REFERENCES public.loan_installments(id) ON DELETE SET NULL,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  payment_date date NOT NULL,
  amount_paid numeric(14, 2) NOT NULL CHECK (amount_paid > 0),
  principal_paid numeric(14, 2) NOT NULL DEFAULT 0 CHECK (principal_paid >= 0),
  interest_paid numeric(14, 2) NOT NULL DEFAULT 0 CHECK (interest_paid >= 0),
  late_fee numeric(14, 2) NOT NULL DEFAULT 0 CHECK (late_fee >= 0),
  payment_reference text,
  payment_method text,
  notes text,
  receipt_path text,
  transaction_id uuid REFERENCES public.transactions(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_loan_payments_user_loan_date ON public.loan_payments (user_id, loan_id, payment_date DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_loan_payments_unique_ref
  ON public.loan_payments (user_id, loan_id, lower(btrim(payment_reference)))
  WHERE payment_reference IS NOT NULL AND btrim(payment_reference) <> '';
DROP TRIGGER IF EXISTS trg_loan_payments_updated_at ON public.loan_payments;
CREATE TRIGGER trg_loan_payments_updated_at BEFORE UPDATE ON public.loan_payments
  FOR EACH ROW EXECUTE FUNCTION public.set_loan_updated_at();

-- 5. public.loan_expenses
CREATE TABLE IF NOT EXISTS public.loan_expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  loan_id uuid NOT NULL REFERENCES public.loans(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  expense_category text NOT NULL CHECK (char_length(btrim(expense_category)) BETWEEN 1 AND 80),
  description text,
  amount numeric(14, 2) NOT NULL CHECK (amount >= 0),
  tax_pct numeric(6, 2) CHECK (tax_pct IS NULL OR (tax_pct >= 0 AND tax_pct <= 100)),
  tax_amount numeric(14, 2) NOT NULL DEFAULT 0 CHECK (tax_amount >= 0),
  expense_date date NOT NULL,
  payment_method text,
  paid_to text,
  payment_source text NOT NULL DEFAULT 'paid_separately'
    CHECK (payment_source IN ('paid_separately', 'deducted_from_disbursement', 'added_to_principal', 'paid_by_other', 'waived', 'refunded')),
  payment_status text NOT NULL DEFAULT 'paid'
    CHECK (payment_status IN ('paid', 'pending', 'waived', 'refunded')),
  transaction_reference text,
  transaction_id uuid REFERENCES public.transactions(id) ON DELETE SET NULL,
  receipt_path text,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_loan_expenses_user_loan_date ON public.loan_expenses (user_id, loan_id, expense_date DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_loan_expenses_unique_txn_id
  ON public.loan_expenses (user_id, transaction_id)
  WHERE transaction_id IS NOT NULL;
DROP TRIGGER IF EXISTS trg_loan_expenses_updated_at ON public.loan_expenses;
CREATE TRIGGER trg_loan_expenses_updated_at BEFORE UPDATE ON public.loan_expenses
  FOR EACH ROW EXECUTE FUNCTION public.set_loan_updated_at();

-- 6. public.loan_prepayments
CREATE TABLE IF NOT EXISTS public.loan_prepayments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  loan_id uuid NOT NULL REFERENCES public.loans(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  payment_date date NOT NULL,
  amount numeric(14, 2) NOT NULL CHECK (amount > 0),
  charges numeric(14, 2) NOT NULL DEFAULT 0 CHECK (charges >= 0),
  adjustment_type text NOT NULL CHECK (adjustment_type IN ('reduce_tenure', 'reduce_emi', 'full_closure')),
  previous_principal numeric(14, 2),
  new_principal numeric(14, 2),
  previous_emi numeric(14, 2),
  revised_emi numeric(14, 2),
  interest_saved numeric(14, 2) NOT NULL DEFAULT 0 CHECK (interest_saved >= 0),
  tenure_saved integer NOT NULL DEFAULT 0 CHECK (tenure_saved >= 0),
  is_lender_confirmed boolean NOT NULL DEFAULT false,
  payment_reference text,
  notes text,
  receipt_path text,
  transaction_id uuid REFERENCES public.transactions(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_loan_prepayments_user_loan_date ON public.loan_prepayments (user_id, loan_id, payment_date DESC);
DROP TRIGGER IF EXISTS trg_loan_prepayments_updated_at ON public.loan_prepayments;
CREATE TRIGGER trg_loan_prepayments_updated_at BEFORE UPDATE ON public.loan_prepayments
  FOR EACH ROW EXECUTE FUNCTION public.set_loan_updated_at();

-- 7. public.loan_interest_history
CREATE TABLE IF NOT EXISTS public.loan_interest_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  loan_id uuid NOT NULL REFERENCES public.loans(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  previous_rate numeric(6, 3) NOT NULL CHECK (previous_rate >= 0 AND previous_rate <= 100),
  new_rate numeric(6, 3) NOT NULL CHECK (new_rate >= 0 AND new_rate <= 100),
  effective_date date NOT NULL,
  revised_emi numeric(14, 2) CHECK (revised_emi IS NULL OR revised_emi >= 0),
  revised_tenure integer CHECK (revised_tenure IS NULL OR (revised_tenure >= 1 AND revised_tenure <= 600)),
  bank_reference text,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_loan_interest_history_user_loan_date ON public.loan_interest_history (user_id, loan_id, effective_date DESC);
DROP TRIGGER IF EXISTS trg_loan_interest_history_updated_at ON public.loan_interest_history;
CREATE TRIGGER trg_loan_interest_history_updated_at BEFORE UPDATE ON public.loan_interest_history
  FOR EACH ROW EXECUTE FUNCTION public.set_loan_updated_at();

-- 8. public.loan_documents
CREATE TABLE IF NOT EXISTS public.loan_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  loan_id uuid NOT NULL REFERENCES public.loans(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  document_name text NOT NULL CHECK (char_length(btrim(document_name)) BETWEEN 1 AND 180),
  file_path text NOT NULL,
  document_type text NOT NULL DEFAULT 'agreement'
    CHECK (document_type IN ('agreement', 'sanction_letter', 'repayment_schedule', 'receipt', 'noc', 'rate_revision', 'other')),
  mime_type text,
  file_size bigint CHECK (file_size IS NULL OR file_size >= 0),
  uploaded_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_loan_documents_user_loan ON public.loan_documents (user_id, loan_id, uploaded_at DESC);

-- 9. Enable strict Row Level Security on every loan table
ALTER TABLE public.loans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loan_installments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loan_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loan_expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loan_prepayments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loan_interest_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loan_documents ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "loans_owner_all" ON public.loans;
CREATE POLICY "loans_owner_all" ON public.loans FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "loan_installments_owner_all" ON public.loan_installments;
CREATE POLICY "loan_installments_owner_all" ON public.loan_installments FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "loan_payments_owner_all" ON public.loan_payments;
CREATE POLICY "loan_payments_owner_all" ON public.loan_payments FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "loan_expenses_owner_all" ON public.loan_expenses;
CREATE POLICY "loan_expenses_owner_all" ON public.loan_expenses FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "loan_prepayments_owner_all" ON public.loan_prepayments;
CREATE POLICY "loan_prepayments_owner_all" ON public.loan_prepayments FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "loan_interest_history_owner_all" ON public.loan_interest_history;
CREATE POLICY "loan_interest_history_owner_all" ON public.loan_interest_history FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "loan_documents_owner_all" ON public.loan_documents;
CREATE POLICY "loan_documents_owner_all" ON public.loan_documents FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- 10. Private Storage Bucket for Loan Agreements, NOCs & Payment Receipts
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'loan-documents',
  'loan-documents',
  false,
  10485760,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = 10485760,
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

DROP POLICY IF EXISTS "LoanDocs Owner Select" ON storage.objects;
DROP POLICY IF EXISTS "LoanDocs Owner Insert" ON storage.objects;
DROP POLICY IF EXISTS "LoanDocs Owner Update" ON storage.objects;
DROP POLICY IF EXISTS "LoanDocs Owner Delete" ON storage.objects;

CREATE POLICY "LoanDocs Owner Select"
  ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'loan-documents' AND (storage.foldername(name))[1] = auth.uid()::text);

CREATE POLICY "LoanDocs Owner Insert"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'loan-documents' AND (storage.foldername(name))[1] = auth.uid()::text);

CREATE POLICY "LoanDocs Owner Update"
  ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'loan-documents' AND (storage.foldername(name))[1] = auth.uid()::text)
  WITH CHECK (bucket_id = 'loan-documents' AND (storage.foldername(name))[1] = auth.uid()::text);

CREATE POLICY "LoanDocs Owner Delete"
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'loan-documents' AND (storage.foldername(name))[1] = auth.uid()::text);

-- 11. Atomic RPC: record_loan_emi_payment
CREATE OR REPLACE FUNCTION public.record_loan_emi_payment(
  p_loan_id uuid,
  p_installment_id uuid DEFAULT NULL,
  p_payment_date date DEFAULT CURRENT_DATE,
  p_amount_paid numeric DEFAULT 0,
  p_principal_paid numeric DEFAULT 0,
  p_interest_paid numeric DEFAULT 0,
  p_late_fee numeric DEFAULT 0,
  p_payment_reference text DEFAULT NULL,
  p_payment_method text DEFAULT NULL,
  p_notes text DEFAULT NULL,
  p_log_txn boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_loan public.loans%ROWTYPE;
  v_inst public.loan_installments%ROWTYPE;
  v_payment public.loan_payments%ROWTYPE;
  v_clean_amt numeric := round(coalesce(p_amount_paid, 0)::numeric, 2);
  v_clean_principal numeric := round(GREATEST(0, coalesce(p_principal_paid, 0))::numeric, 2);
  v_clean_interest numeric := round(GREATEST(0, coalesce(p_interest_paid, 0))::numeric, 2);
  v_clean_fee numeric := round(GREATEST(0, coalesce(p_late_fee, 0))::numeric, 2);
  v_clean_ref text := NULLIF(btrim(coalesce(p_payment_reference, '')), '');
  v_new_principal numeric;
  v_new_inst_paid numeric;
  v_new_inst_status text;
  v_txn_id uuid := NULL;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;
  IF v_clean_amt <= 0 THEN
    RAISE EXCEPTION 'Payment amount must be greater than zero.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_loan FROM public.loans WHERE id = p_loan_id AND user_id = v_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Loan record not found or access denied.' USING ERRCODE = 'P0002';
  END IF;

  IF v_clean_principal > round(v_loan.current_principal, 2) THEN
    RAISE EXCEPTION 'Principal paid (%) exceeds outstanding principal (%).', v_clean_principal, round(v_loan.current_principal, 2)
      USING ERRCODE = '22023';
  END IF;

  IF p_installment_id IS NOT NULL THEN
    SELECT * INTO v_inst FROM public.loan_installments
      WHERE id = p_installment_id AND loan_id = p_loan_id AND user_id = v_user_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Installment not found or access denied.' USING ERRCODE = 'P0002';
    END IF;
  END IF;

  IF coalesce(p_log_txn, false) THEN
    INSERT INTO public.transactions (user_id, type, amount, note, date)
    VALUES (
      v_user_id,
      'expense',
      v_clean_amt,
      'Debt repayment for ' || v_loan.loan_name || CASE WHEN v_clean_ref IS NOT NULL THEN ' (Ref: ' || v_clean_ref || ')' ELSE '' END,
      coalesce(p_payment_date, CURRENT_DATE)
    )
    RETURNING id INTO v_txn_id;
  END IF;

  INSERT INTO public.loan_payments (
    loan_id, installment_id, user_id, payment_date, amount_paid, principal_paid,
    interest_paid, late_fee, payment_reference, payment_method, notes, transaction_id
  )
  VALUES (
    p_loan_id, p_installment_id, v_user_id, coalesce(p_payment_date, CURRENT_DATE),
    v_clean_amt, v_clean_principal, v_clean_interest, v_clean_fee,
    v_clean_ref, NULLIF(btrim(coalesce(p_payment_method, '')), ''), NULLIF(btrim(coalesce(p_notes, '')), ''), v_txn_id
  )
  RETURNING * INTO v_payment;

  v_new_principal := round(GREATEST(0, v_loan.current_principal - v_clean_principal), 2);
  UPDATE public.loans
  SET
    current_principal = v_new_principal,
    status = CASE WHEN v_new_principal <= 0 AND status = 'active' THEN 'completed' ELSE status END
  WHERE id = p_loan_id AND user_id = v_user_id
  RETURNING * INTO v_loan;

  IF p_installment_id IS NOT NULL THEN
    v_new_inst_paid := round(v_inst.amount_paid_total + v_clean_amt, 2);
    v_new_inst_status := CASE
      WHEN v_new_inst_paid + 0.50 >= v_inst.emi_amount THEN 'paid'
      ELSE 'partial'
    END;
    UPDATE public.loan_installments
    SET
      amount_paid_total = v_new_inst_paid,
      payment_status = v_new_inst_status,
      additional_charges = round(additional_charges + v_clean_fee, 2),
      is_historical_locked = true
    WHERE id = p_installment_id AND user_id = v_user_id
    RETURNING * INTO v_inst;
  END IF;

  RETURN jsonb_build_object(
    'loan', to_jsonb(v_loan),
    'payment', to_jsonb(v_payment),
    'installment', CASE WHEN p_installment_id IS NOT NULL THEN to_jsonb(v_inst) ELSE NULL END
  );
END;
$$;

-- 12. Atomic RPC: delete_loan_emi_payment
CREATE OR REPLACE FUNCTION public.delete_loan_emi_payment(p_payment_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_payment public.loan_payments%ROWTYPE;
  v_loan public.loans%ROWTYPE;
  v_inst public.loan_installments%ROWTYPE;
  v_restored_principal numeric;
  v_remaining_paid numeric;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_payment FROM public.loan_payments WHERE id = p_payment_id AND user_id = v_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment record not found or access denied.' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_loan FROM public.loans WHERE id = v_payment.loan_id AND user_id = v_user_id FOR UPDATE;

  IF v_payment.transaction_id IS NOT NULL THEN
    DELETE FROM public.transactions WHERE id = v_payment.transaction_id AND user_id = v_user_id;
  END IF;

  DELETE FROM public.loan_payments WHERE id = p_payment_id AND user_id = v_user_id;

  v_restored_principal := round(LEAST(GREATEST(v_loan.sanctioned_amount, v_loan.disbursed_amount), v_loan.current_principal + v_payment.principal_paid), 2);
  UPDATE public.loans
  SET
    current_principal = v_restored_principal,
    status = CASE WHEN v_restored_principal > 0 AND status = 'completed' THEN 'active' ELSE status END
  WHERE id = v_loan.id AND user_id = v_user_id
  RETURNING * INTO v_loan;

  IF v_payment.installment_id IS NOT NULL THEN
    SELECT * INTO v_inst FROM public.loan_installments WHERE id = v_payment.installment_id AND user_id = v_user_id FOR UPDATE;
    IF FOUND THEN
      SELECT coalesce(sum(amount_paid), 0) INTO v_remaining_paid
      FROM public.loan_payments WHERE installment_id = v_inst.id AND user_id = v_user_id;

      UPDATE public.loan_installments
      SET
        amount_paid_total = round(v_remaining_paid, 2),
        additional_charges = GREATEST(0, round(additional_charges - v_payment.late_fee, 2)),
        payment_status = CASE
          WHEN v_remaining_paid + 0.50 >= emi_amount THEN 'paid'
          WHEN v_remaining_paid > 0 THEN 'partial'
          WHEN due_date < CURRENT_DATE THEN 'overdue'
          ELSE 'upcoming'
        END,
        is_historical_locked = (v_remaining_paid > 0)
      WHERE id = v_inst.id AND user_id = v_user_id;
    END IF;
  END IF;

  RETURN jsonb_build_object('loan', to_jsonb(v_loan), 'deletedPaymentId', p_payment_id);
END;
$$;

-- 13. Atomic RPC: record_loan_prepayment
CREATE OR REPLACE FUNCTION public.record_loan_prepayment(
  p_loan_id uuid,
  p_payment_date date,
  p_amount numeric,
  p_charges numeric DEFAULT 0,
  p_adjustment_type text DEFAULT 'reduce_tenure',
  p_revised_emi numeric DEFAULT NULL,
  p_interest_saved numeric DEFAULT 0,
  p_tenure_saved integer DEFAULT 0,
  p_is_lender_confirmed boolean DEFAULT false,
  p_payment_reference text DEFAULT NULL,
  p_notes text DEFAULT NULL,
  p_log_txn boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_loan public.loans%ROWTYPE;
  v_prep public.loan_prepayments%ROWTYPE;
  v_clean_amt numeric := round(coalesce(p_amount, 0)::numeric, 2);
  v_clean_charges numeric := round(GREATEST(0, coalesce(p_charges, 0))::numeric, 2);
  v_new_principal numeric;
  v_txn_id uuid := NULL;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;
  IF v_clean_amt <= 0 THEN
    RAISE EXCEPTION 'Prepayment amount must be greater than zero.' USING ERRCODE = '22023';
  END IF;
  IF p_adjustment_type NOT IN ('reduce_tenure', 'reduce_emi', 'full_closure') THEN
    RAISE EXCEPTION 'Invalid prepayment adjustment type.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_loan FROM public.loans WHERE id = p_loan_id AND user_id = v_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Loan record not found or access denied.' USING ERRCODE = 'P0002';
  END IF;
  IF v_clean_amt > round(v_loan.current_principal, 2) THEN
    RAISE EXCEPTION 'Prepayment amount (%) exceeds current principal (%).', v_clean_amt, round(v_loan.current_principal, 2)
      USING ERRCODE = '22023';
  END IF;

  v_new_principal := round(GREATEST(0, v_loan.current_principal - v_clean_amt), 2);

  IF coalesce(p_log_txn, false) THEN
    INSERT INTO public.transactions (user_id, type, amount, note, date)
    VALUES (
      v_user_id,
      'expense',
      round(v_clean_amt + v_clean_charges, 2),
      'Debt repayment prepayment for ' || v_loan.loan_name,
      coalesce(p_payment_date, CURRENT_DATE)
    )
    RETURNING id INTO v_txn_id;
  END IF;

  INSERT INTO public.loan_prepayments (
    loan_id, user_id, payment_date, amount, charges, adjustment_type,
    previous_principal, new_principal, previous_emi, revised_emi,
    interest_saved, tenure_saved, is_lender_confirmed, payment_reference, notes, transaction_id
  )
  VALUES (
    p_loan_id, v_user_id, coalesce(p_payment_date, CURRENT_DATE), v_clean_amt, v_clean_charges,
    p_adjustment_type, v_loan.current_principal, v_new_principal, v_loan.emi_amount,
    p_revised_emi, round(GREATEST(0, coalesce(p_interest_saved, 0)), 2),
    GREATEST(0, coalesce(p_tenure_saved, 0)), coalesce(p_is_lender_confirmed, false),
    NULLIF(btrim(coalesce(p_payment_reference, '')), ''), NULLIF(btrim(coalesce(p_notes, '')), ''), v_txn_id
  )
  RETURNING * INTO v_prep;

  UPDATE public.loans
  SET
    current_principal = v_new_principal,
    emi_amount = CASE
      WHEN p_adjustment_type = 'reduce_emi' AND p_revised_emi IS NOT NULL AND p_revised_emi >= 0 THEN round(p_revised_emi, 2)
      ELSE emi_amount
    END,
    status = CASE WHEN v_new_principal <= 0 OR p_adjustment_type = 'full_closure' THEN 'completed' ELSE status END
  WHERE id = p_loan_id AND user_id = v_user_id
  RETURNING * INTO v_loan;

  RETURN jsonb_build_object('loan', to_jsonb(v_loan), 'prepayment', to_jsonb(v_prep));
END;
$$;

-- 14. Atomic RPC: delete_loan_prepayment
CREATE OR REPLACE FUNCTION public.delete_loan_prepayment(p_prepayment_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_prep public.loan_prepayments%ROWTYPE;
  v_loan public.loans%ROWTYPE;
  v_restored_principal numeric;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_prep FROM public.loan_prepayments WHERE id = p_prepayment_id AND user_id = v_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Prepayment record not found or access denied.' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_loan FROM public.loans WHERE id = v_prep.loan_id AND user_id = v_user_id FOR UPDATE;

  IF v_prep.transaction_id IS NOT NULL THEN
    DELETE FROM public.transactions WHERE id = v_prep.transaction_id AND user_id = v_user_id;
  END IF;

  DELETE FROM public.loan_prepayments WHERE id = p_prepayment_id AND user_id = v_user_id;

  v_restored_principal := round(v_loan.current_principal + v_prep.amount, 2);
  UPDATE public.loans
  SET
    current_principal = v_restored_principal,
    emi_amount = CASE
      WHEN v_prep.adjustment_type = 'reduce_emi' AND v_prep.previous_emi IS NOT NULL THEN v_prep.previous_emi
      ELSE emi_amount
    END,
    status = CASE WHEN v_restored_principal > 0 AND status IN ('completed', 'closed') THEN 'active' ELSE status END
  WHERE id = v_loan.id AND user_id = v_user_id
  RETURNING * INTO v_loan;

  RETURN jsonb_build_object('loan', to_jsonb(v_loan), 'deletedPrepaymentId', p_prepayment_id);
END;
$$;

-- 15. Atomic RPC: record_loan_interest_change
CREATE OR REPLACE FUNCTION public.record_loan_interest_change(
  p_loan_id uuid,
  p_new_rate numeric,
  p_effective_date date,
  p_revised_emi numeric DEFAULT NULL,
  p_revised_tenure integer DEFAULT NULL,
  p_bank_reference text DEFAULT NULL,
  p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_loan public.loans%ROWTYPE;
  v_hist public.loan_interest_history%ROWTYPE;
  v_clean_rate numeric := round(coalesce(p_new_rate, 0)::numeric, 3);
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;
  IF v_clean_rate < 0 OR v_clean_rate > 100 THEN
    RAISE EXCEPTION 'Interest rate must be between 0%% and 100%%.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_loan FROM public.loans WHERE id = p_loan_id AND user_id = v_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Loan record not found or access denied.' USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.loan_interest_history (
    loan_id, user_id, previous_rate, new_rate, effective_date,
    revised_emi, revised_tenure, bank_reference, notes
  )
  VALUES (
    p_loan_id, v_user_id, v_loan.interest_rate, v_clean_rate,
    coalesce(p_effective_date, CURRENT_DATE), p_revised_emi, p_revised_tenure,
    NULLIF(btrim(coalesce(p_bank_reference, '')), ''), NULLIF(btrim(coalesce(p_notes, '')), '')
  )
  RETURNING * INTO v_hist;

  UPDATE public.loans
  SET
    interest_rate = v_clean_rate,
    interest_type = 'floating',
    emi_amount = CASE WHEN p_revised_emi IS NOT NULL AND p_revised_emi >= 0 THEN round(p_revised_emi, 2) ELSE emi_amount END,
    tenure_months = CASE WHEN p_revised_tenure IS NOT NULL AND p_revised_tenure >= 1 THEN p_revised_tenure ELSE tenure_months END
  WHERE id = p_loan_id AND user_id = v_user_id
  RETURNING * INTO v_loan;

  RETURN jsonb_build_object('loan', to_jsonb(v_loan), 'historyEntry', to_jsonb(v_hist));
END;
$$;

-- 16. Atomic RPC: delete_loan_record (archive or permanent delete with orphan cleanup)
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

REVOKE ALL ON FUNCTION public.record_loan_emi_payment(uuid, uuid, date, numeric, numeric, numeric, numeric, text, text, text, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.delete_loan_emi_payment(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.record_loan_prepayment(uuid, date, numeric, numeric, text, numeric, numeric, integer, boolean, text, text, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.delete_loan_prepayment(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.record_loan_interest_change(uuid, numeric, date, numeric, integer, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.delete_loan_record(uuid, boolean) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.record_loan_emi_payment(uuid, uuid, date, numeric, numeric, numeric, numeric, text, text, text, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_loan_emi_payment(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_loan_prepayment(uuid, date, numeric, numeric, text, numeric, numeric, integer, boolean, text, text, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_loan_prepayment(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_loan_interest_change(uuid, numeric, date, numeric, integer, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_loan_record(uuid, boolean) TO authenticated;
