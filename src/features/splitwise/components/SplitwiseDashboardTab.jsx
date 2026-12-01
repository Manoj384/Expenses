import { formatCurrency } from '../../../utils/formatCurrency'
import {
  Send,
  CheckCircle2,
} from 'lucide-react'

export default function SplitwiseDashboardTab({ state }) {
  const {
    setShowSettleModal,
    setSettleForm,
    globalBalances,
    getWhatsAppLink
  } = state

  return (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Left Column: YOU OWE */}
              <div className="card space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-gray-100 dark:border-slate-800">
                  <h3 className="text-xs font-extrabold text-gray-500 uppercase tracking-wider">
                    You Owe ({globalBalances.youOweList.length})
                  </h3>
                  <span className="text-xs font-bold text-[#ff652f]">
                    {formatCurrency(globalBalances.youOweTotal)}
                  </span>
                </div>

                {globalBalances.youOweList.length === 0 ? (
                  <div className="py-10 text-center space-y-1">
                    <CheckCircle2 className="h-8 w-8 text-emerald-500 mx-auto" />
                    <p className="text-xs font-semibold text-gray-600 dark:text-slate-300">You do not owe anything!</p>
                  </div>
                ) : (
                  <div className="divide-y divide-gray-50 dark:divide-slate-800">
                    {globalBalances.youOweList.map(({ friend, amount }) => (
                      <div key={friend.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                        <div className="flex items-center gap-2.5">
                          <div className={`w-8 h-8 rounded-full flex items-center justify-center text-white font-bold text-xs ${friend.avatarBg || 'bg-amber-600'}`}>
                            {friend.name.charAt(0).toUpperCase()}
                          </div>
                          <div>
                            <strong className="text-gray-900 dark:text-white block">{friend.name}</strong>
                            <span className="text-[11px] text-[#ff652f] font-semibold">
                              you owe {formatCurrency(amount)}
                            </span>
                          </div>
                        </div>

                        <button
                          onClick={() => {
                            setSettleForm({
                              from_id: 'm-1',
                              to_id: friend.id,
                              amount: String(amount),
                              notes: 'Settled via Dashboard',
                            })
                            setShowSettleModal(true)
                          }}
                          className="btn-secondary text-[11px] py-1 px-3 font-bold text-[#ff652f] border-[#ff652f]/30 hover:bg-[#ff652f]/10"
                        >
                          Settle
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Right Column: YOU ARE OWED */}
              <div className="card space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-gray-100 dark:border-slate-800">
                  <h3 className="text-xs font-extrabold text-gray-500 uppercase tracking-wider">
                    You Are Owed ({globalBalances.youAreOwedList.length})
                  </h3>
                  <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                    {formatCurrency(globalBalances.youAreOwedTotal)}
                  </span>
                </div>

                {globalBalances.youAreOwedList.length === 0 ? (
                  <div className="py-10 text-center space-y-1">
                    <CheckCircle2 className="h-8 w-8 text-emerald-500 mx-auto" />
                    <p className="text-xs font-semibold text-gray-600 dark:text-slate-300">You are not owed anything!</p>
                  </div>
                ) : (
                  <div className="divide-y divide-gray-50 dark:divide-slate-800">
                    {globalBalances.youAreOwedList.map(({ friend, amount }) => {
                      const debtObj = globalBalances.allDebts.find(d => d.from.id === friend.id) || { from: friend, amount }
                      return (
                        <div key={friend.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                          <div className="flex items-center gap-2.5">
                            <div className={`w-8 h-8 rounded-full flex items-center justify-center text-white font-bold text-xs ${friend.avatarBg || 'bg-emerald-600'}`}>
                              {friend.name.charAt(0).toUpperCase()}
                            </div>
                            <div>
                              <strong className="text-gray-900 dark:text-white block">{friend.name}</strong>
                              <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold">
                                owes you {formatCurrency(amount)}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <a
                              href={getWhatsAppLink(debtObj)}
                              target="_blank"
                              rel="noreferrer"
                              className="px-2 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-[10px] font-bold flex items-center gap-1"
                              title="Send WhatsApp reminder"
                            >
                              <Send className="h-3 w-3" />
                              <span className="hidden sm:inline">Remind</span>
                            </a>

                            <button
                              onClick={() => {
                                setSettleForm({
                                  from_id: friend.id,
                                  to_id: 'm-1',
                                  amount: String(amount),
                                  notes: 'Settled via Dashboard',
                                })
                                setShowSettleModal(true)
                              }}
                              className="btn-secondary text-[11px] py-1 px-2.5 font-bold"
                            >
                              Settle
                            </button>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            </div>
  )
}
