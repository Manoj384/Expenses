import { useState, useEffect, useCallback, lazy, Suspense } from 'react'
import { useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabaseClient'
import { useAuth } from '../context/AuthContext'
import Layout from '../components/Layout'
import LoadingSpinner from '../components/LoadingSpinner'
import SkeletonPage from '../components/SkeletonLoader'
import ToolsMenu from '../components/ToolsMenu'
import { PageHeader, TabNavigation, ChartCard, ErrorState } from '../components/DesignSystem'
const IncomeExpenseBarChart = lazy(() =>
  import('../components/Charts').then((m) => ({ default: m.IncomeExpenseBarChart }))
)
const ExpensePieChart = lazy(() =>
  import('../components/Charts').then((m) => ({ default: m.ExpensePieChart }))
)
const PaymentMethodPieChart = lazy(() =>
  import('../components/Charts').then((m) => ({ default: m.PaymentMethodPieChart }))
)
const DailySpendingAreaChart = lazy(() =>
  import('../components/Charts').then((m) => ({ default: m.DailySpendingAreaChart }))
)
const YearOverYearBarChart = lazy(() =>
  import('../components/Charts').then((m) => ({ default: m.YearOverYearBarChart }))
)
import { lastNMonths, monthLabel } from '../utils/dateUtils'
import { formatCurrency } from '../utils/formatCurrency'
const ShareableMonthlyReportModal = lazy(() => import('../components/ShareableMonthlyReportModal'))
const MonthlyReconciliationModal = lazy(() => import('../components/MonthlyReconciliationModal'))
import { TrendingUp, TrendingDown, PiggyBank, Tag, Printer, Download, FileSpreadsheet, Share2, Sparkles, Calculator, Scale, BarChart2, Compass } from 'lucide-react'

const FinancialPlanningPage = lazy(() => import('./FinancialPlanningPage'))

const PERIOD_OPTIONS = [3, 6, 12]

const REPORT_TABS = [
  { id: 'reports', label: 'Analytics & Statements', icon: BarChart2 },
  { id: 'planning', label: 'Forecasting, Tax & FIRE Lab', icon: Compass },
]

export default function Reports({ initialTab = 'reports' }) {
  const { user } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const urlTab = searchParams.get('tab')
  const [activeTab, setActiveTab] = useState(
    urlTab && REPORT_TABS.some((t) => t.id === urlTab) ? urlTab : initialTab
  )

  useEffect(() => {
    if (urlTab && REPORT_TABS.some((t) => t.id === urlTab)) {
      setActiveTab(urlTab)
    } else if (initialTab) {
      setActiveTab(initialTab)
    }
  }, [urlTab, initialTab])

  const handleSelectTab = (tabId) => {
    setActiveTab(tabId)
    setSearchParams({ tab: tabId }, { replace: true })
  }
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [period, setPeriod] = useState(6)
  const [showShareModal, setShowShareModal] = useState(false)
  const [showReconciliationModal, setShowReconciliationModal] = useState(false)
  const [reconMonths, setReconMonths] = useState([])
  const [reconData, setReconData] = useState({})

  const [barData, setBarData] = useState([])
  const [yoyData, setYoyData] = useState([])
  const [categoryData, setCategoryData] = useState([])
  const [paymentData, setPaymentData] = useState([])
  const [dailyData, setDailyData] = useState([])
  const [summary, setSummary] = useState({
    totalIncome: 0,
    totalExpense: 0,
    netSavings: 0,
    savingsRate: 0,
    topCategory: '—',
    topMethod: '—',
  })

  const fetchData = useCallback(async () => {
    if (!user) return
    setLoading(true)
    setError('')
    try {
      const months = lastNMonths(period)
      const startDate = `${months[0].year}-${String(months[0].month).padStart(2, '0')}-01`
      const lastM = months[months.length - 1]
      const lastDay = new Date(lastM.year, lastM.month, 0).getDate()
      const endDate = `${lastM.year}-${String(lastM.month).padStart(2, '0')}-${lastDay}`

      const priorStartDate = `${months[0].year - 1}-${String(months[0].month).padStart(2, '0')}-01`
      const priorEndDate = `${lastM.year - 1}-${String(lastM.month).padStart(2, '0')}-${lastDay}`

      const [{ data: txns, error: txErr }, { data: priorTxns }] = await Promise.all([
        supabase
          .from('transactions')
          .select('id, type, amount, note, date, categories(name), payment_methods(name)')
          .eq('user_id', user.id)
          .gte('date', startDate)
          .lte('date', endDate)
          .order('date', { ascending: true }),
        supabase
          .from('transactions')
          .select('id, type, amount, note, date')
          .eq('user_id', user.id)
          .gte('date', priorStartDate)
          .lte('date', priorEndDate)
      ])

      if (txErr) throw txErr

      // 1. Monthly Bar Chart Data
      const monthMap = {}
      months.forEach((m) => {
        const key = `${m.year}-${String(m.month).padStart(2, '0')}`
        monthMap[key] = { month: monthLabel(m.year, m.month), income: 0, expense: 0 }
      })

      let totalIncome = 0
      let totalExpense = 0
      let totalSavings = 0
      const catMap = {}
      const payMap = {}
      const dayMap = {}

      for (const rawTx of txns || []) {
        const isSavings = rawTx.type === 'savings' || rawTx.note?.startsWith('[Savings]') || (typeof localStorage !== 'undefined' && localStorage.getItem(`ft_tx_type_${rawTx.id}`) === 'savings')
        const tx = isSavings ? { ...rawTx, type: 'savings' } : rawTx
        const amount = Number(tx.amount)
        const mKey = tx.date.slice(0, 7)

        if (tx.type === 'income') {
          totalIncome += amount
          if (monthMap[mKey]) monthMap[mKey].income += amount
        } else if (tx.type === 'savings') {
          totalSavings += amount
          if (monthMap[mKey]) monthMap[mKey].savings = (monthMap[mKey].savings || 0) + amount
        } else {
          // expense or debit
          totalExpense += amount
          if (monthMap[mKey]) monthMap[mKey].expense += amount

          // Category distribution
          const catName = tx.categories?.name || 'Uncategorized'
          catMap[catName] = (catMap[catName] || 0) + amount

          // Payment method distribution
          const payName = tx.payment_methods?.name || 'Unspecified'
          payMap[payName] = (payMap[payName] || 0) + amount

          // Daily trend (last 30 days of data in range)
          dayMap[tx.date] = (dayMap[tx.date] || 0) + amount
        }
      }

      setBarData(Object.values(monthMap))
      setReconData(monthMap)
      setReconMonths(
        months.map((m) => {
          const key = `${m.year}-${String(m.month).padStart(2, '0')}`
          return { key, label: monthLabel(m.year, m.month) }
        })
      )

      // Year-over-Year (YoY) comparison data
      const yoyArr = months.map((m) => {
        const curKey = `${m.year}-${String(m.month).padStart(2, '0')}`
        const priorKey = `${m.year - 1}-${String(m.month).padStart(2, '0')}`
        const thisYearExp = monthMap[curKey]?.expense || 0
        const lastYearExp = (priorTxns || [])
          .filter((t) => t.date.startsWith(priorKey) && t.type !== 'income' && t.type !== 'savings')
          .reduce((sum, t) => sum + Number(t.amount), 0)

        return {
          month: monthLabel(m.year, m.month),
          thisYear: thisYearExp,
          lastYear: lastYearExp,
        }
      })
      setYoyData(yoyArr)

      // Category breakdown list
      const catArr = Object.entries(catMap)
        .map(([name, value]) => ({ name, value }))
        .sort((a, b) => b.value - a.value)
      setCategoryData(catArr)

      // Payment method breakdown list
      const payArr = Object.entries(payMap)
        .map(([name, value]) => ({ name, value }))
        .sort((a, b) => b.value - a.value)
      setPaymentData(payArr)

      // Daily area chart
      const dailyArr = Object.entries(dayMap)
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([date, expense]) => ({
          date: date.slice(5), // MM-DD
          expense,
        }))
      setDailyData(dailyArr)

      const unspentSurplus = totalIncome - totalExpense
      const netSavings = totalIncome > 0
        ? unspentSurplus
        : (totalSavings > 0 ? (totalSavings - totalExpense) : unspentSurplus)
      const savingsRate = totalIncome > 0
        ? ((Math.max(0, netSavings) / totalIncome) * 100).toFixed(1)
        : (totalSavings > 0 ? 100 : 0)

      setSummary({
        totalIncome,
        totalExpense,
        totalSavings,
        netSavings,
        savingsRate,
        topCategory: catArr[0]?.name || '—',
        topMethod: payArr[0]?.name || '—',
      })
    } catch {
      setError('Unable to load analytical report data.')
    } finally {
      setLoading(false)
    }
  }, [user, period])

  useEffect(() => {
    fetchData()
  }, [fetchData])

  const handleExportCsv = () => {
    let csv = 'Month,Inflow (Income),Outflow (Expense),Net Savings\n'
    barData.forEach((row) => {
      csv += `"${row.month}",${row.income},${row.expense},${row.income - row.expense}\n`
    })
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `Financial_Report_${period}_Months.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const handlePrintReport = () => {
    window.print()
  }

  return (
    <Layout title="Reports & Insights">
      <PageHeader
        title="Reports & Insights"
        description="Analyze multi-month cash flow, category breakdown, payment channels, and long-term projections"
      />

      <TabNavigation
        tabs={REPORT_TABS}
        activeTab={activeTab}
        onChange={handleSelectTab}
        ariaLabel="Reports and planning views"
      />

      {activeTab === 'planning' ? (
        <Suspense fallback={<LoadingSpinner text="Loading forecasting & tax lab..." />}>
          <FinancialPlanningPage isEmbedded />
        </Suspense>
      ) : (
        <>
      {error && (
        <div className="mb-4">
          <ErrorState message={error} onRetry={fetchData} />
        </div>
      )}

      {/* Period selector & Export Actions */}
      <div className="flex items-center justify-between flex-wrap gap-3 mb-6">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs text-[#64748B] dark:text-[#94A3B8] font-medium">Reporting Range:</span>
          {PERIOD_OPTIONS.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPeriod(p)}
              aria-pressed={period === p}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                period === p
                  ? 'bg-[#4F46E5] text-white shadow-2xs'
                  : 'bg-white dark:bg-[#111827] text-[#64748B] dark:text-[#94A3B8] border border-[#E2E8F0] dark:border-[#334155] hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              Last {p} Months
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <ToolsMenu
            label="Tools"
            items={[
              {
                label: 'Tax Planner',
                hint: 'Old vs New Regime (FY 2026–27)',
                icon: Calculator,
                iconClass: 'text-emerald-600 dark:text-emerald-400',
                onClick: () => window.dispatchEvent(new CustomEvent('open-tax-planner')),
              },
              {
                label: 'Reconcile Books',
                hint: 'Verify statements & seal the month',
                icon: Scale,
                iconClass: 'text-indigo-600 dark:text-indigo-400',
                onClick: () => setShowReconciliationModal(true),
              },
              { divider: true },
              {
                label: 'Export CSV',
                hint: 'Download monthly totals spreadsheet',
                icon: Download,
                iconClass: 'text-emerald-600 dark:text-emerald-400',
                onClick: handleExportCsv,
              },
              {
                label: 'Print Report',
                hint: 'Print or save page as PDF',
                icon: Printer,
                iconClass: 'text-blue-600 dark:text-blue-400',
                onClick: handlePrintReport,
              },
            ]}
          />
          <button
            type="button"
            onClick={() => setShowShareModal(true)}
            className="btn-primary text-xs inline-flex items-center gap-1.5"
            title="Generate Executive Monthly Wealth Summary Card"
          >
            <Sparkles className="h-3.5 w-3.5 text-amber-300" />
            <span>Executive Report &amp; PDF</span>
          </button>
        </div>
      </div>


      {loading ? (
        <SkeletonPage />
      ) : (
        <div className="space-y-6">
          {/* Key KPI summary cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="card p-5">
              <div className="flex items-center justify-between text-[#64748B] dark:text-[#94A3B8] mb-1">
                <span className="text-xs font-medium">Total Inflow</span>
                <TrendingUp className="h-4 w-4 text-[#15803D] dark:text-emerald-400" />
              </div>
              <p className="text-2xl font-bold text-[#15803D] dark:text-emerald-400 tabular-nums">{formatCurrency(summary.totalIncome)}</p>
              <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-1">Over {period} months</p>
            </div>

            <div className="card p-5">
              <div className="flex items-center justify-between text-[#64748B] dark:text-[#94A3B8] mb-1">
                <span className="text-xs font-medium">Total Outflow</span>
                <TrendingDown className="h-4 w-4 text-[#DC2626] dark:text-rose-400" />
              </div>
              <p className="text-2xl font-bold text-[#DC2626] dark:text-rose-400 tabular-nums">{formatCurrency(summary.totalExpense)}</p>
              <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-1">Operating expenses + Debits</p>
            </div>

            <div className="card p-5">
              <div className="flex items-center justify-between text-[#64748B] dark:text-[#94A3B8] mb-1">
                <span className="text-xs font-medium">Net Savings</span>
                <PiggyBank className="h-4 w-4 text-[#4F46E5] dark:text-indigo-400" />
              </div>
              <p className={`text-2xl font-bold tabular-nums ${summary.netSavings >= 0 ? 'text-[#4F46E5] dark:text-indigo-400' : 'text-[#DC2626] dark:text-rose-400'}`}>
                {formatCurrency(summary.netSavings)}
              </p>
              <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-1 tabular-nums">
                {summary.totalSavings > 0
                  ? `Savings: ${formatCurrency(summary.totalSavings)} • Rate: ${summary.savingsRate}%`
                  : `Savings Rate: ${summary.savingsRate}%`}
              </p>
            </div>

            <div className="card p-5">
              <div className="flex items-center justify-between text-[#64748B] dark:text-[#94A3B8] mb-1">
                <span className="text-xs font-medium">Top Spend Driver</span>
                <Tag className="h-4 w-4 text-[#4F46E5] dark:text-indigo-400" />
              </div>
              <p className="text-lg font-bold text-[#0F172A] dark:text-[#F8FAFC] truncate">{summary.topCategory}</p>
              <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-1">Top Method: {summary.topMethod}</p>
            </div>
          </div>

          <ChartCard title="Monthly Inflow vs Outflow & Net Cash Flow">
            <Suspense fallback={<div className="h-[260px] animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800/60" />}>
              <IncomeExpenseBarChart data={barData} />
            </Suspense>
          </ChartCard>

          <ChartCard
            title="Year-over-Year (YoY) Expense Comparison"
            subtitle="Benchmark current spending against the exact same months of the previous year"
            rightAction={
              <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-indigo-50 text-[#4F46E5] dark:bg-indigo-950/60 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                YoY Trend
              </span>
            }
          >
            <Suspense fallback={<div className="h-[260px] animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800/60" />}>
              <YearOverYearBarChart data={yoyData} />
            </Suspense>
          </ChartCard>

          {dailyData.length > 0 && (
            <ChartCard title="Daily Outflow Velocity & Trend">
              <Suspense fallback={<div className="h-[240px] animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800/60" />}>
                <DailySpendingAreaChart data={dailyData} />
              </Suspense>
            </ChartCard>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <ChartCard title="Expense Breakdown by Category">
              <Suspense fallback={<div className="h-[260px] animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800/60" />}>
                <ExpensePieChart data={categoryData} />
              </Suspense>
            </ChartCard>

            <ChartCard title="Expenses by Payment Method">
              <Suspense fallback={<div className="h-[260px] animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800/60" />}>
                <PaymentMethodPieChart data={paymentData} />
              </Suspense>
            </ChartCard>
          </div>
        </div>
      )}

      <Suspense fallback={null}>
        {showShareModal && (
          <ShareableMonthlyReportModal
            isOpen={showShareModal}
            onClose={() => setShowShareModal(false)}
            month={new Date().toLocaleString('default', { month: 'long', year: 'numeric' })}
            income={summary.totalIncome / (period || 1)}
            expense={summary.totalExpense / (period || 1)}
            debtsTotal={0}
          />
        )}

        {showReconciliationModal && (
          <MonthlyReconciliationModal
            isOpen={showReconciliationModal}
            onClose={() => setShowReconciliationModal(false)}
            months={reconMonths}
            monthlyData={reconData}
          />
        )}
      </Suspense>
        </>
      )}
    </Layout>
  )
}

