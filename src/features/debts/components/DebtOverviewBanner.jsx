import { useState, useRef, useEffect } from 'react'
import {
  Plus,
  Search,
  X,
  TrendingDown,
  CalendarClock,
  ArrowDownLeft,
  CheckCircle2,
  SlidersHorizontal,
  Sparkles,
  Users,
  ChevronDown,
  ArrowUpDown,
} from 'lucide-react'
import { formatCurrency } from '../../../utils/formatCurrency'
import { DEBT_TYPES, DEBT_SORT_OPTIONS } from '../utils/debtHelpers'

export default function DebtOverviewBanner({
  metrics,
  debtsCountByTab,
  tabFilter,
  setTabFilter,
  categoryFilter,
  setCategoryFilter,
  searchQuery,
  setSearchQuery,
  sortBy,
  setSortBy,
  onOpenAdd,
  onOpenOptimizer,
  onOpenSplitBill,
}) {
  const [toolsOpen, setToolsOpen] = useState(false)
  const toolsRef = useRef(null)

  useEffect(() => {
    if (!toolsOpen) return undefined
    const handleOutside = (e) => {
      if (toolsRef.current && !toolsRef.current.contains(e.target)) {
        setToolsOpen(false)
      }
    }
    const handleKey = (e) => {
      if (e.key === 'Escape') setToolsOpen(false)
    }
    document.addEventListener('mousedown', handleOutside)
    document.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('mousedown', handleOutside)
      document.removeEventListener('keydown', handleKey)
    }
  }, [toolsOpen])

  const statusTabs = [
    { id: 'active', label: 'Active Debts', count: debtsCountByTab.active },
    { id: 'lent', label: 'Money Lent', count: debtsCountByTab.lent },
    { id: 'cleared', label: 'Settled', count: debtsCountByTab.cleared },
    { id: 'all', label: 'All Records', count: debtsCountByTab.all },
  ]

  const monthlyChange = metrics?.monthlyChange

  return (
    <div className="space-y-4">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-slate-100 tracking-tight">
            Debts &amp; Loans
          </h1>
          <p className="text-xs sm:text-sm text-gray-500 dark:text-slate-400 mt-0.5">
            Track borrowed obligations, scheduled EMIs, and money to collect.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* Compact Tools Menu */}
          <div className="relative" ref={toolsRef}>
            <button
              type="button"
              onClick={() => setToolsOpen((prev) => !prev)}
              aria-expanded={toolsOpen}
              aria-haspopup="menu"
              data-testid="debt-tools-menu-btn"
              className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-gray-700 dark:text-slate-200 text-sm font-medium hover:bg-gray-50 dark:hover:bg-slate-700/70 transition-colors cursor-pointer"
            >
              <SlidersHorizontal className="w-4 h-4 text-gray-500 dark:text-slate-400" />
              <span>Tools</span>
              <ChevronDown className={`w-3.5 h-3.5 transition-transform ${toolsOpen ? 'rotate-180' : ''}`} />
            </button>

            {toolsOpen && (
              <div
                role="menu"
                className="absolute right-0 sm:right-0 left-0 sm:left-auto mt-1.5 w-52 rounded-xl bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 shadow-lg py-1.5 z-30"
              >
                <button
                  type="button"
                  role="menuitem"
                  data-testid="open-payoff-optimizer-btn"
                  onClick={() => {
                    setToolsOpen(false)
                    onOpenOptimizer()
                  }}
                  className="w-full flex items-center gap-2.5 px-3.5 py-2 text-left text-sm text-gray-700 dark:text-slate-200 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 transition-colors cursor-pointer"
                >
                  <Sparkles className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                  <div>
                    <p className="font-medium leading-tight">Payoff Optimizer</p>
                    <p className="text-[11px] text-gray-500 dark:text-slate-400">Avalanche vs Snowball</p>
                  </div>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  data-testid="open-split-bill-btn"
                  onClick={() => {
                    setToolsOpen(false)
                    onOpenSplitBill()
                  }}
                  className="w-full flex items-center gap-2.5 px-3.5 py-2 text-left text-sm text-gray-700 dark:text-slate-200 hover:bg-emerald-50 dark:hover:bg-emerald-900/30 transition-colors cursor-pointer"
                >
                  <Users className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <div>
                    <p className="font-medium leading-tight">Split Bill</p>
                    <p className="text-[11px] text-gray-500 dark:text-slate-400">Create lent IOUs fast</p>
                  </div>
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onOpenAdd}
            data-testid="add-debt-btn"
            className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold shadow-sm transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Debt</span>
          </button>
        </div>
      </div>

      {/* Balanced Overview Metrics Grid: 1 Dominant Primary Card + 3 Compact Secondary Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
        {/* Primary Card: Total Outstanding Debt */}
        <div
          data-testid="overview-total-debt-card"
          className="lg:col-span-5 rounded-2xl bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-800/70 p-5 shadow-sm flex flex-col justify-between relative overflow-hidden"
        >
          <div className="absolute inset-x-0 top-0 h-1 bg-indigo-600 dark:bg-indigo-500" />
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-indigo-700 dark:text-indigo-400">
                Total Outstanding Debt
              </p>
              <p
                data-testid="overview-total-debt-amount"
                className="text-2xl sm:text-3xl font-bold text-gray-900 dark:text-slate-100 tabular-nums mt-1.5"
              >
                {formatCurrency(metrics.totalBorrowedOutstanding)}
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-900/40 border border-indigo-100 dark:border-indigo-800 flex items-center justify-center shrink-0">
              <TrendingDown className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-gray-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-medium text-gray-600 dark:text-slate-300">
              {metrics.activeBorrowedCount}{' '}
              {metrics.activeBorrowedCount === 1 ? 'active borrowing' : 'active borrowings'}
            </span>
            {monthlyChange ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300 font-medium tabular-nums">
                {monthlyChange.paidThisMonth > 0 ? (
                  <>
                    Paid {formatCurrency(monthlyChange.paidThisMonth)} this month
                    {monthlyChange.paidPrevMonth > 0 && (
                      <span className="text-gray-500 dark:text-slate-400">
                        (prev {formatCurrency(monthlyChange.paidPrevMonth)})
                      </span>
                    )}
                  </>
                ) : (
                  <>Last month paid {formatCurrency(monthlyChange.paidPrevMonth)}</>
                )}
              </span>
            ) : (
              <span className="text-gray-400 dark:text-slate-500">
                Log repayments to track monthly change
              </span>
            )}
          </div>
        </div>

        {/* 3 Secondary Metric Cards */}
        <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          {/* 1. Monthly EMI */}
          <div
            data-testid="overview-monthly-emi-card"
            className="rounded-2xl bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 p-4 shadow-sm flex flex-col justify-between"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-400">
                Monthly EMI
              </span>
              <div className="w-8 h-8 rounded-lg bg-amber-50 dark:bg-amber-900/30 flex items-center justify-center">
                <CalendarClock className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              </div>
            </div>
            <div className="mt-3">
              <p
                data-testid="overview-monthly-emi-amount"
                className="text-xl font-bold text-gray-900 dark:text-slate-100 tabular-nums"
              >
                {formatCurrency(metrics.monthlyEmiCommitment)}
              </p>
              <p className="text-xs text-gray-500 dark:text-slate-400 mt-1">
                {metrics.emiActiveCount === 0
                  ? 'No fixed EMI schedules'
                  : `Across ${metrics.emiActiveCount} ${metrics.emiActiveCount === 1 ? 'account' : 'accounts'}`}
              </p>
            </div>
          </div>

          {/* 2. Money Lent / Amount to Collect */}
          <div
            data-testid="overview-money-lent-card"
            className="rounded-2xl bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 p-4 shadow-sm flex flex-col justify-between"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
                Money Lent
              </span>
              <div className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-900/30 flex items-center justify-center">
                <ArrowDownLeft className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              </div>
            </div>
            <div className="mt-3">
              <p
                data-testid="overview-money-lent-amount"
                className="text-xl font-bold text-gray-900 dark:text-slate-100 tabular-nums"
              >
                {formatCurrency(metrics.totalMoneyLent)}
              </p>
              <p className="text-xs text-gray-500 dark:text-slate-400 mt-1">
                {metrics.activeLentCount === 0
                  ? 'Nothing pending to collect'
                  : `${metrics.activeLentCount} ${metrics.activeLentCount === 1 ? 'receivable' : 'receivables'} active`}
              </p>
            </div>
          </div>

          {/* 3. Settled Debts */}
          <div
            data-testid="overview-settled-card"
            className="rounded-2xl bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 p-4 shadow-sm flex flex-col justify-between"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wide text-gray-600 dark:text-slate-400">
                Settled
              </span>
              <div className="w-8 h-8 rounded-lg bg-gray-100 dark:bg-slate-800 flex items-center justify-center">
                <CheckCircle2 className="w-4 h-4 text-gray-600 dark:text-slate-300" />
              </div>
            </div>
            <div className="mt-3">
              <p
                data-testid="overview-settled-count"
                className="text-xl font-bold text-gray-900 dark:text-slate-100 tabular-nums"
              >
                {metrics.settledCount} {metrics.settledCount === 1 ? 'record' : 'records'}
              </p>
              <p className="text-xs text-gray-500 dark:text-slate-400 mt-1 tabular-nums">
                {metrics.settledPrincipalTotal > 0
                  ? `${formatCurrency(metrics.settledPrincipalTotal)} cleared`
                  : 'Paid off records live here'}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Status Filter Pills + Search + Category + Sort Controls */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 p-3.5 space-y-3 shadow-sm">
        {/* Scrollable Filter Pills */}
        <div
          className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0 no-scrollbar"
          role="tablist"
          aria-label="Debt status filter"
        >
          {statusTabs.map((tab) => {
            const active = tabFilter === tab.id
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`debt-tab-${tab.id}`}
                onClick={() => setTabFilter(tab.id)}
                className={`shrink-0 px-3 py-1.5 rounded-xl text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'bg-gray-100 dark:bg-slate-800 text-gray-600 dark:text-slate-300 hover:bg-gray-200 dark:hover:bg-slate-700'
                }`}
              >
                {tab.label} <span className={active ? 'text-indigo-100' : 'text-gray-400 dark:text-slate-500'}>({tab.count})</span>
              </button>
            )
          })}
        </div>

        {/* Search + Category + Sort Row */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
          {/* Search */}
          <div className="sm:col-span-6 relative">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name, bank, person..."
              aria-label="Search debts"
              data-testid="debt-search-input"
              className="w-full pl-9 pr-8 py-2 text-sm rounded-xl border border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-800 text-gray-900 dark:text-slate-100 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white dark:focus:bg-slate-900 transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Category Filter */}
          <div className="sm:col-span-3">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Filter by debt category"
              data-testid="debt-category-filter"
              className="w-full px-3 py-2 text-sm rounded-xl border border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-800 text-gray-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
            >
              <option value="all">All Categories</option>
              {DEBT_TYPES.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.label}
                </option>
              ))}
            </select>
          </div>

          {/* Sort Dropdown */}
          <div className="sm:col-span-3 relative">
            <ArrowUpDown className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              aria-label="Sort debts"
              data-testid="debt-sort-select"
              className="w-full pl-8 pr-3 py-2 text-sm rounded-xl border border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-800 text-gray-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
            >
              {DEBT_SORT_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>
    </div>
  )
}
