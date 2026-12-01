import { formatCurrency } from '../../../utils/formatCurrency'
import { formatDate } from '../../../utils/dateUtils'
import { getExpenseCategoryVisuals, groupExpensesByMonth } from '../../../utils/splitwiseVisuals'
import {
  Users,
  Plus,
  Trash2,
  Pencil,
  Send,
  Receipt,
  HandCoins,
  Scale,
  Paperclip,
  Search,
  Filter,
  MessageSquare,
  Zap,
} from 'lucide-react'

export default function SplitwiseFriendTab({ state }) {
  const {
    groups,
    friends,
    setCurrentView,
    setActiveGroupId,
    searchQuery,
    setSearchQuery,
    expandedExpenseId,
    setExpandedExpenseId,
    setShowFriendModal,
    setShowSettleModal,
    setPreviewReceiptUrl,
    setDeleteExpenseTarget,
    setEditFriendTarget,
    setDeleteFriendTarget,
    setFriendForm,
    setSettleForm,
    activeFriend,
    globalBalances,
    getWhatsAppLink,
    openNewExpenseModal,
    openEditExpenseModal,
    activeFriendExpenses,
    friendGroupBreakdown,
    getFriendExpenseImpact
  } = state

  return (
            <div className="space-y-6">
              {/* Friend Overall Balance Banner */}
              {(() => {
                const netBal = globalBalances.friendNetBalances[activeFriend.id] || 0
                const isOwed = netBal > 0.5
                const owes = netBal < -0.5
                return (
                  <div className={`card p-6 border shadow-xs transition-all ${
                    isOwed
                      ? 'bg-emerald-50/60 dark:bg-emerald-950/20 border-emerald-200/80 dark:border-emerald-800/40'
                      : owes
                      ? 'bg-orange-50/60 dark:bg-orange-950/20 border-orange-200/80 dark:border-orange-800/40'
                      : 'bg-gray-50/80 dark:bg-slate-900 border-gray-200 dark:border-slate-800'
                  }`}>
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="flex items-center gap-4">
                        <div className={`w-14 h-14 rounded-full flex items-center justify-center text-white font-black text-xl shadow-sm ${activeFriend.avatarBg || 'bg-[#1cc29f]'}`}>
                          {activeFriend.name.charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <span className={`text-[11px] font-extrabold uppercase tracking-wider block ${
                            isOwed ? 'text-emerald-700 dark:text-emerald-400' : owes ? 'text-orange-700 dark:text-orange-400' : 'text-gray-500'
                          }`}>
                            {isOwed ? 'YOU ARE OWED OVERALL' : owes ? 'YOU OWE OVERALL' : 'SETTLED UP'}
                          </span>
                          <h3 className={`text-2xl sm:text-3xl font-black ${
                            isOwed ? 'text-[#1cc29f]' : owes ? 'text-[#ff652f]' : 'text-gray-800 dark:text-white'
                          }`}>
                            {isOwed ? `+${formatCurrency(netBal)}` : owes ? `-${formatCurrency(Math.abs(netBal))}` : 'All settled up!'}
                          </h3>
                          <p className="text-xs text-gray-500 dark:text-slate-400 mt-0.5">
                            {isOwed
                              ? `${activeFriend.name} owes you across direct expenses and shared groups.`
                              : owes
                              ? `You owe ${activeFriend.name} across direct expenses and shared groups.`
                              : `You and ${activeFriend.name} have zero outstanding balance.`}
                          </p>
                        </div>
                      </div>

                      {/* Top Action Buttons matching Splitwise UI */}
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          onClick={() => openNewExpenseModal(null, activeFriend.id)}
                          className="bg-[#ff652f] hover:bg-[#e8531f] text-white font-extrabold text-xs px-4 py-2.5 rounded-xl shadow-sm flex items-center gap-1.5 transition-all"
                        >
                          <Plus className="h-4 w-4" />
                          <span>Add an expense</span>
                        </button>

                        <button
                          onClick={() => {
                            setSettleForm({
                              from_id: netBal > 0 ? activeFriend.id : 'm-1',
                              to_id: netBal > 0 ? 'm-1' : activeFriend.id,
                              amount: String(Math.abs(Math.round(netBal || 0)) || ''),
                              notes: `Settlement with ${activeFriend.name}`,
                            })
                            setShowSettleModal(true)
                          }}
                          className="bg-[#5bc5a7] hover:bg-[#48b294] text-white font-extrabold text-xs px-4 py-2.5 rounded-xl shadow-sm flex items-center gap-1.5 transition-all"
                        >
                          <HandCoins className="h-4 w-4" />
                          <span>Settle up</span>
                        </button>

                        <a
                          href={getWhatsAppLink({ from: activeFriend, amount: Math.abs(netBal) })}
                          target="_blank"
                          rel="noreferrer"
                          className="px-3 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm"
                          title="Send polite WhatsApp reminder"
                        >
                          <Send className="h-3.5 w-3.5" />
                          <span className="hidden sm:inline">WhatsApp</span>
                        </a>

                        <button
                          onClick={() => {
                            setEditFriendTarget(activeFriend)
                            setFriendForm({
                              name: activeFriend.name || '',
                              phone: activeFriend.phone || '',
                              email: activeFriend.email || '',
                            })
                            setShowFriendModal(true)
                          }}
                          className="btn-secondary text-xs py-2.5 px-3 flex items-center gap-1.5"
                          title="Edit friend details"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>

                        <button
                          onClick={() => setDeleteFriendTarget(activeFriend)}
                          className="btn-secondary text-xs py-2.5 px-3 text-rose-600 border-rose-200 dark:border-rose-900/40 hover:bg-rose-50 dark:hover:bg-rose-950 flex items-center gap-1.5 font-bold"
                          title="Delete friend"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                )
              })()}

              {/* 2-Column Responsive Layout matching real Splitwise Friend Page */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Main Feed Column (8 cols): Monthly grouped timeline */}
                <div className="lg:col-span-8 space-y-4">
                  {/* Search / Filter in Friend Ledger */}
                  <div className="flex items-center justify-between gap-3">
                    <div className="relative flex-1 max-w-sm">
                      <Search className="h-3.5 w-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder={`Search expenses with ${activeFriend.name}...`}
                        className="w-full pl-9 pr-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-xl focus:outline-none focus:ring-1 focus:ring-emerald-500"
                      />
                    </div>
                    <span className="text-xs text-gray-400 font-medium">
                      {activeFriendExpenses.length} transactions
                    </span>
                  </div>

                  {/* Monthly timeline */}
                  {activeFriendExpenses.length === 0 ? (
                    <div className="card text-center py-12 space-y-3">
                      <div className="w-12 h-12 bg-emerald-100 dark:bg-emerald-950/50 text-emerald-600 rounded-full flex items-center justify-center mx-auto">
                        <Users className="h-6 w-6" />
                      </div>
                      <h4 className="text-sm font-bold text-gray-900 dark:text-white">
                        No expenses with {activeFriend.name} yet
                      </h4>
                      <p className="text-xs text-gray-400 max-w-sm mx-auto">
                        Add an expense to start sharing bills, groceries, or trip costs.
                      </p>
                      <button
                        onClick={() => openNewExpenseModal(null, activeFriend.id)}
                        className="btn-primary text-xs py-2 px-4 inline-flex items-center gap-1.5"
                      >
                        <Plus className="h-3.5 w-3.5" /> Add an expense
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {Object.entries(groupExpensesByMonth(
                        searchQuery.trim()
                          ? activeFriendExpenses.filter(e => e.title.toLowerCase().includes(searchQuery.toLowerCase()) || (e.notes || '').toLowerCase().includes(searchQuery.toLowerCase()))
                          : activeFriendExpenses
                      )).map(([monthYear, monthExps]) => (
                        <div key={monthYear} className="border border-gray-100 dark:border-slate-800 rounded-xl overflow-hidden shadow-xs">
                          {/* Month Header Row */}
                          <div className="bg-gray-50 dark:bg-slate-800/80 px-4 py-2 flex items-center justify-between border-b border-gray-100 dark:border-slate-800">
                            <span className="text-[11px] font-black uppercase tracking-wider text-gray-500 dark:text-slate-400">
                              {monthYear}
                            </span>
                            <span className="text-[11px] text-gray-400 font-medium">
                              {monthExps.length} {monthExps.length === 1 ? 'item' : 'items'}
                            </span>
                          </div>

                          <div className="divide-y divide-gray-100 dark:divide-slate-800 bg-white dark:bg-slate-900">
                            {monthExps.map(exp => {
                              const isExpanded = expandedExpenseId === exp.id
                              const expDate = new Date(exp.date || today())
                              const monthStr = expDate.toLocaleString('default', { month: 'short' }).toUpperCase()
                              const dayStr = String(expDate.getDate()).padStart(2, '0')
                              const catVisuals = getExpenseCategoryVisuals(exp.title, exp.notes)
                              const CatIcon = catVisuals.icon

                              // Impact on relationship with activeFriend
                              const impact = getFriendExpenseImpact(exp, activeFriend)

                              const payerName = exp.payer_mode === 'single'
                                ? (exp.paid_by_id === 'm-1' ? 'you' : exp.paid_by_id === activeFriend.id ? activeFriend.name : (friends.find(f => f.id === exp.paid_by_id)?.name || 'Someone'))
                                : 'multiple people'

                              return (
                                <div key={exp.id} className="group">
                                  <div
                                    onClick={() => setExpandedExpenseId(isExpanded ? null : exp.id)}
                                    className="flex items-center justify-between gap-3 text-xs cursor-pointer hover:bg-gray-50/80 dark:hover:bg-slate-800/40 p-3 transition-all"
                                  >
                                    {/* Left: Date Badge + Category Pastel Icon + Title + Group Badge */}
                                    <div className="flex items-center gap-3 min-w-0">
                                      <div className="flex flex-col items-center justify-center w-8 text-center shrink-0 leading-tight">
                                        <span className="text-[9px] font-bold text-gray-400 uppercase tracking-tighter">
                                          {monthStr}
                                        </span>
                                        <span className="text-base font-bold text-gray-600 dark:text-slate-300">
                                          {dayStr}
                                        </span>
                                      </div>

                                      <div className={`w-9 h-9 rounded-lg ${catVisuals.bgClass} ${catVisuals.textClass} flex items-center justify-center shrink-0 border ${catVisuals.borderClass}`}>
                                        <CatIcon className="h-4 w-4" />
                                      </div>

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
                                        <div className="flex items-center gap-2 mt-0.5">
                                          {exp.groupName && !exp.is_direct ? (
                                            <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-purple-50 text-purple-700 dark:bg-purple-950/40 dark:text-purple-300 font-semibold border border-purple-100 dark:border-purple-900/40">
                                              {exp.groupIcon || '👥'} {exp.groupName}
                                            </span>
                                          ) : (
                                            <span className="text-[10px] text-gray-400">Direct expense</span>
                                          )}
                                        </div>
                                      </div>
                                    </div>

                                    {/* Right: Payer & Lent/Borrowed Impact */}
                                    <div className="flex items-center gap-4 sm:gap-6 text-right shrink-0">
                                      <div className="hidden sm:block">
                                        <span className="text-[10px] text-gray-400 block uppercase">
                                          {payerName} paid
                                        </span>
                                        <strong className="text-gray-900 dark:text-white font-extrabold">
                                          {formatCurrency(exp.amount)}
                                        </strong>
                                      </div>

                                      <div className="min-w-[90px]">
                                        <span className="text-[10px] text-gray-400 block uppercase">
                                          {impact.type === 'lent' ? 'you lent' : impact.type === 'borrowed' ? 'you borrowed' : 'impact'}
                                        </span>
                                        <strong className={`font-black text-xs ${impact.color}`}>
                                          {impact.type === 'lent' || impact.type === 'borrowed'
                                            ? formatCurrency(impact.amount)
                                            : impact.text}
                                        </strong>
                                      </div>
                                    </div>
                                  </div>

                                  {/* Expanded Accordion Details */}
                                  {isExpanded && (
                                    <div className="px-4 pb-4 pt-2 bg-gray-50/50 dark:bg-slate-800/30 border-t border-gray-100 dark:border-slate-800 text-xs space-y-3">
                                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-gray-500">
                                        <span>Added on {formatDate(exp.date)}</span>
                                        {exp.notes && (
                                          <span className="italic">Note: "{exp.notes}"</span>
                                        )}
                                      </div>

                                      {/* Shares breakdown */}
                                      {exp.shares && (
                                        <div className="bg-white dark:bg-slate-900 p-3 rounded-xl border border-gray-100 dark:border-slate-800 space-y-1.5">
                                          <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block">
                                            Split Breakdown
                                          </span>
                                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                                            {Object.entries(exp.shares).map(([mId, shareAmt]) => {
                                              const mName = mId === 'm-1' ? 'You' : mId === activeFriend.id ? activeFriend.name : (friends.find(f => f.id === mId)?.name || 'Member')
                                              return (
                                                <div key={mId} className="flex items-center justify-between text-xs p-1.5 bg-gray-50 dark:bg-slate-800 rounded-lg">
                                                  <span className="font-semibold text-gray-700 dark:text-slate-300">{mName}</span>
                                                  <span className="font-mono font-bold text-gray-900 dark:text-white">{formatCurrency(shareAmt)}</span>
                                                </div>
                                              )
                                            })}
                                          </div>
                                        </div>
                                      )}

                                      {/* Action buttons */}
                                      <div className="flex items-center justify-between pt-1">
                                        {exp.receipt_url ? (
                                          <button
                                            onClick={() => setPreviewReceiptUrl(exp.receipt_url)}
                                            className="text-xs text-blue-600 hover:text-blue-700 dark:text-blue-400 font-bold flex items-center gap-1"
                                          >
                                            <Paperclip className="h-3.5 w-3.5" /> View Receipt
                                          </button>
                                        ) : (
                                          <span />
                                        )}

                                        <div className="flex items-center gap-2">
                                          <button
                                            onClick={() => openEditExpenseModal(exp)}
                                            className="btn-secondary text-xs py-1.5 px-3 flex items-center gap-1"
                                          >
                                            <Pencil className="h-3 w-3" /> Edit
                                          </button>
                                          <button
                                            onClick={() => setDeleteExpenseTarget(exp)}
                                            className="btn-secondary text-xs py-1.5 px-3 text-rose-600 border-rose-200 dark:border-rose-900/40 hover:bg-rose-50 flex items-center gap-1 font-bold"
                                          >
                                            <Trash2 className="h-3 w-3" /> Delete
                                          </button>
                                        </div>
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

                {/* Right Sidebar Column (4 cols): Breakdown & Quick Actions */}
                <div className="lg:col-span-4 space-y-4">
                  {/* Card 1: Balance Breakdown by Groups */}
                  <div className="card p-4 space-y-3 shadow-xs">
                    <h4 className="text-xs font-bold text-gray-400 uppercase tracking-wider flex items-center gap-1.5">
                      <Scale className="h-3.5 w-3.5 text-emerald-600" />
                      Balance Breakdown with {activeFriend.name}
                    </h4>

                    {friendGroupBreakdown.length === 0 ? (
                      <p className="text-xs text-gray-400 py-2">
                        No shared groups yet. All expenses are direct 1-on-1.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {friendGroupBreakdown.map(({ group: grp, net }) => (
                          <div
                            key={grp.id}
                            onClick={() => {
                              setActiveGroupId(grp.id)
                              setCurrentView('group')
                              window.location.hash = `#/groups/${grp.id}`
                            }}
                            className="p-2.5 rounded-xl border border-gray-100 dark:border-slate-800 hover:bg-gray-50 dark:hover:bg-slate-800/60 cursor-pointer transition-all flex items-center justify-between text-xs"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="text-base">{grp.icon || '👥'}</span>
                              <span className="font-bold text-gray-800 dark:text-slate-200 truncate">{grp.name}</span>
                            </div>
                            <span className={`font-mono font-bold whitespace-nowrap ${
                              net > 0.5 ? 'text-emerald-600' : net < -0.5 ? 'text-[#ff652f]' : 'text-gray-400'
                            }`}>
                              {net > 0.5 ? `+${formatCurrency(net)}` : net < -0.5 ? `-${formatCurrency(Math.abs(net))}` : 'Settled'}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Card 2: Quick Settle & Reminder Actions */}
                  <div className="card p-4 space-y-3 shadow-xs">
                    <h4 className="text-xs font-bold text-gray-400 uppercase tracking-wider flex items-center gap-1.5">
                      <Zap className="h-3.5 w-3.5 text-amber-500" />
                      Quick Settle & Reminders
                    </h4>

                    <button
                      onClick={() => {
                        const netBal = globalBalances.friendNetBalances[activeFriend.id] || 0
                        setSettleForm({
                          from_id: netBal > 0 ? activeFriend.id : 'm-1',
                          to_id: netBal > 0 ? 'm-1' : activeFriend.id,
                          amount: String(Math.abs(Math.round(netBal || 0)) || ''),
                          notes: `Settlement with ${activeFriend.name}`,
                        })
                        setShowSettleModal(true)
                      }}
                      className="w-full py-2.5 bg-[#5bc5a7] hover:bg-[#48b294] text-white font-extrabold text-xs rounded-xl shadow-xs flex items-center justify-center gap-2 transition-all"
                    >
                      <HandCoins className="h-4 w-4" />
                      <span>Record a payment</span>
                    </button>

                    <a
                      href={getWhatsAppLink({ from: activeFriend, amount: Math.abs(globalBalances.friendNetBalances[activeFriend.id] || 0) })}
                      target="_blank"
                      rel="noreferrer"
                      className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl shadow-xs flex items-center justify-center gap-2 transition-all"
                    >
                      <Send className="h-4 w-4" />
                      <span>Send WhatsApp Reminder</span>
                    </a>
                  </div>
                </div>
              </div>
            </div>
  )
}
