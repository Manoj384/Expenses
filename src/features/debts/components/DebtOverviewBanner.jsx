import { ArrowUpRight, CheckCircle2, Plus, Users, Zap } from 'lucide-react'
import { formatCurrency } from '../../../utils/formatCurrency'

export default function DebtOverviewBanner({
  totalOutstanding,
  totalEmi,
  totalToCollect,
  clearedCount,
  activeCount,
  moneyLentCount,
  totalCount,
  tabFilter,
  onTabChange,
  onOpenOptimizer,
  onOpenSplit,
  onOpenAdd,
}) {
  return (
    <>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <div className="card p-5 flex flex-col justify-between">
          <div>
            <span className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8] block">
              Total Outstanding Debt
            </span>
            <p className="text-2xl font-bold text-[#DC2626] dark:text-rose-400 mt-1 tabular-nums">
              {formatCurrency(totalOutstanding)}
            </p>
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-1">
              {activeCount} Active Borrowings
            </p>
          </div>
        </div>

        <div className="card p-5 flex flex-col justify-between">
          <div>
            <span className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8] block">
              Monthly EMI Commitment
            </span>
            <p className="text-2xl font-bold text-[#4F46E5] dark:text-indigo-400 mt-1 tabular-nums">
              {formatCurrency(totalEmi)}/mo
            </p>
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-1">
              Recurring loan payments
            </p>
          </div>
        </div>

        <div className="card p-5 flex flex-col justify-between">
          <div>
            <span className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8] block">
              Money Lent (To Collect)
            </span>
            <p className="text-2xl font-bold text-[#15803D] dark:text-emerald-400 mt-1 tabular-nums">
              {formatCurrency(totalToCollect)}
            </p>
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-1">
              {moneyLentCount} Pending Collections
            </p>
          </div>
        </div>

        <div className="card p-5 flex flex-col justify-between">
          <div>
            <span className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8] block">
              Settled &amp; Cleared
            </span>
            <p className="text-2xl font-bold text-[#0F172A] dark:text-[#F8FAFC] mt-1 tabular-nums">
              {clearedCount} Paid Off
            </p>
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-1">
              100% Repaid history
            </p>
          </div>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
        <div className="flex bg-gray-100 dark:bg-slate-800 p-1 rounded-xl text-xs font-semibold overflow-x-auto">
          <button
            onClick={() => onTabChange('active')}
            className={`px-3.5 py-1.5 rounded-lg whitespace-nowrap transition-all ${
              tabFilter === 'active'
                ? 'bg-white dark:bg-slate-700 text-gray-900 dark:text-white shadow-xs'
                : 'text-gray-500 hover:text-gray-800'
            }`}
          >
            Active Debts ({activeCount})
          </button>
          <button
            onClick={() => onTabChange('lent')}
            className={`px-3.5 py-1.5 rounded-lg whitespace-nowrap transition-all inline-flex items-center gap-1 ${
              tabFilter === 'lent'
                ? 'bg-white dark:bg-slate-700 text-emerald-700 dark:text-emerald-300 shadow-xs'
                : 'text-gray-500 hover:text-gray-800'
            }`}
          >
            <ArrowUpRight className="h-3.5 w-3.5" /> Money Lent ({moneyLentCount})
          </button>
          <button
            onClick={() => onTabChange('cleared')}
            className={`px-3.5 py-1.5 rounded-lg whitespace-nowrap transition-all inline-flex items-center gap-1 ${
              tabFilter === 'cleared'
                ? 'bg-white dark:bg-slate-700 text-gray-900 dark:text-white shadow-xs'
                : 'text-gray-500 hover:text-gray-800'
            }`}
          >
            <CheckCircle2 className="h-3.5 w-3.5" /> Settled &amp; Cleared ({clearedCount})
          </button>
          <button
            onClick={() => onTabChange('all')}
            className={`px-3.5 py-1.5 rounded-lg whitespace-nowrap transition-all ${
              tabFilter === 'all'
                ? 'bg-white dark:bg-slate-700 text-gray-900 dark:text-white shadow-xs'
                : 'text-gray-500 hover:text-gray-800'
            }`}
          >
            All ({totalCount})
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={onOpenOptimizer}
            className="bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 font-bold text-xs flex items-center gap-1.5 py-2 px-3 rounded-xl transition-all shadow-xs"
            title="Compare Snowball vs Avalanche payoff strategies and interest savings"
          >
            <Zap className="h-4 w-4 text-indigo-600 dark:text-indigo-400" /> Payoff Optimizer
          </button>
          <button
            onClick={onOpenSplit}
            className="btn-secondary text-xs flex items-center gap-1.5 py-2"
            title="Split an expense among friends & send WhatsApp payment links"
          >
            <Users className="h-4 w-4 text-emerald-600" /> Split Bill
          </button>
          <button
            onClick={onOpenAdd}
            className="btn-primary text-xs flex items-center gap-1.5 py-2"
          >
            <Plus className="h-4 w-4" /> Add Borrowing / Debt
          </button>
        </div>
      </div>
    </>
  )
}
