import { describe, it, expect } from 'vitest'
import { parseAiAppCommand } from '../aiCommandRouter.js'

describe('aiCommandRouter', () => {
  it('routes navigation and theme instructions cleanly', () => {
    expect(parseAiAppCommand('open budgets')).toEqual({
      kind: 'NAVIGATE',
      path: '/planning?tab=budgets',
      label: 'Budgets',
    })
    expect(parseAiAppCommand('show mutual funds')).toEqual({
      kind: 'NAVIGATE',
      path: '/investments?tab=portfolio',
      label: 'Portfolio & Mutual Funds',
    })
    expect(parseAiAppCommand('switch to dark mode')).toEqual({
      kind: 'THEME',
      mode: 'dark',
    })
  })

  it('parses natural language budget, goal, bill, sip, and debt proposals', () => {
    expect(parseAiAppCommand('set food budget to 8000')).toEqual({
      kind: 'PROPOSE_ACTION',
      action: 'CREATE_BUDGET',
      data: { category: 'food', monthly_limit: 8000 },
    })

    expect(parseAiAppCommand('create goal Emergency Fund target 2L')).toEqual({
      kind: 'PROPOSE_ACTION',
      action: 'CREATE_GOAL',
      data: { name: 'Emergency Fund', target_amount: 200000 },
    })

    expect(parseAiAppCommand('add bill Netflix 649 due day 15')).toEqual({
      kind: 'PROPOSE_ACTION',
      action: 'CREATE_BILL',
      data: { name: 'Netflix', amount: 649, due_day: 15 },
    })

    expect(parseAiAppCommand('add monthly SIP 5000 Nifty 50')).toEqual({
      kind: 'PROPOSE_ACTION',
      action: 'CREATE_SIP',
      data: { name: 'Nifty 50', amount: 5000, frequency: 'monthly' },
    })

    expect(parseAiAppCommand('add loan Car Loan 350000 EMI 9500')).toEqual({
      kind: 'PROPOSE_ACTION',
      action: 'CREATE_DEBT',
      data: { name: 'Car Loan', outstanding: 350000, emi: 9500 },
    })
  })
})
