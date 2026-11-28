import { useState, useEffect, lazy, Suspense } from 'react'
import { useSearchParams } from 'react-router-dom'
import Layout from '../components/Layout'
import LoadingSpinner from '../components/LoadingSpinner'
import { PieChart, Target, Landmark, BellRing, Users } from 'lucide-react'

const Budgets = lazy(() => import('./Budgets'))
const Goals = lazy(() => import('./Goals'))
const Debts = lazy(() => import('./Debts'))
const BillReminders = lazy(() => import('./BillReminders'))
const Reminders = lazy(() => import('./Reminders'))
const Splitwise = lazy(() => import('./Splitwise'))

const TABS = [
  { id: 'budgets', label: 'Budgets', icon: PieChart },
  { id: 'goals', label: 'Savings Goals', icon: Target },
  { id: 'debts', label: 'Debts & Loans', icon: Landmark },
  { id: 'bills', label: 'Bills & Reminders', icon: BellRing },
  { id: 'splitwise', label: 'Shared Expenses', icon: Users },
]

export default function PlanningPage({ initialTab = 'budgets', initialRemindersMode = 'bills' }) {
  const [searchParams, setSearchParams] = useSearchParams()
  const urlTab = searchParams.get('tab')
  const [activeTab, setActiveTab] = useState(urlTab || initialTab)
  const [remindersMode, setRemindersMode] = useState(initialRemindersMode)

  useEffect(() => {
    if (urlTab && TABS.some((t) => t.id === urlTab)) {
      setActiveTab(urlTab)
    } else if (initialTab) {
      setActiveTab(initialTab)
    }
  }, [urlTab, initialTab])

  useEffect(() => {
    setRemindersMode(initialRemindersMode)
  }, [initialRemindersMode])

  const handleSelectTab = (tabId) => {
    setActiveTab(tabId)
    setSearchParams({ tab: tabId }, { replace: true })
  }

  return (
    <Layout title={activeTab === 'budgets' ? 'Planning & Budgets' : 'Planning & Liabilities'}>
      <div className="mb-6 flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
        {TABS.map((tab) => {
          const Icon = tab.icon
          const active = activeTab === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleSelectTab(tab.id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all ${
                active
                  ? 'bg-blue-600 text-white shadow-sm shadow-blue-600/20'
                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{tab.label}</span>
            </button>
          )
        })}
      </div>

      {activeTab === 'bills' && (
        <div className="mb-4 inline-flex items-center gap-1 rounded-xl bg-slate-100 dark:bg-slate-900 p-1 border border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setRemindersMode('bills')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              remindersMode === 'bills'
                ? 'bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Recurring Bills & Subscriptions
          </button>
          <button
            type="button"
            onClick={() => setRemindersMode('reminders')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              remindersMode === 'reminders'
                ? 'bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Custom Reminders & Alerts
          </button>
        </div>
      )}

      <Suspense fallback={<LoadingSpinner text="Loading planning module..." />}>
        {activeTab === 'budgets' && <Budgets isEmbedded />}
        {activeTab === 'goals' && <Goals isEmbedded />}
        {activeTab === 'debts' && <Debts isEmbedded />}
        {activeTab === 'bills' && (
          remindersMode === 'reminders' ? <Reminders isEmbedded /> : <BillReminders isEmbedded />
        )}
        {activeTab === 'splitwise' && <Splitwise isEmbedded />}
      </Suspense>
    </Layout>
  )
}
