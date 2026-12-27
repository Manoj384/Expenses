import { useState, useMemo } from 'react'
import { Link } from 'react-router-dom'
import { Building2, Eye, Edit3, Archive, Trash2, Plus, Landmark, Search } from 'lucide-react'
import { formatCurrency } from '../../../utils/formatCurrency'
import { formatDate } from '../../../utils/dateUtils'
import ConfirmDialog from '../../../components/ConfirmDialog'
import EmptyState from '../../../components/EmptyState'
import { getLoanTypeLabel, getLoanStatusMeta, LOAN_TYPES } from '../utils/loanConstants'
import { calculateLoanProgress, calculateLoanExpenseSummary } from '../utils/loanCalculations'

export default function MyLoansTab({
  loans,
  installments,
  expenses,
  onOpenAddLoan,
  onEditLoan,
  onArchiveLoan,
  onDeleteLoan,
}) {
  const [search, setSearch] = useState('')
  const [typeFilter, setTypeFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState('active')
  const [sortBy, setSortBy] = useState('outstanding_desc')
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [archiveTarget, setArchiveTarget] = useState(null)
  const [busy, setBusy] = useState(false)

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    const list = (loans || []).filter((l) => {
      if (statusFilter === 'active' && l.status !== 'active') return false
      if (statusFilter === 'completed' && !['completed', 'closed'].includes(l.status)) return false
      if (statusFilter === 'archived' && l.status !== 'archived') return false
      if (typeFilter !== 'all' && l.loan_type !== typeFilter) return false
      if (q) {
        const hay = `${l.loan_name} ${l.lender_name} ${l.account_reference || ''} ${l.notes || ''}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
    return [...list].sort((a, b) => {
      if (sortBy === 'outstanding_asc') return Number(a.current_principal) - Number(b.current_principal)
      if (sortBy === 'emi_desc') return Number(b.emi_amount) - Number(a.emi_amount)
      if (sortBy === 'rate_desc') return Number(b.interest_rate) - Number(a.interest_rate)
      return Number(b.current_principal) - Number(a.current_principal)
    })
  }, [loans, search, typeFilter, statusFilter, sortBy])

  return (
    <div className="space-y-4">
      <div className="card p-3.5 grid grid-cols-1 sm:grid-cols-12 gap-2.5">
        <div className="sm:col-span-5 relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search loan name, bank, reference..."
            className="input-field pl-9 text-sm py-2"
          />
        </div>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="sm:col-span-2 input-field text-xs py-2">
          <option value="active">Active</option>
          <option value="completed">Completed</option>
          <option value="archived">Archived</option>
          <option value="all">All</option>
        </select>
        <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className="sm:col-span-2 input-field text-xs py-2">
          <option value="all">All Types</option>
          {LOAN_TYPES.map((t) => (
            <option key={t.id} value={t.id}>{t.label}</option>
          ))}
        </select>
        <select value={sortBy} onChange={(e) => setSortBy(e.target.value)} className="sm:col-span-3 input-field text-xs py-2">
          <option value="outstanding_desc">Highest Principal</option>
          <option value="outstanding_asc">Lowest Principal</option>
          <option value="emi_desc">Highest EMI</option>
          <option value="rate_desc">Highest Interest Rate</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <div className="card p-8">
          <EmptyState
            icon={Landmark}
            title="No loans match your filters"
            description="Add a new loan or switch the status/type filter to view completed and archived loans."
            actionLabel="Add New Loan"
            onAction={onOpenAddLoan}
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 items-stretch">
          {filtered.map((loan) => {
            const prog = calculateLoanProgress(loan)
            const statusMeta = getLoanStatusMeta(loan.status)
            const loanExpenses = (expenses || []).filter((e) => e.loan_id === loan.id)
            const expSummary = calculateLoanExpenseSummary(loan, loanExpenses)
            const nextDue = (installments || [])
              .filter((i) => i.loan_id === loan.id && i.payment_status !== 'paid' && i.payment_status !== 'skipped')
              .sort((a, b) => a.due_date.localeCompare(b.due_date))[0]

            return (
              <article
                key={loan.id}
                data-testid={`loan-card-${loan.id}`}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 sm:p-5 shadow-2xs flex flex-col h-full"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[11px] font-semibold">
                        {getLoanTypeLabel(loan.loan_type)}
                      </span>
                      <span className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold ${statusMeta.badgeClass}`}>
                        {statusMeta.label}
                      </span>
                    </div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 truncate">{loan.loan_name}</h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1 mt-0.5 truncate">
                      <Building2 className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{loan.lender_name}</span>
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-[11px] uppercase tracking-wide text-slate-500 dark:text-slate-400">Outstanding</p>
                    <p className="text-lg font-bold text-slate-900 dark:text-slate-100 tabular-nums">{formatCurrency(loan.current_principal)}</p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 mt-4 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 text-xs">
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block">Monthly EMI</span>
                    <span className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">{formatCurrency(loan.emi_amount)}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block">Rate ({loan.interest_type})</span>
                    <span className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">{loan.interest_rate}% p.a.</span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block">Next Due</span>
                    <span className="font-semibold text-slate-900 dark:text-slate-100">{nextDue ? formatDate(nextDue.due_date) : '—'}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block">Extra Charges</span>
                    <span className="font-semibold text-rose-700 dark:text-rose-400 tabular-nums">{formatCurrency(expSummary.totalAdditionalExpenses)}</span>
                  </div>
                </div>

                <div className="mt-3.5">
                  <div className="flex items-center justify-between text-[11px] mb-1">
                    <span className="text-slate-500 dark:text-slate-400">Principal repaid</span>
                    <span className="font-semibold text-slate-700 dark:text-slate-200 tabular-nums">{prog.pct}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div className="h-full rounded-full bg-indigo-600 transition-all" style={{ width: `${prog.pct}%` }} />
                  </div>
                </div>

                <div className="mt-auto pt-3.5 border-t border-slate-100 dark:border-slate-800 flex items-center gap-1.5">
                  <Link
                    to={`/loans/${loan.id}`}
                    data-testid={`loan-view-btn-${loan.id}`}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition-colors"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Details</span>
                  </Link>
                  <button type="button" onClick={() => onEditLoan(loan)} title="Edit loan" aria-label={`Edit ${loan.loan_name}`} className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  {loan.status !== 'archived' && (
                    <button type="button" onClick={() => setArchiveTarget(loan)} title="Archive loan" aria-label={`Archive ${loan.loan_name}`} className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/30 cursor-pointer">
                      <Archive className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button type="button" onClick={() => setDeleteTarget(loan)} title="Delete loan" aria-label={`Delete ${loan.loan_name}`} className="p-2 rounded-xl border border-rose-200 dark:border-rose-800/60 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </article>
            )
          })}
        </div>
      )}

      <div className="flex justify-end">
        <button type="button" onClick={onOpenAddLoan} className="btn-secondary text-xs px-3.5 py-2 inline-flex items-center gap-1.5 cursor-pointer">
          <Plus className="w-3.5 h-3.5" /> Add Another Loan
        </button>
      </div>

      <ConfirmDialog
        isOpen={Boolean(archiveTarget)}
        onCancel={() => !busy && setArchiveTarget(null)}
        onConfirm={async () => {
          setBusy(true)
          try {
            await onArchiveLoan(archiveTarget.id)
            setArchiveTarget(null)
          } finally {
            setBusy(false)
          }
        }}
        title={`Archive "${archiveTarget?.loan_name}"?`}
        message="Archiving preserves all historical payments, expenses, documents, and schedules safely while hiding this loan from active dashboards."
        confirmText={busy ? 'Archiving...' : 'Archive Loan'}
        confirmVariant="primary"
      />

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onCancel={() => !busy && setDeleteTarget(null)}
        onConfirm={async () => {
          setBusy(true)
          try {
            await onDeleteLoan(deleteTarget.id)
            setDeleteTarget(null)
          } finally {
            setBusy(false)
          }
        }}
        title={`Permanently delete "${deleteTarget?.loan_name}"?`}
        message="This removes the loan, its schedule, payments, charges, prepayments, and linked ledger transactions inside one database transaction. Loans with protected PDFs/images or saved notes cannot be permanently deleted — archive the loan instead to keep files safe."
        confirmText={busy ? 'Deleting...' : 'Delete Permanently'}
        confirmVariant="danger"
      />
    </div>
  )
}
