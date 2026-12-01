import { useEffect, useId, useRef } from 'react'
import { X } from 'lucide-react'

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'

export default function Modal({
  isOpen,
  onClose,
  title,
  children,
  maxWidth = 'max-w-lg',
  isEmbedded = false,
  variant = 'modal',
  closeOnBackdropClick = true,
}) {
  const titleId = useId()
  const panelRef = useRef(null)
  const previousFocusRef = useRef(null)

  // Handle Escape + Focus Trap + Focus Restore
  useEffect(() => {
    if (!isOpen || isEmbedded) return

    previousFocusRef.current = document.activeElement

    const focusTimer = requestAnimationFrame(() => {
      const panel = panelRef.current
      if (!panel) return
      const focusable = panel.querySelectorAll(FOCUSABLE_SELECTOR)
      if (focusable.length > 0) {
        focusable[0].focus()
      } else {
        panel.focus()
      }
    })

    const handleKey = (e) => {
      if (e.key === 'Escape') {
        onClose()
        return
      }
      if (e.key === 'Tab' && panelRef.current) {
        const focusable = Array.from(panelRef.current.querySelectorAll(FOCUSABLE_SELECTOR)).filter(
          (el) => el.offsetParent !== null || el === document.activeElement
        )
        if (focusable.length === 0) {
          e.preventDefault()
          return
        }
        const first = focusable[0]
        const last = focusable[focusable.length - 1]
        if (e.shiftKey) {
          if (document.activeElement === first || !panelRef.current.contains(document.activeElement)) {
            e.preventDefault()
            last.focus()
          }
        } else if (document.activeElement === last || !panelRef.current.contains(document.activeElement)) {
          e.preventDefault()
          first.focus()
        }
      }
    }

    document.addEventListener('keydown', handleKey)
    return () => {
      cancelAnimationFrame(focusTimer)
      document.removeEventListener('keydown', handleKey)
      if (previousFocusRef.current && typeof previousFocusRef.current.focus === 'function') {
        previousFocusRef.current.focus()
      }
    }
  }, [isOpen, onClose, isEmbedded])

  // Prevent body scroll when modal is open
  useEffect(() => {
    if (isOpen && !isEmbedded) {
      document.body.style.overflow = 'hidden'
    } else {
      document.body.style.overflow = ''
    }
    return () => { document.body.style.overflow = '' }
  }, [isOpen, isEmbedded])

  if (!isOpen) return null
  if (isEmbedded) return <div className="w-full">{children}</div>

  const isDrawer = variant === 'drawer'

  return (
    <div
      className={`fixed inset-0 z-50 flex ${isDrawer ? 'justify-end' : 'items-center justify-center p-4'}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/50 backdrop-blur-sm transition-opacity duration-200 ease-out"
        onClick={closeOnBackdropClick ? onClose : undefined}
        aria-hidden="true"
      />

      {/* Modal / Slide-Over Drawer Panel */}
      <div
        ref={panelRef}
        tabIndex={-1}
        className={`relative bg-white dark:bg-slate-900 dark:border dark:border-slate-800 text-gray-900 dark:text-slate-100 shadow-2xl w-full flex flex-col focus:outline-hidden ${
          isDrawer
            ? `${maxWidth === 'max-w-lg' ? 'max-w-md sm:max-w-lg' : maxWidth} h-full sm:rounded-l-2xl border-l border-slate-200 dark:border-slate-800 animate-in slide-in-from-right duration-200 ease-out`
            : `${maxWidth} rounded-3xl sm:rounded-2xl max-h-[92vh] sm:max-h-[90vh] animate-in fade-in zoom-in-95 duration-150`
        }`}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 dark:border-slate-800 flex-shrink-0">
          <h2 id={titleId} className="text-lg font-bold text-gray-900 dark:text-white">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-gray-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-300 hover:text-gray-700 dark:hover:text-white transition-colors min-h-[44px] min-w-[44px] inline-flex items-center justify-center"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto flex-1 px-5 sm:px-6 py-4 sm:py-5">
          {children}
        </div>
      </div>
    </div>
  )
}
