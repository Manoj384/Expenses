export const STRICT_SHARE_TOKEN_PATTERN = /^trip_[a-f0-9]{48}$/
export const LEGACY_SHARE_TOKEN_PATTERN = /^trip_(?:[a-f0-9]{48}|[a-z0-9]{9})$/

const MAX_NAME_LENGTH = 160
const MAX_DESCRIPTION_LENGTH = 20_000
const MAX_MEMBERS = 100
const MAX_EXPENSES = 5_000

export const PBKDF2_ITERATIONS = 210_000
export const MAX_FAILED_ATTEMPTS = 5
export const FAILURE_WINDOW_MS = 10 * 60 * 1000
export const FAILURE_WINDOW_SECONDS = Math.round(FAILURE_WINDOW_MS / 1000)

export const GROUP_SELECT_COLUMNS =
  'id, owner_id, share_token, name, description, icon, budget, members, expenses, edit_passcode_hash, created_at, updated_at'

export interface RateLimitEntry {
  count: number
  resetAt: number
}

export interface RateLimitStatus {
  limited: boolean
  retryAfterSec: number
}

export interface MemoryRateLimiter {
  checkRateLimit: (key: string, now?: number) => RateLimitStatus
  recordFailedAttempt: (key: string, now?: number) => RateLimitStatus
  clearFailedAttempts: (key: string) => void
  map: Map<string, RateLimitEntry>
}

export interface SharedTripSupabaseLike {
  from: (table: string) => any
  rpc?: (fn: string, params?: Record<string, unknown>) => Promise<{ data: any; error: any }>
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

export function validateToken(value: unknown): value is string {
  return typeof value === 'string' && LEGACY_SHARE_TOKEN_PATTERN.test(value)
}

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

export function hexToBytes(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2)
  for (let i = 0; i < hex.length; i += 2) {
    bytes[i / 2] = parseInt(hex.slice(i, i + 2), 16)
  }
  return bytes
}

export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  }
  return diff === 0
}

/**
 * Derives a slow salted PBKDF2-HMAC-SHA256 passcode hash (210,000 iterations).
 * Stored format: `pbkdf2_v1$<saltHex>$<hashHex>`
 */
export async function hashPasscodePbkdf2(passcode: string, existingSaltHex?: string): Promise<string> {
  const enc = new TextEncoder()
  const saltBytes = existingSaltHex
    ? hexToBytes(existingSaltHex)
    : crypto.getRandomValues(new Uint8Array(16))

  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(passcode.trim()),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  )

  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes as unknown as BufferSource,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  )

  return `pbkdf2_v1$${bytesToHex(saltBytes)}$${bytesToHex(new Uint8Array(bits))}`
}

/**
 * Verifies a collaborator passcode against either a `pbkdf2_v1$<salt>$<hash>` record
 * or a legacy deterministic SHA-256 digest. Returns false safely on malformed strings.
 */
export async function verifyPasscode(passcode: string, shareToken: string, storedHash: string): Promise<boolean> {
  if (typeof passcode !== 'string' || typeof storedHash !== 'string' || !storedHash) {
    return false
  }
  const trimmedPass = passcode.trim()
  if (!trimmedPass) return false

  if (storedHash.startsWith('pbkdf2_v1$')) {
    const parts = storedHash.split('$')
    if (parts.length !== 3) return false
    const [, saltHex, hashHex] = parts
    if (!saltHex || !hashHex || saltHex.length % 2 !== 0 || hashHex.length % 2 !== 0) return false
    if (!/^[a-f0-9]+$/i.test(saltHex) || !/^[a-f0-9]+$/i.test(hashHex)) return false
    const candidate = await hashPasscodePbkdf2(trimmedPass, saltHex)
    return constantTimeEqual(candidate, storedHash)
  }

  // Legacy deterministic SHA-256 fallback verification (for pre-upgrade records)
  if (!/^[a-f0-9]{64}$/i.test(storedHash)) return false
  const enc = new TextEncoder()
  const digest = await crypto.subtle.digest('SHA-256', enc.encode(`trip_pin:${shareToken}:${trimmedPass}`))
  return constantTimeEqual(bytesToHex(new Uint8Array(digest)), storedHash)
}

export function getRateLimitKey(request: Request, shareToken: string): string {
  const forwardedFor = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
  return `${shareToken}:${forwardedFor}`
}

export function createInMemoryRateLimiter(
  maxAttempts = MAX_FAILED_ATTEMPTS,
  windowMs = FAILURE_WINDOW_MS
): MemoryRateLimiter {
  const map = new Map<string, RateLimitEntry>()

  function checkRateLimit(key: string, now = Date.now()): RateLimitStatus {
    const record = map.get(key)
    if (!record) return { limited: false, retryAfterSec: 0 }
    if (now > record.resetAt) {
      map.delete(key)
      return { limited: false, retryAfterSec: 0 }
    }
    if (record.count >= maxAttempts) {
      return { limited: true, retryAfterSec: Math.max(1, Math.ceil((record.resetAt - now) / 1000)) }
    }
    return { limited: false, retryAfterSec: 0 }
  }

  function recordFailedAttempt(key: string, now = Date.now()): RateLimitStatus {
    const existing = map.get(key)
    if (!existing || now > existing.resetAt) {
      map.set(key, { count: 1, resetAt: now + windowMs })
    } else {
      existing.count += 1
    }
    return checkRateLimit(key, now)
  }

  function clearFailedAttempts(key: string) {
    map.delete(key)
  }

  return { checkRateLimit, recordFailedAttempt, clearFailedAttempts, map }
}

export async function checkDurableRateLimit(
  supabase: SharedTripSupabaseLike,
  rateKey: string,
  memoryLimiter: MemoryRateLimiter
): Promise<RateLimitStatus> {
  const mem = memoryLimiter.checkRateLimit(rateKey)
  if (mem.limited) return mem

  if (typeof supabase?.rpc === 'function') {
    try {
      const { data, error } = await supabase.rpc('check_and_record_trip_auth_attempt', {
        p_rate_key: rateKey,
        p_mode: 'check',
        p_max_attempts: MAX_FAILED_ATTEMPTS,
        p_window_seconds: FAILURE_WINDOW_SECONDS,
      })
      if (!error && data && typeof data.limited === 'boolean') {
        return {
          limited: Boolean(data.limited),
          retryAfterSec: Number(data.retryAfterSec) || 0,
        }
      }
    } catch {
      // Fallback gracefully to in-memory isolate limiter if RPC is unavailable
    }
  }
  return mem
}

export async function recordDurableFailedAttempt(
  supabase: SharedTripSupabaseLike,
  rateKey: string,
  memoryLimiter: MemoryRateLimiter
): Promise<RateLimitStatus> {
  const mem = memoryLimiter.recordFailedAttempt(rateKey)

  if (typeof supabase?.rpc === 'function') {
    try {
      const { data, error } = await supabase.rpc('check_and_record_trip_auth_attempt', {
        p_rate_key: rateKey,
        p_mode: 'fail',
        p_max_attempts: MAX_FAILED_ATTEMPTS,
        p_window_seconds: FAILURE_WINDOW_SECONDS,
      })
      if (!error && data && typeof data.limited === 'boolean') {
        return {
          limited: Boolean(data.limited),
          retryAfterSec: Number(data.retryAfterSec) || mem.retryAfterSec,
        }
      }
    } catch {
      // In-memory record already applied above
    }
  }
  return mem
}

export async function clearDurableRateLimit(
  supabase: SharedTripSupabaseLike,
  rateKey: string,
  memoryLimiter: MemoryRateLimiter
): Promise<void> {
  memoryLimiter.clearFailedAttempts(rateKey)
  if (typeof supabase?.rpc === 'function') {
    try {
      await supabase.rpc('check_and_record_trip_auth_attempt', {
        p_rate_key: rateKey,
        p_mode: 'reset',
        p_max_attempts: MAX_FAILED_ATTEMPTS,
        p_window_seconds: FAILURE_WINDOW_SECONDS,
      })
    } catch {
      // Ignore transient reset RPC failure
    }
  }
}

export function generateRotatedToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(24))
  return `trip_${bytesToHex(bytes)}`
}

export function validateUpdates(value: unknown) {
  if (!isRecord(value)) return null
  const updates: Record<string, unknown> = {}
  if (value.name !== undefined) {
    if (typeof value.name !== 'string' || !value.name.trim() || value.name.length > MAX_NAME_LENGTH) return null
    updates.name = value.name.trim()
  }
  if (value.icon !== undefined) {
    if (typeof value.icon !== 'string' || value.icon.length > 16) return null
    updates.icon = value.icon
  }
  if (value.budget !== undefined) {
    const budget = Number(value.budget)
    if (!Number.isFinite(budget) || budget < 0 || budget > 100_000_000) return null
    updates.budget = budget
  }
  if (value.description !== undefined) {
    if (typeof value.description !== 'string' || value.description.length > MAX_DESCRIPTION_LENGTH) return null
    updates.description = value.description
  }
  if (value.members !== undefined) {
    if (!Array.isArray(value.members) || value.members.length > MAX_MEMBERS) return null
    updates.members = value.members
  }
  if (value.expenses !== undefined) {
    if (!Array.isArray(value.expenses) || value.expenses.length > MAX_EXPENSES) return null
    updates.expenses = value.expenses
  }
  return Object.keys(updates).length > 0 ? updates : null
}

export function sanitizeGroupResponse(row: Record<string, unknown>) {
  const { edit_passcode_hash: passcodeHash, ...safeFields } = row
  return {
    ...safeFields,
    requiresPasscode: Boolean(passcodeHash),
  }
}

export interface ActionResult {
  status: number
  body: Record<string, unknown>
}

export async function executeSharedTripAction(params: {
  action: unknown
  shareToken: unknown
  body: Record<string, unknown>
  callerUserId: string | null
  rateKey: string
  supabase: SharedTripSupabaseLike
  memoryLimiter: MemoryRateLimiter
}): Promise<ActionResult> {
  const { action, shareToken, body, callerUserId, rateKey, supabase, memoryLimiter } = params

  if (!validateToken(shareToken)) {
    return { status: 400, body: { error: 'Invalid shared trip token.' } }
  }

  if (action === 'get') {
    const { data, error } = await supabase
      .from('shared_splitwise_groups')
      .select(GROUP_SELECT_COLUMNS)
      .eq('share_token', shareToken)
      .maybeSingle()
    if (error) throw error
    if (!data) return { status: 404, body: { error: 'Shared trip not found or link has expired.' } }
    return { status: 200, body: { group: sanitizeGroupResponse(data) } }
  }

  if (action === 'set_passcode') {
    if (!callerUserId) {
      return { status: 401, body: { error: 'Sign in as the trip owner to set a collaborator passcode.' } }
    }
    const cleanPass = typeof body.passcode === 'string' ? body.passcode.trim() : ''
    if (cleanPass && (cleanPass.length < 4 || cleanPass.length > 32)) {
      return { status: 400, body: { error: 'Passcode must be between 4 and 32 characters.' } }
    }
    const passcodeHash = cleanPass ? await hashPasscodePbkdf2(cleanPass) : null
    const { data, error } = await supabase
      .from('shared_splitwise_groups')
      .update({ edit_passcode_hash: passcodeHash, updated_at: new Date().toISOString() })
      .eq('share_token', shareToken)
      .eq('owner_id', callerUserId)
      .select(GROUP_SELECT_COLUMNS)
      .maybeSingle()
    if (error) throw error
    if (!data) return { status: 403, body: { error: 'Only the trip owner can configure edit passcodes.' } }
    return { status: 200, body: { group: sanitizeGroupResponse(data) } }
  }

  if (action === 'rotate_token') {
    if (!callerUserId) {
      return { status: 401, body: { error: 'Sign in as the trip owner to rotate the share link.' } }
    }
    const rotatedToken = generateRotatedToken()
    const { data, error } = await supabase
      .from('shared_splitwise_groups')
      .update({ share_token: rotatedToken, updated_at: new Date().toISOString() })
      .eq('share_token', shareToken)
      .eq('owner_id', callerUserId)
      .select(GROUP_SELECT_COLUMNS)
      .maybeSingle()
    if (error) throw error
    if (!data) return { status: 403, body: { error: 'Only the trip owner can rotate the share link.' } }
    return { status: 200, body: { group: sanitizeGroupResponse(data) } }
  }

  if (action === 'update') {
    const rateStatus = await checkDurableRateLimit(supabase, rateKey, memoryLimiter)
    if (rateStatus.limited) {
      return {
        status: 429,
        body: {
          error: `Too many invalid passcode attempts. Try again in ${rateStatus.retryAfterSec} seconds.`,
          code: 'RATE_LIMITED',
          retryAfterSec: rateStatus.retryAfterSec,
        },
      }
    }

    const { data: currentGroup, error: fetchError } = await supabase
      .from('shared_splitwise_groups')
      .select('id, owner_id, share_token, edit_passcode_hash')
      .eq('share_token', shareToken)
      .maybeSingle()

    if (fetchError) throw fetchError
    if (!currentGroup) return { status: 404, body: { error: 'Shared trip not found or link has expired.' } }

    const isOwner = Boolean(callerUserId && currentGroup.owner_id === callerUserId)
    if (!STRICT_SHARE_TOKEN_PATTERN.test(shareToken) && !isOwner) {
      return {
        status: 403,
        body: { error: 'Legacy trip links are read-only; ask the owner to rotate or sign in.' },
      }
    }

    if (currentGroup.edit_passcode_hash && !isOwner) {
      const cleanPass = typeof body.passcode === 'string' ? body.passcode.trim() : ''
      if (!cleanPass) {
        return {
          status: 401,
          body: { error: 'Collaborator edit passcode is required.', code: 'PASSCODE_REQUIRED' },
        }
      }
      const validPass = await verifyPasscode(cleanPass, shareToken, String(currentGroup.edit_passcode_hash))
      if (!validPass) {
        const nextRate = await recordDurableFailedAttempt(supabase, rateKey, memoryLimiter)
        if (nextRate.limited) {
          return {
            status: 429,
            body: {
              error: `Invalid collaborator edit passcode. Too many attempts; try again in ${nextRate.retryAfterSec} seconds.`,
              code: 'RATE_LIMITED',
              retryAfterSec: nextRate.retryAfterSec,
            },
          }
        }
        return {
          status: 403,
          body: { error: 'Invalid collaborator edit passcode.', code: 'PASSCODE_INVALID' },
        }
      }
      await clearDurableRateLimit(supabase, rateKey, memoryLimiter)
    } else if (!currentGroup.edit_passcode_hash && !isOwner) {
      return {
        status: 403,
        body: {
          error: 'Trip owner must enable a collaborator passcode before external edits are allowed.',
          code: 'PASSCODE_NOT_SET',
        },
      }
    }

    const updates = validateUpdates(body.updates)
    if (!updates) return { status: 400, body: { error: 'Invalid shared trip update.' } }

    const { data, error } = await supabase
      .from('shared_splitwise_groups')
      .update({ ...updates, updated_at: new Date().toISOString() })
      .eq('share_token', shareToken)
      .select(GROUP_SELECT_COLUMNS)
      .maybeSingle()
    if (error) throw error
    if (!data) return { status: 404, body: { error: 'Shared trip not found or link has expired.' } }
    return { status: 200, body: { group: sanitizeGroupResponse(data) } }
  }

  return { status: 400, body: { error: 'Unsupported action.' } }
}
