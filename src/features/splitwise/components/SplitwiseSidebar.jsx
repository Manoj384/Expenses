import {
  Plus,
  Trash2,
  Pencil,
  PieChart,
  Activity,
  List,
} from 'lucide-react'

export default function SplitwiseSidebar({ state }) {
  const {
    groups,
    friends,
    activities,
    currentView,
    setCurrentView,
    activeGroupId,
    setActiveGroupId,
    activeFriendId,
    setActiveFriendId,
    setShowGroupModal,
    setShowFriendModal,
    setEditGroupTarget,
    setEditFriendTarget,
    setDeleteFriendTarget,
    setGroupForm,
    setFriendForm,
    globalBalances,
    allExpensesList
  } = state

  return (
        <div className="md:col-span-4 lg:col-span-3 space-y-4">
          {/* Main Views Navigation */}
          <div className="card p-2 space-y-1 shadow-sm">
            <button
              onClick={() => {
                setCurrentView('dashboard')
                window.location.hash = '#/dashboard'
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-bold transition-all ${
                currentView === 'dashboard'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-gray-700 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-slate-800'
              }`}
            >
              <PieChart className="h-4 w-4" />
              <span>Dashboard</span>
              {globalBalances.totalBalance !== 0 && (
                <span className={`ml-auto text-[10px] px-1.5 py-0.5 rounded-full font-extrabold ${
                  currentView === 'dashboard' ? 'bg-white/20 text-white' : globalBalances.totalBalance > 0 ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                }`}>
                  {globalBalances.totalBalance > 0 ? `+₹${Math.round(globalBalances.totalBalance)}` : `-₹${Math.round(Math.abs(globalBalances.totalBalance))}`}
                </span>
              )}
            </button>

            <button
              onClick={() => {
                setCurrentView('recent_activity')
                window.location.hash = '#/recent_activity'
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-bold transition-all ${
                currentView === 'recent_activity'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-gray-700 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-slate-800'
              }`}
            >
              <Activity className="h-4 w-4" />
              <span>Recent Activity</span>
              <span className="ml-auto text-[10px] text-gray-400 font-mono">{activities.length}</span>
            </button>

            <button
              onClick={() => {
                setCurrentView('all_expenses')
                window.location.hash = '#/all_expenses'
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-bold transition-all ${
                currentView === 'all_expenses'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-gray-700 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-slate-800'
              }`}
            >
              <List className="h-4 w-4" />
              <span>All Expenses</span>
              <span className="ml-auto text-[10px] text-gray-400 font-mono">{allExpensesList.length}</span>
            </button>
          </div>

          {/* GROUPS Section */}
          <div className="card p-3 space-y-2 shadow-sm">
            <div className="flex items-center justify-between px-1">
              <span className="text-[11px] font-extrabold text-gray-400 uppercase tracking-wider">Groups</span>
              <button
                onClick={() => {
                  setEditGroupTarget(null)
                  setGroupForm({ name: '', description: '', icon: '🏖️' })
                  setShowGroupModal(true)
                }}
                className="text-xs font-bold text-emerald-600 hover:text-emerald-700 flex items-center gap-0.5"
              >
                <Plus className="h-3.5 w-3.5" /> add
              </button>
            </div>

            <div className="space-y-1 max-h-56 overflow-y-auto">
              {groups.map(grp => {
                const isActive = currentView === 'group' && activeGroupId === grp.id
                return (
                  <button
                    key={grp.id}
                    onClick={() => {
                      setActiveGroupId(grp.id)
                      setCurrentView('group')
                      window.location.hash = `#/groups/${grp.id}`
                    }}
                    className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-semibold text-left transition-all ${
                      isActive
                        ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800/60 font-bold'
                        : 'text-gray-700 dark:text-slate-300 hover:bg-gray-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span className="text-base">{grp.icon || '👥'}</span>
                    <span className="truncate flex-1">{grp.name}</span>
                    <span className="text-[10px] text-gray-400 font-mono">
                      {grp.members?.length || 0}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>

          {/* FRIENDS Section */}
          <div className="card p-3 space-y-2 shadow-sm">
            <div className="flex items-center justify-between px-1">
              <span className="text-[11px] font-extrabold text-gray-400 uppercase tracking-wider">Friends</span>
              <button
                onClick={() => {
                  setFriendForm({ name: '', phone: '', email: '' })
                  setShowFriendModal(true)
                }}
                className="text-xs font-bold text-emerald-600 hover:text-emerald-700 flex items-center gap-0.5"
              >
                <Plus className="h-3.5 w-3.5" /> add
              </button>
            </div>

            <div className="space-y-1 max-h-64 overflow-y-auto">
              {friends.map(f => {
                const bal = globalBalances.friendNetBalances[f.id] || 0
                const isPositive = bal > 0.5
                const isNegative = bal < -0.5
                const isActive = currentView === 'friend' && activeFriendId === f.id

                return (
                  <div
                    key={f.id}
                    className={`group/friend w-full flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-xl text-xs transition-all ${
                      isActive
                        ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800/60 font-bold'
                        : 'text-gray-700 dark:text-slate-300 hover:bg-gray-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <button
                      onClick={() => {
                        setActiveFriendId(f.id)
                        setCurrentView('friend')
                        window.location.hash = `#/friends/${f.id}`
                      }}
                      className="flex items-center gap-2 truncate flex-1 min-w-0 text-left"
                    >
                      <div className={`w-6 h-6 rounded-full flex items-center justify-center text-white text-[10px] font-bold shrink-0 ${f.avatarBg || 'bg-emerald-600'}`}>
                        {f.name.charAt(0).toUpperCase()}
                      </div>
                      <div className="truncate flex-1 min-w-0">
                        <span className="truncate block font-semibold">{f.name}</span>
                        <span className={`text-[10px] block ${
                          isPositive ? 'text-emerald-600 font-bold' : isNegative ? 'text-amber-600 font-bold' : 'text-gray-400'
                        }`}>
                          {isPositive ? `owes you ₹${Math.round(bal)}` : isNegative ? `you owe ₹${Math.round(Math.abs(bal))}` : 'settled up'}
                        </span>
                      </div>
                    </button>

                    <div className="hidden group-hover/friend:flex items-center gap-0.5 shrink-0">
                      <button
                        onClick={(e) => {
                          e.stopPropagation()
                          setEditFriendTarget(f)
                          setFriendForm({ name: f.name || '', phone: f.phone || '', email: f.email || '' })
                          setShowFriendModal(true)
                        }}
                        className="p-1 rounded text-gray-400 hover:text-emerald-600 hover:bg-white dark:hover:bg-slate-700 transition-colors"
                        title="Edit Friend"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation()
                          setDeleteFriendTarget(f)
                        }}
                        className="p-1 rounded text-gray-400 hover:text-rose-600 hover:bg-white dark:hover:bg-slate-700 transition-colors"
                        title="Delete Friend"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
  )
}
