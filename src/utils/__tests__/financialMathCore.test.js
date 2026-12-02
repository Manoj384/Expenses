import { describe, it, expect } from 'vitest'
import {
  calculateDebtSummary,
  calculateOperatingSummary,
  calculateTrueNetWorth,
  classifyTransactionType,
} from '../financialMathCore'
import { formatCurrency } from '../formatCurrency'

describe('financialMathCore', () => {
  const categories = [
    { id: 'c-food', name: 'Food', type: 'expense' },
    { id: 'c-sal', name: 'Salary', type: 'income' },
    { id: 'c-sip', name: 'Mutual Fund SIP', type: 'sip' },
    { id: 'c-debt', name: 'Home Loan', type: 'debt' },
  ]

  it('excludes SIPs and debt EMI payments from operating expenses (no double counting)', () => {
    const transactions = [
      { id: '1', type: 'income', amount: 100000, category_id: 'c-sal', note: 'Salary' },
      { id: '2', type: 'expense', amount: 25000, category_id: 'c-food', note: 'Groceries' },
      { id: '3', type: 'savings', amount: 15000, category_id: 'c-sip', note: 'SIP' },
      { id: '4', type: 'expense', amount: 20000, category_id: 'c-debt', note: 'Home loan EMI' },
    ]

    const summary = calculateOperatingSummary({ transactions, categories })
    expect(summary.totalIncome).toBe(100000)
    expect(summary.operatingExpenses).toBe(25000)
    expect(summary.capitalTransfers).toBe(35000)
    expect(summary.sipContributions).toBe(15000)
    expect(summary.debtPrincipalPayments).toBe(20000)
    expect(summary.netSavings).toBe(75000)
    expect(summary.savingsRate).toBe(75)
  })

  it('handles empty, zero, and negative amounts safely', () => {
    const empty = calculateOperatingSummary()
    expect(empty.totalIncome).toBe(0)
    expect(empty.operatingExpenses).toBe(0)
    expect(empty.savingsRate).toBe(0)

    const invalid = calculateOperatingSummary({
      transactions: [
        { id: 'n1', type: 'expense', amount: -500, category_id: 'c-food' },
        { id: 'z1', type: 'income', amount: 0, category_id: 'c-sal' },
      ],
      categories,
    })
    expect(invalid.totalIncome).toBe(0)
    expect(invalid.operatingExpenses).toBe(0)
  })

  it('computes true net worth and handles negative net worth cleanly', () => {
    const positive = calculateTrueNetWorth({
      cashBalance: 100000,
      mutualFundsValue: 250000,
      customAssets: 50000,
      debtsOutstanding: 120000,
    })
    expect(positive.totalAssets).toBe(400000)
    expect(positive.totalLiabilities).toBe(120000)
    expect(positive.netWorth).toBe(280000)

    const underwater = calculateTrueNetWorth({
      cashBalance: 20000,
      debtsOutstanding: 150000,
    })
    expect(underwater.netWorth).toBe(-130000)

    expect(classifyTransactionType(null)).toBe('UNKNOWN')
  })

  it('counts a ₹1,000 operating expense cleanly in operatingExpenses and preserves exact rupee formatting', () => {
    const summary = calculateOperatingSummary({
      transactions: [
        { id: 'd1', type: 'expense', amount: 1000, date: '2026-12-01', category_id: 'c-food', note: 'Lunch' },
      ],
      categories,
    })

    expect(summary.operatingExpenses).toBe(1000)
    expect(summary.capitalTransfers).toBe(0)
    expect(formatCurrency(2691000)).not.toBe(formatCurrency(2690000))
  })

  it('respects explicit expense category even if note contains legacy SIP/debt/transfer keywords', () => {
    const txWithLegacyNote = {
      id: 'd2',
      type: 'expense',
      amount: 1000,
      date: '2026-12-01',
      category_id: 'c-food',
      note: 'SIP Auto Debit: Motilal Oswal moved to Other Expense',
    }
    const uncategorizedTransfer = {
      id: 'd3',
      type: 'expense',
      amount: 2000,
      date: '2026-12-01',
      category_id: null,
      note: 'Transfer to savings vault',
    }

    const summary = calculateOperatingSummary({
      transactions: [txWithLegacyNote, uncategorizedTransfer],
      categories,
    })

    expect(classifyTransactionType(txWithLegacyNote, categories)).toBe('OPERATING_EXPENSE')
    expect(classifyTransactionType(uncategorizedTransfer, categories)).toBe('CAPITAL_TRANSFER')
    expect(summary.operatingExpenses).toBe(1000)
    expect(summary.capitalTransfers).toBe(2000)
  })

  it('excludes money lent and cleared loans from borrowed outstanding debt', () => {
    const summary = calculateDebtSummary([
      { id: 'd-borrowed', outstanding: 41000, debt_type: 'personal', status: 'active' },
      { id: 'd-lent', outstanding: 250000, debt_type: 'lent', status: 'active' },
      { id: 'd-cleared', outstanding: 15000, debt_type: 'bank', status: 'cleared' },
    ])

    expect(summary.totalBorrowed).toBe(41000)
    expect(summary.totalLent).toBe(250000)
    expect(summary.activeBorrowings).toHaveLength(1)
    expect(summary.activeReceivables).toHaveLength(1)
  })
})
