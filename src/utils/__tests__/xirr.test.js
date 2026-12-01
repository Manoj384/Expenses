import { describe, it, expect } from 'vitest'
import { calculateXIRR } from '../xirr'

describe('calculateXIRR', () => {
  it('computes accurate positive annualized return for normal 1-year cash flow', () => {
    const rate = calculateXIRR([
      { amount: -10000, date: '2025-01-01' },
      { amount: 11200, date: '2026-01-01' },
    ])
    expect(rate).toBeGreaterThan(11.9)
    expect(rate).toBeLessThan(12.1)
  })

  it('computes negative XIRR when current value is below invested amount', () => {
    const rate = calculateXIRR([
      { amount: -10000, date: '2025-01-01' },
      { amount: 8500, date: '2026-01-01' },
    ])
    expect(rate).toBeCloseTo(-15, 0)
  })

  it('returns null for empty, null, or single cash flow', () => {
    expect(calculateXIRR([])).toBeNull()
    expect(calculateXIRR(null)).toBeNull()
    expect(calculateXIRR([{ amount: -5000, date: '2025-01-01' }])).toBeNull()
  })

  it('returns null when cash flows have no positive or no negative entries', () => {
    expect(
      calculateXIRR([
        { amount: -1000, date: '2025-01-01' },
        { amount: -2000, date: '2025-06-01' },
      ])
    ).toBeNull()
    expect(
      calculateXIRR([
        { amount: 0, date: '2025-01-01' },
        { amount: 0, date: '2026-01-01' },
      ])
    ).toBeNull()
  })
})
