import { supabase } from '../../../lib/supabaseClient'
import { fetchGoalMetadataMap } from '../utils/goalMetadataSync'

/**
 * Goals repository owning Supabase queries with explicit columns.
 * Note: `public.goals` rows intentionally omit `notes`/`description` (see SEC-02-02);
 * rich metadata lives in `goal_metadata` under strict RLS.
 */
export async function fetchGoalsWorkspaceData(userId) {
  return Promise.allSettled([
    supabase
      .from('goals')
      .select('id, user_id, name, target_amount, current_amount, target_date, category, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false }),
    supabase
      .from('sips')
      .select('id, name, amount, frequency, next_due_date, active')
      .eq('user_id', userId),
    supabase
      .from('payment_methods')
      .select('id, name, type')
      .eq('user_id', userId)
      .order('name'),
    fetchGoalMetadataMap(userId),
  ])
}

export async function saveGoalRecord({ editGoalId, payload }) {
  if (editGoalId) {
    const { error } = await supabase.from('goals').update(payload).eq('id', editGoalId)
    if (error) throw error
    return editGoalId
  }
  const { data, error } = await supabase.from('goals').insert(payload).select('id')
  if (error) throw error
  return data?.[0]?.id || null
}

export async function updateGoalCurrentAmount(goalId, amount) {
  return supabase.from('goals').update({ current_amount: amount }).eq('id', goalId)
}

export async function deleteGoalRecord(goalId) {
  return supabase.from('goals').delete().eq('id', goalId)
}

export async function insertGoalContributionTransaction(txPayload) {
  return supabase.from('transactions').insert(txPayload)
}

export async function updateGoalContributionTransaction(txId, patch) {
  return supabase.from('transactions').update(patch).eq('id', txId)
}

export async function deleteGoalContributionTransaction(txId) {
  return supabase.from('transactions').delete().eq('id', txId)
}
