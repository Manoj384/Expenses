import { formatCurrency } from '../../../utils/formatCurrency'
import { formatDate } from '../../../utils/dateUtils'
import {
  Trash2,
  Pencil,
  Activity,
  Search,
} from 'lucide-react'

export default function SplitwiseActivityAndAllTab({ state }) {
  const {
    activities,
    currentView,
    searchQuery,
    setSearchQuery,
    setPreviewReceiptUrl,
    setDeleteExpenseTarget,
    openEditExpenseModal,
    filteredAllExpenses
  } = state

  return (
    <>
          {currentView === 'recent_activity' && (
            <div className="card space-y-4">
              <div className="flex items-center justify-between pb-2 border-b border-gray-100 dark:border-slate-800">
                <h3 className="font-bold text-gray-900 dark:text-white text-sm">Recent Activity Log</h3>
                <span className="text-xs text-gray-400">Chronological feed</span>
              </div>

              {activities.length === 0 ? (
                <p className="text-xs text-gray-400 py-8 text-center">No activity recorded yet.</p>
              ) : (
                <div className="divide-y divide-gray-100 dark:divide-slate-800">
                  {activities.map(act => (
                    <div key={act.id} className="py-3 flex items-start gap-3 text-xs">
                      <div className="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-950 text-emerald-600 shrink-0 mt-0.5">
                        <Activity className="h-4 w-4" />
                      </div>
                      <div className="flex-1">
                        <p className="text-gray-800 dark:text-slate-200 font-semibold">{act.text}</p>
                        <p className="text-[11px] text-gray-400 mt-0.5">{formatDate(act.date)} at {act.time}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ======================================================== */}
          {/* VIEW 5: ALL EXPENSES VIEW                                */}
          {/* ======================================================== */}
          {currentView === 'all_expenses' && (
            <div className="card space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-gray-100 dark:border-slate-800">
                <h3 className="font-bold text-gray-900 dark:text-white text-sm">
                  All Expenses Ledger ({filteredAllExpenses.length})
                </h3>

                <div className="relative w-full sm:w-64">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400" />
                  <input
                    type="text"
                    placeholder="Search expenses..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="input-field text-xs pl-8 py-1.5 w-full"
                  />
                </div>
              </div>

              {filteredAllExpenses.length === 0 ? (
                <p className="text-xs text-gray-400 py-8 text-center">No matching expenses found.</p>
              ) : (
                <div className="divide-y divide-gray-100 dark:divide-slate-800">
                  {filteredAllExpenses.map(exp => (
                    <div key={exp.id} className="py-2.5 flex items-center justify-between text-xs">
                      <div>
                        <strong className="text-gray-900 dark:text-white block">{exp.title}</strong>
                        <span className="text-[11px] text-gray-400">{exp.groupIcon} {exp.groupName} • {formatDate(exp.date)}</span>
                      </div>
                      <div className="flex items-center gap-3">
                        <div className="text-right">
                          <strong className="text-gray-900 dark:text-white font-extrabold block">{formatCurrency(exp.amount)}</strong>
                          {exp.receipt_url && (
                            <button
                              onClick={() => setPreviewReceiptUrl(exp.receipt_url)}
                              className="text-[10px] text-blue-600 font-bold hover:underline"
                            >
                              View Bill
                            </button>
                          )}
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => openEditExpenseModal(exp)}
                            className="p-1.5 rounded-lg text-gray-400 hover:text-emerald-600 hover:bg-gray-100 dark:hover:bg-slate-800 transition-colors"
                            title="Edit Expense"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            onClick={() => setDeleteExpenseTarget(exp)}
                            className="p-1.5 rounded-lg text-gray-400 hover:text-rose-600 hover:bg-gray-100 dark:hover:bg-slate-800 transition-colors"
                            title="Delete Expense"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
    </>
  )
}
