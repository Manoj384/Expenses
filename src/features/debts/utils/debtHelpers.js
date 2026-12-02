import { debtSchema, validateWithSchema } from '../../../utils/formSchemas'
import { toLocalDateString, parseLocalDate } from '../../../utils/dateUtils'
import { logger } from '../../../utils/logger'
import { roundCurrency, isValidIsoDateString } from './debtRepayments'

export const emptyDebtForm = () => ({
  name: '',
  person_name: '',
  debt_type: 'personal',
  principal: '',
  outstanding: '',
  emi: '',
  due_day: '',
  notes: '',
  target_date: '',
  start_date: toLocalDateString(new Date()),
  interest_rate: '',
  institution: '',
})

export const DEBT_TYPES = [
  {
    id: 'personal',
    label: 'Friends & Family',
    shortLabel: 'Personal',
    isLent: false,
    showEmiSchedule: true,
    showInstitution: false,
    badgeClass:
      'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-900/30 dark:text-indigo-300 dark:border-indigo-700/60',
  },
  {
    id: 'bank',
    label: 'Bank / Loan',
    shortLabel: 'Bank Loan',
    isLent: false,
    showEmiSchedule: true,
    showInstitution: true,
    badgeClass:
      'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-900/30 dark:text-blue-300 dark:border-blue-700/60',
  },
  {
    id: 'card',
    label: 'Credit Card EMI',
    shortLabel: 'Card EMI',
    isLent: false,
    showEmiSchedule: true,
    showInstitution: true,
    badgeClass:
      'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-900/30 dark:text-amber-300 dark:border-amber-700/60',
  },
  {
    id: 'lent',
    label: 'Money Lent',
    shortLabel: 'Lent',
    isLent: true,
    showEmiSchedule: false,
    showInstitution: false,
    badgeClass:
      'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-300 dark:border-emerald-700/60',
  },
]

export const DEBT_SORT_OPTIONS = [
  { id: 'outstanding_desc', label: 'Highest Outstanding' },
  { id: 'outstanding_asc', label: 'Lowest Outstanding' },
  { id: 'emi_desc', label: 'Highest Monthly EMI' },
  { id: 'emi_asc', label: 'Lowest Monthly EMI' },
  { id: 'due_date_asc', label: 'Upcoming Due Date' },
  { id: 'newest', label: 'Newest First' },
  { id: 'oldest', label: 'Oldest First' },
]

export function getDebtTypeMeta(debtType) {
  return DEBT_TYPES.find((t) => t.id === debtType) || DEBT_TYPES[0]
}

export function isDebtSettled(debt) {
  if (!debt) return false
  return debt.status === 'cleared' || roundCurrency(debt.outstanding) <= 0
}

export function getDebtCategoryLabel(debtType) {
  return getDebtTypeMeta(debtType).label
}

function readLocalExtraSafe(debtId) {
  if (!debtId || typeof window === 'undefined' || !window.localStorage) return {}
  const raw = window.localStorage.getItem(`ft_debt_extra_${debtId}`)
  if (!raw) return {}
  try {
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch (err) {
    logger.warn(`[debtHelpers] Failed parsing ft_debt_extra_${debtId}:`, err)
    return {}
  }
}

export function normalizeDebt(debt) {
  if (!debt) return null
  const extra = readLocalExtraSafe(debt.id)
  const dbInterest = debt.interest_rate
  const extraInterest = extra.interest_rate ?? extra.interestRate
  const resolvedInterest =
    dbInterest !== null && dbInterest !== undefined && dbInterest !== ''
      ? Number(dbInterest)
      : extraInterest !== null && extraInterest !== undefined && extraInterest !== ''
        ? Number(extraInterest)
        : null

  return {
    ...debt,
    debt_type: debt.debt_type || 'personal',
    principal: roundCurrency(debt.principal),
    outstanding: roundCurrency(debt.outstanding),
    emi: roundCurrency(debt.emi || 0),
    institution: (debt.institution ?? extra.institution ?? '').trim(),
    interest_rate: Number.isFinite(resolvedInterest) ? roundCurrency(resolvedInterest) : null,
    start_date: debt.start_date || extra.start_date || extra.startDate || '',
    reopened_at: debt.reopened_at || null,
    reopened_outstanding:
      debt.reopened_outstanding !== null && debt.reopened_outstanding !== undefined
        ? roundCurrency(debt.reopened_outstanding)
        : null,
  }
}

export function getRepaymentProgress(debt) {
  const principal = roundCurrency(debt?.principal || 0)
  const outstanding = roundCurrency(debt?.outstanding || 0)
  if (principal <= 0) {
    return { pct: 0, paidOrCollected: 0, remaining: Math.max(0, outstanding) }
  }
  const paidOrCollected = roundCurrency(Math.max(0, principal - outstanding))
  const rawPct = Math.round((paidOrCollected / principal) * 100)
  const pct = Math.min(100, Math.max(0, rawPct))
  return {
    pct,
    paidOrCollected,
    remaining: roundCurrency(Math.max(0, outstanding)),
  }
}

export function getNextDueDateInfo(debt, now = new Date()) {
  if (!debt || isDebtSettled(debt)) {
    return { hasDue: false, label: 'Settled', shortLabel: 'Settled', daysUntil: null, isDueSoon: false, isOverdue: false, sortTimestamp: Number.POSITIVE_INFINITY }
  }

  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate())

  if (debt.due_day && Number(debt.due_day) >= 1 && Number(debt.due_day) <= 31) {
    const dueDayNum = Number(debt.due_day)
    const daysInThisMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()
    const clampedThisMonth = Math.min(dueDayNum, daysInThisMonth)
    let nextDate = new Date(now.getFullYear(), now.getMonth(), clampedThisMonth)

    if (nextDate < todayStart) {
      const nextMonthDays = new Date(now.getFullYear(), now.getMonth() + 2, 0).getDate()
      const clampedNextMonth = Math.min(dueDayNum, nextMonthDays)
      nextDate = new Date(now.getFullYear(), now.getMonth() + 1, clampedNextMonth)
    }

    const diffDays = Math.round((nextDate.getTime() - todayStart.getTime()) / (1000 * 60 * 60 * 24))
    const formatted = nextDate.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
    return {
      hasDue: true,
      date: nextDate,
      label: diffDays === 0 ? `Today (${formatted})` : formatted,
      shortLabel: `Day ${dueDayNum} (${formatted})`,
      daysUntil: diffDays,
      isDueSoon: diffDays >= 0 && diffDays <= 5,
      isOverdue: false,
      sortTimestamp: nextDate.getTime(),
    }
  }

  if (debt.target_date && isValidIsoDateString(debt.target_date)) {
    const parsed = parseLocalDate(debt.target_date)
    if (parsed) {
      const targetStart = new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate())
      const diffDays = Math.round((targetStart.getTime() - todayStart.getTime()) / (1000 * 60 * 60 * 24))
      const formatted = targetStart.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: '2-digit' })
      return {
        hasDue: true,
        date: targetStart,
        label: formatted,
        shortLabel: formatted,
        daysUntil: diffDays,
        isDueSoon: diffDays >= 0 && diffDays <= 7,
        isOverdue: diffDays < 0,
        sortTimestamp: targetStart.getTime(),
      }
    }
  }

  return {
    hasDue: false,
    label: 'No schedule',
    shortLabel: 'Flexible',
    daysUntil: null,
    isDueSoon: false,
    isOverdue: false,
    sortTimestamp: Number.POSITIVE_INFINITY,
  }
}

export function calculateDebtOverviewMetrics(debts = [], comparisonRepayments = [], now = new Date()) {
  const normalized = (debts || []).map(normalizeDebt).filter(Boolean)
  const activeBorrowed = normalized.filter((d) => d.debt_type !== 'lent' && !isDebtSettled(d))
  const activeLent = normalized.filter((d) => d.debt_type === 'lent' && !isDebtSettled(d))
  const settledDebts = normalized.filter((d) => isDebtSettled(d))

  const totalBorrowedOutstanding = roundCurrency(
    activeBorrowed.reduce((sum, d) => sum + roundCurrency(d.outstanding), 0)
  )
  const monthlyEmiCommitment = roundCurrency(
    activeBorrowed.reduce((sum, d) => sum + (Number(d.emi) > 0 ? roundCurrency(d.emi) : 0), 0)
  )
  const emiActiveCount = activeBorrowed.filter((d) => Number(d.emi) > 0).length
  const totalMoneyLent = roundCurrency(
    activeLent.reduce((sum, d) => sum + roundCurrency(d.outstanding), 0)
  )
  const settledPrincipalTotal = roundCurrency(
    settledDebts.reduce((sum, d) => sum + roundCurrency(d.principal), 0)
  )

  // Honest historical comparison from real debt_repayments ONLY
  let monthlyChange = null
  if (Array.isArray(comparisonRepayments) && comparisonRepayments.length > 0) {
    const borrowedDebtIds = new Set(
      normalized.filter((d) => d.debt_type !== 'lent').map((d) => d.id)
    )
    const thisMonthPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
    const prevMonthDate = new Date(now.getFullYear(), now.getMonth() - 1, 1)
    const prevMonthPrefix = `${prevMonthDate.getFullYear()}-${String(prevMonthDate.getMonth() + 1).padStart(2, '0')}`

    let paidThisMonth = 0
    let paidPrevMonth = 0
    for (const rep of comparisonRepayments) {
      if (!borrowedDebtIds.has(rep.debt_id) || !rep.paid_at) continue
      const paidLocalDate = toLocalDateString(new Date(rep.paid_at))
      if (paidLocalDate.startsWith(thisMonthPrefix)) {
        paidThisMonth += roundCurrency(rep.amount)
      } else if (paidLocalDate.startsWith(prevMonthPrefix)) {
        paidPrevMonth += roundCurrency(rep.amount)
      }
    }

    if (paidThisMonth > 0 || paidPrevMonth > 0) {
      monthlyChange = {
        paidThisMonth: roundCurrency(paidThisMonth),
        paidPrevMonth: roundCurrency(paidPrevMonth),
        deltaPaid: roundCurrency(paidThisMonth - paidPrevMonth),
      }
    }
  }

  return {
    totalBorrowedOutstanding,
    activeBorrowedCount: activeBorrowed.length,
    monthlyEmiCommitment,
    emiActiveCount,
    totalMoneyLent,
    activeLentCount: activeLent.length,
    settledCount: settledDebts.length,
    settledPrincipalTotal,
    totalRecordsCount: normalized.length,
    monthlyChange,
  }
}

export function filterAndSortDebts(
  debts = [],
  { tabFilter = 'active', categoryFilter = 'all', searchQuery = '', sortBy = 'outstanding_desc' } = {}
) {
  const normalized = (debts || []).map(normalizeDebt).filter(Boolean)
  const q = String(searchQuery || '').trim().toLowerCase()

  const filtered = normalized.filter((d) => {
    const settled = isDebtSettled(d)

    if (tabFilter === 'active' && (d.debt_type === 'lent' || settled)) return false
    if (tabFilter === 'lent' && (d.debt_type !== 'lent' || settled)) return false
    if (tabFilter === 'cleared' && !settled) return false

    if (categoryFilter && categoryFilter !== 'all' && d.debt_type !== categoryFilter) {
      return false
    }

    if (q) {
      const haystack = [d.name, d.person_name, d.institution, d.notes]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
      if (!haystack.includes(q)) return false
    }

    return true
  })

  return [...filtered].sort((a, b) => {
    switch (sortBy) {
      case 'outstanding_asc':
        return a.outstanding - b.outstanding || b.principal - a.principal
      case 'emi_desc':
        return (b.emi || 0) - (a.emi || 0) || b.outstanding - a.outstanding
      case 'emi_asc':
        return (a.emi || 0) - (b.emi || 0) || a.outstanding - b.outstanding
      case 'due_date_asc': {
        const dueA = getNextDueDateInfo(a).sortTimestamp
        const dueB = getNextDueDateInfo(b).sortTimestamp
        if (dueA !== dueB) return dueA - dueB
        return b.outstanding - a.outstanding
      }
      case 'newest': {
        const tA = new Date(a.created_at || 0).getTime()
        const tB = new Date(b.created_at || 0).getTime()
        return tB - tA
      }
      case 'oldest': {
        const tA = new Date(a.created_at || 0).getTime()
        const tB = new Date(b.created_at || 0).getTime()
        return tA - tB
      }
      case 'outstanding_desc':
      default:
        return b.outstanding - a.outstanding || b.principal - a.principal
    }
  })
}

export function validateDebtForm(form, isEdit = false) {
  const principalInput = String(form.principal ?? '').trim()
  const outstandingInput = String(form.outstanding ?? '').trim()
  const effectiveOutstanding = !isEdit && outstandingInput === '' ? principalInput : outstandingInput

  if (form.start_date && !isValidIsoDateString(form.start_date)) {
    return { valid: false, firstError: 'Please enter a valid start date.', fieldErrors: { start_date: 'Please enter a valid start date.' } }
  }
  if (form.target_date && !isValidIsoDateString(form.target_date)) {
    return { valid: false, firstError: 'Please enter a valid target payoff date.', fieldErrors: { target_date: 'Please enter a valid target payoff date.' } }
  }

  return validateWithSchema(debtSchema, {
    name: form.name,
    debt_type: form.debt_type || 'personal',
    principal: form.principal,
    outstanding: effectiveOutstanding,
    emi: form.emi === '' || form.emi === undefined ? 0 : form.emi,
    interest_rate: form.interest_rate === '' || form.interest_rate === undefined ? null : form.interest_rate,
    due_day: form.due_day === '' || form.due_day === undefined ? null : form.due_day,
    start_date: form.start_date || null,
    target_date: form.target_date || null,
  })
}

export function buildDebtPayload(form) {
  const principal = roundCurrency(form.principal)
  const rawOutstanding = String(form.outstanding ?? '').trim()
  const outstanding = rawOutstanding === '' ? principal : roundCurrency(rawOutstanding)
  const isLent = form.debt_type === 'lent'

  return {
    name: String(form.name || '').trim(),
    person_name: String(form.person_name || '').trim() || null,
    debt_type: form.debt_type || 'personal',
    institution: String(form.institution || '').trim() || null,
    interest_rate:
      form.interest_rate !== '' && form.interest_rate !== null && form.interest_rate !== undefined
        ? roundCurrency(form.interest_rate)
        : null,
    start_date: form.start_date && isValidIsoDateString(form.start_date) ? form.start_date : null,
    principal,
    outstanding,
    emi: isLent ? 0 : roundCurrency(form.emi || 0),
    due_day: !isLent && form.due_day ? parseInt(form.due_day, 10) : null,
    notes: String(form.notes || '').trim() || null,
    target_date: form.target_date && isValidIsoDateString(form.target_date) ? form.target_date : null,
    status: outstanding <= 0 ? 'cleared' : 'active',
    cleared_at: outstanding <= 0 ? new Date().toISOString() : null,
  }
}
