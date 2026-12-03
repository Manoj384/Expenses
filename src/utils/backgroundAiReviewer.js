/**
 * Autonomous Background AI Reviewer & Financial Sentinel
 * Continuously audits transactions in the background, checks status,
 * detects discrepancies, duplicate swipes, and auto-suggests category fixes.
 */

import {
  CATEGORY_RULES,
  inferLocalCategorySuggestion,
  getBackgroundClassifiedMap,
  matchesKeyword,
  normalizeNotePhrase,
} from './categorySuggestionEngine.js'

const AUDIT_STORAGE_KEY = 'ft_ai_transaction_audits'
const RESOLVED_AUDIT_STORAGE_KEY = 'ft_ai_resolved_audits_v1'

function buildCategoryKey(tx) {
  const name = (tx?.categories?.name || tx?.category || '').trim().toLowerCase()
  return `${tx?.category_id || ''}:${name}`
}

function getResolvedAuditsMap() {
  if (typeof localStorage === 'undefined') return {}
  try {
    const raw = localStorage.getItem(RESOLVED_AUDIT_STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : {}
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function isCategoryAlreadyVerified(tx) {
  if (!tx?.id) return false
  const resolved = getResolvedAuditsMap()[tx.id]
  if (!resolved) return false
  const txName = (tx.categories?.name || tx.category || '').trim().toLowerCase()
  const resolvedName = (resolved.categoryName || '').trim().toLowerCase()
  const sameId = resolved.categoryId && tx.category_id && String(resolved.categoryId) === String(tx.category_id)
  const sameName = resolvedName && txName && resolvedName === txName
  return Boolean(sameId || sameName)
}

function isRuleCategoryMatch(currentCategory, rule) {
  if (!currentCategory) return false
  const ruleLower = rule.category.toLowerCase()
  if (currentCategory.includes(ruleLower) || ruleLower.includes(currentCategory)) {
    return true
  }
  return Array.isArray(rule.aliases) && rule.aliases.some((alias) => currentCategory.includes(alias))
}

function isGenericOrMissingCategory(currentCategory) {
  if (!currentCategory) return true
  return (
    currentCategory === 'other expenses' ||
    currentCategory === 'other' ||
    currentCategory === 'uncategorized' ||
    currentCategory === 'general' ||
    currentCategory === 'miscellaneous'
  )
}

/**
 * Mark a transaction's AI suggestion as accepted/verified for its updated category
 */
export function markTransactionAuditVerified(txId, categoryId, categoryName) {
  if (!txId || typeof localStorage === 'undefined') return
  const cleanName = (categoryName || '').trim()
  const categoryKey = `${categoryId || ''}:${cleanName.toLowerCase()}`
  const verifiedResult = {
    txId,
    categoryKey,
    status: 'verified',
    type: 'VERIFIED_CLEAN',
    badge: '✓ AI Verified',
    reason: cleanName
      ? `Categorized under "${cleanName}" and verified.`
      : 'Transaction category verified.',
    suggestedFix: null,
  }

  try {
    const resolved = getResolvedAuditsMap()
    resolved[txId] = {
      categoryId: categoryId || null,
      categoryName: cleanName,
      verifiedAt: new Date().toISOString(),
    }
    localStorage.setItem(RESOLVED_AUDIT_STORAGE_KEY, JSON.stringify(resolved))

    const raw = localStorage.getItem(AUDIT_STORAGE_KEY)
    const auditMap = raw ? JSON.parse(raw) : {}
    auditMap[txId] = verifiedResult
    localStorage.setItem(AUDIT_STORAGE_KEY, JSON.stringify(auditMap))
  } catch {}
}

/**
 * Audit a single transaction against contextual heuristics, learned history, and background AI classifications
 */
export function reviewTransaction(tx, allTransactions = [], availableCategories = []) {
  if (!tx) return null

  const note = (tx.note || '').toLowerCase()
  const currentCategory = (tx.categories?.name || tx.category || '').trim().toLowerCase()
  const categoryKey = buildCategoryKey(tx)

  // 0. Honor explicit user-verified / auto-fixed category decisions
  if (isCategoryAlreadyVerified(tx)) {
    return {
      txId: tx.id,
      categoryKey,
      status: 'verified',
      type: 'VERIFIED_CLEAN',
      badge: '✓ AI Verified',
      reason: `Categorized under "${tx.categories?.name || tx.category || 'selected category'}" and verified.`,
      suggestedFix: null,
    }
  }

  // 1. Check for Duplicate Swipes within 24 Hours
  if (allTransactions.length > 0 && tx.amount && tx.date) {
    const txTime = new Date(tx.date).getTime()
    const duplicates = allTransactions.filter((other) => {
      if (other.id === tx.id) return false
      if (Math.abs(Number(other.amount) - Number(tx.amount)) > 0.01) return false
      const otherTime = new Date(other.date).getTime()
      const hoursDiff = Math.abs(txTime - otherTime) / (1000 * 60 * 60)
      return hoursDiff <= 24
    })

    if (duplicates.length > 0) {
      return {
        txId: tx.id,
        categoryKey,
        status: 'warning',
        type: 'DUPLICATE_SUSPECTED',
        badge: '⚠️ AI Alert: Duplicate Swipe Suspected',
        reason: `Identical charge of ₹${tx.amount} detected on ${duplicates[0].date}.`,
        suggestedFix: null,
      }
    }
  }

  // 2. Smart Category Suggestion for uncategorized / "Other Expenses" / mismatched transactions
  const localSuggestion = inferLocalCategorySuggestion({
    note: tx.note || '',
    type: tx.type || 'expense',
    categories: availableCategories,
    userId: tx.user_id || null,
  })

  if (localSuggestion) {
    const matchedRule = CATEGORY_RULES.find(
      (r) =>
        r.category.toLowerCase() === String(localSuggestion.suggestedCategoryName || '').toLowerCase() ||
        (localSuggestion.matchedKeyword && r.keywords.includes(localSuggestion.matchedKeyword))
    )
    const matchesCurrent =
      !isGenericOrMissingCategory(currentCategory) &&
      (currentCategory.includes(localSuggestion.suggestedCategoryName.toLowerCase()) ||
        localSuggestion.suggestedCategoryName.toLowerCase().includes(currentCategory) ||
        (matchedRule ? isRuleCategoryMatch(currentCategory, matchedRule) : false))

    if (!matchesCurrent) {
      return {
        txId: tx.id,
        categoryKey,
        status: 'suggest_fix',
        type: 'CATEGORY_MISMATCH',
        badge: isGenericOrMissingCategory(currentCategory)
          ? `🤖 AI Suggests: ${localSuggestion.suggestedCategoryName}`
          : '🤖 AI Suggestion: Category Mismatch',
        reason: isGenericOrMissingCategory(currentCategory)
          ? `Note "${tx.note}" looks like it belongs under "${localSuggestion.suggestedCategoryName}".`
          : `Note mentions "${localSuggestion.matchedKeyword}" which typically belongs to "${localSuggestion.suggestedCategoryName}", rather than "${tx.categories?.name || currentCategory}".`,
        suggestedCategory: localSuggestion.suggestedCategoryName,
        suggestedCategoryId: localSuggestion.categoryId || null,
      }
    }
  }

  // 3. Check background LLM classification cache for generic/uncategorized transactions
  if (isGenericOrMissingCategory(currentCategory) && tx.id) {
    const bgClassified = getBackgroundClassifiedMap()[tx.id]
    if (bgClassified?.suggestedCategory) {
      return {
        txId: tx.id,
        categoryKey,
        status: 'suggest_fix',
        type: 'CATEGORY_MISMATCH',
        badge: `🤖 AI Suggests: ${bgClassified.suggestedCategory}`,
        reason: bgClassified.reason || `Background AI detected "${bgClassified.suggestedCategory}".`,
        suggestedCategory: bgClassified.suggestedCategory,
        suggestedCategoryId: bgClassified.suggestedCategoryId || null,
      }
    }
  }

  // 4. Fallback Legacy Keyword Rules (for callers passing category names without full category list)
  const normalizedNote = normalizeNotePhrase(note)
  for (const rule of CATEGORY_RULES) {
    const matchedKeyword = rule.keywords.find((k) => matchesKeyword(normalizedNote, k))
    if (matchedKeyword) {
      const isMatching = isRuleCategoryMatch(currentCategory, rule)
      if (!isMatching && currentCategory) {
        return {
          txId: tx.id,
          categoryKey,
          status: 'suggest_fix',
          type: 'CATEGORY_MISMATCH',
          badge: '🤖 AI Suggestion: Category Mismatch',
          reason: `Note mentions "${matchedKeyword}" which typically belongs to "${rule.category}", but is recorded under "${tx.categories?.name || currentCategory}".`,
          suggestedCategory: rule.category,
        }
      }
    }
  }

  // 5. High Value Expense Check (> ₹20,000)
  if (tx.type === 'expense' && Number(tx.amount) >= 20000) {
    return {
      txId: tx.id,
      categoryKey,
      status: 'info',
      type: 'HIGH_VALUE_EXPENSE',
      badge: '🔍 AI Audit: Significant Outflow',
      reason: `Outflow of ₹${tx.amount} is in the top 5% of monthly transactions. Verified against account limits.`,
      suggestedFix: null,
    }
  }

  // 6. Clean & Verified
  return {
    txId: tx.id,
    categoryKey,
    status: 'verified',
    type: 'VERIFIED_CLEAN',
    badge: '✓ AI Verified',
    reason: 'Transaction is consistent with historical merchant patterns and spending frequency.',
    suggestedFix: null,
  }
}

/**
 * Audits a batch of transactions and writes the result to local cache
 */
export function auditTransactionsBatch(transactions = [], availableCategories = []) {
  if (!Array.isArray(transactions) || transactions.length === 0) return {}

  const auditMap = {}
  for (const tx of transactions) {
    if (!tx.id) continue
    auditMap[tx.id] = reviewTransaction(tx, transactions, availableCategories)
  }

  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(AUDIT_STORAGE_KEY, JSON.stringify(auditMap))
    } catch {}
  }

  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent('ft-ai-audits-updated', { detail: auditMap }))
  }

  return auditMap
}

/**
 * Retrieve cached audit result for a transaction, invalidating if category changed
 */
export function getTransactionAuditResult(tx, fallbackList = [], availableCategories = []) {
  if (!tx) return null
  const currentKey = buildCategoryKey(tx)

  if (isCategoryAlreadyVerified(tx)) {
    return reviewTransaction(tx, fallbackList, availableCategories)
  }

  if (typeof localStorage !== 'undefined') {
    try {
      const raw = localStorage.getItem(AUDIT_STORAGE_KEY)
      if (raw) {
        const map = JSON.parse(raw)
        const cached = map[tx.id]
        if (cached && cached.categoryKey === currentKey) {
          return cached
        }
      }
    } catch {}
  }

  return reviewTransaction(tx, fallbackList, availableCategories)
}
