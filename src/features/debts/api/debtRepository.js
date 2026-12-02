import { supabase } from '../../../lib/supabaseClient'
import { logger } from '../../../utils/logger'

export const BASE_DEBT_COLUMNS =
  'id, user_id, name, person_name, debt_type, principal, outstanding, emi, due_day, notes, target_date, status, cleared_at, created_at'

export const EXTENDED_DEBT_COLUMNS = `${BASE_DEBT_COLUMNS}, institution, interest_rate, start_date, reopened_at, reopened_outstanding`

export const BASE_REPAYMENT_COLUMNS =
  'id, user_id, debt_id, amount, notes, paid_at, is_settlement, new_outstanding, txn_id, created_at'

export const EXTENDED_REPAYMENT_COLUMNS = `${BASE_REPAYMENT_COLUMNS}, updated_at, legacy_client_id`

export function isMissingColumnError(error) {
  if (!error) return false
  const code = String(error.code || '')
  const msg = String(error.message || '').toLowerCase()
  return (
    code === 'PGRST204' ||
    code === '42703' ||
    (msg.includes('column') && (msg.includes('does not exist') || msg.includes('schema cache')))
  )
}

export function isMissingTableOrFunctionError(error) {
  if (!error) return false
  const code = String(error.code || '')
  const msg = String(error.message || '').toLowerCase()
  return (
    code === 'PGRST205' ||
    code === 'PGRST202' ||
    code === '42P01' ||
    code === '42883' ||
    msg.includes('could not find the table') ||
    msg.includes('could not find the function') ||
    (msg.includes('relation') && msg.includes('does not exist')) ||
    (msg.includes('function') && msg.includes('does not exist'))
  )
}

export class SchemaMigrationPendingError extends Error {
  constructor(message, causeCode = '') {
    super(message)
    this.name = 'SchemaMigrationPendingError'
    this.code = causeCode
    this.isSchemaPending = true
  }
}

export function extractFriendlySupabaseError(error, fallbackMessage) {
  if (!error) return fallbackMessage
  if (isMissingTableOrFunctionError(error)) {
    return 'Database upgrade pending: run migrations 014_security_storage_and_rpc.sql and 017_atomic_debt_operations.sql in your Supabase SQL Editor.'
  }
  const raw = String(error.message || error.details || error.hint || '').trim()
  if (!raw) return fallbackMessage
  if (raw.includes('Failed to fetch') || raw.includes('NetworkError')) {
    return 'Network connection error. Please check your internet connection and try again.'
  }
  return raw
}

export async function fetchUserDebts(userId) {
  if (!userId) return { debts: [], schemaHasExtendedCols: true }

  const { data, error } = await supabase
    .from('debts')
    .select(EXTENDED_DEBT_COLUMNS)
    .eq('user_id', userId)
    .order('created_at', { ascending: false })

  if (!error) {
    return { debts: data || [], schemaHasExtendedCols: true }
  }

  if (isMissingColumnError(error)) {
    logger.warn('[debtRepository] Extended debt columns not yet present; falling back to base columns:', error.message)
    const fallback = await supabase
      .from('debts')
      .select(BASE_DEBT_COLUMNS)
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
    if (fallback.error) throw new Error(extractFriendlySupabaseError(fallback.error, 'Failed to load debt records.'))
    return { debts: fallback.data || [], schemaHasExtendedCols: false }
  }

  throw new Error(extractFriendlySupabaseError(error, 'Failed to load debt records.'))
}

export async function saveUserDebt({ editDebtId, userId, payload }) {
  if (!userId) throw new Error('You must be signed in to save debt records.')

  const stripExtended = ({ institution, interest_rate, start_date, reopened_at, reopened_outstanding, ...rest }) => rest

  if (editDebtId) {
    const { data, error } = await supabase
      .from('debts')
      .update(payload)
      .eq('id', editDebtId)
      .eq('user_id', userId)
      .select(EXTENDED_DEBT_COLUMNS)
      .single()

    if (!error) return { debt: data, strippedExtendedColumns: false }

    if (isMissingColumnError(error)) {
      logger.warn('[debtRepository] Saving debt without extended columns until migration 017 runs:', error.message)
      const fallback = await supabase
        .from('debts')
        .update(stripExtended(payload))
        .eq('id', editDebtId)
        .eq('user_id', userId)
        .select(BASE_DEBT_COLUMNS)
        .single()
      if (fallback.error) throw new Error(extractFriendlySupabaseError(fallback.error, 'Failed to update debt record.'))
      return { debt: fallback.data, strippedExtendedColumns: true }
    }

    throw new Error(extractFriendlySupabaseError(error, 'Failed to update debt record.'))
  }

  const insertPayload = { ...payload, user_id: userId }
  const { data, error } = await supabase
    .from('debts')
    .insert(insertPayload)
    .select(EXTENDED_DEBT_COLUMNS)
    .single()

  if (!error) return { debt: data, strippedExtendedColumns: false }

  if (isMissingColumnError(error)) {
    logger.warn('[debtRepository] Inserting debt without extended columns until migration 017 runs:', error.message)
    const fallback = await supabase
      .from('debts')
      .insert(stripExtended(insertPayload))
      .select(BASE_DEBT_COLUMNS)
      .single()
    if (fallback.error) throw new Error(extractFriendlySupabaseError(fallback.error, 'Failed to create debt record.'))
    return { debt: fallback.data, strippedExtendedColumns: true }
  }

  throw new Error(extractFriendlySupabaseError(error, 'Failed to create debt record.'))
}

export async function patchDebtExtendedMetadata({ debtId, userId, patch }) {
  if (!debtId || !userId || !patch || Object.keys(patch).length === 0) return { updated: false }
  const { data, error } = await supabase
    .from('debts')
    .update(patch)
    .eq('id', debtId)
    .eq('user_id', userId)
    .select(EXTENDED_DEBT_COLUMNS)
    .single()

  if (!error) return { updated: true, debt: data }
  if (isMissingColumnError(error)) {
    return { updated: false, schemaMissing: true }
  }
  throw new Error(extractFriendlySupabaseError(error, 'Failed to migrate extended debt metadata.'))
}

export async function deleteUserDebt({ debtId, userId, deleteLinkedTxns = true }) {
  if (!debtId || !userId) throw new Error('Invalid debt reference.')
  const { data, error } = await supabase.rpc('delete_debt_record', {
    p_debt_id: debtId,
    p_delete_linked_txns: Boolean(deleteLinkedTxns),
  })

  if (error) {
    if (isMissingTableOrFunctionError(error)) {
      throw new SchemaMigrationPendingError(extractFriendlySupabaseError(error), error.code)
    }
    throw new Error(extractFriendlySupabaseError(error, 'Failed to delete debt record atomically.'))
  }
  return data
}

export async function fetchDebtRepaymentsFromDb(debtId, userId) {
  if (!debtId || !userId) return []
  const { data, error } = await supabase
    .from('debt_repayments')
    .select(EXTENDED_REPAYMENT_COLUMNS)
    .eq('debt_id', debtId)
    .eq('user_id', userId)
    .order('paid_at', { ascending: false })

  if (!error) return data || []

  if (isMissingColumnError(error)) {
    const fallback = await supabase
      .from('debt_repayments')
      .select(BASE_REPAYMENT_COLUMNS)
      .eq('debt_id', debtId)
      .eq('user_id', userId)
      .order('paid_at', { ascending: false })
    if (fallback.error) {
      if (isMissingTableOrFunctionError(fallback.error)) {
        throw new SchemaMigrationPendingError(
          extractFriendlySupabaseError(fallback.error),
          fallback.error.code
        )
      }
      throw new Error(extractFriendlySupabaseError(fallback.error, 'Failed to load repayment history.'))
    }
    return fallback.data || []
  }

  if (isMissingTableOrFunctionError(error)) {
    throw new SchemaMigrationPendingError(extractFriendlySupabaseError(error), error.code)
  }

  throw new Error(extractFriendlySupabaseError(error, 'Failed to load repayment history.'))
}

export async function fetchRecentDebtRepaymentsWindow(userId, startIso, endIso) {
  if (!userId || !startIso) return []
  let query = supabase
    .from('debt_repayments')
    .select('id, debt_id, amount, paid_at, is_settlement, notes')
    .eq('user_id', userId)
    .gte('paid_at', startIso)
    .order('paid_at', { ascending: false })

  if (endIso) {
    query = query.lte('paid_at', endIso)
  }

  const { data, error } = await query
  if (error) {
    logger.warn('[debtRepository] Could not fetch recent repayments comparison window:', error.message)
    return []
  }
  return data || []
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export async function migrateLegacyRepaymentsViaRpc({ debtId, entries }) {
  if (!debtId || !entries || entries.length === 0) {
    return { insertedCount: 0, skippedCount: 0 }
  }
  const cleanEntries = entries.map((row) => ({
    legacy_id: row.legacy_id ? String(row.legacy_id) : null,
    amount: row.amount,
    notes: row.notes || 'Migrated repayment record',
    paid_at: row.paid_at,
    local_date: row.local_date || null,
    is_settlement: Boolean(row.is_settlement),
    new_outstanding: row.new_outstanding ?? 0,
    txn_id: row.txn_id && UUID_REGEX.test(String(row.txn_id)) ? String(row.txn_id) : null,
  }))

  const { data, error } = await supabase.rpc('migrate_legacy_debt_repayments', {
    p_debt_id: debtId,
    p_entries: cleanEntries,
  })

  if (error) {
    if (isMissingTableOrFunctionError(error)) {
      throw new SchemaMigrationPendingError(extractFriendlySupabaseError(error), error.code)
    }
    throw new Error(extractFriendlySupabaseError(error, 'Failed to migrate local repayment records.'))
  }
  return {
    insertedCount: Number(data?.insertedCount ?? 0),
    skippedCount: Number(data?.skippedCount ?? 0),
  }
}

export async function fetchLinkedTransactionById({ txnId, userId }) {
  if (!txnId || !userId) return null
  const { data, error } = await supabase
    .from('transactions')
    .select('id, type, amount, note, date, created_at')
    .eq('id', txnId)
    .eq('user_id', userId)
    .maybeSingle()

  if (error) {
    throw new Error(extractFriendlySupabaseError(error, 'Failed to load linked transaction.'))
  }
  return data
}

export async function createSplitShareDebts({ validFriends, desc, userId }) {
  if (!userId) throw new Error('You must be signed in to add split debts.')
  if (!Array.isArray(validFriends) || validFriends.length === 0) {
    throw new Error('Add at least one person with a valid split share.')
  }

  const cleanDesc = String(desc || '').trim() || 'Shared Expense'
  const payloads = validFriends.map((friend) => {
    const share = Math.round(Number(friend.amount || 0) * 100) / 100
    if (!Number.isFinite(share) || share <= 0) {
      throw new Error(`Invalid split share amount for ${friend.name || 'friend'}.`)
    }
    const person = String(friend.name || '').trim()
    if (!person) {
      throw new Error('Each split friend entry must have a name.')
    }
    return {
      user_id: userId,
      name: `${cleanDesc} — ${person}`,
      person_name: person,
      debt_type: 'lent',
      principal: share,
      outstanding: share,
      emi: 0,
      due_day: null,
      notes: `Split Bill: ${cleanDesc}`,
      target_date: null,
      status: 'active',
    }
  })

  const { data, error } = await supabase
    .from('debts')
    .insert(payloads)
    .select(BASE_DEBT_COLUMNS)

  if (error) {
    throw new Error(extractFriendlySupabaseError(error, 'Failed to save split bill shares.'))
  }
  return data || []
}
