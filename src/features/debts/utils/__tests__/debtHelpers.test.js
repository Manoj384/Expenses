import { describe, it, expect, beforeEach } from 'vitest'
import {
  calculateDebtOverviewMetrics,
  getRepaymentProgress,
  getNextDueDateInfo,
  filterAndSortDebts,
  validateDebtForm,
  buildDebtPayload,
} from '../debtHelpers'

function createMemoryStorage() {
  const store = new Map()
  return {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear(),
  }
}

describe('debtHelpers', () => {
  beforeEach(() => {
    const localStorage = createMemoryStorage()
    globalThis.window = { localStorage }
    globalThis.localStorage = localStorage
  })

  const sampleDebts = [
    {
      id: 'd1',
      name: 'HDFC Personal Loan',
      person_name: 'HDFC RM',
      institution: 'HDFC Bank',
      debt_type: 'bank',
      principal: 200000,
      outstanding: 120000,
      emi: 8500,
      due_day: 5,
      interest_rate: 11.2,
      notes: 'Salary account loan',
      status: 'active',
      created_at: '2026-01-10T10:00:00Z',
    },
    {
      id: 'd2',
      name: 'SBI Credit Card EMI',
      person_name: '',
      institution: 'SBI Card',
      debt_type: 'card',
      principal: 50000,
      outstanding: 41000,
      emi: 4200,
      due_day: 20,
      interest_rate: 16.5,
      notes: 'Laptop EMI',
      status: 'active',
      created_at: '2026-02-15T10:00:00Z',
    },
    {
      id: 'd3',
      name: 'Trip Advance — Rohan',
      person_name: 'Rohan Sharma',
      debt_type: 'lent',
      principal: 15000,
      outstanding: 10000,
      emi: 0,
      target_date: '2026-12-25',
      notes: 'Goa booking',
      status: 'active',
      created_at: '2026-03-01T10:00:00Z',
    },
    {
      id: 'd4',
      name: 'Old Bike Loan',
      institution: 'Axis Bank',
      debt_type: 'bank',
      principal: 80000,
      outstanding: 0,
      emi: 3000,
      status: 'cleared',
      created_at: '2025-01-01T10:00:00Z',
    },
  ]

  describe('calculateDebtOverviewMetrics', () => {
    it('separates active borrowings, money lent, EMIs, and settled records cleanly without fabricating historical change', () => {
      const metrics = calculateDebtOverviewMetrics(sampleDebts, [])
      expect(metrics.totalBorrowedOutstanding).toBe(161000)
      expect(metrics.activeBorrowedCount).toBe(2)
      expect(metrics.monthlyEmiCommitment).toBe(12700)
      expect(metrics.emiActiveCount).toBe(2)
      expect(metrics.totalMoneyLent).toBe(10000)
      expect(metrics.activeLentCount).toBe(1)
      expect(metrics.settledCount).toBe(1)
      expect(metrics.settledPrincipalTotal).toBe(80000)
      expect(metrics.monthlyChange).toBeNull()
    })

    it('computes monthlyChange strictly from real borrowed repayment records when available', () => {
      const now = new Date(2026, 11, 2) // Dec 2, 2026
      const repayments = [
        { id: 'r1', debt_id: 'd1', amount: 8500, paid_at: '2026-12-01T10:00:00Z' },
        { id: 'r2', debt_id: 'd2', amount: 4200, paid_at: '2026-11-18T10:00:00Z' },
        // Lent collection should NOT count toward borrowed repayment comparison
        { id: 'r3', debt_id: 'd3', amount: 5000, paid_at: '2026-12-01T10:00:00Z' },
      ]
      const metrics = calculateDebtOverviewMetrics(sampleDebts, repayments, now)
      expect(metrics.monthlyChange).toEqual({
        paidThisMonth: 8500,
        paidPrevMonth: 4200,
        deltaPaid: 4300,
      })
    })
  })

  describe('getRepaymentProgress', () => {
    it('clamps percentages between 0 and 100 safely', () => {
      expect(getRepaymentProgress({ principal: 10000, outstanding: 2500 })).toEqual({
        pct: 75,
        paidOrCollected: 7500,
        remaining: 2500,
      })
      expect(getRepaymentProgress({ principal: 10000, outstanding: 15000 }).pct).toBe(0)
      expect(getRepaymentProgress({ principal: 10000, outstanding: -500 }).pct).toBe(100)
      expect(getRepaymentProgress({ principal: 0, outstanding: 0 }).pct).toBe(0)
    })
  })

  describe('getNextDueDateInfo', () => {
    it('clamps due_day 31 in short months and flags upcoming due dates', () => {
      const febNow = new Date(2026, 1, 25) // Feb 25, 2026
      const info = getNextDueDateInfo({ status: 'active', outstanding: 5000, due_day: 31 }, febNow)
      expect(info.hasDue).toBe(true)
      expect(info.date.getDate()).toBe(28)
      expect(info.daysUntil).toBe(3)
      expect(info.isDueSoon).toBe(true)
    })

    it('returns Settled for cleared debts', () => {
      const info = getNextDueDateInfo({ status: 'cleared', outstanding: 0, due_day: 5 })
      expect(info.hasDue).toBe(false)
      expect(info.label).toBe('Settled')
    })
  })

  describe('filterAndSortDebts', () => {
    it('searches across name, person, institution, and notes and applies category filter', () => {
      const byInstitution = filterAndSortDebts(sampleDebts, {
        tabFilter: 'active',
        searchQuery: 'hdfc',
      })
      expect(byInstitution.map((d) => d.id)).toEqual(['d1'])

      const byNotes = filterAndSortDebts(sampleDebts, {
        tabFilter: 'all',
        searchQuery: 'goa',
      })
      expect(byNotes.map((d) => d.id)).toEqual(['d3'])

      const byCardCategory = filterAndSortDebts(sampleDebts, {
        tabFilter: 'active',
        categoryFilter: 'card',
      })
      expect(byCardCategory.map((d) => d.id)).toEqual(['d2'])
    })

    it('sorts across EMI, outstanding, and created_at modes cleanly', () => {
      const emiAsc = filterAndSortDebts(sampleDebts, {
        tabFilter: 'active',
        sortBy: 'emi_asc',
      })
      expect(emiAsc.map((d) => d.id)).toEqual(['d2', 'd1'])

      const newest = filterAndSortDebts(sampleDebts, {
        tabFilter: 'all',
        sortBy: 'newest',
      })
      expect(newest.map((d) => d.id)).toEqual(['d3', 'd2', 'd1', 'd4'])
    })
  })

  describe('validateDebtForm & buildDebtPayload', () => {
    it('rejects outstanding greater than principal and invalid date ordering', () => {
      const badOutstanding = validateDebtForm({
        name: 'Car Loan',
        debt_type: 'bank',
        principal: '100000',
        outstanding: '120000',
        emi: '5000',
      })
      expect(badOutstanding.valid).toBe(false)
      expect(badOutstanding.fieldErrors.outstanding).toMatch(/exceed the principal/i)

      const badDates = validateDebtForm({
        name: 'Car Loan',
        debt_type: 'bank',
        principal: '100000',
        outstanding: '90000',
        start_date: '2026-06-01',
        target_date: '2026-05-01',
      })
      expect(badDates.valid).toBe(false)
      expect(badDates.fieldErrors.target_date).toMatch(/earlier than the start date/i)
    })

    it('builds normalized Supabase payload with zeroed EMI for lent type', () => {
      const payload = buildDebtPayload({
        name: 'Lent to Sam',
        person_name: 'Sam',
        debt_type: 'lent',
        principal: '25000',
        outstanding: '',
        emi: '5000',
        interest_rate: '0',
        start_date: '2026-12-01',
      })
      expect(payload.principal).toBe(25000)
      expect(payload.outstanding).toBe(25000)
      expect(payload.emi).toBe(0)
      expect(payload.status).toBe('active')
      expect(payload.start_date).toBe('2026-12-01')
    })
  })
})
