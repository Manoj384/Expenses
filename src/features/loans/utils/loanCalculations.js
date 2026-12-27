import { toLocalDateString, parseLocalDate } from '../../../utils/dateUtils.js'

export function roundMoney(value) {
  const num = Number(value)
  if (!Number.isFinite(num)) return 0
  return Math.round(num * 100) / 100
}

export function getPeriodsPerYear(frequency = 'monthly') {
  if (frequency === 'quarterly') return 4
  if (frequency === 'biweekly') return 26
  return 12
}

export function getInstallmentCount(tenureMonths, frequency = 'monthly') {
  const months = Math.max(1, Math.round(Number(tenureMonths) || 1))
  if (frequency === 'quarterly') return Math.max(1, Math.ceil(months / 3))
  if (frequency === 'biweekly') return Math.max(1, Math.round((months / 12) * 26))
  return months
}

/**
 * Adds months (or frequency steps) while safely clamping day-of-month (e.g. 31st -> Feb 28/29).
 */
export function addPeriodToDueDate(baseDateStr, stepIndex, dueDay = 5, frequency = 'monthly') {
  const base = parseLocalDate(baseDateStr) || new Date()
  if (stepIndex === 0) return toLocalDateString(base)

  if (frequency === 'biweekly') {
    const dt = new Date(base.getFullYear(), base.getMonth(), base.getDate() + stepIndex * 14)
    return toLocalDateString(dt)
  }

  const monthStep = frequency === 'quarterly' ? 3 : 1
  const totalMonths = base.getMonth() + stepIndex * monthStep
  const targetYear = base.getFullYear() + Math.floor(totalMonths / 12)
  const targetMonth = ((totalMonths % 12) + 12) % 12
  const maxDay = new Date(targetYear, targetMonth + 1, 0).getDate()
  const clampedDay = Math.min(Math.max(1, Number(dueDay) || base.getDate()), maxDay)
  return toLocalDateString(new Date(targetYear, targetMonth, clampedDay))
}

/**
 * Standard reducing-balance EMI formula with zero-interest and flat-rate handling.
 * EMI = P * r * (1+r)^n / ((1+r)^n - 1)
 */
export function calculateEmi(principal, annualRatePct, tenureMonths, options = {}) {
  const P = Math.max(0, Number(principal) || 0)
  const annualRate = Math.max(0, Number(annualRatePct) || 0)
  const method = options.interestMethod || 'reducing_monthly'
  const frequency = options.frequency || 'monthly'
  const n = options.installmentsCount
    ? Math.max(1, Math.round(Number(options.installmentsCount)))
    : getInstallmentCount(tenureMonths, frequency)

  if (P <= 0) return 0
  if (method === 'zero_interest' || annualRate === 0) {
    return roundMoney(P / n)
  }

  if (method === 'flat') {
    const years = (Number(tenureMonths) || n) / 12
    const totalInterest = P * (annualRate / 100) * years
    return roundMoney((P + totalInterest) / n)
  }

  const r = annualRate / 100 / getPeriodsPerYear(frequency)
  const factor = Math.pow(1 + r, n)
  const emi = (P * r * factor) / (factor - 1)
  return roundMoney(emi)
}

/**
 * Generates an amortization schedule preserving exact principal zeroing on the final installment.
 */
export function generateAmortizationSchedule(loan, overrides = {}) {
  const principal = roundMoney(overrides.openingBalance ?? loan.disbursed_amount ?? loan.sanctioned_amount ?? 0)
  const annualRate = Math.max(0, Number(overrides.customRate ?? loan.interest_rate ?? 0))
  const method = loan.interest_method || 'reducing_monthly'
  const frequency = loan.payment_frequency || 'monthly'
  const totalInstallments = overrides.remainingMonths
    ? getInstallmentCount(overrides.remainingMonths, frequency)
    : getInstallmentCount(loan.tenure_months || 12, frequency)

  if (principal <= 0 || totalInstallments <= 0) {
    return { installments: [], totalPayment: 0, totalInterest: 0, totalPrincipal: 0, emiAmount: 0, completionDate: null }
  }

  const calculatedEmi = calculateEmi(principal, annualRate, loan.tenure_months || 12, {
    interestMethod: method,
    frequency,
    installmentsCount: totalInstallments,
  })
  const emi = overrides.customEmi !== null && overrides.customEmi !== undefined && Number(overrides.customEmi) > 0
    ? roundMoney(overrides.customEmi)
    : loan.emi_manual_override && Number(loan.emi_amount) > 0
      ? roundMoney(loan.emi_amount)
      : calculatedEmi

  const startDateStr = overrides.startDate || loan.emi_start_date || loan.start_date || toLocalDateString(new Date())
  const dueDay = Number(loan.due_day) || (parseLocalDate(startDateStr)?.getDate() || 5)
  const startInstNum = Math.max(1, Number(overrides.startInstallment) || 1)
  const periodsPerYear = getPeriodsPerYear(frequency)
  const r = method === 'zero_interest' || annualRate === 0 ? 0 : annualRate / 100 / periodsPerYear
  const flatInterestPerPeriod =
    method === 'flat' && annualRate > 0
      ? roundMoney((principal * (annualRate / 100) * ((overrides.remainingMonths ?? loan.tenure_months) / 12)) / totalInstallments)
      : 0

  const todayStr = toLocalDateString(new Date())
  const installments = []
  let balance = principal
  let totalInterest = 0
  let totalPrincipal = 0
  let totalPayment = 0
  const maxLoops = Math.min(overrides.maxInstallments || 720, Math.max(totalInstallments + 120, 600))

  for (let i = 0; i < maxLoops && balance > 0.009; i += 1) {
    const isScheduledFinal = i === totalInstallments - 1
    let interestComp = 0
    if (method === 'flat') {
      interestComp = flatInterestPerPeriod
    } else if (r > 0) {
      interestComp = roundMoney(balance * r)
    }

    let principalComp = 0
    let installmentEmi = emi

    if (i === maxLoops - 1 || (isScheduledFinal && !loan.emi_manual_override && !overrides.customEmi)) {
      principalComp = roundMoney(balance)
      installmentEmi = roundMoney(principalComp + interestComp)
    } else {
      principalComp = roundMoney(emi - interestComp)
      if (principalComp <= 0) {
        // Negative-amortization guard when manual EMI < monthly interest
        principalComp = 0
      } else if (principalComp > balance) {
        principalComp = roundMoney(balance)
        installmentEmi = roundMoney(principalComp + interestComp)
      }
    }

    const closing = roundMoney(Math.max(0, balance - principalComp))
    const dueDate = addPeriodToDueDate(startDateStr, i, dueDay, frequency)

    installments.push({
      installment_number: startInstNum + i,
      due_date: dueDate,
      opening_balance: roundMoney(balance),
      emi_amount: installmentEmi,
      principal_component: principalComp,
      interest_component: interestComp,
      additional_charges: 0,
      closing_balance: closing,
      payment_status: dueDate < todayStr ? 'overdue' : 'upcoming',
      amount_paid_total: 0,
      is_historical_locked: false,
    })

    totalInterest = roundMoney(totalInterest + interestComp)
    totalPrincipal = roundMoney(totalPrincipal + principalComp)
    totalPayment = roundMoney(totalPayment + installmentEmi)
    balance = closing
  }

  return {
    installments,
    emiAmount: emi,
    totalInterest,
    totalPrincipal,
    totalPayment,
    completionDate: installments.length > 0 ? installments[installments.length - 1].due_date : null,
  }
}

/**
 * Merges historical paid/partial/locked installments with newly generated future rows
 * so historical payments are NEVER overwritten on interest rate or term changes.
 */
export function mergeScheduleWithHistory(existingInstallments = [], newFutureSchedule = []) {
  const locked = (existingInstallments || [])
    .filter((i) => i.is_historical_locked || i.payment_status === 'paid' || i.payment_status === 'partial')
    .sort((a, b) => a.installment_number - b.installment_number)

  const maxLockedNum = locked.length > 0 ? locked[locked.length - 1].installment_number : 0
  const renumberedFuture = (newFutureSchedule || []).map((row, idx) => ({
    ...row,
    installment_number: maxLockedNum + idx + 1,
  }))

  return [...locked, ...renumberedFuture]
}

/**
 * Simulates both Prepayment Scenarios:
 * A) Reduce EMI while keeping remaining tenure
 * B) Maintain EMI while reducing tenure
 */
export function calculatePrepaymentImpact({
  principal,
  annualRatePct,
  remainingMonths,
  currentEmi,
  prepaymentAmount,
  prepaymentCharges = 0,
  startDate = null,
  dueDay = 5,
}) {
  const P = roundMoney(principal)
  const prep = roundMoney(prepaymentAmount)
  const charges = roundMoney(Math.max(0, prepaymentCharges))
  const n = Math.max(1, Math.round(Number(remainingMonths) || 1))
  const rate = Math.max(0, Number(annualRatePct) || 0)
  const baseEmi = Number(currentEmi) > 0 ? roundMoney(currentEmi) : calculateEmi(P, rate, n)

  if (P <= 0 || prep <= 0) {
    return null
  }

  const baseline = generateAmortizationSchedule(
    {
      disbursed_amount: P,
      interest_rate: rate,
      tenure_months: n,
      emi_amount: baseEmi,
      emi_manual_override: true,
      due_day: dueDay,
      emi_start_date: startDate || toLocalDateString(new Date()),
    },
    { openingBalance: P, remainingMonths: n, customEmi: baseEmi }
  )

  const newPrincipal = roundMoney(Math.max(0, P - prep))
  if (newPrincipal <= 0) {
    return {
      isFullClosure: true,
      newPrincipal: 0,
      baselineInterest: baseline.totalInterest,
      baselineMonths: baseline.installments.length,
      baselineCompletionDate: baseline.completionDate,
      reduceEmi: {
        revisedEmi: 0,
        remainingInterest: 0,
        remainingMonths: 0,
        interestSaved: baseline.totalInterest,
        netSavings: roundMoney(baseline.totalInterest - charges),
        monthsSaved: baseline.installments.length,
        completionDate: startDate || toLocalDateString(new Date()),
      },
      reduceTenure: {
        revisedEmi: 0,
        remainingInterest: 0,
        remainingMonths: 0,
        interestSaved: baseline.totalInterest,
        netSavings: roundMoney(baseline.totalInterest - charges),
        monthsSaved: baseline.installments.length,
        completionDate: startDate || toLocalDateString(new Date()),
      },
    }
  }

  // Scenario A: Reduce EMI, keep remaining tenure
  const newEmiSameTenure = calculateEmi(newPrincipal, rate, n)
  const scenarioA = generateAmortizationSchedule(
    {
      disbursed_amount: newPrincipal,
      interest_rate: rate,
      tenure_months: n,
      emi_amount: newEmiSameTenure,
      emi_manual_override: false,
      due_day: dueDay,
      emi_start_date: startDate || toLocalDateString(new Date()),
    },
    { openingBalance: newPrincipal, remainingMonths: n }
  )

  // Scenario B: Maintain EMI, reduce tenure
  const scenarioB = generateAmortizationSchedule(
    {
      disbursed_amount: newPrincipal,
      interest_rate: rate,
      tenure_months: n,
      emi_amount: baseEmi,
      emi_manual_override: true,
      due_day: dueDay,
      emi_start_date: startDate || toLocalDateString(new Date()),
    },
    { openingBalance: newPrincipal, remainingMonths: n, customEmi: baseEmi }
  )

  const interestSavedA = roundMoney(Math.max(0, baseline.totalInterest - scenarioA.totalInterest))
  const interestSavedB = roundMoney(Math.max(0, baseline.totalInterest - scenarioB.totalInterest))
  const monthsSavedB = Math.max(0, baseline.installments.length - scenarioB.installments.length)

  return {
    isFullClosure: false,
    newPrincipal,
    baselineInterest: baseline.totalInterest,
    baselineMonths: baseline.installments.length,
    baselineCompletionDate: baseline.completionDate,
    reduceEmi: {
      revisedEmi: newEmiSameTenure,
      remainingInterest: scenarioA.totalInterest,
      remainingMonths: scenarioA.installments.length,
      interestSaved: interestSavedA,
      netSavings: roundMoney(interestSavedA - charges),
      monthsSaved: Math.max(0, baseline.installments.length - scenarioA.installments.length),
      completionDate: scenarioA.completionDate,
    },
    reduceTenure: {
      revisedEmi: baseEmi,
      remainingInterest: scenarioB.totalInterest,
      remainingMonths: scenarioB.installments.length,
      interestSaved: interestSavedB,
      netSavings: roundMoney(interestSavedB - charges),
      monthsSaved: monthsSavedB,
      completionDate: scenarioB.completionDate,
    },
  }
}

/**
 * Classifies additional borrowing charges cleanly without double-counting in general expenses.
 */
export function calculateLoanExpenseSummary(loan, expenses = []) {
  const rows = Array.isArray(expenses) ? expenses : []
  let outOfPocket = 0
  let deductedFromDisbursement = 0
  let addedToPrincipal = 0
  let paidByOther = 0
  let waived = 0
  let refunded = 0
  let linkedToLedgerCount = 0
  const byCategory = {}

  for (const exp of rows) {
    const baseAmt = roundMoney(exp.amount || 0)
    const taxAmt = roundMoney(exp.tax_amount || 0)
    const total = roundMoney(baseAmt + taxAmt)
    if (exp.transaction_id) linkedToLedgerCount += 1

    const cat = exp.expense_category || 'Other Expenses'
    if (exp.payment_source !== 'waived' && exp.payment_source !== 'refunded') {
      byCategory[cat] = roundMoney((byCategory[cat] || 0) + total)
    }

    switch (exp.payment_source) {
      case 'deducted_from_disbursement':
        deductedFromDisbursement = roundMoney(deductedFromDisbursement + total)
        break
      case 'added_to_principal':
        addedToPrincipal = roundMoney(addedToPrincipal + total)
        break
      case 'paid_by_other':
        paidByOther = roundMoney(paidByOther + total)
        break
      case 'waived':
        waived = roundMoney(waived + total)
        break
      case 'refunded':
        refunded = roundMoney(refunded + total)
        break
      case 'paid_separately':
      default:
        outOfPocket = roundMoney(outOfPocket + total)
        break
    }
  }

  const totalAdditionalExpenses = roundMoney(outOfPocket + deductedFromDisbursement + addedToPrincipal)
  const sanctioned = roundMoney(loan?.sanctioned_amount || 0)
  const disbursed = roundMoney(loan?.disbursed_amount || sanctioned)
  const netCashReceived = roundMoney(Math.max(0, disbursed - deductedFromDisbursement))
  const totalBorrowingCost = roundMoney(sanctioned + totalAdditionalExpenses)

  return {
    outOfPocket,
    deductedFromDisbursement,
    addedToPrincipal,
    paidByOther,
    waived,
    refunded,
    totalAdditionalExpenses,
    netCashReceived,
    totalBorrowingCost,
    linkedToLedgerCount,
    unlinkedCount: rows.length - linkedToLedgerCount,
    categoryBreakdown: Object.entries(byCategory)
      .map(([name, amount]) => ({ name, amount }))
      .sort((a, b) => b.amount - a.amount),
  }
}

export function calculateLoanProgress(loan) {
  const original = roundMoney(loan?.disbursed_amount || loan?.sanctioned_amount || 0)
  const outstanding = roundMoney(loan?.current_principal || 0)
  if (original <= 0) return { pct: 0, repaid: 0, outstanding: Math.max(0, outstanding) }
  const repaid = roundMoney(Math.max(0, original - outstanding))
  const pct = Math.min(100, Math.max(0, Math.round((repaid / original) * 100)))
  return { pct, repaid, outstanding }
}

export function calculateLoanDashboardMetrics({
  loans = [],
  installments = [],
  payments = [],
  expenses = [],
  prepayments = [],
  selectedLoanId = 'all',
  statusFilter = 'all',
  dateFrom = '',
  dateTo = '',
} = {}) {
  const filteredLoans = loans.filter((l) => {
    if (selectedLoanId && selectedLoanId !== 'all' && l.id !== selectedLoanId) return false
    if (statusFilter === 'active' && l.status !== 'active') return false
    if (statusFilter === 'completed' && !['completed', 'closed'].includes(l.status)) return false
    if (statusFilter !== 'all' && statusFilter !== 'archived' && l.status === 'archived') return false
    return true
  })

  const loanIdSet = new Set(filteredLoans.map((l) => l.id))
  const inDateRange = (dStr) => {
    if (!dStr) return true
    if (dateFrom && dStr < dateFrom) return false
    if (dateTo && dStr > dateTo) return false
    return true
  }

  const scopedInstallments = installments.filter((i) => loanIdSet.has(i.loan_id))
  const scopedPayments = payments.filter((p) => loanIdSet.has(p.loan_id) && inDateRange(p.payment_date))
  const scopedExpenses = expenses.filter((e) => loanIdSet.has(e.loan_id) && inDateRange(e.expense_date))
  const scopedPrepayments = prepayments.filter((p) => loanIdSet.has(p.loan_id) && inDateRange(p.payment_date))

  const activeLoans = filteredLoans.filter((l) => l.status === 'active')
  const completedLoans = filteredLoans.filter((l) => l.status === 'completed' || l.status === 'closed')

  const totalBorrowed = roundMoney(filteredLoans.reduce((s, l) => s + roundMoney(l.sanctioned_amount), 0))
  const totalDisbursed = roundMoney(filteredLoans.reduce((s, l) => s + roundMoney(l.disbursed_amount), 0))
  const currentOutstanding = roundMoney(activeLoans.reduce((s, l) => s + roundMoney(l.current_principal), 0))
  const principalRepaid = roundMoney(
    filteredLoans.reduce((s, l) => s + Math.max(0, roundMoney(l.disbursed_amount) - roundMoney(l.current_principal)), 0)
  )
  const totalInterestPaid = roundMoney(scopedPayments.reduce((s, p) => s + roundMoney(p.interest_paid), 0))
  const totalLateFees = roundMoney(scopedPayments.reduce((s, p) => s + roundMoney(p.late_fee), 0))
  const monthlyEmiCommitment = roundMoney(activeLoans.reduce((s, l) => s + roundMoney(l.emi_amount), 0))

  const remainingEstimatedInterest = roundMoney(
    scopedInstallments
      .filter((i) => i.payment_status !== 'paid' && i.payment_status !== 'skipped')
      .reduce((s, i) => s + roundMoney(i.interest_component), 0)
  )

  const expenseTotals = calculateLoanExpenseSummary({ sanctioned_amount: totalBorrowed, disbursed_amount: totalDisbursed }, scopedExpenses)
  const totalPrepaid = roundMoney(scopedPrepayments.reduce((s, p) => s + roundMoney(p.amount), 0))
  const totalPrepaymentSavings = roundMoney(scopedPrepayments.reduce((s, p) => s + roundMoney(p.interest_saved), 0))

  const todayStr = toLocalDateString(new Date())
  const upcomingInstallments = scopedInstallments
    .filter((i) => i.payment_status !== 'paid' && i.payment_status !== 'skipped' && i.due_date >= todayStr)
    .sort((a, b) => a.due_date.localeCompare(b.due_date))
  const overdueInstallments = scopedInstallments
    .filter((i) => (i.payment_status === 'overdue' || (i.payment_status !== 'paid' && i.payment_status !== 'skipped' && i.due_date < todayStr)))
    .sort((a, b) => a.due_date.localeCompare(b.due_date))

  const nextUpcoming = upcomingInstallments[0] || null

  // Chart data
  const outstandingByLoan = filteredLoans
    .filter((l) => l.current_principal > 0)
    .map((l) => ({
      name: l.loan_name.length > 18 ? `${l.loan_name.slice(0, 18)}…` : l.loan_name,
      outstanding: roundMoney(l.current_principal),
      repaid: Math.max(0, roundMoney(l.disbursed_amount - l.current_principal)),
    }))

  const monthlyPaymentsMap = {}
  for (const p of scopedPayments) {
    const key = (p.payment_date || '').slice(0, 7)
    if (!key) continue
    if (!monthlyPaymentsMap[key]) monthlyPaymentsMap[key] = { month: key, principal: 0, interest: 0, total: 0 }
    monthlyPaymentsMap[key].principal = roundMoney(monthlyPaymentsMap[key].principal + roundMoney(p.principal_paid))
    monthlyPaymentsMap[key].interest = roundMoney(monthlyPaymentsMap[key].interest + roundMoney(p.interest_paid))
    monthlyPaymentsMap[key].total = roundMoney(monthlyPaymentsMap[key].total + roundMoney(p.amount_paid))
  }
  const monthlyEmiHistory = Object.values(monthlyPaymentsMap).sort((a, b) => a.month.localeCompare(b.month))

  return {
    totalBorrowed,
    totalDisbursed,
    principalRepaid,
    currentOutstanding,
    totalInterestPaid,
    remainingEstimatedInterest,
    monthlyEmiCommitment,
    totalAdditionalCharges: expenseTotals.totalAdditionalExpenses,
    totalLateFees,
    totalBorrowingCost: roundMoney(totalBorrowed + expenseTotals.totalAdditionalExpenses),
    totalPrepaid,
    totalPrepaymentSavings,
    upcomingEmiAmount: nextUpcoming ? roundMoney(nextUpcoming.emi_amount) : 0,
    upcomingEmiDate: nextUpcoming ? nextUpcoming.due_date : null,
    activeLoansCount: activeLoans.length,
    completedLoansCount: completedLoans.length,
    overdueCount: overdueInstallments.length,
    upcomingInstallments: upcomingInstallments.slice(0, 12),
    overdueInstallments,
    outstandingByLoan,
    principalVsInterest: [
      { name: 'Principal Repaid', value: principalRepaid },
      { name: 'Interest Paid', value: totalInterestPaid },
    ],
    monthlyEmiHistory,
    expenseBreakdown: expenseTotals.categoryBreakdown,
    expenseSummary: expenseTotals,
  }
}
