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
})
