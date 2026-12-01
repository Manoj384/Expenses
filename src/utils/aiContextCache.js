/**
 * Shared 60-second TTL cache for AI Copilot & Voice Companion financial context.
 * Deduplicates concurrent Supabase fetches and invalidates automatically on ledger writes.
 */

export const AI_CONTEXT_TTL_MS = 60_000

export const AI_CONTEXT_INVALIDATION_EVENTS = [
  'transaction-updated',
  'mutual-funds-updated',
  'bill-updated',
  'debt-updated',
  'sip-updated',
  'goal-updated',
]

const contextCache = new Map()
const inflightRequests = new Map()

export function invalidateAiContextCache(userId = null) {
  if (userId) {
    contextCache.delete(userId)
    inflightRequests.delete(userId)
  } else {
    contextCache.clear()
    inflightRequests.clear()
  }
}

export function getCachedAiContext(userId, ttlMs = AI_CONTEXT_TTL_MS, now = Date.now()) {
  if (!userId) return null
  const entry = contextCache.get(userId)
  if (!entry) return null
  if (now - entry.fetchedAt >= ttlMs) {
    contextCache.delete(userId)
    return null
  }
  return entry.data
}

export async function getOrFetchAiContext({
  userId,
  fetcher,
  ttlMs = AI_CONTEXT_TTL_MS,
  force = false,
}) {
  if (!userId || typeof fetcher !== 'function') {
    const data = typeof fetcher === 'function' ? await fetcher() : {}
    return { data, fromCache: false }
  }

  if (!force) {
    const cached = getCachedAiContext(userId, ttlMs)
    if (cached) {
      return { data: cached, fromCache: true }
    }
    const existingInflight = inflightRequests.get(userId)
    if (existingInflight) {
      const data = await existingInflight
      return { data, fromCache: true }
    }
  }

  const requestPromise = (async () => {
    const data = await fetcher()
    contextCache.set(userId, {
      data,
      fetchedAt: Date.now(),
    })
    return data
  })()

  inflightRequests.set(userId, requestPromise)
  try {
    const data = await requestPromise
    return { data, fromCache: false }
  } finally {
    if (inflightRequests.get(userId) === requestPromise) {
      inflightRequests.delete(userId)
    }
  }
}

if (typeof window !== 'undefined') {
  AI_CONTEXT_INVALIDATION_EVENTS.forEach((eventName) => {
    window.addEventListener(eventName, () => invalidateAiContextCache())
  })
}
