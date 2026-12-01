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
    expect(/auth\.uid\(\)\s*=\s*user_id/i.test(combinedSql)).toBe(true)
  })
})
