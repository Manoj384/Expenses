/**
 * Standardized Fintech Design System Primitives (Monarch + Linear inspired)
 * Provides consistent PageHeader, SectionHeader, ChartCard, TabNavigation, ErrorState,
 * FinancialInsightCard, and SearchInput without duplicating visual styles across pages.
 */

import { AlertCircle, Lightbulb, RefreshCw, Search, X } from 'lucide-react'

export function PageHeader({ title, description, badge, actions }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
      <div className="min-w-0">
        <div className="flex items-center gap-2.5 flex-wrap">
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
            {title}
          </h2>
          {badge}
        </div>
        {description && (
          <p className="text-xs sm:text-sm text-[#64748B] dark:text-[#94A3B8] mt-0.5">
            {description}
          </p>
        )}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2 flex-shrink-0">
          {actions}
        </div>
      )}
    </div>
  )
}

export function SectionHeader({ title, subtitle, action }) {
  return (
    <div className="flex items-center justify-between gap-3 mb-3.5">
      <div className="min-w-0">
        <h3 className="text-sm sm:text-base font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
          {title}
        </h3>
        {subtitle && (
          <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-0.5">{subtitle}</p>
        )}
      </div>
      {action && <div className="flex-shrink-0">{action}</div>}
    </div>
  )
}

export function ChartCard({ title, subtitle, rightAction, children, className = '' }) {
  return (
    <section className={`card ${className}`}>
      <div className="flex items-start justify-between gap-3 mb-4">
        <div className="min-w-0">
          <h3 className="text-sm sm:text-base font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
            {title}
          </h3>
          {subtitle && (
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-0.5">{subtitle}</p>
          )}
        </div>
        {rightAction && <div className="flex-shrink-0">{rightAction}</div>}
      </div>
      {children}
    </section>
  )
}

export function TabNavigation({ tabs = [], activeTab, onChange, ariaLabel = 'Workspace sections' }) {
  return (
    <nav
      aria-label={ariaLabel}
      className="mb-6 flex items-center gap-1.5 overflow-x-auto border-b border-[#E2E8F0] dark:border-[#334155] pb-3"
    >
      {tabs.map((tab) => {
        const Icon = tab.icon
        const active = activeTab === tab.id
        return (
          <button
            key={tab.id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(tab.id)}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors ${
              active
                ? 'bg-[#4F46E5] text-white shadow-2xs'
                : 'bg-white dark:bg-[#111827] text-[#64748B] dark:text-[#94A3B8] border border-[#E2E8F0] dark:border-[#334155] hover:text-[#0F172A] dark:hover:text-[#F8FAFC] hover:bg-[#F8FAFC] dark:hover:bg-[#1E293B]'
            }`}
          >
            {Icon && <Icon className="h-4 w-4 flex-shrink-0" />}
            <span>{tab.label}</span>
          </button>
        )
      })}
    </nav>
  )
}

export function SearchInput({ value, onChange, placeholder = 'Search...', ariaLabel = 'Search', className = '' }) {
  return (
    <div className={`relative ${className}`}>
      <Search className="h-3.5 w-3.5 text-[#64748B] dark:text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel}
        className="input-field pl-8 pr-8 py-1.5 text-xs sm:text-sm"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label="Clear search"
          className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded text-[#64748B] hover:text-[#0F172A] dark:text-[#94A3B8] dark:hover:text-[#F8FAFC]"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  )
}

export function ErrorState({ title = 'Unable to load data', message, onRetry }) {
  return (
    <div
      role="alert"
      className="card border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
    >
      <div className="flex items-start gap-2.5">
        <AlertCircle className="h-4 w-4 text-[#DC2626] dark:text-rose-400 flex-shrink-0 mt-0.5" />
        <div>
          <p className="text-xs font-semibold text-red-900 dark:text-red-200">{title}</p>
          {message && <p className="text-xs text-red-700 dark:text-red-300 mt-0.5">{message}</p>}
        </div>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="btn-secondary text-xs py-1.5 px-3 inline-flex items-center gap-1.5 self-start sm:self-auto"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Retry
        </button>
      )}
    </div>
  )
}

export function FinancialInsightCard({ title, message, tone = 'info', action }) {
  const toneStyles =
    tone === 'warning'
      ? 'border-amber-200 dark:border-amber-900/60 bg-amber-50/60 dark:bg-amber-950/20 text-amber-900 dark:text-amber-200'
      : tone === 'positive'
      ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/60 dark:bg-emerald-950/20 text-emerald-900 dark:text-emerald-200'
      : 'border-[#E2E8F0] dark:border-[#334155] bg-[#F8FAFC] dark:bg-[#1E293B]/60 text-[#0F172A] dark:text-[#F8FAFC]'

  const iconColor =
    tone === 'warning'
      ? 'text-[#B45309] dark:text-amber-400'
      : tone === 'positive'
      ? 'text-[#15803D] dark:text-emerald-400'
      : 'text-[#4F46E5] dark:text-indigo-400'

  return (
    <div className={`rounded-xl border p-3.5 flex items-start justify-between gap-3 ${toneStyles}`}>
      <div className="flex items-start gap-2.5 min-w-0">
        <Lightbulb className={`h-4 w-4 flex-shrink-0 mt-0.5 ${iconColor}`} />
        <div className="min-w-0">
          {title && <p className="text-xs font-semibold leading-snug">{title}</p>}
          <p className="text-xs opacity-90 mt-0.5 leading-relaxed">{message}</p>
        </div>
      </div>
      {action && <div className="flex-shrink-0">{action}</div>}
    </div>
  )
}
