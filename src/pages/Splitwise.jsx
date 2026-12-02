import { lazy, Suspense } from 'react'
import Layout from '../components/Layout'
import { CheckCircle2 } from 'lucide-react'
import { useSplitwiseState } from '../features/splitwise/hooks/useSplitwiseState'
import SplitwiseSidebar from '../features/splitwise/components/SplitwiseSidebar'
import SplitwiseHeaderBar from '../features/splitwise/components/SplitwiseHeaderBar'
import SplitwiseModals from '../features/splitwise/components/SplitwiseModals'

const SplitwiseDashboardTab = lazy(() => import('../features/splitwise/components/SplitwiseDashboardTab'))
const SplitwiseGroupTab = lazy(() => import('../features/splitwise/components/SplitwiseGroupTab'))
const SplitwiseFriendTab = lazy(() => import('../features/splitwise/components/SplitwiseFriendTab'))
const SplitwiseActivityAndAllTab = lazy(() => import('../features/splitwise/components/SplitwiseActivityAndAllTab'))

const tabFallback = (
  <div className="card p-8 text-center text-xs text-slate-500 dark:text-slate-400 animate-pulse">
    Loading view...
  </div>
)

export default function Splitwise({ isEmbedded = false }) {
  const state = useSplitwiseState()
  const { error, setError, success, currentView, activeGroup, activeFriend } = state

  return (
    <Layout title="Splitwise & Group Expenses" isEmbedded={isEmbedded}>
      {error && (
        <div className="bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs p-3 rounded-xl mb-4 flex items-center justify-between">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')} className="font-bold text-sm" aria-label="Dismiss error">×</button>
        </div>
      )}
      {success && (
        <div className="bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-xs p-3 rounded-xl mb-4 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 text-emerald-600 flex-shrink-0" />
          <span>{success}</span>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
        <SplitwiseSidebar state={state} />

        <div className="md:col-span-8 lg:col-span-9 space-y-6">
          <SplitwiseHeaderBar state={state} />
          <Suspense fallback={tabFallback}>
            {currentView === 'dashboard' && <SplitwiseDashboardTab state={state} />}
            {currentView === 'group' && activeGroup && <SplitwiseGroupTab state={state} />}
            {currentView === 'friend' && activeFriend && <SplitwiseFriendTab state={state} />}
            {(currentView === 'recent_activity' || currentView === 'all_expenses') && (
              <SplitwiseActivityAndAllTab state={state} />
            )}
          </Suspense>
        </div>
      </div>

      <SplitwiseModals state={state} />
    </Layout>
  )
}
