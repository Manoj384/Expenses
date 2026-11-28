import { useState, useMemo } from 'react'
import {
  project30DayCashflow,
  DEFAULT_SAFE_BUFFER,
} from '../utils/predictiveCashflowEngine'
import { formatCurrency } from '../utils/formatCurrency'
import {
  TrendingUp,
  TrendingDown,
  AlertTriangle,
  ShieldCheck,
  Calendar,
  Sparkles,
  ArrowRight,
  Info,
  Sliders,
  DollarSign,
} from 'lucide-react'

export default function PredictiveCashflowCard({
  currentBalance = 0,
  monthlyIncome = 0,
  dailyBurnRate = 0,
  sips = [],
  bills = [],
  debts = [],
}) {
  const [safeBuffer, setSafeBuffer] = useState(DEFAULT_SAFE_BUFFER)
  const [salaryDay, setSalaryDay] = useState(1)
  const [horizonDays, setHorizonDays] = useState(30)
  const [showConfig, setShowConfig] = useState(false)

  const projection = useMemo(() => {
    return project30DayCashflow({
      currentBalance,
      monthlyIncome,
      salaryDay,
      dailyBurnRate,
      sips,
      bills,
      debts,
      projectionDays: horizonDays,
      safeBuffer,
    })
  }, [currentBalance, monthlyIncome, salaryDay, dailyBurnRate, sips, bills, debts, horizonDays, safeBuffer])

  const { timeline, minBalance, minBalanceDate, hasDipRisk, riskLevel, recommendation } = projection
  const monthlyBurn = dailyBurnRate * 30
  const runwayMonths = monthlyBurn > 0 ? (Math.max(0, currentBalance) / monthlyBurn).toFixed(1) : null
  const scaleMax = Math.max(monthlyIncome * 1.5, currentBalance * 1.2, safeBuffer * 2, 1)

  return (
    <div className="card p-5 border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-2xl space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 flex items-center gap-1.5">
              <Sparkles className="h-3 w-3 text-blue-600 dark:text-blue-400" />
              {horizonDays}-Day Cashflow Forecast
            </span>
            <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
              riskLevel === 'CRITICAL'
                ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-300'
                : riskLevel === 'MODERATE'
                ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-300'
                : 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-300'
            }`}>
              {riskLevel === 'CRITICAL' ? 'High Cash Crunch Risk' : riskLevel === 'MODERATE' ? 'Buffer Dip Alert' : 'Cashflow Stable'}
            </span>
          </div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            Forward-Looking Balance Timeline
          </h3>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Deterministic projection assuming {formatCurrency(dailyBurnRate)}/day burn + scheduled SIPs &amp; EMIs
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-0.5 border border-slate-200/70 dark:border-slate-700">
            {[30, 60, 90].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setHorizonDays(d)}
                className={`px-2 py-1 text-[11px] font-semibold rounded-lg transition-colors ${
                  horizonDays === d
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                {d}D
              </button>
            ))}
          </div>

          <button
            onClick={() => setShowConfig(!showConfig)}
            className="btn-secondary text-xs py-1.5 px-2.5 flex items-center gap-1.5"
          >
            <Sliders className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{showConfig ? 'Hide' : 'Model'}</span>
          </button>
        </div>
      </div>

      {/* Inline Config */}
      {showConfig && (
        <div className="p-3 bg-gray-50 dark:bg-slate-800/60 rounded-xl border border-gray-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div>
            <label className="label text-[11px]" htmlFor="safe-buffer-input">Minimum Safety Buffer (₹)</label>
            <input
              id="safe-buffer-input"
              type="number"
              min="0"
              step="1000"
              className="input py-1 px-2 text-xs"
              value={safeBuffer}
              onChange={(e) => setSafeBuffer(Number(e.target.value) || 0)}
            />
          </div>
          <div>
            <label className="label text-[11px]" htmlFor="salary-day-select">Monthly Salary Credit Date</label>
            <select
              id="salary-day-select"
              className="input py-1 px-2 text-xs"
              value={salaryDay}
              onChange={(e) => setSalaryDay(Number(e.target.value))}
            >
              {[1, 5, 10, 25, 28, 30, 31].map(d => (
                <option key={d} value={d}>{d}th of the month</option>
              ))}
            </select>
          </div>
        </div>
      )}

      {/* AI Recommendation Alert */}
      <div className={`p-3.5 rounded-xl border text-xs flex items-start gap-2.5 ${
        hasDipRisk
          ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200'
          : 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
      }`}>
        {hasDipRisk ? (
          <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
        ) : (
          <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
        )}
        <div className="space-y-0.5">
          <p className="font-bold">
            {hasDipRisk ? 'AI Predictive Warning' : 'Healthy Runway'}
          </p>
          <p className="leading-relaxed opacity-90">{recommendation}</p>
        </div>
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800">
          <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">Projected Low ({horizonDays}D)</p>
          <p className={`text-base sm:text-lg font-bold tabular-nums mt-0.5 ${minBalance < safeBuffer ? 'text-rose-600 dark:text-rose-400' : 'text-slate-900 dark:text-white'}`}>
            {formatCurrency(minBalance)}
          </p>
          <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-0.5">on {minBalanceDate}</p>
        </div>

        <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800">
          <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">Daily Burn Rate</p>
          <p className="text-base sm:text-lg font-bold tabular-nums text-slate-900 dark:text-white mt-0.5">
            {formatCurrency(dailyBurnRate)}/d
          </p>
          <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-0.5">recorded spend pace</p>
        </div>

        <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800 col-span-2 sm:col-span-1">
          <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">Emergency Runway</p>
          <p className="text-base sm:text-lg font-bold tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5">
            {runwayMonths !== null ? `${runwayMonths} mo` : '—'}
          </p>
          <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-0.5">Buffer: {formatCurrency(safeBuffer)}</p>
        </div>
      </div>

      {/* Interactive 30/60/90-Day Mini Timeline Bar */}
      <div>
        <p className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-2">
          {horizonDays}-Day Projected Trajectory (Hover for daily events)
        </p>
        <div className="flex gap-0.5 h-12 items-end bg-slate-100 dark:bg-slate-800 p-2 rounded-xl overflow-hidden">
          {timeline.map((t) => {
            const heightPct = Math.min(Math.max((Math.max(0, t.balance) / scaleMax) * 100, 12), 100)
            return (
              <div
                key={t.date}
                title={`${t.date}: ${formatCurrency(t.balance)} (Inflow: ${formatCurrency(t.inflow)}, Outflow: ${formatCurrency(t.outflow)})${t.events.length > 0 ? ` [${t.events.map(e => e.name).join(', ')}]` : ''}`}
                className={`flex-1 min-w-[2px] rounded-xs transition-colors cursor-pointer ${
                  t.isDip
                    ? 'bg-rose-500 hover:bg-rose-600'
                    : t.inflow > 0
                    ? 'bg-emerald-500 hover:bg-emerald-600'
                    : 'bg-blue-500 hover:bg-blue-600'
                }`}
                style={{ height: `${heightPct}%` }}
              />
            )
          })}
        </div>
        <div className="flex items-center justify-between text-[10px] text-slate-400 dark:text-slate-500 mt-1 px-1">
          <span>Today</span>
          <span>Day {Math.round(horizonDays / 2)}</span>
          <span>Day {horizonDays}</span>
        </div>
      </div>
    </div>
  )
}
