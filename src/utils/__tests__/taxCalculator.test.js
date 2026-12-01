import { describe, it, expect } from 'vitest'
import {
  calculateHraExemption,
  calculateOldRegimeTax,
  calculateNewRegimeTax,
  compareTaxRegimes,
} from '../taxCalculator'

describe('taxCalculator', () => {
  it('calculates HRA exemption for metro and non-metro cities cleanly', () => {
    const metro = calculateHraExemption({
      basicSalary: 600000,
      hraReceived: 240000,
      rentPaid: 180000,
      isMetro: true,
    })
    expect(metro).toBe(120000)

    expect(
      calculateHraExemption({ basicSalary: 0, hraReceived: 100000, rentPaid: 50000 })
    ).toBe(0)
    expect(
      calculateHraExemption({ basicSalary: -10000, hraReceived: 50000, rentPaid: 20000 })
    ).toBe(0)
  })

  it('applies New Regime rebate up to ₹7L taxable income (₹7.75L salaried gross)', () => {
    const res = calculateNewRegimeTax(775000, { isSalaried: true })
    expect(res.taxableIncome).toBe(700000)
    expect(res.totalTax).toBe(0)
  })

  it('computes Old Regime tax with deductions and compares regimes properly', () => {
    const cmp = compareTaxRegimes(1500000, {
      isSalaried: true,
      sec80C: 150000,
      sec80D: 50000,
      hraExemption: 120000,
    })
    expect(cmp.oldRegime.totalTax).toBeGreaterThan(0)
    expect(cmp.newRegime.totalTax).toBeGreaterThan(0)
    expect(['New Regime', 'Old Regime', 'Either (Same Tax)']).toContain(cmp.recommended)
  })

  it('handles zero and negative gross income gracefully without negative tax', () => {
    expect(calculateOldRegimeTax(0).totalTax).toBe(0)
    expect(calculateNewRegimeTax(0).totalTax).toBe(0)
    expect(calculateOldRegimeTax(-500000).totalTax).toBe(0)
    expect(calculateNewRegimeTax(-500000).totalTax).toBe(0)
    expect(calculateOldRegimeTax(-1000, { sec80C: -5000 }).taxableIncome).toBe(0)
  })
})
