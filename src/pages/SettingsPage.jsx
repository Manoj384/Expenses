import { useState } from 'react'
import Layout from '../components/Layout'
import { PageHeader, TabNavigation } from '../components/DesignSystem'
import CategoryManager from '../components/CategoryManager'
import PaymentMethodManager from '../components/PaymentMethodManager'
import { supabase } from '../lib/supabaseClient'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { useTheme } from '../context/ThemeContext'
import { useCurrency } from '../context/CurrencyContext'
import { useAdmin } from '../context/AdminContext'
import { useDesktopMode } from '../context/DesktopModeContext'
import { isAiPrivacyConsentEnabled, setAiPrivacyConsent } from '../utils/aiPrivacy'
import {
  User,
  Tag,
  CreditCard,
  Shield,
  Database,
  Sun,
  Moon,
  Lock,
  Unlock,
  Keyboard,
  Sparkles,
  LogOut,
  Fingerprint,
  Monitor,
  Smartphone,
} from 'lucide-react'

const TABS = [
  { id: 'general', label: 'Preferences & Account', icon: User },
  { id: 'categories', label: 'Categories', icon: Tag },
  { id: 'methods', label: 'Payment Methods', icon: CreditCard },
  { id: 'security', label: 'Security & Locks', icon: Shield },
  { id: 'backup', label: 'Backup & Recovery', icon: Database },
]

export default function SettingsPage() {
  const { user, displayName, logout } = useAuth()
  const toast = useToast()
  const { isDark, toggleTheme } = useTheme()
  const { isDesktopSite, toggleDesktopSite } = useDesktopMode()
  const { currency, setCurrencyCode, CURRENCIES } = useCurrency()
  const { isAdmin, exitAdmin, hasPin } = useAdmin()
  const [activeTab, setActiveTab] = useState('general')
  const [aiConsent, setAiConsent] = useState(() => isAiPrivacyConsentEnabled())
  const [profileName, setProfileName] = useState(() => user?.user_metadata?.full_name || (displayName !== 'there' ? displayName : ''))
  const [savingProfile, setSavingProfile] = useState(false)

  const handleSaveProfileName = async (e) => {
    e.preventDefault()
    const clean = profileName.trim()
    if (!clean) {
      toast.warning('Please enter a display name.')
      return
    }
    if (!supabase?.auth) return
    setSavingProfile(true)
    try {
      const { error } = await supabase.auth.updateUser({ data: { full_name: clean } })
      if (error) throw error
      toast.success('Display name updated!')
    } catch (err) {
      toast.error(err?.message || 'Unable to update display name.')
    } finally {
      setSavingProfile(false)
    }
  }

  const handleToggleAiConsent = () => {
    const next = !aiConsent
    setAiPrivacyConsent(next)
    setAiConsent(next)
  }

  return (
    <Layout title="Settings & Administration">
      <PageHeader
        title="Settings & Administration"
        description="Manage account preferences, display modes, categories, payment methods, privacy, and backups"
      />

      <TabNavigation
        tabs={TABS}
        activeTab={activeTab}
        onChange={setActiveTab}
        ariaLabel="Settings sections"
      />

      {activeTab === 'general' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="card space-y-4">
            <h3 className="text-base font-semibold text-[#0F172A] dark:text-[#F8FAFC] flex items-center gap-2">
              <User className="h-4 w-4 text-[#4F46E5] dark:text-indigo-400" /> Account Profile
            </h3>
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
              <p className="text-xs text-slate-500 dark:text-slate-400">Signed in as</p>
              <p className="text-sm font-semibold text-slate-900 dark:text-white mt-0.5 break-all">
                {user?.email || 'Authenticated User'}
              </p>
            </div>
            <form onSubmit={handleSaveProfileName} className="space-y-2">
              <label htmlFor="profile-display-name" className="text-xs font-semibold text-slate-700 dark:text-slate-300 block">
                Display Name
              </label>
              <div className="flex gap-2">
                <input
                  id="profile-display-name"
                  type="text"
                  maxLength={80}
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                  placeholder="Your preferred name"
                  className="input-field text-xs flex-1"
                />
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="btn-primary text-xs px-3.5 py-2 whitespace-nowrap"
                >
                  {savingProfile ? 'Saving...' : 'Save Name'}
                </button>
              </div>
            </form>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => window.dispatchEvent(new CustomEvent('open-onboarding-modal'))}
                className="btn-secondary text-xs py-2 px-3 inline-flex items-center gap-1.5"
              >
                <Sparkles className="h-3.5 w-3.5 text-amber-500" /> Launch Onboarding Tour
              </button>
              <button
                type="button"
                onClick={() => window.dispatchEvent(new CustomEvent('open-shortcuts-modal'))}
                className="btn-secondary text-xs py-2 px-3 inline-flex items-center gap-1.5"
              >
                <Keyboard className="h-3.5 w-3.5 text-blue-500" /> Keyboard Shortcuts
              </button>
              <button
                type="button"
                onClick={logout}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 dark:text-red-300 dark:bg-red-950/40 dark:hover:bg-red-950/60 transition-colors"
              >
                <LogOut className="h-3.5 w-3.5" /> Sign Out
              </button>
            </div>
          </div>

          <div className="card space-y-4">
            <h3 className="text-base font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Display &amp; Currency</h3>
            <div className="flex items-center justify-between p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-white">Appearance Theme</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">Switch between Light and Dark mode</p>
              </div>
              <button
                type="button"
                onClick={toggleTheme}
                className="btn-secondary text-xs py-2 px-3 inline-flex items-center gap-1.5"
              >
                {isDark ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4 text-slate-700" />}
                <span>{isDark ? 'Switch to Light' : 'Switch to Dark'}</span>
              </button>
            </div>

            <div className="flex items-center justify-between p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-white">Desktop Site Mode</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">Force full 1280px desktop layout on any screen</p>
              </div>
              <button
                type="button"
                onClick={toggleDesktopSite}
                className="btn-secondary text-xs py-2 px-3 inline-flex items-center gap-1.5"
              >
                {isDesktopSite ? <Smartphone className="h-4 w-4 text-blue-600" /> : <Monitor className="h-4 w-4 text-slate-700 dark:text-slate-200" />}
                <span>{isDesktopSite ? 'Switch to Mobile view' : 'Switch to Desktop site'}</span>
              </button>
            </div>

            <div className="flex items-center justify-between p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 gap-3">
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-white">AI Financial Privacy Consent</p>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  When OFF, only your question is sent to ai-gateway; live financial telemetry stays on device.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={aiConsent}
                onClick={handleToggleAiConsent}
                className={`px-3 py-2 rounded-xl text-xs font-bold transition-colors shrink-0 ${
                  aiConsent
                    ? 'bg-emerald-700 text-white hover:bg-emerald-800'
                    : 'bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-300 dark:hover:bg-slate-600'
                }`}
              >
                {aiConsent ? 'Context Sharing: ON' : 'Context Sharing: OFF'}
              </button>
            </div>

            <div>
              <label htmlFor="settings-currency" className="label text-xs">Display Currency</label>
              <select
                id="settings-currency"
                value={currency?.code || 'INR'}
                onChange={(e) => setCurrencyCode(e.target.value)}
                className="input-field text-sm"
              >
                {(CURRENCIES || []).map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.symbol} — {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'categories' && (
        <div className="card">
          <CategoryManager />
        </div>
      )}

      {activeTab === 'methods' && (
        <div className="card">
          <PaymentMethodManager onAdminRequest={() => window.dispatchEvent(new CustomEvent('open-admin-modal'))} />
        </div>
      )}

      {activeTab === 'security' && (
        <div className="card max-w-2xl space-y-4">
          <h3 className="text-base font-semibold text-[#0F172A] dark:text-[#F8FAFC] flex items-center gap-2">
            <Shield className="h-4 w-4 text-[#15803D] dark:text-emerald-400" /> Privacy &amp; Admin Protection
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Admin Mode guards destructive account edits and payment method mutations with your PBKDF2-protected PIN.
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            {isAdmin ? (
              <button
                type="button"
                onClick={exitAdmin}
                className="btn-secondary text-xs py-2 px-3.5 inline-flex items-center gap-1.5 text-amber-700"
              >
                <Unlock className="h-4 w-4" /> Lock Admin Mode Now
              </button>
            ) : (
              <button
                type="button"
                onClick={() => window.dispatchEvent(new CustomEvent('open-admin-modal'))}
                className="btn-primary text-xs py-2 px-3.5 inline-flex items-center gap-1.5"
              >
                <Lock className="h-4 w-4" /> {hasPin ? 'Unlock Admin Mode / Manage PIN' : 'Configure Admin PIN'}
              </button>
            )}

            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent('open-app-lock'))}
              className="btn-secondary text-xs py-2 px-3.5 inline-flex items-center gap-1.5"
            >
              <Fingerprint className="h-4 w-4 text-indigo-600" /> Trigger App Screen Lock
            </button>
          </div>
        </div>
      )}

      {activeTab === 'backup' && (
        <div className="card max-w-2xl space-y-4">
          <h3 className="text-base font-semibold text-[#0F172A] dark:text-[#F8FAFC] flex items-center gap-2">
            <Database className="h-4 w-4 text-[#4F46E5] dark:text-indigo-400" /> Backup, Restore &amp; Data Ownership
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Export AES-encrypted or JSON snapshots of your entire ledger, restore with non-destructive merge or clean replace, and keep offline recovery snapshots safe.
          </p>
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('open-backup-modal'))}
            className="btn-primary text-xs py-2.5 px-4 inline-flex items-center gap-2"
          >
            <Database className="h-4 w-4" /> Open Backup & Restore Manager
          </button>
        </div>
      )}
    </Layout>
  )
}
