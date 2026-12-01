import { useState, useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import Layout from '../components/Layout'
import CashflowForecastModal from '../components/CashflowForecastModal'
import IncomeTaxPlannerModal from '../components/IncomeTaxPlannerModal'
import FireSimulatorModal from '../components/FireSimulatorModal'
import FinancialHealthScoreModal from '../components/FinancialHealthScoreModal'
import CashFlowCalendarModal from '../components/CashFlowCalendarModal'
import SpendingStreakModal from '../components/SpendingStreakModal'
import TaxHarvestingModal from '../components/TaxHarvestingModal'
import ItemizedBillSplitterModal from '../components/ItemizedBillSplitterModal'
import SubscriptionGhostHunterModal from '../components/SubscriptionGhostHunterModal'
import { supabase } from '../lib/supabaseClient'
import { useAuth } from '../context/AuthContext'
import {
  CalendarDays,
  Calculator,
  Flame,
  Award,
  Skull,
  Calendar,
  Sparkles,
  Zap,
  Receipt,
  Percent,
} from 'lucide-react'

export default function FinancialPlanningPage({ isEmbedded = false }) {
  const { user } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const initialTab = searchParams.get('tab') || 'forecast'
  const [activeTab, setActiveTab] = useState(initialTab)
  const [mutualFunds, setMutualFunds] = useState([])
  const [transactions, setTransactions] = useState([])

  useEffect(() => {
    if (!user) return
    const loadData = async () => {
      try {
        const [{ data: funds }, { data: txns }] = await Promise.all([
          supabase.from('mutual_funds').select('*').eq('user_id', user.id),
          supabase.from('transactions').select('*').eq('user_id', user.id).limit(200),
        ])
        if (funds) setMutualFunds(funds)
        if (txns) setTransactions(txns)
      } catch {}
    }
    loadData()
  }, [user])

  useEffect(() => {
    const tabFromUrl = searchParams.get('tab')
    if (tabFromUrl && tabFromUrl !== activeTab) {
      setActiveTab(tabFromUrl)
    }
  }, [searchParams, activeTab])

  const handleTabChange = (tabId) => {
    setActiveTab(tabId)
    setSearchParams({ tab: tabId })
  }

  const tabs = [
    {
      id: 'forecast',
      label: '90-Day Forecast',
      icon: CalendarDays,
      color: 'text-blue-500',
      description: 'Predictive bank balance and cash flow runway forecasting (30, 60, 90 days)',
    },
    {
      id: 'tax-harvest',
      label: 'Tax-Gain Harvesting',
      icon: Percent,
      color: 'text-emerald-500',
      description: 'Sec 112A ₹1.25 Lakh annual tax-free capital gains harvesting & tax-loss offset optimizer',
    },
    {
      id: 'splitter',
      label: 'Camera Bill-Splitter',
      icon: Receipt,
      color: 'text-teal-500',
      description: 'Itemized bill OCR reader, friend-to-dish allocation & instant WhatsApp UPI payment links',
    },
    {
      id: 'ghost',
      label: 'Subscription Sentinel',
      icon: Skull,
      color: 'text-rose-500',
      description: 'Detects stealth price hikes (>10%), zombie recurring charges & provides 1-click cancellation deep links',
    },
    {
      id: 'tax',
      label: 'Tax Regime Planner',
      icon: Calculator,
      color: 'text-emerald-500',
      description: 'FY 2026-27 Old vs New tax regime simulator with 80C, 80D, and HRA optimizations',
    },
    {
      id: 'fire',
      label: 'FIRE Freedom Simulator',
      icon: Flame,
      color: 'text-amber-500',
      description: 'Financial Independence & Early Retirement calculator with Monte Carlo market volatility trials',
    },
    {
      id: 'health',
      label: 'Health & Wealth Score',
      icon: Award,
      color: 'text-emerald-500',
      description: '100-point wealth fitness diagnostic across savings, buffer, debt ratio & SIPs',
    },
    {
      id: 'calendar',
      label: 'Cash Flow Calendar',
      icon: Calendar,
      color: 'text-indigo-500',
      description: 'Day-by-day bill reminders, scheduled SIP debits and expense activity calendar',
    },
    {
      id: 'streaks',
      label: 'Habit Streaks',
      icon: Flame,
      color: 'text-orange-500',
      description: 'Daily budget discipline streaks, rank levels, and gamified achievement badges',
    },
  ]

  const currentTabObj = tabs.find((t) => t.id === activeTab) || tabs[0]

  return (
    <Layout title="Financial Planning & Toolkit Suite" isEmbedded={isEmbedded}>
      <div className="space-y-6">
        {/* Top Header & Tab Selector Bar */}
        <div className="card p-5 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 mb-1 flex-wrap">
                <span className="bg-indigo-50 dark:bg-indigo-950/60 text-[#4F46E5] dark:text-indigo-300 font-semibold px-2.5 py-0.5 rounded-full text-[11px] inline-flex items-center gap-1 border border-indigo-200 dark:border-indigo-800">
                  <Sparkles className="h-3 w-3" />
                  Simulators &amp; Scenarios
                </span>
                <span className="bg-amber-50 dark:bg-amber-950/40 text-[#B45309] dark:text-amber-300 text-[11px] font-medium px-2.5 py-0.5 rounded-full border border-amber-200 dark:border-amber-800">
                  Projection / Simulated Outputs
                </span>
              </div>
              <h3 className="text-base sm:text-lg font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                Forecasting, Tax &amp; FIRE Toolkit
              </h3>
              <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-0.5">
                {currentTabObj.description}
              </p>
            </div>
          </div>

          {/* Tab Navigation Buttons */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2 pt-3 border-t border-[#E2E8F0] dark:border-[#334155]">
            {tabs.map((tab) => {
              const Icon = tab.icon
              const isActive = activeTab === tab.id
              return (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => handleTabChange(tab.id)}
                  className={`flex items-center gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold transition-colors text-left ${
                    isActive
                      ? 'bg-[#4F46E5] text-white shadow-2xs'
                      : 'bg-[#F8FAFC] dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155] text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC]'
                  }`}
                >
                  <Icon className={`h-4 w-4 flex-shrink-0 ${isActive ? 'text-white' : tab.color}`} />
                  <span className="truncate">{tab.label}</span>
                </button>
              )
            })}
          </div>
        </div>

        {/* Main Content Area rendered directly in the right window */}
        <div className="card p-5 sm:p-6 bg-white dark:bg-slate-900 border border-gray-100 dark:border-slate-800 shadow-sm">
          {activeTab === 'forecast' && (
            <CashflowForecastModal isOpen={true} isEmbedded={true} onClose={() => {}} />
          )}

          {activeTab === 'tax-harvest' && (
            <TaxHarvestingModal isOpen={true} isEmbedded={true} mutualFunds={mutualFunds} onClose={() => {}} />
          )}

          {activeTab === 'splitter' && (
            <ItemizedBillSplitterModal isOpen={true} isEmbedded={true} onClose={() => {}} />
          )}

          {activeTab === 'ghost' && (
            <SubscriptionGhostHunterModal isOpen={true} isEmbedded={true} transactions={transactions} onClose={() => {}} />
          )}

          {activeTab === 'tax' && (
            <IncomeTaxPlannerModal isOpen={true} isEmbedded={true} onClose={() => {}} />
          )}

          {activeTab === 'fire' && (
            <FireSimulatorModal isOpen={true} isEmbedded={true} onClose={() => {}} />
          )}

          {activeTab === 'health' && (
            <FinancialHealthScoreModal isOpen={true} isEmbedded={true} onClose={() => {}} />
          )}

          {activeTab === 'calendar' && (
            <CashFlowCalendarModal isOpen={true} isEmbedded={true} onClose={() => {}} />
          )}

          {activeTab === 'streaks' && (
            <SpendingStreakModal isOpen={true} isEmbedded={true} onClose={() => {}} />
          )}
        </div>
      </div>
    </Layout>
  )
}
