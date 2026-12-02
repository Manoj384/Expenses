import { supabase } from '../../../lib/supabaseClient'

/**
 * Budgets repository owning Supabase reads/writes with explicit SQL columns.
 */
export async function fetchBudgetWorkspaceData(userId, { monthStart, monthEnd, prevStart, prevEnd }) {
  const [catRes, budRes, txRes, prevTxRes] = await Promise.all([
    supabase
      .from('categories')
      .select('id, name, type')
      .eq('user_id', userId)
      .eq('type', 'expense'),
    supabase
      .from('budgets')
      .select('id, user_id, category_id, monthly_limit, alert_threshold_pct, created_at')
      .eq('user_id', userId),
    supabase
      .from('transactions')
      .select('id, amount, category_id, type, note')
      .eq('user_id', userId)
      .gte('date', monthStart)
      .lte('date', monthEnd),
    supabase
      .from('transactions')
      .select('id, amount, category_id, type, note')
      .eq('user_id', userId)
      .gte('date', prevStart)
      .lte('date', prevEnd),
  ])

  return {
    categories: catRes.data || [],
    budgets: budRes.data || [],
    currentTxns: txRes.data || [],
    prevTxns: prevTxRes.data || [],
  }
}

export async function saveBudgetRecord({ budgetId, payload }) {
  if (budgetId) {
    const { error } = await supabase.from('budgets').update(payload).eq('id', budgetId)
    if (error) throw error
    return
  }
  const { error } = await supabase.from('budgets').insert(payload)
  if (error) throw error
}
