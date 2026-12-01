import { useState, useMemo, useEffect, useCallback } from 'react'
import { Link } from 'react-router-dom'
import Layout from '../components/Layout'
import EmptyState from '../components/EmptyState'
import SkeletonPage from '../components/SkeletonLoader'
import { formatCurrency } from '../utils/formatCurrency'
import { formatDate } from '../utils/dateUtils'
import { supabase } from '../lib/supabaseClient'
import { useAuth } from '../context/AuthContext'
import {
  Search,
  Database,
  Upload,
} from 'lucide-react'
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell
} from 'recharts'

const PALETTE = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#06b6d4', '#84cc16']

export default function PastExpenses({ isEmbedded = false }) {
  const { user } = useAuth()
  const [selectedYear, setSelectedYear] = useState('ALL')
  const [selectedMonth, setSelectedMonth] = useState('ALL')
  const [selectedCategory, setSelectedCategory] = useState('ALL')
  const [selectedPayment, setSelectedPayment] = useState('ALL')
  const [search, setSearch] = useState('')
  const [records, setRecords] = useState([])
  const [loading, setLoading] = useState(true)

  const loadHistoricalTransactions = useCallback(async () => {
    if (!user || !supabase) {
      setRecords([])
      setLoading(false)
      return
    }
    setLoading(true)
    try {
      const { data, error } = await supabase
        .from('transactions')
        .select('id, amount, type, note, date, categories(name), payment_methods(name)')
        .eq('user_id', user.id)
        .in('type', ['expense', 'debit'])
        .order('date', { ascending: false })
        .limit(2000)

      if (!error && Array.isArray(data)) {
        setRecords(
          data.map((tx) => ({
            id: tx.id,
            amount: Number(tx.amount || 0),
            type: tx.type || 'expense',
            date: tx.date || '',
            raw_reason: tx.note || '',
            category: tx.categories?.name || 'Uncategorized',
            payment_method: tx.payment_methods?.name || 'Other',
          }))
        )
      } else {
        setRecords([])
      }
    } catch {
      setRecords([])
    } finally {
      setLoading(false)
    }
  }, [user])

  useEffect(() => {
    loadHistoricalTransactions()
  }, [loadHistoricalTransactions])

  const yearsList = useMemo(() => {
    const yrs = new Set(records.map((r) => r.date?.slice(0, 4)).filter(Boolean))
    return ['ALL', ...Array.from(yrs).sort((a, b) => b.localeCompare(a))]
  }, [records])

  const filteredData = useMemo(() => {
    return records.filter((item) => {
      const itemYear = item.date?.slice(0, 4) || ''
      const itemMonth = item.date?.slice(5, 7) || ''

      if (selectedYear !== 'ALL' && itemYear !== selectedYear) return false
      if (selectedMonth !== 'ALL' && itemMonth !== selectedMonth) return false
      if (selectedCategory !== 'ALL' && item.category !== selectedCategory) return false
      if (selectedPayment !== 'ALL' && item.payment_method !== selectedPayment) return false

      if (search) {
        const q = search.toLowerCase()
        const matchReason = (item.raw_reason || '').toLowerCase().includes(q)
        const matchCat = item.category.toLowerCase().includes(q)
        const matchPay = item.payment_method.toLowerCase().includes(q)
        const matchAmt = String(item.amount).includes(q)
        if (!matchReason && !matchCat && !matchPay && !matchAmt) return false
      }
      return true
    })
  }, [records, selectedYear, selectedMonth, selectedCategory, selectedPayment, search])

  const totalAmount = useMemo(() => filteredData.reduce((s, d) => s + d.amount, 0), [filteredData])
  const totalCount = filteredData.length
  const avgPerTx = totalCount > 0 ? Math.round(totalAmount / totalCount) : 0

  const categoryChartData = useMemo(() => {
    const map = {}
    filteredData.forEach((d) => {
      map[d.category] = (map[d.category] || 0) + d.amount
    })
    return Object.entries(map)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value)
  }, [filteredData])

  const paymentChartData = useMemo(() => {
    const map = {}
    filteredData.forEach((d) => {
      map[d.payment_method] = (map[d.payment_method] || 0) + d.amount
    })
    return Object.entries(map)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value)
  }, [filteredData])

  const yearlyBarData = useMemo(() => {
    const map = {}
    records.forEach((d) => {
      const y = d.date?.slice(0, 4)
      if (y) map[y] = (map[y] || 0) + d.amount
    })
    return Object.entries(map)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([year, amount]) => ({ year, amount }))
  }, [records])

  const categoriesList = useMemo(() => Array.from(new Set(records.map((d) => d.category))).sort(), [records])
  const paymentMethodsList = useMemo(() => Array.from(new Set(records.map((d) => d.payment_method))).sort(), [records])

  return (
    <Layout title="Historical Archive" isEmbedded={isEmbedded}>
      <div className="card mb-6 bg-gradient-to-r from-blue-900 to-indigo-900 text-white border-none shadow-md p-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Database className="h-5 w-5 text-blue-300" />
              <h2 className="text-lg font-bold">Historical Expense Archive</h2>
              <span className="bg-blue-500/30 text-blue-200 text-xs px-2.5 py-0.5 rounded-full font-mono">
                {records.length} Records Loaded
              </span>
            </div>
            <p className="text-xs text-blue-200/90 max-w-xl">
              Explore all recorded expense and debit transactions from your Supabase ledger across years, categories, and payment channels.
            </p>
          </div>
          <Link
            to="/statements"
            className="bg-white hover:bg-blue-50 text-blue-900 font-semibold px-4 py-2.5 rounded-xl text-xs inline-flex items-center gap-2 shadow-sm transition-all whitespace-nowrap"
          >
            <Upload className="h-4 w-4 text-blue-600" />
            Import Bank / CSV Statements
          </Link>
        </div>
      </div>

      {loading ? (
        <SkeletonPage type="table" />
      ) : records.length === 0 ? (
        <div className="card">
          <EmptyState
            title="No historical expenses recorded yet"
            description="Add transactions or import a CSV/Excel bank statement to populate your multi-year historical analytics."
            action={
              <Link to="/statements" className="btn-primary text-xs px-4 py-2 inline-flex items-center gap-1.5">
                <Upload className="h-3.5 w-3.5" /> Import Statement
              </Link>
            }
          />
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
            <div className="card p-4">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Filtered Spend</p>
              <p className="text-2xl font-bold text-gray-900 dark:text-white mt-1">{formatCurrency(totalAmount)}</p>
              <p className="text-xs text-gray-500 dark:text-slate-400 mt-0.5">{totalCount} transactions</p>
            </div>

            <div className="card p-4">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Average / Transaction</p>
              <p className="text-2xl font-bold text-blue-600 mt-1">{formatCurrency(avgPerTx)}</p>
              <p className="text-xs text-gray-500 dark:text-slate-400 mt-0.5">Average ticket size</p>
            </div>

            <div className="card p-4">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Top Spend Category</p>
              <p className="text-lg font-bold text-purple-700 dark:text-purple-400 mt-1 truncate">{categoryChartData[0]?.name || '—'}</p>
              <p className="text-xs text-gray-500 dark:text-slate-400 mt-0.5">{formatCurrency(categoryChartData[0]?.value || 0)}</p>
            </div>

            <div className="card p-4">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Top Payment Channel</p>
              <p className="text-lg font-bold text-emerald-700 dark:text-emerald-400 mt-1 truncate">{paymentChartData[0]?.name || '—'}</p>
              <p className="text-xs text-gray-500 dark:text-slate-400 mt-0.5">{formatCurrency(paymentChartData[0]?.value || 0)}</p>
            </div>
          </div>

          <div className="flex items-center gap-2 mb-4 overflow-x-auto pb-1">
            <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider mr-2">Year:</span>
            {yearsList.map((yr) => (
              <button
                key={yr}
                type="button"
                onClick={() => setSelectedYear(yr)}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                  selectedYear === yr
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'bg-white dark:bg-slate-800 text-gray-700 dark:text-slate-200 border border-gray-200 dark:border-slate-700 hover:bg-gray-50'
                }`}
              >
                {yr === 'ALL' ? 'All Years' : yr}
              </button>
            ))}
          </div>

          <div className="card p-4 mb-6 bg-gray-50/70 dark:bg-slate-900 border-gray-200 dark:border-slate-800">
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
              <div>
                <label className="label text-xs">Month</label>
                <select className="input-field text-xs py-1.5" value={selectedMonth} onChange={(e) => setSelectedMonth(e.target.value)}>
                  <option value="ALL">All Months</option>
                  <option value="01">January</option>
                  <option value="02">February</option>
                  <option value="03">March</option>
                  <option value="04">April</option>
                  <option value="05">May</option>
                  <option value="06">June</option>
                  <option value="07">July</option>
                  <option value="08">August</option>
                  <option value="09">September</option>
                  <option value="10">October</option>
                  <option value="11">November</option>
                  <option value="12">December</option>
                </select>
              </div>
              <div>
                <label className="label text-xs">Category</label>
                <select className="input-field text-xs py-1.5" value={selectedCategory} onChange={(e) => setSelectedCategory(e.target.value)}>
                  <option value="ALL">All Categories</option>
                  {categoriesList.map((cat) => <option key={cat} value={cat}>{cat}</option>)}
                </select>
              </div>
              <div>
                <label className="label text-xs">Payment Method</label>
                <select className="input-field text-xs py-1.5" value={selectedPayment} onChange={(e) => setSelectedPayment(e.target.value)}>
                  <option value="ALL">All Payment Methods</option>
                  {paymentMethodsList.map((pm) => <option key={pm} value={pm}>{pm}</option>)}
                </select>
              </div>
              <div>
                <label className="label text-xs">Search Reason / Notes</label>
                <div className="relative">
                  <Search className="h-3.5 w-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input
                    type="text"
                    className="input-field text-xs py-1.5 pl-8"
                    placeholder="Search notes, category..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
            <div className="card">
              <h3 className="font-semibold text-gray-900 dark:text-white text-sm mb-4">Historical Category Breakdown</h3>
              <div className="flex flex-col sm:flex-row gap-4 items-center">
                <div className="w-full sm:w-1/2 h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={categoryChartData.slice(0, 8)} cx="50%" cy="50%" innerRadius={50} outerRadius={85} paddingAngle={2} dataKey="value">
                        {categoryChartData.slice(0, 8).map((_, i) => <Cell key={i} fill={PALETTE[i % PALETTE.length]} />)}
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

          <div className="card">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="font-semibold text-gray-900 dark:text-white text-sm">Past Expense Records</h3>
                <p className="text-xs text-gray-500">Showing {filteredData.length} records</p>
              </div>
            </div>

            <div className="overflow-x-auto max-h-[600px]">
              <table className="w-full text-sm">
                <thead className="bg-gray-50/80 dark:bg-slate-800 sticky top-0 z-10 border-b border-gray-100 dark:border-slate-700 text-xs font-semibold uppercase text-gray-500">
                  <tr>
                    <th className="text-left py-3 px-4">Date</th>
                    <th className="text-left py-3 px-4">Reason / Notes</th>
                    <th className="text-left py-3 px-4">Category</th>
                    <th className="text-left py-3 px-4">Payment Method</th>
                    <th className="text-right py-3 px-4">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50 dark:divide-slate-800">
                  {filteredData.map((item, idx) => (
                    <tr key={item.id || idx} className="hover:bg-gray-50/70 dark:hover:bg-slate-800/40 transition-colors">
                      <td className="py-2.5 px-4 text-gray-700 dark:text-slate-300 whitespace-nowrap text-xs font-mono">
                        {item.date ? formatDate(item.date) : '—'}
                      </td>
                      <td className="py-2.5 px-4 text-gray-800 dark:text-slate-200 font-medium text-xs">
                        {item.raw_reason || '—'}
                      </td>
                      <td className="py-2.5 px-4">
                        <span className="inline-block px-2 py-0.5 bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 border border-purple-100 dark:border-purple-800 rounded-md text-xs font-medium">
                          {item.category}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-xs text-gray-600 dark:text-slate-300">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-gray-100 dark:bg-slate-800 text-gray-700 dark:text-slate-300 rounded-md">
                          {item.payment_method}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-right font-bold text-rose-600 whitespace-nowrap text-xs">
                        -{formatCurrency(item.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </Layout>
  )
}
