/**
 * Centralized Financial Math & Ledger Integrity Core
 *
 * Guarantees mathematical accuracy across operating summaries, net worth,
 * and eliminates double-counting by strictly partitioning capital movements
 * (transfers, SIP debits, debt EMI repayments) away from daily operating expenses.
 */

function classifyTransactionWithMap(tx, catMap) {
  if (!tx) return 'UNKNOWN'
  const type = String(tx.type || 'expense').toLowerCase()
  if (type === 'income') return 'OPERATING_INCOME'

  const cat = catMap.get(tx.category_id)
  const note = String(tx.note || '').toLowerCase()

  const isExplicitTransfer = type === 'transfer' || type === 'investment' || type === 'savings'
  const isCategoryCapitalMovement = Boolean(cat && (cat.type === 'debt' || cat.type === 'sip'))
  // Respect any explicit non-capital category (e.g. 'expense', 'income', or custom) even if the note mentions legacy SIP/debt/transfer wording
  const hasNonCapitalCategory = Boolean(cat && cat.type !== 'debt' && cat.type !== 'sip')
  const isNoteHeuristicTransfer =
    !hasNonCapitalCategory &&
    (note.includes('debt repayment') ||
      note.includes('sip auto debit') ||
      note.includes('transfer to savings'))

  return isExplicitTransfer || isCategoryCapitalMovement || isNoteHeuristicTransfer
    ? 'CAPITAL_TRANSFER'
    : 'OPERATING_EXPENSE'
}

/**
 * Calculates operating summary separating operational living expenses
 * from capital transfers and investment/debt movements.
 *
 * @param {Object} params
 * @param {Array} params.transactions - Ledger transactions
 * @param {Array} params.categories - Category definitions
 * @param {Array} [params.sips] - Active SIP records (optional)
 * @param {Array} [params.debts] - Active debt liabilities (optional)
 * @returns {Object} Comprehensive operating cashflow summary
 */
export function calculateOperatingSummary({
  transactions = [],
  categories = [],
} = {}) {
  const catMap = new Map((categories || []).map((c) => [c.id, c]))

  let totalIncome = 0
  let operatingExpenses = 0
  let capitalTransfers = 0
  let sipContributions = 0
  let debtPrincipalPayments = 0

  for (const tx of transactions) {
    const amount = Number(tx.amount || 0)
    if (isNaN(amount) || amount <= 0) continue

    const flowType = classifyTransactionWithMap(tx, catMap)
    if (flowType === 'OPERATING_INCOME') {
      totalIncome += amount
      continue
    }

    if (flowType === 'CAPITAL_TRANSFER') {
      const cat = catMap.get(tx.category_id)
      const type = String(tx.type || 'expense').toLowerCase()
      const note = String(tx.note || '').toLowerCase()
      capitalTransfers += amount

      const isSip =
        (cat && cat.type === 'sip') ||
        type === 'investment' ||
        note.includes('sip')
      const isDebt =
        (cat && cat.type === 'debt') ||
        note.includes('debt') ||
        note.includes('loan') ||
        note.includes('emi')

      if (isSip) sipContributions += amount
      if (isDebt) debtPrincipalPayments += amount
    } else {
      // Operating lifestyle expense
      operatingExpenses += amount
    }
  }

  const netSavings = totalIncome - operatingExpenses
  const savingsRate =
    totalIncome > 0
      ? Math.round(((totalIncome - operatingExpenses) / totalIncome) * 100)
      : 0

  return {
    totalIncome,
    operatingExpenses,
    capitalTransfers,
    sipContributions,
    debtPrincipalPayments,
    netSavings,
    savingsRate
  }
}

/**
 * Calculates true net worth by subtracting total liabilities from total assets.
 *
 * @param {Object} params
 * @param {number} [params.cashBalance=0] - Liquid bank balances and cash
 * @param {number} [params.mutualFundsValue=0] - Current valuation of mutual fund investments
 * @param {number} [params.debtsOutstanding=0] - Total principal outstanding across all loans
 * @param {number} [params.customAssets=0] - Value of physical assets, gold, PF, etc.
 * @returns {Object} Net worth metrics
 */
export function calculateTrueNetWorth({
  cashBalance = 0,
  mutualFundsValue = 0,
  debtsOutstanding = 0,
  customAssets = 0
} = {}) {
  const totalAssets =
    Number(cashBalance || 0) +
    Number(mutualFundsValue || 0) +
    Number(customAssets || 0)
  const totalLiabilities = Number(debtsOutstanding || 0)
  const netWorth = totalAssets - totalLiabilities

  return {
    totalAssets,
    totalLiabilities,
    netWorth
  }
}

/**
 * Classifies a single transaction's ledger flow type
 */
export function classifyTransactionType(tx, categories = []) {
  const catMap = new Map((categories || []).map((c) => [c.id, c]))
  return classifyTransactionWithMap(tx, catMap)
}

/**
 * Partitions debt records into actual borrowed liabilities (`debt_type !== 'lent'`)
 * vs money lent / receivables (`debt_type === 'lent'`), excluding cleared/settled items.
 */
export function calculateDebtSummary(debts = []) {
  let totalBorrowed = 0
  let totalLent = 0
  const activeBorrowings = []
  const activeReceivables = []

  for (const d of debts || []) {
    const outstanding = Number(d?.outstanding || 0)
    if (!(outstanding > 0)) continue
    const status = String(d?.status || 'active').toLowerCase()
    if (status === 'cleared' || status === 'paid') continue
    if (String(d?.debt_type || 'personal').toLowerCase() === 'lent') {
      totalLent += outstanding
      activeReceivables.push(d)
    } else {
      totalBorrowed += outstanding
      activeBorrowings.push(d)
    }
  }

  return {
    totalBorrowed,
    totalLent,
    activeBorrowings,
    activeReceivables,
  }
}
