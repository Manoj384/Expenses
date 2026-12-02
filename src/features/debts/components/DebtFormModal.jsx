import { X, AlertCircle, Building2, User, Calendar, Percent, IndianRupee } from 'lucide-react'
import { DEBT_TYPES, getDebtTypeMeta, validateDebtForm } from '../utils/debtHelpers'
import { useState, useEffect } from 'react'

export default function DebtFormModal({
  isOpen,
  editingDebt,
  form,
  setForm,
  saving,
  onClose,
  onSubmit,
}) {
  const [fieldErrors, setFieldErrors] = useState({})
  const [formError, setFormError] = useState('')

  useEffect(() => {
    if (isOpen) {
      setFieldErrors({})
      setFormError('')
    }
  }, [isOpen, editingDebt])

  if (!isOpen) return null

  const typeMeta = getDebtTypeMeta(form.debt_type)
  const isLent = typeMeta.isLent

  const updateField = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }))
    if (fieldErrors[key]) {
      setFieldErrors((prev) => {
        const next = { ...prev }
        delete next[key]
        return next
      })
    }
    if (formError) setFormError('')
  }

  const handleLocalSubmit = (e) => {
    e.preventDefault()
    if (saving) return

    const validation = validateDebtForm(form, Boolean(editingDebt))
    if (!validation.valid) {
      setFieldErrors(validation.fieldErrors || {})
      setFormError(validation.firstError || 'Please fix the highlighted fields.')
      return
    }

    setFieldErrors({})
    setFormError('')
    onSubmit(e)
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="debt-form-modal-title"
    >
      <div className="bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-t-2xl sm:rounded-2xl w-full sm:max-w-xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Sticky Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100 dark:border-slate-800 shrink-0">
          <div>
            <h2
              id="debt-form-modal-title"
              className="text-base sm:text-lg font-bold text-gray-900 dark:text-slate-100"
            >
              {editingDebt ? 'Edit Debt Record' : 'Add Debt or Loan'}
            </h2>
            <p className="text-xs text-gray-500 dark:text-slate-400 mt-0.5">
              {editingDebt
                ? 'Update details, rate, or schedule without altering past repayments.'
                : 'Enter exact principal, balance, and schedule details.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => !saving && onClose()}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Form Body */}
        <form id="debt-record-form" onSubmit={handleLocalSubmit} noValidate className="flex-1 overflow-y-auto p-5 space-y-5">
          {formError && (
            <div
              role="alert"
              data-testid="debt-form-error"
              className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 dark:bg-rose-900/30 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          {/* SECTION A: DEBT INFO */}
          <section className="space-y-3.5">
            <div className="flex items-center justify-between border-b border-gray-100 dark:border-slate-800 pb-1.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-slate-400">
                1. Debt Information
              </h3>
            </div>

            {/* Category selector */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 dark:text-slate-300 mb-1.5">
                Category
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {DEBT_TYPES.map((cat) => {
                  const selected = form.debt_type === cat.id
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      data-testid={`debt-type-btn-${cat.id}`}
                      onClick={() => updateField('debt_type', cat.id)}
                      className={`px-2.5 py-2 rounded-xl border text-xs font-semibold text-center transition-colors cursor-pointer ${
                        selected
                          ? cat.id === 'lent'
                            ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                            : 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                          : 'bg-gray-50 dark:bg-slate-800 border-gray-200 dark:border-slate-700 text-gray-700 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-slate-700'
                      }`}
                    >
                      {cat.label}
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-gray-700 dark:text-slate-300 mb-1">
                  Title / Account Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => updateField('name', e.target.value)}
                  data-testid="debt-form-name"
                  placeholder={isLent ? 'e.g. Trip Advance — Rahul' : 'e.g. HDFC Personal Loan'}
                  maxLength={120}
                  className={`w-full px-3.5 py-2 text-sm rounded-xl border bg-white dark:bg-slate-800 text-gray-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                    fieldErrors.name
                      ? 'border-rose-400 dark:border-rose-600'
                      : 'border-gray-200 dark:border-slate-700'
                  }`}
                />
                {fieldErrors.name && (
                  <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1">{fieldErrors.name}</p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 dark:text-slate-300 mb-1">
                  {isLent ? 'Borrower Name' : 'Lender / Counterparty'}
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={form.person_name}
                    onChange={(e) => updateField('person_name', e.target.value)}
                    data-testid="debt-form-person"
                    placeholder={isLent ? 'e.g. Rahul Verma' : 'e.g. Friend / Bank Officer'}
                    maxLength={100}
                    className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-gray-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-gray-700 dark:text-slate-300 mb-1">
                  Financial Institution (Optional)
                </label>
                <div className="relative">
                  <Building2 className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={form.institution}
                    onChange={(e) => updateField('institution', e.target.value)}
                    data-testid="debt-form-institution"
                    placeholder="e.g. HDFC Bank, SBI Card, Bajaj Finserv"
                    maxLength={100}
                    className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-gray-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 dark:text-slate-300 mb-1">
                  Notes / Reference (Optional)
                </label>
                <input
                  type="text"
                  value={form.notes}
                  onChange={(e) => updateField('notes', e.target.value)}
                  data-testid="debt-form-notes"
                  placeholder="Account ref, terms, or context"
                  maxLength={200}
                  className="w-full px-3.5 py-2 text-sm rounded-xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-gray-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>
          </section>

          {/* SECTION B: FINANCIAL DETAILS */}
          <section className="space-y-3.5">
            <div className="flex items-center justify-between border-b border-gray-100 dark:border-slate-800 pb-1.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-slate-400">
                2. Financial Details
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-gray-700 dark:text-slate-300 mb-1">
                  {isLent ? 'Total Lent (₹)' : 'Principal Amount (₹)'} <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <IndianRupee className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={form.principal}
                    onChange={(e) => updateField('principal', e.target.value)}
                    data-testid="debt-form-principal"
                    placeholder="50000"
                    className={`w-full pl-8 pr-3 py-2 text-sm tabular-nums rounded-xl border bg-white dark:bg-slate-800 text-gray-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                      fieldErrors.principal
                        ? 'border-rose-400 dark:border-rose-600'
                        : 'border-gray-200 dark:border-slate-700'
                    }`}
                  />
                </div>
                {fieldErrors.principal && (
                  <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1">{fieldErrors.principal}</p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 dark:text-slate-300 mb-1">
                  {isLent ? 'Remaining to Collect (₹)' : 'Current Outstanding (₹)'}
                </label>
                <div className="relative">
                  <IndianRupee className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={form.outstanding}
                    onChange={(e) => updateField('outstanding', e.target.value)}
                    data-testid="debt-form-outstanding"
                    placeholder={!editingDebt && form.principal ? String(form.principal) : 'Same as principal'}
                    className={`w-full pl-8 pr-3 py-2 text-sm tabular-nums rounded-xl border bg-white dark:bg-slate-800 text-gray-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                      fieldErrors.outstanding
                        ? 'border-rose-400 dark:border-rose-600'
                        : 'border-gray-200 dark:border-slate-700'
                    }`}
                  />
                </div>
                {fieldErrors.outstanding ? (
                  <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1">{fieldErrors.outstanding}</p>
                ) : (
                  <p className="text-[11px] text-gray-400 dark:text-slate-500 mt-1">
                    Leave blank to match principal
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 dark:text-slate-300 mb-1">
                  Interest Rate (% p.a.)
                </label>
                <div className="relative">
                  <Percent className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max="100"
                    value={form.interest_rate}
                    onChange={(e) => updateField('interest_rate', e.target.value)}
                    data-testid="debt-form-interest-rate"
                    placeholder={isLent ? '0' : 'e.g. 11.5'}
                    className={`w-full pl-8 pr-3 py-2 text-sm tabular-nums rounded-xl border bg-white dark:bg-slate-800 text-gray-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                      fieldErrors.interest_rate
                        ? 'border-rose-400 dark:border-rose-600'
                        : 'border-gray-200 dark:border-slate-700'
                    }`}
                  />
                </div>
                {fieldErrors.interest_rate && (
                  <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1">{fieldErrors.interest_rate}</p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-gray-700 dark:text-slate-300 mb-1">
                  Start Date (Optional)
                </label>
                <div className="relative">
                  <Calendar className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="date"
                    value={form.start_date || ''}
                    onChange={(e) => updateField('start_date', e.target.value)}
                    data-testid="debt-form-start-date"
                    className={`w-full pl-9 pr-3 py-2 text-sm rounded-xl border bg-white dark:bg-slate-800 text-gray-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                      fieldErrors.start_date
                        ? 'border-rose-400 dark:border-rose-600'
                        : 'border-gray-200 dark:border-slate-700'
                    }`}
                  />
                </div>
                {fieldErrors.start_date && (
                  <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1">{fieldErrors.start_date}</p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 dark:text-slate-300 mb-1">
                  {isLent ? 'Expected Collection Date' : 'Target Payoff Date'}
                </label>
                <div className="relative">
                  <Calendar className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="date"
                    value={form.target_date || ''}
                    onChange={(e) => updateField('target_date', e.target.value)}
                    data-testid="debt-form-target-date"
                    className={`w-full pl-9 pr-3 py-2 text-sm rounded-xl border bg-white dark:bg-slate-800 text-gray-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                      fieldErrors.target_date
                        ? 'border-rose-400 dark:border-rose-600'
                        : 'border-gray-200 dark:border-slate-700'
                    }`}
                  />
                </div>
                {fieldErrors.target_date && (
                  <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1">{fieldErrors.target_date}</p>
                )}
              </div>
            </div>
          </section>

          {/* SECTION C: PAYMENT SCHEDULE */}
          <section className="space-y-3">
            <div className="flex items-center justify-between border-b border-gray-100 dark:border-slate-800 pb-1.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-slate-400">
                3. {isLent ? 'Collection Terms' : 'Payment Schedule'}
              </h3>
            </div>

            {isLent ? (
              <div className="p-3.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800/60 text-xs text-emerald-800 dark:text-emerald-300">
                Money lent records track amounts to collect without fixed monthly EMI obligations. Use Expected Collection Date above to track due reminders.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 dark:text-slate-300 mb-1">
                    Monthly EMI (₹)
                  </label>
                  <div className="relative">
                    <IndianRupee className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={form.emi}
                      onChange={(e) => updateField('emi', e.target.value)}
                      data-testid="debt-form-emi"
                      placeholder="0 if flexible"
                      className={`w-full pl-8 pr-3 py-2 text-sm tabular-nums rounded-xl border bg-white dark:bg-slate-800 text-gray-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                        fieldErrors.emi
                          ? 'border-rose-400 dark:border-rose-600'
                          : 'border-gray-200 dark:border-slate-700'
                      }`}
                    />
                  </div>
                  {fieldErrors.emi && (
                    <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1">{fieldErrors.emi}</p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 dark:text-slate-300 mb-1">
                    Monthly Due Day (1–31)
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="31"
                    step="1"
                    value={form.due_day}
                    onChange={(e) => updateField('due_day', e.target.value)}
                    data-testid="debt-form-due-day"
                    placeholder="e.g. 5 for 5th of month"
                    className={`w-full px-3.5 py-2 text-sm tabular-nums rounded-xl border bg-white dark:bg-slate-800 text-gray-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                      fieldErrors.due_day
                        ? 'border-rose-400 dark:border-rose-600'
                        : 'border-gray-200 dark:border-slate-700'
                    }`}
                  />
                  {fieldErrors.due_day && (
                    <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1">{fieldErrors.due_day}</p>
                  )}
                </div>
              </div>
            )}
          </section>
        </form>

        {/* Sticky Footer Actions */}
        <div className="px-5 py-3.5 border-t border-gray-100 dark:border-slate-800 bg-gray-50/80 dark:bg-slate-900/90 flex items-center justify-end gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="px-4 py-2 rounded-xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-medium text-gray-700 dark:text-slate-200 hover:bg-gray-50 dark:hover:bg-slate-700 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="debt-record-form"
            disabled={saving}
            data-testid="debt-form-submit-btn"
            className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold shadow-sm transition-colors cursor-pointer disabled:opacity-50"
          >
            {saving ? 'Saving...' : editingDebt ? 'Save Changes' : 'Add Record'}
          </button>
        </div>
      </div>
    </div>
  )
}
