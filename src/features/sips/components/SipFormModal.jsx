import Modal from '../../../components/Modal'
import { MAX_FINANCE_AMOUNT } from '../../../utils/formSchemas'
import { today } from '../../../utils/dateUtils'

export default function SipFormModal({
  isOpen,
  onClose,
  editTarget,
  form,
  setForm,
  formErr,
  saving,
  displayMutualFunds,
  frequencies,
  allowPastStart,
  setAllowPastStart,
  onChange,
  onSubmit,
}) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={editTarget ? 'Edit SIP Investment' : 'Schedule Recurring SIP'}
    >
      <form onSubmit={onSubmit} className="space-y-4">
        {formErr && (
          <div className="bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3 rounded-lg">
            {formErr}
          </div>
        )}

        {displayMutualFunds.length > 0 && (
          <div>
            <label className="label text-xs">Link to Mutual Fund Scheme (Optional)</label>
            <select
              name="fund_id"
              className="input-field text-xs py-2 bg-blue-50/50 border-blue-200 text-blue-950 font-medium"
              value={form.fund_id}
              onChange={onChange}
            >
              <option value="">— Select Mutual Fund Scheme (Auto-Link) —</option>
              {Array.from(new Map(displayMutualFunds.map((m) => [m.scheme_name, m])).values()).map((mf, idx) => (
                <option key={mf.id || `${mf.scheme_name}-${idx}`} value={mf.id || mf.scheme_name}>
                  {mf.scheme_name} (NAV: ₹{parseFloat(mf.current_nav || mf.avg_nav || 0).toFixed(1)})
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <label className="label text-xs">SIP / Scheme Name</label>
          <input
            name="name"
            type="text"
            className="input-field text-sm font-medium"
            value={form.name}
            onChange={onChange}
            placeholder="e.g. Motilal Oswal Midcap Fund"
            required
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label text-xs">Installment Amount (₹)</label>
            <input
              name="amount"
              type="number"
              min="0.01"
              max={MAX_FINANCE_AMOUNT}
              step="0.01"
              className="input-field text-sm font-bold text-gray-900 dark:text-white"
              value={form.amount}
              onChange={onChange}
              placeholder="1000.00"
              required
            />
          </div>
          <div>
            <label className="label text-xs">Frequency</label>
            <select name="frequency" className="input-field text-sm" value={form.frequency} onChange={onChange}>
              {frequencies.map((f) => (
                <option key={f} value={f}>{f.charAt(0).toUpperCase() + f.slice(1)}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label text-xs">Start Date</label>
            <input
              name="start_date"
              type="date"
              className="input-field text-xs"
              value={form.start_date}
              onChange={onChange}
              required
            />
          </div>
          {editTarget && (
            <div>
              <label className="label text-xs">Next Due Date</label>
              <input
                name="next_due_date"
                type="date"
                className="input-field text-xs"
                value={form.next_due_date || ''}
                onChange={onChange}
              />
            </div>
          )}
        </div>

        {!editTarget && form.start_date && form.start_date < today() && (
          <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-[11px] text-amber-800 dark:text-amber-200 space-y-1.5">
            <p className="font-semibold">This start date is in the past ({form.start_date}).</p>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={allowPastStart}
                onChange={(e) => setAllowPastStart(e.target.checked)}
                className="h-3.5 w-3.5 rounded text-amber-600"
              />
              <span>Backfill historical SIP started before today</span>
            </label>
          </div>
        )}

        {editTarget && (
          <div className="flex items-center gap-3 pt-1">
            <input
              id="sip-active"
              type="checkbox"
              className="h-4 w-4 text-blue-600 rounded"
              checked={form.active !== undefined ? form.active : true}
              onChange={(e) => setForm((p) => ({ ...p, active: e.target.checked }))}
            />
            <label htmlFor="sip-active" className="text-xs font-semibold text-gray-800 dark:text-slate-200">
              Active Running SIP
            </label>
          </div>
        )}

        <div className="flex gap-3 pt-2">
          <button type="submit" className="btn-primary flex-1" disabled={saving}>
            {saving ? 'Saving...' : editTarget ? 'Update SIP' : 'Schedule SIP'}
          </button>
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
        </div>
      </form>
    </Modal>
  )
}
