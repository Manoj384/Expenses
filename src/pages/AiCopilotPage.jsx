import { useState, useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import Layout from '../components/Layout'
import { PageHeader, TabNavigation } from '../components/DesignSystem'
import AiChatbotWidget from '../components/AiChatbotWidget'
import AiAnomalySentinelModal from '../components/AiAnomalySentinelModal'
import QuickIngestModal from '../components/QuickIngestModal'
import AutoPilotDigestModal from '../components/AutoPilotDigestModal'
import { Bot, ShieldAlert, Zap, SunMedium } from 'lucide-react'

const AI_TABS = [
  { id: 'assistant', label: 'Chat & Voice', icon: Bot },
  { id: 'quick-ingest', label: 'Receipt & SMS Scan', icon: Zap },
  { id: 'sentinel', label: 'Smart Insights', icon: ShieldAlert },
  { id: 'digest', label: 'Daily Summary', icon: SunMedium },
]

export default function AiCopilotPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const initialMode = searchParams.get('tab') || 'assistant'
  const urlQuery = searchParams.get('q') || ''
  const [activeView, setActiveView] = useState(
    AI_TABS.some((t) => t.id === initialMode) ? initialMode : 'assistant'
  )

  useEffect(() => {
    const tabFromUrl = searchParams.get('tab')
    if (tabFromUrl && AI_TABS.some((t) => t.id === tabFromUrl) && tabFromUrl !== activeView) {
      setActiveView(tabFromUrl)
    }
  }, [searchParams, activeView])

  const switchView = (view) => {
    setActiveView(view)
    setSearchParams({ tab: view }, { replace: true })
  }

  return (
    <Layout title="AI Financial Assistant">
      <PageHeader
        title="AI Financial Assistant"
        description="Ask DB-grounded questions about spending, loans, or savings, or scan receipts & alerts"
        badge={
          <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-[#15803D] dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
            DB-Grounded • Two-Step Confirmation
          </span>
        }
      />

      <TabNavigation
        tabs={AI_TABS}
        activeTab={activeView}
        onChange={switchView}
        ariaLabel="AI Assistant modes"
      />

      {activeView === 'assistant' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-7">
            <AiChatbotWidget isEmbedded={true} initialPrompt={urlQuery} />
          </div>

          <div className="lg:col-span-5 space-y-5">
            <div className="card p-4 sm:p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC] flex items-center gap-1.5">
                  <SunMedium className="h-4 w-4 text-[#B45309] dark:text-amber-400" />
                  Daily Brief &amp; Anomalies
                </h3>
              </div>
              <AutoPilotDigestModal isOpen={true} isEmbedded={true} onClose={() => {}} />
            </div>
          </div>
        </div>
      )}

      {activeView === 'quick-ingest' && (
        <div className="card p-5 sm:p-6">
          <QuickIngestModal isOpen={true} isEmbedded={true} onClose={() => switchView('assistant')} />
        </div>
      )}

      {activeView === 'sentinel' && (
        <div className="card p-5 sm:p-6">
          <AiAnomalySentinelModal isOpen={true} isEmbedded={true} onClose={() => switchView('assistant')} />
        </div>
      )}

      {activeView === 'digest' && (
        <div className="card p-5 sm:p-6">
          <AutoPilotDigestModal isOpen={true} isEmbedded={true} onClose={() => switchView('assistant')} />
        </div>
      )}
    </Layout>
  )
}
