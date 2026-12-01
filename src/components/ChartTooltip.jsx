import { formatCurrency } from '../utils/formatCurrency'

/**
 * Shared theme-aware Recharts tooltip component with tabular INR formatting.
 */
export default function ChartTooltip({
  active,
  payload,
  label,
  valueFormatter = (val) => formatCurrency(val),
  labelFormatter,
  nameMap = {},
}) {
  if (!active || !payload?.length) return null

  const formattedLabel = labelFormatter
    ? labelFormatter(label, payload)
    : label || payload[0]?.name

  return (
    <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl p-3 text-xs min-w-[140px]">
      {formattedLabel && (
        <p className="font-semibold text-slate-900 dark:text-slate-100 mb-1.5 pb-1 border-b border-slate-100 dark:border-slate-800">
          {formattedLabel}
        </p>
      )}
      <div className="space-y-1">
        {payload.map((entry, idx) => {
          const displayName = nameMap[entry.dataKey] || nameMap[entry.name] || entry.name || entry.dataKey
          const dotColor = entry.color || entry.payload?.fill || '#3b82f6'
          return (
            <div key={idx} className="flex items-center justify-between gap-3">
              <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                <span
                  className="w-2 h-2 rounded-full flex-shrink-0"
                  style={{ backgroundColor: dotColor }}
                />
                <span>{displayName}</span>
              </span>
              <span className="font-bold text-slate-900 dark:text-white tabular-nums">
                {valueFormatter ? valueFormatter(entry.value, entry) : entry.value}
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
}
