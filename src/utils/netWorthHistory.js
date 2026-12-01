/**
 * Helpers for managing and plotting real historical net_worth_history snapshots.
 */

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export function getCurrentSnapshotMonth(date = new Date()) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  return `${y}-${m}`
}

export function formatSnapshotMonthLabel(snapshotMonth, isCurrent = false) {
  if (!snapshotMonth || !/^\d{4}-\d{2}$/.test(snapshotMonth)) return snapshotMonth || ''
  const [yearStr, monthStr] = snapshotMonth.split('-')
  const monthIdx = Number(monthStr) - 1
  const shortMonth = MONTH_NAMES[monthIdx] || monthStr
  const shortYear = yearStr.slice(-2)
  return isCurrent ? `${shortMonth} ${shortYear} (Current)` : `${shortMonth} ${shortYear}`
}

export function loadLocalNetWorthHistory(userId) {
  if (!userId || typeof localStorage === 'undefined') return []
  try {
    const raw = localStorage.getItem(`ft_net_worth_history_${userId}`)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export function saveLocalNetWorthHistory(userId, snapshots) {
  if (!userId || typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(`ft_net_worth_history_${userId}`, JSON.stringify(snapshots))
  } catch {}
}

export function upsertLocalNetWorthSnapshot(userId, snapshot) {
  const existing = loadLocalNetWorthHistory(userId)
  const filtered = existing.filter((s) => s.snapshot_month !== snapshot.snapshot_month)
  const next = [...filtered, snapshot].sort((a, b) =>
    String(a.snapshot_month).localeCompare(String(b.snapshot_month))
  )
  saveLocalNetWorthHistory(userId, next)
  return next
}

/**
 * Builds the real historical chart series from persisted monthly snapshots plus
 * the live current-month calculation. Never fabricates synthetic multipliers.
 */
export function buildNetWorthTrendSeries({
  snapshots = [],
  currentAssets = 0,
  currentLiabilities = 0,
  currentNetWorth = 0,
  currentMonthKey = getCurrentSnapshotMonth(),
}) {
  const byMonth = new Map()

  for (const row of snapshots || []) {
    if (!row?.snapshot_month) continue
    byMonth.set(row.snapshot_month, {
      snapshot_month: row.snapshot_month,
      assets: Math.round(Number(row.total_assets ?? row.assets ?? 0)),
      liabilities: Math.round(Number(row.total_liabilities ?? row.liabilities ?? 0)),
      netWorth: Math.round(Number(row.net_worth ?? row.netWorth ?? 0)),
    })
  }

  // Always reflect live asset/liability totals in the active current month
  byMonth.set(currentMonthKey, {
    snapshot_month: currentMonthKey,
    assets: Math.round(Number(currentAssets || 0)),
    liabilities: Math.round(Number(currentLiabilities || 0)),
    netWorth: Math.round(Number(currentNetWorth || 0)),
  })

  const sorted = Array.from(byMonth.values())
    .sort((a, b) => a.snapshot_month.localeCompare(b.snapshot_month))
    .slice(-12)
    .map((entry) => ({
      ...entry,
      month: formatSnapshotMonthLabel(entry.snapshot_month, entry.snapshot_month === currentMonthKey),
    }))

  let growthPct = null
  if (sorted.length >= 2) {
    const first = sorted[0].netWorth
    const latest = sorted[sorted.length - 1].netWorth
    if (first !== 0) {
      growthPct = Number((((latest - first) / Math.abs(first)) * 100).toFixed(1))
    } else if (latest > 0) {
      growthPct = 100
    } else if (latest === 0) {
      growthPct = 0
    }
  }

  return {
    series: sorted,
    growthPct,
    snapshotCount: sorted.length,
  }
}
