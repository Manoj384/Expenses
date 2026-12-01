import { describe, it, expect } from 'vitest'
import {
  MAX_FINANCE_AMOUNT,
  transactionSchema,
  createSipSchema,
  sipTopUpSchema,
  createGoalSchema,
  goalContributionSchema,
  customAssetSchema,
  budgetSchema,
  debtSchema,
  validateWithSchema,
} from '../formSchemas'

describe('Zod Form Schemas', () => {
  const fixedToday = '2026-11-29'

  it('rejects amounts exceeding ₹10 crore across forms', () => {
    const huge = String(MAX_FINANCE_AMOUNT + 1)

    const txRes = validateWithSchema(transactionSchema, {
      type: 'expense',
      amount: huge,
      date: fixedToday,
    })
    expect(txRes.valid).toBe(false)
    expect(txRes.firstError).toContain('10 crore')

    const sipRes = validateWithSchema(createSipSchema({ todayStr: fixedToday }), {
      name: 'Nifty 50 Index',
      amount: huge,
      frequency: 'monthly',
      start_date: fixedToday,
    })
    expect(sipRes.valid).toBe(false)
    expect(sipRes.firstError).toContain('10 crore')

    const goalRes = validateWithSchema(createGoalSchema({ todayStr: fixedToday }), {
      name: 'House Fund',
      target_amount: huge,
      current_amount: '0',
      target_date: '2028-01-01',
    })
    expect(goalRes.valid).toBe(false)
    expect(goalRes.firstError).toContain('10 crore')

    const assetRes = validateWithSchema(customAssetSchema, {
      name: 'Gold Reserve',
      type: 'gold',
      value: huge,
    })
    expect(assetRes.valid).toBe(false)
  })

  it('requires non-empty trimmed names on SIPs, Goals, and Custom Assets', () => {
    const sipRes = validateWithSchema(createSipSchema({ todayStr: fixedToday }), {
      name: '   ',
      amount: '5000',
      frequency: 'monthly',
      start_date: fixedToday,
    })
    expect(sipRes.valid).toBe(false)

    const goalRes = validateWithSchema(createGoalSchema({ todayStr: fixedToday }), {
      name: '   ',
      target_amount: '100000',
      current_amount: '0',
      target_date: '2027-01-01',
    })
    expect(goalRes.valid).toBe(false)
  })

  it('enforces future-only dates on new SIPs and Goals unless backfill/edit is enabled', () => {
    const pastSip = validateWithSchema(createSipSchema({ isEdit: false, allowPastStart: false, todayStr: fixedToday }), {
      name: 'Flexi Cap',
      amount: '5000',
      frequency: 'monthly',
      start_date: '2025-01-01',
    })
    expect(pastSip.valid).toBe(false)
    expect(pastSip.firstError).toContain('future')

    const backfillSip = validateWithSchema(createSipSchema({ isEdit: false, allowPastStart: true, todayStr: fixedToday }), {
      name: 'Flexi Cap',
      amount: '5000',
      frequency: 'monthly',
      start_date: '2025-01-01',
    })
    expect(backfillSip.valid).toBe(true)

    const pastGoal = validateWithSchema(createGoalSchema({ isEdit: false, todayStr: fixedToday }), {
      name: 'Emergency Fund',
      target_amount: '200000',
      current_amount: '0',
      target_date: '2025-06-01',
    })
    expect(pastGoal.valid).toBe(false)

    const validGoal = validateWithSchema(createGoalSchema({ isEdit: false, todayStr: fixedToday }), {
      name: 'Emergency Fund',
      target_amount: '200000',
      current_amount: '5000',
      target_date: '2027-06-01',
    })
    expect(validGoal.valid).toBe(true)
  })

  it('validates top-up and goal contribution amounts cleanly', () => {
    expect(validateWithSchema(sipTopUpSchema, { amount: '15000', date: fixedToday }).valid).toBe(true)
    expect(validateWithSchema(sipTopUpSchema, { amount: '0', date: fixedToday }).valid).toBe(false)
    expect(validateWithSchema(goalContributionSchema, { amount: '5000', date: fixedToday }).valid).toBe(true)
    expect(validateWithSchema(goalContributionSchema, { amount: String(MAX_FINANCE_AMOUNT + 10), date: fixedToday }).valid).toBe(false)
  })

  it('validates budget limits and debt records with ₹10 crore caps', () => {
    expect(validateWithSchema(budgetSchema, { monthly_limit: '15000', alert_threshold_pct: '80' }).valid).toBe(true)
    expect(validateWithSchema(budgetSchema, { monthly_limit: String(MAX_FINANCE_AMOUNT + 1), alert_threshold_pct: '80' }).valid).toBe(false)
    expect(validateWithSchema(budgetSchema, { monthly_limit: '15000', alert_threshold_pct: '5' }).valid).toBe(false)

    expect(validateWithSchema(debtSchema, { name: 'Home Loan', principal: '5000000', outstanding: '4200000', emi: '45000' }).valid).toBe(true)
    expect(validateWithSchema(debtSchema, { name: '   ', principal: '1000', outstanding: '1000', emi: '0' }).valid).toBe(false)
    expect(validateWithSchema(debtSchema, { name: 'Loan', principal: String(MAX_FINANCE_AMOUNT + 1), outstanding: '0', emi: '0' }).valid).toBe(false)
  })
})
