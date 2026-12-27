import { useState, useMemo } from 'react'
import { Trash2, AlertCircle, Zap } from 'lucide-react'
import { formatCurrency } from '../../../utils/formatCurrency'
import { formatDate, today } from '../../../utils/dateUtils'
import ConfirmDialog from '../../../components/ConfirmDialog'
import { calculatePrepaymentImpact, roundMoney } from '../utils/loanCalculations'

export default function PrepaymentsTab({
  loans,
  selectedLoan,
  installments,
  prepayments,
  onRecordPrepayment,
  onDeletePrepayment,
}) {
  const activeLoans = (loans || []).filter((l) => l.status === 'active' && Number(l.current_principal) > 0)
  const [loanId, setLoanId] = useState(selectedLoan?.id || activeLoans[0]?.id || loans?.[0]?.id || '')
  const currentLoan = selectedLoan || loans.find((l) => l.id === loanId) || null

  const [paymentDate, setPaymentDate] = useState(today())
  const [amount, setAmount] = useState('')
  const [charges, setCharges] = useState('0')
  const [adjustmentType, setAdjustmentType] = useState('reduce_tenure')
  const [isConfirmed, setIsConfirmed] = useState(false)
  const [reference, setReference] = useState('')
  const [notes, setNotes] = useState('')
  const [logTxn, setLogTxn] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [deleteTarget, setDeleteTarget] = useState(null)

  const remainingUnpaidCount = useMemo(() => {
    if (!currentLoan) return 1
    const count = (installments || []).filter(
      (i) => i.loan_id === currentLoan.id && i.payment_status !== 'paid' && i.payment_status !== 'skipped'
    ).length
    return Math.max(1, count || Number(currentLoan.tenure_months) || 12)
  }, [currentLoan, installments])

  const impact = useMemo(() => {
    if (!currentLoan || Number(amount) <= 0) return null
    return calculatePrepaymentImpact({
      principal: currentLoan.current_principal,
      annualRatePct: currentLoan.interest_rate,
      remainingMonths: remainingUnpaidCount,
      currentEmi: currentLoan.emi_amount,
      prepaymentAmount: Number(amount),
      prepaymentCharges: Number(charges || 0),
      startDate: paymentDate,
      dueDay: currentLoan.due_day,
    })
  }, [currentLoan, amount, charges, remainingUnpaidCount, paymentDate])

  const scopedPrepayments = useMemo(
    () => (prepayments || []).filter((p) => !selectedLoan || p.loan_id === selectedLoan.id),
    [prepayments, selectedLoan]
  )

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!currentLoan || saving) return
    const amt = roundMoney(amount)
    const chg = roundMoney(charges || 0)

    if (amt <= 0) return setError('Prepayment amount must be greater than zero.')
    if (amt > roundMoney(currentLoan.current_principal)) {
      return setError(`Prepayment cannot exceed current principal (${formatCurrency(currentLoan.current_principal)}).`)
    }
    const chosenScenario = adjustmentType === 'reduce_emi' ? impact?.reduceEmi : impact?.reduceTenure
    const effectiveType = impact?.isFullClosure ? 'full_closure' : adjustmentType

    setSaving(true)
    setError('')
    try {
      await onRecordPrepayment({
        loanId: currentLoan.id,
        paymentDate,
        amount: amt,
        charges: chg,
        adjustmentType: effectiveType,
        revisedEmi: chosenScenario?.revisedEmi ?? currentLoan.emi_amount,
        interestSaved: chosenScenario?.interestSaved ?? 0,
        tenureSaved: chosenScenario?.monthsSaved ?? 0,
        isLenderConfirmed: isConfirmed,
        paymentReference: reference.trim() || null,
        notes: notes.trim() || null,
        logTxn,
      })
      setAmount('')
      setCharges('0')
      setReference('')
      setNotes('')
    } catch (err) {
      setError(err?.message || 'Failed to record prepayment.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-5">
      {currentLoan && currentLoan.status === 'active' && (
        <div className="card space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <Zap className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                Prepayment Simulator &amp; Recorder
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Compare Scenario A (Lower EMI) vs Scenario B (Shorter Tenure) before applying.
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div role="alert" className="flex items-start gap-2 p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {!selectedLoan && (
                <div>
                  <label className="label">Loan</label>
                  <select value={loanId} onChange={(e) => setLoanId(e.target.value)} className="input-field text-sm">
                    {activeLoans.map((l) => (
                      <option key={l.id} value={l.id}>{l.loan_name}</option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label className="label">Prepayment Date</label>
                <input type="date" value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} className="input-field text-sm" required />
              </div>
              <div>
                <label className="label">Amount (₹) *</label>
                <input
                  type="number"
                  step="0.01"
                  min="1"
                  data-testid="prepayment-amount-input"
                  max={roundMoney(currentLoan.current_principal)}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder={`Max ${formatCurrency(currentLoan.current_principal)}`}
                  className="input-field text-sm tabular-nums"
                  required
                />
              </div>
              <div>
                <label className="label">Prepayment Charges (₹)</label>
                <input type="number" step="0.01" min="0" value={charges} onChange={(e) => setCharges(e.target.value)} className="input-field text-sm tabular-nums" />
              </div>
            </div>

            {impact && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3" data-testid="prepayment-scenarios">
                <button
                  type="button"
                  onClick={() => setAdjustmentType('reduce_tenure')}
                  className={`p-4 rounded-xl border text-left transition-colors cursor-pointer ${
                    adjustmentType === 'reduce_tenure'
                      ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/40'
                      : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <p className="text-xs font-bold text-indigo-700 dark:text-indigo-300 uppercase">Scenario B • Reduce Tenure (Keep EMI)</p>
                  <p className="text-lg font-bold text-slate-900 dark:text-slate-100 mt-1 tabular-nums">
                    Saves {formatCurrency(impact.reduceTenure.interestSaved)}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                    {impact.reduceTenure.monthsSaved} months shorter • Ends {formatDate(impact.reduceTenure.completionDate)} • Net savings {formatCurrency(impact.reduceTenure.netSavings)}
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setAdjustmentType('reduce_emi')}
                  className={`p-4 rounded-xl border text-left transition-colors cursor-pointer ${
                    adjustmentType === 'reduce_emi'
                      ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/40'
                      : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <p className="text-xs font-bold text-emerald-700 dark:text-emerald-300 uppercase">Scenario A • Reduce EMI (Keep Tenure)</p>
                  <p className="text-lg font-bold text-slate-900 dark:text-slate-100 mt-1 tabular-nums">
                    New EMI: {formatCurrency(impact.reduceEmi.revisedEmi)}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                    Saves {formatCurrency(impact.reduceEmi.interestSaved)} interest • Net savings {formatCurrency(impact.reduceEmi.netSavings)}
                  </p>
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input type="text" value={reference} onChange={(e) => setReference(e.target.value)} placeholder="Bank reference / UTR (optional)" className="input-field text-sm" />
              <input type="text" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Notes (optional)" className="input-field text-sm" />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-4 text-xs text-slate-600 dark:text-slate-300">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={isConfirmed} onChange={(e) => setIsConfirmed(e.target.checked)} className="rounded border-slate-300 text-indigo-600" />
                  Lender-confirmed schedule
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={logTxn} onChange={(e) => setLogTxn(e.target.checked)} className="rounded border-slate-300 text-indigo-600" />
                  Record in Transactions ledger
                </label>
              </div>
              <button type="submit" disabled={saving || !impact} data-testid="prepayment-submit-btn" className="btn-primary text-xs px-5 py-2 cursor-pointer">
                {saving ? 'Recording...' : impact?.isFullClosure ? 'Record Full Loan Closure' : 'Record Prepayment'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Prepayment History */}
      <div className="card p-0 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Prepayment History ({scopedPrepayments.length})</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/80 text-slate-500 uppercase text-[11px]">
              <tr>
                <th className="py-2.5 px-3">Date</th>
                {!selectedLoan && <th className="py-2.5 px-3">Loan</th>}
                <th className="py-2.5 px-3 text-right">Amount</th>
                <th className="py-2.5 px-3">Strategy</th>
                <th className="py-2.5 px-3 text-right">Est. Interest Saved</th>
                <th className="py-2.5 px-3 text-right">Months Saved</th>
                <th className="py-2.5 px-3">Source</th>
                <th className="py-2.5 px-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {scopedPrepayments.length === 0 ? (
                <tr>
                  <td colSpan={selectedLoan ? 7 : 8} className="py-8 text-center text-slate-400">No prepayments logged yet.</td>
                </tr>
              ) : (
                scopedPrepayments.map((p) => {
                  const loan = loans.find((l) => l.id === p.loan_id)
                  return (
                    <tr key={p.id}>
                      <td className="py-2.5 px-3">{formatDate(p.payment_date)}</td>
                      {!selectedLoan && <td className="py-2.5 px-3 font-medium">{loan?.loan_name || '—'}</td>}
                      <td className="py-2.5 px-3 text-right font-bold tabular-nums">{formatCurrency(p.amount)}</td>
                      <td className="py-2.5 px-3 capitalize">{String(p.adjustment_type).replace(/_/g, ' ')}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-emerald-700 dark:text-emerald-400">{formatCurrency(p.interest_saved)}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums">{p.tenure_saved}</td>
                      <td className="py-2.5 px-3 text-[11px]">{p.is_lender_confirmed ? 'Lender Confirmed' : 'Projected Estimate'}</td>
                      <td className="py-2.5 px-3 text-right">
                        <button type="button" onClick={() => setDeleteTarget(p)} className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer" aria-label="Revert prepayment">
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

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          await onDeletePrepayment(deleteTarget.id)
          setDeleteTarget(null)
        }}
        title="Revert Prepayment?"
        message="This restores the principal balance, reverts EMI if changed, regenerates future installments, and deletes any linked ledger transaction."
        confirmText="Revert Prepayment"
        confirmVariant="danger"
      />
    </div>
  )
}
