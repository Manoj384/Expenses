import { Link } from 'react-router-dom'
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  PieChart,
  Pie,
  Cell,
  AreaChart,
  Area,
} from 'recharts'
import {
  Landmark,
  TrendingDown,
  CalendarClock,
  ReceiptIndianRupee,
  CheckCircle2,
  AlertTriangle,
  Percent,
  ArrowRight,
} from 'lucide-react'
import { formatCurrency, formatCurrencyShort } from '../../../utils/formatCurrency'
import { formatDate } from '../../../utils/dateUtils'
import { calculateLoanProgress } from '../utils/loanCalculations'
import { ChartCard } from '../../../components/DesignSystem'

const COLORS = ['#4F46E5', '#0EA5E9', '#10B981', '#F59E0B', '#EC4899', '#64748B']

export default function LoanDashboardTab({
  loans,
  metrics,
  selectedLoanId,
  setSelectedLoanId,
  statusFilter,
  setStatusFilter,
  dateFrom,
  setDateFrom,
  dateTo,
  setDateTo,
  onOpenAddLoan,
}) {
  const activeLoansList = (loans || []).filter((l) => l.status !== 'archived')

  return (
    <div className="space-y-5">
      {/* Filter Toolbar */}
      <div className="card p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
        <select
          value={selectedLoanId}
          onChange={(e) => setSelectedLoanId(e.target.value)}
          aria-label="Filter by loan"
          className="input-field text-xs py-2"
        >
          <option value="all">All Loans ({activeLoansList.length})</option>
          {loans.map((l) => (
            <option key={l.id} value={l.id}>{l.loan_name}</option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Filter by loan status"
          className="input-field text-xs py-2"
        >
          <option value="all">All Statuses</option>
          <option value="active">Active Loans Only</option>
          <option value="completed">Completed / Closed Only</option>
          <option value="archived">Archived Only</option>
        </select>

        <input
          type="date"
          value={dateFrom}
          onChange={(e) => setDateFrom(e.target.value)}
          aria-label="From date"
          className="input-field text-xs py-2"
        />

        <div className="flex gap-2">
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            aria-label="To date"
            className="input-field text-xs py-2 flex-1"
          />
          {(dateFrom || dateTo || selectedLoanId !== 'all' || statusFilter !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setSelectedLoanId('all')
                setStatusFilter('all')
                setDateFrom('')
                setDateTo('')
              }}
              className="btn-secondary text-xs px-3 py-2 cursor-pointer"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
        <div className="lg:col-span-5 rounded-2xl bg-white dark:bg-[#111827] border border-indigo-200 dark:border-indigo-800/70 p-5 shadow-xs relative overflow-hidden flex flex-col justify-between">
          <div className="absolute inset-x-0 top-0 h-1 bg-indigo-600" />
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-indigo-700 dark:text-indigo-400">
                Current Outstanding Principal
              </p>
              <p data-testid="loans-kpi-outstanding" className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-slate-100 tabular-nums mt-1.5">
                {formatCurrency(metrics.currentOutstanding)}
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 flex items-center justify-center shrink-0">
              <TrendingDown className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
            </div>
          </div>
          <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-2 gap-2 text-xs">
            <div>
              <span className="text-slate-500 dark:text-slate-400 block">Total Borrowed</span>
              <span className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">{formatCurrency(metrics.totalBorrowed)}</span>
            </div>
            <div className="text-right">
              <span className="text-slate-500 dark:text-slate-400 block">Principal Repaid</span>
              <span className="font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">{formatCurrency(metrics.principalRepaid)}</span>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-3">
          <KpiCard icon={CalendarClock} tone="amber" label="Monthly EMI" value={formatCurrency(metrics.monthlyEmiCommitment)} sub={metrics.upcomingEmiDate ? `Next: ${formatDate(metrics.upcomingEmiDate)} (${formatCurrency(metrics.upcomingEmiAmount)})` : 'No upcoming EMIs'} />
          <KpiCard icon={Percent} tone="slate" label="Interest Paid" value={formatCurrency(metrics.totalInterestPaid)} sub={`Est. remaining: ${formatCurrencyShort(metrics.remainingEstimatedInterest)}`} />
          <KpiCard icon={ReceiptIndianRupee} tone="rose" label="Additional Charges" value={formatCurrency(metrics.totalAdditionalCharges)} sub={`Total cost: ${formatCurrencyShort(metrics.totalBorrowingCost)}`} />
          <KpiCard icon={Landmark} tone="indigo" label="Active Loans" value={String(metrics.activeLoansCount)} sub={`${metrics.completedLoansCount} completed`} />
          <KpiCard icon={CheckCircle2} tone="emerald" label="Prepayments" value={formatCurrency(metrics.totalPrepaid)} sub={`Saved ~${formatCurrencyShort(metrics.totalPrepaymentSavings)}`} />
          <KpiCard icon={AlertTriangle} tone={metrics.overdueCount > 0 ? 'rose' : 'slate'} label="Overdue EMIs" value={String(metrics.overdueCount)} sub={metrics.overdueCount > 0 ? 'Requires attention' : 'All up to date'} />
        </div>
      </div>

      {/* Charts Row */}
      {loans.length === 0 ? (
        <div className="card p-8 text-center space-y-3">
          <Landmark className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" />
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">Start Tracking Your Loans</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Add home, personal, vehicle, or education loans to track amortization schedules, processing fees, GST, prepayments, and floating-rate changes.
          </p>
          <button type="button" onClick={onOpenAddLoan} className="btn-primary text-sm px-5 py-2 cursor-pointer">
            + Add First Loan
          </button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <ChartCard title="Outstanding Principal by Loan" subtitle="Repaid vs remaining balance">
              <div className="h-64 w-full">
                {metrics.outstandingByLoan.length === 0 ? (
                  <EmptyChartMsg text="All selected loans are fully repaid." />
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={metrics.outstandingByLoan} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.25} vertical={false} />
                      <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                      <YAxis tickFormatter={(v) => formatCurrencyShort(v)} tick={{ fontSize: 11 }} />
                      <Tooltip formatter={(v) => formatCurrency(v)} />
                      <Legend wrapperStyle={{ fontSize: '11px' }} />
                      <Bar isAnimationActive={false} dataKey="repaid" name="Repaid" stackId="a" fill="#10B981" radius={[0, 0, 0, 0]} />
                      <Bar isAnimationActive={false} dataKey="outstanding" name="Outstanding" stackId="a" fill="#4F46E5" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </ChartCard>

            <ChartCard title="Principal vs Interest Paid" subtitle="Cumulative recorded payments">
              <div className="h-64 w-full">
                {metrics.principalRepaid === 0 && metrics.totalInterestPaid === 0 ? (
                  <EmptyChartMsg text="Record an EMI payment to view principal vs interest split." />
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie isAnimationActive={false} data={metrics.principalVsInterest} dataKey="value" nameKey="name" innerRadius={58} outerRadius={86} paddingAngle={3}>
                        <Cell fill="#4F46E5" />
                        <Cell fill="#F59E0B" />
                      </Pie>
                      <Tooltip formatter={(v) => formatCurrency(v)} />
                      <Legend wrapperStyle={{ fontSize: '12px' }} />
                    </PieChart>
                  </ResponsiveContainer>
                )}
              </div>
            </ChartCard>

            <ChartCard title="Monthly EMI Payment History" subtitle="Actual recorded monthly outflows">
              <div className="h-60 w-full">
                {metrics.monthlyEmiHistory.length === 0 ? (
                  <EmptyChartMsg text="No EMI payments recorded in the selected date range." />
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={metrics.monthlyEmiHistory} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.25} vertical={false} />
                      <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                      <YAxis tickFormatter={(v) => formatCurrencyShort(v)} tick={{ fontSize: 11 }} />
                      <Tooltip formatter={(v) => formatCurrency(v)} />
                      <Legend wrapperStyle={{ fontSize: '11px' }} />
                      <Area isAnimationActive={false} type="monotone" dataKey="principal" name="Principal" stroke="#4F46E5" fill="#4F46E5" fillOpacity={0.18} />
                      <Area isAnimationActive={false} type="monotone" dataKey="interest" name="Interest" stroke="#F59E0B" fill="#F59E0B" fillOpacity={0.14} />
                    </AreaChart>
                  </ResponsiveContainer>
                )}
              </div>
            </ChartCard>

            <ChartCard title="Loan Expense Breakdown" subtitle="Processing fees, GST, stamp duty & legal charges">
              <div className="h-60 w-full">
                {metrics.expenseBreakdown.length === 0 ? (
                  <EmptyChartMsg text="No additional loan expenses recorded yet." />
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={metrics.expenseBreakdown.slice(0, 6)} layout="vertical" margin={{ top: 4, right: 16, left: 20, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.25} horizontal={false} />
                      <XAxis type="number" tickFormatter={(v) => formatCurrencyShort(v)} tick={{ fontSize: 11 }} />
                      <YAxis type="category" dataKey="name" width={115} tick={{ fontSize: 10 }} />
                      <Tooltip formatter={(v) => formatCurrency(v)} />
                      <Bar isAnimationActive={false} dataKey="amount" name="Charge">
                        {metrics.expenseBreakdown.slice(0, 6).map((_, idx) => (
                          <Cell key={idx} fill={COLORS[idx % COLORS.length]} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </ChartCard>
          </div>

          {/* Progress & Upcoming EMI Calendar Row */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="card space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Repayment Progress</h3>
                <span className="text-xs text-slate-500 dark:text-slate-400">{loans.filter((l) => l.status === 'active').length} active</span>
              </div>
              <div className="space-y-3">
                {loans.filter((l) => l.status !== 'archived').slice(0, 6).map((loan) => {
                  const prog = calculateLoanProgress(loan)
                  return (
                    <Link key={loan.id} to={`/loans/${loan.id}`} className="block group">
                      <div className="flex items-center justify-between text-xs mb-1">
                        <span className="font-semibold text-slate-800 dark:text-slate-200 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 truncate">
                          {loan.loan_name}
                        </span>
                        <span className="tabular-nums text-slate-500 dark:text-slate-400 shrink-0 ml-2">
                          {formatCurrency(prog.repaid)} / {formatCurrency(loan.disbursed_amount)} ({prog.pct}%)
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div className="h-full rounded-full bg-indigo-600 transition-all" style={{ width: `${prog.pct}%` }} />
                      </div>
                    </Link>
                  )
                })}
              </div>
            </div>

            <div className="card space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Upcoming EMI Calendar</h3>
                <span className="text-xs text-slate-500 dark:text-slate-400">Next installments</span>
              </div>
              {metrics.upcomingInstallments.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center">No upcoming unpaid installments scheduled.</p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-60 overflow-y-auto">
                  {metrics.upcomingInstallments.slice(0, 6).map((inst) => {
                    const loan = loans.find((l) => l.id === inst.loan_id)
                    return (
                      <Link
                        key={inst.id}
                        to={`/loans/${inst.loan_id}?tab=schedule`}
                        className="py-2.5 flex items-center justify-between gap-3 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/50 rounded-lg px-1.5 transition-colors"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {loan?.loan_name || 'Loan'} • #{inst.installment_number}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">Due {formatDate(inst.due_date)}</p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-bold tabular-nums text-slate-900 dark:text-slate-100">{formatCurrency(inst.emi_amount)}</span>
                          <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                        </div>
                      </Link>
                    )
                  })}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  )
}

function KpiCard({ icon: Icon, tone, label, value, sub }) {
  const toneClasses = {
    indigo: 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400',
    amber: 'bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400',
    emerald: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400',
    rose: 'bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400',
    slate: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
  }
  return (
    <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-3.5 shadow-2xs flex flex-col justify-between">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 truncate">{label}</span>
        <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${toneClasses[tone] || toneClasses.slate}`}>
          <Icon className="w-3.5 h-3.5" />
        </div>
      </div>
      <div className="mt-2.5">
        <p className="text-lg font-bold text-slate-900 dark:text-slate-100 tabular-nums truncate">{value}</p>
        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">{sub}</p>
      </div>
    </div>
  )
}

function EmptyChartMsg({ text }) {
  return (
    <div className="h-full flex items-center justify-center text-xs text-slate-400 dark:text-slate-500 text-center px-4">
      {text}
    </div>
  )
}
