import { Link, useLocation } from 'react-router-dom'
import { Wallet, LogOut, X, Monitor, Smartphone } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useDesktopMode } from '../context/DesktopModeContext'
import {
  PRIMARY_NAVIGATION,
  SECONDARY_NAVIGATION,
  isNavItemActive,
} from '../config/navigation'

export default function Sidebar({ isOpen = false, onClose = () => {} }) {
  const { user, logout } = useAuth()
  const { isDesktopSite, toggleDesktopSite } = useDesktopMode()
  const location = useLocation()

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

  const renderNavLink = (item) => {
    const Icon = item.icon
    const active = isNavItemActive(item, location.pathname)
    return (
      <Link
        key={item.id}
        to={item.to}
        onClick={() => onClose && onClose()}
        className={`flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all duration-150 ${
          active
            ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 font-semibold shadow-2xs'
            : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 hover:text-slate-900 dark:hover:bg-slate-800/70 dark:hover:text-white'
        }`}
      >
        <Icon className="h-4 w-4 flex-shrink-0" />
        <div className="min-w-0">
          <p className="text-xs font-semibold leading-tight truncate">{item.label}</p>
          <p className="text-[10px] text-slate-400 dark:text-slate-500 truncate mt-0.5">{item.subtitle}</p>
        </div>
      </Link>
    )
  }

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white dark:bg-slate-900 overflow-y-auto">
      {/* Header / Brand */}
      <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-center gap-3">
          <div className="bg-slate-900 dark:bg-blue-600 rounded-xl p-2 shadow-xs">
            <Wallet className="h-5 w-5 text-white" />
          </div>
          <div>
            <h1 className="font-extrabold tracking-tight text-slate-900 dark:text-white text-sm leading-tight">
              FINANCE OS
            </h1>
            <p className="text-[11px] text-slate-400">Personal Intelligence</p>
          </div>
        </div>

        <button
          onClick={onClose}
          className="md:hidden p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          aria-label="Close Sidebar"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Primary 6 Sections */}
      <nav className="flex-1 px-3 py-4 space-y-1" aria-label="Primary navigation">
        <div className="px-2 pb-1.5">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
            Workspace
          </span>
        </div>

        <div className="space-y-1">{PRIMARY_NAVIGATION.map(renderNavLink)}</div>

        {/* Secondary Settings Section */}
        <div className="pt-4 mt-4 border-t border-slate-100 dark:border-slate-800/80 space-y-1">
          <div className="px-2 pb-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              System
            </span>
          </div>
          {SECONDARY_NAVIGATION.map(renderNavLink)}

          <button
            type="button"
            onClick={handleToggleDesktopSite}
            className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all duration-150 text-left ${
              isDesktopSite
                ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 font-semibold'
                : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 hover:text-slate-900 dark:hover:bg-slate-800/70 dark:hover:text-white'
            }`}
            aria-pressed={isDesktopSite}
          >
            {isDesktopSite ? <Smartphone className="h-4 w-4 flex-shrink-0" /> : <Monitor className="h-4 w-4 flex-shrink-0" />}
            <div className="min-w-0">
              <p className="text-xs font-semibold leading-tight truncate">
                {isDesktopSite ? 'Switch to Mobile view' : 'Switch to Desktop site'}
              </p>
              <p className="text-[10px] text-slate-400 dark:text-slate-500 truncate mt-0.5">
                {isDesktopSite ? 'Restore responsive layout' : 'Full 1280px desktop layout'}
              </p>
            </div>
          </button>
        </div>
      </nav>

      {/* Account Footer */}
      <div className="px-3 py-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
        <div className="min-w-0 px-2">
          <p className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold">Signed In</p>
          <p className="text-xs font-medium text-slate-700 dark:text-slate-300 truncate">
            {user?.email || 'Account'}
          </p>
        </div>
        <button
          onClick={handleLogout}
          className="p-2 rounded-xl text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors"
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
      {/* Desktop Fixed Sidebar */}
      <aside className="hidden md:flex flex-col w-64 border-r border-slate-200/80 dark:border-slate-800 flex-shrink-0 h-screen sticky top-0 z-30">
        {sidebarContent}
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {isOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div className="fixed inset-0 bg-black/50 backdrop-blur-xs" onClick={onClose} aria-hidden="true" />
          <aside className="relative w-72 max-w-[82vw] h-full shadow-2xl z-10 flex flex-col">
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  )
}
