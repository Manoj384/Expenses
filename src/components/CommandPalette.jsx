import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTheme } from '../context/ThemeContext'
import {
  Search,
  LayoutDashboard,
  ArrowLeftRight,
  LineChart,
  History,
  TrendingUp,
  CreditCard,
  BarChart2,
  Landmark,
  Target,
  Zap,
  Calculator,
  Users,
  CalendarDays,
  Calendar,
  Clock,
  Receipt,
  Sun,
  Moon,
  Sparkles,
  FileSpreadsheet,
  Flame,
  Skull,
  Lock,
  ShieldAlert,
  Mic,
  SunMedium,
} from 'lucide-react'

const ACTIONS = [
  { id: 'dash', label: 'Dashboard & Cockpit', category: 'Navigation', icon: LayoutDashboard, path: '/' },
  { id: 'autopilot', label: 'Autonomous AI Financial Auto-Pilot (Morning Briefing & WhatsApp)', category: 'AI Tools', icon: SunMedium, customEvent: 'open-autopilot-digest' },
  { id: 'voice', label: 'Smart Voice Conversational Assistant (2-Way Speech Companion)', category: 'AI Tools', icon: Mic, customEvent: 'open-voice-companion' },
  { id: 'sentinel', label: 'AI Spending Anomaly & Duplicate Charge Sentinel', category: 'Security', icon: ShieldAlert, customEvent: 'open-anomaly-sentinel' },
  { id: 'card-opt', label: 'Credit Card Grace Period & 50-Day Float Optimizer', category: 'Cards', icon: CreditCard, customEvent: 'open-card-optimizer' },
  { id: 'lock', label: 'Lock App Screen (Biometrics & Security PIN)', category: 'Security', icon: Lock, customEvent: 'open-app-lock' },
  { id: 'zombie', label: 'Zombie Subscriptions & Digital Leak Detector', category: 'Audit', icon: Skull, customEvent: 'open-subscription-leak' },
  { id: 'fire', label: 'FIRE & Financial Freedom Simulator (Monte Carlo)', category: 'Wealth', icon: Flame, customEvent: 'open-fire-simulator' },
  { id: 'cal', label: 'Financial Dues & Cash Flow Calendar', category: 'Planning', icon: Calendar, customEvent: 'open-calendar-modal' },
  { id: 'reminders', label: 'Reminders & Audio Alarms Hub', category: 'Planning', icon: Clock, path: '/reminders' },
  { id: 'bills', label: 'Recurring Bill Reminders & Autopay', category: 'Planning', icon: Receipt, path: '/bills' },
  { id: 'ai', label: 'Ask AI Financial Advisor & Wealth Copilot', category: 'AI Tools', icon: Sparkles, path: '/ai-copilot' },
  { id: 'mf', label: 'Mutual Funds & Live AMFI NAVs', category: 'Portfolio', icon: LineChart, path: '/mutual-funds' },
  { id: 'income-tax', label: 'Income Tax Regime Planner (Old vs New FY 2026-27)', category: 'Planning', icon: Calculator, customEvent: 'open-tax-planner' },
  { id: 'tax', label: 'Tax & Capital Gains Estimator (LTCG / STCG)', category: 'Tools', icon: Calculator, path: '/mutual-funds' },
  { id: 'networth', label: 'Consolidated Net Worth Hub', category: 'Wealth', icon: Landmark, path: '/net-worth' },
  { id: 'goals', label: 'Financial Goals & Target Trackers', category: 'Planning', icon: Target, path: '/goals' },
  { id: 'budgets', label: 'Budget Caps & Overspend Alerts', category: 'Budgeting', icon: Zap, path: '/budgets' },
  { id: 'split', label: 'Split Bill with Friends & WhatsApp Link', category: 'Tools', icon: Users, path: '/debts' },
  { id: 'splitwise', label: 'Splitwise Group Expenses Manager', category: 'Tools', icon: Users, path: '/splitwise' },
  { id: 'debts', label: 'Debts, EMIs & Money Lent', category: 'Liabilities', icon: CreditCard, path: '/debts' },
  { id: 'debt-opt', label: 'Debt Payoff Optimizer (Snowball vs Avalanche)', category: 'Liabilities', icon: Zap, customEvent: 'open-debt-optimizer' },
  { id: 'statements', label: 'Statements & AI Receipt Multi-Parser', category: 'AI Tools', icon: FileSpreadsheet, path: '/statements' },
  { id: 'sips', label: 'SIP Recurring Schedules', category: 'Investments', icon: TrendingUp, path: '/sips' },
  { id: 'past', label: 'Past Expenses (2024–2026 Archive)', category: 'History', icon: History, path: '/past-expenses' },
  { id: 'txns', label: 'All Transactions & Bank Statement Import', category: 'Records', icon: ArrowLeftRight, path: '/transactions' },
  { id: 'reports', label: 'Analytics Reports & PDF Statements', category: 'Analytics', icon: BarChart2, path: '/reports' },
]

export default function CommandPalette() {
  const [isOpen, setIsOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [selectedIndex, setSelectedIndex] = useState(0)
  const navigate = useNavigate()
  const { toggleTheme, isDark } = useTheme()
  const inputRef = useRef(null)

  // Listen for Ctrl+K or Cmd+K or open-command-palette event
  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault()
        setIsOpen((prev) => !prev)
      } else if (e.key === 'Escape' && isOpen) {
        setIsOpen(false)
      }
    }
    const handleCustomOpen = () => setIsOpen(true)
    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('open-command-palette', handleCustomOpen)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('open-command-palette', handleCustomOpen)
    }
  }, [isOpen])

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 50)
      setSelectedIndex(0)
      setQuery('')
    }
  }, [isOpen])

  const trimmedQuery = query.trim()
  const baseFiltered = ACTIONS.filter((a) =>
    a.label.toLowerCase().includes(trimmedQuery.toLowerCase()) ||
    a.category.toLowerCase().includes(trimmedQuery.toLowerCase())
  )
  const aiCommandOption = trimmedQuery
    ? [
        {
          id: 'ai-run-query',
          label: `Ask / Run with AI Copilot: "${trimmedQuery}"`,
          category: 'AI Copilot Action',
          icon: Sparkles,
          path: `/ai-copilot?tab=assistant&q=${encodeURIComponent(trimmedQuery)}`,
        },
      ]
    : []
  const filtered = [...baseFiltered, ...aiCommandOption]

  const handleSelect = (action) => {
    setIsOpen(false)
    if (action.customEvent) {
      window.dispatchEvent(new CustomEvent(action.customEvent))
    } else if (action.path) {
      navigate(action.path)
    }
  }

  const handleKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setSelectedIndex((prev) => (prev + 1) % (filtered.length || 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setSelectedIndex((prev) => (prev - 1 + filtered.length) % (filtered.length || 1))
    } else if (e.key === 'Enter' && filtered[selectedIndex]) {
      e.preventDefault()
      handleSelect(filtered[selectedIndex])
    }
  }

  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-20 px-4 bg-slate-950/70 backdrop-blur-sm animate-fade-in">
      <div className="w-full max-w-xl bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl overflow-hidden text-slate-100 flex flex-col">
        {/* Search Input */}
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-slate-800">
          <Search className="h-5 w-5 text-slate-400 flex-shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => { setQuery(e.target.value); setSelectedIndex(0) }}
            onKeyDown={handleKeyDown}
            placeholder="Search pages, tools, or type any AI command (e.g. 'Spent 500 on food')..."
            className="w-full bg-transparent text-sm text-white placeholder-slate-400 focus:outline-none"
          />
          <kbd className="hidden sm:inline-block px-2 py-0.5 text-[10px] font-mono bg-slate-800 border border-slate-700 rounded text-slate-400">
            ESC
          </kbd>
        </div>

        {/* Action List */}
        <div className="max-h-80 overflow-y-auto p-2 divide-y divide-slate-800/40 text-xs">
          {filtered.length === 0 ? (
            <div className="p-6 text-center text-slate-400">No matching commands or pages found.</div>
          ) : (
            filtered.map((action, idx) => {
              const Icon = action.icon
              const isSelected = idx === selectedIndex
              return (
                <div
                  key={action.id}
                  onClick={() => handleSelect(action)}
                  onMouseEnter={() => setSelectedIndex(idx)}
                  className={`flex items-center justify-between p-2.5 rounded-xl cursor-pointer transition-colors ${
                    isSelected ? 'bg-emerald-600/20 text-emerald-300 border border-emerald-500/40' : 'hover:bg-slate-800/60 text-slate-300'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div className={`p-2 rounded-lg ${isSelected ? 'bg-emerald-500 text-slate-950 font-bold' : 'bg-slate-800 text-slate-400'}`}>
                      <Icon className="h-4 w-4" />
                    </div>
                    <div>
                      <strong className="block text-white">{action.label}</strong>
                      <span className="text-[10px] text-slate-400">{action.category}</span>
                    </div>
                  </div>
                  <span className="text-[10px] text-slate-400 font-mono">Jump →</span>
                </div>
              )
            })
          )}
        </div>

        {/* Footer info */}
        <div className="bg-slate-950/80 px-4 py-2 border-t border-slate-800 flex items-center justify-between text-[11px] text-slate-400">
          <span>Pro Tip: Press <kbd className="font-mono bg-slate-800 px-1 py-0.5 rounded text-white">Ctrl + K</kbd> anywhere</span>
          <span>⚡ Finance Tracker OS</span>
        </div>
      </div>
    </div>
  )
}
