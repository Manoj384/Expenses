import Modal from '../../../components/Modal'

export default function SipEditPaymentModal({
  editPayTarget,
  onClose,
  editPayForm,
  setEditPayForm,
  editPayErr,
  editPaySaving,
  standardPaymentMethods,
  onSubmit,
}) {
  return (
    <Modal isOpen={!!editPayTarget} onClose={onClose} title="Edit Payment Record">
      {editPayTarget && (
        <form onSubmit={onSubmit} className="space-y-4">
          {editPayErr && (
            <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl">
              {editPayErr}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">Amount (₹)</label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 font-bold text-sm">₹</span>
              <input
                type="number"
                min="1"
                step="0.01"
                required
                className="w-full pl-8 pr-4 py-2 bg-white border border-gray-200 rounded-xl text-sm font-bold text-gray-900 focus:ring-2 focus:ring-blue-500"
                value={editPayForm.amount}
                onChange={(e) => setEditPayForm((p) => ({ ...p, amount: e.target.value }))}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">Payment Type</label>
              <select
                className="w-full px-3 py-2 bg-white border border-gray-200 rounded-xl text-xs font-medium text-gray-800"
                value={editPayForm.payment_type}
                onChange={(e) => setEditPayForm((p) => ({ ...p, payment_type: e.target.value }))}
              >
                <option value="installment">SIP Installment</option>
                <option value="top_up">One-Time Top-Up</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">Payment Method</label>
              <select
                className="w-full px-3 py-2 bg-white border border-gray-200 rounded-xl text-xs font-medium text-gray-800"
                value={editPayForm.payment_method}
                onChange={(e) => setEditPayForm((p) => ({ ...p, payment_method: e.target.value }))}
              >
                {standardPaymentMethods.map((pm) => (
                  <option key={pm.id} value={pm.id}>{pm.name}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">Date</label>
              <input
                type="date"
                required
                className="w-full px-3 py-2 bg-white border border-gray-200 rounded-xl text-xs font-medium text-gray-800"
                value={editPayForm.date}
                onChange={(e) => setEditPayForm((p) => ({ ...p, date: e.target.value }))}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">Time</label>
              <input
                type="time"
                required
                className="w-full px-3 py-2 bg-white border border-gray-200 rounded-xl text-xs font-medium text-gray-800 font-mono"
                value={editPayForm.time}
                onChange={(e) => setEditPayForm((p) => ({ ...p, time: e.target.value }))}
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">Notes (Optional)</label>
            <input
              type="text"
              placeholder="e.g. Cleared through auto-debit"
              className="w-full px-3 py-2 bg-white border border-gray-200 rounded-xl text-xs font-medium text-gray-800"
              value={editPayForm.notes}
              onChange={(e) => setEditPayForm((p) => ({ ...p, notes: e.target.value }))}
            />
          </div>

          <div className="flex gap-3 pt-2">
            <button type="submit" disabled={editPaySaving} className="btn-primary flex-1 text-xs">
              {editPaySaving ? 'Saving Changes...' : 'Save Changes'}
            </button>
            <button type="button" onClick={onClose} className="btn-secondary text-xs">
              Cancel
            </button>
          </div>
        </form>
      )}
    </Modal>
  )
}
