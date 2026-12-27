import { useState, useEffect, useCallback, useMemo, lazy, Suspense } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabaseClient'
import { useAuth } from '../context/AuthContext'
import {
  fetchDashboardWorkspaceData,
  fetchDashboardRpcSummaries,
} from '../features/dashboard/api/dashboardRepository'
import Layout from '../components/Layout'
import SkeletonPage from '../components/SkeletonLoader'
import EmptyState from '../components/EmptyState'
import PwaInstallBanner from '../components/PwaInstallBanner'
import PullToRefresh from '../components/PullToRefresh'
import { ErrorState, FinancialInsightCard } from '../components/DesignSystem'
const TransactionDetailsModal = lazy(() => import('../components/TransactionDetailsModal'))
const IncomeExpenseBarChart = lazy(() =>
  import('../components/Charts').then((mod) => ({ default: mod.IncomeExpenseBarChart }))
)
import { formatCurrency, formatCurrencyShort } from '../utils/formatCurrency'
import {
  formatDate,
  formatTime,
  startOfMonth,
  endOfMonth,
  isOverdue,
  daysUntil,
  monthLabel,
} from '../utils/dateUtils'
import { frequencyLabel } from '../utils/sipUtils'
import {
  calculateOperatingSummary,
  calculateDebtSummary,
  classifyTransactionType,
} from '../utils/financialMathCore'
import { enrichFundsWithCachedNavs, checkAndInvalidateMfCache } from '../utils/mfApi'
import {
  Clock,
  AlertCircle,
  BarChart3,
  Plus,
  Mic,
  Calendar,
  SlidersHorizontal,
  Landmark,
} from 'lucide-react'

const TYPE_STYLES = {
  income: 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300',
  expense: 'bg-rose-50 text-rose-800 dark:bg-rose-950/70 dark:text-rose-300',
  savings: 'bg-indigo-50 text-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-300',
  transfer: 'bg-sky-50 text-sky-800 dark:bg-sky-950/70 dark:text-sky-300',
  investment: 'bg-sky-50 text-sky-800 dark:bg-sky-950/70 dark:text-sky-300',
  debit: 'bg-amber-50 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300',
}

const DATE_PRESETS = [
  { id: 'this_month', label: 'This Month' },
  { id: 'last_month', label: 'Last Month' },
  { id: '3_months', label: '3 Months' },
  { id: '6_months', label: '6 Months' },
  { id: 'all_time', label: 'All Time' },
  { id: 'custom', label: 'Custom' },
]

function buildMonthsEndingAt(count, anchorYear, anchorMonth1Indexed) {
  const list = []
  for (let i = count - 1; i >= 0; i -= 1) {
    const dt = new Date(anchorYear, anchorMonth1Indexed - 1 - i, 1)
    list.push({ year: dt.getFullYear(), month: dt.getMonth() + 1 })
  }
  return list
}

function getCurrentYearMonth() {
  const n = new Date()
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}`
}

const WIDGET_PREFS_KEY = 'ft_dashboard_widgets_v1'
const DEFAULT_WIDGETS = {
  cashflowChart: true,
  expenseBreakdown: true,
  loansSummary: true,
  recentTransactions: true,
  upcomingPayments: true,
  budgetOverview: true,
  insights: true,
}

const WIDGET_LABELS = [
  { key: 'cashflowChart', label: 'Cashflow Trend' },
  { key: 'expenseBreakdown', label: 'Expenses by Category' },
  { key: 'loansSummary', label: 'Loans Overview' },
  { key: 'recentTransactions', label: 'Recent Transactions' },
  { key: 'upcomingPayments', label: 'Upcoming Commitments' },
  { key: 'budgetOverview', label: 'Budget Overview' },
  { key: 'insights', label: 'Insights' },
]

function fmtDateYmd(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export default function Dashboard() {
  const { user } = useAuth()
  const [selectedTx, setSelectedTx] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [datePreset, setDatePreset] = useState('this_month')
  const [selectedMonth, setSelectedMonth] = useState(() => getCurrentYearMonth())
  const [trendRangeOverride, setTrendRangeOverride] = useState(null) // null = auto-follow datePreset
  const [autoDetectedPreset, setAutoDetectedPreset] = useState(false)
  const [customStart, setCustomStart] = useState(() => startOfMonth())
  const [customEnd, setCustomEnd] = useState(() => endOfMonth())
  const [showCustomize, setShowCustomize] = useState(false)

  const [widgetPrefs, setWidgetPrefs] = useState(() => {
    try {
      const saved = localStorage.getItem(WIDGET_PREFS_KEY)
      return saved ? { ...DEFAULT_WIDGETS, ...JSON.parse(saved) } : DEFAULT_WIDGETS
    } catch {
      return DEFAULT_WIDGETS
    }
  })

  const [allTxns, setAllTxns] = useState([])
  const [categories, setCategories] = useState([])
  const [activeSips, setActiveSips] = useState(0)
  const [totalDebt, setTotalDebt] = useState(0)
  const [recentTxns, setRecentTxns] = useState([])
  const [upcomingSips, setUpcomingSips] = useState([])
  const [debtsList, setDebtsList] = useState([])
  const [loansList, setLoansList] = useState([])
  const [upcomingLoanEmis, setUpcomingLoanEmis] = useState([])
  const [budgetsList, setBudgetsList] = useState([])
  const [billsList, setBillsList] = useState([])
  const [rpcPeriodSummary, setRpcPeriodSummary] = useState(null)
  const [rpcMonthSummary, setRpcMonthSummary] = useState(null)
  const [mfList, setMfList] = useState(() => {
    try {
      const cached = localStorage.getItem('ft_cached_mutual_funds')
      if (cached) {
        const parsed = JSON.parse(cached)
        if (Array.isArray(parsed) && parsed.length > 0) {
          return enrichFundsWithCachedNavs(parsed)
        }
      }
    } catch {}
    return []
  })

  const toggleWidget = (key) => {
    setWidgetPrefs((prev) => {
      const next = { ...prev, [key]: !prev[key] }
      try {
        localStorage.setItem(WIDGET_PREFS_KEY, JSON.stringify(next))
      } catch {}
      return next
    })
  }

  const fetchData = useCallback(async () => {
    if (!user) return
    setLoading(true)
    setError('')
    try {
      const {
        sipRes,
        debtRes,
        recentRes,
        upcomingRes,
        mfRes,
        trendTxRes,
        catRes,
        budgetRes,
        billRes,
        loansRes,
        loanInstallmentsRes,
      } = await fetchDashboardWorkspaceData(user.id)

      if (trendTxRes.error) throw trendTxRes.error

      const allTxRows = trendTxRes.data || []

      const normalizeTx = (rawTx) => {
        const isSavings =
          rawTx.type === 'savings' ||
          rawTx.note?.startsWith('[Savings]') ||
          (typeof localStorage !== 'undefined' && localStorage.getItem(`ft_tx_type_${rawTx.id}`) === 'savings')
        return isSavings ? { ...rawTx, type: 'savings' } : rawTx
      }

      const rawRecentRows = recentRes.error
        ? allTxRows.slice(0, 6)
        : (recentRes.data || [])
      const normalizedRecent = rawRecentRows.map(normalizeTx)
      const normalizedAll = allTxRows.map(normalizeTx)
      const loadedCats = catRes.data || []

      setCategories(loadedCats)
      setAllTxns(normalizedAll)
      setActiveSips(sipRes.count ?? 0)
      const loadedDebts = debtRes.data || []
      setDebtsList(loadedDebts)
      setTotalDebt(calculateDebtSummary(loadedDebts).totalBorrowed)
      setRecentTxns(normalizedRecent)
      setUpcomingSips(upcomingRes.data || [])
      setBudgetsList(!budgetRes.error && Array.isArray(budgetRes.data) ? budgetRes.data : [])
      setBillsList(!billRes.error && Array.isArray(billRes.data) ? billRes.data : [])
      setLoansList(loansRes && !loansRes.error && Array.isArray(loansRes.data) ? loansRes.data : [])
      setUpcomingLoanEmis(
        loanInstallmentsRes && !loanInstallmentsRes.error && Array.isArray(loanInstallmentsRes.data)
          ? loanInstallmentsRes.data
          : []
      )

      const curStart = startOfMonth()
      const curEnd = endOfMonth()
      const hasCurrentMonthTxns = normalizedAll.some((t) => {
        const d = t.date ? String(t.date).slice(0, 10) : ''
        return d && d >= curStart && d <= curEnd
      })
      if (!hasCurrentMonthTxns && normalizedAll.length > 0 && !autoDetectedPreset) {
        setDatePreset('all_time')
        setAutoDetectedPreset(true)
      } else if (hasCurrentMonthTxns && autoDetectedPreset) {
        setDatePreset((prev) => (prev === 'all_time' ? 'this_month' : prev))
        setAutoDetectedPreset(false)
      }

      checkAndInvalidateMfCache()
      const mfRaw = !mfRes.error && Array.isArray(mfRes.data) ? mfRes.data : []
      const enriched = enrichFundsWithCachedNavs(mfRaw)
      setMfList(enriched)
      try {
        localStorage.setItem('ft_cached_mutual_funds', JSON.stringify(enriched))
      } catch {}
    } catch {
      setError('Unable to load dashboard data. Please refresh.')
    } finally {
      setLoading(false)
    }
  }, [user, autoDetectedPreset])

  // Active Date Range Window
  const activeDateRange = useMemo(() => {
    const now = new Date()
    const y = now.getFullYear()
    const m = now.getMonth()

    if (datePreset === 'picked_month' && /^\d{4}-\d{2}$/.test(selectedMonth)) {
      const [py, pm] = selectedMonth.split('-').map(Number)
      const s = new Date(py, pm - 1, 1)
      const e = new Date(py, pm, 0)
      return { start: fmtDateYmd(s), end: fmtDateYmd(e), label: monthLabel(py, pm) }
    }
    if (datePreset === 'this_month') {
      return { start: startOfMonth(), end: endOfMonth(), label: 'This Month' }
    }
    if (datePreset === 'last_month') {
      const s = new Date(y, m - 1, 1)
      const e = new Date(y, m, 0)
      return { start: fmtDateYmd(s), end: fmtDateYmd(e), label: 'Last Month' }
    }
    if (datePreset === '3_months') {
      const s = new Date(y, m - 2, 1)
      const e = new Date(y, m + 1, 0)
      return { start: fmtDateYmd(s), end: fmtDateYmd(e), label: '3 Months' }
    }
    if (datePreset === '6_months') {
      const s = new Date(y, m - 5, 1)
      const e = new Date(y, m + 1, 0)
      return { start: fmtDateYmd(s), end: fmtDateYmd(e), label: '6 Months' }
    }
    if (datePreset === 'all_time') {
      return { start: '1900-01-01', end: '2999-12-31', label: 'All Time' }
    }
    return {
      start: customStart || startOfMonth(),
      end: customEnd || endOfMonth(),
      label: 'Custom',
    }
  }, [datePreset, selectedMonth, customStart, customEnd])

  // Fetch exact server-side aggregates via SECURITY INVOKER RPC (falls back silently if migration 014 is pending)
  const fetchRpcSummaries = useCallback(async () => {
    if (!user) return
    try {
      const { periodSummary, monthSummary } = await fetchDashboardRpcSummaries({
        datePreset,
        startDate: activeDateRange.start,
        endDate: activeDateRange.end,
      })
      setRpcPeriodSummary(periodSummary)
      setRpcMonthSummary(monthSummary)
    } catch {
      setRpcPeriodSummary(null)
      setRpcMonthSummary(null)
    }
  }, [user, datePreset, activeDateRange.start, activeDateRange.end])

  useEffect(() => {
    fetchData()
    fetchRpcSummaries()

    if (!user) return
    const channel = supabase
      .channel(`realtime-dash-${user.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'transactions', filter: `user_id=eq.${user.id}` },
        () => {
          fetchData()
          fetchRpcSummaries()
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [fetchData, fetchRpcSummaries, user])

  useEffect(() => {
    const handleFocus = () => {
      fetchData()
      fetchRpcSummaries()
    }
    const handleMfUpdated = () => fetchData()
    const handleTxUpdated = () => {
      fetchData()
      fetchRpcSummaries()
    }

    window.addEventListener('focus', handleFocus)
    window.addEventListener('mutual-funds-updated', handleMfUpdated)
    window.addEventListener('transaction-updated', handleTxUpdated)

    return () => {
      window.removeEventListener('focus', handleFocus)
      window.removeEventListener('mutual-funds-updated', handleMfUpdated)
      window.removeEventListener('transaction-updated', handleTxUpdated)
    }
  }, [fetchData, fetchRpcSummaries])

  const periodTxns = useMemo(() => {
    if (datePreset === 'all_time') return allTxns
    return allTxns.filter((tx) => {
      if (!tx.date) return false
      const d = String(tx.date).slice(0, 10)
      return d >= activeDateRange.start && d <= activeDateRange.end
    })
  }, [allTxns, activeDateRange, datePreset])

  const operatingSummary = useMemo(() => {
    if (rpcPeriodSummary && typeof rpcPeriodSummary.totalIncome === 'number') {
      return rpcPeriodSummary
    }
    return calculateOperatingSummary({
      transactions: periodTxns,
      categories,
      sips: upcomingSips,
      debts: debtsList,
    })
  }, [rpcPeriodSummary, periodTxns, categories, upcomingSips, debtsList])

  const periodIncome = operatingSummary.totalIncome
  const periodExpense = operatingSummary.operatingExpenses
  const periodTransfers = operatingSummary.capitalTransfers

  const totalMfValue = useMemo(
    () => mfList.reduce((s, f) => s + Number(f.current_value || 0), 0),
    [mfList]
  )
  const totalMfInvested = useMemo(
    () => mfList.reduce((s, f) => s + Number(f.invested_amount || 0), 0),
    [mfList]
  )
  const totalMfGain = totalMfValue - totalMfInvested
  const mfGainPercent = totalMfInvested > 0 ? ((totalMfGain / totalMfInvested) * 100).toFixed(1) : '0.0'

  const netCashSavings = periodIncome - periodExpense
  const savingsRate =
    periodIncome > 0
      ? Math.round(((periodIncome - periodExpense) / periodIncome) * 100)
      : 0

  const displayInvestedAmount = totalMfValue > 0 ? totalMfValue : totalMfInvested

  // Category Breakdown for active period
  const categoryBreakdown = useMemo(() => {
    if (Array.isArray(rpcPeriodSummary?.categoryBreakdown)) {
      return rpcPeriodSummary.categoryBreakdown.map((item) => ({
        name: item.name,
        amount: Number(item.amount || 0),
      }))
    }

    const catNameMap = new Map(categories.map((c) => [c.id, c.name]))
    const cMap = {}

    for (const tx of periodTxns) {
      if (classifyTransactionType(tx, categories) !== 'OPERATING_EXPENSE') continue
      const amt = Number(tx.amount || 0)
      const cName = catNameMap.get(tx.category_id) || 'Uncategorized'
      cMap[cName] = (cMap[cName] || 0) + amt
    }

    return Object.entries(cMap)
      .map(([name, amount]) => ({ name, amount }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 6)
  }, [rpcPeriodSummary, periodTxns, categories])

  // Dynamic Cashflow Trend — reacts cleanly to datePreset, month picker & 1M/3M/6M/12M toggle
  const effectiveTrendMode = useMemo(() => {
    if (trendRangeOverride) return trendRangeOverride
    if (datePreset === 'this_month' || datePreset === 'last_month' || datePreset === 'picked_month') return '1m'
    if (datePreset === '3_months') return '3m'
    if (datePreset === '6_months') return '6m'
    if (datePreset === 'all_time') return '12m'
    return '6m'
  }, [trendRangeOverride, datePreset])

  const historicalTrends = useMemo(() => {
    const now = new Date()
    let anchorYear = now.getFullYear()
    let anchorMonth = now.getMonth() + 1

    if (datePreset === 'last_month') {
      const lm = new Date(now.getFullYear(), now.getMonth() - 1, 1)
      anchorYear = lm.getFullYear()
      anchorMonth = lm.getMonth() + 1
    } else if (datePreset === 'picked_month' && /^\d{4}-\d{2}$/.test(selectedMonth)) {
      const [py, pm] = selectedMonth.split('-').map(Number)
      anchorYear = py
      anchorMonth = pm
    }

    // Single-month view: show weekly cashflow buckets (Wk 1–Wk 5) inside that exact month
    if (effectiveTrendMode === '1m') {
      const ymPrefix = `${anchorYear}-${String(anchorMonth).padStart(2, '0')}`
      const weeks = [
        { month: 'Wk 1 (1–7)', income: 0, expense: 0 },
        { month: 'Wk 2 (8–14)', income: 0, expense: 0 },
        { month: 'Wk 3 (15–21)', income: 0, expense: 0 },
        { month: 'Wk 4 (22–28)', income: 0, expense: 0 },
        { month: 'Wk 5 (29+)', income: 0, expense: 0 },
      ]
      for (const tx of allTxns) {
        if (!tx.date || !String(tx.date).startsWith(ymPrefix)) continue
        const day = Math.max(1, parseInt(String(tx.date).slice(8, 10), 10) || 1)
        const wIdx = Math.min(4, Math.floor((day - 1) / 7))
        const flowType = classifyTransactionType(tx, categories)
        const amt = Number(tx.amount || 0)
        if (flowType === 'OPERATING_INCOME') weeks[wIdx].income += amt
        else if (flowType === 'OPERATING_EXPENSE') weeks[wIdx].expense += amt
      }
      return weeks
    }

    const monthCount = effectiveTrendMode === '3m' ? 3 : effectiveTrendMode === '12m' ? 12 : 6
    const months = buildMonthsEndingAt(monthCount, anchorYear, anchorMonth)
    const buckets = {}
    months.forEach((m) => {
      const key = `${m.year}-${String(m.month).padStart(2, '0')}`
      buckets[key] = { month: monthLabel(m.year, m.month), income: 0, expense: 0 }
    })

    for (const tx of allTxns) {
      if (!tx.date) continue
      const key = String(tx.date).slice(0, 7)
      if (!buckets[key]) continue
      const flowType = classifyTransactionType(tx, categories)
      const amt = Number(tx.amount || 0)
      if (flowType === 'OPERATING_INCOME') {
        buckets[key].income += amt
      } else if (flowType === 'OPERATING_EXPENSE') {
        buckets[key].expense += amt
      }
    }

    return Object.values(buckets)
  }, [allTxns, categories, datePreset, selectedMonth, effectiveTrendMode])

  const loanTotals = useMemo(() => {
    const outstanding = loansList.reduce((s, l) => s + Number(l.current_principal || 0), 0)
    const monthlyEmi = loansList.reduce((s, l) => s + Number(l.emi_amount || 0), 0)
    return {
      count: loansList.length,
      outstanding,
      monthlyEmi,
      nextEmi: upcomingLoanEmis[0] || null,
    }
  }, [loansList, upcomingLoanEmis])

  const debtSummary = useMemo(
    () => calculateDebtSummary(debtsList),
    [debtsList]
  )
  const activeDebts = debtSummary.activeBorrowings
  const totalLent = debtSummary.totalLent

  const currentMonthSummary = useMemo(() => {
    if (rpcMonthSummary && typeof rpcMonthSummary.totalIncome === 'number') {
      return rpcMonthSummary
    }
    const curStart = startOfMonth()
    const curEnd = endOfMonth()
    const monthTxns = allTxns.filter((tx) => {
      if (!tx.date) return false
      const d = String(tx.date).slice(0, 10)
      return d >= curStart && d <= curEnd
    })
    return calculateOperatingSummary({
      transactions: monthTxns,
      categories,
      sips: upcomingSips,
      debts: debtsList,
    })
  }, [rpcMonthSummary, allTxns, categories, upcomingSips, debtsList])

  const totalMonthlyBudget = useMemo(
    () => budgetsList.reduce((sum, b) => sum + Number(b.monthly_limit || 0), 0),
    [budgetsList]
  )
  const thisMonthExpense = currentMonthSummary.operatingExpenses
  const budgetUsedPct =
    totalMonthlyBudget > 0 ? Math.round((thisMonthExpense / totalMonthlyBudget) * 100) : 0
  const remainingBudget = Math.max(0, totalMonthlyBudget - thisMonthExpense)
  const pendingBills = useMemo(() => billsList.filter((b) => !b.is_paid), [billsList])

  const insights = useMemo(() => {
    if (totalMonthlyBudget > 0 && budgetUsedPct >= 90) {
      return [
        {
          id: 'budget-alert',
          tone: 'warning',
          title: `Monthly budget at ${budgetUsedPct}%`,
          message: `You have spent ${formatCurrency(thisMonthExpense)} out of ${formatCurrency(totalMonthlyBudget)} configured across your budgets.`,
          action: (
            <Link to="/planning?tab=budgets" className="text-xs font-semibold text-amber-800 dark:text-amber-300 hover:underline whitespace-nowrap">
              View Budgets
            </Link>
          ),
        },
      ]
    }
    return []
  }, [totalMonthlyBudget, budgetUsedPct, thisMonthExpense])

  return (
    <Layout title="Financial Dashboard">
      {error && (
        <div className="mb-5">
          <ErrorState message={error} onRetry={fetchData} />
        </div>
      )}

      {loading ? (
        <SkeletonPage />
      ) : (
        <PullToRefresh onRefresh={fetchData}>
          <PwaInstallBanner />

          {/* Clean Period Filter Bar matching crisp Fintech Screenshot */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
              <Calendar className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
              <span className="font-medium">
                Period: <strong className="text-slate-900 dark:text-white">{activeDateRange.label}</strong>
              </span>
              {datePreset !== 'all_time' && (
                <span className="hidden sm:inline text-slate-500 dark:text-slate-400">
                  ({activeDateRange.start} to {activeDateRange.end})
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <div
                className="inline-flex rounded-xl bg-white dark:bg-[#111827] p-1 border border-slate-200 dark:border-slate-700 shadow-2xs flex-wrap"
                role="group"
                aria-label="Reporting period filter"
              >
                {DATE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      setDatePreset(preset.id)
                      setTrendRangeOverride(null)
                      if (preset.id === 'this_month') {
                        setSelectedMonth(getCurrentYearMonth())
                      } else if (preset.id === 'last_month') {
                        const lm = new Date()
                        lm.setDate(1)
                        lm.setMonth(lm.getMonth() - 1)
                        setSelectedMonth(`${lm.getFullYear()}-${String(lm.getMonth() + 1).padStart(2, '0')}`)
                      }
                    }}
                    aria-pressed={datePreset === preset.id}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      datePreset === preset.id
                        ? 'bg-slate-900 text-white dark:bg-blue-600'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <input
                type="month"
                data-testid="dashboard-month-picker"
                value={selectedMonth}
                onChange={(e) => {
                  if (!e.target.value) return
                  setSelectedMonth(e.target.value)
                  setDatePreset('picked_month')
                  setTrendRangeOverride(null)
                }}
                aria-label="Select dashboard month"
                title="Jump directly to a specific month"
                className="input-field py-1 px-2 text-xs w-auto"
              />

              {datePreset === 'custom' && (
                <div className="flex items-center gap-1.5 text-xs">
                  <input
                    type="date"
                    value={customStart}
                    onChange={(e) => setCustomStart(e.target.value)}
                    className="input-field py-1 px-2 text-xs w-auto"
                    aria-label="Start date"
                  />
                  <span className="text-slate-500">–</span>
                  <input
                    type="date"
                    value={customEnd}
                    onChange={(e) => setCustomEnd(e.target.value)}
                    className="input-field py-1 px-2 text-xs w-auto"
                    aria-label="End date"
                  />
                </div>
              )}

              <button
                type="button"
                onClick={() => setShowCustomize((prev) => !prev)}
                aria-expanded={showCustomize}
                className="btn-secondary text-xs py-1.5 px-2.5 inline-flex items-center gap-1.5"
                title="Customize dashboard sections"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Customize</span>
              </button>
            </div>
          </div>

          {showCustomize && (
            <div className="card mb-4 p-3.5 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-900 dark:text-white">
                Visible sections:
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {WIDGET_LABELS.map((w) => (
                  <button
                    key={w.key}
                    type="button"
                    onClick={() => toggleWidget(w.key)}
                    aria-pressed={!!widgetPrefs[w.key]}
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors ${
                      widgetPrefs[w.key]
                        ? 'bg-slate-900 text-white border-slate-900 dark:bg-blue-600 dark:border-blue-600'
                        : 'bg-white dark:bg-[#111827] border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {w.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* TIER 1: 6 Financial Overview Cards (Earned/Income | Spent | Net Savings | Savings/Investment | Invested | Debt) */}
          <section className="card mb-5 p-4 sm:p-5" aria-label="Core financial overview">
            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
              <Link
                to="/transactions?type=income"
                className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-800 hover:border-emerald-300 dark:hover:border-emerald-700 transition-colors"
              >
                <p className="text-xs font-medium text-slate-600 dark:text-slate-300">Earned / Income</p>
                <p
                  className="text-sm sm:text-base font-bold text-emerald-700 dark:text-emerald-400 tabular-nums mt-1 truncate"
                  title={formatCurrency(periodIncome)}
                >
                  {formatCurrency(periodIncome)}
                </p>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5 truncate">
                  {activeDateRange.label}
                </p>
              </Link>

              <Link
                to="/transactions?type=expense"
                className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-800 hover:border-rose-300 dark:hover:border-rose-700 transition-colors"
              >
                <p className="text-xs font-medium text-slate-600 dark:text-slate-300">Spent</p>
                <p
                  className="text-sm sm:text-base font-bold text-rose-700 dark:text-rose-400 tabular-nums mt-1 truncate"
                  title={formatCurrency(periodExpense)}
                >
                  {formatCurrency(periodExpense)}
                </p>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5 truncate">
                  Operating spend
                </p>
              </Link>

              <Link
                to="/transactions"
                className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-800 hover:border-emerald-300 dark:hover:border-emerald-700 transition-colors"
              >
                <p className="text-xs font-medium text-slate-600 dark:text-slate-300">Net Savings</p>
                <p
                  className={`text-sm sm:text-base font-bold tabular-nums mt-1 truncate ${
                    netCashSavings >= 0
                      ? 'text-slate-900 dark:text-white'
                      : 'text-rose-700 dark:text-rose-400'
                  }`}
                  title={formatCurrency(netCashSavings)}
                >
                  {formatCurrency(netCashSavings)}
                </p>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5 truncate tabular-nums">
                  Earned − Spent · {savingsRate}%
                </p>
              </Link>

              <Link
                to="/transactions?type=savings"
                className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-800 hover:border-sky-300 dark:hover:border-sky-700 transition-colors"
              >
                <p className="text-xs font-medium text-slate-600 dark:text-slate-300">Savings / Investment</p>
                <p
                  className="text-sm sm:text-base font-bold text-sky-700 dark:text-sky-400 tabular-nums mt-1 truncate"
                  title={formatCurrency(periodTransfers)}
                >
                  {formatCurrency(periodTransfers)}
                </p>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5 truncate">
                  Logged savings &amp; transfers
                </p>
              </Link>

              <Link
                to="/mutual-funds"
                className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-800 hover:border-indigo-300 dark:hover:border-indigo-700 transition-colors"
              >
                <p className="text-xs font-medium text-slate-600 dark:text-slate-300">Invested</p>
                <p
                  className="text-sm sm:text-base font-bold text-indigo-700 dark:text-indigo-400 tabular-nums mt-1 truncate"
                  title={formatCurrency(displayInvestedAmount)}
                >
                  {formatCurrency(displayInvestedAmount)}
                </p>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5 truncate">
                  {totalMfGain >= 0 ? '+' : ''}
                  {mfGainPercent}% · {activeSips} SIPs · Mutual Funds
                </p>
              </Link>

              <Link
                to="/debts"
                className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-800 hover:border-amber-300 dark:hover:border-amber-700 transition-colors"
              >
                <p className="text-xs font-medium text-slate-600 dark:text-slate-300">Debt</p>
                <p
                  className="text-sm sm:text-base font-bold text-amber-700 dark:text-amber-400 tabular-nums mt-1 truncate"
                  title={formatCurrency(totalDebt)}
                >
                  {formatCurrency(totalDebt)}
                </p>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5 truncate">
                  {totalLent > 0
                    ? `${activeDebts.length} borrowed · Lent ${formatCurrencyShort(totalLent)}`
                    : `Total Outstanding Debt · ${activeDebts.length} loan${activeDebts.length === 1 ? '' : 's'}`}
                </p>
              </Link>
            </div>
          </section>

          {widgetPrefs.insights && insights.length > 0 && (
            <div className="mb-5 space-y-2">
              {insights.map((ins) => (
                <FinancialInsightCard
                  key={ins.id}
                  tone={ins.tone}
                  title={ins.title}
                  message={ins.message}
                  action={ins.action}
                />
              ))}
            </div>
          )}

          {/* Loans Overview Strip */}
          {widgetPrefs.loansSummary && (
            <section className="card mb-5 p-4 sm:p-5" aria-label="Loans overview" data-testid="dashboard-loans-section">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2">
                  <div className="p-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400">
                    <Landmark className="h-4 w-4" />
                  </div>
                  <div>
                    <h2 className="text-sm font-bold text-slate-900 dark:text-white">Loans Overview</h2>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      Active loan principal, monthly EMIs &amp; next installment due
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-3 text-xs font-semibold">
                  <Link to="/loans?tab=schedule" className="text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400">
                    EMI Schedule
                  </Link>
                  <Link to="/loans" className="text-indigo-700 dark:text-indigo-400 hover:underline">
                    Manage Loans →
                  </Link>
                </div>
              </div>

              {loanTotals.count === 0 ? (
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  No active loans tracked yet.{' '}
                  <Link to="/loans" className="font-semibold text-indigo-700 dark:text-indigo-400 hover:underline">
                    Add your first loan
                  </Link>{' '}
                  to monitor EMI schedules, fees, and prepayments here.
                </p>
              ) : (
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-800">
                    <span className="text-slate-600 dark:text-slate-400 block">Active Loans</span>
                    <span className="text-base font-bold text-slate-900 dark:text-white tabular-nums mt-0.5 block">{loanTotals.count}</span>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-800">
                    <span className="text-slate-600 dark:text-slate-400 block">Outstanding Principal</span>
                    <span className="text-base font-bold text-indigo-700 dark:text-indigo-400 tabular-nums mt-0.5 block">{formatCurrency(loanTotals.outstanding)}</span>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-800">
                    <span className="text-slate-600 dark:text-slate-400 block">Monthly EMI</span>
                    <span className="text-base font-bold text-amber-700 dark:text-amber-400 tabular-nums mt-0.5 block">{formatCurrency(loanTotals.monthlyEmi)}</span>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-800">
                    <span className="text-slate-600 dark:text-slate-400 block">Next EMI Due</span>
                    <span className="text-sm font-bold text-slate-900 dark:text-white mt-0.5 block tabular-nums">
                      {loanTotals.nextEmi
                        ? `${formatDate(loanTotals.nextEmi.due_date)} · ${formatCurrency(loanTotals.nextEmi.emi_amount)}`
                        : '—'}
                    </span>
                  </div>
                </div>
              )}
            </section>
          )}

          {/* TIER 2: 2-Column Visual Analytics (7-col Bar Chart + 5-col Category Rose Progress Bars) */}
          {(widgetPrefs.cashflowChart || widgetPrefs.expenseBreakdown) && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 mb-5">
              {widgetPrefs.cashflowChart && (
                <div className={`card flex flex-col justify-between ${widgetPrefs.expenseBreakdown ? 'lg:col-span-7' : 'lg:col-span-12'}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                    <div>
                      <h2 className="text-sm font-bold text-slate-900 dark:text-white" data-testid="dashboard-cashflow-title">
                        Cashflow Trend
                      </h2>
                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        {effectiveTrendMode === '1m'
                          ? `Weekly breakdown · ${activeDateRange.label}`
                          : `${effectiveTrendMode.toUpperCase()} income vs living operating expenses`}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5 border border-slate-200/70 dark:border-slate-700" role="group" aria-label="Cashflow trend range">
                        {[
                          { id: '1m', label: '1M' },
                          { id: '3m', label: '3M' },
                          { id: '6m', label: '6M' },
                          { id: '12m', label: '12M' },
                        ].map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setTrendRangeOverride(opt.id)}
                            aria-pressed={effectiveTrendMode === opt.id}
                            className={`px-2 py-0.5 rounded-md text-[11px] font-semibold cursor-pointer transition-colors ${
                              effectiveTrendMode === opt.id
                                ? 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-2xs'
                                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                      <Link
                        to="/reports"
                        className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline inline-flex items-center gap-1"
                      >
                        <BarChart3 className="h-3.5 w-3.5" /> Reports
                      </Link>
                    </div>
                  </div>
                  <Suspense fallback={<div className="h-[260px] animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800/60" />}>
                    <IncomeExpenseBarChart data={historicalTrends} />
                  </Suspense>
                </div>
              )}

              {widgetPrefs.expenseBreakdown && (
                <div className={`card ${widgetPrefs.cashflowChart ? 'lg:col-span-5' : 'lg:col-span-12'}`}>
                  <div className="flex items-center justify-between mb-3">
                    <div>
                      <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                        Expenses by Category
                      </h2>
                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        {activeDateRange.label}
                      </p>
                    </div>
                    <Link
                      to="/planning?tab=budgets"
                      className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline"
                    >
                      Budgets
                    </Link>
                  </div>

                  {categoryBreakdown.length === 0 ? (
                    <EmptyState
                      title="No expenses in this period"
                      description={`No operating expenses recorded for ${activeDateRange.label.toLowerCase()}.`}
                    />
                  ) : (
                    <div className="space-y-3">
                      {categoryBreakdown.map((cat) => {
                        const sharePct =
                          periodExpense > 0
                            ? Math.min(100, Math.round((cat.amount / periodExpense) * 100))
                            : 0
                        return (
                          <div key={cat.name} className="space-y-1">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                                {cat.name}
                              </span>
                              <span className="font-bold text-slate-900 dark:text-white tabular-nums flex-shrink-0 ml-2">
                                {formatCurrency(cat.amount)}{' '}
                                <span className="text-slate-600 dark:text-slate-400 font-normal">
                                  ({sharePct}%)
                                </span>
                              </span>
                            </div>
                            <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                              <div
                                className="h-full rounded-full bg-rose-500 dark:bg-rose-400 transition-all duration-300"
                                style={{ width: `${sharePct}%` }}
                              />
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TIER 3: Recent Transactions & Upcoming Commitments */}
          {(widgetPrefs.recentTransactions || widgetPrefs.upcomingPayments) && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 mb-5">
              {widgetPrefs.recentTransactions && (
                <div className="card">
                  <div className="flex items-center justify-between mb-4">
                    <div>
                      <h2 className="font-bold text-slate-900 dark:text-white text-sm">
                        Recent Transactions
                      </h2>
                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        Latest ledger entries
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => window.dispatchEvent(new CustomEvent('open-quick-add-tx', { detail: { type: 'expense', autoStartVoice: true } }))}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-xs font-semibold text-indigo-700 dark:text-indigo-300 transition-colors"
                        title="Speak to add transaction via Voice AI"
                      >
                        <Mic className="h-3 w-3" /> Voice AI
                      </button>
                      <button
                        type="button"
                        onClick={() => window.dispatchEvent(new CustomEvent('open-quick-add-tx'))}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors"
                      >
                        <Plus className="h-3 w-3" /> Add
                      </button>
                      <Link
                        to="/transactions"
                        className="text-xs text-blue-700 dark:text-blue-400 hover:underline font-semibold"
                      >
                        View all
                      </Link>
                    </div>
                  </div>

                  {recentTxns.length === 0 ? (
                    <EmptyState
                      title="No transactions recorded yet"
                      description="Click '+ Add' above to log your first income or expense."
                    />
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                      {recentTxns.map((tx) => (
                        <button
                          key={tx.id}
                          type="button"
                          onClick={() => setSelectedTx(tx)}
                          title="Click to inspect details"
                          className="w-full text-left flex items-center justify-between py-2.5 px-2 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors group"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span
                              className={`text-[11px] px-2 py-0.5 rounded-full font-semibold capitalize flex-shrink-0 ${
                                TYPE_STYLES[tx.type] || 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                              }`}
                            >
                              {tx.type === 'savings' ? 'Transfer' : tx.type}
                            </span>
                            <div className="min-w-0">
                              <p className="text-sm text-slate-900 dark:text-slate-100 font-medium truncate group-hover:text-blue-700 dark:group-hover:text-blue-400 transition-colors">
                                {tx.type === 'savings'
                                  ? tx.note?.replace(/^\[Savings\]\s*/, '') || tx.categories?.name || 'Savings Allocation'
                                  : tx.categories?.name || (tx.note ? tx.note.replace(/^\[Savings\]\s*/, '') : 'Uncategorized')}
                              </p>
                              <div className="flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-400 flex-wrap">
                                <span>{formatDate(tx.date)}</span>
                                {(tx.tx_time || tx.time || tx.created_at || localStorage.getItem(`ft_tx_time_${tx.id}`)) && (
                                  <span>
                                    • {formatTime(tx.tx_time || tx.time || tx.created_at || localStorage.getItem(`ft_tx_time_${tx.id}`))}
                                  </span>
                                )}
                                {tx.payment_methods?.name && <span>• {tx.payment_methods.name}</span>}
                              </div>
                            </div>
                          </div>
                          <p
                            className={`font-bold text-sm tabular-nums flex-shrink-0 ml-2 ${
                              tx.type === 'income'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : tx.type === 'savings' || tx.type === 'transfer' || tx.type === 'investment'
                                ? 'text-indigo-700 dark:text-indigo-400'
                                : 'text-rose-700 dark:text-rose-400'
                            }`}
                          >
                            {tx.type === 'income' ? '+' : tx.type === 'savings' ? '' : '-'}
                            {formatCurrency(tx.amount)}
                          </p>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {widgetPrefs.upcomingPayments && (
                <div className="card">
                  <div className="flex items-center justify-between mb-4">
                    <div>
                      <h2 className="font-bold text-slate-900 dark:text-white text-sm">
                        Upcoming Commitments
                      </h2>
                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        Loan EMIs, SIPs, debts &amp; bills
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <Link
                        to="/loans?tab=schedule"
                        className="text-xs text-indigo-700 dark:text-indigo-400 hover:underline font-semibold"
                      >
                        Loans ({upcomingLoanEmis.length})
                      </Link>
                      <Link
                        to="/investments?tab=sips"
                        className="text-xs text-blue-700 dark:text-blue-400 hover:underline font-semibold"
                      >
                        SIPs ({upcomingSips.length})
                      </Link>
                      <Link
                        to="/planning?tab=debts"
                        className="text-xs text-blue-700 dark:text-blue-400 hover:underline font-semibold"
                      >
                        Debts ({activeDebts.length})
                      </Link>
                    </div>
                  </div>

                  {upcomingLoanEmis.length === 0 && upcomingSips.length === 0 && activeDebts.length === 0 && pendingBills.length === 0 ? (
                    <EmptyState
                      title="No upcoming commitments"
                      description="Add recurring SIP schedules, bills, or loan EMIs to track due dates."
                    />
                  ) : (
                    <div className="space-y-2.5">
                      {upcomingLoanEmis.slice(0, 3).map((inst) => {
                        const loanObj = loansList.find((l) => l.id === inst.loan_id)
                        const days = daysUntil(inst.due_date)
                        return (
                          <Link
                            key={`loan-emi-${inst.id}`}
                            to={inst.loan_id ? `/loans/${inst.loan_id}?tab=schedule` : '/loans?tab=schedule'}
                            className="flex items-center justify-between p-3 rounded-xl border border-indigo-200/70 dark:border-indigo-900/60 bg-indigo-50/50 dark:bg-indigo-950/25 hover:border-indigo-300 transition-colors"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-900 text-indigo-800 dark:text-indigo-300">
                                  LOAN EMI
                                </span>
                                <p className="font-semibold text-sm text-slate-900 dark:text-slate-100 truncate">
                                  {loanObj?.loan_name || 'Loan'} #{inst.installment_number}
                                </p>
                              </div>
                              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                                {formatDate(inst.due_date)}
                                {days !== null && ` · ${days === 0 ? 'Due Today' : `in ${days}d`}`}
                              </p>
                            </div>
                            <p className="font-bold text-sm text-indigo-800 dark:text-indigo-300 tabular-nums flex-shrink-0 ml-3">
                              {formatCurrency(inst.emi_amount)}
                            </p>
                          </Link>
                        )
                      })}
                      {upcomingSips.slice(0, 4).map((sip, idx) => {
                        const overdue = isOverdue(sip.next_due_date)
                        const days = daysUntil(sip.next_due_date)
                        return (
                          <div
                            key={`sip-${sip.id || idx}`}
                            className={`flex items-center justify-between p-3 rounded-xl border ${
                              overdue
                                ? 'border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30'
                                : 'border-slate-200/70 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-950 text-indigo-800 dark:text-indigo-300">
                                  SIP
                                </span>
                                <p className="font-semibold text-sm text-slate-900 dark:text-slate-100 truncate">
                                  {sip.name}
                                </p>
                              </div>
                              <div className="flex items-center gap-1.5 mt-1">
                                {overdue ? (
                                  <AlertCircle className="h-3.5 w-3.5 text-rose-700 dark:text-rose-400" />
                                ) : (
                                  <Clock className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
                                )}
                                <p
                                  className={`text-xs ${
                                    overdue
                                      ? 'text-rose-700 dark:text-rose-400 font-medium'
                                      : 'text-slate-600 dark:text-slate-400'
                                  }`}
                                >
                                  {formatDate(sip.next_due_date)}
                                  {days !== null &&
                                    ` · ${overdue ? Math.abs(days) + 'd overdue' : days === 0 ? 'Due Today' : `in ${days}d`}`}
                                </p>
                                <span className="text-[11px] text-slate-600 dark:text-slate-400">
                                  · {frequencyLabel(sip.frequency)}
                                </span>
                              </div>
                            </div>
                            <p className="font-bold text-sm text-slate-900 dark:text-white tabular-nums flex-shrink-0 ml-3">
                              {formatCurrency(sip.amount)}
                            </p>
                          </div>
                        )
                      })}

                      {activeDebts.slice(0, 3).map((debt, idx) => (
                        <div
                          key={`debt-${debt.id || idx}`}
                          className="flex items-center justify-between p-3 rounded-xl border border-amber-200/70 dark:border-amber-900/50 bg-amber-50/50 dark:bg-amber-950/20"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-900 text-amber-800 dark:text-amber-300">
                                EMI
                              </span>
                              <p className="font-semibold text-sm text-slate-900 dark:text-slate-100 truncate">
                                {debt.name || 'Loan Liability'}
                              </p>
                            </div>
                            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 tabular-nums">
                              Outstanding: {formatCurrency(debt.outstanding)}
                              {debt.target_date
                                ? ` · Due ${formatDate(debt.target_date)}`
                                : debt.due_day
                                ? ` · Due day ${debt.due_day}`
                                : ''}
                            </p>
                          </div>
                          <p className="font-bold text-sm text-amber-800 dark:text-amber-400 tabular-nums flex-shrink-0 ml-3">
                            {debt.emi ? formatCurrency(debt.emi) : formatCurrencyShort(debt.outstanding)}
                          </p>
                        </div>
                      ))}

                      {pendingBills.slice(0, 2).map((bill) => (
                        <div
                          key={`bill-${bill.id}`}
                          className="flex items-center justify-between p-3 rounded-xl border border-slate-200/70 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300">
                                BILL
                              </span>
                              <p className="font-semibold text-sm text-slate-900 dark:text-slate-100 truncate">
                                {bill.name}
                              </p>
                            </div>
                            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                              Due day {bill.due_day || '—'}
                            </p>
                          </div>
                          <p className="font-bold text-sm text-slate-900 dark:text-white tabular-nums flex-shrink-0 ml-3">
                            {formatCurrency(bill.amount)}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Compact Monthly Budget Status Strip (below fold if budgets exist) */}
          {widgetPrefs.budgetOverview && totalMonthlyBudget > 0 && (
            <div className="card p-4 sm:p-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2.5">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    Budget Overview (This Month)
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                    Spent {formatCurrency(thisMonthExpense)} of {formatCurrency(totalMonthlyBudget)} · Remaining{' '}
                    {formatCurrency(remainingBudget)} ({budgetUsedPct}%)
                  </p>
                </div>
                <Link
                  to="/planning?tab=budgets"
                  className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline self-start sm:self-auto"
                >
                  Manage Budgets →
                </Link>
              </div>
              <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    budgetUsedPct >= 100 ? 'bg-rose-500' : budgetUsedPct >= 80 ? 'bg-amber-500' : 'bg-emerald-500'
                  }`}
                  style={{ width: `${Math.min(100, budgetUsedPct)}%` }}
                />
              </div>
            </div>
          )}
        </PullToRefresh>
      )}

      {selectedTx && (
        <Suspense fallback={null}>
          <TransactionDetailsModal
            isOpen={!!selectedTx}
            onClose={() => setSelectedTx(null)}
            transaction={selectedTx}
          />
        </Suspense>
      )}
    </Layout>
  )
}
