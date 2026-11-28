import { useState, useEffect, lazy, Suspense } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import Sidebar from './Sidebar'
import BottomNav from './BottomNav'
import Modal from './Modal'
import TransactionForm from './TransactionForm'
import NetworkStatusIndicator from './NetworkStatusIndicator'
import OfflineSyncBanner from './OfflineSyncBanner'
import NotificationCenter from './NotificationCenter'
import AlarmRingingModal from './AlarmRingingModal'
import { useAuth } from '../context/AuthContext'
import { useTheme } from '../context/ThemeContext'
import { useDesktopMode } from '../context/DesktopModeContext'
import { wakeWordService } from '../utils/wakeWordDetector'
import { backgroundAiWorker } from '../utils/backgroundAiWorker'
import { Menu, Sparkles, Search, Plus, Sun, Moon, Monitor, Smartphone } from 'lucide-react'

const AdminLockModal = lazy(() => import('./AdminLockModal'))
const CommandPalette = lazy(() => import('./CommandPalette'))
const DataBackupModal = lazy(() => import('./DataBackupModal'))
const KeyboardShortcutsModal = lazy(() => import('./KeyboardShortcutsModal'))
const OnboardingWizardModal = lazy(() => import('./OnboardingWizardModal'))
const AiFinancialCopilotModal = lazy(() => import('./AiFinancialCopilotModal'))
const FinancialToolkitModal = lazy(() => import('./FinancialToolkitModal'))
const BiometricAppLockOverlay = lazy(() => import('./BiometricAppLockOverlay'))

export default function Layout({ children, title, isEmbedded = false }) {
  const { user } = useAuth()
  const { isDark, toggleTheme } = useTheme()
  const { isDesktopSite, toggleDesktopSite } = useDesktopMode()
  const navigate = useNavigate()

  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false)
  const [showQuickAdd, setShowQuickAdd] = useState(false)
  const [showAdminModal, setShowAdminModal] = useState(false)
  const [showBackupModal, setShowBackupModal] = useState(false)
  const [showShortcutsModal, setShowShortcutsModal] = useState(false)
  const [showOnboardingModal, setShowOnboardingModal] = useState(() => {
    try {
      if (!user) return false
      const sessionShown = sessionStorage.getItem(`ft_welcome_shown_${user.id}`) === 'true'
      const permanentlyCompleted = localStorage.getItem(`ft_onboarding_complete_${user.id}`) === 'true'
      if (sessionShown || permanentlyCompleted) return false
      sessionStorage.setItem(`ft_welcome_shown_${user.id}`, 'true')
      return true
    } catch {
      return false
    }
  })

  const [showCopilotModal, setShowCopilotModal] = useState(false)
  const [copilotTab, setCopilotTab] = useState('digest')
  const [showToolkitModal, setShowToolkitModal] = useState(false)
  const [toolkitTab, setToolkitTab] = useState('forecast')
  const [voiceAutoStart, setVoiceAutoStart] = useState(false)
  const [isAppLocked, setIsAppLocked] = useState(false)

  const handleCloseOnboarding = () => {
    setShowOnboardingModal(false)
    if (user) {
      localStorage.setItem(`ft_onboarding_complete_${user.id}`, 'true')
      sessionStorage.setItem(`ft_welcome_shown_${user.id}`, 'true')
    }
  }

  useEffect(() => {
    if (isEmbedded) return
    backgroundAiWorker.start()

    const onWake = () => {
      setCopilotTab('voice')
      setVoiceAutoStart(true)
      setShowCopilotModal(true)
    }
    wakeWordService.start(onWake)

    const handleSettingChange = (e) => {
      if (e?.detail?.enabled) wakeWordService.start(onWake)
      else wakeWordService.stop()
    }
    window.addEventListener('wake-word-setting-changed', handleSettingChange)

    return () => {
      backgroundAiWorker.stop()
      wakeWordService.stop()
      window.removeEventListener('wake-word-setting-changed', handleSettingChange)
    }
  }, [isEmbedded])

  useEffect(() => {
    if (isEmbedded || !user) return
    const runAuditSweep = async () => {
      try {
        const { supabase } = await import('../lib/supabaseClient.js')
        const { data } = await supabase
          .from('transactions')
          .select('*, categories(*), payment_methods(*)')
          .eq('user_id', user.id)
          .order('date', { ascending: false })
          .limit(50)
        if (data && data.length > 0) {
          backgroundAiWorker.runMaintenanceSweep({ transactions: data })
        }
      } catch {}
    }

    runAuditSweep()
    window.addEventListener('transaction-updated', runAuditSweep)
    return () => window.removeEventListener('transaction-updated', runAuditSweep)
  }, [user, isEmbedded])

  useEffect(() => {
    if (isEmbedded) return
    const handleQuickAdd = () => setShowQuickAdd(true)
    const handleOpenBackup = () => setShowBackupModal(true)
    const handleOpenAdmin = () => setShowAdminModal(true)
    const handleOpenOnboarding = () => setShowOnboardingModal(true)
    const handleOpenShortcuts = () => setShowShortcutsModal(true)
    const handleOpenAiChat = () => navigate('/ai-copilot')
    const handleOpenCopilot = (e) => {
      setCopilotTab(e?.detail?.tab || 'digest')
      setShowCopilotModal(true)
    }
    const handleOpenToolkit = (e) => {
      setToolkitTab(e?.detail?.tab || 'forecast')
      setShowToolkitModal(true)
    }
    const handleLock = () => setIsAppLocked(true)

    const events = [
      ['open-quick-add-tx', handleQuickAdd],
      ['open-backup-modal', handleOpenBackup],
      ['open-admin-modal', handleOpenAdmin],
      ['open-onboarding-modal', handleOpenOnboarding],
      ['open-shortcuts-modal', handleOpenShortcuts],
      ['open-ai-chat', handleOpenAiChat],
      ['open-ai-copilot', handleOpenCopilot],
      ['open-bot-modal', () => { setCopilotTab('bot'); setShowCopilotModal(true) }],
      ['open-card-optimizer', () => { setCopilotTab('cards'); setShowCopilotModal(true) }],
      ['open-anomaly-sentinel', () => { setCopilotTab('sentinel'); setShowCopilotModal(true) }],
      ['open-autopilot-digest', () => { setCopilotTab('digest'); setShowCopilotModal(true) }],
      ['open-voice-companion', () => { setCopilotTab('voice'); setVoiceAutoStart(true); setShowCopilotModal(true) }],
      ['open-quick-ingest', () => { setCopilotTab('quick-ingest'); setShowCopilotModal(true) }],
      ['open-board-of-advisors', () => { setCopilotTab('advisors'); setShowCopilotModal(true) }],
      ['open-financial-toolkit', handleOpenToolkit],
      ['open-forecast-modal', () => { setToolkitTab('forecast'); setShowToolkitModal(true) }],
      ['open-cashflow-forecast', () => { setToolkitTab('forecast'); setShowToolkitModal(true) }],
      ['open-tax-planner', () => { setToolkitTab('tax'); setShowToolkitModal(true) }],
      ['open-fire-simulator', () => { setToolkitTab('fire'); setShowToolkitModal(true) }],
      ['open-health-modal', () => { setToolkitTab('health'); setShowToolkitModal(true) }],
      ['open-health-score', () => { setToolkitTab('health'); setShowToolkitModal(true) }],
      ['open-subscription-leak', () => { setToolkitTab('ghost'); setShowToolkitModal(true) }],
      ['open-ghost-hunter', () => { setToolkitTab('ghost'); setShowToolkitModal(true) }],
      ['open-calendar-modal', () => { setToolkitTab('calendar'); setShowToolkitModal(true) }],
      ['open-streak-modal', () => { setToolkitTab('streak'); setShowToolkitModal(true) }],
      ['open-tax-harvesting', () => { setToolkitTab('tax-harvest'); setShowToolkitModal(true) }],
      ['open-bill-splitter', () => { setToolkitTab('splitter'); setShowToolkitModal(true) }],
      ['open-app-lock', handleLock],
    ]

    events.forEach(([name, fn]) => window.addEventListener(name, fn))
    return () => events.forEach(([name, fn]) => window.removeEventListener(name, fn))
  }, [isEmbedded, navigate])

  useEffect(() => {
    if (isEmbedded) return
    const handleKeyDown = (e) => {
      if ((e.key === '?' || (e.shiftKey && e.key === '/')) && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) {
        e.preventDefault()
        setShowShortcutsModal((prev) => !prev)
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'j') {
        e.preventDefault()
        navigate('/ai-copilot')
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isEmbedded, navigate])

  // Render inline when embedded inside a unified hub page
  if (isEmbedded) {
    return <div className="w-full">{children}</div>
  }

  return (
    <div className="flex min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors duration-150">
      <Sidebar isOpen={isMobileSidebarOpen} onClose={() => setIsMobileSidebarOpen(false)} />

      <div className="flex-1 flex flex-col min-w-0">
        {/* Clean Cockpit Header Bar — Single Global Quick Add, Search, Theme & AI */}
        <header className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800/80 px-4 md:px-6 py-3 sticky top-0 z-30 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setIsMobileSidebarOpen(true)}
              className="md:hidden p-2 -ml-1.5 rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              title="Open Navigation Menu"
              aria-label="Open Sidebar Menu"
            >
              <Menu className="h-5 w-5" />
            </button>

            <h1 className="text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-white truncate">
              {title}
            </h1>
            <NetworkStatusIndicator />
          </div>

          <div className="flex items-center gap-2 flex-shrink-0">
            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent('open-command-palette'))}
              className="flex items-center gap-2 px-2.5 sm:px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/80 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 text-xs transition-colors"
              title="Global Search & Commands (Ctrl+K)"
              aria-label="Global Search"
            >
              <Search className="h-3.5 w-3.5 text-slate-400" />
              <span className="hidden lg:inline">Search...</span>
              <kbd className="hidden sm:inline-block px-1.5 py-0.5 text-[10px] font-semibold bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700 rounded-md">
                ⌘K
              </kbd>
            </button>

            {/* Single Global Quick Add CTA */}
            <button
              type="button"
              onClick={() => setShowQuickAdd(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-xs font-semibold transition-colors shadow-2xs"
              title="Quick Add Transaction"
            >
              <Plus className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Quick Add</span>
            </button>

            <button
              type="button"
              onClick={toggleDesktopSite}
              className={`p-2 rounded-xl border transition-colors ${
                isDesktopSite
                  ? 'border-blue-300 dark:border-blue-700 bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400'
                  : 'border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-800/70 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
              title={isDesktopSite ? 'Switch to Mobile view' : 'Switch to Desktop site'}
              aria-label={isDesktopSite ? 'Switch to Mobile view' : 'Switch to Desktop site'}
              aria-pressed={isDesktopSite}
            >
              {isDesktopSite ? <Smartphone className="h-4 w-4" /> : <Monitor className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              className="p-2 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-800/70 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors"
              title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              aria-label="Toggle Color Theme"
            >
              {isDark ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4 text-slate-600" />}
            </button>

            <Link
              to="/ai-copilot"
              className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-500 hover:to-blue-500 text-white text-xs font-semibold transition-colors shadow-2xs"
              title="Open AI Assistant"
            >
              <Sparkles className="h-3.5 w-3.5 text-cyan-200" />
              <span className="hidden sm:inline">AI</span>
            </Link>

            <NotificationCenter />
          </div>
        </header>

        <OfflineSyncBanner />

        <main className="flex-1 w-full max-w-7xl mx-auto px-4 md:px-6 py-5 pb-24 md:pb-8">
          {children}
        </main>
      </div>

      <BottomNav />

      {/* Single Global Quick Add Slide-Over Drawer */}
      <Modal
        isOpen={showQuickAdd}
        onClose={() => setShowQuickAdd(false)}
        title="Quick Add Transaction"
        variant="drawer"
      >
        <TransactionForm
          onSuccess={() => setShowQuickAdd(false)}
          onCancel={() => setShowQuickAdd(false)}
        />
      </Modal>

      <Suspense fallback={null}>
        <CommandPalette />
        <AdminLockModal isOpen={showAdminModal} onClose={() => setShowAdminModal(false)} />
        <DataBackupModal isOpen={showBackupModal} onClose={() => setShowBackupModal(false)} />
        <KeyboardShortcutsModal isOpen={showShortcutsModal} onClose={() => setShowShortcutsModal(false)} />
        <OnboardingWizardModal
          isOpen={showOnboardingModal}
          onClose={handleCloseOnboarding}
          onComplete={handleCloseOnboarding}
        />
        <AiFinancialCopilotModal
          isOpen={showCopilotModal}
          initialTab={copilotTab}
          voiceAutoStart={voiceAutoStart}
          onClose={() => {
            setShowCopilotModal(false)
            setVoiceAutoStart(false)
          }}
        />
        <FinancialToolkitModal
          isOpen={showToolkitModal}
          initialTab={toolkitTab}
          onClose={() => setShowToolkitModal(false)}
        />
        <BiometricAppLockOverlay isLocked={isAppLocked} onUnlock={() => setIsAppLocked(false)} />
      </Suspense>

      <AlarmRingingModal />
    </div>
  )
}
