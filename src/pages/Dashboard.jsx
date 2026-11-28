import { useState, useEffect, useCallback, useMemo } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabaseClient'
import { useAuth } from '../context/AuthContext'
import Layout from '../components/Layout'
import SkeletonPage from '../components/SkeletonLoader'
import EmptyState from '../components/EmptyState'
import PwaInstallBanner from '../components/PwaInstallBanner'
import TransactionDetailsModal from '../components/TransactionDetailsModal'
import PullToRefresh from '../components/PullToRefresh'
import { IncomeExpenseBarChart } from '../components/Charts'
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
import defaultSips from '../data/default_sips.json'
import savedGrowwData from '../data/groww_holdings.json'
import { enrichFundsWithCachedNavs, checkAndInvalidateMfCache } from '../utils/mfApi'
import {
  Clock,
  AlertCircle,
  BarChart3,
  ArrowRight,
  Landmark,
  Plus,
  Calendar,
} from 'lucide-react'

const TYPE_STYLES = {
  income: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300',
  expense: 'bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-300',
  savings: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-300',
  transfer: 'bg-sky-100 text-sky-800 dark:bg-sky-950/70 dark:text-sky-300',
  investment: 'bg-sky-100 text-sky-800 dark:bg-sky-950/70 dark:text-sky-300',
  debit: 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300',
}

const DATE_PRESETS = [
  { id: 'this_month', label: 'This Month' },
  { id: 'last_month', label: 'Last Month' },
  { id: '3_months', label: '3 Months' },
  { id: '6_months', label: '6 Months' },
  { id: 'all_time', label: 'All Time' },
  { id: 'custom', label: 'Custom' },
]

export default function Dashboard() {
  const { user } = useAuth()
  const [selectedTx, setSelectedTx] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [datePreset, setDatePreset] = useState('this_month')
  const [autoDetectedPreset, setAutoDetectedPreset] = useState(false)
  const [customStart, setCustomStart] = useState(() => startOfMonth())
  const [customEnd, setCustomEnd] = useState(() => endOfMonth())

  const [allTxns, setAllTxns] = useState([])
  const [categories, setCategories] = useState([])
  const [activeSips, setActiveSips] = useState(0)
  const [totalDebt, setTotalDebt] = useState(0)
  const [customAssetsTotal, setCustomAssetsTotal] = useState(0)
  const [recentTxns, setRecentTxns] = useState([])
  const [upcomingSips, setUpcomingSips] = useState([])
  const [debtsList, setDebtsList] = useState([])
  const [mfList, setMfList] = useState(() => {
    try {
      const cached = localStorage.getItem('ft_cached_mutual_funds')
      if (cached) {
        const parsed = JSON.parse(cached)
        if (Array.isArray(parsed) && parsed.length >= savedGrowwData.length) {
          return enrichFundsWithCachedNavs(parsed)
        }
      }
    } catch {}
    return enrichFundsWithCachedNavs(savedGrowwData)
  })

  const fetchData = useCallback(async () => {
    if (!user) return
    setLoading(true)
    setError('')
    try {
      const [sipRes, debtRes, recentRes, upcomingRes, mfRes, allTxRes, catRes, assetRes] = await Promise.all([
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
          .limit(2500),

        supabase
          .from('categories')
          .select('id, name, type')
          .eq('user_id', user.id),

        supabase
          .from('net_worth_custom_assets')
          .select('value')
          .eq('user_id', user.id),
      ])

      if (allTxRes.error) throw allTxRes.error

      const normalizeTx = (rawTx) => {
        const isSavings =
          rawTx.type === 'savings' ||
          rawTx.note?.startsWith('[Savings]') ||
          (typeof localStorage !== 'undefined' && localStorage.getItem(`ft_tx_type_${rawTx.id}`) === 'savings')
        return isSavings ? { ...rawTx, type: 'savings' } : rawTx
      }

      const normalizedRecent = (recentRes.data || []).map(normalizeTx)
      const normalizedAll = (allTxRes.data || []).map(normalizeTx)
      const loadedCats = catRes.data || []

      setCategories(loadedCats)
      setAllTxns(normalizedAll)
      setActiveSips(sipRes.count !== null && sipRes.count > 0 ? sipRes.count : defaultSips.length)
      setDebtsList(debtRes.data || [])
      setTotalDebt((debtRes.data || []).reduce((s, d) => s + Number(d.outstanding || 0), 0))
      setCustomAssetsTotal((assetRes.data || []).reduce((s, a) => s + Number(a.value || 0), 0))
      setRecentTxns(normalizedRecent)
      setUpcomingSips(upcomingRes.data && upcomingRes.data.length > 0 ? upcomingRes.data : defaultSips)

      // Auto-switch from empty current month to All Time if historical records exist
      const curStart = startOfMonth()
      const curEnd = endOfMonth()
      const hasCurrentMonthTxns = normalizedAll.some((t) => t.date && t.date >= curStart && t.date <= curEnd)
      if (!hasCurrentMonthTxns && normalizedAll.length > 0 && !autoDetectedPreset) {
        setDatePreset('all_time')
        setAutoDetectedPreset(true)
      }

      // Mutual funds live sync with caching
      checkAndInvalidateMfCache()
      let mfRaw = !mfRes.error && mfRes.data && mfRes.data.length > 0 ? mfRes.data : []
      if (mfRaw.length === 0) {
        mfRaw = savedGrowwData
      }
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

  useEffect(() => {
    fetchData()

    if (!user) return
    const channel = supabase
      .channel(`realtime-dash-${user.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'transactions', filter: `user_id=eq.${user.id}` },
        () => {
          fetchData()
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [fetchData, user])

  useEffect(() => {
    const handleFocus = () => fetchData()
    const handleMfUpdated = () => fetchData()
    const handleTxUpdated = () => fetchData()

    window.addEventListener('focus', handleFocus)
    window.addEventListener('mutual-funds-updated', handleMfUpdated)
    window.addEventListener('transaction-updated', handleTxUpdated)

    return () => {
      window.removeEventListener('focus', handleFocus)
      window.removeEventListener('mutual-funds-updated', handleMfUpdated)
      window.removeEventListener('transaction-updated', handleTxUpdated)
    }
  }, [fetchData])

  // Active Date Range Window
  const activeDateRange = useMemo(() => {
    const now = new Date()
    const y = now.getFullYear()
    const m = now.getMonth()
    const fmt = (d) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

    if (datePreset === 'this_month') {
      return { start: startOfMonth(), end: endOfMonth(), label: 'This Month' }
    }
    if (datePreset === 'last_month') {
      const s = new Date(y, m - 1, 1)
      const e = new Date(y, m, 0)
      return { start: fmt(s), end: fmt(e), label: 'Last Month' }
    }
    if (datePreset === '3_months') {
      const s = new Date(y, m - 2, 1)
      const e = new Date(y, m + 1, 0)
      return { start: fmt(s), end: fmt(e), label: '3 Months' }
    }
    if (datePreset === '6_months') {
      const s = new Date(y, m - 5, 1)
      const e = new Date(y, m + 1, 0)
      return { start: fmt(s), end: fmt(e), label: '6 Months' }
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

  // Transactions filtered to selected window
  const periodTxns = useMemo(() => {
    if (datePreset === 'all_time') return allTxns
    return allTxns.filter(
      (tx) => tx.date && tx.date >= activeDateRange.start && tx.date <= activeDateRange.end
    )
  }, [allTxns, activeDateRange, datePreset])

  // Centralized Financial Math Core (Zero double counting)
  const operatingSummary = useMemo(
    () =>
      calculateOperatingSummary({
        transactions: periodTxns,
        categories,
        sips: upcomingSips,
        debts: debtsList,
      }),
    [periodTxns, categories, upcomingSips, debtsList]
  )

  const periodIncome = operatingSummary.totalIncome
  const periodExpense = operatingSummary.operatingExpenses
  const periodTransfers = operatingSummary.capitalTransfers

  // Live Mutual Funds & Net Worth Calculations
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

  // Unified Savings & Invested Metrics (never falsely hidden when income isn't logged yet)
  const netCashSavings = periodIncome > 0 ? periodIncome - periodExpense : periodTransfers
  const savingsRate = periodIncome > 0
    ? Math.round(((periodIncome - periodExpense) / periodIncome) * 100)
    : (periodTransfers > 0 ? 100 : 0)

  const displayInvestedAmount = periodTransfers > 0 && datePreset === 'this_month'
    ? totalMfValue + periodTransfers
    : (totalMfValue > 0 ? totalMfValue : periodTransfers)

  const netWorthMetrics = useMemo(
    () =>
      calculateTrueNetWorth({
        mutualFundsValue: totalMfValue,
        customAssets: customAssetsTotal,
        debtsOutstanding: totalDebt,
      }),
    [totalMfValue, customAssetsTotal, totalDebt]
  )

  // Category breakdown for active period
  const categoryBreakdown = useMemo(() => {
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
  }, [periodTxns, categories])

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

  return (
    <Layout title="Financial Dashboard">
      {error && (
        <div
          className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-sm px-4 py-3 rounded-xl mb-5"
          role="alert"
        >
          {error}
        </div>
      )}

      {loading ? (
        <SkeletonPage />
      ) : (
        <PullToRefresh onRefresh={fetchData}>
          <PwaInstallBanner />

          {/* Customizable Date Filter Strip */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <Calendar className="h-3.5 w-3.5 text-slate-400" />
              <span className="font-medium">
                Period: <strong className="text-slate-800 dark:text-slate-200">{activeDateRange.label}</strong>
              </span>
              {datePreset !== 'all_time' && (
                <span className="hidden sm:inline text-slate-400">
                  ({activeDateRange.start} to {activeDateRange.end})
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <div className="inline-flex rounded-xl bg-white dark:bg-slate-900 p-1 border border-slate-200/80 dark:border-slate-800 shadow-2xs flex-wrap">
                {DATE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setDatePreset(preset.id)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${
                      datePreset === preset.id
                        ? 'bg-slate-900 text-white dark:bg-blue-600'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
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
                  <span className="text-slate-400">–</span>
                  <input
                    type="date"
                    value={customEnd}
                    onChange={(e) => setCustomEnd(e.target.value)}
                    className="input-field py-1 px-2 text-xs w-auto"
                    aria-label="End date"
                  />
                </div>
              )}
            </div>
          </div>

          {/* TIER 1: Single Clean Summary answering all 5 Questions (Zero Duplication) */}
          <section className="card mb-5 p-5 sm:p-6">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
              {/* Q1: How much money do I currently have? */}
              <div className="lg:col-span-4 lg:border-r lg:border-slate-200/80 dark:lg:border-slate-800 lg:pr-6">
                <div className="flex items-center justify-between mb-1">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <Landmark className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                    Net Worth
                  </span>
                  <Link
                    to="/net-worth"
                    className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1"
                  >
                    Details <ArrowRight className="h-3 w-3" />
                  </Link>
                </div>

                <p className="text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white tabular-nums">
                  {formatCurrency(netWorthMetrics.netWorth)}
                </p>

                <div className="flex items-center gap-4 mt-3 pt-3 border-t border-slate-100 dark:border-slate-800/80 text-xs">
                  <div>
                    <span className="text-slate-400">Assets: </span>
                    <strong className="text-emerald-600 dark:text-emerald-400 tabular-nums">
                      {formatCurrencyShort(netWorthMetrics.totalAssets)}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-400">Debts: </span>
                    <strong className="text-rose-600 dark:text-rose-400 tabular-nums">
                      {formatCurrencyShort(netWorthMetrics.totalLiabilities)}
                    </strong>
                  </div>
                </div>
              </div>

              {/* Q2 Earned | Q3 Spent | Savings | Q4 Invested | Q5 Debt */}
              <div className="lg:col-span-8 grid grid-cols-2 sm:grid-cols-5 gap-3">
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-800">
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Earned</p>
                  <p className="text-base sm:text-lg font-bold text-emerald-600 dark:text-emerald-400 tabular-nums mt-1">
                    {formatCurrencyShort(periodIncome)}
                  </p>
                  <p className="text-[10px] text-slate-400 mt-0.5 truncate">{activeDateRange.label}</p>
                </div>

                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-800">
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Spent</p>
                  <p className="text-base sm:text-lg font-bold text-rose-600 dark:text-rose-400 tabular-nums mt-1">
                    {formatCurrencyShort(periodExpense)}
                  </p>
                  <p className="text-[10px] text-slate-400 mt-0.5 truncate">Operating spend</p>
                </div>

                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-800">
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Savings</p>
                  <p className={`text-base sm:text-lg font-bold tabular-nums mt-1 ${netCashSavings >= 0 ? 'text-slate-900 dark:text-white' : 'text-rose-600 dark:text-rose-400'}`}>
                    {formatCurrencyShort(netCashSavings)}
                  </p>
                  <p className="text-[10px] text-slate-400 mt-0.5 tabular-nums">Rate: {savingsRate}%</p>
                </div>

                <Link
                  to="/mutual-funds"
                  className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-800 hover:border-indigo-300 dark:hover:border-indigo-700 transition-colors"
                >
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Invested</p>
                  <p className="text-base sm:text-lg font-bold text-indigo-600 dark:text-indigo-400 tabular-nums mt-1">
                    {formatCurrencyShort(displayInvestedAmount)}
                  </p>
                  <p className="text-[10px] text-slate-400 mt-0.5 truncate">
                    {totalMfGain >= 0 ? '+' : ''}{mfGainPercent}% · {activeSips} SIPs
                  </p>
                </Link>

                <Link
                  to="/debts"
                  className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-800 hover:border-amber-300 dark:hover:border-amber-700 transition-colors col-span-2 sm:col-span-1"
                >
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Total Debt</p>
                  <p className="text-base sm:text-lg font-bold text-amber-600 dark:text-amber-400 tabular-nums mt-1">
                    {formatCurrencyShort(totalDebt)}
                  </p>
                  <p className="text-[10px] text-slate-400 mt-0.5 truncate">
                    {activeDebts.length} active loan{activeDebts.length === 1 ? '' : 's'}
                  </p>
                </Link>
              </div>
            </div>
          </section>

          {/* TIER 2: 2-Column Visual Analytics */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 mb-5">
            <div className="card lg:col-span-7 flex flex-col justify-between">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    6-Month Cashflow Trend
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Income vs living operating expenses
                  </p>
                </div>
                <Link
                  to="/reports"
                  className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1"
                >
                  <BarChart3 className="h-3.5 w-3.5" /> Reports
                </Link>
              </div>
              <IncomeExpenseBarChart data={historicalTrends} />
            </div>

            <div className="card lg:col-span-5">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    Expenses by Category
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {activeDateRange.label}
                  </p>
                </div>
                <Link to="/budgets" className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline">
                  Budgets
                </Link>
              </div>

              {categoryBreakdown.length === 0 ? (
                <p className="text-xs text-slate-400 py-8 text-center">
                  No operating expenses recorded for {activeDateRange.label.toLowerCase()}.
                </p>
              ) : (
                <div className="space-y-3">
                  {categoryBreakdown.map((cat) => {
                    const sharePct = periodExpense > 0 ? Math.min(100, Math.round((cat.amount / periodExpense) * 100)) : 0
                    return (
                      <div key={cat.name} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-slate-700 dark:text-slate-200">{cat.name}</span>
                          <span className="font-bold text-slate-900 dark:text-white tabular-nums">
                            {formatCurrency(cat.amount)} <span className="text-slate-400 font-normal">({sharePct}%)</span>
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
          </div>

          {/* TIER 3: Recent Transactions & Upcoming Commitments */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Recent Transactions */}
            <div className="card">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="font-bold text-slate-900 dark:text-white text-sm">Recent Transactions</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Latest ledger entries</p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => window.dispatchEvent(new CustomEvent('open-quick-add-tx'))}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors"
                  >
                    <Plus className="h-3 w-3" /> Add
                  </button>
                  <Link to="/transactions" className="text-xs text-blue-600 dark:text-blue-400 hover:underline font-semibold">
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
                    <div
                      key={tx.id}
                      onClick={() => setSelectedTx(tx)}
                      title="Click to inspect details"
                      className="flex items-center justify-between py-2.5 px-2 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer transition-colors group"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded-full font-semibold capitalize flex-shrink-0 ${
                            TYPE_STYLES[tx.type] || 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {tx.type}
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm text-slate-800 dark:text-slate-200 font-medium truncate group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                            {tx.type === 'savings'
                              ? tx.note?.replace(/^\[Savings\]\s*/, '') || tx.categories?.name || 'Savings Allocation'
                              : tx.categories?.name || (tx.note ? tx.note.replace(/^\[Savings\]\s*/, '') : 'Uncategorized')}
                          </p>
                          <div className="flex items-center gap-2 text-[11px] text-slate-400 dark:text-slate-500 flex-wrap">
                            <span>{formatDate(tx.date)}</span>
                            {(tx.time || tx.created_at || localStorage.getItem(`ft_tx_time_${tx.id}`)) && (
                              <span>• {formatTime(tx.time || tx.created_at || localStorage.getItem(`ft_tx_time_${tx.id}`))}</span>
                            )}
                            {tx.payment_methods?.name && <span>• {tx.payment_methods.name}</span>}
                          </div>
                        </div>
                      </div>
                      <p
                        className={`font-bold text-sm tabular-nums flex-shrink-0 ml-2 ${
                          tx.type === 'income'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : tx.type === 'savings' || tx.type === 'transfer' || tx.type === 'investment'
                            ? 'text-indigo-600 dark:text-indigo-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {tx.type === 'income' ? '+' : tx.type === 'savings' ? '' : '-'}
                        {formatCurrency(tx.amount)}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Upcoming Commitments (SIPs + Loan EMIs) */}
            <div className="card">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="font-bold text-slate-900 dark:text-white text-sm">Upcoming Commitments</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">SIPs &amp; active loan EMIs</p>
                </div>
                <div className="flex items-center gap-3">
                  <Link to="/sips" className="text-xs text-blue-600 dark:text-blue-400 hover:underline font-semibold">
                    SIPs ({upcomingSips.length})
                  </Link>
                  <Link to="/debts" className="text-xs text-blue-600 dark:text-blue-400 hover:underline font-semibold">
                    Debts ({activeDebts.length})
                  </Link>
                </div>
              </div>

              {upcomingSips.length === 0 && activeDebts.length === 0 ? (
                <EmptyState
                  title="No upcoming commitments"
                  description="Add recurring SIP schedules or loan EMIs to track due dates."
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
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300">
                              SIP
                            </span>
                            <p className="font-semibold text-sm text-slate-800 dark:text-slate-100 truncate">
                              {sip.name}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 mt-1">
                            {overdue ? (
                              <AlertCircle className="h-3.5 w-3.5 text-rose-500" />
                            ) : (
                              <Clock className="h-3.5 w-3.5 text-slate-400" />
                            )}
                            <p className={`text-xs ${overdue ? 'text-rose-600 dark:text-rose-400 font-medium' : 'text-slate-500 dark:text-slate-400'}`}>
                              {formatDate(sip.next_due_date)}
                              {days !== null &&
                                ` · ${overdue ? Math.abs(days) + 'd overdue' : days === 0 ? 'Due Today' : `in ${days}d`}`}
                            </p>
                            <span className="text-[11px] text-slate-400">· {frequencyLabel(sip.frequency)}</span>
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
                          <p className="font-semibold text-sm text-slate-800 dark:text-slate-100 truncate">
                            {debt.name || 'Loan Liability'}
                          </p>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                          Outstanding: {formatCurrency(debt.outstanding)}
                          {debt.due_date ? ` · Due ${formatDate(debt.due_date)}` : ''}
                        </p>
                      </div>
                      <p className="font-bold text-sm text-amber-700 dark:text-amber-400 tabular-nums flex-shrink-0 ml-3">
                        {debt.emi ? formatCurrency(debt.emi) : formatCurrencyShort(debt.outstanding)}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </PullToRefresh>
      )}

      {selectedTx && (
        <TransactionDetailsModal
          isOpen={!!selectedTx}
          onClose={() => setSelectedTx(null)}
          transaction={selectedTx}
        />
      )}
    </Layout>
  )
}
