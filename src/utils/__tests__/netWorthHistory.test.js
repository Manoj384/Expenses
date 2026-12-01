import { describe, it, expect } from 'vitest'
import { buildNetWorthTrendSeries, formatSnapshotMonthLabel } from '../netWorthHistory'

describe('netWorthHistory', () => {
  it('plots only real snapshots without fabricating synthetic multipliers', () => {
    const result = buildNetWorthTrendSeries({
      snapshots: [],
      currentAssets: 500000,
      currentLiabilities: 100000,
      currentNetWorth: 400000,
      currentMonthKey: '2026-11',
    })

    expect(result.series).toHaveLength(1)
    expect(result.series[0].netWorth).toBe(400000)
    expect(result.series[0].month).toBe('Nov 26 (Current)')
    expect(result.growthPct).toBeNull()
  })

  it('computes real historical growth across multi-month snapshots', () => {
    const result = buildNetWorthTrendSeries({
      snapshots: [
        { snapshot_month: '2026-09', total_assets: 200000, total_liabilities: 50000, net_worth: 150000 },
        { snapshot_month: '2026-10', total_assets: 250000, total_liabilities: 40000, net_worth: 210000 },
      ],
      currentAssets: 350000,
      currentLiabilities: 50000,
      currentNetWorth: 300000,
      currentMonthKey: '2026-11',
    })

    expect(result.series).toHaveLength(3)
    expect(result.series[0].month).toBe('Sep 26')
    expect(result.series[2].month).toBe('Nov 26 (Current)')
    expect(result.growthPct).toBe(100)
  })

  it('formats YYYY-MM month labels cleanly', () => {
    expect(formatSnapshotMonthLabel('2026-04')).toBe('Apr 26')
    expect(formatSnapshotMonthLabel('2026-12', true)).toBe('Dec 26 (Current)')
  })
})
