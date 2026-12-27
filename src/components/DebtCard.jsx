import { useState, useEffect, useRef } from 'react'
import {
  CheckCircle2,
  Edit3,
  Trash2,
  X,
  Building2,
  User,
  Calendar,
  MoreVertical,
  Eye,
  RotateCcw,
  Percent,
  AlertCircle,
} from 'lucide-react'
import { formatCurrency } from '../utils/formatCurrency'
import { toLocalDateString } from '../utils/dateUtils'
import ConfirmDialog from './ConfirmDialog'
import {
  getDebtTypeMeta,
  getRepaymentProgress,
  getNextDueDateInfo,
  isDebtSettled,
} from '../features/debts/utils/debtHelpers'
import { validateRepaymentAmount, roundCurrency } from '../features/debts/utils/debtRepayments'

export default function DebtCard({
  debt,
  onEdit,
  onDelete,
  onRepay,
  onSettleFull,
  onViewDetails,
  onReopen,
}) {
  const [repayModal, setRepayModal] = useState(null) // null | 'repay' | 'settle'
  const [repayAmount, setRepayAmount] = useState('')
  const [repayNote, setRepayNote] = useState('')
  const [repayDate, setRepayDate] = useState(() => toLocalDateString(new Date()))
  const [logTransaction, setLogTransaction] = useState(true)
  const [repayError, setRepayError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const submitLockRef = useRef(false)

  const [menuOpen, setMenuOpen] = useState(false)
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const menuRef = useRef(null)

  useEffect(() => {
    if (!menuOpen) return undefined
    const onOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setMenuOpen(false)
      }
    }
    const onEsc = (e) => {
      if (e.key === 'Escape') setMenuOpen(false)
    }
    document.addEventListener('mousedown', onOutside)
    document.addEventListener('keydown', onEsc)
    return () => {
      document.removeEventListener('mousedown', onOutside)
      document.removeEventListener('keydown', onEsc)
    }
  }, [menuOpen])

  const typeMeta = getDebtTypeMeta(debt.debt_type)
  const isLent = typeMeta.isLent
  const settled = isDebtSettled(debt)
  const progress = getRepaymentProgress(debt)
  const nextDue = getNextDueDateInfo(debt)

  const counterpartyLabel = debt.institution || debt.person_name || ''

  const openRepayDialog = (mode) => {
    setMenuOpen(false)
    setRepayError('')
    setRepayDate(toLocalDateString(new Date()))
    setLogTransaction(true)
    if (mode === 'settle') {
      setRepayAmount(String(roundCurrency(debt.outstanding)))
      setRepayNote(isLent ? 'Full collection received' : 'Full final settlement')
    } else {
      const suggested =
        !isLent && debt.emi > 0
          ? Math.min(roundCurrency(debt.emi), roundCurrency(debt.outstanding))
          : ''
      setRepayAmount(suggested ? String(suggested) : '')
      setRepayNote('')
    }
    setRepayModal(mode)
  }

  const handleConfirmRepay = async (e) => {
    e.preventDefault()
    if (submitLockRef.current || submitting) return

    const check = validateRepaymentAmount({
      amount: repayAmount,
      currentOutstanding: debt.outstanding,
      principal: debt.principal,
      isEdit: false,
      isLent,
    })
    if (!check.valid) {
      setRepayError(check.error)
      return
    }

    submitLockRef.current = true
    setSubmitting(true)
    setRepayError('')
    try {
      if (repayModal === 'settle') {
        await onSettleFull(debt.id, check.cleanAmount, repayNote, repayDate, logTransaction)
      } else {
        await onRepay(debt.id, check.cleanAmount, repayNote, repayDate, logTransaction)
      }
      setRepayModal(null)
    } catch (err) {
      setRepayError(err?.message || 'Failed to save repayment. Please try again.')
    } finally {
      submitLockRef.current = false
      setSubmitting(false)
    }
  }

  const handleConfirmDelete = async () => {
    if (deleting) return
    setDeleting(true)
    try {
      await onDelete(debt.id)
      setDeleteDialogOpen(false)
    } finally {
      setDeleting(false)
    }
  }

  return (
    <>
      <article
        data-testid={`debt-card-${debt.id}`}
        className={`rounded-2xl border bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-sm transition-colors flex flex-col h-full ${
          settled
            ? 'border-gray-200 dark:border-slate-800 opacity-90'
            : isLent
              ? 'border-emerald-200/80 dark:border-emerald-900/60 hover:border-emerald-300 dark:hover:border-emerald-700'
              : 'border-gray-200 dark:border-slate-800 hover:border-indigo-300 dark:hover:border-indigo-700'
        }`}
      >
        {/* Header: Title, Category & Status */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
              <span
                className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-semibold ${typeMeta.badgeClass}`}
              >
                {typeMeta.shortLabel}
              </span>
              {settled ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-[11px] font-semibold">
                  <CheckCircle2 className="w-3 h-3" />
                  Settled
                </span>
              ) : (
                <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-gray-100 dark:bg-slate-800 text-gray-600 dark:text-slate-300 text-[11px] font-medium">
                  Active
                </span>
              )}
              {debt.interest_rate !== null && debt.interest_rate !== undefined && (
                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[11px] font-medium tabular-nums">
                  <Percent className="w-2.5 h-2.5" />
                  {debt.interest_rate}% p.a.
                </span>
              )}
            </div>

            <h3
              onClick={() => onViewDetails?.(debt)}
              className="text-base font-bold text-gray-900 dark:text-slate-100 truncate cursor-pointer hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors"
              title={debt.name}
            >
              {debt.name}
            </h3>

            {counterpartyLabel && (
              <p className="text-xs text-gray-500 dark:text-slate-400 flex items-center gap-1 mt-0.5 truncate">
                {debt.institution ? (
                  <Building2 className="w-3.5 h-3.5 shrink-0 text-gray-400" />
                ) : (
                  <User className="w-3.5 h-3.5 shrink-0 text-gray-400" />
                )}
                <span className="truncate">{counterpartyLabel}</span>
              </p>
            )}
          </div>

          {/* Right: Prominent Balance + Overflow Menu */}
          <div className="flex items-start gap-1.5 shrink-0">
            <div className="text-right">
              <p className="text-[11px] font-medium uppercase tracking-wide text-gray-500 dark:text-slate-400">
                {settled ? 'Balance' : isLent ? 'To Receive' : 'Outstanding'}
              </p>
              <p
                data-testid={`debt-outstanding-${debt.id}`}
                className={`text-lg sm:text-xl font-bold tabular-nums leading-tight mt-0.5 ${
                  settled
                    ? 'text-gray-400 dark:text-slate-500 line-through'
                    : isLent
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-gray-900 dark:text-slate-100'
                }`}
              >
                {formatCurrency(debt.outstanding)}
              </p>
            </div>

            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setMenuOpen((prev) => !prev)}
                aria-label={`More actions for ${debt.name}`}
                aria-expanded={menuOpen}
                data-testid={`debt-more-btn-${debt.id}`}
                className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 dark:hover:text-slate-200 hover:bg-gray-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <MoreVertical className="w-4 h-4" />
              </button>

              {menuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-1 w-44 rounded-xl bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 shadow-lg py-1 z-20"
                >
                  {!settled && (
                    <button
                      type="button"
                      role="menuitem"
                      data-testid={`debt-settle-full-btn-${debt.id}`}
                      onClick={() => openRepayDialog('settle')}
                      className="w-full flex items-center gap-2 px-3 py-2 text-left text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-900/20 cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {isLent ? 'Mark Collected' : 'Settle in Full'}
                    </button>
                  )}
                  {settled && onReopen && (
                    <button
                      type="button"
                      role="menuitem"
                      data-testid={`debt-reopen-menu-btn-${debt.id}`}
                      onClick={() => {
                        setMenuOpen(false)
                        onViewDetails?.(debt)
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 text-left text-xs font-medium text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-900/20 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Reopen Record
                    </button>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    data-testid={`debt-edit-btn-${debt.id}`}
                    onClick={() => {
                      setMenuOpen(false)
                      onEdit(debt)
                    }}
                    className="w-full flex items-center gap-2 px-3 py-2 text-left text-xs font-medium text-gray-700 dark:text-slate-200 hover:bg-gray-50 dark:hover:bg-slate-700/60 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    Edit Details
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    data-testid={`debt-delete-btn-${debt.id}`}
                    onClick={() => {
                      setMenuOpen(false)
                      setDeleteDialogOpen(true)
                    }}
                    className="w-full flex items-center gap-2 px-3 py-2 text-left text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-900/20 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete Record
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Supporting Metrics Grid */}
        <div className="grid grid-cols-2 gap-2.5 mt-4 p-3 rounded-xl bg-gray-50 dark:bg-slate-800/70 border border-gray-100 dark:border-slate-800 text-xs">
          <div>
            <p className="text-gray-500 dark:text-slate-400">Principal</p>
            <p className="font-semibold text-gray-900 dark:text-slate-100 tabular-nums mt-0.5">
              {formatCurrency(debt.principal)}
            </p>
          </div>
          <div>
            <p className="text-gray-500 dark:text-slate-400">{isLent ? 'Collected' : 'Repaid'}</p>
            <p className="font-semibold text-gray-900 dark:text-slate-100 tabular-nums mt-0.5">
              {formatCurrency(progress.paidOrCollected)}{' '}
              <span className="text-[11px] font-medium text-gray-500 dark:text-slate-400">
                ({progress.pct}%)
              </span>
            </p>
          </div>
          <div>
            <p className="text-gray-500 dark:text-slate-400">{isLent ? 'Type' : 'Monthly EMI'}</p>
            <p className="font-semibold text-gray-900 dark:text-slate-100 tabular-nums mt-0.5">
              {isLent
                ? 'Receivable'
                : Number(debt.emi) > 0
                  ? formatCurrency(debt.emi)
                  : 'Flexible'}
            </p>
          </div>
          <div>
            <p className="text-gray-500 dark:text-slate-400">Next Due</p>
            <p
              className={`font-semibold mt-0.5 inline-flex items-center gap-1 ${
                nextDue.isOverdue
                  ? 'text-rose-600 dark:text-rose-400'
                  : nextDue.isDueSoon
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-gray-900 dark:text-slate-100'
              }`}
            >
              {nextDue.hasDue && <Calendar className="w-3 h-3 shrink-0" />}
              <span>{nextDue.label}</span>
            </p>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="mt-3.5">
          <div className="flex items-center justify-between text-[11px] mb-1.5">
            <span className="text-gray-500 dark:text-slate-400 font-medium">
              {isLent ? 'Amount collected' : 'Repayment progress'}
            </span>
            <span className="font-semibold text-gray-700 dark:text-slate-200 tabular-nums">
              {progress.pct}%
            </span>
          </div>
          <div
            className="h-2 w-full rounded-full bg-gray-100 dark:bg-slate-800 overflow-hidden"
            role="progressbar"
            aria-valuenow={progress.pct}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                settled || isLent ? 'bg-emerald-500' : 'bg-indigo-600 dark:bg-indigo-500'
              }`}
              style={{ width: `${progress.pct}%` }}
            />
          </div>
        </div>

        {/* Footer Actions */}
        <div className="mt-auto pt-3.5 border-t border-gray-100 dark:border-slate-800 flex items-center gap-2">
          <button
            type="button"
            onClick={() => onViewDetails?.(debt)}
            data-testid={`debt-view-details-btn-${debt.id}`}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-gray-200 dark:border-slate-700 text-xs font-semibold text-gray-700 dark:text-slate-200 hover:bg-gray-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>View Details</span>
          </button>

          {!settled ? (
            <button
              type="button"
              onClick={() => openRepayDialog('repay')}
              data-testid={`debt-repay-btn-${debt.id}`}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-white shadow-sm transition-colors cursor-pointer ${
                isLent
                  ? 'bg-emerald-600 hover:bg-emerald-700'
                  : 'bg-indigo-600 hover:bg-indigo-700'
              }`}
            >
              <span>{isLent ? 'Record Received' : 'Repay'}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onReopen ? onViewDetails?.(debt) : null}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-gray-100 dark:bg-slate-800 text-xs font-semibold text-gray-600 dark:text-slate-300 hover:bg-gray-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Cleared</span>
            </button>
          )}
        </div>
      </article>

      {/* Repay / Collect / Settle Full Modal */}
      {repayModal && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby={`repay-modal-title-${debt.id}`}
        >
          <div className="bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-t-2xl sm:rounded-2xl w-full sm:max-w-md shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100 dark:border-slate-800">
              <div>
                <h3
                  id={`repay-modal-title-${debt.id}`}
                  className="text-base font-bold text-gray-900 dark:text-slate-100"
                >
                  {repayModal === 'settle'
                    ? isLent
                      ? 'Mark Lent Record Collected'
                      : 'Settle Debt in Full'
                    : isLent
                      ? 'Record Amount Received'
                      : 'Record Debt Repayment'}
                </h3>
                <p className="text-xs text-gray-500 dark:text-slate-400 truncate mt-0.5">
                  {debt.name} · Remaining {formatCurrency(debt.outstanding)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => !submitting && setRepayModal(null)}
                aria-label="Close modal"
                className="p-1.5 rounded-lg text-gray-400 hover:text-gray-600 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmRepay} className="p-5 space-y-4">
              {repayError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 dark:bg-rose-900/30 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{repayError}</span>
                </div>
              )}

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-gray-700 dark:text-slate-300">
                    {isLent ? 'Amount Received (₹)' : 'Repayment Amount (₹)'}
                  </label>
                  {repayModal === 'repay' && (
                    <div className="flex items-center gap-1.5">
                      {!isLent && Number(debt.emi) > 0 && Number(debt.emi) < Number(debt.outstanding) && (
                        <button
                          type="button"
                          onClick={() => {
                            setRepayAmount(String(roundCurrency(debt.emi)))
                            setRepayError('')
                          }}
                          className="px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300 text-[11px] font-medium hover:bg-indigo-100 cursor-pointer"
                        >
                          EMI ({formatCurrency(debt.emi)})
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setRepayAmount(String(roundCurrency(debt.outstanding)))
                          setRepayError('')
                        }}
                        className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 text-[11px] font-medium hover:bg-emerald-100 cursor-pointer"
                      >
                        Full ({formatCurrency(debt.outstanding)})
                      </button>
                    </div>
                  )}
                </div>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  max={roundCurrency(debt.outstanding)}
                  value={repayAmount}
                  onChange={(e) => {
                    setRepayAmount(e.target.value)
                    if (repayError) setRepayError('')
                  }}
                  readOnly={repayModal === 'settle'}
                  data-testid="repay-amount-input"
                  placeholder={`Max ${formatCurrency(debt.outstanding)}`}
                  required
                  className="w-full px-3.5 py-2.5 text-sm font-semibold tabular-nums rounded-xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-gray-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 dark:text-slate-300 mb-1.5">
                    Payment Date
                  </label>
                  <input
                    type="date"
                    value={repayDate}
                    onChange={(e) => setRepayDate(e.target.value)}
                    data-testid="repay-date-input"
                    required
                    className="w-full px-3 py-2 text-sm rounded-xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-gray-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 dark:text-slate-300 mb-1.5">
                    Notes (Optional)
                  </label>
                  <input
                    type="text"
                    value={repayNote}
                    onChange={(e) => setRepayNote(e.target.value)}
                    data-testid="repay-notes-input"
                    placeholder="UPI / Bank transfer ref"
                    maxLength={140}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-gray-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-gray-50 dark:bg-slate-800/70 border border-gray-200 dark:border-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={logTransaction}
                  onChange={(e) => setLogTransaction(e.target.checked)}
                  className="mt-0.5 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                />
                <span className="text-xs text-gray-700 dark:text-slate-300 leading-relaxed">
                  <strong>Log in Transactions ledger</strong>{' '}
                  <span className="text-gray-500 dark:text-slate-400">
                    ({isLent ? 'recorded as transfer collection' : 'recorded as debt repayment transfer'})
                  </span>
                </span>
              </label>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setRepayModal(null)}
                  disabled={submitting}
                  className="px-4 py-2 rounded-xl border border-gray-200 dark:border-slate-700 text-sm font-medium text-gray-700 dark:text-slate-200 hover:bg-gray-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  data-testid="repay-submit-btn"
                  className={`px-4 py-2 rounded-xl text-sm font-semibold text-white shadow-sm transition-colors cursor-pointer disabled:opacity-50 ${
                    isLent || repayModal === 'settle'
                      ? 'bg-emerald-600 hover:bg-emerald-700'
                      : 'bg-indigo-600 hover:bg-indigo-700'
                  }`}
                >
                  {submitting
                    ? 'Saving...'
                    : repayModal === 'settle'
                      ? isLent
                        ? 'Confirm Collection'
                        : 'Confirm Full Settlement'
                      : isLent
                        ? 'Record Received'
                        : 'Save Repayment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        isOpen={deleteDialogOpen}
        onCancel={() => !deleting && setDeleteDialogOpen(false)}
        onConfirm={handleConfirmDelete}
        title={`Delete "${debt.name}"?`}
        message="This permanently removes the debt record, its repayment history, and any linked repayment transactions from your ledger so no orphan entries remain."
        confirmText={deleting ? 'Deleting...' : 'Delete Debt'}
        confirmVariant="danger"
      />
    </>
  )
}
