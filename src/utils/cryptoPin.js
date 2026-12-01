/**
 * Enterprise-Grade PBKDF2 Salted PIN Hashing & Lockout Engine (Web Crypto API)
 * Uses PBKDF2 with SHA-256 and 100,000 iterations to protect App Lock and Admin PINs.
 */

const PIN_HASH_KEY = 'ft_admin_pin_hash'
const LEGACY_PIN_KEY = 'ft_admin_pin'
const LOCKOUT_STATE_KEY = 'ft_pin_lockout_state'
const ITERATIONS = 100000
const MAX_FAILED_ATTEMPTS = 5
const BASE_LOCKOUT_SECONDS = 30

function getSubtleCrypto() {
  const cryptoObj = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined
  if (!cryptoObj || !cryptoObj.subtle || typeof cryptoObj.getRandomValues !== 'function') {
    return null
  }
  return cryptoObj
}

function bufToHex(buffer) {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

function hexToBuf(hex) {
  const bytes = new Uint8Array(hex.length / 2)
  for (let i = 0; i < hex.length; i += 2) {
    bytes[i / 2] = parseInt(hex.substr(i, 2), 16)
  }
  return bytes.buffer
}

/**
 * Constant-time string comparison to prevent timing side-channels.
 */
export function constantTimeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false
  const len = Math.max(a.length, b.length)
  let diff = a.length ^ b.length
  for (let i = 0; i < len; i++) {
    const codeA = i < a.length ? a.charCodeAt(i) : 0
    const codeB = i < b.length ? b.charCodeAt(i) : 0
    diff |= codeA ^ codeB
  }
  return diff === 0
}

/**
 * Derives a PBKDF2 SHA-256 hash from a PIN and salt using Web Crypto API.
 * Fails closed if crypto.subtle is unavailable.
 */
export async function hashPinPbkdf2(pin, saltHex = null) {
  const cryptoObj = getSubtleCrypto()
  if (!cryptoObj) {
    throw new Error('Web Crypto API (crypto.subtle) is unavailable. PIN protection cannot operate insecurely.')
  }

  let saltBytes
  if (saltHex) {
    saltBytes = new Uint8Array(hexToBuf(saltHex))
  } else {
    saltBytes = new Uint8Array(16)
    cryptoObj.getRandomValues(saltBytes)
    saltHex = bufToHex(saltBytes.buffer)
  }

  const enc = new TextEncoder()
  const pinKey = await cryptoObj.subtle.importKey(
    'raw',
    enc.encode(String(pin)),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  )

  const derivedBits = await cryptoObj.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations: ITERATIONS,
      hash: 'SHA-256',
    },
    pinKey,
    256
  )

  return {
    salt: saltHex,
    hash: bufToHex(derivedBits),
    iterations: ITERATIONS,
  }
}

/**
 * Asynchronously verifies a PIN against a stored PBKDF2 hash record using constant-time equality.
 */
export async function verifyPinWithHash(inputPin, hashRecord) {
  if (!hashRecord || !hashRecord.salt || !hashRecord.hash || typeof inputPin !== 'string') {
    return false
  }
  const computed = await hashPinPbkdf2(inputPin, hashRecord.salt)
  return constantTimeEqual(computed.hash, hashRecord.hash)
}

/**
 * Retrieves the stored PBKDF2 hash record.
 */
export function getStoredPinHashRecord() {
  try {
    const raw = localStorage.getItem(PIN_HASH_KEY)
    if (raw) return JSON.parse(raw)
  } catch {}
  return null
}

/**
 * Stores salted PBKDF2 hash to localStorage (never writes plaintext PIN).
 */
export async function setStoredPinPbkdf2(newPin) {
  const record = await hashPinPbkdf2(newPin)
  try {
    localStorage.setItem(PIN_HASH_KEY, JSON.stringify(record))
    localStorage.removeItem(LEGACY_PIN_KEY)
  } catch {}
  return record
}

/**
 * One-time migration: if legacy plaintext ft_admin_pin exists and no PBKDF2 hash exists,
 * hashes it into ft_admin_pin_hash and removes the plaintext key.
 */
export async function migrateLegacyPin() {
  try {
    if (typeof localStorage === 'undefined') return Boolean(getStoredPinHashRecord())
    const legacyPlainPin = localStorage.getItem(LEGACY_PIN_KEY)
    const existingHash = getStoredPinHashRecord()
    if (legacyPlainPin && !existingHash) {
      await setStoredPinPbkdf2(legacyPlainPin)
      return true
    }
    if (legacyPlainPin) {
      localStorage.removeItem(LEGACY_PIN_KEY)
    }
    return Boolean(existingHash)
  } catch {
    return Boolean(getStoredPinHashRecord())
  }
}

function readLockoutState() {
  try {
    const raw = localStorage.getItem(LOCKOUT_STATE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      return {
        failedAttempts: Number(parsed?.failedAttempts || 0),
        lockoutCount: Number(parsed?.lockoutCount || 0),
        lockedUntil: Number(parsed?.lockedUntil || 0),
      }
    }
  } catch {}
  return { failedAttempts: 0, lockoutCount: 0, lockedUntil: 0 }
}

function writeLockoutState(state) {
  try {
    localStorage.setItem(LOCKOUT_STATE_KEY, JSON.stringify(state))
  } catch {}
}

export function getPinLockoutStatus(now = Date.now()) {
  const state = readLockoutState()
  const remainingMs = Math.max(0, state.lockedUntil - now)
  const remainingSeconds = Math.ceil(remainingMs / 1000)
  return {
    isLocked: remainingSeconds > 0,
    remainingSeconds,
    failedAttempts: state.failedAttempts,
    lockoutCount: state.lockoutCount,
  }
}

export function recordPinFailure(now = Date.now()) {
  const state = readLockoutState()
  const failedAttempts = state.failedAttempts + 1
  let lockoutCount = state.lockoutCount
  let lockedUntil = state.lockedUntil

  if (failedAttempts >= MAX_FAILED_ATTEMPTS) {
    lockoutCount += 1
    const durationSeconds = BASE_LOCKOUT_SECONDS * Math.pow(2, lockoutCount - 1)
    lockedUntil = now + durationSeconds * 1000
  }

  const nextState = { failedAttempts, lockoutCount, lockedUntil }
  writeLockoutState(nextState)
  return getPinLockoutStatus(now)
}

export function resetPinLockout() {
  try {
    localStorage.removeItem(LOCKOUT_STATE_KEY)
  } catch {}
}
