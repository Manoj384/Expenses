import ChartTooltip from '../../../components/ChartTooltip'
import { formatCurrencyShort } from '../../../utils/formatCurrency'
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  Legend,
  BarChart,
  Bar,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
} from 'recharts'

const PALETTE = ['#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899', '#06b6d4', '#f97316', '#6366f1']

export function NetWorthTrajectoryChart({ trendData = [] }) {
  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={trendData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="nwGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#6366f1" stopOpacity={0.4} />
              <stop offset="95%" stopColor="#6366f1" stopOpacity={0.0} />
            </linearGradient>
            <linearGradient id="assetGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#10b981" stopOpacity={0.25} />
              <stop offset="95%" stopColor="#10b981" stopOpacity={0.0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
          <XAxis dataKey="month" tick={{ fontSize: 11 }} />
          <YAxis tickFormatter={(v) => formatCurrencyShort(v)} tick={{ fontSize: 11 }} />
          <Tooltip content={<ChartTooltip nameMap={{ netWorth: 'Net Worth', assets: 'Total Assets', liabilities: 'Liabilities' }} />} />
          <Legend formatter={(val) => val === 'netWorth' ? 'Net Worth' : val === 'assets' ? 'Assets' : 'Liabilities'} />
          <Area type="monotone" dataKey="assets" stroke="#10b981" fill="url(#assetGrad)" strokeWidth={2} />
          <Area type="monotone" dataKey="netWorth" stroke="#6366f1" fill="url(#nwGrad)" strokeWidth={3} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}

export function NetWorthBreakdownCharts({ assetBreakdown = [], totalAssets = 0, totalLiabilities = 0, netWorth = 0 }) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
      <div className="card">
        <h3 className="font-semibold text-gray-900 dark:text-white text-sm mb-4">Total Asset Allocation</h3>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={assetBreakdown} cx="50%" cy="50%" innerRadius={55} outerRadius={85} dataKey="value" paddingAngle={3}>
                {assetBreakdown.map((_, i) => (
                  <Cell key={i} fill={PALETTE[i % PALETTE.length]} />
                ))}
              </Pie>
              <Tooltip content={<ChartTooltip />} />
              <Legend wrapperStyle={{ fontSize: '11px' }} />
            </PieChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="card">
        <h3 className="font-semibold text-gray-900 dark:text-white text-sm mb-4">Assets vs Liabilities Balance</h3>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={[
                { name: 'Assets', amount: Math.round(totalAssets), fill: '#10b981' },
                { name: 'Liabilities', amount: Math.round(totalLiabilities), fill: '#f43f5e' },
                { name: 'Net Worth', amount: Math.round(netWorth), fill: '#6366f1' },
              ]}
              margin={{ top: 20, right: 20, left: 10, bottom: 0 }}
            >
              <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
              <XAxis dataKey="name" tick={{ fontSize: 11 }} />
              <YAxis tickFormatter={(v) => formatCurrencyShort(v)} tick={{ fontSize: 11 }} />
              <Tooltip content={<ChartTooltip nameMap={{ amount: 'Amount' }} />} />
              <Bar dataKey="amount" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  )
}
