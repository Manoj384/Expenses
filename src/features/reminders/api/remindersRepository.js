import { supabase } from '../../../lib/supabaseClient'

export async function fetchReminderFilterOptions(userId) {
  const [catsRes, pmRes] = await Promise.all([
    supabase.from('categories').select('id, name, type').eq('user_id', userId),
    supabase.from('payment_methods').select('id, name').eq('user_id', userId),
  ])
  return {
    categories: catsRes.data || [],
    paymentMethods: pmRes.data || [],
  }
}

export async function postReminderTransaction(payload) {
  const { error } = await supabase.from('transactions').insert(payload)
  if (error) throw error
}
