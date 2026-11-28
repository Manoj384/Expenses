import { useState, useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import Layout from '../components/Layout'
import AiChatbotWidget from '../components/AiChatbotWidget'
import AiAnomalySentinelModal from '../components/AiAnomalySentinelModal'
import QuickIngestModal from '../components/QuickIngestModal'
import AutoPilotDigestModal from '../components/AutoPilotDigestModal'
import { Bot, ShieldAlert, Zap, SunMedium } from 'lucide-react'

export default function AiCopilotPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const initialMode = searchParams.get('tab') || 'assistant'
  const [activeView, setActiveView] = useState(initialMode === 'quick-ingest' || initialMode === 'sentinel' || initialMode === 'digest' ? initialMode : 'assistant')

  useEffect(() => {
    const tabFromUrl = searchParams.get('tab')
    if (tabFromUrl && ['assistant', 'quick-ingest', 'sentinel', 'digest'].includes(tabFromUrl) && tabFromUrl !== activeView) {
      setActiveView(tabFromUrl)
    }
  }, [searchParams, activeView])

  const switchView = (view) => {
    setActiveView(view)
    setSearchParams({ tab: view })
  }

  return (
    <Layout title="AI Financial Assistant">
      <div className="space-y-5">
        {/* Clean Unified Header & Mode Bar */}
        <div className="card p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-600 dark:text-blue-400">
                <Bot className="h-4 w-4" />
                Unified AI Assistant
              </span>
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300">
                DB-Grounded · Two-Step Confirmation
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Ask questions about spending, loans, or savings, log expenses naturally, or scan receipts in one place.
            </p>
          </div>

          <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1 border border-slate-200/70 dark:border-slate-700 self-start sm:self-auto flex-wrap">
            <button
              type="button"
              onClick={() => switchView('assistant')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 ${
                activeView === 'assistant'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Bot className="h-3.5 w-3.5" /> Chat &amp; Voice
            </button>
            <button
              type="button"
              onClick={() => switchView('quick-ingest')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 ${
                activeView === 'quick-ingest'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Zap className="h-3.5 w-3.5" /> Receipt &amp; SMS Scan
            </button>
            <button
              type="button"
              onClick={() => switchView('sentinel')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 ${
                activeView === 'sentinel'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <ShieldAlert className="h-3.5 w-3.5" /> Smart Insights
            </button>
          </div>
        </div>

        {/* Unified Workspace */}
        {activeView === 'assistant' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div className="lg:col-span-7">
              <AiChatbotWidget isEmbedded={true} />
            </div>

            <div className="lg:col-span-5 space-y-5">
              <div className="card p-4 sm:p-5">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <SunMedium className="h-4 w-4 text-amber-500" /> Daily Brief &amp; Anomalies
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
      </div>
    </Layout>
  )
}
