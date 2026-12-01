import { AlertCircle } from 'lucide-react'
import Modal from '../../../components/Modal'
import { formatCurrencyShort } from '../../../utils/formatCurrency'
import { DEBT_TYPES } from '../utils/debtHelpers'

export default function DebtFormModal({
  isOpen,
  onClose,
  editTarget,
  form,
  setForm,
  formErr,
  saving,
  onChange,
  onSubmit,
}) {
  if (!isOpen) return null

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={editTarget ? 'Edit Borrowing / Debt Record' : 'Record New Borrowing / Loan'}
    >
      <form onSubmit={onSubmit} className="space-y-5 text-gray-800 dark:text-slate-100">
        {formErr && (
          <div className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 p-3 rounded-xl flex items-center gap-2 text-xs font-medium">
            <AlertCircle className="h-4 w-4 flex-shrink-0" />
            <span>{formErr}</span>
          </div>
        )}

        <div>
          <label className="text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-slate-400 block mb-2">
            Select Record Category
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {DEBT_TYPES.map((t) => {
              const Icon = t.icon
              const isSelected = form.debt_type === t.id
              return (
                <button
                  type="button"
                  key={t.id}
                  onClick={() => setForm((prev) => ({ ...prev, debt_type: t.id }))}
                  className={`p-3 rounded-2xl border-2 text-left flex items-start gap-3 transition-all ${
                    isSelected
                      ? `${t.color} ring-2 ring-blue-500/20 shadow-xs font-semibold`
                      : 'border-gray-200 dark:border-slate-800 hover:bg-gray-50 dark:hover:bg-slate-800 text-gray-600 dark:text-slate-300'
                  }`}
                >
                  <div className="p-2 rounded-xl bg-white/80 dark:bg-slate-900/80 shadow-xs mt-0.5">
                    <Icon className="h-4 w-4" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold">{t.label}</h4>
                    <p className="text-[10px] text-gray-500 dark:text-slate-400 leading-tight mt-0.5">
                      {t.desc}
                    </p>
                  </div>
                </button>
              )
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="text-xs font-bold text-gray-700 dark:text-slate-200 block mb-1">
              Title / Record Name <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              name="name"
              placeholder={
                form.debt_type === 'personal'
                  ? 'e.g. Borrowed for Emergency'
                  : form.debt_type === 'lent'
                  ? 'e.g. Road Trip Advance'
                  : form.debt_type === 'card'
                  ? 'e.g. iPhone 16 Credit Card EMI'
                  : 'e.g. HDFC Home Loan'
              }
              value={form.name}
              onChange={onChange}
              className="input-field text-sm font-medium py-2.5"
              required
            />
          </div>

          <div>
            <label className="text-xs font-bold text-gray-700 dark:text-slate-200 block mb-1">
              Person / Counterparty (Optional)
            </label>
            <input
              type="text"
              name="person_name"
              placeholder="e.g. Rahul Sharma, Dad, Landlord"
              value={form.person_name}
              onChange={onChange}
              className="input-field text-sm font-medium py-2.5"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-gray-50 dark:bg-slate-800/60 p-4 rounded-2xl border border-gray-100 dark:border-slate-800">
          <div>
            <div className="flex justify-between items-center mb-1">
              <label className="text-xs font-bold text-gray-700 dark:text-slate-200">
                Original Principal (₹) <span className="text-rose-500">*</span>
              </label>
              {form.principal && !isNaN(form.principal) && Number(form.principal) > 0 && (
                <span className="text-[10px] font-bold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950 px-2 py-0.5 rounded">
                  {formatCurrencyShort(form.principal)}
                </span>
              )}
            </div>
            <input
              type="number"
              name="principal"
              step="any"
              placeholder="e.g. 50000"
              value={form.principal}
              onChange={onChange}
              className="input-field text-base font-bold py-2"
              required
            />
          </div>

          <div>
            <div className="flex justify-between items-center mb-1">
              <label className="text-xs font-bold text-gray-700 dark:text-slate-200">
                Current Outstanding (₹) <span className="text-rose-500">*</span>
              </label>
              {form.outstanding && !isNaN(form.outstanding) && Number(form.outstanding) >= 0 && (
                <span className="text-[10px] font-bold text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950 px-2 py-0.5 rounded">
                  {formatCurrencyShort(form.outstanding)}
                </span>
              )}
            </div>
            <input
              type="number"
              name="outstanding"
              step="any"
              placeholder="e.g. 50000"
              value={form.outstanding}
              onChange={onChange}
              className="input-field text-base font-bold py-2"
              required
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="text-xs font-bold text-gray-700 dark:text-slate-200 block mb-1">
              Monthly EMI (₹) <span className="text-gray-400 font-normal">(Optional)</span>
            </label>
            <input
              type="number"
              name="emi"
              step="any"
              placeholder="0"
              value={form.emi}
              onChange={onChange}
              className="input-field text-sm py-2"
            />
          </div>

          <div>
            <label className="text-xs font-bold text-gray-700 dark:text-slate-200 block mb-1">
              {form.debt_type === 'card' || form.debt_type === 'bank'
                ? 'Due Day of Month (1-31)'
                : 'Target Return Date (Optional)'}
            </label>
            {form.debt_type === 'card' || form.debt_type === 'bank' ? (
              <select
                name="due_day"
                value={form.due_day}
                onChange={onChange}
                className="input-field text-sm py-2"
              >
                <option value="">— Select Due Day —</option>
                {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                  <option key={d} value={d}>
                    {d}th of every month
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="date"
                name="target_date"
                value={form.target_date}
                onChange={onChange}
                className="input-field text-sm py-2"
              />
            )}
          </div>
        </div>

        <div>
          <label className="text-xs font-bold text-gray-700 dark:text-slate-200 block mb-1">
            Notes, Agreement Remarks &amp; Terms
          </label>
          <textarea
            name="notes"
            rows={3}
            placeholder="e.g. 0% interest, promised to repay by next bonus, or reference invoice ID..."
            value={form.notes}
            onChange={onChange}
            className="input-field text-sm py-2.5 resize-none leading-relaxed"
          />
        </div>

        <div className="flex items-center justify-end gap-3 pt-3 border-t border-gray-100 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="btn-secondary text-sm py-2.5 px-5"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="btn-primary text-sm py-2.5 px-6 font-bold shadow-md shadow-blue-600/20"
          >
            {saving ? 'Saving...' : editTarget ? 'Update Record' : 'Save Borrowing / Debt'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
