import { describe, it, expect, beforeEach } from 'vitest'
import {
  getOrFetchAiContext,
  invalidateAiContextCache,
  getCachedAiContext,
} from '../aiContextCache'

describe('aiContextCache', () => {
  beforeEach(() => {
    invalidateAiContextCache()
  })

  it('caches fetched context within 60s TTL and avoids redundant DB calls', async () => {
    let calls = 0
    const fetcher = async () => {
      calls += 1
      return { netWorth: 125000, calls }
    }

    const first = await getOrFetchAiContext({ userId: 'u1', fetcher })
    expect(first.fromCache).toBe(false)
    expect(first.data.netWorth).toBe(125000)

    const second = await getOrFetchAiContext({ userId: 'u1', fetcher })
    expect(second.fromCache).toBe(true)
    expect(calls).toBe(1)
  })

  it('deduplicates concurrent inflight context fetches', async () => {
    let calls = 0
    const fetcher = async () => {
      calls += 1
      await new Promise((r) => setTimeout(r, 15))
      return { monthExpense: 4200 }
    }

    const [a, b] = await Promise.all([
      getOrFetchAiContext({ userId: 'u2', fetcher }),
      getOrFetchAiContext({ userId: 'u2', fetcher }),
    ])

    expect(calls).toBe(1)
    expect(a.data.monthExpense).toBe(4200)
    expect(b.data.monthExpense).toBe(4200)
  })

  it('invalidates cached context immediately when invalidated', async () => {
    let calls = 0
    const fetcher = async () => {
      calls += 1
      return { version: calls }
    }

    await getOrFetchAiContext({ userId: 'u3', fetcher })
    expect(getCachedAiContext('u3')).toEqual({ version: 1 })

    invalidateAiContextCache('u3')
    expect(getCachedAiContext('u3')).toBeNull()

    const refreshed = await getOrFetchAiContext({ userId: 'u3', fetcher })
    expect(refreshed.fromCache).toBe(false)
    expect(refreshed.data.version).toBe(2)
  })
})
