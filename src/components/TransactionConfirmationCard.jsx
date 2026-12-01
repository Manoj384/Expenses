import { CheckCircle2, XCircle, ArrowUpRight, ArrowDownLeft, Calendar, Tag, FileText, Sparkles } from 'lucide-react'
import { formatCurrency } from '../utils/formatCurrency'

const ACTION_TITLES = {
  ADD_TRANSACTION: 'AI Proposed Transaction',
  CREATE_BUDGET: 'AI Proposed Budget Cap',
  CREATE_GOAL: 'AI Proposed Savings Goal',
  CREATE_BILL: 'AI Proposed Recurring Bill',
  CREATE_SIP: 'AI Proposed SIP Schedule',
  CREATE_DEBT: 'AI Proposed Debt / Loan',
}

export default function TransactionConfirmationCard({
  proposal,
  onConfirm,
  onCancel,
  loading = false,
}) {
  if (!proposal || !proposal.data) return null

  const action = proposal.action || 'ADD_TRANSACTION'
  const data = proposal.data

  if (action !== 'ADD_TRANSACTION') {
    const primaryAmount =
      data.monthly_limit ?? data.target_amount ?? data.amount ?? data.outstanding ?? 0
    const primaryName = data.category || data.name || 'Item'
    const metaText =
      action === 'CREATE_BILL'
        ? `Due day ${data.due_day || 5} • Monthly`
        : action === 'CREATE_SIP'
        ? `Frequency: ${data.frequency || 'monthly'}`
        : action === 'CREATE_DEBT' && data.emi
        ? `EMI: ${formatCurrency(data.emi)}/mo`
        : action === 'CREATE_BUDGET'
        ? 'Monthly spending limit'
        : 'Long-term target'

    return (
      <div className="bg-gradient-to-br from-blue-50 to-indigo-50/50 dark:from-slate-800/90 dark:to-blue-950/30 border border-blue-200/80 dark:border-blue-900/50 rounded-2xl p-4 my-3 shadow-sm transition-all">
        <div className="flex items-center justify-between pb-3 border-b border-blue-100 dark:border-slate-700/60">
          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded-lg bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <h4 className="text-xs font-bold text-gray-900 dark:text-white uppercase tracking-wider">
                {ACTION_TITLES[action] || 'AI Proposed Action'}
              </h4>
              <p className="text-[11px] text-gray-500 dark:text-slate-400">
                Requires your confirmation before database save
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 my-3.5 text-xs">
          <div className="bg-white/80 dark:bg-slate-900/60 p-2.5 rounded-xl border border-gray-100 dark:border-slate-800">
            <p className="text-[10px] text-gray-500 font-semibold mb-0.5">Name / Category</p>
            <p className="font-bold text-gray-900 dark:text-white truncate">{primaryName}</p>
          </div>
          <div className="bg-white/80 dark:bg-slate-900/60 p-2.5 rounded-xl border border-gray-100 dark:border-slate-800">
            <p className="text-[10px] text-gray-500 font-semibold mb-0.5">Amount</p>
            <p className="font-extrabold text-base text-gray-900 dark:text-white tabular-nums">
              {formatCurrency(primaryAmount)}
            </p>
          </div>
          <div className="bg-white/80 dark:bg-slate-900/60 p-2.5 rounded-xl border border-gray-100 dark:border-slate-800 col-span-2">
            <p className="text-[11px] text-gray-600 dark:text-slate-300 font-medium">{metaText}</p>
          </div>
        </div>

        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => onConfirm(data, action)}
            disabled={loading}
            className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold shadow-sm transition-all disabled:opacity-50"
          >
            <CheckCircle2 className="h-4 w-4" />
            <span>{loading ? 'Saving...' : 'Confirm & Save'}</span>
          </button>
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            className="px-3 py-2 bg-white dark:bg-slate-800 hover:bg-gray-100 dark:hover:bg-slate-700 text-gray-600 dark:text-slate-300 border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-semibold transition-all flex items-center gap-1"
          >
            <XCircle className="h-4 w-4 text-gray-400" />
            <span>Cancel</span>
          </button>
        </div>
      </div>
    )
  }

  const { type = 'expense', amount = 0, note = '', date = '', category = '' } = data
  const isIncome = type === 'income'

  return (
    <div className="bg-gradient-to-br from-blue-50 to-indigo-50/50 dark:from-slate-800/90 dark:to-blue-950/30 border border-blue-200/80 dark:border-blue-900/50 rounded-2xl p-4 my-3 shadow-sm transition-all animate-fadeIn">
      <div className="flex items-center justify-between pb-3 border-b border-blue-100 dark:border-slate-700/60">
        <div className="flex items-center gap-2">
          <div className={`p-1.5 rounded-lg ${isIncome ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400' : 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-400'}`}>
            {isIncome ? <ArrowDownLeft className="h-4 w-4" /> : <ArrowUpRight className="h-4 w-4" />}
          </div>
          <div>
            <h4 className="text-xs font-bold text-gray-900 dark:text-white uppercase tracking-wider">
              AI Proposed Transaction
            </h4>
            <p className="text-[11px] text-gray-500 dark:text-slate-400">
              Requires your confirmation before database insertion
            </p>
          </div>
        </div>
        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider ${
          isIncome ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-300' : 'bg-rose-100 text-rose-800 dark:bg-rose-900/60 dark:text-rose-300'
        }`}>
          {type}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-3 my-3.5 text-xs">
        <div className="bg-white/80 dark:bg-slate-900/60 p-2.5 rounded-xl border border-gray-100 dark:border-slate-800">
          <p className="text-[10px] text-gray-400 font-semibold mb-0.5">Amount</p>
          <p className="font-extrabold text-base text-gray-900 dark:text-white tabular-nums">
            {formatCurrency(amount)}
          </p>
        </div>

        <div className="bg-white/80 dark:bg-slate-900/60 p-2.5 rounded-xl border border-gray-100 dark:border-slate-800">
          <p className="text-[10px] text-gray-400 font-semibold mb-0.5 flex items-center gap-1">
            <Calendar className="h-3 w-3" /> Date
          </p>
          <p className="font-bold text-gray-800 dark:text-slate-200">
            {date || 'Today'}
          </p>
        </div>

        <div className="bg-white/80 dark:bg-slate-900/60 p-2.5 rounded-xl border border-gray-100 dark:border-slate-800 col-span-2">
          <p className="text-[10px] text-gray-400 font-semibold mb-0.5 flex items-center gap-1">
            <FileText className="h-3 w-3" /> Description & Category
          </p>
          <div className="flex items-center justify-between">
            <span className="font-semibold text-gray-900 dark:text-white truncate">
              {note || 'Unspecified'}
            </span>
            {category && (
              <span className="text-[10px] font-medium bg-blue-100/70 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 px-2 py-0.5 rounded-md flex items-center gap-1">
                <Tag className="h-2.5 w-2.5" /> {category}
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2 pt-1">
        <button
          type="button"
          onClick={() => onConfirm(data, 'ADD_TRANSACTION')}
          disabled={loading}
          className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold shadow-sm shadow-blue-500/20 transition-all disabled:opacity-50"
        >
          <CheckCircle2 className="h-4 w-4" />
          <span>{loading ? 'Saving...' : 'Confirm & Save'}</span>
        </button>

        <button
          type="button"
          onClick={onCancel}
          disabled={loading}
          className="px-3 py-2 bg-white dark:bg-slate-800 hover:bg-gray-100 dark:hover:bg-slate-700 text-gray-600 dark:text-slate-300 border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-semibold transition-all flex items-center gap-1"
        >
          <XCircle className="h-4 w-4 text-gray-400" />
          <span>Cancel</span>
        </button>
      </div>
    </div>
  )
}
