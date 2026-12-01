import { useState, useEffect, useCallback, lazy, Suspense } from 'react'
import { supabase } from '../lib/supabaseClient'
import { useAuth } from '../context/AuthContext'
import Layout from '../components/Layout'
import Modal from '../components/Modal'
import SkeletonPage from '../components/SkeletonLoader'
import EmptyState from '../components/EmptyState'
import ConfirmDialog from '../components/ConfirmDialog'
import ChartTooltip from '../components/ChartTooltip'
import ToolsMenu from '../components/ToolsMenu'
import { formatCurrency, formatCurrencyShort } from '../utils/formatCurrency'
import { enrichFundsWithCachedNavs, checkAndInvalidateMfCache } from '../utils/mfApi'
import { calculateTrueNetWorth } from '../utils/financialMathCore'
import { MAX_FINANCE_AMOUNT, customAssetSchema, validateWithSchema } from '../utils/formSchemas'
import {
  buildNetWorthTrendSeries,
  getCurrentSnapshotMonth,
  loadLocalNetWorthHistory,
  saveLocalNetWorthHistory,
  upsertLocalNetWorthSnapshot,
} from '../utils/netWorthHistory'
const FdRdTrackerModal = lazy(() => import('../components/FdRdTrackerModal'))

import {
  Wallet,
  Building,
  TrendingUp,
  TrendingDown,
  Shield,

  Plus,
  Trash2,
  Pencil,
  PieChart as PieIcon,
  CheckCircle2,
  Sparkles,
  ArrowUpRight,
  ArrowDownRight,
  Coins,
  CreditCard,
  Target,
  Landmark,
  Flame,
} from 'lucide-react'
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

const ASSET_TYPES = [
  { id: 'liquid', label: 'Bank Account / Liquid Cash', icon: Landmark },
  { id: 'fixed_deposit', label: 'Fixed Deposit / Recurring Deposit', icon: Shield },
  { id: 'epf_ppf', label: 'EPF / PPF / Provident Fund', icon: Coins },
  { id: 'gold', label: 'Physical / Digital Gold', icon: Sparkles },
  { id: 'real_estate', label: 'Real Estate / Property', icon: Building },
  { id: 'crypto', label: 'Crypto Assets', icon: Coins },
  { id: 'other', label: 'Other Investments', icon: Wallet },
]

const PALETTE = ['#10b981', '#3b82f6', '#8b5cf6', '#f59e0b', '#ec4899', '#06b6d4', '#6366f1']

export default function NetWorth({ isEmbedded = false }) {
  const { user } = useAuth()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  // Data sets
  const [mutualFundsTotal, setMutualFundsTotal] = useState(() => {
    checkAndInvalidateMfCache()
    try {
      const cached = localStorage.getItem('ft_cached_mutual_funds')
      if (cached) {
        const parsed = JSON.parse(cached)
        if (Array.isArray(parsed) && parsed.length > 0) {
          const enriched = enrichFundsWithCachedNavs(parsed)
          return enriched.reduce((s, f) => s + parseFloat(f.current_value || (f.units * f.current_nav) || 0), 0)
        }
      }
    } catch {}
    return 0
  })
  const [debtsTotal, setDebtsTotal] = useState(0)
  const [customAssets, setCustomAssets] = useState([])
  const [historySnapshots, setHistorySnapshots] = useState([])

  // Modals
  const [showAddModal, setShowAddModal] = useState(false)
  const [showFdModal, setShowFdModal] = useState(false)
  const [editTarget, setEditTarget] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [form, setForm] = useState({ name: '', type: 'liquid', value: '', notes: '' })
  const [assetFormErr, setAssetFormErr] = useState('')
  const [saving, setSaving] = useState(false)

  const persistCurrentSnapshot = useCallback(async ({ mfVal, assetsList, debtsVal }) => {
    if (!user?.id) return
    const assetsSum = (assetsList || []).reduce((s, a) => s + parseFloat(a.value || 0), 0)
    const totals = calculateTrueNetWorth({
      mutualFundsValue: mfVal,
      customAssets: assetsSum,
      debtsOutstanding: debtsVal,
    })
    const snapshotMonth = getCurrentSnapshotMonth()
    const snapshotPayload = {
      user_id: user.id,
      snapshot_month: snapshotMonth,
      recorded_at: new Date().toISOString().slice(0, 10),
      total_assets: Number(totals.totalAssets.toFixed(2)),
      total_liabilities: Number(totals.totalLiabilities.toFixed(2)),
      net_worth: Number(totals.netWorth.toFixed(2)),
      updated_at: new Date().toISOString(),
    }

    const nextLocal = upsertLocalNetWorthSnapshot(user.id, snapshotPayload)
    setHistorySnapshots(nextLocal)

    try {
      await supabase
        .from('net_worth_history')
        .upsert(snapshotPayload, { onConflict: 'user_id,snapshot_month' })
    } catch {
      // Local snapshot already stored cleanly as resilient fallback
    }
  }, [user])

  const fetchData = useCallback(async () => {
    checkAndInvalidateMfCache()
    if (!user) {
      setLoading(false)
      return
    }
    setLoading(true)
    setError('')
    try {
      // 1. Fetch MF Total
      const { data: mfData } = await supabase.from('mutual_funds').select('*').eq('user_id', user.id)
      const activeMf = Array.isArray(mfData) ? mfData : []
      const enrichedMf = enrichFundsWithCachedNavs(activeMf)
      const mfTotal = enrichedMf.reduce((s, f) => s + parseFloat(f.current_value || (f.units * f.current_nav) || f.invested_amount || 0), 0)
      setMutualFundsTotal(mfTotal)

      // 2. Fetch Debts Total
      const { data: debtData } = await supabase.from('debts').select('outstanding').eq('user_id', user.id)
      const nextDebtsTotal = debtData
        ? debtData.reduce((s, d) => s + parseFloat(d.outstanding || 0), 0)
        : 0
      setDebtsTotal(nextDebtsTotal)

      // 3. Fetch Custom Assets
      const { data: assetData, error: assetErr } = await supabase
        .from('net_worth_custom_assets')
        .select('*')
        .eq('user_id', user.id)
        .order('value', { ascending: false })

      const activeAssets = !assetErr && Array.isArray(assetData) ? assetData : []
      if (!assetErr && assetData) {
        setCustomAssets(assetData)
      }

      // 4. Fetch Historical Net Worth Snapshots (never fabricate synthetic multipliers)
      let loadedSnapshots = loadLocalNetWorthHistory(user.id)
      try {
        const { data: histData, error: histErr } = await supabase
          .from('net_worth_history')
          .select('snapshot_month, recorded_at, total_assets, total_liabilities, net_worth')
          .eq('user_id', user.id)
          .order('snapshot_month', { ascending: true })
          .limit(24)

        if (!histErr && Array.isArray(histData) && histData.length > 0) {
          loadedSnapshots = histData
          saveLocalNetWorthHistory(user.id, histData)
        }
      } catch {
        // Fallback to local snapshot store
      }
      setHistorySnapshots(loadedSnapshots)

      // Record baseline current-month snapshot if none recorded yet for this month
      const curMonth = getCurrentSnapshotMonth()
      const hasCurrentMonth = loadedSnapshots.some((s) => s.snapshot_month === curMonth)
      if (!hasCurrentMonth && (mfTotal > 0 || activeAssets.length > 0 || nextDebtsTotal > 0)) {
        await persistCurrentSnapshot({
          mfVal: mfTotal,
          assetsList: activeAssets,
          debtsVal: nextDebtsTotal,
        })
      }
    } catch {
      setError('Unable to load net worth assets.')
    } finally {
      setLoading(false)
    }
  }, [user, persistCurrentSnapshot])

  useEffect(() => {
    fetchData()

    const handleMfUpdated = () => fetchData()
    window.addEventListener('mutual-funds-updated', handleMfUpdated)
    return () => window.removeEventListener('mutual-funds-updated', handleMfUpdated)
  }, [fetchData])

  const flash = (msg) => {
    setSuccess(msg)
    setTimeout(() => setSuccess(''), 4000)
  }

  // Calculations via Centralized Financial Math Core
  const customAssetsTotal = customAssets.reduce((s, a) => s + parseFloat(a.value || 0), 0)
  const { totalAssets, totalLiabilities, netWorth } = calculateTrueNetWorth({
    mutualFundsValue: mutualFundsTotal,
    customAssets: customAssetsTotal,
    debtsOutstanding: debtsTotal,
  })

  // Milestone target calculation
  const milestoneTargets = [100000, 250000, 500000, 1000000, 2500000, 5000000, 10000000]
  const nextMilestone = milestoneTargets.find(m => m > netWorth) || (Math.ceil(netWorth / 1000000) + 1) * 1000000
  const prevMilestone = [...milestoneTargets].reverse().find(m => m <= netWorth) || 0
  const milestoneProgress = Math.min(Math.max(((netWorth - prevMilestone) / (nextMilestone - prevMilestone || 1)) * 100, 0), 100)

  // Real Historical Net Worth Trajectory (persisted monthly snapshots + live current month)
  const {
    series: trendData,
    growthPct,
    snapshotCount,
  } = buildNetWorthTrendSeries({
    snapshots: historySnapshots,
    currentAssets: totalAssets,
    currentLiabilities: totalLiabilities,
    currentNetWorth: netWorth,
  })

  // Pie Allocation Data
  const assetBreakdown = [
    { name: 'Mutual Funds (Groww)', value: Math.round(mutualFundsTotal) },
    ...customAssets.map(a => ({ name: a.name, value: Math.round(parseFloat(a.value || 0)) })),
  ].filter(a => a.value > 0)


  const handleSaveAsset = async (e) => {
    e.preventDefault()
    setAssetFormErr('')
    const validation = validateWithSchema(customAssetSchema, {
      name: form.name,
      type: form.type,
      value: form.value,
      notes: form.notes || '',
    })
    if (!validation.valid) {
      setAssetFormErr(validation.firstError)
      setError(validation.firstError)
      return
    }

    setSaving(true)
    setError('')
    try {
      const payload = {
        user_id: user?.id,
        name: validation.data.name,
        type: validation.data.type,
        value: validation.data.value,
        notes: validation.data.notes?.trim() || null,
      }

      let nextAssets = customAssets
      if (editTarget?.id) {
        const { error: updErr } = await supabase.from('net_worth_custom_assets').update(payload).eq('id', editTarget.id)
        if (updErr) throw updErr
        nextAssets = customAssets.map((a) => (a.id === editTarget.id ? { ...a, ...payload } : a))
        flash('Asset updated successfully!')
      } else {
        const { data: insRows, error: insErr } = await supabase.from('net_worth_custom_assets').insert(payload).select()
        if (insErr) throw insErr
        const inserted = insRows?.[0] || { ...payload, id: `local_${Date.now()}` }
        nextAssets = [inserted, ...customAssets]
        flash('Asset added to Net Worth!')
      }

      await persistCurrentSnapshot({
        mfVal: mutualFundsTotal,
        assetsList: nextAssets,
        debtsVal: debtsTotal,
      })

      setShowAddModal(false)
      setEditTarget(null)
      setAssetFormErr('')
      setForm({ name: '', type: 'liquid', value: '', notes: '' })
      fetchData()
    } catch {
      setError('Failed to save asset.')
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteAsset = async () => {
    if (!deleteTarget?.id) return
    try {
      await supabase.from('net_worth_custom_assets').delete().eq('id', deleteTarget.id)
      const nextAssets = customAssets.filter((a) => a.id !== deleteTarget.id)
      await persistCurrentSnapshot({
        mfVal: mutualFundsTotal,
        assetsList: nextAssets,
        debtsVal: debtsTotal,
      })
      flash('Asset removed.')
      setDeleteTarget(null)
      fetchData()
    } catch {
      setError('Unable to delete asset.')
    }
  }

  return (
    <Layout title="Consolidated Net Worth Visualizer" isEmbedded={isEmbedded}>
      {error && <div className="bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-900/50 text-xs p-3 rounded-lg mb-4">{error}</div>}
      {success && (
        <div className="bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900/50 text-xs p-3 rounded-lg mb-4 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          <span>{success}</span>
        </div>
      )}

      {loading ? (
        <SkeletonPage />
      ) : (
      <>
      {/* Main Net Worth Overview Header (Crisp Surface Aesthetic) */}
      <div className="card mb-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div>
            <span className="bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-900/60 text-xs px-2.5 py-1 rounded-full font-semibold inline-flex items-center gap-1.5 mb-2">
              <Landmark className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
              Total Financial Net Worth
            </span>
            <h2 className="text-3xl sm:text-4xl font-black tracking-tight text-slate-900 dark:text-white tabular-nums">
              {formatCurrency(netWorth)}
            </h2>
            <div className="flex flex-wrap items-center gap-4 text-xs pt-2">
              <span className="text-emerald-700 dark:text-emerald-400 font-semibold flex items-center gap-1 tabular-nums">
                <ArrowUpRight className="h-4 w-4" />
                Assets: {formatCurrency(totalAssets)}
              </span>
              <span className="text-slate-400">•</span>
              <span className="text-rose-700 dark:text-rose-400 font-semibold flex items-center gap-1 tabular-nums">
                <ArrowDownRight className="h-4 w-4" />
                Liabilities: {formatCurrency(totalLiabilities)}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <ToolsMenu
              label="Tools"
              items={[
                {
                  label: 'FIRE Simulator',
                  hint: 'Lean, Standard, Fat & Coast FIRE targets',
                  icon: Flame,
                  iconClass: 'text-amber-600 dark:text-amber-400',
                  onClick: () => window.dispatchEvent(new CustomEvent('open-fire-simulator')),
                },
                {
                  label: 'FD / RD Tracker',
                  hint: 'Fixed & Recurring Deposit maturities',
                  icon: Shield,
                  iconClass: 'text-teal-600 dark:text-teal-400',
                  onClick: () => setShowFdModal(true),
                },
              ]}
            />
            <button
              type="button"
              onClick={() => {
                setEditTarget(null)
                setForm({ name: '', type: 'liquid', value: '', notes: '' })
                setShowAddModal(true)
              }}
              className="btn-primary text-xs inline-flex items-center gap-1.5"
            >
              <Plus className="h-4 w-4" />
              <span>Add Asset</span>
            </button>
          </div>

        </div>
      </div>

      {/* Milestone Progress Banner */}
      <div className="card mb-6 bg-white dark:bg-slate-900 border border-gray-100 dark:border-slate-800 p-4 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-2">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400">
              <Target className="h-4 w-4" />
            </div>
            <div>
              <span className="text-xs font-bold text-gray-900 dark:text-white">Next Wealth Milestone: {formatCurrency(nextMilestone)}</span>
              <p className="text-[11px] text-gray-500 dark:text-slate-400">
                {formatCurrency(Math.max(nextMilestone - netWorth, 0))} remaining to achieve milestone
              </p>
            </div>
          </div>
          <span className="text-xs font-extrabold text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 px-3 py-1 rounded-full border border-amber-200 dark:border-amber-900/50 self-start sm:self-auto">
            {milestoneProgress.toFixed(1)}% Achieved
          </span>
        </div>
        <div className="w-full bg-gray-100 dark:bg-slate-800 rounded-full h-2.5 overflow-hidden">
          <div
            className="bg-gradient-to-r from-amber-500 to-emerald-500 h-2.5 rounded-full transition-all duration-500"
            style={{ width: `${milestoneProgress}%` }}
          />
        </div>
      </div>

      {/* Net Worth Growth Trajectory Historical Chart */}
      <div className="card mb-6 bg-white dark:bg-slate-900 border border-gray-100 dark:border-slate-800 p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h3 className="font-bold text-gray-900 dark:text-white text-sm">Net Worth Growth Trajectory</h3>
            <p className="text-xs text-gray-500 dark:text-slate-400">
              {snapshotCount >= 2
                ? `Tracked across ${snapshotCount} real monthly snapshots`
                : 'Real monthly snapshots build automatically as you save assets'}
            </p>
          </div>
          {growthPct !== null ? (
            <span
              className={`text-xs font-semibold px-2.5 py-1 rounded-lg ${
                growthPct >= 0
                  ? 'text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40'
                  : 'text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40'
              }`}
            >
              {growthPct >= 0 ? `+${growthPct}%` : `${growthPct}%`} Growth ({snapshotCount}M)
            </span>
          ) : (
            <span className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/40 px-2.5 py-1 rounded-lg">
              Baseline Snapshot
            </span>
          )}
        </div>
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
      </div>

      {/* Charts & Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
        {/* Asset Distribution */}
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

        {/* Assets vs Liabilities Bar */}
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


      {/* Asset List & Manager */}
      <div className="card">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-semibold text-gray-900 dark:text-white text-sm">Assets & Portfolio Breakdown</h3>
          <button
            onClick={() => {
              setEditTarget(null)
              setForm({ name: '', type: 'liquid', value: '', notes: '' })
              setShowAddModal(true)
            }}
            className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 flex items-center gap-1"
          >
            <Plus className="h-3.5 w-3.5" /> Add Bank / FD / Gold
          </button>
        </div>

        <div className="divide-y divide-gray-100 dark:divide-slate-800">
          {/* Automatic Mutual Funds Holding */}
          <div className="py-3.5 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300">
                <TrendingUp className="h-5 w-5" />
              </div>
              <div>
                <strong className="text-sm font-bold text-gray-900 dark:text-white block">
                  Groww Mutual Funds Portfolio
                </strong>
                <span className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                  Live AMFI NAV Tracked
                </span>
              </div>
            </div>
            <div className="text-right">
              <strong className="text-sm font-extrabold text-gray-900 dark:text-white block">
                {formatCurrency(mutualFundsTotal)}
              </strong>
              <span className="text-xs text-gray-500 dark:text-slate-400">Auto-calculated</span>
            </div>
          </div>

          {/* Custom User Assets */}
          {customAssets.length === 0 ? (
            <EmptyState
              icon={Landmark}
              title="No custom assets added yet"
              description="Add bank savings, FDs, gold, EPF/PPF, or real estate to track your complete net worth."
              action={
                <button
                  type="button"
                  onClick={() => {
                    setEditTarget(null)
                    setForm({ name: '', type: 'liquid', value: '', notes: '' })
                    setShowAddModal(true)
                  }}
                  className="btn-primary text-xs px-4 py-2 inline-flex items-center gap-1.5"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Bank / FD / Gold
                </button>
              }
            />
          ) : (
          customAssets.map((asset) => (
            <div key={asset.id} className="py-3.5 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-indigo-100 dark:bg-indigo-900/40 text-indigo-800 dark:text-indigo-300">
                  <Landmark className="h-5 w-5" />
                </div>
                <div>
                  <strong className="text-sm font-bold text-gray-900 dark:text-white block">
                    {asset.name}
                  </strong>
                  <span className="text-xs text-gray-500 dark:text-slate-400 capitalize">
                    {asset.type.replace('_', ' ')} {asset.notes ? `• ${asset.notes}` : ''}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-4">
                <div className="text-right">
                  <strong className="text-sm font-extrabold text-gray-900 dark:text-white block">
                    {formatCurrency(asset.value)}
                  </strong>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label={`Edit ${asset.name}`}
                    onClick={() => {
                      setEditTarget(asset)
                      setForm({
                        name: asset.name,
                        type: asset.type,
                        value: String(asset.value),
                        notes: asset.notes || '',
                      })
                      setShowAddModal(true)
                    }}
                    className="p-1.5 text-slate-500 hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-400 rounded-lg"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Remove ${asset.name}`}
                    onClick={() => setDeleteTarget(asset)}
                    className="p-1.5 text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 rounded-lg"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))
          )}
        </div>
      </div>
      </>
      )}

      {/* Add / Edit Modal */}
      {showAddModal && (
        <Modal
          isOpen={showAddModal}
          onClose={() => {
            setShowAddModal(false)
            setAssetFormErr('')
          }}
          title={editTarget ? 'Edit Asset' : 'Add Asset to Net Worth'}
        >
          <form onSubmit={handleSaveAsset} className="space-y-4">
            {assetFormErr && (
              <div role="alert" className="bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/50 text-red-700 dark:text-red-300 text-xs px-3 py-2 rounded-lg">
                {assetFormErr}
              </div>
            )}
            <div>
              <label className="label">Asset Name</label>
              <input
                type="text"
                placeholder="e.g. HDFC Salary Account, SBI Fixed Deposit"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="input-field text-sm"
                required
              />
            </div>

            <div>
              <label className="label">Asset Category</label>
              <select
                value={form.type}
                onChange={(e) => setForm({ ...form, type: e.target.value })}
                className="input-field text-sm"
              >
                {ASSET_TYPES.map((t) => (
                  <option key={t.id} value={t.id}>{t.label}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="label">Current Asset Value (₹)</label>
              <input
                type="number"
                min="0"
                max={MAX_FINANCE_AMOUNT}
                step="any"
                placeholder="e.g. 50000"
                value={form.value}
                onChange={(e) => setForm({ ...form, value: e.target.value })}
                className="input-field text-sm"
                required
              />
            </div>

            <div>
              <label className="label">Notes (Optional)</label>
              <input
                type="text"
                placeholder="e.g. 7.1% interest, matures Nov 2027"
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                className="input-field text-sm"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="btn-secondary text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="btn-primary text-xs"
              >
                {saving ? 'Saving...' : editTarget ? 'Update Asset' : 'Save Asset'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Delete Confirm Dialog */}
      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        title="Remove Asset?"
        message={`Are you sure you want to remove "${deleteTarget?.name}"?`}
        confirmLabel="Remove"
        danger
        onConfirm={handleDeleteAsset}
        onCancel={() => setDeleteTarget(null)}
      />

      {/* FD & RD Deposit Tracker Modal */}
      {showFdModal && (
        <Suspense fallback={null}>
          <FdRdTrackerModal
            isOpen={showFdModal}
            onClose={() => setShowFdModal(false)}
          />
        </Suspense>
      )}
    </Layout>
  )

}
