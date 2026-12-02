import { supabase } from '../../../lib/supabaseClient'
import { calculateOperatingSummary, calculateDebtSummary } from '../../../utils/financialMathCore'

/**
 * Fetches narrowed, explicit column projections for the AI Copilot financial context.
 * Avoids `select('*')` and computes derived totals centrally.
 */
export async function fetchAiFinancialSnapshot({
  userId,
  displayName,
  startOfMonth,
  endOfMonth,
  lastMonthStart,
  lastMonthEnd,
}) {
  const [{ data: txns }, { data: lastTxns }, { data: cats }] = await Promise.all([
    supabase
      .from('transactions')
      .select('amount, type, category_id, categories(name)')
      .eq('user_id', userId)
      .gte('date', startOfMonth)
      .lte('date', endOfMonth),
    supabase
      .from('transactions')
      .select('amount, type, category_id, categories(name)')
      .eq('user_id', userId)
      .gte('date', lastMonthStart)
      .lte('date', lastMonthEnd),
    supabase
      .from('categories')
      .select('id, name, type')
      .eq('user_id', userId),
  ])

  const opSummary = calculateOperatingSummary({
    transactions: txns || [],
    categories: cats || [],
  })
  const lastOpSummary = calculateOperatingSummary({
    transactions: lastTxns || [],
    categories: cats || [],
  })

  const income = opSummary.totalIncome
  const expense = opSummary.operatingExpenses

  const catNameMap = new Map((cats || []).map((c) => [c.id, c.name]))
  const buildCatSpend = (list) => {
    const map = {}
    ;(list || []).forEach((t) => {
      if (t.type !== 'income' && t.type !== 'savings' && t.type !== 'transfer' && t.type !== 'investment') {
        const amt = Number(t.amount) || 0
        const cat = t.categories?.name || catNameMap.get(t.category_id) || 'Other'
        map[cat] = (map[cat] || 0) + amt
      }
    })
    return map
  }

  const [{ data: debts }, { data: sipsData }, { data: mfsData }, { data: goalsData }] = await Promise.all([
    supabase.from('debts').select('id, name, outstanding, emi, status, debt_type').eq('user_id', userId),
    supabase.from('sips').select('id, name, amount, frequency, next_due_date, active').eq('user_id', userId).eq('active', true),
    supabase.from('mutual_funds').select('id, scheme_name, units, current_nav, avg_nav, current_value, invested_amount').eq('user_id', userId),
    supabase.from('goals').select('id, name, target_amount, current_amount, target_date').eq('user_id', userId),
  ])

  const totalDebt = calculateDebtSummary(debts || []).totalBorrowed

  const sipsList = sipsData || []
  const mfList = mfsData || []

  let totalMfValue = 0
  let totalMfGain = 0
  mfList.forEach((mf) => {
    const curVal = Number(mf.current_value) || (Number(mf.units || 0) * Number(mf.current_nav || 0))
    const invVal = Number(mf.invested_amount) || (Number(mf.units || 0) * Number(mf.avg_nav || 0))
    totalMfValue += curVal
    totalMfGain += (curVal - invVal)
  })

  const goalsList = goalsData || []
  const netSavings = income - expense
  const savingsRate = income > 0 ? Math.round((netSavings / income) * 100) : 0

  return {
    userName: displayName,
    monthIncome: income,
    monthExpense: expense,
    lastMonthIncome: lastOpSummary.totalIncome,
    lastMonthExpense: lastOpSummary.operatingExpenses,
    lastMonthCategorySpend: buildCatSpend(lastTxns),
    netSavings,
    savingsRate,
    categorySpend: buildCatSpend(txns),
    totalDebt,
    activeSips: sipsList.length,
    sipsList,
    debtsList: debts || [],
    totalMfValue,
    totalMfGain,
    mfList,
    goalsCount: goalsList.length,
    goalsTarget: goalsList.reduce((sum, g) => sum + (Number(g.target_amount) || 0), 0),
    goalsList,
    recentTxns: txns || [],
    capitalTransfers: opSummary.capitalTransfers,
  }
}

export async function fetchVoiceAssistantSnapshot(userId, displayName = 'there') {
  const [{ data: txns }, { data: bills }, { data: funds }] = await Promise.all([
    supabase.from('transactions').select('amount, date, type, note, categories(name)').eq('user_id', userId).limit(100),
    supabase.from('bills').select('name, amount, due_day, is_paid').eq('user_id', userId),
    supabase.from('mutual_funds').select('invested_amount, current_value').eq('user_id', userId),
  ])

  const mKey = new Date().toISOString().slice(0, 7)
  const mTxns = (txns || []).filter((t) => (t.date || '').startsWith(mKey))
  const monthlyExpense = mTxns.filter((t) => t.type === 'expense').reduce((s, t) => s + Number(t.amount || 0), 0)
  const monthlyIncome = mTxns.filter((t) => t.type === 'income').reduce((s, t) => s + Number(t.amount || 0), 0)

  const invested = (funds || []).reduce((s, f) => s + Number(f.invested_amount || 0), 0)
  const currentVal = (funds || []).reduce((s, f) => s + Number(f.current_value || 0), 0)

  return {
    userName: displayName || 'there',
    netWorth: currentVal,
    investedAmount: invested,
    currentPortfolio: currentVal,
    totalProfit: currentVal - invested,
    monthlyExpense,
    monthlyIncome,
    upcomingBills: (bills || []).filter((b) => !b.is_paid),
    transactions: txns || [],
    mutualFunds: funds || [],
    bills: bills || [],
  }
}

export async function recordVoiceLoggedTransaction(userId, parsedExpense) {
  const [catsRes, pmsRes] = await Promise.all([
    supabase.from('categories').select('id, name, type').eq('user_id', userId),
    supabase.from('payment_methods').select('id, name').eq('user_id', userId),
  ])

  const matchedCat =
    (catsRes.data || []).find((c) => c.name.toLowerCase().includes(parsedExpense.category.toLowerCase())) ||
    catsRes.data?.[0]
  const matchedPm =
    (pmsRes.data || []).find((pm) => pm.name.toLowerCase().includes(parsedExpense.paymentMethod.toLowerCase())) ||
    pmsRes.data?.[0]

  const { error } = await supabase.from('transactions').insert({
    user_id: userId,
    amount: parsedExpense.amount,
    type: parsedExpense.type,
    note: parsedExpense.description,
    date: parsedExpense.date,
    category_id: matchedCat?.id || null,
    payment_method_id: matchedPm?.id || null,
  })
  if (error) throw error
}
