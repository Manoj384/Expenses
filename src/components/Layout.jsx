import { useState, useEffect, useRef, useCallback, lazy, Suspense } from 'react'
import { useNavigate } from 'react-router-dom'
import Sidebar from './Sidebar'
import BottomNav from './BottomNav'
import Modal from './Modal'
import TransactionForm from './TransactionForm'
import NetworkStatusIndicator from './NetworkStatusIndicator'
import OfflineSyncBanner from './OfflineSyncBanner'
import NotificationCenter from './NotificationCenter'
import AlarmRingingModal from './AlarmRingingModal'
import { useAuth } from '../context/AuthContext'
import { wakeWordService } from '../utils/wakeWordDetector'
import { backgroundAiWorker } from '../utils/backgroundAiWorker'
import {
  Menu,
  Search,
  Plus,
  ChevronDown,
  ArrowDownRight,
  ArrowUpRight,
  ArrowLeftRight,
  CreditCard,
  TrendingUp,
  Settings,
  Keyboard,
  LogOut,
  Mic,
  Sparkles,
} from 'lucide-react'

const AdminLockModal = lazy(() => import('./AdminLockModal'))
const CommandPalette = lazy(() => import('./CommandPalette'))
const DataBackupModal = lazy(() => import('./DataBackupModal'))
const KeyboardShortcutsModal = lazy(() => import('./KeyboardShortcutsModal'))
const OnboardingWizardModal = lazy(() => import('./OnboardingWizardModal'))
const AiFinancialCopilotModal = lazy(() => import('./AiFinancialCopilotModal'))
const FinancialToolkitModal = lazy(() => import('./FinancialToolkitModal'))
const BiometricAppLockOverlay = lazy(() => import('./BiometricAppLockOverlay'))

export default function Layout({ children, title, isEmbedded = false }) {
  const { user, logout } = useAuth()
  const navigate = useNavigate()

  const quickAddRef = useRef(null)
  const accountMenuRef = useRef(null)

  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false)
  const [showQuickAddMenu, setShowQuickAddMenu] = useState(false)
  const [showAccountMenu, setShowAccountMenu] = useState(false)
  const [quickAddType, setQuickAddType] = useState('expense')
  const [quickAddAutoVoice, setQuickAddAutoVoice] = useState(false)
  const [showQuickAdd, setShowQuickAdd] = useState(false)
  const [showMinimalQuickAdd, setShowMinimalQuickAdd] = useState(false)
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
  const [bgAiStatus, setBgAiStatus] = useState(() => backgroundAiWorker.getStatus())

  const loadBackgroundAiContext = useCallback(async () => {
    if (!user?.id) return null
    try {
      const { supabase } = await import('../lib/supabaseClient.js')
      const [txRes, catRes, debtRes, sipRes, reminderRes] = await Promise.allSettled([
        supabase
          .from('transactions')
          .select('id, user_id, type, amount, note, date, category_id, payment_method_id, created_at, categories(id, name, type), payment_methods(id, name, type)')
          .eq('user_id', user.id)
          .order('date', { ascending: false })
          .limit(60),
        supabase.from('categories').select('id, name, type').eq('user_id', user.id),
        supabase.from('debts').select('id, name, outstanding, status, debt_type').eq('user_id', user.id).eq('status', 'active'),
        supabase.from('sips').select('id, name, amount, active').eq('user_id', user.id).eq('active', true),
        supabase.from('reminders').select('id, name, amount, due_day, is_paid').eq('user_id', user.id).eq('is_paid', false),
      ])

      return {
        userId: user.id,
        transactions: txRes.status === 'fulfilled' ? txRes.value?.data || [] : [],
        categories: catRes.status === 'fulfilled' ? catRes.value?.data || [] : [],
        debts: debtRes.status === 'fulfilled' ? debtRes.value?.data || [] : [],
        sips: sipRes.status === 'fulfilled' ? sipRes.value?.data || [] : [],
        bills: reminderRes.status === 'fulfilled' ? reminderRes.value?.data || [] : [],
      }
    } catch {
      return null
    }
  }, [user?.id])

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
    backgroundAiWorker.setContextProvider(loadBackgroundAiContext)

    const onBgStatus = (e) => {
      if (e?.detail) setBgAiStatus(e.detail)
    }
    window.addEventListener('ft-ai-background-status', onBgStatus)

    let lastSweepAt = 0
    const runAuditSweep = async () => {
      lastSweepAt = Date.now()
      const ctx = await loadBackgroundAiContext()
      if (ctx) {
        await backgroundAiWorker.runMaintenanceSweep(ctx)
      }
    }

    const initialTimer = setTimeout(runAuditSweep, 450)
    const onVisibility = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastSweepAt > 2 * 60 * 1000) {
        runAuditSweep()
      }
    }

    window.addEventListener('transaction-updated', runAuditSweep)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      clearTimeout(initialTimer)
      backgroundAiWorker.setContextProvider(null)
      window.removeEventListener('ft-ai-background-status', onBgStatus)
      window.removeEventListener('transaction-updated', runAuditSweep)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [user, isEmbedded, loadBackgroundAiContext])

  useEffect(() => {
    if (isEmbedded) return
    const handleQuickAdd = (e) => {
      setQuickAddType(e?.detail?.type || 'expense')
      setQuickAddAutoVoice(Boolean(e?.detail?.autoStartVoice))
      setShowQuickAdd(true)
    }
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

  useEffect(() => {
    if (!showQuickAddMenu && !showAccountMenu) return
    const handleOutside = (e) => {
      if (quickAddRef.current && !quickAddRef.current.contains(e.target)) {
        setShowQuickAddMenu(false)
      }
      if (accountMenuRef.current && !accountMenuRef.current.contains(e.target)) {
        setShowAccountMenu(false)
      }
    }
    const handleEscape = (e) => {
      if (e.key === 'Escape') {
        setShowQuickAddMenu(false)
        setShowAccountMenu(false)
      }
    }
    document.addEventListener('mousedown', handleOutside)
    window.addEventListener('keydown', handleEscape)
    return () => {
      document.removeEventListener('mousedown', handleOutside)
      window.removeEventListener('keydown', handleEscape)
    }
  }, [showQuickAddMenu, showAccountMenu])

  const openQuickAddWithType = (type, autoVoice = false) => {
    setShowQuickAddMenu(false)
    setQuickAddType(type)
    setQuickAddAutoVoice(autoVoice)
    setShowQuickAdd(true)
  }

  const userInitial = (user?.user_metadata?.display_name || user?.email || 'U')
    .charAt(0)
    .toUpperCase()

  // Render inline when embedded inside a unified hub page
  if (isEmbedded) {
    return <div className="w-full">{children}</div>
  }

  return (
    <div className="flex min-h-screen bg-[#F8FAFC] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC] transition-colors duration-150">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[100] focus:px-4 focus:py-2 focus:rounded-xl focus:bg-[#4F46E5] focus:text-white focus:text-xs focus:font-bold focus:shadow-lg"
      >
        Skip to main content
      </a>
      <Sidebar isOpen={isMobileSidebarOpen} onClose={() => setIsMobileSidebarOpen(false)} />

      <div className="flex-1 flex flex-col min-w-0">
        {/* Compact Fintech Header Bar (~64px) */}
        <header className="h-16 bg-white dark:bg-[#111827] border-b border-slate-200 dark:border-slate-800 px-3 sm:px-4 md:px-6 sticky top-0 z-30 flex items-center justify-between gap-2 sm:gap-4 flex-shrink-0">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setIsMobileSidebarOpen(true)}
              className="md:hidden p-2 -ml-1 rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors flex-shrink-0 min-h-[40px] min-w-[40px] flex items-center justify-center"
              title="Open Navigation Menu"
              aria-label="Open Sidebar Menu"
            >
              <Menu className="h-5 w-5" />
            </button>

            <h1 className="text-base sm:text-lg font-semibold tracking-tight text-slate-900 dark:text-slate-50 truncate">
              {title}
            </h1>
            <NetworkStatusIndicator />
            {user && (
              <button
                type="button"
                data-testid="bg-ai-status-pill"
                onClick={() => navigate(bgAiStatus?.fixableCategoriesCount > 0 ? '/transactions' : '/ai-copilot')}
                title={
                  bgAiStatus?.fixableCategoriesCount > 0
                    ? `${bgAiStatus.fixableCategoriesCount} transaction(s) have background AI category suggestions`
                    : `Background AI active (${bgAiStatus?.aiPowered ? 'AI Gateway + Local Engine' : 'Local Smart Engine'})`
                }
                className={`hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer ${
                  bgAiStatus?.fixableCategoriesCount > 0
                    ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-200 border-amber-200 dark:border-amber-800 hover:bg-amber-100'
                    : 'bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border-indigo-200/70 dark:border-indigo-800/60 hover:bg-indigo-100/70'
                }`}
              >
                <Sparkles className="w-3 h-3 shrink-0" />
                <span>
                  {bgAiStatus?.fixableCategoriesCount > 0
                    ? `${bgAiStatus.fixableCategoriesCount} AI Category Fix${bgAiStatus.fixableCategoriesCount === 1 ? '' : 'es'}`
                    : 'AI Sentinel Active'}
                </span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 flex-shrink-0">
            {/* Global Search (Desktop) */}
            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent('open-command-palette'))}
              className="hidden md:flex items-center gap-2 px-3 py-1.5 min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-medium transition-colors"
              title="Global Search & Commands (Ctrl+K)"
              aria-label="Global Search"
            >
              <Search className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
              <span className="hidden lg:inline">Search</span>
              <kbd
                aria-hidden="true"
                data-shortcut="⌘K"
                className="hidden sm:inline-block px-1.5 py-0.5 text-[10px] font-semibold bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-md after:content-[attr(data-shortcut)]"
              />
            </button>

            {/* Single Global Quick Add Action Selector */}
            <div ref={quickAddRef} className="relative hidden md:block">
              <button
                type="button"
                onClick={() => setShowQuickAddMenu((prev) => !prev)}
                aria-haspopup="menu"
                aria-expanded={showQuickAddMenu}
                className="flex items-center gap-1.5 px-3 py-1.5 min-h-[38px] rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-xs font-semibold transition-colors"
                title="Quick Add"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Quick Add</span>
                <ChevronDown className={`h-3.5 w-3.5 opacity-80 transition-transform ${showQuickAddMenu ? 'rotate-180' : ''}`} />
              </button>

              {showQuickAddMenu && (
                <div
                  role="menu"
                  aria-label="Quick Add Options"
                  className="absolute right-0 mt-2 w-56 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg py-1.5 z-50"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => openQuickAddWithType('expense', true)}
                    className="w-full flex items-center gap-2.5 px-3.5 py-2 text-left text-xs font-semibold text-indigo-700 dark:text-indigo-300 bg-indigo-50/70 dark:bg-indigo-950/40 hover:bg-indigo-100/80 dark:hover:bg-indigo-900/50 transition-colors"
                  >
                    <Mic className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                    <span>Voice AI Entry (Speak)</span>
                  </button>
                  <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => openQuickAddWithType('expense')}
                    className="w-full flex items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/80 transition-colors"
                  >
                    <ArrowDownRight className="h-4 w-4 text-[#DC2626]" />
                    <span>Add Expense</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => openQuickAddWithType('income')}
                    className="w-full flex items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/80 transition-colors"
                  >
                    <ArrowUpRight className="h-4 w-4 text-[#16A34A]" />
                    <span>Add Income</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => openQuickAddWithType('savings')}
                    className="w-full flex items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/80 transition-colors"
                  >
                    <ArrowLeftRight className="h-4 w-4 text-[#4F46E5]" />
                    <span>Add Transfer</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => openQuickAddWithType('debit')}
                    className="w-full flex items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/80 transition-colors"
                  >
                    <CreditCard className="h-4 w-4 text-[#D97706]" />
                    <span>Add Debit</span>
                  </button>
                  <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setShowQuickAddMenu(false)
                      navigate('/investments?tab=portfolio')
                    }}
                    className="w-full flex items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/80 transition-colors"
                  >
                    <TrendingUp className="h-4 w-4 text-[#4F46E5]" />
                    <span>Add Investment</span>
                  </button>
                </div>
              )}
            </div>

            <NotificationCenter />

            {/* Compact Account Menu (Desktop) */}
            <div ref={accountMenuRef} className="relative hidden md:block">
              <button
                type="button"
                onClick={() => setShowAccountMenu((prev) => !prev)}
                aria-haspopup="menu"
                aria-expanded={showAccountMenu}
                aria-label="Account menu"
                title={user?.email || 'Account'}
                className="flex items-center gap-1.5 p-1 pr-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors min-h-[38px]"
              >
                <span className="h-7 w-7 rounded-lg bg-indigo-50 dark:bg-indigo-950/70 text-[#4F46E5] dark:text-indigo-300 text-xs font-bold flex items-center justify-center">
                  {userInitial}
                </span>
                <ChevronDown className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
              </button>

              {showAccountMenu && (
                <div
                  role="menu"
                  aria-label="Account options"
                  className="absolute right-0 mt-2 w-56 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg py-1.5 z-50"
                >
                  <div className="px-3.5 py-2 border-b border-slate-100 dark:border-slate-800">
                    <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Signed in as</p>
                    <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate mt-0.5">
                      {user?.email || 'Account'}
                    </p>
                  </div>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setShowAccountMenu(false)
                      navigate('/settings')
                    }}
                    className="w-full flex items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/80 transition-colors"
                  >
                    <Settings className="h-3.5 w-3.5 text-slate-500" />
                    <span>Settings</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setShowAccountMenu(false)
                      setShowShortcutsModal(true)
                    }}
                    className="w-full flex items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/80 transition-colors"
                  >
                    <Keyboard className="h-3.5 w-3.5 text-slate-500" />
                    <span>Keyboard Shortcuts (?)</span>
                  </button>
                  <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                  <button
                    type="button"
                    role="menuitem"
                    onClick={async () => {
                      setShowAccountMenu(false)
                      try {
                        await logout()
                      } catch {}
                    }}
                    className="w-full flex items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-[#DC2626] dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>Sign Out</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <OfflineSyncBanner />

        <main id="main-content" tabIndex={-1} className="flex-1 w-full max-w-[1440px] mx-auto px-4 md:px-6 py-5 pb-24 md:pb-8 focus:outline-none">
          {children}
        </main>
      </div>

      <BottomNav />

      {/* Mobile Floating Minimal Quick-Add "+" Button */}
      <button
        type="button"
        onClick={() => setShowMinimalQuickAdd(true)}
        aria-label="Quick add expense"
        title="Quick add expense"
        className="md:hidden fixed right-4 bottom-20 z-40 h-13 w-13 rounded-full bg-[#4F46E5] hover:bg-indigo-700 text-white shadow-lg shadow-indigo-600/30 flex items-center justify-center transition-transform active:scale-95 min-h-[44px] min-w-[44px]"
      >
        <Plus className="h-6 w-6" />
      </button>

      {/* Mobile Quick Add Modal (full desktop form fields) */}
      <Modal
        isOpen={showMinimalQuickAdd}
        onClose={() => setShowMinimalQuickAdd(false)}
        title="Quick Expense"
      >
        <TransactionForm
          key={`mobile-quick-add-${showMinimalQuickAdd}`}
          initialType="expense"
          onSuccess={() => setShowMinimalQuickAdd(false)}
          onCancel={() => setShowMinimalQuickAdd(false)}
        />
      </Modal>

      {/* Single Global Quick Add Slide-Over Drawer */}
      <Modal
        isOpen={showQuickAdd}
        onClose={() => {
          setShowQuickAdd(false)
          setQuickAddAutoVoice(false)
        }}
        title="Quick Add Transaction"
        variant="drawer"
      >
        <TransactionForm
          key={`quick-add-${quickAddType}-${quickAddAutoVoice}-${showQuickAdd}`}
          initialType={quickAddType}
          autoStartVoice={quickAddAutoVoice}
          onSuccess={() => {
            setShowQuickAdd(false)
            setQuickAddAutoVoice(false)
          }}
          onCancel={() => {
            setShowQuickAdd(false)
            setQuickAddAutoVoice(false)
          }}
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
