import { useState, useEffect } from 'react'
import { Link, useLocation } from 'react-router-dom'
import {
  PRIMARY_NAVIGATION,
  SECONDARY_NAVIGATION,
  isNavItemActive,
} from '../config/navigation'
import { MoreHorizontal, X, Monitor, Smartphone } from 'lucide-react'
import { useDesktopMode } from '../context/DesktopModeContext'

export default function BottomNav() {
  const location = useLocation()
  const [moreOpen, setMoreOpen] = useState(false)
  const { isDesktopSite, toggleDesktopSite } = useDesktopMode()

  const mobileItems = PRIMARY_NAVIGATION.filter((item) => item.showInMobile)
  const moreItems = [
    ...PRIMARY_NAVIGATION.filter((item) => !item.showInMobile),
    ...SECONDARY_NAVIGATION,
  ]
  const isMoreActive = moreItems.some((item) => isNavItemActive(item, location.pathname))

  useEffect(() => {
    setMoreOpen(false)
  }, [location.pathname])

  useEffect(() => {
    if (!moreOpen) return
    const onKey = (e) => {
      if (e.key === 'Escape') setMoreOpen(false)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [moreOpen])

  return (
    <>
      <nav
        className="md:hidden fixed bottom-0 left-0 right-0 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200/80 dark:border-slate-800 z-40 safe-area-bottom shadow-lg"
        aria-label="Bottom navigation"
      >
        <div className="flex items-center justify-around px-1 py-1">
          {mobileItems.map((item) => {
            const Icon = item.icon
            const active = isNavItemActive(item, location.pathname)
            return (
              <Link
                key={item.id}
                to={item.to}
                aria-current={active ? 'page' : undefined}
                className={`flex flex-col items-center justify-center min-h-[44px] min-w-[44px] py-1 px-1.5 rounded-xl text-[11px] font-semibold transition-colors ${
                  active
                    ? 'text-blue-600 dark:text-blue-400 font-bold'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Icon className="h-5 w-5 mb-0.5" />
                <span className="truncate max-w-[58px]">{item.mobileLabel}</span>
              </Link>
            )
          })}

          <button
            type="button"
            onClick={() => setMoreOpen((prev) => !prev)}
            aria-expanded={moreOpen}
            aria-label="More navigation options"
            className={`flex flex-col items-center justify-center min-h-[44px] min-w-[44px] py-1 px-1.5 rounded-xl text-[11px] font-semibold transition-colors ${
              moreOpen || isMoreActive
                ? 'text-blue-600 dark:text-blue-400 font-bold'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <MoreHorizontal className="h-5 w-5 mb-0.5" />
            <span>More</span>
          </button>
        </div>
      </nav>

      {moreOpen && (
        <div
          className="md:hidden fixed inset-0 z-50 flex flex-col justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="More navigation menu"
        >
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            onClick={() => setMoreOpen(false)}
            aria-hidden="true"
          />
          <div className="relative bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 rounded-t-2xl p-4 pb-8 shadow-2xl space-y-2 z-10">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">More Tools & Settings</h3>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                aria-label="Close more menu"
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {moreItems.map((item) => {
              const Icon = item.icon
              const active = isNavItemActive(item, location.pathname)
              return (
                <Link
                  key={item.id}
                  to={item.to}
                  aria-current={active ? 'page' : undefined}
                  onClick={() => setMoreOpen(false)}
                  className={`flex items-center gap-3 px-3.5 py-3 min-h-[44px] rounded-xl transition-colors ${
                    active
                      ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 font-semibold'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="h-5 w-5 flex-shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold">{item.label}</p>
                    <p className="text-xs text-slate-600 dark:text-slate-400">{item.subtitle}</p>
                  </div>
                </Link>
              )
            })}

            <button
              type="button"
              onClick={() => {
                setMoreOpen(false)
                toggleDesktopSite()
              }}
              className="w-full flex items-center gap-3 px-3.5 py-3 min-h-[44px] rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors text-left"
            >
              {isDesktopSite ? <Smartphone className="h-5 w-5 flex-shrink-0" /> : <Monitor className="h-5 w-5 flex-shrink-0" />}
              <div className="min-w-0">
                <p className="text-sm font-semibold">
                  {isDesktopSite ? 'Switch to Mobile view' : 'Switch to Desktop site'}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  {isDesktopSite ? 'Restore responsive mobile layout' : 'Use full 1280px desktop layout'}
                </p>
              </div>
            </button>
          </div>
        </div>
      )}
    </>
  )
}
