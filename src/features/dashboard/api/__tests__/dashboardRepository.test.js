import { describe, it, expect, vi, beforeEach } from 'vitest'

const { capturedSelects } = vi.hoisted(() => ({
  capturedSelects: [],
}))

vi.mock('../../../../lib/supabaseClient', () => ({
  supabase: {
    from(table) {
      const chain = {
        select(cols) {
          capturedSelects.push({ table, cols })
          return chain
        },
        eq() { return chain },
        neq() { return chain },
        gte() { return chain },
        order() { return chain },
        limit() { return Promise.resolve({ data: [], error: null, count: 0 }) },
        then(resolve) {
          return Promise.resolve({ data: [], error: null, count: 0 }).then(resolve)
        },
      }
      return chain
    },
    rpc: vi.fn().mockResolvedValue({ data: null, error: null }),
  },
}))

import { fetchDashboardWorkspaceData } from '../dashboardRepository'

describe('dashboardRepository schema column safety', () => {
  beforeEach(() => {
    capturedSelects.length = 0
  })

  it('never selects nonexistent columns such as transactions.receipt_url or debts.due_date', async () => {
    await fetchDashboardWorkspaceData('user-1')

    const txSelects = capturedSelects.filter((q) => q.table === 'transactions')
    expect(txSelects.length).toBeGreaterThanOrEqual(2)
    txSelects.forEach(({ cols }) => {
      expect(cols).not.toContain('receipt_url')
    })

    const debtSelects = capturedSelects.filter((q) => q.table === 'debts')
    expect(debtSelects).toHaveLength(1)
    expect(debtSelects[0].cols).not.toContain('due_date')
    expect(debtSelects[0].cols).toContain('due_day')
    expect(debtSelects[0].cols).toContain('target_date')
  })
})
