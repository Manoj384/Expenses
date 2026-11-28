import { TrendingUp, TrendingDown } from 'lucide-react'

export default function SummaryCard({ title, value, icon: Icon, color = 'blue', trend = null, subtitle = null }) {
  const colorMap = {
    blue:   { bg: 'bg-blue-50 dark:bg-blue-950/60',   icon: 'bg-blue-600',   text: 'text-blue-600 dark:text-blue-400' },
    green:  { bg: 'bg-emerald-50 dark:bg-emerald-950/60',  icon: 'bg-emerald-600',  text: 'text-emerald-600 dark:text-emerald-400' },
    red:    { bg: 'bg-rose-50 dark:bg-rose-950/60',    icon: 'bg-rose-600',    text: 'text-rose-600 dark:text-rose-400' },
    yellow: { bg: 'bg-amber-50 dark:bg-amber-950/60', icon: 'bg-amber-500', text: 'text-amber-600 dark:text-amber-400' },
    purple: { bg: 'bg-indigo-50 dark:bg-indigo-950/60', icon: 'bg-indigo-600', text: 'text-indigo-600 dark:text-indigo-400' },
  }
  const c = colorMap[color] || colorMap.blue

  return (
    <div className="card p-4 sm:p-5 flex items-start gap-3.5 hover:border-slate-300 dark:hover:border-slate-700 transition-colors">
      {Icon && (
        <div className={`flex-shrink-0 ${c.bg} rounded-xl p-2.5 border border-black/5 dark:border-white/5`}>
          <Icon className={`h-5 w-5 ${c.text}`} />
        </div>
      )}
      <div className="flex-1 min-w-0">
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">{title}</p>
        <p className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white mt-0.5 tabular-nums truncate">{value}</p>
        {subtitle && <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 truncate">{subtitle}</p>}
        {trend !== null && (
          <div className={`flex items-center gap-1 mt-1 text-xs font-medium tabular-nums ${trend >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
            {trend >= 0 ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
            <span>{Math.abs(trend)}% vs last month</span>
          </div>
        )}
      </div>
    </div>
  )
}
