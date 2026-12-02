import { supabase } from '../../../lib/supabaseClient'
import { logger } from '../../../utils/logger'

/**
 * Backup & Recovery repository encapsulating full-account backup export,
 * wipe/replace, deduplication key lookup, and chunked batch upsert.
 */
export async function fetchAllCloudEntitiesForBackup(userId) {
  const [catRes, pmRes, txRes, mfRes, debtRes, sipRes, goalRes, budRes] = await Promise.all([
    supabase.from('categories').select('*').eq('user_id', userId),
    supabase.from('payment_methods').select('*').eq('user_id', userId),
    supabase.from('transactions').select('*').eq('user_id', userId),
    supabase.from('mutual_funds').select('*').eq('user_id', userId),
    supabase.from('debts').select('*').eq('user_id', userId),
    supabase.from('sips').select('*').eq('user_id', userId),
    supabase.from('goals').select('*').eq('user_id', userId),
    supabase.from('budgets').select('*').eq('user_id', userId),
  ])

  return {
    categories: catRes.data || [],
    payment_methods: pmRes.data || [],
    transactions: txRes.data || [],
    mutual_funds: mfRes.data || [],
    debts: debtRes.data || [],
    sips: sipRes.data || [],
    goals: goalRes.data || [],
    budgets: budRes.data || [],
  }
}

export async function purgePersonalCloudEntities(userId) {
  await Promise.all([
    supabase.from('transactions').delete().eq('user_id', userId),
    supabase.from('mutual_funds').delete().eq('user_id', userId),
    supabase.from('debts').delete().eq('user_id', userId),
    supabase.from('sips').delete().eq('user_id', userId),
    supabase.from('goals').delete().eq('user_id', userId),
    supabase.from('budgets').delete().eq('user_id', userId),
  ])
}

export async function fetchTransactionDedupeSnapshots(userId) {
  const { data } = await supabase
    .from('transactions')
    .select('date, amount, note, type')
    .eq('user_id', userId)
  return data || []
}

export async function upsertEntityChunks(table, rows, label, chunkSize = 200) {
  for (let i = 0; i < rows.length; i += chunkSize) {
    const chunk = rows.slice(i, i + chunkSize)
    const { error } = await supabase.from(table).upsert(chunk, { onConflict: 'id' })
    if (error) logger.warn(`${label} batch error:`, error)
  }
}
