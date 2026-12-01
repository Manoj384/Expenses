import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../lib/supabaseClient'
import { useAuth } from '../context/AuthContext'
import Layout from '../components/Layout'
import Modal from '../components/Modal'
import SkeletonPage from '../components/SkeletonLoader'
import EmptyState from '../components/EmptyState'
import SmartBudgetVelocityCard from '../components/SmartBudgetVelocityCard'
import { formatCurrency, formatCurrencyShort } from '../utils/formatCurrency'
import { startOfMonth, endOfMonth } from '../utils/dateUtils'
import { budgetSchema, validateWithSchema } from '../utils/formSchemas'
import {
  ShieldAlert,
  AlertTriangle,
  CheckCircle2,
  PieChart as PieIcon,
  Plus,
  Pencil,
  Sparkles,
  TrendingUp,
  TrendingDown,
  ArrowUpRight,
  ShieldCheck,
  Zap,
  Layers,
  Wallet,
  Coins,
  Settings2,
  Info,
} from 'lucide-react'

const DEFAULT_BUDGETS = [
  { category: 'Food & Dining', limit: 15000, threshold: 80 },
  { category: 'Shopping', limit: 10000, threshold: 80 },
  { category: 'Fuel', limit: 5000, threshold: 80 },
  { category: 'Groceries', limit: 8000, threshold: 80 },
  { category: 'Entertainment', limit: 4000, threshold: 80 },
  { category: 'Utilities', limit: 6000, threshold: 80 },
]

export default function Budgets({ isEmbedded = false }) {
  const { user } = useAuth()
  const [categories, setCategories] = useState([])
  const [budgets, setBudgets] = useState([])
  const [spendingMap, setSpendingMap] = useState({})
  const [prevSpendingMap, setPrevSpendingMap] = useState({})
  const [monthlyIncome, setMonthlyIncome] = useState(() => {
    return parseFloat(localStorage.getItem('ft_custom_monthly_income')) || 85000
  })
  const [editingIncome, setEditingIncome] = useState(false)
  const [incomeInput, setIncomeInput] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  const [showModal, setShowModal] = useState(false)
  const [editCategory, setEditCategory] = useState(null)
  const [limitInput, setLimitInput] = useState('')
  const [thresholdInput, setThresholdInput] = useState('80')
  const [saving, setSaving] = useState(false)

  const fetchData = useCallback(async () => {
    if (!user) {
      setLoading(false)
      return
    }
    setLoading(true)
    setError('')
    try {
      const monthStart = startOfMonth()
      const monthEnd = endOfMonth()
      const nowD = new Date()
      const prevStart = `${new Date(nowD.getFullYear(), nowD.getMonth() - 1, 1).toISOString().slice(0, 10)}`
      const prevEnd = `${new Date(nowD.getFullYear(), nowD.getMonth(), 0).toISOString().slice(0, 10)}`

      const [catRes, budRes, txRes, prevTxRes] = await Promise.all([
        supabase.from('categories').select('*').eq('user_id', user.id).eq('type', 'expense'),
        supabase.from('budgets').select('*').eq('user_id', user.id),
        supabase.from('transactions').select('id, amount, category_id, type, note').eq('user_id', user.id).gte('date', monthStart).lte('date', monthEnd),
        supabase.from('transactions').select('id, amount, category_id, type, note').eq('user_id', user.id).gte('date', prevStart).lte('date', prevEnd),
      ])

      const cats = catRes.data || []
      setCategories(cats)
      setBudgets(budRes.data || [])

      const spentByCat = {}
      let detectedIncome = 0
      for (const tx of txRes.data || []) {
        const isSavings = tx.type === 'savings' || tx.note?.startsWith('[Savings]') || (typeof localStorage !== 'undefined' && localStorage.getItem(`ft_tx_type_${tx.id}`) === 'savings')
        if (isSavings) continue
        if (tx.type === 'expense' && tx.category_id) {
          spentByCat[tx.category_id] = (spentByCat[tx.category_id] || 0) + parseFloat(tx.amount || 0)
        } else if (tx.type === 'income') {
          detectedIncome += parseFloat(tx.amount || 0)
        }
      }
      setSpendingMap(spentByCat)

      const prevSpentByCat = {}
      for (const tx of prevTxRes.data || []) {
        const isSavings = tx.type === 'savings' || tx.note?.startsWith('[Savings]')
        if (isSavings) continue
        if (tx.type === 'expense' && tx.category_id) {
          prevSpentByCat[tx.category_id] = (prevSpentByCat[tx.category_id] || 0) + parseFloat(tx.amount || 0)
        }
      }
      setPrevSpendingMap(prevSpentByCat)

      // If user has actual logged income this month, use it unless custom overridden
      if (detectedIncome > 0 && !localStorage.getItem('ft_custom_monthly_income')) {
        setMonthlyIncome(detectedIncome)
      }
    } catch {
      setError('Unable to load budget settings.')
    } finally {
      setLoading(false)
    }
  }, [user])

  useEffect(() => {
    fetchData()
  }, [fetchData])

  const flash = (msg) => {
    setSuccess(msg)
    setTimeout(() => setSuccess(''), 4000)
  }

  // Days in month calculation for spending velocity
  const now = new Date()
  const currentDay = now.getDate()
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()
  const daysRemaining = Math.max(daysInMonth - currentDay, 1)

  // Merge categories with budgets & compute spending velocity
  const budgetList = categories.map(cat => {
    const b = budgets.find(x => x.category_id === cat.id)
    const spent = spendingMap[cat.id] || 0
    const prevSpent = prevSpendingMap[cat.id] || 0
    const limit = b ? parseFloat(b.monthly_limit) : (DEFAULT_BUDGETS.find(d => d.category.toLowerCase() === cat.name.toLowerCase())?.limit || 10000)
    const threshold = b ? b.alert_threshold_pct : 70
    const pct = limit > 0 ? (spent / limit) * 100 : 0
    const remaining = limit - spent
    const isOver = spent > limit || pct >= 100
    const isCritical90 = !isOver && pct >= 90
    const isWatch70 = !isOver && !isCritical90 && pct >= 70
    const isWarning = !isOver && pct >= threshold
    const momDeltaPct = prevSpent > 0 ? Math.round(((spent - prevSpent) / prevSpent) * 100) : null

    // Spending velocity metrics
    const dailyBurnRate = spent / Math.max(currentDay, 1)
    const projectedSpend = dailyBurnRate * daysInMonth
    const projectedDiff = limit - projectedSpend
    const willOvershoot = !isOver && projectedSpend > limit

    return {
      catId: cat.id,
      catName: cat.name,
      budgetId: b?.id,
      spent,
      prevSpent,
      remaining,
      momDeltaPct,
      limit,
      threshold,
      pct,
      isOver,
      isCritical90,
      isWatch70,
      isWarning,
      dailyBurnRate,
      projectedSpend,
      projectedDiff,
      willOvershoot,
    }
  })

  // Aggregate totals
  const totalBudget = budgetList.reduce((s, b) => s + b.limit, 0)
  const totalSpent = budgetList.reduce((s, b) => s + b.spent, 0)
  const totalPct = totalBudget > 0 ? (totalSpent / totalBudget) * 100 : 0
  const overspentCount = budgetList.filter(b => b.isOver).length
  const atRiskCount = budgetList.filter(b => b.willOvershoot).length
  const warningCount = budgetList.filter(b => b.isWarning).length
  const overallDailyBurn = totalSpent / Math.max(currentDay, 1)
  const overallProjectedSpend = overallDailyBurn * daysInMonth


  const handleSaveBudget = async (e) => {
    e.preventDefault()
    if (!editCategory) return
    const validation = validateWithSchema(budgetSchema, {
      monthly_limit: limitInput,
      alert_threshold_pct: thresholdInput,
    })
    if (!validation.valid) {
      setError(validation.firstError)
      return
    }
    const limit = validation.data.monthly_limit

    setSaving(true)
    try {
      const payload = {
        user_id: user.id,
        category_id: editCategory.catId,
        monthly_limit: limit,
        alert_threshold_pct: Math.round(validation.data.alert_threshold_pct),
      }

      if (editCategory.budgetId) {
        await supabase.from('budgets').update(payload).eq('id', editCategory.budgetId)
      } else {
        await supabase.from('budgets').insert(payload)
      }

      flash(`Budget limit updated for ${editCategory.catName}!`)
      setShowModal(false)
      setEditCategory(null)
      fetchData()
    } catch {
      setError('Failed to update budget limit.')
    } finally {
      setSaving(false)
    }
  }

  // Zero-Based Budgeting (YNAB style) computations
  const unassignedAmount = monthlyIncome - totalBudget
  const isZeroBalanced = unassignedAmount === 0
  const isOverAssigned = unassignedAmount < 0
  const assignedPct = monthlyIncome > 0 ? (totalBudget / monthlyIncome) * 100 : 0

  const handleSaveIncome = (e) => {
    e.preventDefault()
    const val = parseFloat(incomeInput)
    if (!isNaN(val) && val >= 0) {
      setMonthlyIncome(val)
      localStorage.setItem('ft_custom_monthly_income', val.toString())
      flash('Monthly baseline income updated!')
    }
    setEditingIncome(false)
  }

  const handleResetIncome = () => {
    localStorage.removeItem('ft_custom_monthly_income')
    fetchData()
    flash('Reset to automatically detected monthly income.')
    setEditingIncome(false)
  }

  return (
    <Layout title="Smart Budget Caps & Spending Alerts" isEmbedded={isEmbedded}>
      {error && <div className="bg-red-50 text-red-700 text-xs p-3 rounded-lg mb-4">{error}</div>}
      {success && (
        <div className="bg-emerald-50 text-emerald-800 text-xs p-3 rounded-lg mb-4 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          <span>{success}</span>
        </div>
      )}

      {loading ? (
        <SkeletonPage />
      ) : (
      <>
      {/* Top Summary Banner */}
      <div className="card mb-5 p-5 sm:p-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="bg-indigo-50 dark:bg-indigo-950/60 text-[#4F46E5] dark:text-indigo-300 text-xs px-2.5 py-0.5 rounded-full font-semibold inline-flex items-center gap-1.5">
                <Zap className="h-3 w-3" />
                Monthly Budget &amp; Spending Velocity
              </span>
              <span className="text-xs text-[#64748B] dark:text-[#94A3B8] font-medium">
                Day {currentDay} of {daysInMonth} ({daysRemaining} days left)
              </span>
            </div>
            <p className="text-2xl sm:text-3xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC] tabular-nums">
              {formatCurrency(totalSpent)}{' '}
              <span className="text-sm font-normal text-[#64748B] dark:text-[#94A3B8]">
                spent of {formatCurrency(totalBudget)}
              </span>
            </p>
            <div className="w-full max-w-md bg-slate-100 dark:bg-slate-800 rounded-full h-2.5 mt-2 overflow-hidden">
              <div
                className={`h-2.5 rounded-full transition-all duration-500 ${
                  totalPct >= 100 ? 'bg-[#DC2626]' : totalPct >= 80 ? 'bg-[#D97706]' : 'bg-[#16A34A]'
                }`}
                style={{ width: `${Math.min(totalPct, 100)}%` }}
              ></div>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs text-[#64748B] dark:text-[#94A3B8] pt-1 tabular-nums">
              <span>{totalPct.toFixed(1)}% consumed</span>
              <span>•</span>
              <span>Daily Burn: <strong className="text-[#0F172A] dark:text-[#F8FAFC] font-semibold">{formatCurrency(overallDailyBurn)}/day</strong></span>
              <span>•</span>
              <span>
                Projected Total:{' '}
                <strong className={overallProjectedSpend > totalBudget ? 'text-[#DC2626] dark:text-rose-400 font-semibold' : 'text-[#15803D] dark:text-emerald-400 font-semibold'}>
                  {formatCurrency(overallProjectedSpend)}
                </strong>
              </span>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-3">
            {overspentCount > 0 ? (
              <div className="bg-red-50 dark:bg-rose-950/40 border border-red-200 dark:border-rose-800 text-[#DC2626] dark:text-rose-300 px-4 py-2.5 rounded-xl text-xs font-medium flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 flex-shrink-0" />
                <span>{overspentCount} Category Exceeded Limit</span>
              </div>
            ) : atRiskCount > 0 ? (
              <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-[#B45309] dark:text-amber-300 px-4 py-2.5 rounded-xl text-xs font-medium flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 flex-shrink-0" />
                <span>{atRiskCount} Categories at High Burn Velocity</span>
              </div>
            ) : (
              <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-[#15803D] dark:text-emerald-300 px-4 py-2.5 rounded-xl text-xs font-medium flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 flex-shrink-0" />
                <span>Pacing Well • All Limits Safe</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Zero-Based Budgeting (YNAB Envelope Assistant) */}
      <div className="card mb-6 p-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5 flex-1">
            <div className="flex items-center gap-2">
              <span className="bg-[#4F46E5] text-white text-[11px] px-2.5 py-0.5 rounded-full font-semibold inline-flex items-center gap-1.5">
                <Layers className="h-3 w-3" />
                Zero-Based Budgeting (YNAB Method)
              </span>
              <span className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                Give Every Rupee a Job
              </span>
            </div>

            <div className="flex flex-wrap items-baseline gap-2 pt-1 tabular-nums">
              <span className="text-xs font-semibold text-[#64748B] dark:text-[#94A3B8]">Monthly Inflow:</span>
              <span className="text-lg font-bold text-[#0F172A] dark:text-[#F8FAFC]">{formatCurrency(monthlyIncome)}</span>
              <span className="text-[#64748B]">•</span>
              <span className="text-xs font-semibold text-[#64748B] dark:text-[#94A3B8]">Assigned:</span>
              <span className="text-lg font-bold text-[#4F46E5] dark:text-indigo-400">{formatCurrency(totalBudget)}</span>
              <span className="text-[#64748B] dark:text-[#94A3B8]">({assignedPct.toFixed(0)}%)</span>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300">
              {isZeroBalanced ? (
                <span className="text-emerald-600 dark:text-emerald-400 font-bold flex items-center gap-1">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Every single rupee is accounted for! 100% Zero-based budget efficiency.
                </span>
              ) : isOverAssigned ? (
                <span className="text-rose-600 dark:text-rose-400 font-bold flex items-center gap-1">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Over-assigned by {formatCurrency(Math.abs(unassignedAmount))}! Lower category limits to match incoming cash.
                </span>
              ) : (
                <span className="text-indigo-700 dark:text-indigo-300 font-medium flex items-center gap-1">
                  <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                  <strong>{formatCurrency(unassignedAmount)} left to assign:</strong> Allocate to Emergency Fund, Mutual Fund SIPs, or Savings Goals.
                </span>
              )}
            </p>
          </div>

          {/* Left to assign badge & income config */}
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3">
            <div
              className={`px-4 py-3 rounded-2xl border text-center min-w-[170px] ${
                isZeroBalanced
                  ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                  : isOverAssigned
                  ? 'bg-rose-50 dark:bg-rose-950/30 border-rose-300 dark:border-rose-800 text-rose-800 dark:text-rose-300'
                  : 'bg-indigo-50 dark:bg-indigo-950/30 border-indigo-300 dark:border-indigo-800 text-indigo-900 dark:text-indigo-200'
              }`}
            >
              <div className="text-[10px] font-bold uppercase tracking-wider">
                {isOverAssigned ? 'Over Budget' : 'Left to Assign'}
              </div>
              <div className="text-xl font-black">
                {formatCurrency(Math.abs(unassignedAmount))}
              </div>
            </div>

            <button
              onClick={() => {
                setIncomeInput(monthlyIncome.toString())
                setEditingIncome(!editingIncome)
              }}
              className="btn-secondary text-xs px-3 py-2 flex items-center gap-1.5 h-10 self-center"
              title="Change expected monthly income baseline"
            >
              <Settings2 className="h-3.5 w-3.5 text-slate-500" />
              <span>Set Inflow</span>
            </button>
          </div>
        </div>

        {/* Edit Income inline form */}
        {editingIncome && (
          <form onSubmit={handleSaveIncome} className="mt-4 pt-4 border-t border-indigo-100 dark:border-slate-800 flex flex-wrap items-center gap-3">
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Expected Monthly Inflow (₹):
            </div>
            <input
              type="number"
              min="0"
              value={incomeInput}
              onChange={(e) => setIncomeInput(e.target.value)}
              placeholder="e.g. 85000"
              className="input text-xs w-36 py-1.5 px-2"
              autoFocus
            />
            <button type="submit" className="btn-primary text-xs py-1.5 px-3">
              Save Inflow
            </button>
            <button type="button" onClick={handleResetIncome} className="btn-secondary text-xs py-1.5 px-3">
              Auto-Detect
            </button>
            <button type="button" onClick={() => setEditingIncome(false)} className="text-xs text-slate-500 hover:text-slate-700 dark:hover:text-slate-300">
              Cancel
            </button>
          </form>
        )}
      </div>

      {/* 50/30/20 Envelope Rule & Dynamic Burn Velocity Engine */}
      <SmartBudgetVelocityCard
        monthlyIncome={monthlyIncome}
        categories={categories}
        spendingMap={spendingMap}
        totalBudget={totalBudget}
        totalSpent={totalSpent}
      />

      {/* Budget Summary Table (Budget | Spent | Remaining | vs Last Month | Alert Tier) */}
      {budgetList.length > 0 && (
        <div className="card mb-6 overflow-x-auto">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Category Budget Overview &amp; Threshold Alerts
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Alerts trigger automatically at 70% (Watch), 90% (Critical), and 100% (Exceeded)
              </p>
            </div>
          </div>
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 uppercase text-[10px] tracking-wider">
                <th className="py-2 pr-3 font-semibold">Category</th>
                <th className="py-2 px-3 font-semibold text-right">Budget</th>
                <th className="py-2 px-3 font-semibold text-right">Spent</th>
                <th className="py-2 px-3 font-semibold text-right">Remaining</th>
                <th className="py-2 px-3 font-semibold text-right">vs Last Month</th>
                <th className="py-2 pl-3 font-semibold text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {budgetList.map((item) => (
                <tr key={`row-${item.catId}`} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="py-2.5 pr-3 font-semibold text-slate-800 dark:text-slate-100">{item.catName}</td>
                  <td className="py-2.5 px-3 text-right tabular-nums text-slate-600 dark:text-slate-300">{formatCurrency(item.limit)}</td>
                  <td className="py-2.5 px-3 text-right tabular-nums font-semibold text-slate-900 dark:text-white">{formatCurrency(item.spent)}</td>
                  <td className={`py-2.5 px-3 text-right tabular-nums font-bold ${item.remaining < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                    {item.remaining < 0 ? `-${formatCurrency(Math.abs(item.remaining))}` : formatCurrency(item.remaining)}
                  </td>
                  <td className="py-2.5 px-3 text-right tabular-nums text-slate-500 dark:text-slate-400">
                    {item.momDeltaPct === null ? '—' : `${item.momDeltaPct > 0 ? '+' : ''}${item.momDeltaPct}%`}
                  </td>
                  <td className="py-2.5 pl-3 text-right">
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                      item.isOver
                        ? 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                        : item.isCritical90
                        ? 'bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300'
                        : item.isWatch70
                        ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                        : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                    }`}>
                      {item.isOver ? '100% Exceeded' : item.isCritical90 ? '90% Critical' : item.isWatch70 ? '70% Watch' : 'On Track'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Category Budget Cards */}
      {budgetList.length === 0 ? (
        <div className="card">
          <EmptyState
            title="No expense categories budgeted yet"
            description="Create expense categories in Settings or set monthly limits to track your spending pace."
          />
        </div>
      ) : (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {budgetList.map((item) => (
          <div
            key={item.catId}
            className={`card flex flex-col justify-between border transition-all ${
              item.isOver
                ? 'border-rose-300 bg-rose-50/20 dark:bg-rose-950/10 shadow-sm'
                : item.isCritical90 || item.willOvershoot
                ? 'border-amber-300 bg-amber-50/20 dark:bg-amber-950/10 shadow-sm'
                : 'border-gray-100 dark:border-slate-800'
            }`}
          >
            <div>
              <div className="flex items-center justify-between mb-2">
                <h3 className="font-bold text-gray-900 dark:text-white text-sm">
                  {item.catName}
                </h3>
                <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                  item.isOver
                    ? 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                    : item.isCritical90
                    ? 'bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300'
                    : item.isWatch70 || item.willOvershoot
                    ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                    : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                }`}>
                  {item.isOver ? '100% Exceeded' : item.isCritical90 ? '90% Warning' : item.isWatch70 ? '70% Watch' : item.willOvershoot ? 'High Burn' : 'Safe Pace'}
                </span>
              </div>

              {/* Progress */}
              <div className="space-y-1 my-3">
                <div className="flex justify-between text-xs font-semibold">
                  <span className={item.isOver ? 'text-rose-600' : 'text-gray-900 dark:text-white'}>
                    {formatCurrency(item.spent)}
                  </span>
                  <span className="text-gray-400">Limit: {formatCurrency(item.limit)}</span>
                </div>
                <div className="w-full bg-gray-100 dark:bg-slate-700 h-2 rounded-full overflow-hidden">
                  <div
                    className={`h-2 rounded-full transition-all ${
                      item.isOver ? 'bg-rose-500' : item.willOvershoot ? 'bg-amber-500' : 'bg-emerald-500'
                    }`}
                    style={{ width: `${Math.min(item.pct, 100)}%` }}
                  ></div>
                </div>
                <div className="flex justify-between text-[11px] text-gray-500 dark:text-slate-400 pt-0.5">
                  <span>{item.pct.toFixed(0)}% consumed</span>
                  <span>{item.isOver ? `Exceeded by ${formatCurrency(item.spent - item.limit)}` : `${formatCurrency(item.limit - item.spent)} left`}</span>
                </div>
              </div>

              {/* Spending Velocity Pill */}
              <div className={`p-2 rounded-xl text-[11px] mb-3 flex items-center justify-between ${
                item.isOver
                  ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-900/50'
                  : item.willOvershoot
                  ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-900/50'
                  : 'bg-gray-50 dark:bg-slate-800/60 text-gray-600 dark:text-slate-400'
              }`}>
                <span>Burn: <strong>{formatCurrency(item.dailyBurnRate)}/day</strong></span>
                <span>
                  {item.isOver
                    ? 'Cap breached'
                    : item.willOvershoot
                    ? `Projected: ${formatCurrency(item.projectedSpend)}`
                    : `On track (+${formatCurrency(item.projectedDiff)})`}
                </span>
              </div>
            </div>


            <div className="pt-3 border-t border-gray-100 dark:border-slate-800 flex justify-end">
              <button
                onClick={() => {
                  setEditCategory(item)
                  setLimitInput(String(item.limit))
                  setThresholdInput(String(item.threshold))
                  setShowModal(true)
                }}
                className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 flex items-center gap-1"
              >
                <Pencil className="h-3.5 w-3.5" /> Adjust Budget
              </button>
            </div>
          </div>
        ))}
      </div>
      )}
      </>
      )}

      {/* Edit Budget Modal */}
      {showModal && editCategory && (
        <Modal
          isOpen={showModal}
          onClose={() => setShowModal(false)}
          title={`Set Budget Limit: ${editCategory.catName}`}
        >
          <form onSubmit={handleSaveBudget} className="space-y-4">
            <div>
              <label className="label">Monthly Spending Cap (₹)</label>
              <input
                type="number"
                placeholder="e.g. 15000"
                value={limitInput}
                onChange={(e) => setLimitInput(e.target.value)}
                className="input"
                autoFocus
                required
              />
            </div>

            <div>
              <label className="label">Alert Warning Threshold (%)</label>
              <input
                type="number"
                min="10"
                max="100"
                value={thresholdInput}
                onChange={(e) => setThresholdInput(e.target.value)}
                className="input"
                required
              />
              <p className="text-[11px] text-gray-500 mt-1">Show amber warning when spending reaches this percentage of budget</p>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowModal(false)} className="btn btn-secondary text-xs">
                Cancel
              </button>
              <button type="submit" disabled={saving} className="btn btn-primary text-xs">
                {saving ? 'Saving...' : 'Save Limit'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </Layout>
  )
}
