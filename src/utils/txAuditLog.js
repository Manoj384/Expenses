/**
 * Transaction Audit Log & Recurring Pattern Utilities
 * Records immutable local audit history entries whenever a transaction is created, edited, or deleted.
 */

const AUDIT_STORAGE_PREFIX = 'ft_tx_audit_logs_'
const MAX_AUDIT_ENTRIES = 500

export function getTransactionAuditLogs(userId, transactionId = null) {
  if (!userId) return []
  try {
    const raw = localStorage.getItem(`${AUDIT_STORAGE_PREFIX}${userId}`)
    const all = raw ? JSON.parse(raw) : []
    if (!Array.isArray(all)) return []
    if (!transactionId) return all
    return all.filter((entry) => entry.transaction_id === transactionId)
  } catch {
    return []
  }
}

export function recordTransactionAudit({
  userId,
  transactionId,
  action, // 'CREATED' | 'UPDATED' | 'DELETED'
  before = null,
  after = null,
}) {
  if (!userId || !transactionId || !action) return
  try {
    const existing = getTransactionAuditLogs(userId)
    const changes = []

    if (action === 'UPDATED' && before && after) {
      const fields = ['amount', 'type', 'date', 'note', 'category_id', 'payment_method_id']
      for (const f of fields) {
        const oldVal = before[f] ?? null
        const newVal = after[f] ?? null
        if (String(oldVal) !== String(newVal)) {
          changes.push({ field: f, from: oldVal, to: newVal })
        }
      }
    }

    const entry = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      transaction_id: transactionId,
      action,
      timestamp: new Date().toISOString(),
      changes,
      snapshot: after || before || null,
    }

    const updated = [entry, ...existing].slice(0, MAX_AUDIT_ENTRIES)
    localStorage.setItem(`${AUDIT_STORAGE_PREFIX}${userId}`, JSON.stringify(updated))
  } catch {
    // Graceful non-blocking audit log fallback
  }
}

/**
 * Detects recurring transactions from ledger entries matching note/merchant & amount
 * with >= 2 occurrences across distinct dates (~weekly or ~monthly cadence).
 */
export function detectRecurringPatterns(transactions = []) {
  const groups = new Map()
  for (const tx of transactions) {
    if (!tx.amount || !tx.note) continue
    const cleanNote = String(tx.note).toLowerCase().replace(/\d+/g, '').trim()
    if (!cleanNote || cleanNote.length < 3) continue
    const key = `${cleanNote}|${Math.round(Number(tx.amount))}|${tx.type || 'expense'}`
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(tx)
  }

  const recurringIds = new Set()
  const patterns = []

  for (const [, list] of groups.entries()) {
    if (list.length < 2) continue
    const sorted = [...list].sort((a, b) => String(a.date).localeCompare(String(b.date)))
    const dates = [...new Set(sorted.map((t) => String(t.date).slice(0, 10)))]
    if (dates.length < 2) continue

    const first = new Date(dates[0])
    const last = new Date(dates[dates.length - 1])
    const avgGapDays = (last - first) / (1000 * 60 * 60 * 24 * (dates.length - 1))

    if (avgGapDays >= 5 && avgGapDays <= 35) {
      const cadence = avgGapDays <= 10 ? 'Weekly' : 'Monthly'
      sorted.forEach((t) => recurringIds.add(t.id))
      patterns.push({
        note: sorted[sorted.length - 1].note,
        amount: Number(sorted[sorted.length - 1].amount),
        cadence,
        count: sorted.length,
      })
    }
  }

  return { recurringIds, patterns }
}
