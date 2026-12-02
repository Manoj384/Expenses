import { formatCurrency } from '../../../utils/formatCurrency'
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from 'recharts'

const PALETTE = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#06b6d4', '#84cc16']

export default function PastExpensesCharts({ categoryChartData = [], yearlyBarData = [] }) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
      <div className="card">
        <h3 className="font-semibold text-gray-900 dark:text-white text-sm mb-4">Historical Category Breakdown</h3>
        <div className="flex flex-col sm:flex-row gap-4 items-center">
          <div className="w-full sm:w-1/2 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={categoryChartData.slice(0, 8)} cx="50%" cy="50%" innerRadius={50} outerRadius={85} paddingAngle={2} dataKey="value">
                  {categoryChartData.slice(0, 8).map((_, i) => (
                    <Cell key={i} fill={PALETTE[i % PALETTE.length]} />
                  ))}
                </Pie>
                <Tooltip formatter={(val) => [formatCurrency(val), 'Spent']} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="w-full sm:w-1/2 max-h-60 overflow-y-auto space-y-1.5 text-xs pr-1">
            {categoryChartData.map((c, i) => (
              <div key={i} className="flex items-center justify-between py-1 border-b border-gray-50 dark:border-slate-800">
                <span className="text-gray-700 dark:text-slate-300 truncate font-medium">{c.name}</span>
                <span className="font-bold text-gray-900 dark:text-white">{formatCurrency(c.value)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="card">
        <h3 className="font-semibold text-gray-900 dark:text-white text-sm mb-4">Total Spending by Year</h3>
        <ResponsiveContainer width="100%" height={250}>
          <BarChart data={yearlyBarData} margin={{ top: 10, right: 10, left: 10, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
            <XAxis dataKey="year" tick={{ fontSize: 12, fill: '#64748b' }} />
            <YAxis tickFormatter={(v) => `₹${(v / 1000).toFixed(0)}K`} tick={{ fontSize: 11, fill: '#64748b' }} />
            <Tooltip formatter={(val) => [formatCurrency(val), 'Total Outflow']} />
            <Bar dataKey="amount" name="Yearly Spend" fill="#3b82f6" radius={[6, 6, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}
