import { describe, it, expect, beforeEach, vi } from 'vitest'

const mockInvoke = vi.fn()

vi.mock('../../lib/supabaseClient.js', () => ({
  supabase: {
    functions: {
      invoke: (...args) => mockInvoke(...args),
    },
  },
}))

import {
  inferLocalCategorySuggestion,
  learnNoteCategoryMapping,
  suggestCategoryWithAi,
  classifyUncategorizedBatchWithAi,
} from '../categorySuggestionEngine.js'
import { AI_PRIVACY_CONSENT_KEY } from '../aiPrivacy.js'

function createMemoryStorage() {
  const store = new Map()
  return {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear(),
  }
}

describe('categorySuggestionEngine', () => {
  const userId = '00000000-0000-0000-0000-000000000001'
  const categories = [
    { id: 'c-food', name: 'Food & Dining', type: 'expense' },
    { id: 'c-fuel', name: 'Fuel & Commute', type: 'expense' },
    { id: 'c-pet', name: 'Pet Care', type: 'expense' },
    { id: 'c-other', name: 'Other Expenses', type: 'expense' },
    { id: 'c-sal', name: 'Salary', type: 'income' },
  ]

  beforeEach(() => {
    vi.clearAllMocks()
    const ls = createMemoryStorage()
    globalThis.localStorage = ls
    globalThis.window = { localStorage: ls }
    Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true })
  })

  it('infers categories from keyword rules and custom user category names cleanly', () => {
    const swiggy = inferLocalCategorySuggestion({
      note: 'Swiggy order dinner',
      type: 'expense',
      categories,
      userId,
    })
    expect(swiggy?.categoryId).toBe('c-food')
    expect(swiggy?.suggestedCategoryName).toBe('Food & Dining')
    expect(swiggy?.needsCreation).toBe(false)

    const pet = inferLocalCategorySuggestion({
      note: 'Pet Care grooming',
      type: 'expense',
      categories,
      userId,
    })
    expect(pet?.categoryId).toBe('c-pet')
    expect(pet?.source).toBe('user-category')
  })

  it('learns from user selections and prioritizes learned preferences', () => {
    learnNoteCategoryMapping(userId, 'Blue Tokai Roasters', { id: 'c-food', name: 'Food & Dining' })
    const res = inferLocalCategorySuggestion({
      note: 'Blue Tokai Roasters coffee',
      type: 'expense',
      categories,
      userId,
    })
    expect(res?.categoryId).toBe('c-food')
    expect(res?.source).toBe('learned')
  })

  it('enforces AI consent before calling ai-gateway for single or batch background classification', async () => {
    // Consent OFF -> never invokes Edge Function
    const noConsent = await suggestCategoryWithAi({
      note: 'Annual dog vaccination clinic',
      type: 'expense',
      categories,
      userId,
    })
    expect(noConsent).toBeNull()
    expect(mockInvoke).not.toHaveBeenCalled()

    // Consent ON -> invokes ai-gateway cleanly with note & category names only
    globalThis.localStorage.setItem(AI_PRIVACY_CONSENT_KEY, 'true')
    mockInvoke.mockResolvedValueOnce({
      data: { text: '{"category":"Pet Care","reason":"Dog vaccination fits Pet Care"}' },
      error: null,
    })

    const withConsent = await suggestCategoryWithAi({
      note: 'Annual dog vaccination clinic',
      type: 'expense',
      categories,
      userId,
    })
    expect(mockInvoke).toHaveBeenCalledTimes(1)
    expect(withConsent?.categoryId).toBe('c-pet')
    expect(withConsent?.source).toBe('ai')

    // Batch background classification for "Other Expenses" rows
    mockInvoke.mockResolvedValueOnce({
      data: { text: '[{"id":"tx-99","category":"Pet Care","reason":"Veterinary visit"}]' },
      error: null,
    })
    const batch = await classifyUncategorizedBatchWithAi({
      transactions: [
        {
          id: 'tx-99',
          type: 'expense',
          note: 'Paws and Tails grooming parlor',
          categories: { name: 'Other Expenses' },
        },
      ],
      categories,
      userId,
    })
    expect(batch.classifiedCount).toBe(1)
    expect(batch.results['tx-99']?.suggestedCategory).toBe('Pet Care')
  })
})
