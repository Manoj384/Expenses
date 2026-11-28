import { useState, useEffect, lazy, Suspense } from 'react'
import { useSearchParams } from 'react-router-dom'
import Layout from '../components/Layout'
import LoadingSpinner from '../components/LoadingSpinner'
import { Briefcase, Repeat, Wallet } from 'lucide-react'

const MutualFunds = lazy(() => import('./MutualFunds'))
const SIPs = lazy(() => import('./SIPs'))
const NetWorth = lazy(() => import('./NetWorth'))

const TABS = [
  { id: 'portfolio', label: 'Portfolio & Mutual Funds', icon: Briefcase },
  { id: 'sips', label: 'SIPs & Contributions', icon: Repeat },
  { id: 'net-worth', label: 'Net Worth & Assets', icon: Wallet },
]

export default function InvestmentsPage({ initialTab = 'portfolio' }) {
  const [searchParams, setSearchParams] = useSearchParams()
  const urlTab = searchParams.get('tab')
  const [activeTab, setActiveTab] = useState(urlTab || initialTab)

  useEffect(() => {
    if (urlTab && TABS.some((t) => t.id === urlTab)) {
      setActiveTab(urlTab)
    } else if (initialTab) {
      setActiveTab(initialTab)
    }
  }, [urlTab, initialTab])

  const handleSelectTab = (tabId) => {
    setActiveTab(tabId)
    setSearchParams({ tab: tabId }, { replace: true })
  }

  return (
    <Layout title="Investments & Wealth">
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

      <Suspense fallback={<LoadingSpinner text="Loading wealth portfolio..." />}>
        {activeTab === 'portfolio' && <MutualFunds isEmbedded />}
        {activeTab === 'sips' && <SIPs isEmbedded />}
        {activeTab === 'net-worth' && <NetWorth isEmbedded />}
      </Suspense>
    </Layout>
  )
}
