import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import {
  Wallet,
  LogOut,
  X,
  Monitor,
  Smartphone,
  Search,
  Sun,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useTheme } from '../context/ThemeContext'
import { useDesktopMode } from '../context/DesktopModeContext'
import {
  PRIMARY_NAVIGATION,
  SECONDARY_NAVIGATION,
  isNavItemActive,
} from '../config/navigation'

const COLLAPSE_KEY = 'ft_sidebar_collapsed'

export default function Sidebar({ isOpen = false, onClose = () => {} }) {
  const { user, logout } = useAuth()
  const { isDark, toggleTheme } = useTheme()
  const { isDesktopSite, toggleDesktopSite } = useDesktopMode()
  const location = useLocation()

  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(COLLAPSE_KEY) === 'true'
    } catch {
      return false
    }
  })

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev
      try {
        localStorage.setItem(COLLAPSE_KEY, String(next))
      } catch {}
      return next
    })
  }

  const handleOpenSearch = () => {
    if (onClose) onClose()
    window.dispatchEvent(new CustomEvent('open-command-palette'))
  }

  const handleToggleDesktopSite = () => {
    if (onClose) onClose()
    toggleDesktopSite()
  }

  const handleLogout = async () => {
    try {
      if (onClose) onClose()
      await logout()
    } catch {}
  }

  const userInitial = (user?.user_metadata?.display_name || user?.email || 'U')
    .charAt(0)
    .toUpperCase()

  const renderNavLink = (item, isCompact = false) => {
    const Icon = item.icon
    const active = isNavItemActive(item, location.pathname)
    return (
      <Link
        key={item.id}
        to={item.to}
        onClick={() => onClose && onClose()}
        aria-current={active ? 'page' : undefined}
        title={isCompact ? item.label : undefined}
        aria-label={isCompact ? item.label : undefined}
        className={`flex items-center ${isCompact ? 'justify-center px-2' : 'gap-3 px-3'} py-2 min-h-[44px] rounded-xl text-[13px] transition-colors duration-150 ${
          active
            ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 font-semibold'
            : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 hover:text-slate-900 dark:hover:bg-slate-800/70 dark:hover:text-white font-medium'
        }`}
      >
        <Icon className="h-4 w-4 flex-shrink-0" />
        {!isCompact && <span className="truncate">{item.label}</span>}
      </Link>
    )
  }

  const buildSidebarContent = (isCompact) => (
    <div className="flex flex-col h-full bg-white dark:bg-[#111827] overflow-y-auto">
      {/* Brand Header */}
      <div className={`flex items-center ${isCompact ? 'justify-center px-3' : 'justify-between px-4'} h-16 border-b border-slate-200 dark:border-slate-800 flex-shrink-0`}>
        {!isCompact ? (
          <Link to="/" onClick={() => onClose && onClose()} className="flex items-center gap-2.5 min-w-0">
            <div className="bg-slate-900 dark:bg-blue-600 rounded-xl p-2 flex-shrink-0">
              <Wallet className="h-4 w-4 text-white" />
            </div>
            <div className="min-w-0">
              <p className="font-bold tracking-tight text-slate-900 dark:text-slate-50 text-sm leading-none">
                FINANCE OS
              </p>
              <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1 leading-none">
                Wealth &amp; Cashflow
              </p>
            </div>
          </Link>
        ) : (
          <Link
            to="/"
            title="Finance OS"
            aria-label="Finance OS Home"
            className="bg-slate-900 dark:bg-blue-600 rounded-xl p-2"
          >
            <Wallet className="h-4 w-4 text-white" />
          </Link>
        )}

        {!isCompact && (
          <button
            type="button"
            onClick={toggleCollapsed}
            className="hidden md:inline-flex p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            title="Collapse sidebar"
            aria-label="Collapse sidebar"
          >
            <PanelLeftClose className="h-4 w-4" />
          </button>
        )}

        <button
          type="button"
          onClick={onClose}
          className="md:hidden p-2 rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors min-h-[40px] min-w-[40px] flex items-center justify-center"
          aria-label="Close Sidebar"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {isCompact && (
        <div className="hidden md:flex justify-center pt-2 px-2">
          <button
            type="button"
            onClick={toggleCollapsed}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            title="Expand sidebar"
            aria-label="Expand sidebar"
          >
            <PanelLeftOpen className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Primary Navigation */}
      <nav className="flex-1 px-3 py-4 space-y-1" aria-label="Primary navigation">
        {!isCompact && (
          <div className="px-2 pb-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Workspace
            </span>
          </div>
        )}

        <div className="space-y-0.5">{PRIMARY_NAVIGATION.map((item) => renderNavLink(item, isCompact))}</div>

        {/* System Section: Settings, Search, Dark Theme, Switch to Desktop Site */}
        <div className="pt-4 mt-4 border-t border-slate-200 dark:border-slate-800 space-y-0.5">
          {!isCompact && (
            <div className="px-2 pb-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                System
              </span>
            </div>
          )}

          {SECONDARY_NAVIGATION.map((item) => renderNavLink(item, isCompact))}

          <button
            type="button"
            onClick={handleOpenSearch}
            title={isCompact ? 'Search (⌘K)' : undefined}
            aria-label={isCompact ? 'Search' : undefined}
            className={`w-full flex items-center ${isCompact ? 'justify-center px-2' : 'justify-between px-3'} py-2 min-h-[44px] rounded-xl text-[13px] font-medium transition-colors duration-150 text-left text-slate-600 dark:text-slate-300 hover:bg-slate-50 hover:text-slate-900 dark:hover:bg-slate-800/70 dark:hover:text-white`}
          >
            <span className="flex items-center gap-3 min-w-0">
              <Search className="h-4 w-4 flex-shrink-0" />
              {!isCompact && <span className="truncate">Search</span>}
            </span>
            {!isCompact && (
              <kbd className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700 rounded px-1.5 py-0.5">
                ⌘K
              </kbd>
            )}
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            title={isCompact ? (isDark ? 'Light Theme' : 'Dark Theme') : undefined}
            aria-label={isCompact ? (isDark ? 'Light Theme' : 'Dark Theme') : undefined}
            className={`w-full flex items-center ${isCompact ? 'justify-center px-2' : 'gap-3 px-3'} py-2 min-h-[44px] rounded-xl text-[13px] font-medium transition-colors duration-150 text-left text-slate-600 dark:text-slate-300 hover:bg-slate-50 hover:text-slate-900 dark:hover:bg-slate-800/70 dark:hover:text-white`}
          >
            {isDark ? (
              <Sun className="h-4 w-4 flex-shrink-0 text-amber-400" />
            ) : (
              <Moon className="h-4 w-4 flex-shrink-0" />
            )}
            {!isCompact && <span className="truncate">{isDark ? 'Light Theme' : 'Dark Theme'}</span>}
          </button>

          <button
            type="button"
            onClick={handleToggleDesktopSite}
            title={isCompact ? (isDesktopSite ? 'Switch to Mobile view' : 'Switch to Desktop site') : undefined}
            aria-label={isCompact ? (isDesktopSite ? 'Switch to Mobile view' : 'Switch to Desktop site') : undefined}
            aria-pressed={isDesktopSite}
            className={`w-full flex items-center ${isCompact ? 'justify-center px-2' : 'gap-3 px-3'} py-2 min-h-[44px] rounded-xl text-[13px] transition-colors duration-150 text-left ${
              isDesktopSite
                ? 'bg-indigo-50 text-[#4F46E5] dark:bg-indigo-950/60 dark:text-indigo-300 font-semibold'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 hover:text-slate-900 dark:hover:bg-slate-800/70 dark:hover:text-white font-medium'
            }`}
          >
            {isDesktopSite ? (
              <Smartphone className="h-4 w-4 flex-shrink-0" />
            ) : (
              <Monitor className="h-4 w-4 flex-shrink-0" />
            )}
            {!isCompact && (
              <span className="truncate">
                {isDesktopSite ? 'Switch to Mobile view' : 'Switch to Desktop site'}
              </span>
            )}
          </button>
        </div>
      </nav>

      {/* Account Footer */}
      <div className={`px-3 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center ${isCompact ? 'flex-col gap-2' : 'justify-between gap-2'}`}>
        <div className={`flex items-center gap-2.5 min-w-0 ${isCompact ? '' : 'px-1'}`}>
          <div className="h-8 w-8 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-[#4F46E5] dark:text-indigo-300 text-xs font-bold flex items-center justify-center flex-shrink-0 border border-indigo-200/70 dark:border-indigo-800/60">
            {userInitial}
          </div>
          {!isCompact && (
            <div className="min-w-0">
              <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium leading-none">
                Signed in
              </p>
              <p className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate mt-1">
                {user?.email || 'Account'}
              </p>
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="p-2 rounded-xl text-slate-600 dark:text-slate-300 hover:text-[#DC2626] dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors min-h-[40px] min-w-[40px] inline-flex items-center justify-center flex-shrink-0"
          title="Sign Out"
          aria-label="Sign Out"
        >
          <LogOut className="h-4 w-4" />
        </button>
      </div>
    </div>
  )

  return (
    <>
      {/* Desktop Fixed Sidebar (~245px expanded, 72px collapsed) */}
      <aside
        className={`hidden md:flex flex-col ${collapsed ? 'w-[72px]' : 'w-[245px]'} border-r border-slate-200 dark:border-slate-800 flex-shrink-0 h-screen sticky top-0 z-30 transition-[width] duration-150`}
      >
        {buildSidebarContent(collapsed)}
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {isOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div className="fixed inset-0 bg-black/50 backdrop-blur-xs" onClick={onClose} aria-hidden="true" />
          <aside className="relative w-72 max-w-[82vw] h-full shadow-2xl z-10 flex flex-col">
            {buildSidebarContent(false)}
          </aside>
        </div>
      )}
    </>
  )
}
