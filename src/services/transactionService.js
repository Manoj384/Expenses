import { supabase } from '../lib/supabaseClient.js'
import { enqueueOfflineMutation } from '../utils/offlineSyncQueue.js'

/**
 * Transaction Service & Repository
 * Centralizes all Supabase database queries, explicit column projections,
 * keyset/cursor pagination, user isolation, and offline-queue fallback.
 */

export const PAGE_SIZE = 50

export const BASE_TRANSACTION_SELECT =
  'id, user_id, type, amount, note, date, category_id, payment_method_id, created_at, categories(id, name, type), payment_methods(id, name, type)'

function normalizeSavingsType(t) {
  if (!t) return t
  const isSavings =
    t.type === 'savings' ||
    t.note?.startsWith('[Savings]') ||
    (typeof localStorage !== 'undefined' && localStorage.getItem(`ft_tx_type_${t.id}`) === 'savings')
  return isSavings ? { ...t, type: 'savings' } : t
}

export async function fetchTransactionFilters(userId) {
  if (!userId || !supabase) return { categories: [], paymentMethods: [] }
  const [catsRes, pmRes] = await Promise.all([
    supabase.from('categories').select('id, name, type').eq('user_id', userId).order('name'),
    supabase.from('payment_methods').select('id, name, type').eq('user_id', userId).order('name'),
  ])
  return {
    categories: catsRes.data || [],
    paymentMethods: pmRes.data || [],
  }
}

export async function fetchTransactionsPage({
  userId,
  filters = {},
  searchQuery = '',
  sortBy = 'date_desc',
  page = 1,
  pageSize = 25,
  cursor = null,
}) {
  if (!userId) throw new Error('User ID is required to fetch transactions')
  if (!supabase) return { data: [], totalCount: 0, nextCursor: null }

  let q = supabase
    .from('transactions')
    .select(BASE_TRANSACTION_SELECT, { count: 'exact' })
    .eq('user_id', userId)

  if (sortBy === 'date_asc') {
    q = q.order('date', { ascending: true }).order('created_at', { ascending: true })
  } else if (sortBy === 'amount_desc') {
    q = q.order('amount', { ascending: false }).order('date', { ascending: false })
  } else if (sortBy === 'amount_asc') {
    q = q.order('amount', { ascending: true }).order('date', { ascending: false })
  } else {
    q = q.order('date', { ascending: false }).order('created_at', { ascending: false })
  }

  // Use true keyset cursor seeking for forward default-sorted ledger browsing
  if (sortBy === 'date_desc' && cursor?.date && cursor?.created_at) {
    q = q
      .or(`date.lt.${cursor.date},and(date.eq.${cursor.date},created_at.lt.${cursor.created_at})`)
      .limit(pageSize)
  } else {
    const from = (Math.max(1, page) - 1) * pageSize
    const to = from + pageSize - 1
    q = q.range(from, to)
  }

  if (filters.type) {
    if (filters.type === 'savings') {
      q = q.or('type.eq.savings,note.ilike.%[Savings]%')
    } else {
      q = q.eq('type', filters.type)
    }
  }
  if (filters.category_id) q = q.eq('category_id', filters.category_id)
  if (filters.payment_method_id) q = q.eq('payment_method_id', filters.payment_method_id)
  if (filters.start_date) q = q.gte('date', filters.start_date)
  if (filters.end_date) q = q.lte('date', filters.end_date)

  const trimmed = String(searchQuery || '').trim()
  if (trimmed) {
    const numericVal = Number(trimmed)
    if (Number.isFinite(numericVal) && /^\d+(\.\d+)?$/.test(trimmed)) {
      q = q.or(`amount.eq.${numericVal},note.ilike.%${trimmed}%`)
    } else {
      q = q.ilike('note', `%${trimmed}%`)
    }
  }

  const { data, error, count } = await q
  if (error) throw error

  const normalized = (data || []).map(normalizeSavingsType)
  const lastRow = normalized[normalized.length - 1]
  const nextCursor =
    normalized.length === pageSize && lastRow?.date && lastRow?.created_at
      ? { date: lastRow.date, created_at: lastRow.created_at }
      : null

  return { data: normalized, totalCount: count || 0, nextCursor }
}

export async function fetchTransactions({ userId, filters = {}, page = 1, pageSize = PAGE_SIZE }) {
  return fetchTransactionsPage({ userId, filters, page, pageSize })
}

export async function createTransaction({ userId, transaction }) {
  if (!userId) throw new Error('User ID is required')
  if (!transaction.amount || transaction.amount <= 0) {
    throw new Error('Valid transaction amount is required')
  }

  const payload = {
    user_id: userId,
    type: transaction.type,
    amount: parseFloat(transaction.amount),
    category_id: transaction.category_id || null,
    payment_method_id: transaction.payment_method_id || null,
    note: transaction.note || null,
    date: transaction.date,
  }

  try {
    const { data, error } = await supabase
      .from('transactions')
      .insert(payload)
      .select(BASE_TRANSACTION_SELECT)
      .single()

    if (error) throw error
    return data
  } catch (err) {
    if ((typeof navigator !== 'undefined' && !navigator.onLine) || err?.message?.includes('fetch') || err?.message?.includes('network')) {
      const syntheticId = `offline_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
      const syntheticItem = { ...payload, id: syntheticId, created_at: new Date().toISOString(), _isOffline: true }
      await enqueueOfflineMutation({
        id: syntheticId,
        type: 'insert',
        table: 'transactions',
        payload,
      })
      return syntheticItem
    }
    throw err
  }
}

export async function updateTransaction({ id, transaction }) {
  if (!id) throw new Error('Transaction ID is required')

  const payload = {
    type: transaction.type,
    amount: parseFloat(transaction.amount),
    category_id: transaction.category_id || null,
    payment_method_id: transaction.payment_method_id || null,
    note: transaction.note || null,
    date: transaction.date,
  }

  try {
    const { data, error } = await supabase
      .from('transactions')
      .update(payload)
      .eq('id', id)
      .select(BASE_TRANSACTION_SELECT)
      .single()

    if (error) throw error
    return data
  } catch (err) {
    if ((typeof navigator !== 'undefined' && !navigator.onLine) || err?.message?.includes('fetch') || err?.message?.includes('network')) {
      await enqueueOfflineMutation({
        id: `update_${id}_${Date.now()}`,
        type: 'update',
        table: 'transactions',
        payload: { ...payload, id },
      })
      return { ...payload, id, _isOffline: true }
    }
    throw err
  }
}

export async function deleteTransaction(id) {
  if (!id) throw new Error('Transaction ID is required')
  try {
    const { error } = await supabase.from('transactions').delete().eq('id', id)
    if (error) throw error
    return true
  } catch (err) {
    if ((typeof navigator !== 'undefined' && !navigator.onLine) || err?.message?.includes('fetch') || err?.message?.includes('network')) {
      await enqueueOfflineMutation({
        id: `delete_${id}_${Date.now()}`,
        type: 'delete',
        table: 'transactions',
        payload: { id },
      })
      return true
    }
    throw err
  }
}

export async function restoreDeletedTransaction(userId, restoredTransaction) {
  const { data, error } = await supabase
    .from('transactions')
    .insert({ ...restoredTransaction, user_id: userId })
    .select(BASE_TRANSACTION_SELECT)
  if (error) throw error
  return data || []
}

export async function bulkInsertTransactions(rows) {
  const { error } = await supabase.from('transactions').insert(rows)
  if (error) throw error
}

export async function fetchDuplicateCandidateTransactions(userId) {
  const { data, error } = await supabase
    .from('transactions')
    .select('id, date, amount, type, note, created_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: true })
  if (error) throw error
  return data || []
}

export async function bulkDeleteTransactionsByIds(ids) {
  for (let i = 0; i < ids.length; i += 100) {
    const chunk = ids.slice(i, i + 100)
    const { error } = await supabase.from('transactions').delete().in('id', chunk)
    if (error) throw error
  }
}

export async function fetchMonthSummary({ userId, startDate, endDate }) {
  if (!userId) return { income: 0, expense: 0, savings: 0, debit: 0 }

  const { data, error } = await supabase
    .from('transactions')
    .select('type, amount, date')
    .eq('user_id', userId)
    .gte('date', startDate)
    .lte('date', endDate)

  if (error) throw error

  let income = 0
  let expense = 0
  let savings = 0
  let debit = 0

  ;(data || []).forEach((t) => {
    const val = parseFloat(t.amount || 0)
    if (t.type === 'income') income += val
    else if (t.type === 'expense') expense += val
    else if (t.type === 'savings') savings += val
    else if (t.type === 'debit') debit += val
  })

  return { income, expense, savings, debit, netSavings: income - expense }
}
