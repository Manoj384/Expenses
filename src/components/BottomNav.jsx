import { Link, useLocation } from 'react-router-dom'
import { PRIMARY_NAVIGATION, isNavItemActive } from '../config/navigation'

export default function BottomNav() {
  const location = useLocation()
  const mobileItems = PRIMARY_NAVIGATION.filter((item) => item.showInMobile)

  return (
    <nav
      className="md:hidden fixed bottom-0 left-0 right-0 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200/80 dark:border-slate-800 z-40 safe-area-bottom shadow-lg"
      aria-label="Bottom navigation"
    >
      <div className="flex items-center justify-around px-1.5 py-1.5">
        {mobileItems.map((item) => {
          const Icon = item.icon
          const active = isNavItemActive(item, location.pathname)
          return (
            <Link
              key={item.id}
              to={item.to}
              className={`flex flex-col items-center justify-center py-1 px-2 rounded-xl text-[10px] font-semibold transition-colors ${
                active
                  ? 'text-blue-600 dark:text-blue-400 font-bold'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Icon className="h-5 w-5 mb-0.5" />
              <span className="truncate max-w-[60px]">{item.mobileLabel}</span>
            </Link>
          )
        })}
      </div>
    </nav>
  )
}
