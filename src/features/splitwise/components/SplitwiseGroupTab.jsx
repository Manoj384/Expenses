import { formatCurrency } from '../../../utils/formatCurrency'
import { getExpenseCategoryVisuals, groupExpensesByMonth } from '../../../utils/splitwiseVisuals'
import {
  Users,
  Plus,
  Trash2,
  Pencil,
  Send,
  CheckCircle2,
  Receipt,
  Share2,
  ChevronDown,
  UserPlus,
  Paperclip,
  Activity,
  History,
  FileText,
  MessageSquare,
} from 'lucide-react'

export default function SplitwiseGroupTab({ state }) {
  const {
    friends,
    activities,
    expandedExpenseId,
    setExpandedExpenseId,
    setShowGroupModal,
    setShowAddMemberModal,
    setShowPrintableSummaryModal,
    setEditingGroupMember,
    setShowEditGroupMemberModal,
    setPreviewReceiptUrl,
    setEditGroupTarget,
    setDeleteGroupTarget,
    setDeleteExpenseTarget,
    setGroupForm,
    activeGroup,
    activeGroupBalanceDetails,
    getWhatsAppLink,
    handleOpenShareTrip,
    openNewExpenseModal,
    openEditExpenseModal,
    quickSettle
  } = state

  return (
            <div className="space-y-6">
              {/* Group Overview Banner */}
              <div className="card p-4 bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white border-none shadow-md">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <span className="text-xs text-blue-300 font-bold uppercase tracking-wider flex items-center gap-1">
                      <Users className="h-3.5 w-3.5" /> Group Overview
                    </span>
                    <h3 className="text-2xl font-black">{activeGroup.name}</h3>
                    <p className="text-xs text-blue-200/80">
                      Total spent: <strong>{formatCurrency(activeGroupBalanceDetails.totalSpend)}</strong> across {activeGroup.expenses?.length || 0} expenses
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => handleOpenShareTrip(activeGroup)}
                      className="px-3 py-2 bg-purple-500/30 hover:bg-purple-500/50 text-purple-200 border border-purple-400/30 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all shadow-xs"
                      title="Share trip with friends"
                    >
                      <Share2 className="h-4 w-4" />
                      <span>Share</span>
                    </button>
                    <button
                      onClick={() => {
                        setEditGroupTarget(activeGroup)
                        setGroupForm({ name: activeGroup.name, description: activeGroup.description || '', icon: activeGroup.icon || '👥' })
                        setShowGroupModal(true)
                      }}
                      className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold"
                      title="Edit group"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => setDeleteGroupTarget(activeGroup)}
                      className="p-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 text-xs font-bold"
                      title="Delete group"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {activeGroup.budget > 0 && (
                  <div className="mt-3 pt-3 border-t border-white/10 space-y-1.5">
                    <div className="flex items-center justify-between text-xs text-blue-200">
                      <span>Trip Budget: {formatCurrency(activeGroup.budget)}</span>
                      <span className="font-bold">
                        {formatCurrency(activeGroupBalanceDetails.totalSpend)} ({Math.min(100, Math.round((activeGroupBalanceDetails.totalSpend / activeGroup.budget) * 100))}% spent)
                      </span>
                    </div>
                    <div className="w-full bg-white/10 h-2 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          (activeGroupBalanceDetails.totalSpend / activeGroup.budget) >= 1
                            ? 'bg-rose-400'
                            : (activeGroupBalanceDetails.totalSpend / activeGroup.budget) >= 0.8
                            ? 'bg-amber-400'
                            : 'bg-emerald-400'
                        }`}
                        style={{ width: `${Math.min(100, (activeGroupBalanceDetails.totalSpend / activeGroup.budget) * 100)}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Group Balances & Simplified Debts */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Net positions per member in this group */}
                <div className="card space-y-3">
                  <div className="flex items-center justify-between pb-1 border-b border-gray-100 dark:border-slate-800">
                    <h4 className="text-xs font-bold text-gray-500 uppercase tracking-wider">
                      Group Member Balances
                    </h4>
                    <button
                      type="button"
                      onClick={() => setShowAddMemberModal(true)}
                      className="text-[11px] font-bold text-emerald-600 hover:text-emerald-700 flex items-center gap-1 transition-colors"
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      <span>Add Member</span>
                    </button>
                  </div>
                  <div className="divide-y divide-gray-50 dark:divide-slate-800">
                    {activeGroup.members?.map(m => {
                      const bal = activeGroupBalanceDetails.netBalances[m.id] || 0
                      const isPositive = bal > 0.5
                      const isNegative = bal < -0.5
                      return (
                        <div key={m.id} className="py-2.5 flex items-center justify-between text-xs gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-semibold text-gray-900 dark:text-white truncate">{m.name}</span>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingGroupMember({ id: m.id, name: m.name, phone: m.phone || '' })
                                setShowEditGroupMemberModal(true)
                              }}
                              className="text-gray-400 hover:text-emerald-600 p-0.5 rounded transition-colors"
                              title="Edit member name"
                            >
                              <Pencil className="h-3 w-3" />
                            </button>
                          </div>
                          <span className={`font-bold px-2 py-0.5 rounded-lg text-xs shrink-0 ${
                            isPositive
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                              : isNegative
                              ? 'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300'
                              : 'bg-gray-50 text-gray-500 dark:bg-slate-800 dark:text-slate-400'
                          }`}>
                            {isPositive ? `+${formatCurrency(bal)}` : isNegative ? `-${formatCurrency(Math.abs(bal))}` : 'settled'}
                          </span>
                        </div>
                      )
                    })}
                  </div>
                </div>

                {/* Who Owes Whom (Simplified Debts) */}
                <div className="card space-y-3">
                  <div className="flex items-center justify-between pb-1 border-b border-gray-100 dark:border-slate-800">
                    <h4 className="text-xs font-bold text-gray-500 uppercase tracking-wider">
                      Settlements ({activeGroupBalanceDetails.debts.length})
                    </h4>
                    <span className="text-[10px] text-gray-400">Routes</span>
                  </div>

                  {activeGroupBalanceDetails.debts.length === 0 ? (
                    <div className="py-8 text-center space-y-1">
                      <CheckCircle2 className="h-6 w-6 text-emerald-500 mx-auto" />
                      <p className="text-xs text-gray-500">All dues in this group are settled up!</p>
                    </div>
                  ) : (
                    <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                      {activeGroupBalanceDetails.debts.map((debt, idx) => (
                        <div key={idx} className="p-2.5 rounded-xl bg-gray-50 dark:bg-slate-800/60 flex items-center justify-between gap-2 text-xs">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1 flex-wrap">
                              <strong className="text-[#ff652f] truncate text-[11px]">{debt.from.name}</strong>
                              <span className="text-gray-400 text-[9px]">owes</span>
                              <strong className="text-emerald-600 dark:text-emerald-400 truncate text-[11px]">{debt.to.name}</strong>
                            </div>
                            <span className="font-extrabold text-gray-900 dark:text-white font-mono text-xs">
                              {formatCurrency(debt.amount)}
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <a
                              href={getWhatsAppLink(debt)}
                              target="_blank"
                              rel="noreferrer"
                              className="px-2 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-[10px] font-bold flex items-center gap-1"
                              title="Send WhatsApp payment reminder"
                            >
                              <Send className="h-3 w-3" />
                            </a>
                            <button
                              onClick={() => quickSettle(debt)}
                              className="btn-secondary text-[10px] py-1 px-2 font-bold"
                            >
                              Settle
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Recent Group Activity (Live Audit Logs) */}
                <div className="card space-y-3">
                  <div className="flex items-center justify-between pb-1 border-b border-gray-100 dark:border-slate-800">
                    <div className="flex items-center gap-1.5">
                      <History className="h-4 w-4 text-indigo-600" />
                      <h4 className="text-xs font-bold text-gray-500 uppercase tracking-wider">
                        Recent Activity
                      </h4>
                    </div>
                    <span className="text-[10px] text-gray-400">Live logs</span>
                  </div>

                  <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                    {(activeGroup.activities && activeGroup.activities.length > 0) ? (
                      activeGroup.activities.map(act => (
                        <div key={act.id} className="p-2 rounded-xl bg-gray-50 dark:bg-slate-800/60 border border-gray-100 dark:border-slate-800 text-xs">
                          <div className="flex items-center justify-between gap-1 mb-0.5">
                            <strong className="text-gray-900 dark:text-white text-[11px]">{act.actor}</strong>
                            <span className="text-[9px] text-gray-400">{act.timestamp ? new Date(act.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}</span>
                          </div>
                          <p className="text-[11px] text-gray-600 dark:text-slate-300 leading-snug">{act.action}</p>
                        </div>
                      ))
                    ) : (activeGroup.expenses && activeGroup.expenses.length > 0) ? (
                      activeGroup.expenses.slice(0, 6).map(exp => (
                        <div key={exp.id} className="p-2 rounded-xl bg-gray-50 dark:bg-slate-800/60 border border-gray-100 dark:border-slate-800 text-xs">
                          <div className="flex items-center justify-between gap-1 mb-0.5">
                            <strong className="text-gray-900 dark:text-white text-[11px]">
                              {activeGroup.members?.find(m => m.id === exp.paid_by_id)?.name || 'Someone'}
                            </strong>
                            <span className="text-[9px] text-gray-400">{exp.date}</span>
                          </div>
                          <p className="text-[11px] text-gray-600 dark:text-slate-300 leading-snug">
                            Added "{exp.title}" ({formatCurrency(exp.amount)})
                          </p>
                        </div>
                      ))
                    ) : (
                      <p className="text-xs text-gray-400 py-6 text-center italic">No changes recorded yet.</p>
                    )}
                  </div>
                </div>
              </div>

              {/* Group Expenses Feed (Splitwise Signature Monthly Format) */}
              <div className="card space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-gray-100 dark:border-slate-800">
                  <h3 className="font-bold text-gray-900 dark:text-white text-sm">
                    Expenses ({activeGroup.expenses?.length || 0})
                  </h3>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setShowPrintableSummaryModal(true)}
                      className="text-xs font-bold text-blue-600 hover:text-blue-700 dark:text-blue-400 hover:underline flex items-center gap-1 mr-2"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      <span>Printable Summary</span>
                    </button>
                    <button
                      onClick={() => openNewExpenseModal(activeGroup.id)}
                      className="text-xs font-bold text-emerald-600 hover:text-emerald-700 flex items-center gap-1"
                    >
                      <Plus className="h-3.5 w-3.5" /> Add an expense
                    </button>
                  </div>
                </div>

                {(!activeGroup.expenses || activeGroup.expenses.length === 0) ? (
                  <div className="py-12 text-center space-y-2">
                    <Receipt className="h-8 w-8 text-gray-300 mx-auto" />
                    <p className="text-xs text-gray-400">No expenses recorded for this group yet.</p>
                    <button
                      onClick={() => openNewExpenseModal(activeGroup.id)}
                      className="btn-primary text-xs py-2 px-4"
                    >
                      Add First Expense
                    </button>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {Object.entries(groupExpensesByMonth(activeGroup.expenses || [])).map(([monthYear, monthExps]) => (
                      <div key={monthYear} className="border border-gray-100 dark:border-slate-800 rounded-xl overflow-hidden">
                        {/* Month Header Row (Matches Splitwise Screenshot 2026-10-22 200231.png) */}
                        <div className="bg-gray-50 dark:bg-slate-800/80 px-4 py-2 flex items-center justify-between border-b border-gray-100 dark:border-slate-800">
                          <span className="text-[11px] font-black uppercase tracking-wider text-gray-500 dark:text-slate-400">
                            {monthYear}
                          </span>
                          <button
                            onClick={() => setShowPrintableSummaryModal(true)}
                            className="text-[11px] font-bold text-blue-600 hover:text-blue-700 dark:text-blue-400 hover:underline flex items-center gap-1"
                          >
                            <FileText className="h-3 w-3" />
                            <span>View printable summary</span>
                          </button>
                        </div>

                        <div className="divide-y divide-gray-100 dark:divide-slate-800 bg-white dark:bg-slate-900">
                          {monthExps.map(exp => {
                            const isExpanded = expandedExpenseId === exp.id
                            const yourShare = exp.shares?.['m-1'] || 0
                            const payerName = exp.payer_mode === 'single'
                              ? (activeGroup.members?.find(m => m.id === exp.paid_by_id)?.name || 'Someone')
                              : 'Multiple people'

                            const isYouPayer = exp.payer_mode === 'single' && exp.paid_by_id === 'm-1'
                            const youLent = isYouPayer ? (exp.amount - yourShare) : 0
                            const youBorrowed = !isYouPayer && yourShare > 0 ? yourShare : 0

                            const expDate = new Date(exp.date || today())
                            const monthStr = expDate.toLocaleString('default', { month: 'short' }).toUpperCase()
                            const dayStr = String(expDate.getDate()).padStart(2, '0')

                            // Category pastel square icon
                            const catVisuals = getExpenseCategoryVisuals(exp.title, exp.notes)
                            const CatIcon = catVisuals.icon

                            return (
                              <div key={exp.id} className="group">
                                <div
                                  onClick={() => setExpandedExpenseId(isExpanded ? null : exp.id)}
                                  className="flex items-center justify-between gap-3 text-xs cursor-pointer hover:bg-gray-50/80 dark:hover:bg-slate-800/40 p-3 transition-all"
                                >
                                  {/* Left: Date Badge + Category Pastel Icon + Title */}
                                  <div className="flex items-center gap-3 min-w-0">
                                    {/* Date Block */}
                                    <div className="flex flex-col items-center justify-center w-8 text-center shrink-0 leading-tight">
                                      <span className="text-[9px] font-bold text-gray-400 uppercase tracking-tighter">
                                        {monthStr}
                                      </span>
                                      <span className="text-base font-bold text-gray-600 dark:text-slate-300">
                                        {dayStr}
                                      </span>
                                    </div>

                                    {/* Category Pastel Square Icon */}
                                    <div className={`w-9 h-9 rounded-lg ${catVisuals.bgClass} ${catVisuals.textClass} flex items-center justify-center shrink-0 border ${catVisuals.borderClass}`}>
                                      <CatIcon className="h-4 w-4" />
                                    </div>

                                    {/* Title & Notes */}
                                    <div className="min-w-0">
                                      <div className="font-extrabold text-gray-900 dark:text-white text-sm truncate flex items-center gap-1.5">
                                        <span>{exp.title}</span>
                                        {exp.notes && (
                                          <MessageSquare className="h-3 w-3 text-gray-400 shrink-0" title="Notes attached" />
                                        )}
                                        {exp.receipt_url && (
                                          <Paperclip className="h-3 w-3 text-blue-500 shrink-0" title="Bill attached" />
                                        )}
                                      </div>
                                    </div>
                                  </div>

                                  {/* Right Columns: Payer & Net Impact */}
                                  <div className="flex items-center gap-4 sm:gap-6 text-right shrink-0">
                                    {/* Column 1: Payer */}
                                    <div className="w-24 sm:w-28">
                                      <span className="text-[10px] text-gray-400 block truncate">
                                        {payerName} paid
                                      </span>
                                      <span className="text-xs sm:text-sm font-black text-gray-900 dark:text-white font-mono block">
                                        INR{Number(exp.amount).toFixed(2)}
                                      </span>
                                    </div>

                                    {/* Column 2: Net Impact */}
                                    <div className="w-24 sm:w-28">
                                      {youLent > 0 ? (
                                        <div>
                                          <span className="text-[10px] text-gray-400 block truncate">you lent</span>
                                          <span className="text-xs sm:text-sm font-black text-emerald-600 dark:text-emerald-400 font-mono block">
                                            INR{youLent.toFixed(2)}
                                          </span>
                                        </div>
                                      ) : youBorrowed > 0 ? (
                                        <div>
                                          <span className="text-[10px] text-gray-400 block truncate">{payerName} lent you</span>
                                          <span className="text-xs sm:text-sm font-black text-[#e53935] dark:text-rose-400 font-mono block">
                                            INR{youBorrowed.toFixed(2)}
                                          </span>
                                        </div>
                                      ) : (
                                        <div>
                                          <span className="text-[10px] text-gray-400 block">not involved</span>
                                          <span className="text-xs text-gray-400 block">—</span>
                                        </div>
                                      )}
                                    </div>

                                    {/* Delete Trash Icon */}
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation()
                                        setDeleteExpenseTarget(exp)
                                      }}
                                      className="text-gray-300 hover:text-rose-600 p-1 rounded transition-colors"
                                      title="Delete expense"
                                    >
                                      <Trash2 className="h-4 w-4" />
                                    </button>

                                    <ChevronDown className={`h-4 w-4 text-gray-400 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                                  </div>
                                </div>

                                {/* Expanded Detailed Breakdown */}
                                {isExpanded && (
                                  <div className="p-3.5 bg-gray-50 dark:bg-slate-800/80 rounded-b-xl space-y-3 text-xs border-t border-gray-100 dark:border-slate-800">
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                      <div>
                                        <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block mb-1">Split Breakdown</span>
                                        <div className="space-y-1">
                                          {Object.entries(exp.shares || {}).map(([mId, share]) => {
                                            const mName = activeGroup.members?.find(m => m.id === mId)?.name || mId
                                            return (
                                              <div key={mId} className="flex items-center justify-between text-gray-700 dark:text-slate-300">
                                                <span>{mName}</span>
                                                <span className="font-mono font-bold">{formatCurrency(share)}</span>
                                              </div>
                                            )
                                          })}
                                        </div>
                                      </div>

                                      {/* Attached Bill Receipt Section */}
                                      <div>
                                        <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block mb-1">Attached Bill / Invoice</span>
                                        {exp.receipt_url ? (
                                          <div className="flex items-center gap-2 p-2 bg-white dark:bg-slate-900 rounded-lg border border-gray-200 dark:border-slate-700">
                                            <Paperclip className="h-4 w-4 text-blue-600" />
                                            <span className="truncate flex-1 font-semibold">{exp.receipt_name || 'Bill Receipt'}</span>
                                            <button
                                              onClick={(e) => {
                                                e.stopPropagation()
                                                setPreviewReceiptUrl(exp.receipt_url)
                                              }}
                                              className="btn-secondary text-[11px] py-1 px-2.5"
                                            >
                                              View Bill
                                            </button>
                                          </div>
                                        ) : (
                                          <p className="text-gray-400 italic">No bill receipt attached to this expense.</p>
                                        )}

                                        {exp.notes && (
                                          <div className="mt-2">
                                            <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block">Notes</span>
                                            <p className="text-gray-600 dark:text-slate-300 italic">{exp.notes}</p>
                                          </div>
                                        )}
                                      </div>
                                    </div>

                                    <div className="flex items-center justify-end gap-3 pt-2 border-t border-gray-200 dark:border-slate-700">
                                      <button
                                        onClick={(e) => {
                                          e.stopPropagation()
                                          openEditExpenseModal(exp, activeGroup)
                                        }}
                                        className="text-emerald-600 hover:text-emerald-700 dark:text-emerald-400 text-xs font-bold flex items-center gap-1"
                                      >
                                        <Pencil className="h-3.5 w-3.5" /> Edit Expense
                                      </button>
                                      <button
                                        onClick={(e) => {
                                          e.stopPropagation()
                                          setDeleteExpenseTarget(exp)
                                        }}
                                        className="text-rose-600 hover:text-rose-700 text-xs font-bold flex items-center gap-1"
                                      >
                                        <Trash2 className="h-3.5 w-3.5" /> Delete Expense
                                      </button>
                                    </div>
                                  </div>
                                )}
                              </div>
                            )
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
  )
}
