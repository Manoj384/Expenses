import { supabase } from '../../../lib/supabaseClient'
import { toLocalDateString } from '../../../utils/dateUtils'

function isMissingColumnError(err) {
  return Boolean(err && (err.code === 'PGRST204' || err.message?.includes('column') || err.message?.includes('schema cache')))
}

function isUuid(val) {
  return typeof val === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val)
}

/**
 * Updates a debt row with full extended columns and gracefully falls back
 * to core columns (`outstanding` only) if the remote schema lacks `status`/`cleared_at`.
 */
export async function patchDebtBalance(id, fullPatch, fallbackOutstanding) {
  let res = await supabase.from('debts').update(fullPatch).eq('id', id)
  if (isMissingColumnError(res.error)) {
    res = await supabase.from('debts').update({ outstanding: fallbackOutstanding }).eq('id', id)
  }
  if (res.error) throw res.error
  return res
}

/**
 * Loads repayment history from `debt_repayments` (with localStorage fallback & sync).
 */
export async function fetchDebtRepayments(debtId, userId) {
  const historyKey = `ft_debt_repayments_${debtId}`
  let localList = []
  try {
    localList = JSON.parse(localStorage.getItem(historyKey) || '[]')
  } catch {
    localList = []
  }

  if (!userId || !isUuid(debtId)) return localList

  try {
    const { data, error } = await supabase
      .from('debt_repayments')
      .select('id, amount, notes, paid_at, is_settlement, new_outstanding, txn_id')
      .eq('user_id', userId)
      .eq('debt_id', debtId)
      .order('paid_at', { ascending: false })

    if (!error && Array.isArray(data)) {
      const normalized = data.map((row) => ({
        id: row.id,
        amount: Number(row.amount || 0),
        date: row.paid_at,
        notes: row.notes || '',
        isSettlement: Boolean(row.is_settlement),
        newOutstanding: Number(row.new_outstanding || 0),
        txnId: row.txn_id || null,
      }))
      try {
        localStorage.setItem(historyKey, JSON.stringify(normalized.slice(0, 50)))
      } catch {}
      return normalized
    }
  } catch {
    // Graceful fallback if table is unavailable
  }

  return localList
}

export async function recordRepaymentAction({
  id,
  newOutstanding,
  repayAmt,
  logTxn,
  debtName,
  notes = '',
  targetDebt,
  userId,
}) {
  const isNowCleared = newOutstanding <= 0
  await patchDebtBalance(
    id,
    {
      outstanding: newOutstanding,
      status: isNowCleared ? 'cleared' : 'active',
      cleared_at: isNowCleared ? new Date().toISOString() : null,
    },
    newOutstanding
  )

  const isLent = targetDebt?.debt_type === 'lent'
  const cleanNotes = (notes || '').trim()

  let txnId = null
  if (logTxn && repayAmt > 0 && userId) {
    const noteText = isLent
      ? `Money collected from ${debtName}${cleanNotes ? ` (${cleanNotes})` : ''}`
      : `Debt repayment for ${debtName}${cleanNotes ? ` (${cleanNotes})` : ''}`

    const { data: txnRow } = await supabase
      .from('transactions')
      .insert({
        user_id: userId,
        type: isLent ? 'income' : 'expense',
        amount: repayAmt,
        note: noteText,
        date: toLocalDateString(new Date()),
      })
      .select('id')
      .single()

    if (txnRow?.id) {
      txnId = txnRow.id
    }
  }

  const paidAtIso = new Date().toISOString()
  const finalNotes = cleanNotes || (isNowCleared ? 'Full Settlement / Cleared' : 'Partial Repayment')
  let persistedId = `rep_${Date.now()}`

  if (userId && isUuid(id)) {
    try {
      const { data: repRow, error: repErr } = await supabase
        .from('debt_repayments')
        .insert({
          user_id: userId,
          debt_id: id,
          amount: repayAmt,
          notes: finalNotes,
          paid_at: paidAtIso,
          is_settlement: isNowCleared,
          new_outstanding: newOutstanding,
          txn_id: txnId,
        })
        .select('id')
        .single()
      if (!repErr && repRow?.id) {
        persistedId = repRow.id
      }
    } catch {}
  }

  try {
    const historyKey = `ft_debt_repayments_${id}`
    const existing = JSON.parse(localStorage.getItem(historyKey) || '[]')
    existing.unshift({
      id: persistedId,
      amount: repayAmt,
      date: paidAtIso,
      notes: finalNotes,
      isSettlement: isNowCleared,
      newOutstanding,
      txnId,
    })
    localStorage.setItem(historyKey, JSON.stringify(existing.slice(0, 50)))
  } catch {}

  return { isNowCleared }
}

export async function deleteRepaymentAction({ debtId, repaymentId, targetDebt, userId }) {
  const historyKey = `ft_debt_repayments_${debtId}`
  let existing = []
  try {
    existing = JSON.parse(localStorage.getItem(historyKey) || '[]')
  } catch {}
  if (existing.length === 0 && userId) {
    existing = await fetchDebtRepayments(debtId, userId)
  }
  const targetRep = existing.find((r) => r.id === repaymentId)
  if (!targetRep || !targetDebt) return null

  const principal = Number(targetDebt.principal || 0)
  const currentOutstanding = Number(targetDebt.outstanding || 0)
  const revertedAmount = Number(targetRep.amount || 0)
  const restoredOutstanding = Math.min(principal, currentOutstanding + revertedAmount)
  const newStatus = restoredOutstanding > 0 ? 'active' : 'cleared'

  await patchDebtBalance(
    debtId,
    {
      outstanding: restoredOutstanding,
      status: newStatus,
      cleared_at: newStatus === 'cleared' ? targetDebt.cleared_at : null,
    },
    restoredOutstanding
  )

  if (targetRep.txnId && userId) {
    try {
      await supabase.from('transactions').delete().eq('id', targetRep.txnId)
    } catch {}
  }

  if (userId && isUuid(repaymentId)) {
    try {
      await supabase.from('debt_repayments').delete().eq('id', repaymentId).eq('user_id', userId)
    } catch {}
  }

  const updatedHistory = existing.filter((r) => r.id !== repaymentId)
  localStorage.setItem(historyKey, JSON.stringify(updatedHistory))

  return {
    revertedAmount,
    updatedDebt: {
      ...targetDebt,
      outstanding: restoredOutstanding,
      status: newStatus,
      cleared_at: newStatus === 'cleared' ? targetDebt.cleared_at : null,
    },
  }
}

export async function editRepaymentAction({ debtId, repaymentId, amount, notes, date, targetDebt, userId }) {
  const historyKey = `ft_debt_repayments_${debtId}`
  let existing = []
  try {
    existing = JSON.parse(localStorage.getItem(historyKey) || '[]')
  } catch {}
  if (existing.length === 0 && userId) {
    existing = await fetchDebtRepayments(debtId, userId)
  }
  const targetRep = existing.find((r) => r.id === repaymentId)
  if (!targetRep || !targetDebt) return null

  const newAmt = Number(amount)
  const oldAmt = Number(targetRep.amount || 0)
  const diff = newAmt - oldAmt
  const principal = Number(targetDebt.principal || 0)
  const currentOutstanding = Number(targetDebt.outstanding || 0)
  const newOutstanding = Math.max(0, Math.min(principal, currentOutstanding - diff))
  const isNowCleared = newOutstanding <= 0

  await patchDebtBalance(
    debtId,
    {
      outstanding: newOutstanding,
      status: isNowCleared ? 'cleared' : 'active',
      cleared_at: isNowCleared ? (targetDebt.cleared_at || new Date().toISOString()) : null,
    },
    newOutstanding
  )

  if (targetRep.txnId && userId) {
    try {
      const isLent = targetDebt.debt_type === 'lent'
      const cleanNotes = (notes || '').trim()
      const noteText = isLent
        ? `Money collected from ${targetDebt.name}${cleanNotes ? ` (${cleanNotes})` : ''}`
        : `Debt repayment for ${targetDebt.name}${cleanNotes ? ` (${cleanNotes})` : ''}`

      await supabase
        .from('transactions')
        .update({
          amount: newAmt,
          note: noteText,
          date: date || toLocalDateString(new Date()),
        })
        .eq('id', targetRep.txnId)
    } catch {}
  }

  const paidAtIso = date ? new Date(date).toISOString() : targetRep.date
  if (userId && isUuid(repaymentId)) {
    try {
      await supabase
        .from('debt_repayments')
        .update({
          amount: newAmt,
          notes: (notes || '').trim(),
          paid_at: paidAtIso,
          is_settlement: isNowCleared,
          new_outstanding: newOutstanding,
        })
        .eq('id', repaymentId)
        .eq('user_id', userId)
    } catch {}
  }

  const updatedHistory = existing.map((r) =>
    r.id === repaymentId
      ? {
          ...r,
          amount: newAmt,
          notes: (notes || '').trim(),
          date: paidAtIso,
          isSettlement: isNowCleared,
          newOutstanding,
        }
      : r
  )
  localStorage.setItem(historyKey, JSON.stringify(updatedHistory))

  return {
    ...targetDebt,
    outstanding: newOutstanding,
    status: isNowCleared ? 'cleared' : 'active',
    cleared_at: isNowCleared ? (targetDebt.cleared_at || new Date().toISOString()) : null,
  }
}

export async function createSplitShareDebts({ validFriends, desc, userId }) {
  for (const f of validFriends) {
    const amt = parseFloat(f.amount)
    const payload = {
      user_id: userId,
      name: `Split: ${desc || 'Shared Bill'} (${f.name})`,
      debt_type: 'lent',
      person_name: f.name,
      principal: amt,
      outstanding: amt,
      emi: 0,
      notes: `Split bill with ${f.name} (Phone: ${f.phone || 'N/A'})`,
      status: 'active',
    }
    const res = await supabase.from('debts').insert(payload)
    if (isMissingColumnError(res?.error)) {
      await supabase.from('debts').insert({
        user_id: userId,
        name: `Split: ${desc || 'Shared Bill'} (${f.name})`,
        principal: amt,
        outstanding: amt,
        emi: 0,
      })
    }
  }
}
