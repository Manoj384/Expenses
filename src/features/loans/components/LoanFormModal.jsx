import { useState, useEffect, useMemo } from 'react'
import { X, AlertCircle, Calculator, UploadCloud, FileText } from 'lucide-react'
import { today } from '../../../utils/dateUtils'
import { formatCurrency } from '../../../utils/formatCurrency'
import {
  LOAN_TYPES,
  LOAN_STATUSES,
  INTEREST_METHODS,
  PAYMENT_FREQUENCIES,
} from '../utils/loanConstants'
import { calculateEmi, roundMoney, addPeriodToDueDate } from '../utils/loanCalculations'
import { validateLoanDocumentFile } from '../utils/loanDocumentsStorage'
import { ATTACHMENT_ACCEPT_ATTR, SUPPORTED_TYPES_LABEL } from '../../../utils/fileFormats'

const EMPTY_FORM = () => ({
  loan_name: '',
  loan_type: 'home',
  lender_name: '',
  account_reference: '',
  start_date: today(),
  disbursement_date: today(),
  status: 'active',
  sanctioned_amount: '',
  disbursed_amount: '',
  current_principal: '',
  interest_rate: '8.5',
  interest_type: 'floating',
  interest_method: 'reducing_monthly',
  tenure_value: '20',
  tenure_unit: 'years',
  payment_frequency: 'monthly',
  emi_amount: '',
  emi_manual_override: false,
  emi_start_date: today(),
  due_day: '5',
  end_date: '',
  notes: '',
})

export default function LoanFormModal({ isOpen, editingLoan, saving, onClose, onSave }) {
  const [form, setForm] = useState(EMPTY_FORM)
  const [error, setError] = useState('')
  const [agreementFile, setAgreementFile] = useState(null)

  useEffect(() => {
    if (!isOpen) return
    setError('')
    setAgreementFile(null)
    if (editingLoan) {
      const months = Number(editingLoan.tenure_months || 12)
      const isCleanYears = months >= 12 && months % 12 === 0
      setForm({
        loan_name: editingLoan.loan_name || '',
        loan_type: editingLoan.loan_type || 'other',
        lender_name: editingLoan.lender_name || '',
        account_reference: editingLoan.account_reference || '',
        start_date: editingLoan.start_date || today(),
        disbursement_date: editingLoan.disbursement_date || editingLoan.start_date || today(),
        status: editingLoan.status || 'active',
        sanctioned_amount: String(editingLoan.sanctioned_amount ?? ''),
        disbursed_amount: String(editingLoan.disbursed_amount ?? ''),
        current_principal: String(editingLoan.current_principal ?? ''),
        interest_rate: String(editingLoan.interest_rate ?? '0'),
        interest_type: editingLoan.interest_type || 'fixed',
        interest_method: editingLoan.interest_method || 'reducing_monthly',
        tenure_value: String(isCleanYears ? months / 12 : months),
        tenure_unit: isCleanYears ? 'years' : 'months',
        payment_frequency: editingLoan.payment_frequency || 'monthly',
        emi_amount: String(editingLoan.emi_amount ?? ''),
        emi_manual_override: Boolean(editingLoan.emi_manual_override),
        emi_start_date: editingLoan.emi_start_date || today(),
        due_day: String(editingLoan.due_day ?? '5'),
        end_date: editingLoan.end_date || '',
        notes: editingLoan.notes || '',
      })
    } else {
      setForm(EMPTY_FORM())
    }
  }, [isOpen, editingLoan])

  const tenureMonths = useMemo(() => {
    const val = Number(form.tenure_value)
    if (!Number.isFinite(val) || val <= 0) return 0
    return Math.round(form.tenure_unit === 'years' ? val * 12 : val)
  }, [form.tenure_value, form.tenure_unit])

  const effectivePrincipalForEmi = useMemo(() => {
    const disb = Number(form.disbursed_amount)
    const sanc = Number(form.sanctioned_amount)
    if (Number.isFinite(disb) && disb > 0) return disb
    if (Number.isFinite(sanc) && sanc > 0) return sanc
    return 0
  }, [form.disbursed_amount, form.sanctioned_amount])

  const estimatedEmi = useMemo(() => {
    if (effectivePrincipalForEmi <= 0 || tenureMonths <= 0) return 0
    return calculateEmi(effectivePrincipalForEmi, Number(form.interest_rate || 0), tenureMonths, {
      interestMethod: form.interest_method,
      frequency: form.payment_frequency,
    })
  }, [effectivePrincipalForEmi, form.interest_rate, tenureMonths, form.interest_method, form.payment_frequency])

  if (!isOpen) return null

  const update = (key, val) => {
    setForm((prev) => ({ ...prev, [key]: val }))
    if (error) setError('')
  }

  const handleFileChange = (e) => {
    const f = e.target.files?.[0]
    if (!f) return
    const check = validateLoanDocumentFile(f)
    if (!check.valid) {
      setError(check.error)
      return
    }
    setAgreementFile(f)
    setError('')
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (saving) return

    const name = form.loan_name.trim()
    const lender = form.lender_name.trim()
    const sanctioned = roundMoney(form.sanctioned_amount)
    const disbursed = form.disbursed_amount === '' ? sanctioned : roundMoney(form.disbursed_amount)
    const currentPrincipal = editingLoan
      ? roundMoney(form.current_principal === '' ? disbursed : form.current_principal)
      : disbursed
    const rate = form.interest_method === 'zero_interest' ? 0 : roundMoney(form.interest_rate)
    const dueDay = parseInt(form.due_day, 10)
    const emiValue = form.emi_manual_override ? roundMoney(form.emi_amount) : estimatedEmi

    if (!name) return setError('Please enter a loan name.')
    if (!lender) return setError('Please enter the bank or financial institution name.')
    if (sanctioned <= 0) return setError('Sanctioned loan amount must be greater than ₹0.')
    if (disbursed <= 0) return setError('Disbursed amount must be greater than ₹0.')
    if (currentPrincipal < 0) return setError('Current principal cannot be negative.')
    if (rate < 0 || rate > 100) return setError('Interest rate must be between 0% and 100%.')
    if (tenureMonths < 1 || tenureMonths > 600) return setError('Tenure must be between 1 and 600 months.')
    if (!Number.isFinite(dueDay) || dueDay < 1 || dueDay > 31) return setError('EMI due day must be between 1 and 31.')
    if (emiValue < 0) return setError('EMI amount cannot be negative.')

    const computedEndDate =
      form.end_date || addPeriodToDueDate(form.emi_start_date, Math.max(0, tenureMonths - 1), dueDay, 'monthly')

    const payload = {
      loan_name: name,
      loan_type: form.loan_type,
      lender_name: lender,
      account_reference: form.account_reference.trim() || null,
      sanctioned_amount: sanctioned,
      disbursed_amount: disbursed,
      current_principal: currentPrincipal,
      interest_rate: rate,
      interest_type: form.interest_method === 'zero_interest' ? 'fixed' : form.interest_type,
      interest_method: form.interest_method,
      tenure_months: tenureMonths,
      payment_frequency: form.payment_frequency,
      emi_amount: emiValue,
      emi_manual_override: Boolean(form.emi_manual_override),
      start_date: form.start_date,
      disbursement_date: form.disbursement_date || null,
      emi_start_date: form.emi_start_date,
      due_day: dueDay,
      end_date: computedEndDate,
      status: form.status,
      notes: form.notes.trim() || null,
    }

    try {
      await onSave(payload, agreementFile)
    } catch (err) {
      setError(err?.message || 'Could not save loan record.')
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="loan-form-title"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-2xl sm:rounded-2xl w-full sm:max-w-2xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-slate-800 shrink-0">
          <div>
            <h2 id="loan-form-title" className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">
              {editingLoan ? 'Edit Loan Details' : 'Add New Loan'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Sanctioned and disbursed amounts are tracked independently alongside EMI schedules.
            </p>
          </div>
          <button type="button" onClick={onClose} disabled={saving} aria-label="Close modal" className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form id="loan-form" onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-5" noValidate>
          {error && (
            <div role="alert" data-testid="loan-form-error" className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* A. Basic Information */}
          <section className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800 pb-1.5">
              A. Basic Information
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="label">Loan Name *</label>
                <input
                  type="text"
                  data-testid="loan-form-name"
                  value={form.loan_name}
                  onChange={(e) => update('loan_name', e.target.value)}
                  placeholder="e.g. HDFC Home Loan — Flat 402"
                  className="input-field text-sm"
                  required
                />
              </div>
              <div>
                <label className="label">Loan Type *</label>
                <select
                  data-testid="loan-form-type"
                  value={form.loan_type}
                  onChange={(e) => update('loan_type', e.target.value)}
                  className="input-field text-sm"
                >
                  {LOAN_TYPES.map((t) => (
                    <option key={t.id} value={t.id}>{t.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label">Bank / Institution *</label>
                <input
                  type="text"
                  data-testid="loan-form-lender"
                  value={form.lender_name}
                  onChange={(e) => update('lender_name', e.target.value)}
                  placeholder="e.g. HDFC Bank, SBI, ICICI"
                  className="input-field text-sm"
                  required
                />
              </div>
              <div>
                <label className="label">Loan Account Reference</label>
                <input
                  type="text"
                  value={form.account_reference}
                  onChange={(e) => update('account_reference', e.target.value)}
                  placeholder="Optional reference number"
                  className="input-field text-sm"
                />
              </div>
              <div>
                <label className="label">Loan Start Date *</label>
                <input type="date" value={form.start_date} onChange={(e) => update('start_date', e.target.value)} className="input-field text-sm" required />
              </div>
              <div>
                <label className="label">Disbursement Date</label>
                <input type="date" value={form.disbursement_date} onChange={(e) => update('disbursement_date', e.target.value)} className="input-field text-sm" />
              </div>
              <div>
                <label className="label">Status</label>
                <select value={form.status} onChange={(e) => update('status', e.target.value)} className="input-field text-sm">
                  {LOAN_STATUSES.map((s) => (
                    <option key={s.id} value={s.id}>{s.label}</option>
                  ))}
                </select>
              </div>
            </div>
          </section>

          {/* B. Loan Financial Details */}
          <section className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800 pb-1.5">
              B. Financial Details
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="label">Sanctioned Amount (₹) *</label>
                <input
                  type="number"
                  step="0.01"
                  min="1"
                  data-testid="loan-form-sanctioned"
                  value={form.sanctioned_amount}
                  onChange={(e) => update('sanctioned_amount', e.target.value)}
                  placeholder="3000000"
                  className="input-field text-sm tabular-nums"
                  required
                />
              </div>
              <div>
                <label className="label">Actual Disbursed (₹) *</label>
                <input
                  type="number"
                  step="0.01"
                  min="1"
                  data-testid="loan-form-disbursed"
                  value={form.disbursed_amount}
                  onChange={(e) => update('disbursed_amount', e.target.value)}
                  placeholder={form.sanctioned_amount || 'Same as sanctioned'}
                  className="input-field text-sm tabular-nums"
                />
              </div>
              {editingLoan ? (
                <div>
                  <label className="label">Current Principal (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={form.current_principal}
                    onChange={(e) => update('current_principal', e.target.value)}
                    className="input-field text-sm tabular-nums"
                  />
                </div>
              ) : (
                <div>
                  <label className="label">Interest Rate (% p.a.) *</label>
                  <input
                    type="number"
                    step="0.001"
                    min="0"
                    max="100"
                    data-testid="loan-form-rate"
                    value={form.interest_method === 'zero_interest' ? '0' : form.interest_rate}
                    disabled={form.interest_method === 'zero_interest'}
                    onChange={(e) => update('interest_rate', e.target.value)}
                    className="input-field text-sm tabular-nums"
                    required
                  />
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {editingLoan && (
                <div>
                  <label className="label">Interest Rate (% p.a.)</label>
                  <input
                    type="number"
                    step="0.001"
                    min="0"
                    max="100"
                    value={form.interest_method === 'zero_interest' ? '0' : form.interest_rate}
                    disabled={form.interest_method === 'zero_interest'}
                    onChange={(e) => update('interest_rate', e.target.value)}
                    className="input-field text-sm tabular-nums"
                  />
                </div>
              )}
              <div>
                <label className="label">Rate Type</label>
                <select value={form.interest_type} onChange={(e) => update('interest_type', e.target.value)} className="input-field text-sm">
                  <option value="floating">Floating Rate</option>
                  <option value="fixed">Fixed Rate</option>
                </select>
              </div>
              <div>
                <label className="label">Calculation Method</label>
                <select value={form.interest_method} onChange={(e) => update('interest_method', e.target.value)} className="input-field text-sm">
                  {INTEREST_METHODS.map((m) => (
                    <option key={m.id} value={m.id}>{m.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label">Frequency</label>
                <select value={form.payment_frequency} onChange={(e) => update('payment_frequency', e.target.value)} className="input-field text-sm">
                  {PAYMENT_FREQUENCIES.map((f) => (
                    <option key={f.id} value={f.id}>{f.label}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="label">Tenure *</label>
                <input
                  type="number"
                  min="1"
                  max="600"
                  data-testid="loan-form-tenure"
                  value={form.tenure_value}
                  onChange={(e) => update('tenure_value', e.target.value)}
                  className="input-field text-sm tabular-nums"
                  required
                />
              </div>
              <div>
                <label className="label">Unit</label>
                <select
                  data-testid="loan-form-tenure-unit"
                  value={form.tenure_unit}
                  onChange={(e) => update('tenure_unit', e.target.value)}
                  className="input-field text-sm"
                >
                  <option value="years">Years</option>
                  <option value="months">Months</option>
                </select>
              </div>
              <div>
                <label className="label">EMI Start Date</label>
                <input type="date" value={form.emi_start_date} onChange={(e) => update('emi_start_date', e.target.value)} className="input-field text-sm" />
              </div>
              <div>
                <label className="label">EMI Due Day</label>
                <input type="number" min="1" max="31" value={form.due_day} onChange={(e) => update('due_day', e.target.value)} className="input-field text-sm tabular-nums" />
              </div>
            </div>

            {/* Estimated EMI + Manual Override */}
            <div className="p-3.5 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <Calculator className="w-4 h-4 text-indigo-600 dark:text-indigo-400 mt-0.5 shrink-0" />
                <div>
                  <p className="text-xs font-semibold text-indigo-900 dark:text-indigo-200">
                    Estimated Installment:{' '}
                    <span data-testid="loan-form-estimated-emi" className="tabular-nums font-bold">
                      {formatCurrency(estimatedEmi)}
                    </span>
                  </p>
                  <p className="text-[11px] text-indigo-700/80 dark:text-indigo-300/80">
                    Based on {formatCurrency(effectivePrincipalForEmi)} over {tenureMonths} month(s)
                  </p>
                </div>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-medium text-indigo-900 dark:text-indigo-200 cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={form.emi_manual_override}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      emi_manual_override: e.target.checked,
                      emi_amount: e.target.checked ? String(estimatedEmi || prev.emi_amount) : '',
                    }))
                  }
                  className="rounded border-indigo-300 text-indigo-600"
                />
                Override bank EMI
              </label>
            </div>

            {form.emi_manual_override && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="label">Actual Bank EMI (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={form.emi_amount}
                    onChange={(e) => update('emi_amount', e.target.value)}
                    className="input-field text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="label">Expected End Date (Optional)</label>
                  <input type="date" value={form.end_date} onChange={(e) => update('end_date', e.target.value)} className="input-field text-sm" />
                </div>
              </div>
            )}
          </section>

          {/* C. Additional Details */}
          <section className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800 pb-1.5">
              C. Additional Details &amp; Agreement
            </h3>
            <div>
              <label className="label">Notes</label>
              <textarea
                rows={2}
                value={form.notes}
                onChange={(e) => update('notes', e.target.value)}
                placeholder="Co-borrower details, collateral, reset clause, moratorium notes..."
                className="input-field text-sm"
              />
            </div>

            {!editingLoan && (
              <div>
                <label className="label">Upload Loan Agreement / Sanction Letter (Optional)</label>
                <label className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 hover:border-indigo-400 cursor-pointer text-xs">
                  <span className="flex items-center gap-2 text-slate-600 dark:text-slate-300 truncate">
                    {agreementFile ? <FileText className="w-4 h-4 text-indigo-600" /> : <UploadCloud className="w-4 h-4 text-slate-400" />}
                    {agreementFile ? agreementFile.name : SUPPORTED_TYPES_LABEL}
                  </span>
                  <input type="file" accept={ATTACHMENT_ACCEPT_ATTR} onChange={handleFileChange} className="hidden" />
                  <span className="text-indigo-600 dark:text-indigo-400 font-semibold shrink-0">Browse</span>
                </label>
              </div>
            )}
          </section>
        </form>

        <div className="px-5 py-3.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/90 flex items-center justify-end gap-2.5 shrink-0">
          <button type="button" onClick={onClose} disabled={saving} className="btn-secondary text-sm px-4 py-2 cursor-pointer">
            Cancel
          </button>
          <button type="submit" form="loan-form" disabled={saving} data-testid="loan-form-submit-btn" className="btn-primary text-sm px-5 py-2 cursor-pointer">
            {saving ? 'Saving...' : editingLoan ? 'Save Loan Changes' : 'Create Loan & Schedule'}
          </button>
        </div>
      </div>
    </div>
  )
}
