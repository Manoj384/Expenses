import { useState, useEffect, lazy, Suspense } from 'react'
import { useSearchParams } from 'react-router-dom'
import Layout from '../components/Layout'
import LoadingSpinner from '../components/LoadingSpinner'
import { PageHeader, TabNavigation } from '../components/DesignSystem'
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
      <PageHeader
        title="Planning & Liabilities"
        description="Manage monthly category budgets, savings goals, debts & EMIs, recurring bills, and shared expenses"
      />

      <TabNavigation
        tabs={TABS}
        activeTab={activeTab}
        onChange={handleSelectTab}
        ariaLabel="Planning workspace sections"
      />

      {activeTab === 'bills' && (
        <div className="mb-5 inline-flex items-center gap-1 rounded-xl bg-white dark:bg-[#111827] p-1 border border-[#E2E8F0] dark:border-[#334155]">
          <button
            type="button"
            onClick={() => setRemindersMode('bills')}
            aria-pressed={remindersMode === 'bills'}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              remindersMode === 'bills'
                ? 'bg-[#4F46E5] text-white'
                : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC]'
            }`}
          >
            Recurring Bills &amp; Subscriptions
          </button>
          <button
            type="button"
            onClick={() => setRemindersMode('reminders')}
            aria-pressed={remindersMode === 'reminders'}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              remindersMode === 'reminders'
                ? 'bg-[#4F46E5] text-white'
                : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC]'
            }`}
          >
            Custom Reminders &amp; Alerts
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
