import { logger } from './logger.js'
/**
 * True Offline-First IndexedDB Mutation Queue Engine
 * Buffers offline transactions, budgets, goals, and mutations,
 * then auto-drains and synchronizes them to Supabase when network connectivity restores.
 */

const DB_NAME = 'FinanceTrackerOfflineDB'
const DB_VERSION = 1
const STORE_NAME = 'pending_mutations'

// In-memory fallback for environments without IndexedDB (e.g. Node tests / SSR)
const memoryStore = new Map()
const deviceKeyMemoryFallback = new Map()
const DEVICE_KEY_PREFIX = 'ft_offline_device_key_v1_'
let sessionOfflineAesKey = null

function bytesToB64(bytes) {
  let binary = ''
  for (let i = 0; i < bytes.byteLength; i += 1) binary += String.fromCharCode(bytes[i])
  return btoa(binary)
}

function b64ToBytes(b64) {
  const binary = atob(b64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  return bytes
}

function readStoredDeviceKeyB64(userId) {
  const storageKey = `${DEVICE_KEY_PREFIX}${userId}`
  try {
    if (typeof window !== 'undefined' && window.localStorage && typeof window.localStorage.getItem === 'function') {
      const existing = window.localStorage.getItem(storageKey)
      if (existing) return existing
    }
  } catch {
    // Fallback below
  }
  return deviceKeyMemoryFallback.get(userId) || null
}

function writeStoredDeviceKeyB64(userId, keyB64) {
  const storageKey = `${DEVICE_KEY_PREFIX}${userId}`
  deviceKeyMemoryFallback.set(userId, keyB64)
  try {
    if (typeof window !== 'undefined' && window.localStorage && typeof window.localStorage.setItem === 'function') {
      window.localStorage.setItem(storageKey, keyB64)
    }
  } catch {
    // Non-fatal; in-memory key remains valid for active session
  }
}

/**
 * Automatically enables session-scoped AES-GCM-256 encryption using a stable random per-user device key
 * (unaffected by Supabase token rotation and wiped automatically on logout via `ft_*` storage cleanup).
 */
export async function enableOfflineQueueEncryptionForUser(userId) {
  if (!userId || !globalThis?.crypto?.subtle) return false
  let keyB64 = readStoredDeviceKeyB64(userId)
  if (!keyB64) {
    const rawKeyBytes = globalThis.crypto.getRandomValues(new Uint8Array(32))
    keyB64 = bytesToB64(rawKeyBytes)
    writeStoredDeviceKeyB64(userId, keyB64)
  }
  const keyBytes = b64ToBytes(keyB64)
  sessionOfflineAesKey = await globalThis.crypto.subtle.importKey(
    'raw',
    keyBytes,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  )
  return true
}

/**
 * Enables AES-GCM-256 encryption derived from an explicit caller-supplied passphrase/PIN.
 */
export async function enableOfflineQueueEncryption(secret) {
  if (!secret || !globalThis?.crypto?.subtle) return false
  const enc = new TextEncoder()
  const keyMaterial = await globalThis.crypto.subtle.importKey(
    'raw',
    enc.encode(String(secret)),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  )
  sessionOfflineAesKey = await globalThis.crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: enc.encode('ft-offline-queue-v1'),
      iterations: 100000,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  )
  return true
}

/**
 * Clears in-memory AES key material. Pass `{ forgetDeviceKeyForUser }` or call
 * `clearSensitiveLocalCaches()` on logout to also wipe persisted per-device key material.
 */
export function clearOfflineQueueEncryptionKey(options = {}) {
  sessionOfflineAesKey = null
  if (options?.clearFallbackMap) {
    deviceKeyMemoryFallback.clear()
  }
}

async function encryptQueuedSensitiveFields(payload, baseSnapshot) {
  if (!sessionOfflineAesKey || !globalThis?.crypto?.subtle) return null
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12))
  const enc = new TextEncoder()
  const cipherBuffer = await globalThis.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    sessionOfflineAesKey,
    enc.encode(JSON.stringify({ payload, baseSnapshot }))
  )
  return {
    iv: bytesToB64(iv),
    ciphertext: bytesToB64(new Uint8Array(cipherBuffer)),
  }
}

async function decryptQueuedSensitiveFields(item) {
  if (!item?.encrypted || !item?.encryptedEnvelope) return item
  if (!sessionOfflineAesKey || !globalThis?.crypto?.subtle) {
    return {
      ...item,
      payload: null,
      baseSnapshot: null,
      decryptionFailed: true,
    }
  }
  try {
    const iv = b64ToBytes(item.encryptedEnvelope.iv)
    const cipherBytes = b64ToBytes(item.encryptedEnvelope.ciphertext)
    const plainBuffer = await globalThis.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      sessionOfflineAesKey,
      cipherBytes
    )
    const decoded = JSON.parse(new TextDecoder().decode(plainBuffer))
    return {
      ...item,
      payload: decoded.payload || {},
      baseSnapshot: decoded.baseSnapshot || null,
      decryptionFailed: false,
    }
  } catch (err) {
    logger.warn('[OfflineQueue] Failed to decrypt offline payload:', err)
    return {
      ...item,
      payload: null,
      baseSnapshot: null,
      decryptionFailed: true,
    }
  }
}

function isIndexedDBAvailable() {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined'
}

/**
 * Open or create the IndexedDB store
 */
export function openOfflineDB() {
  return new Promise((resolve, reject) => {
    if (!isIndexedDBAvailable()) {
      return resolve(null)
    }

    const request = window.indexedDB.open(DB_NAME, DB_VERSION)

    request.onupgradeneeded = (event) => {
      const db = event.target.result
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' })
        store.createIndex('timestamp', 'timestamp', { unique: false })
        store.createIndex('status', 'status', { unique: false })
      }
    }

    request.onsuccess = (event) => {
      resolve(event.target.result)
    }

    request.onerror = (event) => {
      logger.warn('[OfflineQueue] IndexedDB open error:', event.target.error)
      resolve(null)
    }
  })
}

/**
 * Enqueue a mutation for offline sync
 */
const CONFLICT_LOG_KEY = 'ft_offline_conflict_log_v1'
const IMMUTABLE_SYNC_FIELDS = new Set(['id', 'uuid', 'user_id', 'created_at', 'updated_at'])

function areFieldValuesEqual(a, b) {
  const normA = a === undefined ? null : a
  const normB = b === undefined ? null : b
  if (normA === normB) return true
  if (typeof normA === 'number' && typeof normB === 'number' && Number.isNaN(normA) && Number.isNaN(normB)) {
    return true
  }
  if (typeof normA === 'object' || typeof normB === 'object') {
    try {
      return JSON.stringify(normA) === JSON.stringify(normB)
    } catch {
      return false
    }
  }
  return false
}

let conflictMemoryLog = []

function getBrowserStorage() {
  try {
    if (typeof window !== 'undefined' && window.localStorage && typeof window.localStorage.getItem === 'function') {
      return window.localStorage
    }
  } catch {
    // Ignore storage access errors
  }
  return null
}

export function getOfflineConflictLogs() {
  const storage = getBrowserStorage()
  if (!storage) return [...conflictMemoryLog]
  try {
    const raw = storage.getItem(CONFLICT_LOG_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed : [...conflictMemoryLog]
  } catch {
    return [...conflictMemoryLog]
  }
}

export function clearOfflineConflictLogs() {
  conflictMemoryLog = []
  const storage = getBrowserStorage()
  if (!storage) return
  try {
    storage.removeItem(CONFLICT_LOG_KEY)
  } catch {
    // Ignore storage failures
  }
}

function recordOfflineConflict(entry) {
  const stamped = { ...entry, resolvedAt: new Date().toISOString() }
  const existing = getOfflineConflictLogs()
  const next = [stamped, ...existing].slice(0, 50)
  conflictMemoryLog = next
  const storage = getBrowserStorage()
  if (!storage) return
  try {
    storage.setItem(CONFLICT_LOG_KEY, JSON.stringify(next))
  } catch {
    // Ignore storage failures
  }
}

/**
 * Deterministic 3-way field-level merge for offline updates.
 * - Preserves non-conflicting concurrent cloud edits (`remoteRow` changed, `localPayload` untouched).
 * - Applies non-conflicting local edits (`localPayload` changed, `remoteRow` untouched).
 * - Logs same-field collisions while deterministically preferring the explicit user edit (`local`).
 */
export function mergeRecordFields(baseSnapshot, localPayload = {}, remoteRow = null) {
  const safeLocal = localPayload || {}
  if (!remoteRow) {
    return {
      mergedPayload: { ...safeLocal },
      conflicts: [],
      hasConflicts: false,
    }
  }

  const keys = new Set([...Object.keys(safeLocal), ...Object.keys(remoteRow)])
  const merged = { ...remoteRow }
  const conflicts = []

  for (const key of keys) {
    if (IMMUTABLE_SYNC_FIELDS.has(key)) continue
    if (!Object.prototype.hasOwnProperty.call(safeLocal, key)) continue

    const localVal = safeLocal[key]
    const remoteVal = remoteRow[key]
    const baseVal = baseSnapshot ? baseSnapshot[key] : undefined

    const localChanged = baseSnapshot ? !areFieldValuesEqual(localVal, baseVal) : true
    const remoteChanged = baseSnapshot ? !areFieldValuesEqual(remoteVal, baseVal) : false

    if (localChanged && !remoteChanged) {
      merged[key] = localVal
    } else if (!localChanged && remoteChanged) {
      merged[key] = remoteVal
    } else if (localChanged && remoteChanged) {
      merged[key] = localVal
      if (!areFieldValuesEqual(localVal, remoteVal)) {
        conflicts.push({
          field: key,
          base: baseVal ?? null,
          local: localVal ?? null,
          remote: remoteVal ?? null,
          chosen: 'local',
        })
      }
    } else {
      merged[key] = Object.prototype.hasOwnProperty.call(remoteRow, key) ? remoteVal : localVal
    }
  }

  const sanitizedMerged = {}
  for (const [k, v] of Object.entries(merged)) {
    if (!IMMUTABLE_SYNC_FIELDS.has(k)) {
      sanitizedMerged[k] = v
    }
  }

  return {
    mergedPayload: sanitizedMerged,
    conflicts,
    hasConflicts: conflicts.length > 0,
  }
}

export async function enqueueOfflineMutation(mutation) {
  const rawPayload = mutation.payload || {}
  const rawBase = mutation.baseSnapshot || null
  const encryptedEnvelope = await encryptQueuedSensitiveFields(rawPayload, rawBase)

  const item = {
    id: mutation.id || `mut_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    type: mutation.type || 'insert', // 'insert' | 'update' | 'delete'
    table: mutation.table || 'transactions',
    payload: encryptedEnvelope ? null : rawPayload,
    baseSnapshot: encryptedEnvelope ? null : rawBase,
    encrypted: Boolean(encryptedEnvelope),
    ...(encryptedEnvelope ? { encryptedEnvelope } : {}),
    timestamp: Date.now(),
    status: 'pending',
    retries: 0,
    clientMeta: mutation.clientMeta || {},
  }

  const db = await openOfflineDB()
  if (db) {
    await new Promise((resolve, reject) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite')
        const store = tx.objectStore(STORE_NAME)
        const req = store.put(item)
        req.onsuccess = () => resolve(true)
        req.onerror = () => reject(req.error)
      } catch (err) {
        reject(err)
      }
    }).catch(err => {
      logger.warn('[OfflineQueue] Failed to put into IndexedDB, falling back to memory:', err)
      memoryStore.set(item.id, item)
    })
  } else {
    memoryStore.set(item.id, item)
  }

  notifyQueueChange()
  return encryptedEnvelope ? { ...item, payload: rawPayload, baseSnapshot: rawBase } : item
}

/**
 * Retrieve all pending offline mutations (transparently decrypting encrypted envelopes)
 */
export async function getPendingOfflineMutations() {
  let rawItems = Array.from(memoryStore.values())
  const db = await openOfflineDB()
  if (db) {
    rawItems = await new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readonly')
        const store = tx.objectStore(STORE_NAME)
        const req = store.getAll()
        req.onsuccess = () => resolve(req.result || [])
        req.onerror = () => resolve(Array.from(memoryStore.values()))
      } catch {
        resolve(Array.from(memoryStore.values()))
      }
    })
  }
  return Promise.all(rawItems.map(decryptQueuedSensitiveFields))
}

/**
 * Get count of pending offline mutations
 */
export async function getPendingQueueCount() {
  const list = await getPendingOfflineMutations()
  return list.filter((i) => i.status !== 'locked_unrecoverable' && !i.decryptionFailed).length
}

export async function getLockedOfflineMutations() {
  const list = await getPendingOfflineMutations()
  return list.filter((i) => i.status === 'locked_unrecoverable' || i.decryptionFailed)
}

async function markOfflineMutationLocked(id) {
  const db = await openOfflineDB()
  if (db) {
    await new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite')
        const store = tx.objectStore(STORE_NAME)
        const getReq = store.get(id)
        getReq.onsuccess = () => {
          const existing = getReq.result
          if (!existing) return resolve(false)
          const putReq = store.put({ ...existing, status: 'locked_unrecoverable' })
          putReq.onsuccess = () => resolve(true)
          putReq.onerror = () => resolve(false)
        }
        getReq.onerror = () => resolve(false)
      } catch {
        resolve(false)
      }
    })
  }
  const mem = memoryStore.get(id)
  if (mem) {
    memoryStore.set(id, { ...mem, status: 'locked_unrecoverable' })
  }
}

export async function discardLockedOfflineMutation(id) {
  return removeOfflineMutation(id)
}

/**
 * Remove a mutation from the queue after successful sync
 */
export async function removeOfflineMutation(id) {
  const db = await openOfflineDB()
  if (db) {
    await new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite')
        const store = tx.objectStore(STORE_NAME)
        const req = store.delete(id)
        req.onsuccess = () => resolve(true)
        req.onerror = () => resolve(false)
      } catch {
        resolve(false)
      }
    })
  }
  memoryStore.delete(id)
  notifyQueueChange()
}

/**
 * Clear the entire offline queue
 */
export async function clearOfflineQueue() {
  const db = await openOfflineDB()
  if (db) {
    await new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite')
        const store = tx.objectStore(STORE_NAME)
        const req = store.clear()
        req.onsuccess = () => resolve(true)
        req.onerror = () => resolve(false)
      } catch {
        resolve(false)
      }
    })
  }
  memoryStore.clear()
  notifyQueueChange()
}

/**
 * Drain and push all pending mutations to Supabase
 */
export async function drainOfflineQueue(supabaseClient) {
  if (!supabaseClient) return { syncedCount: 0, failedCount: 0, conflictCount: 0, lockedCount: 0, pending: 0 }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { syncedCount: 0, failedCount: 0, conflictCount: 0, lockedCount: 0, pending: await getPendingQueueCount() }
  }

  const items = await getPendingOfflineMutations()
  if (items.length === 0) return { syncedCount: 0, failedCount: 0, conflictCount: 0, lockedCount: 0, pending: 0 }

  let syncedCount = 0
  let failedCount = 0
  let conflictCount = 0
  let lockedCount = 0

  for (const item of items) {
    if (item.decryptionFailed || (item.encrypted && !item.payload) || item.status === 'locked_unrecoverable') {
      if (item.status !== 'locked_unrecoverable') {
        await markOfflineMutationLocked(item.id)
      }
      lockedCount++
      continue
    }

    try {
      const { table, type, payload, baseSnapshot } = item
      let res
      let skipMutation = false

      if (type === 'insert') {
        res = await supabaseClient.from(table).insert([payload])
      } else if (type === 'update') {
        const idCol = payload.id ? 'id' : 'uuid'
        const recordId = payload[idCol]
        let updateBody = payload

        // Attempt 3-way merge against current cloud row before patching
        try {
          const tableRef = supabaseClient.from(table)
          if (typeof tableRef?.select === 'function' && recordId) {
            let fetchQuery = tableRef.select('*').eq(idCol, recordId)
            if (payload.user_id && typeof fetchQuery?.eq === 'function') {
              fetchQuery = fetchQuery.eq('user_id', payload.user_id)
            }
            const remoteRes = typeof fetchQuery?.maybeSingle === 'function'
              ? await fetchQuery.maybeSingle()
              : await fetchQuery

            if (remoteRes && !remoteRes.error) {
              const remoteRow = Array.isArray(remoteRes.data) ? remoteRes.data[0] : remoteRes.data
              if (remoteRow === null) {
                // Record was deleted remotely while offline; skip update to avoid error loop
                recordOfflineConflict({
                  id: item.id,
                  table,
                  recordId,
                  strategy: 'remote-deleted-skipped',
                  conflictingFields: [],
                  resolutions: [],
                })
                await removeOfflineMutation(item.id)
                conflictCount++
                skipMutation = true
              } else if (remoteRow) {
                const mergeResult = mergeRecordFields(baseSnapshot, payload, remoteRow)
                updateBody = mergeResult.mergedPayload
                if (mergeResult.hasConflicts) {
                  conflictCount++
                  recordOfflineConflict({
                    id: item.id,
                    table,
                    recordId,
                    strategy: 'three-way-field-merge',
                    conflictingFields: mergeResult.conflicts.map((c) => c.field),
                    resolutions: mergeResult.conflicts,
                  })
                }
              }
            }
          }
        } catch {
          // If pre-fetch fails or mock does not implement select(), fall back to payload update
        }

        if (!skipMutation) {
          let updateQuery = supabaseClient.from(table).update(updateBody).eq(idCol, recordId)
          if (payload.user_id && typeof updateQuery?.eq === 'function') {
            updateQuery = updateQuery.eq('user_id', payload.user_id)
          }
          res = await updateQuery
        }
      } else if (type === 'delete') {
        let deleteQuery = supabaseClient.from(table).delete().eq('id', payload.id)
        if (payload.user_id && typeof deleteQuery?.eq === 'function') {
          deleteQuery = deleteQuery.eq('user_id', payload.user_id)
        }
        res = await deleteQuery
      }

      if (skipMutation) continue

      if (res?.error) {
        // If it's a conflict/duplicate or 409, consider it already persisted
        if (res.error.code === '23505') {
          await removeOfflineMutation(item.id)
          syncedCount++
        } else {
          failedCount++
        }
      } else {
        await removeOfflineMutation(item.id)
        syncedCount++
      }
    } catch {
      failedCount++
    }
  }

  notifyQueueChange({ syncedCount, failedCount, conflictCount, lockedCount })
  return {
    syncedCount,
    failedCount,
    conflictCount,
    lockedCount,
    pending: await getPendingQueueCount(),
  }
}

function notifyQueueChange(detail = {}) {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent('ft-offline-queue-change', { detail }))
  }
}

// Global auto-sync trigger when network comes back online
if (typeof window !== 'undefined') {
  window.addEventListener('online', async () => {
    try {
      const { supabase } = await import('../lib/supabaseClient.js')
      await drainOfflineQueue(supabase)
    } catch (err) {
      logger.warn('[OfflineQueue] Auto-drain on reconnect failed:', err)
    }
  })
}
