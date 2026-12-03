import { describe, it, expect, beforeEach } from 'vitest'
import {
  reviewTransaction,
  auditTransactionsBatch,
  getTransactionAuditResult,
  markTransactionAuditVerified,
} from '../backgroundAiReviewer.js'

function makeMemoryStorage() {
  let store = {}
  return {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v) },
    removeItem: (k) => { delete store[k] },
    clear: () => { store = {} },
  }
}

describe('backgroundAiReviewer', () => {
  beforeEach(() => {
    globalThis.localStorage = makeMemoryStorage()
  })

  it('suggests fix on mismatched category and flips to verified when category matches via alias or update', () => {
    const mismatchTx = {
      id: 'tx-1',
      type: 'expense',
      amount: 450,
      date: '2026-11-30',
      note: 'Zomato biryani order',
      category_id: 'cat-other',
      categories: { name: 'Other Expense' },
    }

    const first = reviewTransaction(mismatchTx)
    expect(first.status).toBe('suggest_fix')
    expect(first.suggestedCategory).toBe('Food & Dining')

    auditTransactionsBatch([mismatchTx])
    expect(getTransactionAuditResult(mismatchTx).status).toBe('suggest_fix')

    // After updating category to an alias-matched category, cached stale audit must invalidate
    const updatedTx = {
      ...mismatchTx,
      category_id: 'cat-food',
      categories: { name: 'Restaurant' },
    }
    const afterChange = getTransactionAuditResult(updatedTx)
    expect(afterChange.status).toBe('verified')
  })

  it('honors markTransactionAuditVerified even during subsequent batch sweeps', () => {
    const tx = {
      id: 'tx-2',
      type: 'expense',
      amount: 800,
      date: '2026-11-30',
      note: 'Swiggy order',
      category_id: 'cat-misc',
      categories: { name: 'Miscellaneous' },
    }

    expect(reviewTransaction(tx).status).toBe('suggest_fix')

    markTransactionAuditVerified('tx-2', 'cat-custom', 'Weekly Living')
    const verifiedTx = {
      ...tx,
      category_id: 'cat-custom',
      categories: { name: 'Weekly Living' },
    }

    auditTransactionsBatch([verifiedTx])
    const res = getTransactionAuditResult(verifiedTx)
    expect(res.status).toBe('verified')
    expect(res.suggestedCategory).toBeUndefined()
  })

  it('suggests categories for completely uncategorized transactions as well', () => {
    const uncategorizedTx = {
      id: 'tx-3',
      type: 'expense',
      amount: 320,
      date: '2026-12-01',
      note: 'Apollo Pharmacy medicine',
      category_id: null,
      categories: null,
    }
    const res = reviewTransaction(uncategorizedTx)
    expect(res.status).toBe('suggest_fix')
    expect(res.suggestedCategory).toBe('Health & Medical')
  })
})
