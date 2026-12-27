import { useState, useEffect, useCallback } from 'react'
import {
  X,
  CheckCircle2,
  Trash2,
  Edit3,
  RotateCcw,
  Check,
  AlertCircle,
  Building2,
  User,
  Calendar,
  FileText,
  ExternalLink,
  RefreshCw,
} from 'lucide-react'
import { formatCurrency } from '../utils/formatCurrency'
import { toLocalDateString } from '../utils/dateUtils'
import { useAuth } from '../context/AuthContext'
import {
  fetchDebtRepayments,
  validateRepaymentAmount,
  validateReopenBalance,
  roundCurrency,
} from '../features/debts/utils/debtRepayments'
import { fetchLinkedTransactionById } from '../features/debts/api/debtRepository'
import {
  getDebtTypeMeta,
  getRepaymentProgress,
  getNextDueDateInfo,
  isDebtSettled,
} from '../features/debts/utils/debtHelpers'
import ConfirmDialog from './ConfirmDialog'

export default function DebtDetailsModal({
  isOpen,
  onClose,
  debt,
  onEditDebt,
  onDeleteDebt,
  onDeleteRepayment,
  onEditRepayment,
  onReopenDebt,
  onRecordPayment,
}) {
  const { user } = useAuth()
  const [history, setHistory] = useState([])
  const [loadingHistory, setLoadingHistory] = useState(false)
  const [historyError, setHistoryError] = useState('')
  const [actionError, setActionError] = useState('')

  // Inline quick repayment inside Details modal
  const [quickRepayOpen, setQuickRepayOpen] = useState(false)
  const [quickAmount, setQuickAmount] = useState('')
  const [quickDate, setQuickDate] = useState(() => toLocalDateString(new Date()))
  const [quickNotes, setQuickNotes] = useState('')
  const [quickLogTxn, setQuickLogTxn] = useState(true)
  const [submittingQuick, setSubmittingQuick] = useState(false)

  // Inline edit repayment state
  const [editingRepaymentId, setEditingRepaymentId] = useState(null)
  const [editAmount, setEditAmount] = useState('')
  const [editNote, setEditNote] = useState('')
  const [editDate, setEditDate] = useState('')
  const [savingEditId, setSavingEditId] = useState(null)

  // Revert confirmation state
  const [revertTarget, setRevertTarget] = useState(null)
  const [revertingId, setRevertingId] = useState(null)

  // Delete debt confirmation
  const [deleteDebtConfirmOpen, setDeleteDebtConfirmOpen] = useState(false)
  const [deletingDebt, setDeletingDebt] = useState(false)

  // Reopen settled debt state
  const [reopenMode, setReopenMode] = useState(false)
  const [reopenBalance, setReopenBalance] = useState('')
  const [reopening, setReopening] = useState(false)

  // Linked transaction inspector
  const [inspectedTxn, setInspectedTxn] = useState(null)
  const [loadingTxnId, setLoadingTxnId] = useState(null)

  const loadHistory = useCallback(async () => {
    if (!debt?.id) return
    setLoadingHistory(true)
    setHistoryError('')
    try {
      const list = await fetchDebtRepayments(debt.id, user?.id)
      setHistory(list)
    } catch (err) {
      setHistoryError(err?.message || 'Could not load repayment history from database.')
    } finally {
      setLoadingHistory(false)
    }
  }, [debt?.id, user?.id])

  useEffect(() => {
    if (isOpen && debt?.id) {
      loadHistory()
      setActionError('')
      setEditingRepaymentId(null)
      setReopenMode(false)
      setReopenBalance('')
      setQuickRepayOpen(false)
      setInspectedTxn(null)
    }
  }, [isOpen, debt?.id, loadHistory])

  if (!isOpen || !debt) return null

  const typeMeta = getDebtTypeMeta(debt.debt_type)
  const isLent = typeMeta.isLent
  const settled = isDebtSettled(debt)
  const progress = getRepaymentProgress(debt)
  const nextDue = getNextDueDateInfo(debt)

  const totalHistoryPaid = roundCurrency(
    history.reduce((sum, item) => sum + roundCurrency(item.amount), 0)
  )
  const lastPaymentDate = history.length > 0 && history[0]?.paid_at
    ? new Date(history[0].paid_at).toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : 'No payments yet'

  const handleQuickRepaySubmit = async (e) => {
    e.preventDefault()
    if (!onRecordPayment || submittingQuick) return
    const check = validateRepaymentAmount({
      amount: quickAmount,
      currentOutstanding: debt.outstanding,
      principal: debt.principal,
      isEdit: false,
      isLent,
    })
    if (!check.valid) {
      setActionError(check.error)
      return
    }
    setActionError('')
    setSubmittingQuick(true)
    try {
      const res = await onRecordPayment(debt.id, check.cleanAmount, quickNotes, quickDate, quickLogTxn)
      if (res?.updatedHistory) {
        setHistory(res.updatedHistory)
      } else {
        await loadHistory()
      }
      setQuickRepayOpen(false)
      setQuickAmount('')
      setQuickNotes('')
    } catch (err) {
      setActionError(err?.message || 'Failed to save repayment.')
    } finally {
      setSubmittingQuick(false)
    }
  }

  const startEditRepayment = (item) => {
    setActionError('')
    setEditingRepaymentId(item.id)
    setEditAmount(String(roundCurrency(item.amount)))
    setEditNote(item.notes || '')
    const dStr = item.paid_at ? toLocalDateString(new Date(item.paid_at)) : toLocalDateString(new Date())
    setEditDate(dStr)
  }

  const handleSaveEdit = async (item) => {
    if (savingEditId) return
    const check = validateRepaymentAmount({
      amount: editAmount,
      currentOutstanding: debt.outstanding,
      principal: debt.principal,
      isEdit: true,
      previousAmount: item.amount,
      isLent,
    })
    if (!check.valid) {
      setActionError(check.error)
      return
    }

    setActionError('')
    setSavingEditId(item.id)
    try {
      const updated = await onEditRepayment(debt.id, item.id, check.cleanAmount, editNote, editDate, item)
      if (updated?.updatedHistory) {
        setHistory(updated.updatedHistory)
      } else {
        await loadHistory()
      }
      setEditingRepaymentId(null)
    } catch (err) {
      setActionError(err?.message || 'Failed to update repayment record.')
    } finally {
      setSavingEditId(null)
    }
  }

  const handleConfirmRevert = async () => {
    if (!revertTarget || revertingId) return
    setActionError('')
    setRevertingId(revertTarget.id)
    try {
      const updated = await onDeleteRepayment(debt.id, revertTarget.id)
      if (updated?.updatedHistory) {
        setHistory(updated.updatedHistory)
      } else {
        await loadHistory()
      }
      setRevertTarget(null)
    } catch (err) {
      setActionError(err?.message || 'Failed to revert repayment record.')
      setRevertTarget(null)
    } finally {
      setRevertingId(null)
    }
  }

  const handleConfirmReopen = async () => {
    if (reopening) return
    const check = validateReopenBalance({
      newOutstanding: reopenBalance,
      principal: debt.principal,
    })
    if (!check.valid) {
      setActionError(check.error)
      return
    }
    setActionError('')
    setReopening(true)
    try {
      await onReopenDebt(debt.id, check.cleanAmount)
      setReopenMode(false)
      setReopenBalance('')
    } catch (err) {
      setActionError(err?.message || 'Failed to reopen debt record.')
    } finally {
      setReopening(false)
    }
  }

  const handleInspectTransaction = async (txnId) => {
    if (!txnId || !user?.id || loadingTxnId) return
    setLoadingTxnId(txnId)
    setActionError('')
    try {
      const txn = await fetchLinkedTransactionById({ txnId, userId: user.id })
      if (!txn) {
        setActionError('Linked transaction could not be found (it may have been deleted from Transactions).')
      } else {
        setInspectedTxn(txn)
      }
    } catch (err) {
      setActionError(err?.message || 'Could not inspect linked transaction.')
    } finally {
      setLoadingTxnId(null)
    }
  }

  return (
    <>
      <div
        className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby="debt-details-title"
      >
        <div className="bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 w-full h-full sm:h-auto sm:max-h-[90vh] sm:max-w-3xl sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden">
          {/* Header */}
          <div className="px-5 py-4 border-b border-gray-100 dark:border-slate-800 flex items-start justify-between gap-3 shrink-0 bg-white dark:bg-slate-900">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 mb-1">
                <span className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold ${typeMeta.badgeClass}`}>
                  {typeMeta.label}
                </span>
                {settled ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-[11px] font-semibold">
                    <CheckCircle2 className="w-3 h-3" />
                    Settled
                  </span>
                ) : (
                  <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 text-[11px] font-semibold">
                    Active
                  </span>
                )}
              </div>
              <h2
                id="debt-details-title"
                className="text-lg sm:text-xl font-bold text-gray-900 dark:text-slate-100 truncate"
              >
                {debt.name}
              </h2>
              <p className="text-xs text-gray-500 dark:text-slate-400 flex flex-wrap items-center gap-2 mt-0.5">
                {debt.institution && (
                  <span className="inline-flex items-center gap-1">
                    <Building2 className="w-3.5 h-3.5" />
                    {debt.institution}
                  </span>
                )}
                {debt.person_name && (
                  <span className="inline-flex items-center gap-1">
                    <User className="w-3.5 h-3.5" />
                    {debt.person_name}
                  </span>
                )}
              </p>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close details"
              className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 dark:hover:text-slate-200 hover:bg-gray-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Scrollable Content */}
          <div className="flex-1 overflow-y-auto p-5 space-y-5">
            {actionError && (
              <div
                role="alert"
                data-testid="debt-details-error"
                className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 dark:bg-rose-900/30 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{actionError}</span>
              </div>
            )}

            {debt.reopened_at && (
              <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800/70 text-xs text-amber-800 dark:text-amber-300">
                Record reopened on{' '}
                <strong>{new Date(debt.reopened_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</strong>
                {debt.reopened_outstanding ? ` with balance ${formatCurrency(debt.reopened_outstanding)}` : ''}. Previous repayments remain preserved below.
              </div>
            )}

            {/* A. DEBT SUMMARY */}
            <section className="rounded-2xl border border-gray-200 dark:border-slate-800 bg-gray-50/70 dark:bg-slate-800/50 p-4 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-slate-400">
                    {isLent ? 'Remaining to Collect' : 'Remaining Outstanding'}
                  </p>
                  <p
                    data-testid="details-outstanding-amount"
                    className={`text-2xl sm:text-3xl font-bold tabular-nums mt-0.5 ${
                      settled
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : isLent
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-gray-900 dark:text-slate-100'
                    }`}
                  >
                    {formatCurrency(debt.outstanding)}
                  </p>
                </div>

                {!settled && onRecordPayment && (
                  <button
                    type="button"
                    data-testid="details-quick-repay-toggle"
                    onClick={() => {
                      setQuickRepayOpen((prev) => !prev)
                      setQuickAmount(
                        !isLent && Number(debt.emi) > 0
                          ? String(Math.min(roundCurrency(debt.emi), roundCurrency(debt.outstanding)))
                          : ''
                      )
                      setQuickDate(toLocalDateString(new Date()))
                      setActionError('')
                    }}
                    className={`px-4 py-2 rounded-xl text-xs font-semibold text-white shadow-xs transition-colors cursor-pointer self-start sm:self-center ${
                      isLent ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-indigo-600 hover:bg-indigo-700'
                    }`}
                  >
                    {quickRepayOpen
                      ? 'Hide Payment Form'
                      : isLent
                        ? '+ Record Collection'
                        : '+ Record Repayment'}
                  </button>
                )}
              </div>

              {/* Inline Quick Payment Form */}
              {quickRepayOpen && !settled && (
                <form
                  onSubmit={handleQuickRepaySubmit}
                  className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-800 space-y-3"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-semibold text-gray-600 dark:text-slate-300 mb-1">
                        Amount (₹)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        max={roundCurrency(debt.outstanding)}
                        value={quickAmount}
                        onChange={(e) => setQuickAmount(e.target.value)}
                        data-testid="details-quick-repay-amount"
                        placeholder={`Max ${formatCurrency(debt.outstanding)}`}
                        required
                        className="w-full px-3 py-1.5 text-sm rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-gray-900 dark:text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-gray-600 dark:text-slate-300 mb-1">
                        Payment Date
                      </label>
                      <input
                        type="date"
                        value={quickDate}
                        onChange={(e) => setQuickDate(e.target.value)}
                        required
                        className="w-full px-3 py-1.5 text-sm rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-gray-900 dark:text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-gray-600 dark:text-slate-300 mb-1">
                        Notes
                      </label>
                      <input
                        type="text"
                        value={quickNotes}
                        onChange={(e) => setQuickNotes(e.target.value)}
                        placeholder="Optional reference"
                        className="w-full px-3 py-1.5 text-sm rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-gray-900 dark:text-slate-100"
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-2 text-xs text-gray-600 dark:text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={quickLogTxn}
                        onChange={(e) => setQuickLogTxn(e.target.checked)}
                        className="rounded border-gray-300 text-indigo-600"
                      />
                      Log in Transactions
                    </label>
                    <button
                      type="submit"
                      disabled={submittingQuick}
                      data-testid="details-quick-repay-submit"
                      className="px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {submittingQuick ? 'Recording...' : 'Confirm Payment'}
                    </button>
                  </div>
                </form>
              )}

              {/* Metadata Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs pt-2 border-t border-gray-200/80 dark:border-slate-700/80">
                <div>
                  <p className="text-gray-500 dark:text-slate-400">Principal</p>
                  <p className="font-semibold text-gray-900 dark:text-slate-100 tabular-nums mt-0.5">
                    {formatCurrency(debt.principal)}
                  </p>
                </div>
                <div>
                  <p className="text-gray-500 dark:text-slate-400">Interest Rate</p>
                  <p className="font-semibold text-gray-900 dark:text-slate-100 tabular-nums mt-0.5">
                    {debt.interest_rate !== null && debt.interest_rate !== undefined
                      ? `${debt.interest_rate}% p.a.`
                      : 'Not set'}
                  </p>
                </div>
                <div>
                  <p className="text-gray-500 dark:text-slate-400">{isLent ? 'Schedule' : 'Monthly EMI'}</p>
                  <p className="font-semibold text-gray-900 dark:text-slate-100 tabular-nums mt-0.5">
                    {isLent
                      ? 'Collection'
                      : Number(debt.emi) > 0
                        ? formatCurrency(debt.emi)
                        : 'Flexible'}
                  </p>
                </div>
                <div>
                  <p className="text-gray-500 dark:text-slate-400">Next Due</p>
                  <p className="font-semibold text-gray-900 dark:text-slate-100 mt-0.5">
                    {nextDue.label}
                  </p>
                </div>
                <div>
                  <p className="text-gray-500 dark:text-slate-400">Start Date</p>
                  <p className="font-medium text-gray-800 dark:text-slate-200 mt-0.5">
                    {debt.start_date || 'Not recorded'}
                  </p>
                </div>
                <div>
                  <p className="text-gray-500 dark:text-slate-400">Target Date</p>
                  <p className="font-medium text-gray-800 dark:text-slate-200 mt-0.5">
                    {debt.target_date || 'Not set'}
                  </p>
                </div>
                <div className="col-span-2">
                  <p className="text-gray-500 dark:text-slate-400">Notes</p>
                  <p className="font-medium text-gray-800 dark:text-slate-200 mt-0.5 truncate" title={debt.notes || ''}>
                    {debt.notes || '—'}
                  </p>
                </div>
              </div>

              {/* B. REPAYMENT PROGRESS */}
              <div className="pt-2 border-t border-gray-200/80 dark:border-slate-700/80">
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="font-semibold text-gray-700 dark:text-slate-300">
                    {isLent ? 'Amount collected' : 'Repayment progress'}
                  </span>
                  <span className="font-bold text-gray-900 dark:text-slate-100 tabular-nums">
                    {formatCurrency(progress.paidOrCollected)} of {formatCurrency(debt.principal)} ({progress.pct}%)
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-gray-200 dark:bg-slate-700 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      settled || isLent ? 'bg-emerald-500' : 'bg-indigo-600 dark:bg-indigo-500'
                    }`}
                    style={{ width: `${progress.pct}%` }}
                  />
                </div>
              </div>
            </section>

            {/* C. REPAYMENT HISTORY */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-gray-900 dark:text-slate-100">
                  {isLent ? 'Collection History' : 'Repayment History'}
                </h3>
                <button
                  type="button"
                  onClick={loadHistory}
                  disabled={loadingHistory}
                  className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingHistory ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
              </div>

              {historyError && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-900/30 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
                  {historyError}
                </div>
              )}

              {inspectedTxn && (
                <div className="p-3.5 rounded-xl bg-indigo-50 dark:bg-indigo-900/20 border border-indigo-200 dark:border-indigo-800 flex items-start justify-between gap-3 text-xs">
                  <div>
                    <p className="font-semibold text-indigo-900 dark:text-indigo-200 flex items-center gap-1.5">
                      <FileText className="w-3.5 h-3.5" />
                      Linked Ledger Transaction ({inspectedTxn.type})
                    </p>
                    <p className="text-indigo-800 dark:text-indigo-300 mt-1 tabular-nums">
                      Amount: <strong>{formatCurrency(inspectedTxn.amount)}</strong> · Date: <strong>{inspectedTxn.date}</strong>
                    </p>
                    <p className="text-indigo-700 dark:text-indigo-400 mt-0.5">{inspectedTxn.note}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setInspectedTxn(null)}
                    className="p-1 text-indigo-500 hover:text-indigo-700 cursor-pointer"
                    aria-label="Close transaction preview"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {loadingHistory ? (
                <div className="py-8 text-center text-xs text-gray-500 dark:text-slate-400">
                  Loading repayment records...
                </div>
              ) : history.length === 0 ? (
                <div className="rounded-xl border border-dashed border-gray-200 dark:border-slate-700 py-8 px-4 text-center text-xs text-gray-500 dark:text-slate-400">
                  No repayments logged yet. Payments you record appear here with linked transaction status.
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-gray-200 dark:border-slate-800">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-gray-50 dark:bg-slate-800/80 text-gray-500 dark:text-slate-400 uppercase text-[11px]">
                      <tr>
                        <th className="py-2.5 px-3 font-semibold">Date</th>
                        <th className="py-2.5 px-3 font-semibold">Amount</th>
                        <th className="py-2.5 px-3 font-semibold hidden sm:table-cell">Notes</th>
                        <th className="py-2.5 px-3 font-semibold">Status</th>
                        <th className="py-2.5 px-3 font-semibold hidden sm:table-cell">Ledger</th>
                        <th className="py-2.5 px-3 font-semibold text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 dark:divide-slate-800">
                      {history.map((item) => {
                        const isEditing = editingRepaymentId === item.id
                        const formattedDate = item.paid_at
                          ? new Date(item.paid_at).toLocaleDateString('en-IN', {
                              day: 'numeric',
                              month: 'short',
                              year: '2-digit',
                            })
                          : '—'

                        if (isEditing) {
                          return (
                            <tr key={item.id} className="bg-indigo-50/50 dark:bg-indigo-900/10">
                              <td colSpan={6} className="p-3">
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                  <div>
                                    <label className="block text-[10px] font-semibold text-gray-500 dark:text-slate-400 mb-0.5">
                                      Date
                                    </label>
                                    <input
                                      type="date"
                                      value={editDate}
                                      onChange={(e) => setEditDate(e.target.value)}
                                      className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-gray-900 dark:text-slate-100"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[10px] font-semibold text-gray-500 dark:text-slate-400 mb-0.5">
                                      Amount (₹)
                                    </label>
                                    <input
                                      type="number"
                                      step="0.01"
                                      min="0.01"
                                      value={editAmount}
                                      onChange={(e) => setEditAmount(e.target.value)}
                                      data-testid={`edit-repayment-amount-${item.id}`}
                                      className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-gray-900 dark:text-slate-100 tabular-nums"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[10px] font-semibold text-gray-500 dark:text-slate-400 mb-0.5">
                                      Notes
                                    </label>
                                    <input
                                      type="text"
                                      value={editNote}
                                      onChange={(e) => setEditNote(e.target.value)}
                                      className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-gray-900 dark:text-slate-100"
                                    />
                                  </div>
                                </div>
                                <div className="flex items-center justify-end gap-2 mt-2.5">
                                  <button
                                    type="button"
                                    onClick={() => setEditingRepaymentId(null)}
                                    disabled={savingEditId === item.id}
                                    className="px-2.5 py-1 rounded-lg border border-gray-200 dark:border-slate-700 text-xs text-gray-600 dark:text-slate-300 cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleSaveEdit(item)}
                                    disabled={savingEditId === item.id}
                                    data-testid={`save-repayment-edit-${item.id}`}
                                    className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                                  >
                                    <Check className="w-3.5 h-3.5" />
                                    {savingEditId === item.id ? 'Saving...' : 'Save'}
                                  </button>
                                </div>
                              </td>
                            </tr>
                          )
                        }

                        return (
                          <tr key={item.id} className="hover:bg-gray-50/70 dark:hover:bg-slate-800/40">
                            <td className="py-2.5 px-3 align-top font-medium text-gray-700 dark:text-slate-200">
                              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                                <Calendar className="w-3 h-3 text-gray-400 hidden sm:inline" />
                                {formattedDate}
                              </span>
                              {item.notes && (
                                <p className="text-[11px] font-normal text-gray-500 dark:text-slate-400 mt-0.5 line-clamp-2 sm:hidden">
                                  {item.notes}
                                </p>
                              )}
                              {item.txn_id && (
                                <button
                                  type="button"
                                  onClick={() => handleInspectTransaction(item.txn_id)}
                                  className="sm:hidden mt-1 inline-flex items-center gap-1 text-[10px] font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                                >
                                  <ExternalLink className="w-2.5 h-2.5" />
                                  {loadingTxnId === item.txn_id ? 'Loading...' : 'View Txn'}
                                </button>
                              )}
                            </td>
                            <td className="py-2.5 px-3 whitespace-nowrap font-bold text-gray-900 dark:text-slate-100 tabular-nums">
                              {formatCurrency(item.amount)}
                            </td>
                            <td className="py-2.5 px-3 text-gray-600 dark:text-slate-300 max-w-[180px] truncate hidden sm:table-cell" title={item.notes || ''}>
                              {item.notes || '—'}
                            </td>
                            <td className="py-2.5 px-3 whitespace-nowrap">
                              {item.is_settlement ? (
                                <span className="px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 text-[10px] font-semibold">
                                  Settlement
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300 text-[10px] font-semibold">
                                  Payment
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 whitespace-nowrap hidden sm:table-cell">
                              {item.txn_id ? (
                                <button
                                  type="button"
                                  onClick={() => handleInspectTransaction(item.txn_id)}
                                  className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                                >
                                  <ExternalLink className="w-3 h-3" />
                                  {loadingTxnId === item.txn_id ? 'Loading...' : 'Linked'}
                                </button>
                              ) : (
                                <span className="text-[11px] text-gray-400 dark:text-slate-500">None</span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 whitespace-nowrap text-right">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => startEditRepayment(item)}
                                  aria-label="Edit repayment"
                                  data-testid={`edit-repayment-btn-${item.id}`}
                                  className="p-1.5 rounded-lg text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 cursor-pointer"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setRevertTarget(item)}
                                  aria-label="Revert repayment"
                                  data-testid={`delete-repayment-btn-${item.id}`}
                                  className="p-1.5 rounded-lg text-gray-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-900/30 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* D. REPAYMENT SUMMARY */}
            <section className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 p-3.5 rounded-xl bg-gray-50 dark:bg-slate-800/60 border border-gray-200 dark:border-slate-800 text-xs">
              <div>
                <p className="text-gray-500 dark:text-slate-400">{isLent ? 'Logged Collected' : 'Logged Repayments'}</p>
                <p className="font-bold text-gray-900 dark:text-slate-100 tabular-nums mt-0.5">
                  {formatCurrency(totalHistoryPaid)}
                </p>
              </div>
              <div>
                <p className="text-gray-500 dark:text-slate-400">Payments Count</p>
                <p className="font-bold text-gray-900 dark:text-slate-100 tabular-nums mt-0.5">
                  {history.length}
                </p>
              </div>
              <div>
                <p className="text-gray-500 dark:text-slate-400">Last Payment</p>
                <p className="font-semibold text-gray-900 dark:text-slate-100 mt-0.5">
                  {lastPaymentDate}
                </p>
              </div>
              <div>
                <p className="text-gray-500 dark:text-slate-400">Remaining Balance</p>
                <p className="font-bold text-gray-900 dark:text-slate-100 tabular-nums mt-0.5">
                  {formatCurrency(debt.outstanding)}
                </p>
              </div>
            </section>

            {/* Reopen Settled Debt Confirmation Panel */}
            {settled && reopenMode && (
              <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 space-y-3">
                <div>
                  <h4 className="text-sm font-bold text-amber-900 dark:text-amber-200">
                    Reopen Settled Record
                  </h4>
                  <p className="text-xs text-amber-800 dark:text-amber-300 mt-0.5">
                    Enter the remaining balance to restore (max {formatCurrency(debt.principal)}). All existing repayment history rows will remain preserved.
                  </p>
                </div>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    max={roundCurrency(debt.principal)}
                    value={reopenBalance}
                    onChange={(e) => setReopenBalance(e.target.value)}
                    data-testid="reopen-balance-input"
                    placeholder={`Enter balance up to ${formatCurrency(debt.principal)}`}
                    className="flex-1 px-3 py-2 text-sm rounded-xl border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-800 text-gray-900 dark:text-slate-100 tabular-nums"
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setReopenMode(false)}
                      disabled={reopening}
                      className="px-3 py-2 rounded-xl border border-amber-300 dark:border-amber-700 text-xs font-medium text-amber-800 dark:text-amber-200 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleConfirmReopen}
                      disabled={reopening}
                      data-testid="confirm-reopen-btn"
                      className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {reopening ? 'Reopening...' : 'Confirm Reopen'}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* E. FOOTER ACTIONS */}
          <div className="px-5 py-3.5 border-t border-gray-100 dark:border-slate-800 bg-gray-50/80 dark:bg-slate-900/90 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
            <div className="flex items-center gap-2">
              {onEditDebt && (
                <button
                  type="button"
                  onClick={() => {
                    onClose()
                    onEditDebt(debt)
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-gray-700 dark:text-slate-200 hover:bg-gray-50 dark:hover:bg-slate-700 cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  Edit Debt
                </button>
              )}

              {settled && onReopenDebt && !reopenMode && (
                <button
                  type="button"
                  data-testid="details-reopen-btn"
                  onClick={() => {
                    setReopenMode(true)
                    setReopenBalance(String(roundCurrency(debt.principal)))
                    setActionError('')
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-900/30 border border-amber-200 dark:border-amber-800 text-xs font-semibold text-amber-700 dark:text-amber-300 hover:bg-amber-100 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reopen Debt
                </button>
              )}

              {onDeleteDebt && (
                <button
                  type="button"
                  onClick={() => setDeleteDebtConfirmOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-rose-200 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-900/20 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-100 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-gray-900 dark:bg-slate-700 text-white text-xs font-semibold hover:bg-gray-800 dark:hover:bg-slate-600 cursor-pointer ml-auto"
            >
              Close
            </button>
          </div>
        </div>
      </div>

      {/* Revert Repayment Confirmation */}
      <ConfirmDialog
        isOpen={Boolean(revertTarget)}
        onCancel={() => !revertingId && setRevertTarget(null)}
        onConfirm={handleConfirmRevert}
        title="Revert Repayment Record?"
        message={
          revertTarget
            ? `Reverting ${formatCurrency(revertTarget.amount)} will restore the debt's remaining balance and delete the linked transaction if one was created.`
            : ''
        }
        confirmText={revertingId ? 'Reverting...' : 'Revert Payment'}
        confirmVariant="danger"
      />

      {/* Delete Debt Confirmation */}
      <ConfirmDialog
        isOpen={deleteDebtConfirmOpen}
        onCancel={() => !deletingDebt && setDeleteDebtConfirmOpen(false)}
        onConfirm={async () => {
          if (deletingDebt) return
          setDeletingDebt(true)
          try {
            await onDeleteDebt(debt.id)
            setDeleteDebtConfirmOpen(false)
            onClose()
          } catch (err) {
            setActionError(err?.message || 'Could not delete debt record.')
            setDeleteDebtConfirmOpen(false)
          } finally {
            setDeletingDebt(false)
          }
        }}
        title={`Delete "${debt.name}"?`}
        message="This permanently removes the debt record, its repayment history, and any linked repayment transactions from your ledger so no orphan entries remain."
        confirmText={deletingDebt ? 'Deleting...' : 'Delete Debt'}
        confirmVariant="danger"
      />
    </>
  )
}
