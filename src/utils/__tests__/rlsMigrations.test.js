import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'

describe('Supabase Migrations RLS Completeness', () => {
  const migrationsDir = path.resolve(process.cwd(), 'supabase/migrations')
  const sqlFiles = fs.readdirSync(migrationsDir).filter((f) => f.endsWith('.sql'))
  const combinedSql = sqlFiles
    .map((f) => fs.readFileSync(path.join(migrationsDir, f), 'utf8'))
    .join('\n')

  const requiredRlsTables = [
    'categories',
    'payment_methods',
    'transactions',
    'sips',
    'sip_payments',
    'debts',
    'debt_repayments',
    'mutual_funds',
    'mutual_fund_transactions',
    'goals',
    'budgets',
    'net_worth_custom_assets',
    'net_worth_history',
    'shared_splitwise_groups',
    'loans',
    'loan_installments',
    'loan_payments',
    'loan_expenses',
    'loan_prepayments',
    'loan_interest_history',
    'loan_documents',
    'loan_notes',
    'vault_notes',
    'vault_note_files',
  ]

  it('enables ROW LEVEL SECURITY on every user-owned financial table', () => {
    for (const table of requiredRlsTables) {
      const pattern = new RegExp(`ALTER\\s+TABLE\\s+(?:public\\.)?${table}\\s+ENABLE\\s+ROW\\s+LEVEL\\s+SECURITY`, 'i')
      expect(pattern.test(combinedSql), `Missing RLS enable statement for ${table}`).toBe(true)
    }
  })

  it('defines auth.uid() policies protecting net_worth_history and financial tables', () => {
    expect(/CREATE\s+POLICY\s+"net_worth_history_all"/i.test(combinedSql)).toBe(true)
    expect(/CREATE\s+POLICY\s+"debt_repayments_owner_all"/i.test(combinedSql)).toBe(true)
    expect(/auth\.uid\(\)\s*=\s*user_id/i.test(combinedSql)).toBe(true)
  })

  it('hardens 017 atomic debt RPCs with SECURITY DEFINER, FOR UPDATE locking, SELECT-only repayment RLS, and anon revocation', () => {
    const mig017 = fs.readFileSync(path.join(migrationsDir, '017_atomic_debt_operations.sql'), 'utf8')
    for (const fnName of [
      'record_debt_repayment',
      'edit_debt_repayment',
      'delete_debt_repayment',
      'reopen_debt',
      'delete_debt_record',
      'migrate_legacy_debt_repayments',
    ]) {
      expect(mig017).toContain(`CREATE OR REPLACE FUNCTION public.${fnName}`)
      expect(new RegExp(`REVOKE ALL ON FUNCTION public\\.${fnName}\\([^)]*\\) FROM PUBLIC, anon`, 'i').test(mig017)).toBe(true)
      expect(new RegExp(`GRANT EXECUTE ON FUNCTION public\\.${fnName}\\([^)]*\\) TO authenticated`, 'i').test(mig017)).toBe(true)
    }
    expect(mig017).toContain('DROP POLICY IF EXISTS "debt_repayments_owner_all" ON public.debt_repayments;')
    expect(mig017).toContain('CREATE POLICY "debt_repayments_owner_select"')
    expect(mig017).toContain('REVOKE INSERT, UPDATE, DELETE ON public.debt_repayments FROM PUBLIC, anon, authenticated;')
    expect(mig017).toContain('v_debt.status IS DISTINCT FROM \'cleared\'')
    expect(mig017).toContain('GET DIAGNOSTICS v_txn_updated = ROW_COUNT;')
    expect(mig017).toContain('FOR UPDATE;')
    expect(mig017).toContain('SET search_path = public')
  })

  it('secures 018 loan management tables, private storage bucket, unique txn link index, and atomic RPCs', () => {
    const mig018 = fs.readFileSync(path.join(migrationsDir, '018_loan_management.sql'), 'utf8')
    for (const table of [
      'loans',
      'loan_installments',
      'loan_payments',
      'loan_expenses',
      'loan_prepayments',
      'loan_interest_history',
      'loan_documents',
    ]) {
      expect(mig018).toContain(`CREATE POLICY "${table}_owner_all"`)
    }
    expect(mig018).toContain("'loan-documents'")
    expect(mig018).toContain('public = false')
    expect(mig018).toContain('idx_loan_expenses_unique_txn_id')
    expect(mig018).toContain('idx_loan_payments_unique_ref')
    for (const fnName of [
      'record_loan_emi_payment',
      'delete_loan_emi_payment',
      'record_loan_prepayment',
      'delete_loan_prepayment',
      'record_loan_interest_change',
      'delete_loan_record',
    ]) {
      expect(mig018).toContain(`CREATE OR REPLACE FUNCTION public.${fnName}`)
      expect(new RegExp(`REVOKE ALL ON FUNCTION public\\.${fnName}\\([^)]*\\) FROM PUBLIC, anon`, 'i').test(mig018)).toBe(true)
      expect(new RegExp(`GRANT EXECUTE ON FUNCTION public\\.${fnName}\\([^)]*\\) TO authenticated`, 'i').test(mig018)).toBe(true)
    }
    expect(mig018).toContain('FOR UPDATE')
    expect(mig018).toContain('SET search_path = public')
    expect(mig018).toContain("'Interest rate must be between 0%% and 100%%.'")
  })

  it('protects 019 loan notes and prevents accidental deletion of PDF/image attachments', () => {
    const mig019 = fs.readFileSync(path.join(migrationsDir, '019_loan_notes_and_protected_docs.sql'), 'utf8')
    expect(mig019).toContain('CREATE TABLE IF NOT EXISTS public.loan_notes')
    expect(mig019).toContain('CREATE POLICY "loan_notes_owner_all"')
    expect(mig019).toContain('rc.constraint_schema')
    expect(mig019).not.toContain('rc.table_schema')
    expect(mig019).toContain('ON DELETE RESTRICT')
    expect(mig019).toContain('CREATE TRIGGER trg_protect_loan_documents')
    expect(mig019).toContain('REVOKE DELETE ON public.loan_documents FROM authenticated, anon, PUBLIC;')
    expect(mig019).toContain('CREATE OR REPLACE FUNCTION public.delete_protected_loan_document')
    expect(mig019).toContain("<> 'DELETE'")
    expect(mig019).toContain('REVOKE ALL ON FUNCTION public.delete_protected_loan_document(uuid, text) FROM PUBLIC, anon')
    expect(mig019).toContain('GRANT EXECUTE ON FUNCTION public.delete_protected_loan_document(uuid, text) TO authenticated')
    expect(mig019).toContain('protected PDF/image attachment(s)')
  })

  it('secures 020 universal notes vault, multi-format 25MB buckets, and protected delete RPC', () => {
    const mig020 = fs.readFileSync(path.join(migrationsDir, '020_universal_notes_vault.sql'), 'utf8')
    expect(mig020).toContain("'notes-vault'")
    expect(mig020).toContain('26214400')
    expect(mig020).toContain('CREATE TABLE IF NOT EXISTS public.vault_notes')
    expect(mig020).toContain('CREATE TABLE IF NOT EXISTS public.vault_note_files')
    expect(mig020).toContain('ON DELETE RESTRICT')
    expect(mig020).toContain('CREATE TRIGGER trg_protect_vault_files')
    expect(mig020).toContain('REVOKE DELETE ON public.vault_note_files FROM authenticated, anon, PUBLIC;')
    expect(mig020).toContain('CREATE OR REPLACE FUNCTION public.delete_protected_vault_file')
    expect(mig020).toContain("<> 'DELETE'")
    expect(mig020).toContain('REVOKE ALL ON FUNCTION public.delete_protected_vault_file(uuid, text) FROM PUBLIC, anon')
    expect(mig020).toContain('GRANT EXECUTE ON FUNCTION public.delete_protected_vault_file(uuid, text) TO authenticated')
    expect(mig020).not.toContain('rc.table_schema')

    const mig021 = fs.readFileSync(path.join(migrationsDir, '021_vault_custom_categories.sql'), 'utf8')
    expect(mig021).toContain('vault_notes_category_length_chk')
    expect(mig021).toContain('BETWEEN 1 AND 60')
  })
})
