import { useState, useMemo } from 'react'
import { Download, Printer, CheckCircle2, AlertCircle, X, Trash2 } from 'lucide-react'
import { formatCurrency } from '../../../utils/formatCurrency'
import { formatDate, today } from '../../../utils/dateUtils'
import ConfirmDialog from '../../../components/ConfirmDialog'
import { INSTALLMENT_STATUS_META } from '../utils/loanConstants'
import { roundMoney } from '../utils/loanCalculations'
import { exportAmortizationExcel, exportLoanSummaryPdf, formatScheduleForPdf } from '../utils/loanExports'

export default function EmiScheduleTab({
  loans,
  selectedLoan,
  installments,
  payments,
  onRecordPayment,
  onUpdateStatus,
  onDeletePayment,
  showLoanSelector = true,
}) {
  const [activeLoanId, setActiveLoanId] = useState(selectedLoan?.id || loans?.[0]?.id || '')
  const [monthSearch, setMonthSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [payModalInst, setPayModalInst] = useState(null)
  const [payForm, setPayForm] = useState({
    payment_date: today(),
    amount_paid: '',
    principal_paid: '',
    interest_paid: '',
    late_fee: '0',
    payment_reference: '',
    payment_method: '',
    notes: '',
    log_txn: false,
  })
  const [payError, setPayError] = useState('')
  const [saving, setSaving] = useState(false)
  const [deletePayTarget, setDeletePayTarget] = useState(null)

  const currentLoan = selectedLoan || loans.find((l) => l.id === activeLoanId) || loans[0] || null

  const loanInstallments = useMemo(() => {
    if (!currentLoan) return []
    const q = monthSearch.trim().toLowerCase()
    return (installments || [])
      .filter((i) => i.loan_id === currentLoan.id)
      .filter((i) => {
        if (statusFilter !== 'all' && i.payment_status !== statusFilter) return false
        if (q && !String(i.due_date || '').toLowerCase().includes(q) && !String(i.installment_number).includes(q)) {
          return false
        }
        return true
      })
      .sort((a, b) => a.installment_number - b.installment_number)
  }, [installments, currentLoan, monthSearch, statusFilter])

  const loanPayments = useMemo(() => {
    if (!currentLoan) return []
    return (payments || []).filter((p) => p.loan_id === currentLoan.id)
  }, [payments, currentLoan])

  const openPayModal = (inst) => {
    const remaining = roundMoney(Math.max(0, Number(inst.emi_amount) - Number(inst.amount_paid_total || 0)))
    const ratio = inst.emi_amount > 0 ? remaining / Number(inst.emi_amount) : 1
    setPayError('')
    setPayForm({
      payment_date: today(),
      amount_paid: String(remaining || roundMoney(inst.emi_amount)),
      principal_paid: String(roundMoney(Number(inst.principal_component) * ratio)),
      interest_paid: String(roundMoney(Number(inst.interest_component) * ratio)),
      late_fee: '0',
      payment_reference: '',
      payment_method: '',
      notes: '',
      log_txn: false,
    })
    setPayModalInst(inst)
  }

  const handleSubmitPayment = async (e) => {
    e.preventDefault()
    if (!payModalInst || !currentLoan || saving) return
    const amt = roundMoney(payForm.amount_paid)
    const princ = roundMoney(payForm.principal_paid)
    const intr = roundMoney(payForm.interest_paid)
    const fee = roundMoney(payForm.late_fee)

    if (amt <= 0) return setPayError('Payment amount must be greater than zero.')
    if (princ < 0 || intr < 0 || fee < 0) return setPayError('Components cannot be negative.')
    if (princ > roundMoney(currentLoan.current_principal)) {
      return setPayError(`Principal paid cannot exceed current principal (${formatCurrency(currentLoan.current_principal)}).`)
    }

    setSaving(true)
    setPayError('')
    try {
      await onRecordPayment({
        loanId: currentLoan.id,
        installmentId: payModalInst.id,
        paymentDate: payForm.payment_date,
        amountPaid: amt,
        principalPaid: princ,
        interestPaid: intr,
        lateFee: fee,
        paymentReference: payForm.payment_reference.trim() || null,
        paymentMethod: payForm.payment_method.trim() || null,
        notes: payForm.notes.trim() || null,
        logTxn: payForm.log_txn,
      })
      setPayModalInst(null)
    } catch (err) {
      setPayError(err?.message || 'Failed to record EMI payment.')
    } finally {
      setSaving(false)
    }
  }

  if (!currentLoan) {
    return (
      <div className="card p-8 text-center text-sm text-slate-500 dark:text-slate-400">
        Add a loan first to view and track its amortization schedule.
      </div>
    )
  }

  const paidCount = loanInstallments.filter((i) => i.payment_status === 'paid').length
  const totalInstCount = (installments || []).filter((i) => i.loan_id === currentLoan.id).length
  const overdueCount = (installments || []).filter((i) => i.loan_id === currentLoan.id && i.payment_status === 'overdue').length

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="card p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 flex-1">
          {showLoanSelector && (
            <select
              value={currentLoan.id}
              onChange={(e) => setActiveLoanId(e.target.value)}
              className="input-field text-xs py-2"
              aria-label="Select loan schedule"
            >
              {loans.map((l) => (
                <option key={l.id} value={l.id}>{l.loan_name}</option>
              ))}
            </select>
          )}
          <input
            type="text"
            value={monthSearch}
            onChange={(e) => setMonthSearch(e.target.value)}
            placeholder="Search month (e.g. 2027-03) or #..."
            className="input-field text-xs py-2"
          />
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="input-field text-xs py-2">
            <option value="all">All Statuses</option>
            <option value="upcoming">Upcoming</option>
            <option value="paid">Paid</option>
            <option value="partial">Partial</option>
            <option value="overdue">Overdue</option>
          </select>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => exportAmortizationExcel({ loanName: currentLoan.loan_name, installments: loanInstallments })}
            className="btn-secondary text-xs px-3 py-2 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Excel
          </button>
          <button
            type="button"
            onClick={() =>
              exportLoanSummaryPdf({
                title: `${currentLoan.loan_name} — Amortization Schedule`,
                subtitle: `${currentLoan.lender_name} • ${currentLoan.interest_rate}% ${currentLoan.interest_type} • Calculated estimate unless lender-confirmed`,
                metricsRows: [
                  { label: 'Disbursed', value: formatCurrency(currentLoan.disbursed_amount) },
                  { label: 'Outstanding', value: formatCurrency(currentLoan.current_principal) },
                  { label: 'EMI', value: formatCurrency(currentLoan.emi_amount) },
                  { label: 'Installments', value: `${paidCount}/${totalInstCount} paid` },
                ],
                tableHeaders: ['#', 'Due Date', 'Opening', 'EMI', 'Principal', 'Interest', 'Closing', 'Status'],
                tableRows: formatScheduleForPdf(loanInstallments),
              })
            }
            className="btn-secondary text-xs px-3 py-2 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" /> PDF
          </button>
        </div>
      </div>

      {/* Notice & Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div className="card p-3">
          <span className="text-slate-500 dark:text-slate-400 block">EMIs Paid</span>
          <span className="text-base font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">{paidCount} / {totalInstCount}</span>
        </div>
        <div className="card p-3">
          <span className="text-slate-500 dark:text-slate-400 block">Overdue</span>
          <span className="text-base font-bold text-rose-600 dark:text-rose-400 tabular-nums">{overdueCount}</span>
        </div>
        <div className="card p-3">
          <span className="text-slate-500 dark:text-slate-400 block">Monthly EMI</span>
          <span className="text-base font-bold text-slate-900 dark:text-slate-100 tabular-nums">{formatCurrency(currentLoan.emi_amount)}</span>
        </div>
        <div className="card p-3">
          <span className="text-slate-500 dark:text-slate-400 block">Outstanding Principal</span>
          <span className="text-base font-bold text-indigo-700 dark:text-indigo-400 tabular-nums">{formatCurrency(currentLoan.current_principal)}</span>
        </div>
      </div>

      <p className="text-[11px] text-slate-500 dark:text-slate-400 px-1">
        Note: Amortization values are calculated projections. Actual payment dates, bank-reported principal/interest splits, and late fees are preserved separately in Payment History and never overwritten on rate revisions. Overdue installments are never auto-marked paid.
      </p>

      {/* Schedule Table */}
      <div className="card p-0 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/80 text-slate-500 dark:text-slate-400 uppercase text-[11px] border-b border-slate-200 dark:border-slate-700">
              <tr>
                <th className="py-2.5 px-3 font-semibold">#</th>
                <th className="py-2.5 px-3 font-semibold">Due Date</th>
                <th className="py-2.5 px-3 font-semibold text-right">Opening</th>
                <th className="py-2.5 px-3 font-semibold text-right">EMI</th>
                <th className="py-2.5 px-3 font-semibold text-right">Principal</th>
                <th className="py-2.5 px-3 font-semibold text-right">Interest</th>
                <th className="py-2.5 px-3 font-semibold text-right">Charges</th>
                <th className="py-2.5 px-3 font-semibold text-right">Closing</th>
                <th className="py-2.5 px-3 font-semibold">Status</th>
                <th className="py-2.5 px-3 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loanInstallments.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-8 text-center text-slate-400">
                    No installments match this filter.
                  </td>
                </tr>
              ) : (
                loanInstallments.map((inst) => {
                  const meta = INSTALLMENT_STATUS_META[inst.payment_status] || INSTALLMENT_STATUS_META.upcoming
                  return (
                    <tr key={inst.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 px-3 font-semibold tabular-nums text-slate-700 dark:text-slate-300">{inst.installment_number}</td>
                      <td className="py-2.5 px-3 whitespace-nowrap text-slate-700 dark:text-slate-300">{formatDate(inst.due_date)}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-slate-600 dark:text-slate-400">{formatCurrency(inst.opening_balance)}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums font-semibold text-slate-900 dark:text-slate-100">{formatCurrency(inst.emi_amount)}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-indigo-700 dark:text-indigo-400">{formatCurrency(inst.principal_component)}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-amber-700 dark:text-amber-400">{formatCurrency(inst.interest_component)}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-rose-600 dark:text-rose-400">{Number(inst.additional_charges) > 0 ? formatCurrency(inst.additional_charges) : '—'}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-slate-700 dark:text-slate-300">{formatCurrency(inst.closing_balance)}</td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold ${meta.badgeClass}`}>
                          {meta.label}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        {inst.payment_status !== 'paid' ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              data-testid={`mark-emi-paid-${inst.installment_number}`}
                              onClick={() => openPayModal(inst)}
                              className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold cursor-pointer"
                            >
                              Record Payment
                            </button>
                            {inst.payment_status === 'upcoming' && (
                              <button
                                type="button"
                                onClick={() => onUpdateStatus(inst.id, 'overdue')}
                                className="px-2 py-1 rounded-lg border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 text-[10px] font-semibold cursor-pointer"
                                title="Flag installment overdue"
                              >
                                Overdue
                              </button>
                            )}
                          </div>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold">
                            <CheckCircle2 className="w-3.5 h-3.5" /> {formatCurrency(inst.amount_paid_total)}
                          </span>
                        )}
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Actual Recorded Payments History */}
      {loanPayments.length > 0 && (
        <div className="card space-y-3">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Recorded Payment History ({loanPayments.length})</h3>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/80 text-slate-500 uppercase text-[11px]">
                <tr>
                  <th className="py-2 px-3">Date</th>
                  <th className="py-2 px-3 text-right">Amount</th>
                  <th className="py-2 px-3 text-right">Principal</th>
                  <th className="py-2 px-3 text-right">Interest</th>
                  <th className="py-2 px-3 text-right">Late Fee</th>
                  <th className="py-2 px-3">Reference / Notes</th>
                  <th className="py-2 px-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {loanPayments.map((p) => (
                  <tr key={p.id}>
                    <td className="py-2 px-3 whitespace-nowrap">{formatDate(p.payment_date)}</td>
                    <td className="py-2 px-3 text-right font-bold tabular-nums">{formatCurrency(p.amount_paid)}</td>
                    <td className="py-2 px-3 text-right tabular-nums text-indigo-700 dark:text-indigo-400">{formatCurrency(p.principal_paid)}</td>
                    <td className="py-2 px-3 text-right tabular-nums text-amber-700 dark:text-amber-400">{formatCurrency(p.interest_paid)}</td>
                    <td className="py-2 px-3 text-right tabular-nums text-rose-600">{Number(p.late_fee) > 0 ? formatCurrency(p.late_fee) : '—'}</td>
                    <td className="py-2 px-3 text-slate-500 dark:text-slate-400 truncate max-w-[200px]">{p.payment_reference || p.notes || '—'}</td>
                    <td className="py-2 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => setDeletePayTarget(p)}
                        aria-label="Revert EMI payment"
                        className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Record EMI Payment Modal */}
      {payModalInst && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4" role="dialog" aria-modal="true">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-2xl sm:rounded-2xl w-full sm:max-w-lg shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Record Payment — Installment #{payModalInst.installment_number}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">Due {formatDate(payModalInst.due_date)} • Scheduled {formatCurrency(payModalInst.emi_amount)}</p>
              </div>
              <button type="button" onClick={() => setPayModalInst(null)} className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmitPayment} className="p-5 space-y-3.5">
              {payError && (
                <div role="alert" className="flex items-start gap-2 p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{payError}</span>
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label">Payment Date</label>
                  <input type="date" value={payForm.payment_date} onChange={(e) => setPayForm((p) => ({ ...p, payment_date: e.target.value }))} className="input-field text-sm" required />
                </div>
                <div>
                  <label className="label">Amount Paid (₹)</label>
                  <input type="number" step="0.01" min="0.01" data-testid="emi-pay-amount" value={payForm.amount_paid} onChange={(e) => setPayForm((p) => ({ ...p, amount_paid: e.target.value }))} className="input-field text-sm tabular-nums" required />
                </div>
                <div>
                  <label className="label">Principal Component (₹)</label>
                  <input type="number" step="0.01" min="0" value={payForm.principal_paid} onChange={(e) => setPayForm((p) => ({ ...p, principal_paid: e.target.value }))} className="input-field text-sm tabular-nums" />
                </div>
                <div>
                  <label className="label">Interest Component (₹)</label>
                  <input type="number" step="0.01" min="0" value={payForm.interest_paid} onChange={(e) => setPayForm((p) => ({ ...p, interest_paid: e.target.value }))} className="input-field text-sm tabular-nums" />
                </div>
                <div>
                  <label className="label">Late Fee / Charge (₹)</label>
                  <input type="number" step="0.01" min="0" value={payForm.late_fee} onChange={(e) => setPayForm((p) => ({ ...p, late_fee: e.target.value }))} className="input-field text-sm tabular-nums" />
                </div>
                <div>
                  <label className="label">Payment Reference</label>
                  <input type="text" value={payForm.payment_reference} onChange={(e) => setPayForm((p) => ({ ...p, payment_reference: e.target.value }))} placeholder="UTR / NACH ref" className="input-field text-sm" />
                </div>
              </div>
              <div>
                <label className="label">Notes</label>
                <input type="text" value={payForm.notes} onChange={(e) => setPayForm((p) => ({ ...p, notes: e.target.value }))} placeholder="Optional remark" className="input-field text-sm" />
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                <input type="checkbox" checked={payForm.log_txn} onChange={(e) => setPayForm((p) => ({ ...p, log_txn: e.target.checked }))} className="rounded border-slate-300 text-indigo-600" />
                Record matching repayment entry in Transactions ledger (excluded from Operating Spent)
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setPayModalInst(null)} className="btn-secondary text-xs px-4 py-2 cursor-pointer">Cancel</button>
                <button type="submit" disabled={saving} data-testid="emi-pay-submit" className="btn-primary text-xs px-4 py-2 cursor-pointer">
                  {saving ? 'Recording...' : 'Save Payment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        isOpen={Boolean(deletePayTarget)}
        onCancel={() => setDeletePayTarget(null)}
        onConfirm={async () => {
          await onDeletePayment(deletePayTarget.id)
          setDeletePayTarget(null)
        }}
        title="Revert EMI Payment Record?"
        message={`This reverses ${formatCurrency(deletePayTarget?.amount_paid || 0)}, restores principal balance, updates the installment status, and deletes any linked ledger transaction.`}
        confirmText="Revert Payment"
        confirmVariant="danger"
      />
    </div>
  )
}
