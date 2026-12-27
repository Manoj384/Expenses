import { useState, useMemo } from 'react'
import { Plus, Trash2, Edit3, Link2, AlertCircle, X, UploadCloud, FileText, Image as ImageIcon, ExternalLink, Lock } from 'lucide-react'
import { formatCurrency } from '../../../utils/formatCurrency'
import { formatDate, today } from '../../../utils/dateUtils'
import ConfirmDialog from '../../../components/ConfirmDialog'
import { LOAN_EXPENSE_CATEGORIES, EXPENSE_PAYMENT_SOURCES, getPaymentSourceLabel } from '../utils/loanConstants'
import { calculateLoanExpenseSummary, roundMoney } from '../utils/loanCalculations'
import { validateLoanDocumentFile, createLoanDocumentSignedUrl } from '../utils/loanDocumentsStorage'

const EMPTY_EXPENSE = (loanId) => ({
  loan_id: loanId || '',
  expense_category: 'Processing Fee',
  custom_category: '',
  description: '',
  amount: '',
  tax_pct: '',
  tax_amount: '0',
  expense_date: today(),
  payment_method: '',
  paid_to: '',
  payment_source: 'paid_separately',
  payment_status: 'paid',
  transaction_reference: '',
  transaction_id: '',
  notes: '',
  create_ledger_txn: false,
})

export default function LoanExpensesTab({
  loans,
  selectedLoan,
  expenses,
  linkableTransactions = [],
  onSaveExpense,
  onDeleteExpense,
}) {
  const [filterLoanId, setFilterLoanId] = useState(selectedLoan?.id || 'all')
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState(() => EMPTY_EXPENSE(selectedLoan?.id || loans?.[0]?.id))
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [receiptFile, setReceiptFile] = useState(null)
  const [tableError, setTableError] = useState('')

  const effectiveLoanId = selectedLoan?.id || filterLoanId
  const scopedExpenses = useMemo(
    () => (expenses || []).filter((e) => effectiveLoanId === 'all' || e.loan_id === effectiveLoanId),
    [expenses, effectiveLoanId]
  )

  const activeLoanSummaryObj = useMemo(() => {
    if (selectedLoan) return selectedLoan
    if (effectiveLoanId !== 'all') return loans.find((l) => l.id === effectiveLoanId) || null
    return {
      sanctioned_amount: loans.reduce((s, l) => s + Number(l.sanctioned_amount || 0), 0),
      disbursed_amount: loans.reduce((s, l) => s + Number(l.disbursed_amount || 0), 0),
    }
  }, [loans, selectedLoan, effectiveLoanId])

  const summary = useMemo(
    () => calculateLoanExpenseSummary(activeLoanSummaryObj, scopedExpenses),
    [activeLoanSummaryObj, scopedExpenses]
  )

  const linkedTxnIdsAlreadyUsed = useMemo(
    () =>
      new Set(
        (expenses || [])
          .filter((e) => e.transaction_id && e.id !== editing?.id)
          .map((e) => String(e.transaction_id))
      ),
    [expenses, editing]
  )

  const openAdd = () => {
    setEditing(null)
    setError('')
    setReceiptFile(null)
    setForm(EMPTY_EXPENSE(selectedLoan?.id || (effectiveLoanId !== 'all' ? effectiveLoanId : loans?.[0]?.id || '')))
    setModalOpen(true)
  }

  const openEdit = (exp) => {
    const isCustom = !LOAN_EXPENSE_CATEGORIES.includes(exp.expense_category)
    setEditing(exp)
    setError('')
    setReceiptFile(null)
    setForm({
      loan_id: exp.loan_id,
      expense_category: isCustom ? 'Custom' : exp.expense_category,
      custom_category: isCustom ? exp.expense_category : '',
      description: exp.description || '',
      amount: String(exp.amount ?? ''),
      tax_pct: exp.tax_pct ?? '',
      tax_amount: String(exp.tax_amount ?? '0'),
      expense_date: exp.expense_date || today(),
      payment_method: exp.payment_method || '',
      paid_to: exp.paid_to || '',
      payment_source: exp.payment_source || 'paid_separately',
      payment_status: exp.payment_status || 'paid',
      transaction_reference: exp.transaction_reference || '',
      transaction_id: exp.transaction_id || '',
      notes: exp.notes || '',
      create_ledger_txn: false,
    })
    setModalOpen(true)
  }

  const handleAmountOrTaxPct = (nextAmount, nextTaxPct) => {
    const amt = Number(nextAmount)
    const pct = Number(nextTaxPct)
    const computedTax =
      nextTaxPct !== '' && Number.isFinite(amt) && amt >= 0 && Number.isFinite(pct) && pct >= 0
        ? String(roundMoney((amt * pct) / 100))
        : form.tax_amount
    setForm((prev) => ({ ...prev, amount: nextAmount, tax_pct: nextTaxPct, tax_amount: nextTaxPct !== '' ? computedTax : prev.tax_amount }))
  }

  const handleReceiptChange = (e) => {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    const check = validateLoanDocumentFile(f)
    if (!check.valid) {
      setError(`${f.name}: ${check.error}`)
      return
    }
    setReceiptFile(f)
    setError('')
  }

  const handleOpenReceipt = async (receiptPath) => {
    setTableError('')
    try {
      const url = await createLoanDocumentSignedUrl(receiptPath)
      if (url) window.open(url, '_blank', 'noopener,noreferrer')
    } catch (err) {
      setTableError(err?.message || 'Unable to open receipt link.')
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (saving) return
    const categoryName = form.expense_category === 'Custom' ? form.custom_category.trim() : form.expense_category
    const amt = roundMoney(form.amount)
    const taxAmt = roundMoney(form.tax_amount || 0)

    if (!form.loan_id) return setError('Please select a loan.')
    if (!categoryName) return setError('Please enter a charge category name.')
    if (amt < 0 || taxAmt < 0) return setError('Amounts cannot be negative.')
    if (form.transaction_id && linkedTxnIdsAlreadyUsed.has(String(form.transaction_id))) {
      return setError('That ledger transaction is already linked to another loan expense (preventing double-counting).')
    }

    setSaving(true)
    setError('')
    try {
      await onSaveExpense({
        editExpenseId: editing?.id || null,
        createLedgerTxn: Boolean(form.create_ledger_txn && !form.transaction_id),
        receiptFile,
        payload: {
          loan_id: form.loan_id,
          expense_category: categoryName,
          description: form.description.trim() || null,
          amount: amt,
          tax_pct: form.tax_pct === '' ? null : roundMoney(form.tax_pct),
          tax_amount: taxAmt,
          expense_date: form.expense_date,
          payment_method: form.payment_method.trim() || null,
          paid_to: form.paid_to.trim() || null,
          payment_source: form.payment_source,
          payment_status: form.payment_status,
          transaction_reference: form.transaction_reference.trim() || null,
          transaction_id: form.transaction_id || null,
          receipt_path: editing?.receipt_path || null,
          notes: form.notes.trim() || null,
        },
      })
      setReceiptFile(null)
      setModalOpen(false)
    } catch (err) {
      setError(err?.message || 'Failed to save loan expense.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-4">
      {/* Borrowing Cost Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="card p-3.5">
          <span className="text-[11px] uppercase font-semibold text-slate-500 dark:text-slate-400">Sanctioned Amount</span>
          <p className="text-lg font-bold text-slate-900 dark:text-slate-100 tabular-nums mt-1">{formatCurrency(activeLoanSummaryObj?.sanctioned_amount || 0)}</p>
        </div>
        <div className="card p-3.5">
          <span className="text-[11px] uppercase font-semibold text-rose-600 dark:text-rose-400">Total Additional Expenses</span>
          <p data-testid="loan-total-expenses" className="text-lg font-bold text-rose-700 dark:text-rose-400 tabular-nums mt-1">{formatCurrency(summary.totalAdditionalExpenses)}</p>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">Excludes waived, refunded &amp; paid-by-other</span>
        </div>
        <div className="card p-3.5">
          <span className="text-[11px] uppercase font-semibold text-indigo-700 dark:text-indigo-400">Total Borrowing Cost</span>
          <p data-testid="loan-total-borrowing-cost" className="text-lg font-bold text-indigo-700 dark:text-indigo-300 tabular-nums mt-1">{formatCurrency(summary.totalBorrowingCost)}</p>
        </div>
        <div className="card p-3.5">
          <span className="text-[11px] uppercase font-semibold text-emerald-700 dark:text-emerald-400">Net Cash Received</span>
          <p data-testid="loan-net-received" className="text-lg font-bold text-emerald-700 dark:text-emerald-400 tabular-nums mt-1">{formatCurrency(summary.netCashReceived)}</p>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">After {formatCurrency(summary.deductedFromDisbursement)} deducted</span>
        </div>
      </div>

      {/* Controls */}
      <div className="card p-3.5 flex flex-wrap items-center justify-between gap-2.5">
        {!selectedLoan ? (
          <select value={filterLoanId} onChange={(e) => setFilterLoanId(e.target.value)} className="input-field text-xs py-2 w-auto min-w-[200px]">
            <option value="all">All Loans</option>
            {loans.map((l) => (
              <option key={l.id} value={l.id}>{l.loan_name}</option>
            ))}
          </select>
        ) : (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {summary.linkedToLedgerCount} linked to Transactions • {summary.unlinkedCount} standalone (zero double-counting)
          </p>
        )}
        <button type="button" disabled={loans.length === 0} onClick={openAdd} data-testid="add-loan-expense-btn" className="btn-primary text-xs px-4 py-2 inline-flex items-center gap-1.5 cursor-pointer">
          <Plus className="w-3.5 h-3.5" /> Add Charge / Fee
        </button>
      </div>

      {/* Expenses Table */}
      {tableError && (
        <div role="alert" className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{tableError}</span>
        </div>
      )}
      <div className="card p-0 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/80 text-slate-500 dark:text-slate-400 uppercase text-[11px] border-b border-slate-200 dark:border-slate-700">
              <tr>
                <th className="py-2.5 px-3">Date</th>
                {!selectedLoan && <th className="py-2.5 px-3">Loan</th>}
                <th className="py-2.5 px-3">Category / Description</th>
                <th className="py-2.5 px-3">Classification</th>
                <th className="py-2.5 px-3 text-right">Amount</th>
                <th className="py-2.5 px-3 text-right">Tax</th>
                <th className="py-2.5 px-3 text-right">Total</th>
                <th className="py-2.5 px-3">Ledger</th>
                <th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {scopedExpenses.length === 0 ? (
                <tr>
                  <td colSpan={selectedLoan ? 8 : 9} className="py-8 text-center text-slate-400">
                    No processing fees, taxes, stamp duty, or legal charges recorded yet.
                  </td>
                </tr>
              ) : (
                scopedExpenses.map((exp) => {
                  const loan = loans.find((l) => l.id === exp.loan_id)
                  const total = roundMoney(Number(exp.amount || 0) + Number(exp.tax_amount || 0))
                  return (
                    <tr key={exp.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 px-3 whitespace-nowrap">{formatDate(exp.expense_date)}</td>
                      {!selectedLoan && <td className="py-2.5 px-3 font-medium truncate max-w-[140px]">{loan?.loan_name || '—'}</td>}
                      <td className="py-2.5 px-3">
                        <div className="flex items-center gap-1.5">
                          <p className="font-semibold text-slate-900 dark:text-slate-100">{exp.expense_category}</p>
                          {exp.receipt_path && (
                            <button
                              type="button"
                              onClick={() => handleOpenReceipt(exp.receipt_path)}
                              title="Open protected receipt image/PDF"
                              aria-label={`View receipt for ${exp.expense_category}`}
                              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[10px] font-semibold hover:bg-emerald-100 cursor-pointer"
                            >
                              <ExternalLink className="w-2.5 h-2.5" /> Receipt
                            </button>
                          )}
                        </div>
                        {exp.description && <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[200px]">{exp.description}</p>}
                      </td>
                      <td className="py-2.5 px-3 text-[11px] text-slate-600 dark:text-slate-300">{getPaymentSourceLabel(exp.payment_source)}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums">{formatCurrency(exp.amount)}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-slate-500">{Number(exp.tax_amount) > 0 ? formatCurrency(exp.tax_amount) : '—'}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums font-bold">{formatCurrency(total)}</td>
                      <td className="py-2.5 px-3">
                        {exp.transaction_id ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-[10px] font-semibold">
                            <Link2 className="w-2.5 h-2.5" /> Linked
                          </span>
                        ) : (
                          <span className="text-[11px] text-slate-400">Standalone</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <button type="button" onClick={() => openEdit(exp)} className="p-1.5 text-slate-400 hover:text-indigo-600 cursor-pointer" aria-label="Edit charge">
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button type="button" onClick={() => setDeleteTarget(exp)} className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer" aria-label="Delete charge">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Loan Expense Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4" role="dialog" aria-modal="true">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-2xl sm:rounded-2xl w-full sm:max-w-xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-slate-800 shrink-0">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {editing ? 'Edit Loan Expense / Charge' : 'Record Loan Expense / Charge'}
              </h3>
              <button type="button" onClick={() => setModalOpen(false)} className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-3.5">
              {error && (
                <div role="alert" className="flex items-start gap-2 p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="label">Loan *</label>
                  <select value={form.loan_id} onChange={(e) => setForm((p) => ({ ...p, loan_id: e.target.value }))} className="input-field text-sm" required>
                    {loans.map((l) => (
                      <option key={l.id} value={l.id}>{l.loan_name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label">Category *</label>
                  <select value={form.expense_category} data-testid="loan-expense-category" onChange={(e) => setForm((p) => ({ ...p, expense_category: e.target.value }))} className="input-field text-sm">
                    {LOAN_EXPENSE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                    <option value="Custom">+ Custom Category</option>
                  </select>
                </div>
              </div>
              {form.expense_category === 'Custom' && (
                <div>
                  <label className="label">Custom Category Name *</label>
                  <input type="text" value={form.custom_category} onChange={(e) => setForm((p) => ({ ...p, custom_category: e.target.value }))} className="input-field text-sm" required />
                </div>
              )}
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="label">Amount (₹) *</label>
                  <input type="number" step="0.01" min="0" data-testid="loan-expense-amount" value={form.amount} onChange={(e) => handleAmountOrTaxPct(e.target.value, form.tax_pct)} className="input-field text-sm tabular-nums" required />
                </div>
                <div>
                  <label className="label">Tax % (opt)</label>
                  <input type="number" step="0.01" min="0" max="100" value={form.tax_pct} onChange={(e) => handleAmountOrTaxPct(form.amount, e.target.value)} placeholder="18" className="input-field text-sm tabular-nums" />
                </div>
                <div>
                  <label className="label">Tax Amount (₹)</label>
                  <input type="number" step="0.01" min="0" data-testid="loan-expense-tax" value={form.tax_amount} onChange={(e) => setForm((p) => ({ ...p, tax_amount: e.target.value }))} className="input-field text-sm tabular-nums" />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="label">Payment Classification *</label>
                  <select value={form.payment_source} data-testid="loan-expense-source" onChange={(e) => setForm((p) => ({ ...p, payment_source: e.target.value }))} className="input-field text-sm">
                    {EXPENSE_PAYMENT_SOURCES.map((s) => (
                      <option key={s.id} value={s.id}>{s.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label">Expense Date</label>
                  <input type="date" value={form.expense_date} onChange={(e) => setForm((p) => ({ ...p, expense_date: e.target.value }))} className="input-field text-sm" required />
                </div>
                <div>
                  <label className="label">Paid To</label>
                  <input type="text" value={form.paid_to} onChange={(e) => setForm((p) => ({ ...p, paid_to: e.target.value }))} placeholder="Bank / Govt / Agency" className="input-field text-sm" />
                </div>
                <div>
                  <label className="label">Payment Status</label>
                  <select value={form.payment_status} onChange={(e) => setForm((p) => ({ ...p, payment_status: e.target.value }))} className="input-field text-sm">
                    <option value="paid">Paid</option>
                    <option value="pending">Pending</option>
                    <option value="waived">Waived</option>
                    <option value="refunded">Refunded</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="label">Description / Reference</label>
                <input type="text" value={form.description} onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))} placeholder="e.g. Sanction processing fee + GST" className="input-field text-sm" />
              </div>

              {/* Attach Receipt / Invoice Image or PDF */}
              <div className="space-y-2">
                <label className="label flex items-center gap-1.5">
                  Attach Receipt / Bill (Image or PDF)
                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[9px] font-bold">
                    <Lock className="w-2.5 h-2.5" /> Protected
                  </span>
                </label>

                {editing?.receipt_path && !receiptFile && (
                  <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200 dark:border-emerald-800/70 text-xs">
                    <span className="inline-flex items-center gap-1.5 text-emerald-800 dark:text-emerald-200 font-medium truncate">
                      <Lock className="w-3.5 h-3.5 shrink-0" /> Existing protected receipt attached
                    </span>
                    <button
                      type="button"
                      onClick={() => handleOpenReceipt(editing.receipt_path)}
                      className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300 font-semibold underline cursor-pointer shrink-0"
                    >
                      <ExternalLink className="w-3 h-3" /> View
                    </button>
                  </div>
                )}

                <label className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 hover:border-indigo-400 cursor-pointer text-xs">
                  <span className="flex items-center gap-2 text-slate-600 dark:text-slate-300 truncate">
                    {receiptFile ? (
                      receiptFile.type.startsWith('image/') ? (
                        <ImageIcon className="w-4 h-4 text-indigo-600 shrink-0" />
                      ) : (
                        <FileText className="w-4 h-4 text-rose-600 shrink-0" />
                      )
                    ) : (
                      <UploadCloud className="w-4 h-4 text-slate-400 shrink-0" />
                    )}
                    <span className="truncate">
                      {receiptFile ? receiptFile.name : 'Upload PDF, JPG, PNG or WEBP (max 10 MB)'}
                    </span>
                  </span>
                  <input
                    type="file"
                    data-testid="loan-expense-receipt-input"
                    accept=".pdf,image/jpeg,image/png,image/webp"
                    onChange={handleReceiptChange}
                    className="hidden"
                  />
                  {receiptFile ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault()
                        setReceiptFile(null)
                      }}
                      className="text-slate-400 hover:text-rose-600 p-0.5 cursor-pointer shrink-0"
                      aria-label="Remove selected receipt"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  ) : (
                    <span className="text-indigo-600 dark:text-indigo-400 font-semibold shrink-0">Browse</span>
                  )}
                </label>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Saved in private storage &amp; protected in Documents — never auto-deleted when editing or removing this charge.
                </p>
              </div>

              {/* Prevent Double Counting: Link Existing OR Create Once */}
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Link to existing Expense Transaction (prevents double-counting)
                </label>
                <select
                  value={form.transaction_id}
                  onChange={(e) => setForm((p) => ({ ...p, transaction_id: e.target.value, create_ledger_txn: false }))}
                  className="input-field text-xs py-1.5"
                >
                  <option value="">— Not linked to an existing ledger transaction —</option>
                  {linkableTransactions.map((tx) => {
                    const alreadyUsed = linkedTxnIdsAlreadyUsed.has(String(tx.id))
                    return (
                      <option key={tx.id} value={tx.id} disabled={alreadyUsed}>
                        {tx.date} • {formatCurrency(tx.amount)} • {(tx.note || 'Expense').slice(0, 35)} {alreadyUsed ? '(Already Linked)' : ''}
                      </option>
                    )
                  })}
                </select>
                {!editing && !form.transaction_id && form.payment_source === 'paid_separately' && (
                  <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer pt-1">
                    <input type="checkbox" checked={form.create_ledger_txn} onChange={(e) => setForm((p) => ({ ...p, create_ledger_txn: e.target.checked }))} className="rounded border-slate-300 text-indigo-600" />
                    Also create a single linked entry in Transactions ledger
                  </label>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary text-xs px-4 py-2 cursor-pointer">Cancel</button>
                <button type="submit" disabled={saving} data-testid="loan-expense-submit" className="btn-primary text-xs px-4 py-2 cursor-pointer">
                  {saving ? 'Saving...' : editing ? 'Save Changes' : 'Add Expense'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          await onDeleteExpense(deleteTarget.id)
          setDeleteTarget(null)
        }}
        title="Delete Loan Expense Record?"
        message="This removes the charge from Loan Expenses & Charges. Any linked ledger transaction or protected receipt file remains safe."
        confirmText="Delete Charge"
        confirmVariant="danger"
      />
    </div>
  )
}
