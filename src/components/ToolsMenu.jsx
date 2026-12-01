import { useState, useRef, useEffect } from 'react'
import { ChevronDown, Wrench } from 'lucide-react'

/**
 * Accessible dropdown menu used to group secondary analysis/import tools
 * behind a single clean trigger next to a page's primary CTA.
 */
export default function ToolsMenu({ label = 'Tools', icon: TriggerIcon = Wrench, items = [], align = 'right' }) {
  const [open, setOpen] = useState(false)
  const containerRef = useRef(null)

  useEffect(() => {
    if (!open) return undefined
    const handleOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false)
      }
    }
    const handleKey = (e) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', handleOutside)
    document.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('mousedown', handleOutside)
      document.removeEventListener('keydown', handleKey)
    }
  }, [open])

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="menu"
        aria-expanded={open}
        className="btn-secondary text-xs py-2 px-3 inline-flex items-center gap-1.5"
      >
        <TriggerIcon className="h-3.5 w-3.5 text-slate-600 dark:text-slate-300" />
        <span>{label}</span>
        <ChevronDown className={`h-3.5 w-3.5 text-slate-500 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div
          role="menu"
          className={`absolute ${align === 'left' ? 'left-0' : 'right-0'} mt-2 w-60 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-xl z-40 py-1.5`}
        >
          {items.map((item, idx) => {
            if (item.divider) {
              return <div key={`div-${idx}`} className="my-1 border-t border-slate-100 dark:border-slate-800" />
            }
            const Icon = item.icon
            return (
              <button
                key={item.label}
                type="button"
                role="menuitem"
                disabled={item.disabled}
                onClick={() => {
                  setOpen(false)
                  item.onClick?.()
                }}
                className="w-full px-3.5 py-2.5 text-left text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 flex items-center gap-2.5 transition-colors"
                title={item.title}
              >
                {Icon && <Icon className={`h-4 w-4 flex-shrink-0 ${item.iconClass || 'text-slate-500 dark:text-slate-400'}`} />}
                <div className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{item.label}</span>
                  {item.hint && (
                    <span className="block text-[10px] text-slate-500 dark:text-slate-400 truncate">{item.hint}</span>
                  )}
                </div>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
