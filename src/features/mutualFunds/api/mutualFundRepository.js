import { supabase } from '../../../lib/supabaseClient'
import { logger } from '../../../utils/logger'

const MUTUAL_FUND_COLUMNS =
  'id, user_id, scheme_code, scheme_name, fund_house, category, units, avg_nav, invested_amount, current_nav, current_value, folio_number, last_updated, created_at'

export async function fetchUserMutualFunds(userId) {
  const { data, error } = await supabase
    .from('mutual_funds')
    .select(MUTUAL_FUND_COLUMNS)
    .eq('user_id', userId)
    .order('current_value', { ascending: false })

  if (error) throw error
  return data || []
}

export async function updateMutualFundNavSnapshot(userId, fund, payload) {
  if (fund.id && !String(fund.id).startsWith('groww_')) {
    return supabase.from('mutual_funds').update(payload).eq('id', fund.id)
  }
  if (fund.folio_number) {
    return supabase
      .from('mutual_funds')
      .update(payload)
      .eq('user_id', userId)
      .eq('folio_number', fund.folio_number)
  }
  return null
}

export async function saveMutualFundHolding({ editId, payload }) {
  if (editId) {
    const { error } = await supabase.from('mutual_funds').update(payload).eq('id', editId)
    if (error) throw error
    return
  }
  const { error } = await supabase.from('mutual_funds').insert(payload)
  if (error) throw error
}

export async function deleteMutualFundHolding(id) {
  const { error } = await supabase.from('mutual_funds').delete().eq('id', id)
  if (error) throw error
}

export async function replaceUserMutualFundHoldings(userId, payload) {
  await supabase.from('mutual_funds').delete().eq('user_id', userId)
  const { error } = await supabase.from('mutual_funds').insert(payload)
  if (error) {
    logger.warn('Batch insert error, falling back to sequential insert:', error)
    for (const item of payload) {
      await supabase.from('mutual_funds').insert(item).catch(() => {})
    }
  }
}
