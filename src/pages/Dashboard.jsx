import { useState, useEffect, useCallback, useMemo, lazy, Suspense } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabaseClient'
import { useAuth } from '../context/AuthContext'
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
  lastNMonths,
  monthLabel,
} from '../utils/dateUtils'
import { frequencyLabel } from '../utils/sipUtils'
import {
  calculateOperatingSummary,
  calculateTrueNetWorth,
  classifyTransactionType,
} from '../utils/financialMathCore'
import { enrichFundsWithCachedNavs, checkAndInvalidateMfCache } from '../utils/mfApi'
import {
  Clock,
  AlertCircle,
  BarChart3,
  ArrowRight,
  Landmark,
  Plus,
  Calendar,
  SlidersHorizontal,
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

const WIDGET_PREFS_KEY = 'ft_dashboard_widgets_v1'
const DEFAULT_WIDGETS = {
  cashflowChart: true,
  expenseBreakdown: true,
  recentTransactions: true,
  upcomingPayments: true,
  budgetOverview: true,
  insights: true,
}

const WIDGET_LABELS = [
  { key: 'cashflowChart', label: '6-Month Cashflow Trend' },
  { key: 'expenseBreakdown', label: 'Expenses by Category' },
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
  const [customAssetsTotal, setCustomAssetsTotal] = useState(0)
  const [recentTxns, setRecentTxns] = useState([])
  const [upcomingSips, setUpcomingSips] = useState([])
  const [debtsList, setDebtsList] = useState([])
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
      const [
        sipRes,
        debtRes,
        recentRes,
        upcomingRes,
        mfRes,
        allTxRes,
        catRes,
        assetRes,
        budgetRes,
        billRes,
      ] = await Promise.all([
        supabase
          .from('sips')
          .select('id, amount, active', { count: 'exact' })
          .eq('user_id', user.id)
          .eq('active', true),

        supabase
          .from('debts')
          .select('id, name, outstanding, emi, due_date, status')
          .eq('user_id', user.id),

        supabase
          .from('transactions')
          .select('*, categories(name), payment_methods(name, type)')
          .eq('user_id', user.id)
          .order('date', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(6),

        supabase
          .from('sips')
          .select('*')
          .eq('user_id', user.id)
          .eq('active', true)
          .order('next_due_date')
          .limit(5),

        supabase
          .from('mutual_funds')
          .select('*')
          .eq('user_id', user.id)
          .order('current_value', { ascending: false }),

        supabase
          .from('transactions')
          .select('id, type, amount, note, date, category_id')
          .eq('user_id', user.id)
          .order('date', { ascending: false })
          .order('created_at', { ascending: false })
          .range(0, 999),

        supabase
          .from('categories')
          .select('id, name, type')
          .eq('user_id', user.id),

        supabase
          .from('net_worth_custom_assets')
          .select('value')
          .eq('user_id', user.id),

        supabase
          .from('budgets')
          .select('id, monthly_limit, category_id')
          .eq('user_id', user.id),

        supabase
          .from('bills')
          .select('id, name, amount, due_day, is_paid')
          .eq('user_id', user.id),
      ])

      if (allTxRes.error) throw allTxRes.error

      let allTxRows = allTxRes.data || []
      // Paginate past PostgREST's default 1,000-row cap so historical or same-month totals are never truncated
      if (allTxRows.length === 1000) {
        const extraRows = []
        for (let page = 1; page < 5; page += 1) {
          const from = page * 1000
          const to = from + 999
          const { data: pageData, error: pageError } = await supabase
            .from('transactions')
            .select('id, type, amount, note, date, category_id')
            .eq('user_id', user.id)
            .order('date', { ascending: false })
            .order('created_at', { ascending: false })
            .range(from, to)
          if (pageError || !pageData?.length) break
          extraRows.push(...pageData)
          if (pageData.length < 1000) break
        }
        if (extraRows.length > 0) {
          allTxRows = [...allTxRows, ...extraRows]
        }
      }

      const normalizeTx = (rawTx) => {
        const isSavings =
          rawTx.type === 'savings' ||
          rawTx.note?.startsWith('[Savings]') ||
          (typeof localStorage !== 'undefined' && localStorage.getItem(`ft_tx_type_${rawTx.id}`) === 'savings')
        return isSavings ? { ...rawTx, type: 'savings' } : rawTx
      }

      const normalizedRecent = (recentRes.data || []).map(normalizeTx)
      const normalizedAll = allTxRows.map(normalizeTx)
      const loadedCats = catRes.data || []

      setCategories(loadedCats)
      setAllTxns(normalizedAll)
      setActiveSips(sipRes.count ?? 0)
      setDebtsList(debtRes.data || [])
      setTotalDebt((debtRes.data || []).reduce((s, d) => s + Number(d.outstanding || 0), 0))
      setCustomAssetsTotal((assetRes.data || []).reduce((s, a) => s + Number(a.value || 0), 0))
      setRecentTxns(normalizedRecent)
      setUpcomingSips(upcomingRes.data || [])
      setBudgetsList(!budgetRes.error && Array.isArray(budgetRes.data) ? budgetRes.data : [])
      setBillsList(!billRes.error && Array.isArray(billRes.data) ? billRes.data : [])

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
  }, [datePreset, customStart, customEnd])

  // Fetch exact server-side aggregates via SECURITY INVOKER RPC (falls back silently if migration 014 is pending)
  const fetchRpcSummaries = useCallback(async () => {
    if (!user) return
    try {
      const pStart = datePreset === 'all_time' ? null : activeDateRange.start
      const pEnd = datePreset === 'all_time' ? null : activeDateRange.end
      const curStart = startOfMonth()
      const curEnd = endOfMonth()
      const sameAsCurMonth = pStart === curStart && pEnd === curEnd

      const [periodRes, monthRes] = await Promise.all([
        supabase.rpc('get_operating_summary', { p_start_date: pStart, p_end_date: pEnd }),
        sameAsCurMonth
          ? Promise.resolve({ data: null, error: null })
          : supabase.rpc('get_operating_summary', { p_start_date: curStart, p_end_date: curEnd }),
      ])

      if (!periodRes.error && periodRes.data && typeof periodRes.data.totalIncome === 'number') {
        setRpcPeriodSummary(periodRes.data)
        setRpcMonthSummary(sameAsCurMonth ? periodRes.data : monthRes.data || null)
      } else {
        setRpcPeriodSummary(null)
        setRpcMonthSummary(null)
      }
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

  const displayInvestedAmount =
    periodTransfers > 0 && datePreset === 'this_month'
      ? totalMfValue + periodTransfers
      : totalMfValue > 0
      ? totalMfValue
      : periodTransfers

  const netWorthMetrics = useMemo(
    () =>
      calculateTrueNetWorth({
        mutualFundsValue: totalMfValue,
        customAssets: customAssetsTotal,
        debtsOutstanding: totalDebt,
      }),
    [totalMfValue, customAssetsTotal, totalDebt]
  )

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

  // 6-Month Historical Cashflow Trends
  const historicalTrends = useMemo(() => {
    const months = lastNMonths(6)
    const buckets = {}
    months.forEach((m) => {
      const key = `${m.year}-${String(m.month).padStart(2, '0')}`
      buckets[key] = { month: monthLabel(m.year, m.month), income: 0, expense: 0 }
    })

    for (const tx of allTxns) {
      if (!tx.date) continue
      const key = tx.date.slice(0, 7)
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
  }, [allTxns, categories])

  const activeDebts = useMemo(
    () => debtsList.filter((d) => Number(d.outstanding || 0) > 0 && d.status !== 'paid'),
    [debtsList]
  )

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
                    onClick={() => setDatePreset(preset.id)}
                    aria-pressed={datePreset === preset.id}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors ${
                      datePreset === preset.id
                        ? 'bg-slate-900 text-white dark:bg-blue-600'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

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

          {/* TIER 1: Unified Net Worth + 5 Financial Tiles Card (Exact Match to Reference) */}
          <section className="card mb-5 p-5 sm:p-6" aria-label="Core financial overview">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
              {/* Left 4 cols: Net Worth */}
              <div className="lg:col-span-4 lg:border-r lg:border-slate-200/80 dark:lg:border-slate-800 lg:pr-6">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                    <Landmark className="h-3.5 w-3.5 text-indigo-700 dark:text-indigo-400" />
                    Net Worth
                  </span>
                  <Link
                    to="/net-worth"
                    className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline inline-flex items-center gap-1"
                  >
                    Details <ArrowRight className="h-3 w-3" />
                  </Link>
                </div>

                <p className="text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white tabular-nums">
                  {formatCurrency(netWorthMetrics.netWorth)}
                </p>

                <div className="flex items-center gap-4 mt-3 pt-3 border-t border-slate-100 dark:border-slate-800/80 text-xs">
                  <div>
                    <span className="text-slate-600 dark:text-slate-400">Assets: </span>
                    <strong className="text-emerald-700 dark:text-emerald-400 tabular-nums">
                      {formatCurrencyShort(netWorthMetrics.totalAssets)}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-600 dark:text-slate-400">Debts: </span>
                    <strong className="text-rose-700 dark:text-rose-400 tabular-nums">
                      {formatCurrencyShort(netWorthMetrics.totalLiabilities)}
                    </strong>
                  </div>
                </div>
              </div>

              {/* Right 8 cols: 5 Inset Metric Cards (Earned | Spent | Savings | Invested | Total Debt) */}
              <div className="lg:col-span-8 grid grid-cols-2 sm:grid-cols-5 gap-3">
                <Link
                  to="/transactions?type=income"
                  className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-800 hover:border-emerald-300 dark:hover:border-emerald-700 transition-colors"
                >
                  <p className="text-xs font-medium text-slate-600 dark:text-slate-300">Earned</p>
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
                  to="/planning?tab=goals"
                  className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-800 hover:border-indigo-300 dark:hover:border-indigo-700 transition-colors"
                >
                  <p className="text-xs font-medium text-slate-600 dark:text-slate-300">Savings</p>
                  <p
                    className={`text-base sm:text-lg font-bold tabular-nums mt-1 ${
                      netCashSavings >= 0
                        ? 'text-slate-900 dark:text-white'
                        : 'text-rose-700 dark:text-rose-400'
                    }`}
                  >
                    {Math.abs(netCashSavings) >= 100000
                      ? formatCurrency(netCashSavings)
                      : formatCurrencyShort(netCashSavings)}
                  </p>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5 truncate tabular-nums">
                    {periodTransfers > 0
                      ? `Transfers / SIP: ${formatCurrencyShort(periodTransfers)}`
                      : `Rate: ${savingsRate}%`}
                  </p>
                </Link>

                <Link
                  to="/investments?tab=portfolio"
                  className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-800 hover:border-indigo-300 dark:hover:border-indigo-700 transition-colors"
                >
                  <p className="text-xs font-medium text-slate-600 dark:text-slate-300">Invested</p>
                  <p className="text-base sm:text-lg font-bold text-indigo-700 dark:text-indigo-400 tabular-nums mt-1">
                    {formatCurrencyShort(displayInvestedAmount)}
                  </p>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5 truncate">
                    {totalMfGain >= 0 ? '+' : ''}
                    {mfGainPercent}% · {activeSips} SIPs
                  </p>
                </Link>

                <Link
                  to="/planning?tab=debts"
                  className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-800 hover:border-amber-300 dark:hover:border-amber-700 transition-colors col-span-2 sm:col-span-1"
                >
                  <p className="text-xs font-medium text-slate-600 dark:text-slate-300">Total Debt</p>
                  <p className="text-base sm:text-lg font-bold text-amber-700 dark:text-amber-400 tabular-nums mt-1">
                    {formatCurrencyShort(totalDebt)}
                  </p>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5 truncate">
                    {activeDebts.length} active loan{activeDebts.length === 1 ? '' : 's'}
                  </p>
                </Link>
              </div>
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

          {/* TIER 2: 2-Column Visual Analytics (7-col Bar Chart + 5-col Category Rose Progress Bars) */}
          {(widgetPrefs.cashflowChart || widgetPrefs.expenseBreakdown) && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 mb-5">
              {widgetPrefs.cashflowChart && (
                <div className={`card flex flex-col justify-between ${widgetPrefs.expenseBreakdown ? 'lg:col-span-7' : 'lg:col-span-12'}`}>
                  <div className="flex items-center justify-between mb-3">
                    <div>
                      <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                        6-Month Cashflow Trend
                      </h2>
                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        Income vs living operating expenses
                      </p>
                    </div>
                    <Link
                      to="/reports"
                      className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline inline-flex items-center gap-1"
                    >
                      <BarChart3 className="h-3.5 w-3.5" /> Reports
                    </Link>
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
                                {(tx.time || tx.created_at || localStorage.getItem(`ft_tx_time_${tx.id}`)) && (
                                  <span>
                                    • {formatTime(tx.time || tx.created_at || localStorage.getItem(`ft_tx_time_${tx.id}`))}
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
                        SIPs &amp; active loan EMIs
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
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

                  {upcomingSips.length === 0 && activeDebts.length === 0 && pendingBills.length === 0 ? (
                    <EmptyState
                      title="No upcoming commitments"
                      description="Add recurring SIP schedules, bills, or loan EMIs to track due dates."
                    />
                  ) : (
                    <div className="space-y-2.5">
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
                              {debt.due_date ? ` · Due ${formatDate(debt.due_date)}` : ''}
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
