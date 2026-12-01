import { describe, it, expect } from 'vitest'
import { computeNetBalances, simplifyDebts, calculateTripBalances } from '../splitwiseCalculations'

describe('splitwiseCalculations', () => {
  const members = [
    { id: 'm1', name: 'Alice' },
    { id: 'm2', name: 'Bob' },
    { id: 'm3', name: 'Charlie' },
  ]

  it('computes net balances accurately across expenses and settlements', () => {
    const expenses = [
      {
        amount: 3000,
        payer_mode: 'single',
        paid_by_id: 'm1',
        shares: { m1: 1000, m2: 1000, m3: 1000 },
      },
    ]
    const settlements = [{ from_id: 'm2', to_id: 'm1', amount: 500 }]

    const { netBalances, totalSpend } = computeNetBalances(members, expenses, settlements)
    expect(totalSpend).toBe(3000)
    expect(netBalances.m1).toBe(1500)
    expect(netBalances.m2).toBe(-500)
    expect(netBalances.m3).toBe(-1000)
  })

  it('simplifies debts greedily and computes active viewer owe/owed amounts', () => {
    const expenses = [
      {
        amount: 900,
        payer_mode: 'single',
        paid_by_id: 'm1',
        shares: { m1: 300, m2: 300, m3: 300 },
      },
    ]

    const result = calculateTripBalances(members, expenses, 'm2')
    expect(result.totalSpend).toBe(900)
    expect(result.youNet).toBe(-300)
    expect(result.youOwe).toBe(300)
    expect(result.youAreOwed).toBe(0)
    expect(result.simplifiedDebts.length).toBe(2)
  })

  it('handles empty arrays and zero/negative expense edge inputs cleanly', () => {
    const empty = computeNetBalances([], [], [])
    expect(empty.totalSpend).toBe(0)
    expect(empty.netBalances).toEqual({})
    expect(simplifyDebts({}, [])).toEqual([])

    const negativeExp = computeNetBalances(
      members,
      [{ amount: -200, payer_mode: 'single', paid_by_id: 'm1', shares: { m1: -100, m2: -100 } }],
      []
    )
    expect(negativeExp.netBalances.m1).toBe(-100)
    expect(negativeExp.netBalances.m2).toBe(100)
  })
})
