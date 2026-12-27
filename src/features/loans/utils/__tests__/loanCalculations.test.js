import { describe, it, expect } from 'vitest'
import {
  roundMoney,
  calculateEmi,
  addPeriodToDueDate,
  generateAmortizationSchedule,
  mergeScheduleWithHistory,
  calculatePrepaymentImpact,
  calculateLoanExpenseSummary,
  calculateLoanProgress,
  calculateLoanDashboardMetrics,
} from '../loanCalculations.js'

describe('Loan Calculations & Financial Accuracy', () => {
  it('calculates standard reducing-balance EMI accurately against reference values', () => {
    // ₹30,00,000 at 8.5% p.a. for 20 years (240 months)
    // Reference: 3000000 * r * (1+r)^240 / ((1+r)^240 - 1), r = 0.085/12 = 0.00708333... => ₹26,034.70
    const homeEmi = calculateEmi(3000000, 8.5, 240)
    expect(homeEmi).toBeCloseTo(26034.70, 2)

    // ₹5,00,000 at 12% p.a. for 5 years (60 months) => r = 0.01 => ₹11,122.22
    const personalEmi = calculateEmi(500000, 12, 60)
    expect(personalEmi).toBeCloseTo(11122.22, 2)
  })

  it('handles zero-interest and flat-rate loans distinctly', () => {
    expect(calculateEmi(120000, 0, 12, { interestMethod: 'zero_interest' })).toBe(10000)
    expect(calculateEmi(120000, 0, 12, { interestMethod: 'reducing_monthly' })).toBe(10000)

    // Flat rate: 10% on ₹1,00,000 for 2 years = ₹20,000 interest => ₹1,20,000 / 24 = ₹5,000
    expect(calculateEmi(100000, 10, 24, { interestMethod: 'flat' })).toBe(5000)
  })

  it('returns 0 EMI for zero or negative principal', () => {
    expect(calculateEmi(0, 8.5, 120)).toBe(0)
    expect(calculateEmi(-50000, 8.5, 120)).toBe(0)
  })

  it('clamps due_day=31 safely in short months (Feb non-leap, Feb leap, Apr)', () => {
    expect(addPeriodToDueDate('2026-01-31', 0, 31, 'monthly')).toBe('2026-01-31')
    expect(addPeriodToDueDate('2026-01-31', 1, 31, 'monthly')).toBe('2026-02-28')
    expect(addPeriodToDueDate('2026-01-31', 3, 31, 'monthly')).toBe('2026-04-30')
    expect(addPeriodToDueDate('2024-01-31', 1, 31, 'monthly')).toBe('2024-02-29')
  })

  it('generates amortization schedule that zeroes closing_balance and sums principal exactly', () => {
    const loan = {
      disbursed_amount: 3000000,
      sanctioned_amount: 3000000,
      interest_rate: 8.5,
      interest_method: 'reducing_monthly',
      payment_frequency: 'monthly',
      tenure_months: 240,
      emi_start_date: '2026-01-05',
      due_day: 5,
    }
    const schedule = generateAmortizationSchedule(loan)
    expect(schedule.installments).toHaveLength(240)
    expect(schedule.installments[0].opening_balance).toBe(3000000)
    expect(schedule.installments[239].closing_balance).toBe(0)

    const summedPrincipal = roundMoney(
      schedule.installments.reduce((acc, row) => acc + row.principal_component, 0)
    )
    expect(summedPrincipal).toBe(3000000)
    expect(schedule.totalPrincipal).toBe(3000000)
    expect(schedule.totalPayment).toBeCloseTo(roundMoney(schedule.totalPrincipal + schedule.totalInterest), 2)
  })

  it('merges regenerated future schedule without overwriting locked paid/partial rows', () => {
    const existing = [
      { installment_number: 1, due_date: '2026-01-05', payment_status: 'paid', emi_amount: 26034.7, is_historical_locked: true },
      { installment_number: 2, due_date: '2026-02-05', payment_status: 'partial', emi_amount: 26034.7, is_historical_locked: false },
      { installment_number: 3, due_date: '2026-03-05', payment_status: 'upcoming', emi_amount: 26034.7, is_historical_locked: false },
    ]
    const future = [
      { installment_number: 1, due_date: '2026-03-05', payment_status: 'upcoming', emi_amount: 27500, is_historical_locked: false },
      { installment_number: 2, due_date: '2026-04-05', payment_status: 'upcoming', emi_amount: 27500, is_historical_locked: false },
    ]
    const merged = mergeScheduleWithHistory(existing, future)
    expect(merged).toHaveLength(4)
    expect(merged[0].emi_amount).toBe(26034.7)
    expect(merged[0].payment_status).toBe('paid')
    expect(merged[1].emi_amount).toBe(26034.7)
    expect(merged[1].payment_status).toBe('partial')
    expect(merged[2].installment_number).toBe(3)
    expect(merged[2].emi_amount).toBe(27500)
    expect(merged[3].installment_number).toBe(4)
  })

  it('simulates prepayment Scenario A (reduce EMI), Scenario B (reduce tenure), and full closure', () => {
    const impact = calculatePrepaymentImpact({
      principal: 3000000,
      annualRatePct: 8.5,
      remainingMonths: 240,
      currentEmi: 26034.7,
      prepaymentAmount: 500000,
      prepaymentCharges: 5000,
      startDate: '2026-12-01',
      dueDay: 5,
    })
    expect(impact).not.toBeNull()
    expect(impact.isFullClosure).toBe(false)
    expect(impact.newPrincipal).toBe(2500000)

    // Scenario A keeps tenure at 240 months and lowers EMI
    expect(impact.reduceEmi.remainingMonths).toBe(240)
    expect(impact.reduceEmi.revisedEmi).toBeLessThan(26034.7)
    expect(impact.reduceEmi.interestSaved).toBeGreaterThan(0)
    expect(impact.reduceEmi.netSavings).toBeCloseTo(impact.reduceEmi.interestSaved - 5000, 2)

    // Scenario B keeps EMI and saves substantial tenure + more interest than Scenario A
    expect(impact.reduceTenure.revisedEmi).toBe(26034.7)
    expect(impact.reduceTenure.monthsSaved).toBeGreaterThan(0)
    expect(impact.reduceTenure.interestSaved).toBeGreaterThan(impact.reduceEmi.interestSaved)

    // Full closure
    const closed = calculatePrepaymentImpact({
      principal: 100000,
      annualRatePct: 10,
      remainingMonths: 12,
      currentEmi: 8791.59,
      prepaymentAmount: 100000,
      prepaymentCharges: 1000,
    })
    expect(closed.isFullClosure).toBe(true)
    expect(closed.newPrincipal).toBe(0)
    expect(closed.reduceTenure.remainingMonths).toBe(0)
    expect(closed.reduceEmi.revisedEmi).toBe(0)
    expect(closed.reduceTenure.netSavings).toBeCloseTo(closed.baselineInterest - 1000, 2)
  })

  it('computes loan expense classifications matching the ₹30,00,000 / ₹44,800 reference example', () => {
    const loan = { sanctioned_amount: 3000000, disbursed_amount: 3000000 }
    const expenses = [
      { expense_category: 'Processing Fee', amount: 10000, tax_amount: 1800, payment_source: 'deducted_from_disbursement', transaction_id: null },
      { expense_category: 'Government Tax', amount: 25000, tax_amount: 0, payment_source: 'paid_separately', transaction_id: 'tx-1' },
      { expense_category: 'Legal Charges', amount: 5000, tax_amount: 0, payment_source: 'paid_separately', transaction_id: null },
      { expense_category: 'Valuation Charges', amount: 3000, tax_amount: 0, payment_source: 'added_to_principal', transaction_id: null },
      { expense_category: 'Documentation Charges', amount: 2000, tax_amount: 0, payment_source: 'waived', transaction_id: null },
      { expense_category: 'Insurance Charges', amount: 15000, tax_amount: 0, payment_source: 'refunded', transaction_id: null },
      { expense_category: 'Stamp Duty', amount: 12000, tax_amount: 0, payment_source: 'paid_by_other', transaction_id: null },
    ]

    const summary = calculateLoanExpenseSummary(loan, expenses)
    expect(summary.totalAdditionalExpenses).toBe(44800)
    expect(summary.totalBorrowingCost).toBe(3044800)
    expect(summary.deductedFromDisbursement).toBe(11800)
    expect(summary.netCashReceived).toBe(2988200)
    expect(summary.outOfPocket).toBe(30000)
    expect(summary.addedToPrincipal).toBe(3000)
    expect(summary.waived).toBe(2000)
    expect(summary.refunded).toBe(15000)
    expect(summary.paidByOther).toBe(12000)
    expect(summary.linkedToLedgerCount).toBe(1)
    expect(summary.unlinkedCount).toBe(6)
    // Category breakdown excludes waived and refunded
    expect(summary.categoryBreakdown.some((c) => c.name === 'Documentation Charges')).toBe(false)
    expect(summary.categoryBreakdown.some((c) => c.name === 'Insurance Charges')).toBe(false)
  })

  it('aggregates loan progress and dashboard KPIs cleanly across filters', () => {
    expect(calculateLoanProgress({ disbursed_amount: 1000000, current_principal: 750000 })).toEqual({
      pct: 25,
      repaid: 250000,
      outstanding: 750000,
    })

    const loans = [
      { id: 'l1', loan_name: 'Home Loan', status: 'active', sanctioned_amount: 3000000, disbursed_amount: 3000000, current_principal: 2800000, emi_amount: 26034.7 },
      { id: 'l2', loan_name: 'Bike Loan', status: 'completed', sanctioned_amount: 100000, disbursed_amount: 100000, current_principal: 0, emi_amount: 3200 },
    ]
    const installments = [
      { id: 'i1', loan_id: 'l1', due_date: '2025-01-05', emi_amount: 26034.7, interest_component: 21000, payment_status: 'overdue' },
      { id: 'i2', loan_id: 'l1', due_date: '2099-01-05', emi_amount: 26034.7, interest_component: 20500, payment_status: 'upcoming' },
      { id: 'i3', loan_id: 'l2', due_date: '2024-12-05', emi_amount: 3200, interest_component: 100, payment_status: 'paid' },
    ]
    const payments = [
      { loan_id: 'l1', payment_date: '2026-10-05', amount_paid: 26034.7, principal_paid: 5000, interest_paid: 21034.7, late_fee: 250 },
    ]
    const expenses = [
      { loan_id: 'l1', expense_date: '2026-01-01', expense_category: 'Processing Fee', amount: 10000, tax_amount: 1800, payment_source: 'paid_separately' },
    ]
    const prepayments = [
      { loan_id: 'l1', payment_date: '2026-06-01', amount: 100000, interest_saved: 85000 },
    ]

    const allMetrics = calculateLoanDashboardMetrics({ loans, installments, payments, expenses, prepayments })
    expect(allMetrics.activeLoansCount).toBe(1)
    expect(allMetrics.completedLoansCount).toBe(1)
    expect(allMetrics.currentOutstanding).toBe(2800000)
    expect(allMetrics.monthlyEmiCommitment).toBe(26034.7)
    expect(allMetrics.totalInterestPaid).toBe(21034.7)
    expect(allMetrics.totalLateFees).toBe(250)
    expect(allMetrics.totalAdditionalCharges).toBe(11800)
    expect(allMetrics.totalPrepaid).toBe(100000)
    expect(allMetrics.totalPrepaymentSavings).toBe(85000)
    expect(allMetrics.overdueCount).toBe(1)
    expect(allMetrics.upcomingEmiDate).toBe('2099-01-05')
    expect(allMetrics.remainingEstimatedInterest).toBe(41500)

    const activeOnly = calculateLoanDashboardMetrics({
      loans,
      installments,
      payments,
      expenses,
      prepayments,
      statusFilter: 'active',
    })
    expect(activeOnly.totalBorrowed).toBe(3000000)
    expect(activeOnly.completedLoansCount).toBe(0)
  })
})
