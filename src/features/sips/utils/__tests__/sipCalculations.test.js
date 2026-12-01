import { describe, it, expect } from 'vitest'
import { getSchemeGroupKey, aggregateMatchingMutualFunds } from '../sipCalculations'

describe('sipCalculations', () => {
  it('normalizes fund scheme names into consistent cap/AMC keys', () => {
    expect(getSchemeGroupKey('Motilal Oswal Midcap Fund Direct Growth')).toBe('motilal_mid_cap')
    expect(getSchemeGroupKey('Quant Small Cap Fund Direct Plan')).toBe('quant_small_cap')
    expect(getSchemeGroupKey('')).toBe('')
    expect(getSchemeGroupKey(null)).toBe('')
  })

  it('merges matching folios and sums units, invested_amount, and current_value', () => {
    const funds = [
      {
        id: '1',
        scheme_name: 'Quant Small Cap Fund Direct Growth',
        folio_number: '111',
        units: 10,
        invested_amount: 2000,
        current_value: 2500,
        current_nav: 250,
      },
      {
        id: '2',
        scheme_name: 'Quant Small Cap Plan Growth',
        folio_number: '222',
        units: 5,
        invested_amount: 1000,
        current_value: 1250,
        current_nav: 250,
      },
    ]

    const merged = aggregateMatchingMutualFunds('Quant Small Cap', funds)
    expect(merged).not.toBeNull()
    expect(merged.matchedCount).toBe(2)
    expect(merged.units).toBe(15)
    expect(merged.invested_amount).toBe(3000)
    expect(merged.current_value).toBe(3750)
    expect(merged.returns).toBe(750)
  })

  it('handles zero, empty, and negative values safely', () => {
    expect(aggregateMatchingMutualFunds('Quant Small Cap', [])).toBeNull()
    expect(aggregateMatchingMutualFunds('', [])).toBeNull()

    const lossFund = [
      {
        id: 'loss-1',
        scheme_name: 'Axis Midcap Fund',
        units: 0,
        invested_amount: 5000,
        current_value: 4200,
        current_nav: 80,
      },
    ]
    const merged = aggregateMatchingMutualFunds('Axis Midcap', lossFund)
    expect(merged.returns).toBe(-800)
  })
})
