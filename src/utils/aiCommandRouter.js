/**
 * Whole-App AI Command & Action Intent Router
 * Maps natural-language commands into safe navigation, theme controls,
 * or two-step confirmation proposals across Transactions, Budgets, Goals, Bills, SIPs, and Debts.
 */

const ROUTE_RULES = [
  { keywords: ['dashboard', 'overview', 'home', 'cockpit'], path: '/', label: 'Overview Dashboard' },
  { keywords: ['transactions', 'ledger', 'statement import', 'csv'], path: '/transactions', label: 'Transactions Ledger' },
  { keywords: ['archive', 'past expenses', '2024', '2025'], path: '/transactions?tab=archive', label: 'Historical Archive' },
  { keywords: ['receipt', 'ocr', 'bank statement'], path: '/transactions?tab=statements', label: 'Statements & OCR' },
  { keywords: ['budget', 'budgets'], path: '/planning?tab=budgets', label: 'Budgets' },
  { keywords: ['goal', 'goals', 'savings goal'], path: '/planning?tab=goals', label: 'Savings Goals' },
  { keywords: ['debt', 'debts', 'loan', 'loans', 'emi'], path: '/planning?tab=debts', label: 'Debts & Loans' },
  { keywords: ['bill', 'bills', 'reminder', 'reminders'], path: '/planning?tab=bills', label: 'Bills & Reminders' },
  { keywords: ['splitwise', 'shared expense', 'split expense', 'group'], path: '/planning?tab=splitwise', label: 'Shared Expenses' },
  { keywords: ['mutual fund', 'mutual funds', 'portfolio', 'nav'], path: '/investments?tab=portfolio', label: 'Portfolio & Mutual Funds' },
  { keywords: ['sips', 'sip schedule'], path: '/investments?tab=sips', label: 'SIPs & Contributions' },
  { keywords: ['net worth', 'assets', 'liabilities'], path: '/investments?tab=net-worth', label: 'Net Worth & Assets' },
  { keywords: ['report', 'reports', 'analytics', 'yoy'], path: '/reports', label: 'Reports & Insights' },
  { keywords: ['fire', 'tax planner', 'forecast'], path: '/reports?tab=planning', label: 'Forecasting, Tax & FIRE Lab' },
  { keywords: ['setting', 'settings', 'preferences', 'backup'], path: '/settings', label: 'Settings & Administration' },
]

function parsePositiveAmount(str) {
  if (!str) return null
  const clean = String(str).replace(/[,₹\s]/g, '').toLowerCase()
  const match = clean.match(/^(\d+(?:\.\d+)?)(k|l|lakh|lakhs|cr|crore)?$/)
  if (!match) return null
  let num = Number(match[1])
  if (!Number.isFinite(num) || num <= 0) return null
  const unit = match[2]
  if (unit === 'k') num *= 1000
  else if (unit === 'l' || unit === 'lakh' || unit === 'lakhs') num *= 100000
  else if (unit === 'cr' || unit === 'crore') num *= 10000000
  return Math.round(num * 100) / 100
}

export function parseAiAppCommand(rawText) {
  const text = String(rawText || '').trim()
  if (!text) return null
  const lower = text.toLowerCase()

  // 1. UI Theme toggles
  if (/^(?:switch to |enable |set |turn on )?(dark mode|dark theme)$/i.test(text)) {
    return { kind: 'THEME', mode: 'dark' }
  }
  if (/^(?:switch to |enable |set |turn on )?(light mode|light theme)$/i.test(text)) {
    return { kind: 'THEME', mode: 'light' }
  }

  // 2. Quick modal triggers
  if (/^(?:open |launch |show )?quick add/i.test(text)) {
    return { kind: 'EVENT', eventName: 'open-quick-add-tx', label: 'Quick Add Transaction drawer' }
  }
  if (/^(?:open |launch |show )?(?:income )?tax planner/i.test(text)) {
    return { kind: 'EVENT', eventName: 'open-tax-planner', label: 'Income Tax Planner' }
  }

  // 3. Explicit navigation imperatives (must start with open / go to / show / navigate)
  if (/^(?:open|go to|navigate to|take me to|show me|show)\s+/i.test(lower) && !/\d/.test(lower)) {
    for (const r of ROUTE_RULES) {
      if (r.keywords.some((kw) => lower.includes(kw))) {
        return { kind: 'NAVIGATE', path: r.path, label: r.label }
      }
    }
  }

  // 4. Budget creation / update ("set food budget to 8000" / "create budget 5000 for shopping")
  if (/\bbudget\b/i.test(lower) && /\d/.test(lower)) {
    const patternA = text.match(/(?:set|create|add|update)\s+(?:a\s+)?(.+?)\s+budget\s+(?:to|of|at|=)?\s*[₹rs.]*\s*([\d,.]+\s*(?:k|l|lakh|cr)?)/i)
    const patternB = text.match(/(?:set|create|add|update)\s+(?:a\s+)?budget\s+(?:of|to)?\s*[₹rs.]*\s*([\d,.]+\s*(?:k|l|lakh|cr)?)\s+(?:for|on)\s+(.+)/i)
    const rawCategory = patternA?.[1] || patternB?.[2]
    const rawLimit = patternA?.[2] || patternB?.[1]
    const amount = parsePositiveAmount(rawLimit)
    if (rawCategory && amount) {
      return {
        kind: 'PROPOSE_ACTION',
        action: 'CREATE_BUDGET',
        data: {
          category: rawCategory.trim(),
          monthly_limit: amount,
        },
      }
    }
  }

  // 5. Goal creation ("create goal Emergency Fund target 200000" / "add goal 50000 for laptop")
  if (/\bgoal\b/i.test(lower) && /\d/.test(lower)) {
    const patternA = text.match(/(?:create|add|set|new)\s+(?:a\s+)?(?:savings\s+)?goal\s+(?:for\s+)?(.+?)\s+(?:target|of|for|=)\s*[₹rs.]*\s*([\d,.]+\s*(?:k|l|lakh|cr)?)/i)
    const patternB = text.match(/(?:create|add|set|new)\s+(?:a\s+)?(?:savings\s+)?goal\s+(?:of\s+)?[₹rs.]*\s*([\d,.]+\s*(?:k|l|lakh|cr)?)\s+(?:for|to)\s+(.+)/i)
    const name = patternA?.[1] || patternB?.[2]
    const rawTarget = patternA?.[2] || patternB?.[1]
    const targetAmount = parsePositiveAmount(rawTarget)
    if (name && targetAmount) {
      return {
        kind: 'PROPOSE_ACTION',
        action: 'CREATE_GOAL',
        data: {
          name: name.trim(),
          target_amount: targetAmount,
        },
      }
    }
  }

  // 6. Recurring Bill creation ("add bill Netflix 649 due day 15")
  if (/\bbill\b/i.test(lower) && /\d/.test(lower)) {
    const dueMatch = text.match(/(?:due\s*(?:on\s*)?(?:day\s*)?|on\s+(?:the\s+)?|every\s+)(\d{1,2})(?:st|nd|rd|th)?/i)
    const dueDay = dueMatch ? Math.min(28, Math.max(1, Number(dueMatch[1]))) : 5
    const stripped = text.replace(/(?:due\s*(?:on\s*)?(?:day\s*)?|on\s+(?:the\s+)?|every\s+)\d{1,2}(?:st|nd|rd|th)?/i, '').trim()
    const matchBill = stripped.match(/(?:add|create|set)\s+(?:a\s+)?(?:recurring\s+)?bill\s+(?:for\s+)?(.+?)\s+[₹rs.]*\s*([\d,.]+\s*(?:k|l|lakh|cr)?)$/i)
      || stripped.match(/(?:add|create|set)\s+(?:a\s+)?(.+?)\s+bill\s+(?:of|for)?\s*[₹rs.]*\s*([\d,.]+\s*(?:k|l|lakh|cr)?)$/i)

    if (matchBill) {
      const amount = parsePositiveAmount(matchBill[2])
      if (amount) {
        return {
          kind: 'PROPOSE_ACTION',
          action: 'CREATE_BILL',
          data: {
            name: matchBill[1].trim(),
            amount,
            due_day: dueDay,
          },
        }
      }
    }
  }

  // 7. SIP schedule creation ("add monthly SIP 5000 Nifty 50" / "add SIP Nifty 50 5000")
  if (/\bsip\b/i.test(lower) && /\d/.test(lower) && /(?:add|create|start|set)\b/i.test(lower)) {
    const frequency = /\bweekly\b/i.test(lower) ? 'weekly' : /\bquarterly\b/i.test(lower) ? 'quarterly' : 'monthly'
    const patAmountFirst = text.match(/\bsip\s+(?:of\s+)?[₹rs.]*\s*([\d,.]+\s*(?:k|l|lakh|cr)?)\s+(?:for|in|to)?\s*(.+)/i)
    const patNameFirst = text.match(/(?:add|create|start|set)\s+(?:a\s+)?(?:monthly\s+|weekly\s+|quarterly\s+)?sip\s+(?:for|in)?\s*(.+?)\s+(?:of\s+)?[₹rs.]*\s*([\d,.]+\s*(?:k|l|lakh|cr)?)$/i)
    const amountStr = patAmountFirst?.[1] || patNameFirst?.[2]
    const rawName = patAmountFirst?.[2] || patNameFirst?.[1]
    const amount = parsePositiveAmount(amountStr)
    if (amount && rawName) {
      return {
        kind: 'PROPOSE_ACTION',
        action: 'CREATE_SIP',
        data: {
          name: rawName.replace(/\b(monthly|weekly|quarterly)\b/gi, '').trim() || 'Monthly SIP',
          amount,
          frequency,
        },
      }
    }
  }

  // 8. Debt creation ("add loan Car Loan 350000 EMI 9500" / "add debt Personal Loan 100000")
  if (/\b(?:loan|debt)\b/i.test(lower) && /\d/.test(lower) && /(?:add|create|log|record)\b/i.test(lower)) {
    const emiMatch = text.match(/\bemi\s*(?:of|:)?\s*[₹rs.]*\s*([\d,.]+\s*(?:k|l|lakh|cr)?)/i)
    const emi = emiMatch ? parsePositiveAmount(emiMatch[1]) || 0 : 0
    const cleaned = text.replace(/\bemi\s*(?:of|:)?\s*[₹rs.]*\s*[\d,.]+\s*(?:k|l|lakh|cr)?/i, '').trim()
    const matchLoan = cleaned.match(/(?:add|create|log|record)\s+(?:a\s+)?(?:loan|debt)\s+(?:for\s+)?(.+?)\s+(?:of\s+)?[₹rs.]*\s*([\d,.]+\s*(?:k|l|lakh|cr)?)$/i)
    if (matchLoan) {
      const outstanding = parsePositiveAmount(matchLoan[2])
      if (outstanding) {
        return {
          kind: 'PROPOSE_ACTION',
          action: 'CREATE_DEBT',
          data: {
            name: matchLoan[1].trim(),
            outstanding,
            emi,
          },
        }
      }
    }
  }

  return null
}
