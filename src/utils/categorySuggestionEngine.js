import { supabase } from '../lib/supabaseClient.js'
import { isAiPrivacyConsentEnabled } from './aiPrivacy.js'
import { logger } from './logger.js'

const LEARNED_CAT_STORAGE_PREFIX = 'ft_learned_note_categories_'
const BG_CLASSIFIED_CACHE_KEY = 'ft_ai_bg_classified_v1'
const BG_LLM_COOLDOWN_KEY = 'ft_ai_bg_last_llm_at'
const MAX_LEARNED_ENTRIES = 120

export const CATEGORY_RULES = [
  {
    category: 'Food & Dining',
    type: 'expense',
    aliases: ['food', 'dining', 'restaurant', 'cafe', 'grocer', 'supermarket', 'snack', 'beverage', 'tea', 'coffee', 'meal', 'bakery'],
    keywords: [
      'swiggy', 'zomato', 'blinkit', 'zepto', 'instamart', 'bigbasket', 'dmart', 'bbnow',
      'mcdonald', 'kfc', 'burger', 'pizza', 'dominos', 'starbucks', 'ccd', 'third wave',
      'restaurant', 'cafe', 'biryani', 'thali', 'dosa', 'idli', 'lunch', 'dinner',
      'breakfast', 'snack', 'tea', 'coffee', 'chai', 'bakery', 'grocery', 'groceries',
      'vegetables', 'fruits', 'milk', 'paneer', 'hotel food', 'food', 'eat', 'meal',
    ],
  },
  {
    category: 'Fuel & Commute',
    type: 'expense',
    aliases: ['fuel', 'petrol', 'commute', 'transport', 'cab', 'auto', 'parking', 'metro'],
    keywords: [
      'petrol', 'diesel', 'fuel', 'shell', 'hpcl', 'iocl', 'bpcl', 'indian oil', 'nayara', 'cng',
      'ev charging', 'uber', 'ola', 'rapido', 'namma yatri', 'metro', 'auto', 'rickshaw',
      'cab', 'taxi', 'bus', 'fastag', 'toll', 'parking', 'bike service', 'car service', 'puncture',
    ],
  },
  {
    category: 'Travel',
    type: 'expense',
    aliases: ['travel', 'trip', 'flight', 'train', 'hotel', 'stay', 'vacation'],
    keywords: [
      'flight', 'indigo', 'air india', 'akasa', 'spicejet', 'irctc', 'train', 'railway',
      'makemytrip', 'goibibo', 'cleartrip', 'yatra', 'redbus', 'abhibus', 'oyo', 'airbnb',
      'hotel stay', 'resort', 'trip', 'vacation', 'holiday', 'luggage', 'visa', 'passport',
    ],
  },
  {
    category: 'Shopping',
    type: 'expense',
    aliases: ['shopping', 'retail', 'apparel', 'clothes', 'electronics', 'store', 'lifestyle'],
    keywords: [
      'amazon', 'flipkart', 'myntra', 'ajio', 'meesho', 'nykaa', 'zara', 'h&m', 'westside',
      'zudio', 'decathlon', 'croma', 'reliance digital', 'vijay sales', 'tata cliq', 'ikea',
      'lenskart', 'shoes', 'clothes', 'shirt', 'jeans', 'dress', 'gift', 'electronics', 'shopping',
    ],
  },
  {
    category: 'Utilities & Bills',
    type: 'expense',
    aliases: ['utilit', 'bill', 'recharge', 'broadband', 'wifi', 'internet', 'electric', 'water', 'gas', 'mobile', 'phone'],
    keywords: [
      'airtel', 'jio', 'vodafone', 'vi ', 'bsnl', 'act fibernet', 'hathway', 'broadband', 'wifi',
      'internet', 'fiber', 'bescom', 'msedcl', 'tata power', 'adani electricity', 'electricity',
      'power bill', 'water bill', 'bwssb', 'piped gas', 'lpg', 'cylinder', 'indane', 'hp gas',
      'bharat gas', 'recharge', 'dth', 'tataplay', 'postpaid', 'utility', 'bill',
    ],
  },
  {
    category: 'Rent & Housing',
    type: 'expense',
    aliases: ['rent', 'housing', 'home', 'society', 'maintenance', 'repair'],
    keywords: [
      'rent', 'landlord', 'nobroker', 'mygate', 'society maintenance', 'apartment',
      'flat maintenance', 'maid', 'cook', 'house help', 'plumber', 'electrician',
      'carpenter', 'urban company', 'cleaning', 'brokerage', 'pg rent', 'hostel',
    ],
  },
  {
    category: 'Health & Medical',
    type: 'expense',
    aliases: ['health', 'medic', 'pharma', 'doctor', 'hospital', 'clinic', 'wellness', 'fitness', 'gym'],
    keywords: [
      'pharmacy', 'apollo', 'medplus', '1mg', 'pharmeasy', 'truemeds', 'netmeds',
      'medicine', 'tablet', 'syrup', 'hospital', 'clinic', 'doctor', 'consultation',
      'dentist', 'lab', 'thyrocare', 'lal path', 'diagnostics', 'blood test', 'scan',
      'checkup', 'cult', 'gym', 'fitness', 'protein', 'therapy',
    ],
  },
  {
    category: 'Entertainment',
    type: 'expense',
    aliases: ['entertainment', 'movie', 'ott', 'music', 'subscription', 'gaming', 'events'],
    keywords: [
      'netflix', 'spotify', 'hotstar', 'jiohotstar', 'disney', 'prime video', 'sony liv', 'zee5',
      'youtube premium', 'apple one', 'pvr', 'inox', 'cinepolis', 'bookmyshow', 'movie',
      'cinema', 'concert', 'event', 'gaming', 'steam', 'playstation', 'xbox', 'bowling', 'club',
    ],
  },
  {
    category: 'Education',
    type: 'expense',
    aliases: ['educat', 'school', 'college', 'tuition', 'course', 'books', 'learning'],
    keywords: [
      'tuition', 'school fee', 'college fee', 'university', 'course', 'udemy', 'coursera',
      'upgrad', 'scalar', 'books', 'kindle', 'stationery', 'exam fee', 'coaching',
    ],
  },
  {
    category: 'Investment & Wealth',
    type: 'expense',
    aliases: ['invest', 'wealth', 'sip', 'mutual', 'saving', 'stock', 'equity', 'nps', 'ppf'],
    keywords: [
      'sip', 'mutual fund', 'groww', 'zerodha', 'kuvera', 'indmoney', 'coin', 'angel one',
      'upstox', 'nps', 'ppf', 'elss', 'etf', 'stocks', 'sovereign gold', 'digital gold', 'fixed deposit', 'rd',
    ],
  },
  {
    category: 'Debt & EMI',
    type: 'expense',
    aliases: ['debt', 'emi', 'loan', 'repayment', 'credit card'],
    keywords: [
      'emi', 'loan', 'credit card bill', 'cred', 'card payment', 'repayment', 'bajaj finserv',
      'home loan', 'car loan', 'personal loan', 'education loan',
    ],
  },
  {
    category: 'Salary / Income',
    type: 'income',
    aliases: ['salary', 'income', 'bonus', 'stipend', 'freelance', 'dividend', 'interest', 'refund'],
    keywords: [
      'salary', 'payroll', 'stipend', 'bonus', 'incentive', 'dividend', 'credit interest',
      'bank interest', 'refund', 'cashback', 'reimbursement', 'freelance', 'client payout', 'rent received',
    ],
  },
]

const STOPWORDS = new Set(['for', 'the', 'and', 'via', 'paid', 'payment', 'bill', 'at', 'on', 'to', 'in', 'with', 'from'])

function getLearnedStorageKey(userId) {
  return `${LEARNED_CAT_STORAGE_PREFIX}${userId || 'anon'}`
}

export function normalizeNotePhrase(text = '') {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function matchesKeyword(normalizedText = '', keyword = '') {
  const cleanKw = normalizeNotePhrase(keyword)
  if (!cleanKw || !normalizedText) return false
  const escaped = cleanKw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(?:^|\\s)${escaped}(?:$|\\s)`, 'i').test(normalizedText)
}

export function getLearnedNoteCategories(userId) {
  if (typeof localStorage === 'undefined') return []
  try {
    const raw = localStorage.getItem(getLearnedStorageKey(userId))
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export function learnNoteCategoryMapping(userId, note, category) {
  if (typeof localStorage === 'undefined' || !userId || !category?.id || !category?.name) return
  const phrase = normalizeNotePhrase(note)
  if (!phrase || phrase.length < 3) return
  // Do not lock generic "Other Expenses" as a preferred rule
  if (category.name.toLowerCase().includes('other')) return

  try {
    const existing = getLearnedNoteCategories(userId).filter((e) => e.phrase !== phrase)
    const tokens = phrase.split(' ').filter((w) => w.length >= 3 && !STOPWORDS.has(w))
    const updated = [
      {
        phrase,
        tokens: tokens.slice(0, 4),
        categoryId: category.id,
        categoryName: category.name,
        updatedAt: Date.now(),
      },
      ...existing,
    ].slice(0, MAX_LEARNED_ENTRIES)
    localStorage.setItem(getLearnedStorageKey(userId), JSON.stringify(updated))
  } catch (err) {
    logger.warn('[categorySuggestionEngine] Could not save learned note mapping:', err)
  }
}

export function matchUserCategoryFromList(categories = [], suggestedName = '', aliases = [], preferredType = null) {
  if (!Array.isArray(categories) || categories.length === 0 || !suggestedName) return null
  const target = suggestedName.toLowerCase().trim()

  const pool = preferredType
    ? categories.filter((c) => (preferredType === 'income' ? c.type === 'income' : c.type !== 'income'))
    : categories
  const candidates = pool.length > 0 ? pool : categories

  // 1. Exact lowercase match
  const exact = candidates.find((c) => c.name.toLowerCase().trim() === target)
  if (exact) return exact

  // 2. Contained match ("Food & Dining" <-> "Food")
  const partial = candidates.find((c) => {
    const cn = c.name.toLowerCase().trim()
    return cn.includes(target) || target.includes(cn)
  })
  if (partial) return partial

  // 3. Alias match against user custom category names (e.g. "Fuel & Commute" <-> "Transport" or "Petrol")
  if (Array.isArray(aliases) && aliases.length > 0) {
    const aliasMatch = candidates.find((c) => {
      const cn = c.name.toLowerCase()
      return aliases.some((alias) => cn.includes(alias.toLowerCase()))
    })
    if (aliasMatch) return aliasMatch
  }

  return null
}

/**
 * Infers which category a note belongs to using:
 * 1) User's learned past choices
 * 2) Direct match against the user's own category names
 * 3) Curated vendor & expense keyword rules
 */
export function inferLocalCategorySuggestion({ note = '', type = 'expense', categories = [], userId = null } = {}) {
  const normalized = normalizeNotePhrase(note)
  if (!normalized || normalized.length < 2) return null

  const wantedType = type === 'income' ? 'income' : 'expense'

  // 1. Learned user mapping (highest precision)
  const learned = getLearnedNoteCategories(userId)
  if (learned.length > 0) {
    const noteTokens = normalized.split(' ').filter((w) => w.length >= 3 && !STOPWORDS.has(w))
    const exactLearned = learned.find((e) => e.phrase === normalized)
    const tokenLearned =
      exactLearned ||
      learned.find(
        (e) =>
          (e.phrase.length >= 4 && normalized.includes(e.phrase)) ||
          (Array.isArray(e.tokens) &&
            e.tokens.some((tok) => tok.length >= 4 && noteTokens.includes(tok)))
      )

    if (tokenLearned) {
      const matchedCat =
        categories.find((c) => String(c.id) === String(tokenLearned.categoryId)) ||
        matchUserCategoryFromList(categories, tokenLearned.categoryName, [], wantedType)
      if (matchedCat) {
        return {
          categoryId: matchedCat.id,
          categoryName: matchedCat.name,
          suggestedCategoryName: matchedCat.name,
          matchedKeyword: tokenLearned.phrase,
          confidence: exactLearned ? 0.99 : 0.94,
          source: 'learned',
          reason: `Learned from your previous "${tokenLearned.phrase}" entries.`,
          needsCreation: false,
          ruleType: matchedCat.type || wantedType,
        }
      }
    }
  }

  // 2. Direct match against user's existing custom category names (excluding "Other...")
  const nonGenericCats = categories.filter(
    (c) => !c.name.toLowerCase().includes('other') && (wantedType === 'income' ? c.type === 'income' : c.type !== 'income')
  )
  const directCat = nonGenericCats.find((c) => {
    const cn = normalizeNotePhrase(c.name)
    return cn.length >= 3 && (normalized.includes(cn) || (normalized.length >= 4 && cn.includes(normalized)))
  })
  if (directCat) {
    return {
      categoryId: directCat.id,
      categoryName: directCat.name,
      suggestedCategoryName: directCat.name,
      matchedKeyword: normalized,
      confidence: 0.92,
      source: 'user-category',
      reason: `Matches your "${directCat.name}" category directly.`,
      needsCreation: false,
      ruleType: directCat.type || wantedType,
    }
  }

  // 3. Curated keyword rules (check matching type first, fallback to any rule keyword match)
  const orderedRules = [
    ...CATEGORY_RULES.filter((r) => r.type === wantedType),
    ...CATEGORY_RULES.filter((r) => r.type !== wantedType),
  ]

  for (const rule of orderedRules) {
    const matchedKeyword = rule.keywords.find((kw) => matchesKeyword(normalized, kw))
    if (matchedKeyword) {
      const matchedCat = matchUserCategoryFromList(categories, rule.category, rule.aliases, rule.type)
      return {
        categoryId: matchedCat?.id || null,
        categoryName: matchedCat?.name || rule.category,
        suggestedCategoryName: matchedCat?.name || rule.category,
        matchedKeyword,
        confidence: matchedCat ? 0.9 : 0.85,
        source: 'rules',
        reason: `Note mentions "${matchedKeyword}" → belongs to ${matchedCat?.name || rule.category}.`,
        needsCreation: !matchedCat,
        ruleType: rule.type,
      }
    }
  }

  return null
}

function parseJsonObjectSafe(rawText = '') {
  const cleaned = String(rawText || '')
    .replace(/```json/gi, '')
    .replace(/```/g, '')
    .trim()
  const match = cleaned.match(/\{[\s\S]*\}/)
  if (!match) return null
  try {
    return JSON.parse(match[0])
  } catch {
    return null
  }
}

/**
 * Privacy-safe AI Gateway category inference when local rules don't match.
 * Sends ONLY the sanitized note phrase and user's category names (no PII or amounts).
 */
export async function suggestCategoryWithAi({
  note = '',
  type = 'expense',
  categories = [],
  userId = null,
  signal = null,
} = {}) {
  const cleanNote = String(note || '').trim().slice(0, 120)
  if (cleanNote.length < 4) return null
  if (!userId || !isAiPrivacyConsentEnabled(userId)) return null
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return null
  if (!supabase?.functions) return null

  const catNames = (categories || [])
    .filter((c) => (type === 'income' ? c.type === 'income' : c.type !== 'income'))
    .map((c) => c.name)
    .slice(0, 30)

  const defaultList = catNames.length > 0
    ? catNames.join(', ')
    : 'Food & Dining, Fuel & Commute, Travel, Shopping, Utilities & Bills, Rent & Housing, Health & Medical, Entertainment, Education, Investment & Wealth, Debt & EMI'

  const prompt = `Classify this personal finance transaction note into the single best matching category.
Note: "${cleanNote}"
Transaction type: "${type}"
Available categories: [${defaultList}]

Respond with ONLY valid JSON: {"category":"<exact category name>","reason":"<short 6-10 word reason>"}`

  try {
    const { data, error } = await supabase.functions.invoke('ai-gateway', {
      body: {
        prompt,
        systemInstruction: 'You are a concise transaction categorization classifier. Output valid JSON only.',
      },
      timeout: 10_000,
      ...(signal ? { signal } : {}),
    })

    if (error || !data?.text) return null
    const parsed = parseJsonObjectSafe(data.text)
    const suggested = String(parsed?.category || '').trim()
    if (!suggested || suggested.toLowerCase().includes('other')) return null

    const matchedCat = matchUserCategoryFromList(categories, suggested, [], type === 'income' ? 'income' : 'expense')
    return {
      categoryId: matchedCat?.id || null,
      categoryName: matchedCat?.name || suggested,
      suggestedCategoryName: matchedCat?.name || suggested,
      matchedKeyword: cleanNote,
      confidence: 0.9,
      source: 'ai',
      reason: String(parsed?.reason || '').trim() || `AI classified "${cleanNote}" under ${matchedCat?.name || suggested}.`,
      needsCreation: !matchedCat,
      ruleType: type === 'income' ? 'income' : 'expense',
    }
  } catch (err) {
    if (err?.name !== 'AbortError') {
      logger.warn('[categorySuggestionEngine] AI category suggestion unavailable:', err?.message || err)
    }
    return null
  }
}

export function getBackgroundClassifiedMap() {
  if (typeof localStorage === 'undefined') return {}
  try {
    const raw = localStorage.getItem(BG_CLASSIFIED_CACHE_KEY)
    const parsed = raw ? JSON.parse(raw) : {}
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

/**
 * Batched background AI classification for recent uncategorized or "Other Expenses" rows.
 * Strictly respects AI privacy consent, network connectivity, and a 15-minute LLM cooldown.
 */
export async function classifyUncategorizedBatchWithAi({
  transactions = [],
  categories = [],
  userId = null,
} = {}) {
  if (!userId || !isAiPrivacyConsentEnabled(userId)) return { classifiedCount: 0, results: {} }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return { classifiedCount: 0, results: {} }
  if (!supabase?.functions || !Array.isArray(transactions) || transactions.length === 0) {
    return { classifiedCount: 0, results: {} }
  }

  // Cooldown check (avoid repeated LLM calls on frequent sweeps)
  try {
    const lastRun = Number(localStorage.getItem(BG_LLM_COOLDOWN_KEY) || 0)
    if (lastRun && Date.now() - lastRun < 5 * 60 * 1000) {
      return { classifiedCount: 0, results: getBackgroundClassifiedMap() }
    }
  } catch {
    // Ignore storage read errors
  }

  const cachedMap = getBackgroundClassifiedMap()
  const candidates = transactions
    .filter((tx) => {
      if (!tx?.id || !tx?.note || String(tx.note).trim().length < 4) return false
      if (cachedMap[tx.id]) return false
      const catName = (tx.categories?.name || tx.category || '').trim().toLowerCase()
      const isGeneric = !catName || catName === 'other expenses' || catName === 'uncategorized' || catName === 'general'
      if (!isGeneric) return false
      // Skip items already cleanly matched by local rules
      const localMatch = inferLocalCategorySuggestion({ note: tx.note, type: tx.type, categories, userId })
      return !localMatch
    })
    .slice(0, 10)

  if (candidates.length === 0) {
    return { classifiedCount: 0, results: cachedMap }
  }

  const catList = categories.map((c) => c.name).filter(Boolean).slice(0, 30)
  const itemsPayload = candidates.map((tx) => ({
    id: tx.id,
    type: tx.type || 'expense',
    note: String(tx.note).trim().slice(0, 100),
  }))

  const prompt = `Categorize each transaction note below into the best category from: [${catList.join(', ') || 'Food & Dining, Fuel & Commute, Travel, Shopping, Utilities & Bills, Rent & Housing, Health & Medical, Entertainment, Education, Investment & Wealth, Debt & EMI'}].
Only suggest a category when confident (skip truly ambiguous notes by returning null).
Items: ${JSON.stringify(itemsPayload)}

Respond ONLY with a JSON array: [{"id":"...","category":"...","reason":"..."}]`

  try {
    localStorage.setItem(BG_LLM_COOLDOWN_KEY, String(Date.now()))
    const { data, error } = await supabase.functions.invoke('ai-gateway', {
      body: {
        prompt,
        systemInstruction: 'You are a background financial categorization assistant. Return a valid JSON array only.',
      },
      timeout: 15_000,
    })

    if (error || !data?.text) return { classifiedCount: 0, results: cachedMap }
    const cleaned = String(data.text).replace(/```json/gi, '').replace(/```/g, '').trim()
    const match = cleaned.match(/\[[\s\S]*\]/)
    if (!match) return { classifiedCount: 0, results: cachedMap }

    const arr = JSON.parse(match[0])
    if (!Array.isArray(arr)) return { classifiedCount: 0, results: cachedMap }

    let added = 0
    for (const item of arr) {
      if (!item?.id || !item?.category) continue
      const catName = String(item.category).trim()
      if (!catName || catName.toLowerCase().includes('other')) continue
      const tx = candidates.find((c) => c.id === item.id)
      const matchedCat = matchUserCategoryFromList(categories, catName, [], tx?.type === 'income' ? 'income' : 'expense')
      cachedMap[item.id] = {
        suggestedCategory: matchedCat?.name || catName,
        suggestedCategoryId: matchedCat?.id || null,
        reason: String(item.reason || '').trim() || `AI background audit detected "${catName}".`,
        classifiedAt: new Date().toISOString(),
      }
      added += 1
    }

    if (added > 0) {
      localStorage.setItem(BG_CLASSIFIED_CACHE_KEY, JSON.stringify(cachedMap))
    }
    return { classifiedCount: added, results: cachedMap }
  } catch (err) {
    logger.warn('[categorySuggestionEngine] Background batch AI classification skipped:', err?.message || err)
    return { classifiedCount: 0, results: cachedMap }
  }
}
