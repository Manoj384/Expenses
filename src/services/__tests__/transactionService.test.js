import { describe, it, expect, vi, beforeEach } from 'vitest'

const { calls } = vi.hoisted(() => ({
  calls: [],
}))

vi.mock('../../lib/supabaseClient.js', () => ({
  supabase: {
    from(table) {
      const chain = {
        select(cols, opts) {
          calls.push({ op: 'select', table, cols, opts })
          return chain
        },
        eq(k, v) {
          calls.push({ op: 'eq', k, v })
          return chain
        },
        order(col, opts) {
          calls.push({ op: 'order', col, opts })
          return chain
        },
        or(expr) {
          calls.push({ op: 'or', expr })
          return chain
        },
        gte() { return chain },
        lte() { return chain },
        ilike() { return chain },
        range(from, to) {
          calls.push({ op: 'range', from, to })
          return Promise.resolve({ data: [], error: null, count: 0 })
        },
        limit(n) {
          calls.push({ op: 'limit', n })
          return Promise.resolve({
            data: [
              { id: 'tx-2', type: 'expense', amount: 250, date: '2026-11-30', created_at: '2026-11-30T10:00:00Z' },
              { id: 'tx-1', type: 'income', amount: 5000, date: '2026-11-29', created_at: '2026-11-29T09:00:00Z' },
            ],
            error: null,
            count: 10,
          })
        },
      }
      return chain
    },
  },
}))

import { BASE_TRANSACTION_SELECT, fetchTransactionsPage } from '../transactionService'

describe('transactionService repository & keyset cursor pagination', () => {
  beforeEach(() => {
    calls.length = 0
  })

  it('uses explicit safe columns and computes nextCursor when cursor seeking forward', async () => {
    expect(BASE_TRANSACTION_SELECT).not.toContain('receipt_url')
    expect(BASE_TRANSACTION_SELECT).not.toContain('*')

    const res = await fetchTransactionsPage({
      userId: 'user-1',
      sortBy: 'date_desc',
      pageSize: 2,
      cursor: { date: '2026-12-01', created_at: '2026-12-01T12:00:00Z' },
    })

    const orCall = calls.find((c) => c.op === 'or')
    expect(orCall?.expr).toBe('date.lt.2026-12-01,and(date.eq.2026-12-01,created_at.lt.2026-12-01T12:00:00Z)')
    expect(calls.some((c) => c.op === 'limit' && c.n === 2)).toBe(true)
    expect(res.data).toHaveLength(2)
    expect(res.nextCursor).toEqual({
      date: '2026-11-29',
      created_at: '2026-11-29T09:00:00Z',
    })
  })
})
