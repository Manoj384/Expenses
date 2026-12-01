import { describe, it, expect, beforeEach, vi } from 'vitest'
import {
  STRICT_SHARE_TOKEN_PATTERN,
  createInMemoryRateLimiter,
  executeSharedTripAction,
  generateRotatedToken,
  hashPasscodePbkdf2,
  verifyPasscode,
} from '../../../supabase/functions/shared-trip/authHelpers.ts'

const { mockInvoke } = vi.hoisted(() => ({
  mockInvoke: vi.fn(),
}))

vi.mock('../../lib/supabaseClient.js', () => ({
  supabase: {
    functions: {
      invoke: mockInvoke,
    },
  },
}))

import {
  getSessionTripPasscode,
  loadSharedTripCache,
  rotateSharedTripToken,
  saveSessionTripPasscode,
  saveSharedTripCache,
} from '../../features/splitwise/api/sharedTripService'

function createInMemoryStorage() {
  const store = new Map()
  return {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, val) => { store.set(key, String(val)) },
    removeItem: (key) => { store.delete(key) },
    clear: () => { store.clear() },
  }
}

function createFakeTripBackend(initialRow) {
  const rows = [structuredClone(initialRow)]
  const rateLimits = new Map()

  const supabase = {
    from(table) {
      if (table !== 'shared_splitwise_groups') throw new Error(`Unexpected table: ${table}`)
      return {
        select() {
          const filters = {}
          return {
            eq(col, val) {
              filters[col] = val
              return this
            },
            maybeSingle: async () => {
              const found = rows.find((row) =>
                Object.entries(filters).every(([k, v]) => row[k] === v)
              )
              return { data: found ? structuredClone(found) : null, error: null }
            },
          }
        },
        update(patch) {
          const filters = {}
          const chain = {
            eq(col, val) {
              filters[col] = val
              return chain
            },
            select() {
              return {
                maybeSingle: async () => {
                  const idx = rows.findIndex((row) =>
                    Object.entries(filters).every(([k, v]) => row[k] === v)
                  )
                  if (idx === -1) return { data: null, error: null }
                  rows[idx] = { ...rows[idx], ...structuredClone(patch) }
                  return { data: structuredClone(rows[idx]), error: null }
                },
              }
            },
          }
          return chain
        },
      }
    },
    async rpc(fnName, params) {
      if (fnName !== 'check_and_record_trip_auth_attempt') {
        return { data: null, error: { message: 'Unknown RPC' } }
      }
      const key = params.p_rate_key
      const mode = params.p_mode
      const maxAttempts = params.p_max_attempts ?? 5
      const windowMs = (params.p_window_seconds ?? 600) * 1000
      const now = Date.now()

      if (mode === 'reset') {
        rateLimits.delete(key)
        return { data: { limited: false, retryAfterSec: 0, failedCount: 0 }, error: null }
      }

      if (mode === 'fail') {
        const cur = rateLimits.get(key)
        const next = !cur || cur.resetAt <= now
          ? { count: 1, resetAt: now + windowMs }
          : { count: cur.count + 1, resetAt: cur.resetAt }
        rateLimits.set(key, next)
        const limited = next.count >= maxAttempts
        return {
          data: {
            limited,
            retryAfterSec: limited ? Math.max(1, Math.ceil((next.resetAt - now) / 1000)) : 0,
            failedCount: next.count,
          },
          error: null,
        }
      }

      const cur = rateLimits.get(key)
      if (!cur || cur.resetAt <= now) {
        rateLimits.delete(key)
        return { data: { limited: false, retryAfterSec: 0, failedCount: 0 }, error: null }
      }
      const limited = cur.count >= maxAttempts
      return {
        data: {
          limited,
          retryAfterSec: limited ? Math.max(1, Math.ceil((cur.resetAt - now) / 1000)) : 0,
          failedCount: cur.count,
        },
        error: null,
      }
    },
  }

  return { supabase, rows, rateLimits }
}

describe('shared-trip PBKDF2 passcode verification, durable rate limiting, and token rotation', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    globalThis.localStorage = createInMemoryStorage()
    globalThis.sessionStorage = createInMemoryStorage()
  })

  it('creates salted PBKDF2-HMAC-SHA256 hashes and verifies matching/non-matching passcodes', async () => {
    const hashA = await hashPasscodePbkdf2('goa-2026!')
    const hashB = await hashPasscodePbkdf2('goa-2026!')

    expect(hashA).toMatch(/^pbkdf2_v1\$[a-f0-9]{32}\$[a-f0-9]{64}$/)
    expect(hashB).toMatch(/^pbkdf2_v1\$[a-f0-9]{32}\$[a-f0-9]{64}$/)
    expect(hashA).not.toBe(hashB)

    const token = `trip_${'a'.repeat(48)}`
    expect(await verifyPasscode('goa-2026!', token, hashA)).toBe(true)
    expect(await verifyPasscode('wrong-pin', token, hashA)).toBe(false)
  })

  it('maintains legacy SHA-256 fallback verification and safely rejects malformed hashes', async () => {
    const token = `trip_${'b'.repeat(48)}`
    const digest = await crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(`trip_pin:${token}:legacy123`)
    )
    const legacyHex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')

    expect(await verifyPasscode('legacy123', token, legacyHex)).toBe(true)
    expect(await verifyPasscode('wrong123', token, legacyHex)).toBe(false)

    // Malformed strings must fail closed with false without throwing
    expect(await verifyPasscode('1234', token, 'pbkdf2_v1$broken')).toBe(false)
    expect(await verifyPasscode('1234', token, 'pbkdf2_v1$zzzz$1234')).toBe(false)
    expect(await verifyPasscode('1234', token, 'not-a-valid-hash')).toBe(false)
    expect(await verifyPasscode('', token, legacyHex)).toBe(false)
  })

  it('rate limits after 5 invalid passcode attempts across isolates (durable RPC) and resets on valid passcode', async () => {
    const token = `trip_${'c'.repeat(48)}`
    const passHash = await hashPasscodePbkdf2('trip-secret')
    const { supabase } = createFakeTripBackend({
      id: 'grp-1',
      owner_id: 'owner-1',
      share_token: token,
      name: 'Coorg Trip',
      description: '',
      icon: '🏖️',
      budget: 15000,
      members: [],
      expenses: [],
      edit_passcode_hash: passHash,
      created_at: '2026-12-01T00:00:00Z',
      updated_at: '2026-12-01T00:00:00Z',
    })

    // First 4 failures return 403; 5th reaches MAX_FAILED_ATTEMPTS -> 429 RATE_LIMITED
    // Crucially pass fresh isolate limiter each time to verify durable Postgres RPC enforces across isolates!
    for (let attempt = 1; attempt <= 4; attempt += 1) {
      const res = await executeSharedTripAction({
        action: 'update',
        shareToken: token,
        body: { passcode: 'bad-pin', updates: { name: 'Attempt' } },
        callerUserId: null,
        rateKey: `${token}:203.0.113.5`,
        supabase,
        memoryLimiter: createInMemoryRateLimiter(),
      })
      expect(res.status).toBe(403)
      expect(res.body.code).toBe('PASSCODE_INVALID')
    }

    const fifthRes = await executeSharedTripAction({
      action: 'update',
      shareToken: token,
      body: { passcode: 'bad-pin', updates: { name: 'Attempt 5' } },
      callerUserId: null,
      rateKey: `${token}:203.0.113.5`,
      supabase,
      memoryLimiter: createInMemoryRateLimiter(),
    })
    expect(fifthRes.status).toBe(429)
    expect(fifthRes.body.code).toBe('RATE_LIMITED')

    // Subsequent attempt from another fresh isolate stays blocked (429)
    const blockedRes = await executeSharedTripAction({
      action: 'update',
      shareToken: token,
      body: { passcode: 'trip-secret', updates: { name: 'Bypass' } },
      callerUserId: null,
      rateKey: `${token}:203.0.113.5`,
      supabase,
      memoryLimiter: createInMemoryRateLimiter(),
    })
    expect(blockedRes.status).toBe(429)

    // Another IP/key within attempt budget succeeds with valid passcode AND clears prior failure counter
    const otherRateKey = `${token}:203.0.113.99`
    const isolateLimiter = createInMemoryRateLimiter()
    await executeSharedTripAction({
      action: 'update',
      shareToken: token,
      body: { passcode: 'bad-pin', updates: { name: 'Wrong 1' } },
      callerUserId: null,
      rateKey: otherRateKey,
      supabase,
      memoryLimiter: isolateLimiter,
    })

    const validRes = await executeSharedTripAction({
      action: 'update',
      shareToken: token,
      body: { passcode: 'trip-secret', updates: { name: 'Coorg Updated' } },
      callerUserId: null,
      rateKey: otherRateKey,
      supabase,
      memoryLimiter: isolateLimiter,
    })
    expect(validRes.status).toBe(200)
    expect(validRes.body.group.name).toBe('Coorg Updated')
    expect(isolateLimiter.map.has(otherRateKey)).toBe(false)
  })

  it('enforces owner-only token rotation and immediately invalidates old token for fetch & update', async () => {
    const initialToken = generateRotatedToken()
    expect(STRICT_SHARE_TOKEN_PATTERN.test(initialToken)).toBe(true)

    const { supabase } = createFakeTripBackend({
      id: 'grp-rot',
      owner_id: 'owner-user',
      share_token: initialToken,
      name: 'Ladakh Bike Trip',
      description: '',
      icon: '🏔️',
      budget: 50000,
      members: [],
      expenses: [],
      edit_passcode_hash: null,
      created_at: '2026-12-01T00:00:00Z',
      updated_at: '2026-12-01T00:00:00Z',
    })
    const limiter = createInMemoryRateLimiter()

    // Non-owner cannot rotate
    const unauthRotate = await executeSharedTripAction({
      action: 'rotate_token',
      shareToken: initialToken,
      body: {},
      callerUserId: null,
      rateKey: `${initialToken}:unknown`,
      supabase,
      memoryLimiter: limiter,
    })
    expect(unauthRotate.status).toBe(401)

    const nonOwnerRotate = await executeSharedTripAction({
      action: 'rotate_token',
      shareToken: initialToken,
      body: {},
      callerUserId: 'intruder-user',
      rateKey: `${initialToken}:unknown`,
      supabase,
      memoryLimiter: limiter,
    })
    expect(nonOwnerRotate.status).toBe(403)

    // Authenticated owner rotates token cleanly
    const ownerRotate = await executeSharedTripAction({
      action: 'rotate_token',
      shareToken: initialToken,
      body: {},
      callerUserId: 'owner-user',
      rateKey: `${initialToken}:unknown`,
      supabase,
      memoryLimiter: limiter,
    })
    expect(ownerRotate.status).toBe(200)
    const rotatedToken = ownerRotate.body.group.share_token
    expect(STRICT_SHARE_TOKEN_PATTERN.test(rotatedToken)).toBe(true)
    expect(rotatedToken).not.toBe(initialToken)

    // Old token cannot fetch or update
    const oldGet = await executeSharedTripAction({
      action: 'get',
      shareToken: initialToken,
      body: {},
      callerUserId: 'owner-user',
      rateKey: `${initialToken}:unknown`,
      supabase,
      memoryLimiter: limiter,
    })
    expect(oldGet.status).toBe(404)

    const oldUpdate = await executeSharedTripAction({
      action: 'update',
      shareToken: initialToken,
      body: { updates: { name: 'Hacked' } },
      callerUserId: 'owner-user',
      rateKey: `${initialToken}:unknown`,
      supabase,
      memoryLimiter: limiter,
    })
    expect(oldUpdate.status).toBe(404)

    // New token can fetch
    const newGet = await executeSharedTripAction({
      action: 'get',
      shareToken: rotatedToken,
      body: {},
      callerUserId: null,
      rateKey: `${rotatedToken}:unknown`,
      supabase,
      memoryLimiter: limiter,
    })
    expect(newGet.status).toBe(200)
    expect(newGet.body.group.name).toBe('Ladakh Bike Trip')
    expect(newGet.body.group.edit_passcode_hash).toBeUndefined()
  })

  it('rotateSharedTripToken invokes shared-trip Edge Function and migrates local cache/passcode', async () => {
    const oldToken = `trip_${'d'.repeat(48)}`
    const newToken = `trip_${'e'.repeat(48)}`
    saveSharedTripCache(oldToken, { id: 'g1', share_token: oldToken, name: 'Spiti' })
    saveSessionTripPasscode(oldToken, '4321')

    mockInvoke.mockResolvedValueOnce({
      data: {
        group: {
          id: 'g1',
          share_token: newToken,
          name: 'Spiti',
          description: '',
          icon: '🏕️',
          budget: 12000,
          members: [],
          expenses: [],
          requiresPasscode: true,
        },
      },
      error: null,
    })

    const rotated = await rotateSharedTripToken(oldToken)
    expect(mockInvoke).toHaveBeenCalledWith('shared-trip', {
      body: { action: 'rotate_token', shareToken: oldToken },
    })
    expect(rotated.share_token).toBe(newToken)
    expect(rotated.shareUrl).toContain(`/shared-trip/${newToken}`)
    expect(loadSharedTripCache(oldToken)).toBeNull()
    expect(loadSharedTripCache(newToken)?.share_token).toBe(newToken)
    expect(getSessionTripPasscode(oldToken)).toBe('')
    expect(getSessionTripPasscode(newToken)).toBe('4321')

    mockInvoke.mockResolvedValueOnce({
      data: { error: 'Only the trip owner can rotate the share link.' },
      error: null,
    })
    await expect(rotateSharedTripToken(newToken)).rejects.toThrow('Only the trip owner can rotate')
  })
})
