import { Calendar, CheckCircle2, Clock, Pencil, Trash2, Zap } from 'lucide-react'
import Modal from '../../../components/Modal'
import EmptyState from '../../../components/EmptyState'
import { SkeletonTable } from '../../../components/SkeletonLoader'
import { formatCurrency } from '../../../utils/formatCurrency'
import { formatDateTime } from '../../../utils/dateUtils'

export default function SipPaymentHistoryModal({
  historyTarget,
  onClose,
  history,
  histLoading,
  onEditPayment,
  onDeletePayment,
}) {
  return (
    <Modal
      isOpen={!!historyTarget}
      onClose={onClose}
      title={`Payment History — ${historyTarget?.name || 'SIP'}`}
    >
      {histLoading ? (
        <SkeletonTable rows={4} />
      ) : history.length === 0 ? (
        <EmptyState
          title="No payments recorded"
          description="Payments made via 'Mark Paid' or 'One-Time Top-Up' will appear here with timestamps."
        />
      ) : (
        <div className="space-y-2.5 max-h-[60vh] overflow-y-auto pr-1">
          {history.map((p, idx) => {
            const isTopUp = p.payment_type === 'top_up' || p.notes?.toLowerCase().includes('top-up')
            return (
              <div
                key={p.id || idx}
                className="p-3 bg-white border border-gray-100 rounded-xl shadow-2xs hover:border-gray-200 transition-all flex items-center justify-between gap-3"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <div
                    className={`p-2 rounded-xl shrink-0 mt-0.5 ${
                      isTopUp
                        ? 'bg-purple-50 text-purple-600 border border-purple-100'
                        : 'bg-emerald-50 text-emerald-600 border border-emerald-100'
                    }`}
                  >
                    {isTopUp ? <Zap className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full inline-flex items-center gap-1 ${
                          isTopUp ? 'bg-purple-100 text-purple-800' : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {isTopUp ? <Zap className="h-3 w-3" /> : <Calendar className="h-3 w-3" />}
                        {isTopUp ? 'One-Time Top-Up' : 'SIP Installment'}
                      </span>
                      {p.payment_method && (
                        <span className="text-[10px] text-gray-500 font-medium uppercase tracking-wider">
                          • {p.payment_method}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 mt-1 text-xs text-gray-600">
                      <Clock className="h-3 w-3 text-gray-400" />
                      <span className="font-semibold text-gray-800">
                        {p.paid_on ? formatDateTime(p.paid_on) : 'Today'}
                      </span>
                    </div>

                    {p.notes && (
                      <p className="text-[11px] text-gray-500 mt-0.5 truncate italic">&ldquo;{p.notes}&rdquo;</p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <p className="font-bold text-gray-900 text-sm">{formatCurrency(p.amount)}</p>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => onEditPayment(p)}
                      className="p-1.5 rounded-lg hover:bg-blue-50 text-gray-400 hover:text-blue-600 transition-colors"
                      title="Edit payment"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => onDeletePayment(p)}
                      className="p-1.5 rounded-lg hover:bg-rose-50 text-gray-400 hover:text-rose-600 transition-colors"
                      title="Delete payment"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </Modal>
  )
}
