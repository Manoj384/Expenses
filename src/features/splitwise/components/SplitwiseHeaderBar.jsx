import { formatCurrency } from '../../../utils/formatCurrency'
import {
  Plus,
  Pencil,
  Share2,
  HandCoins,
  FileSpreadsheet,
  Activity,
} from 'lucide-react'

export default function SplitwiseHeaderBar({ state }) {
  const {
    friends,
    currentView,
    activeFriendId,
    setShowGroupModal,
    setShowSettleModal,
    setShowStatementModal,
    setEditGroupTarget,
    setGroupForm,
    setSettleForm,
    activeGroup,
    activeFriend,
    globalBalances,
    handleOpenShareTrip,
    openNewExpenseModal
  } = state

  return (
    <>
          {/* Top Splitwise Header Bar with Action Buttons */}
          <div className="bg-white dark:bg-slate-900 border border-gray-100 dark:border-slate-800 rounded-2xl p-4 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-xl sm:text-2xl font-black text-gray-900 dark:text-white flex items-center gap-2">
                {currentView === 'dashboard' && 'Dashboard'}
                {currentView === 'recent_activity' && 'Recent Activity'}
                {currentView === 'all_expenses' && 'All Expenses'}
                {currentView === 'group' && (
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-[#e53935] text-white flex items-center justify-center text-lg font-bold shadow-xs shrink-0">
                      {activeGroup?.icon || '✈️'}
                    </div>
                    <div>
                      <div className="flex items-center gap-1.5">
                        <div className="text-xl sm:text-2xl font-black text-gray-900 dark:text-white leading-tight">
                          {activeGroup?.name || 'Group'}
                        </div>
                        <button
                          onClick={() => {
                            setEditGroupTarget(activeGroup)
                            setGroupForm({
                              name: activeGroup.name || '',
                              description: activeGroup.description || '',
                              icon: activeGroup.icon || '✈️',
                            })
                            setShowGroupModal(true)
                          }}
                          className="p-1 text-gray-400 hover:text-emerald-600 dark:hover:text-emerald-400 rounded-md transition-colors"
                          title="Rename Group / Trip"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <p className="text-xs text-gray-500 dark:text-slate-400 font-medium">
                        {activeGroup?.members?.length || 0} people
                      </p>
                    </div>
                  </div>
                )}
                {currentView === 'friend' && (
                  <div className="flex items-center gap-3">
                    <div className={`w-10 h-10 rounded-full flex items-center justify-center text-white font-black text-base shadow-xs shrink-0 ${activeFriend?.avatarBg || 'bg-[#1cc29f]'}`}>
                      {activeFriend?.name?.charAt(0)?.toUpperCase() || 'F'}
                    </div>
                    <div>
                      <div className="text-xl sm:text-2xl font-black text-gray-900 dark:text-white leading-tight">
                        {activeFriend?.name || 'Friend'}
                      </div>
                      <p className="text-xs text-gray-400 font-medium">
                        {activeFriend?.phone || activeFriend?.email || 'Splitwise Friend'}
                      </p>
                    </div>
                  </div>
                )}
              </h2>
              {currentView === 'group' && activeGroup?.description && (
                <p className="text-xs text-gray-500 dark:text-slate-400 mt-0.5">{activeGroup.description}</p>
              )}
            </div>

            {/* Splitwise Signature Action Buttons */}
            <div className="flex items-center gap-2 flex-wrap">
              <button
                onClick={() => {
                  if (currentView === 'friend' && activeFriendId) {
                    openNewExpenseModal(null, activeFriendId)
                  } else if (currentView === 'group' && activeGroup) {
                    openNewExpenseModal(activeGroup.id)
                  } else {
                    openNewExpenseModal()
                  }
                }}
                className="bg-[#ff652f] hover:bg-[#e8531f] text-white font-extrabold text-xs px-4 py-2.5 rounded-xl shadow-sm flex items-center gap-1.5 transition-all"
              >
                <Plus className="h-4 w-4" />
                <span>Add an expense</span>
              </button>

              <button
                onClick={() => {
                  if (currentView === 'friend' && activeFriend) {
                    const netBal = globalBalances.friendNetBalances[activeFriend.id] || 0
                    setSettleForm({
                      from_id: netBal > 0 ? activeFriend.id : 'm-1',
                      to_id: netBal > 0 ? 'm-1' : activeFriend.id,
                      amount: String(Math.abs(Math.round(netBal || 0)) || ''),
                      notes: `Settlement with ${activeFriend.name}`,
                    })
                  } else {
                    setSettleForm({
                      from_id: activeGroup?.members?.[1]?.id || friends[0]?.id || '',
                      to_id: 'm-1',
                      amount: '',
                      notes: '',
                    })
                  }
                  setShowSettleModal(true)
                }}
                className="bg-[#5bc5a7] hover:bg-[#48b294] text-white font-extrabold text-xs px-4 py-2.5 rounded-xl shadow-sm flex items-center gap-1.5 transition-all"
              >
                <HandCoins className="h-4 w-4" />
                <span>Settle up</span>
              </button>

              {currentView === 'group' && (
                <>
                  <button
                    onClick={() => handleOpenShareTrip(activeGroup)}
                    className="px-3.5 py-2.5 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white rounded-xl text-xs font-extrabold flex items-center gap-1.5 shadow-sm transition-all"
                    title="Share this specific group / trip with friends"
                  >
                    <Share2 className="h-4 w-4" />
                    <span>Share Trip</span>
                  </button>

                  <button
                    onClick={() => setShowStatementModal(true)}
                    className="btn-secondary text-xs py-2.5 px-3 flex items-center gap-1.5"
                    title="Export Group Statement & CSV"
                  >
                    <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
                    <span className="hidden sm:inline">Statement</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* ======================================================== */}
          {/* SPLITWISE SIGNATURE 3-BOX BALANCE BAR                     */}
          {/* ======================================================== */}
          <div className="grid grid-cols-3 bg-white dark:bg-slate-900 border border-gray-100 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden divide-x divide-gray-100 dark:divide-slate-800 text-center">
            {/* Box 1: Total Balance */}
            <div className="p-3 sm:p-4">
              <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider block">total balance</span>
              <p className={`text-base sm:text-xl font-extrabold mt-0.5 ${
                globalBalances.totalBalance > 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : globalBalances.totalBalance < 0
                  ? 'text-[#ff652f]'
                  : 'text-gray-500'
              }`}>
                {globalBalances.totalBalance > 0 ? `+${formatCurrency(globalBalances.totalBalance)}` : globalBalances.totalBalance < 0 ? `-${formatCurrency(Math.abs(globalBalances.totalBalance))}` : '₹0.00'}
              </p>
            </div>

            {/* Box 2: You Owe */}
            <div className="p-3 sm:p-4">
              <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider block">you owe</span>
              <p className="text-base sm:text-xl font-extrabold text-[#ff652f] mt-0.5">
                {formatCurrency(globalBalances.youOweTotal)}
              </p>
            </div>

            {/* Box 3: You Are Owed */}
            <div className="p-3 sm:p-4">
              <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider block">you are owed</span>
              <p className="text-base sm:text-xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-0.5">
                {formatCurrency(globalBalances.youAreOwedTotal)}
              </p>
            </div>
          </div>

    </>
  )
}
