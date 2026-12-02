import { supabase } from '../../../lib/supabaseClient'
import { toLocalDateString } from '../../../utils/dateUtils'
import { logger } from '../../../utils/logger'
import {
  extractFriendlySupabaseError,
  fetchDebtRepaymentsFromDb,
  migrateLegacyRepaymentsViaRpc,
  patchDebtExtendedMetadata,
  createSplitShareDebts as createSplitShareDebtsRepo,
} from '../api/debtRepository'

export const createSplitShareDebts = createSplitShareDebtsRepo

export function roundCurrency(value) {
  const num = Number(value)
  if (!Number.isFinite(num)) return 0
  return Math.round(num * 100) / 100
}

function assertOnline() {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('You are currently offline. Connect to the internet before recording or editing repayments.')
  }
}

export function isValidIsoDateString(dateStr) {
  if (!dateStr || typeof dateStr !== 'string') return false
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false
  const [y, m, d] = dateStr.split('-').map(Number)
  const dt = new Date(y, m - 1, d)
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d
}

export function buildPaymentTimestampIso(dateStr) {
  const todayStr = toLocalDateString(new Date())
  const target = dateStr && isValidIsoDateString(dateStr) ? dateStr : todayStr
  if (target === todayStr) {
    return { paidAtIso: new Date().toISOString(), txnDate: target }
  }
  const [y, m, d] = target.split('-').map(Number)
  const localMidday = new Date(y, m - 1, d, 12, 0, 0, 0)
  return { paidAtIso: localMidday.toISOString(), txnDate: target }
}

export function validateRepaymentAmount({
  amount,
  currentOutstanding,
  principal,
  isEdit = false,
  previousAmount = 0,
  isLent = false,
}) {
  const cleanAmt = roundCurrency(amount)
  if (!Number.isFinite(Number(amount)) || cleanAmt <= 0) {
    return { valid: false, error: 'Amount must be greater than zero.' }
  }

  const outstanding = roundCurrency(currentOutstanding)
  const cleanPrincipal = roundCurrency(principal)

  if (!isEdit) {
    if (outstanding <= 0) {
      return {
        valid: false,
        error: isLent
          ? 'This lent record is already fully collected.'
          : 'This debt is already settled. Reopen it before recording a payment.',
      }
    }
    if (cleanAmt > outstanding) {
      return {
        valid: false,
        error: `Amount exceeds remaining ${isLent ? 'to-collect' : 'outstanding'} balance of ₹${outstanding.toLocaleString('en-IN')}.`,
      }
    }
    return { valid: true, cleanAmount: cleanAmt, newOutstanding: roundCurrency(Math.max(0, outstanding - cleanAmt)) }
  }

  const diff = roundCurrency(cleanAmt - roundCurrency(previousAmount))
  const projectedOutstanding = roundCurrency(outstanding - diff)
  if (projectedOutstanding < 0) {
    return {
      valid: false,
      error: 'Edited payment exceeds total remaining balance.',
    }
  }
  if (cleanPrincipal > 0 && projectedOutstanding > cleanPrincipal) {
    return {
      valid: false,
      error: `Edited payment cannot push outstanding balance above original principal (₹${cleanPrincipal.toLocaleString('en-IN')}).`,
    }
  }
  return { valid: true, cleanAmount: cleanAmt, newOutstanding: projectedOutstanding }
}

export function validateReopenBalance({ newOutstanding, principal }) {
  const clean = roundCurrency(newOutstanding)
  if (!Number.isFinite(Number(newOutstanding)) || clean <= 0) {
    return { valid: false, error: 'Reopened outstanding balance must be greater than zero.' }
  }
  const cleanPrincipal = roundCurrency(principal)
  if (cleanPrincipal > 0 && clean > cleanPrincipal) {
    return {
      valid: false,
      error: `Reopened balance cannot exceed original principal (₹${cleanPrincipal.toLocaleString('en-IN')}).`,
    }
  }
  return { valid: true, cleanAmount: clean }
}

function getStorageSafe(key) {
  if (typeof window === 'undefined' || !window.localStorage) return null
  try {
    return window.localStorage.getItem(key)
  } catch (err) {
    logger.warn(`[debtRepayments] localStorage.getItem(${key}) failed:`, err)
    return null
  }
}

function setStorageSafe(key, value) {
  if (typeof window === 'undefined' || !window.localStorage) return false
  try {
    window.localStorage.setItem(key, value)
    return true
  } catch (err) {
    logger.warn(`[debtRepayments] localStorage.setItem(${key}) failed:`, err)
    return false
  }
}

function removeStorageSafe(key) {
  if (typeof window === 'undefined' || !window.localStorage) return
  try {
    window.localStorage.removeItem(key)
  } catch (err) {
    logger.warn(`[debtRepayments] localStorage.removeItem(${key}) failed:`, err)
  }
}

export function getCachedRepayments(debtId) {
  const raw = getStorageSafe(`ft_debt_repayments_${debtId}`)
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch (err) {
    logger.warn(`[debtRepayments] Corrupt cached repayments for ${debtId}:`, err)
    return []
  }
}

export function setCachedRepayments(debtId, list) {
  setStorageSafe(`ft_debt_repayments_${debtId}`, JSON.stringify(list || []))
}

/**
 * Loads repayments with Supabase as primary source of truth.
 * Updates the read-through localStorage cache strictly from confirmed DB rows.
 */
export async function fetchDebtRepayments(debtId, userId) {
  if (!debtId) return []
  if (!userId) return getCachedRepayments(debtId)

  try {
    const rows = await fetchDebtRepaymentsFromDb(debtId, userId)
    setCachedRepayments(debtId, rows)
    return rows
  } catch (err) {
    if (err?.isSchemaPending) {
      logger.warn(`[debtRepayments] Remote debt_repayments table not migrated yet; showing cached history for ${debtId}`)
      return getCachedRepayments(debtId)
    }
    throw err
  }
}

function normalizeRepaymentFingerprint(item) {
  const amt = roundCurrency(item.amount).toFixed(2)
  const dt = item.paid_at ? new Date(item.paid_at) : null
  const day = dt && !isNaN(dt.getTime()) ? toLocalDateString(dt) : ''
  const note = String(item.notes || '').trim().toLowerCase()
  return `${amt}|${day}|${note}`
}

/**
 * One-time deduplicated migration of localStorage debt repayments (`ft_debt_repayments_*`)
 * and local metadata (`ft_debt_extra_*`) into Supabase, preserving immutable backups.
 */
export async function migrateLocalDebtDataToSupabase(debts, userId) {
  const report = {
    migratedRepaymentsCount: 0,
    migratedMetadataCount: 0,
    skippedDuplicatesCount: 0,
    backupKeysCreated: [],
    errors: [],
    schemaUpgradePending: false,
    alreadyCompleted: false,
  }

  if (!userId || !Array.isArray(debts) || debts.length === 0) return report
  const migrationDoneKey = `ft_debt_migrated_v2_${userId}`
  if (getStorageSafe(migrationDoneKey) === 'done') {
    report.alreadyCompleted = true
    return report
  }

  for (const debt of debts) {
    if (!debt?.id) continue

    // 1. Migrate legacy repayments if present
    const localKey = `ft_debt_repayments_${debt.id}`
    const rawLocal = getStorageSafe(localKey)
    if (rawLocal) {
      let localList = []
      try {
        const parsed = JSON.parse(rawLocal)
        if (Array.isArray(parsed)) localList = parsed
      } catch (parseErr) {
        report.errors.push(`Corrupt local repayment cache for "${debt.name}": ${parseErr.message}`)
      }

      if (localList.length > 0) {
        const backupKey = `ft_debt_repayments_backup_${debt.id}`
        if (!getStorageSafe(backupKey)) {
          if (setStorageSafe(backupKey, JSON.stringify(localList))) {
            report.backupKeysCreated.push(backupKey)
          }
        }

        try {
          const dbRows = await fetchDebtRepaymentsFromDb(debt.id, userId)
          const existingLegacyIds = new Set(
            dbRows.flatMap((r) => [r.legacy_client_id, r.id]).filter(Boolean).map(String)
          )
          const existingTxnIds = new Set(dbRows.map((r) => r.txn_id).filter(Boolean).map(String))
          const existingUnidedFingerprints = new Set(dbRows.map(normalizeRepaymentFingerprint))

          const seenBatchLegacyIds = new Set()
          const toMigrate = []

          for (const localItem of localList) {
            const amt = roundCurrency(localItem.amount)
            if (!Number.isFinite(amt) || amt <= 0) continue

            const legacyId = localItem.id ? String(localItem.id).trim() : null
            const hasMatchingTxn = localItem.txn_id && existingTxnIds.has(String(localItem.txn_id))
            if (hasMatchingTxn) {
              report.skippedDuplicatesCount += 1
              continue
            }

            if (legacyId) {
              // Primary idempotency key: stable legacy ID (preserves duplicate same-day/amount/note payments with distinct IDs)
              if (existingLegacyIds.has(legacyId) || seenBatchLegacyIds.has(legacyId)) {
                report.skippedDuplicatesCount += 1
                continue
              }
              seenBatchLegacyIds.add(legacyId)
            } else {
              // Fallback fingerprint ONLY when legacy item lacks a stable ID
              const fp = normalizeRepaymentFingerprint(localItem)
              if (existingUnidedFingerprints.has(fp)) {
                report.skippedDuplicatesCount += 1
                continue
              }
              existingUnidedFingerprints.add(fp)
            }

            const parsedPaidAt = localItem.paid_at ? new Date(localItem.paid_at) : null
            const safePaidAt =
              parsedPaidAt && !isNaN(parsedPaidAt.getTime())
                ? parsedPaidAt.toISOString()
                : new Date().toISOString()

            toMigrate.push({
              legacy_id: legacyId,
              amount: amt,
              notes: String(localItem.notes || '').trim() || 'Migrated repayment',
              paid_at: safePaidAt,
              local_date: toLocalDateString(new Date(safePaidAt)),
              is_settlement: Boolean(localItem.is_settlement),
              new_outstanding: Math.max(0, roundCurrency(localItem.new_outstanding ?? 0)),
              txn_id: localItem.txn_id || null,
            })
          }

          if (toMigrate.length > 0) {
            const rpcRes = await migrateLegacyRepaymentsViaRpc({ debtId: debt.id, entries: toMigrate })
            report.migratedRepaymentsCount += rpcRes.insertedCount
            report.skippedDuplicatesCount += rpcRes.skippedCount
          }

          const refreshedRows = await fetchDebtRepaymentsFromDb(debt.id, userId)
          setCachedRepayments(debt.id, refreshedRows)
        } catch (err) {
          if (err?.isSchemaPending) {
            report.schemaUpgradePending = true
            logger.warn(`[debtRepayments] Skipping DB migration for "${debt.name}" until SQL migrations 014/017 run.`)
          } else {
            logger.error('[debtRepayments] Migration error for repayments:', err)
            report.errors.push(`Repayments migration failed for "${debt.name}": ${err.message}`)
          }
        }
      }
    }

    // 2. Migrate legacy ft_debt_extra_* metadata
    const extraKey = `ft_debt_extra_${debt.id}`
    const rawExtra = getStorageSafe(extraKey)
    if (rawExtra) {
      try {
        const extra = JSON.parse(rawExtra)
        const patch = {}
        const inst = String(extra?.institution || '').trim()
        const rate = extra?.interestRate ?? extra?.interest_rate
        const startDate = extra?.startDate ?? extra?.start_date

        if (!debt.institution && inst) patch.institution = inst
        if ((debt.interest_rate === null || debt.interest_rate === undefined) && rate !== '' && rate !== undefined && rate !== null) {
          const numRate = Number(rate)
          if (Number.isFinite(numRate) && numRate >= 0 && numRate <= 100) {
            patch.interest_rate = roundCurrency(numRate)
          }
        }
        if (!debt.start_date && startDate && isValidIsoDateString(startDate)) {
          patch.start_date = startDate
        }

        if (Object.keys(patch).length > 0) {
          const result = await patchDebtExtendedMetadata({ debtId: debt.id, userId, patch })
          if (result.updated) {
            report.migratedMetadataCount += 1
            removeStorageSafe(extraKey)
          } else if (result.schemaMissing) {
            report.schemaUpgradePending = true
          }
        } else {
          // DB already contains or overrides local extra metadata
          removeStorageSafe(extraKey)
        }
      } catch (err) {
        logger.warn(`[debtRepayments] Could not migrate ${extraKey}:`, err)
        report.errors.push(`Metadata migration failed for "${debt.name}": ${err.message}`)
      }
    }
  }

  if (report.errors.length === 0 && !report.schemaUpgradePending) {
    setStorageSafe(migrationDoneKey, 'done')
  }
  return report
}

/**
 * Atomic payment / settlement / collection using Supabase RPC `record_debt_repayment`.
 */
export async function recordRepaymentAction({
  debtId,
  amount,
  notes = '',
  date,
  logTxn = true,
  targetDebt,
  userId,
}) {
  assertOnline()
  if (!userId) throw new Error('You must be signed in to record a repayment.')
  if (!targetDebt) throw new Error('Target debt record could not be loaded.')

  const isLent = targetDebt.debt_type === 'lent'
  const check = validateRepaymentAmount({
    amount,
    currentOutstanding: targetDebt.outstanding,
    principal: targetDebt.principal,
    isEdit: false,
    isLent,
  })
  if (!check.valid) throw new Error(check.error)

  if (date && !isValidIsoDateString(date)) {
    throw new Error('Please choose a valid payment date.')
  }

  const { paidAtIso, txnDate } = buildPaymentTimestampIso(date)
  const { data, error } = await supabase.rpc('record_debt_repayment', {
    p_debt_id: debtId,
    p_amount: check.cleanAmount,
    p_paid_at: paidAtIso,
    p_notes: String(notes || '').trim(),
    p_log_txn: Boolean(logTxn),
    p_txn_date: txnDate,
  })

  if (error) {
    throw new Error(extractFriendlySupabaseError(error, 'Failed to record repayment atomically.'))
  }

  if (!data?.debt || !data?.repayment) {
    throw new Error('Repayment RPC returned an incomplete response.')
  }

  const updatedHistory = await fetchDebtRepayments(debtId, userId)
  return {
    debt: data.debt,
    repayment: data.repayment,
    transactionId: data.transactionId || data.repayment?.txn_id || null,
    updatedHistory,
    newOutstanding: Number(data.debt.outstanding),
    isSettlement: data.debt.status === 'cleared' || Number(data.debt.outstanding) <= 0,
  }
}

/**
 * Atomic edit using Supabase RPC `edit_debt_repayment`.
 */
export async function editRepaymentAction({
  debtId,
  repaymentId,
  amount,
  notes = '',
  date,
  targetDebt,
  previousRepayment,
  userId,
}) {
  assertOnline()
  if (!userId) throw new Error('You must be signed in to edit a repayment.')
  if (!targetDebt) throw new Error('Target debt record could not be loaded.')
  if (!repaymentId || String(repaymentId).startsWith('local_')) {
    throw new Error('This repayment has not finished syncing to the database yet.')
  }

  const prevAmt = previousRepayment?.amount ?? getCachedRepayments(debtId).find((r) => r.id === repaymentId)?.amount
  if (prevAmt === undefined) {
    throw new Error('Original repayment record not found.')
  }

  const check = validateRepaymentAmount({
    amount,
    currentOutstanding: targetDebt.outstanding,
    principal: targetDebt.principal,
    isEdit: true,
    previousAmount: prevAmt,
    isLent: targetDebt.debt_type === 'lent',
  })
  if (!check.valid) throw new Error(check.error)

  if (date && !isValidIsoDateString(date)) {
    throw new Error('Please choose a valid payment date.')
  }

  const { paidAtIso, txnDate } = buildPaymentTimestampIso(date)
  const { data, error } = await supabase.rpc('edit_debt_repayment', {
    p_debt_id: debtId,
    p_repayment_id: repaymentId,
    p_amount: check.cleanAmount,
    p_paid_at: paidAtIso,
    p_notes: String(notes || '').trim(),
    p_txn_date: txnDate,
  })

  if (error) {
    throw new Error(extractFriendlySupabaseError(error, 'Failed to update repayment atomically.'))
  }

  if (!data?.debt || !data?.repayment) {
    throw new Error('Edit repayment RPC returned an incomplete response.')
  }

  const updatedHistory = await fetchDebtRepayments(debtId, userId)
  return {
    debt: data.debt,
    repayment: data.repayment,
    updatedHistory,
    newOutstanding: Number(data.debt.outstanding),
    isSettlement: data.debt.status === 'cleared',
  }
}

/**
 * Atomic revert/delete using Supabase RPC `delete_debt_repayment`.
 */
export async function deleteRepaymentAction({ debtId, repaymentId, targetDebt, userId }) {
  assertOnline()
  if (!userId) throw new Error('You must be signed in to revert a repayment.')
  if (!targetDebt) throw new Error('Target debt record could not be loaded.')
  if (!repaymentId || String(repaymentId).startsWith('local_')) {
    throw new Error('This repayment has not finished syncing to the database yet.')
  }

  const { data, error } = await supabase.rpc('delete_debt_repayment', {
    p_debt_id: debtId,
    p_repayment_id: repaymentId,
  })

  if (error) {
    throw new Error(extractFriendlySupabaseError(error, 'Failed to revert repayment atomically.'))
  }

  const updatedHistory = await fetchDebtRepayments(debtId, userId)
  return {
    debt: data?.debt || targetDebt,
    revertedAmount: Number(data?.revertedAmount || 0),
    updatedHistory,
  }
}

/**
 * Atomic reopen using Supabase RPC `reopen_debt`.
 * Preserves all prior repayment history and records audit columns `reopened_at` & `reopened_outstanding`.
 */
export async function reopenDebtAction({ debtId, newOutstanding, targetDebt, userId }) {
  assertOnline()
  if (!userId) throw new Error('You must be signed in to reopen a settled debt.')
  if (!targetDebt) throw new Error('Target debt record could not be loaded.')
  if (targetDebt.status !== 'cleared') {
    throw new Error('Only settled debts can be reopened. Use Edit Debt for active balances.')
  }

  const check = validateReopenBalance({
    newOutstanding,
    principal: targetDebt.principal,
  })
  if (!check.valid) throw new Error(check.error)

  const { data, error } = await supabase.rpc('reopen_debt', {
    p_debt_id: debtId,
    p_new_outstanding: check.cleanAmount,
  })

  if (error) {
    throw new Error(extractFriendlySupabaseError(error, 'Failed to reopen settled record.'))
  }

  return {
    debt: data?.debt,
    newOutstanding: Number(data?.debt?.outstanding ?? check.cleanAmount),
  }
}
