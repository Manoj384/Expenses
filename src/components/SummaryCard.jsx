import { TrendingUp, TrendingDown } from 'lucide-react'

export default function SummaryCard({
  title,
  value,
  icon: Icon,
  color = 'indigo',
  trend = null,
  trendLabel = 'vs prior period',
  subtitle = null,
}) {
  const colorMap = {
    indigo: { bg: 'bg-indigo-50 dark:bg-indigo-950/60', text: 'text-[#4F46E5] dark:text-indigo-400' },
    blue:   { bg: 'bg-indigo-50 dark:bg-indigo-950/60', text: 'text-[#4F46E5] dark:text-indigo-400' },
    green:  { bg: 'bg-emerald-50 dark:bg-emerald-950/60', text: 'text-[#15803D] dark:text-emerald-400' },
    red:    { bg: 'bg-red-50 dark:bg-red-950/60', text: 'text-[#DC2626] dark:text-rose-400' },
    yellow: { bg: 'bg-amber-50 dark:bg-amber-950/60', text: 'text-[#B45309] dark:text-amber-400' },
    purple: { bg: 'bg-indigo-50 dark:bg-indigo-950/60', text: 'text-[#4F46E5] dark:text-indigo-400' },
  }
  const c = colorMap[color] || colorMap.indigo

  return (
    <div className="card p-4 sm:p-5 flex items-start gap-3.5 hover:border-slate-300 dark:hover:border-slate-600 transition-colors h-full">
      {Icon && (
        <div className={`flex-shrink-0 ${c.bg} rounded-xl p-2.5 border border-black/5 dark:border-white/5`}>
          <Icon className={`h-4 w-4 ${c.text}`} />
        </div>
      )}
      <div className="flex-1 min-w-0">
        <p className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8] truncate">{title}</p>
        <p className="text-xl sm:text-2xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC] mt-0.5 tabular-nums truncate">
          {value}
        </p>
        {subtitle && (
          <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8] mt-1 truncate">{subtitle}</p>
        )}
        {trend !== null && Number.isFinite(trend) && (
          <div
            className={`flex items-center gap-1 mt-1 text-xs font-medium tabular-nums ${
              trend >= 0 ? 'text-[#15803D] dark:text-emerald-400' : 'text-[#DC2626] dark:text-rose-400'
            }`}
          >
            {trend >= 0 ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
            <span>
              {trend > 0 ? '+' : ''}
              {trend}% {trendLabel}
            </span>
          </div>
        )}
      </div>
    </div>
  )
}
