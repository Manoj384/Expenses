import { supabase } from '../../../lib/supabaseClient'
import { endOfMonth, startOfMonth } from '../../../utils/dateUtils'

function fmtYmd(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/**
 * Fetches scoped Dashboard widgets using explicit column projections (no select('*')).
 * Uses a 6-month trend window for chart rendering while `get_operating_summary` RPC
 * handles full-period server aggregation.
 */
export async function fetchDashboardWorkspaceData(userId) {
  const now = new Date()
  const twelveMonthsStart = fmtYmd(new Date(now.getFullYear(), now.getMonth() - 11, 1))
  const todayYmd = fmtYmd(now)

  const [
    sipRes,
    debtRes,
    recentRes,
    upcomingRes,
    mfRes,
    trendTxRes,
    catRes,
    assetRes,
    budgetRes,
    billRes,
    loansRes,
    loanInstallmentsRes,
  ] = await Promise.all([
    supabase
      .from('sips')
      .select('id, amount, active', { count: 'exact' })
      .eq('user_id', userId)
      .eq('active', true),

    supabase
      .from('debts')
      .select('id, name, outstanding, emi, due_day, target_date, status, debt_type')
      .eq('user_id', userId),

    supabase
      .from('transactions')
      .select('id, user_id, type, amount, note, date, category_id, payment_method_id, created_at, categories(name), payment_methods(name, type)')
      .eq('user_id', userId)
      .order('date', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(6),

    supabase
      .from('sips')
      .select('id, name, amount, frequency, next_due_date, active')
      .eq('user_id', userId)
      .eq('active', true)
      .order('next_due_date')
      .limit(5),

    supabase
      .from('mutual_funds')
      .select('id, scheme_name, units, avg_nav, current_nav, invested_amount, current_value, folio_number, last_updated')
      .eq('user_id', userId)
      .order('current_value', { ascending: false }),

    // Bounded 12-month window for Cashflow Trend (1M/3M/6M/12M) & fallback local calculations
    supabase
      .from('transactions')
      .select('id, type, amount, note, date, category_id')
      .eq('user_id', userId)
      .gte('date', twelveMonthsStart)
      .order('date', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(2000),

    supabase
      .from('categories')
      .select('id, name, type')
      .eq('user_id', userId),

    supabase
      .from('net_worth_custom_assets')
      .select('value')
      .eq('user_id', userId),

    supabase
      .from('budgets')
      .select('id, monthly_limit, category_id')
      .eq('user_id', userId),

    supabase
      .from('bills')
      .select('id, name, amount, due_day, is_paid')
      .eq('user_id', userId),

    supabase
      .from('loans')
      .select('id, loan_name, lender_name, loan_type, current_principal, emi_amount, due_day, status')
      .eq('user_id', userId)
      .eq('status', 'active')
      .order('current_principal', { ascending: false }),

    supabase
      .from('loan_installments')
      .select('id, loan_id, installment_number, due_date, emi_amount, payment_status')
      .eq('user_id', userId)
      .neq('payment_status', 'paid')
      .neq('payment_status', 'skipped')
      .gte('due_date', todayYmd)
      .order('due_date', { ascending: true })
      .limit(6),
  ])

  return {
    sipRes,
    debtRes,
    recentRes,
    upcomingRes,
    mfRes,
    trendTxRes,
    catRes,
    assetRes,
    budgetRes,
    billRes,
    loansRes,
    loanInstallmentsRes,
  }
}

export async function fetchDashboardRpcSummaries({ datePreset, startDate, endDate }) {
  const pStart = datePreset === 'all_time' ? null : startDate
  const pEnd = datePreset === 'all_time' ? null : endDate
  const curStart = startOfMonth()
  const curEnd = endOfMonth()
  const sameAsCurMonth = pStart === curStart && pEnd === curEnd

  const [periodRes, monthRes] = await Promise.all([
    supabase.rpc('get_operating_summary', { p_start_date: pStart, p_end_date: pEnd }),
    sameAsCurMonth
      ? Promise.resolve({ data: null, error: null })
      : supabase.rpc('get_operating_summary', { p_start_date: curStart, p_end_date: curEnd }),
  ])

  if (!periodRes.error && periodRes.data && typeof periodRes.data.totalIncome === 'number') {
    return {
      periodSummary: periodRes.data,
      monthSummary: sameAsCurMonth ? periodRes.data : monthRes.data || null,
    }
  }
  return { periodSummary: null, monthSummary: null }
}
