import { supabase } from '../../../lib/supabaseClient'

/**
 * CashFlow Calendar repository using explicit SQL-verified columns (no select('*')).
 */
export async function fetchCalendarWindowData(userId, { transactions = [], sips = [], debts = [] } = {}) {
  const [txRes, sipRes, debtRes] = await Promise.all([
    transactions.length === 0
      ? supabase
          .from('transactions')
          .select('id, amount, type, note, date, category_id, categories(name)')
          .eq('user_id', userId)
      : Promise.resolve({ data: transactions }),
    sips.length === 0
      ? supabase
          .from('sips')
          .select('id, name, amount, frequency, next_due_date, active')
          .eq('user_id', userId)
      : Promise.resolve({ data: sips }),
    debts.length === 0
      ? supabase
          .from('debts')
          .select('id, name, outstanding, emi, due_day, target_date, status, debt_type')
          .eq('user_id', userId)
      : Promise.resolve({ data: debts }),
  ])

  return {
    transactions: txRes.data || transactions,
    sips: sipRes.data || sips,
    debts: debtRes.data || debts,
  }
}
