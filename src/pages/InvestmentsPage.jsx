import { useState, useEffect, lazy, Suspense } from 'react'
import { useSearchParams } from 'react-router-dom'
import Layout from '../components/Layout'
import LoadingSpinner from '../components/LoadingSpinner'
import { PageHeader, TabNavigation } from '../components/DesignSystem'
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
      <PageHeader
        title="Investments & Wealth"
        description="Monitor mutual fund holdings, automated SIP schedules, custom assets, and net worth"
      />

      <TabNavigation
        tabs={TABS}
        activeTab={activeTab}
        onChange={handleSelectTab}
        ariaLabel="Investments and wealth sections"
      />

      <Suspense fallback={<LoadingSpinner text="Loading wealth portfolio..." />}>
        {activeTab === 'portfolio' && <MutualFunds isEmbedded />}
        {activeTab === 'sips' && <SIPs isEmbedded />}
        {activeTab === 'net-worth' && <NetWorth isEmbedded />}
      </Suspense>
    </Layout>
  )
}
