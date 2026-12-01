import { describe, it, expect, beforeEach } from 'vitest'
import {
  clearOfflineConflictLogs,
  clearOfflineQueue,
  clearOfflineQueueEncryptionKey,
  discardLockedOfflineMutation,
  drainOfflineQueue,
  enableOfflineQueueEncryption,
  enableOfflineQueueEncryptionForUser,
  enqueueOfflineMutation,
  getLockedOfflineMutations,
  getOfflineConflictLogs,
  getPendingOfflineMutations,
  getPendingQueueCount,
  mergeRecordFields,
} from '../offlineSyncQueue'

describe('offlineSyncQueue 3-way field merge & conflict resolution', () => {
  beforeEach(async () => {
    await clearOfflineQueue()
    clearOfflineConflictLogs()
  })

  it('merges disjoint local and remote field edits without conflict', () => {
    const baseSnapshot = {
      id: 'tx-1',
      amount: 1000,
      note: 'Lunch',
      category_id: 'c-food',
      date: '2026-12-01',
    }
    const localPayload = {
      id: 'tx-1',
      amount: 1000,
      note: 'Team Lunch at Cafe',
      category_id: 'c-food',
      date: '2026-12-01',
    }
    const remoteRow = {
      id: 'tx-1',
      amount: 1250,
      note: 'Lunch',
      category_id: 'c-dining',
      date: '2026-12-01',
    }

    const result = mergeRecordFields(baseSnapshot, localPayload, remoteRow)
    expect(result.hasConflicts).toBe(false)
    expect(result.conflicts).toHaveLength(0)
    expect(result.mergedPayload).toEqual({
      amount: 1250,
      note: 'Team Lunch at Cafe',
      category_id: 'c-dining',
      date: '2026-12-01',
    })
  })

  it('resolves same-field collisions deterministically and records conflict details', () => {
    const baseSnapshot = { id: 'tx-2', amount: 500, note: 'Coffee' }
    const localPayload = { id: 'tx-2', amount: 750, note: 'Coffee & snack' }
    const remoteRow = { id: 'tx-2', amount: 600, note: 'Coffee' }

    const result = mergeRecordFields(baseSnapshot, localPayload, remoteRow)
    expect(result.hasConflicts).toBe(true)
    expect(result.conflicts).toEqual([
      { field: 'amount', base: 500, local: 750, remote: 600, chosen: 'local' },
    ])
    expect(result.mergedPayload.amount).toBe(750)
    expect(result.mergedPayload.note).toBe('Coffee & snack')
  })

  it('drains queued offline updates using 3-way merge and logs collisions', async () => {
    let updatedPatch = null
    const mockSupabase = {
      from() {
        return {
          select() {
            return {
              eq() {
                return {
                  eq() {
                    return {
                      maybeSingle: async () => ({
                        data: { id: 'tx-9', user_id: 'u1', amount: 1000, note: 'Original', category_id: 'c-travel' },
                        error: null,
                      }),
                    }
                  },
                }
              },
            }
          },
          update(patch) {
            updatedPatch = patch
            return {
              eq() {
                return {
                  eq: async () => ({ data: [{ id: 'tx-9', ...patch }], error: null }),
                }
              },
            }
          },
        }
      },
    }

    await enqueueOfflineMutation({
      id: 'mut-merge-1',
      type: 'update',
      table: 'transactions',
      baseSnapshot: { id: 'tx-9', user_id: 'u1', amount: 800, note: 'Original', category_id: 'c-food' },
      payload: { id: 'tx-9', user_id: 'u1', amount: 1100, note: 'Updated offline', category_id: 'c-food' },
    })

    const summary = await drainOfflineQueue(mockSupabase)
    expect(summary.syncedCount).toBe(1)
    expect(summary.failedCount).toBe(0)
    expect(summary.conflictCount).toBe(1)
    expect(await getPendingQueueCount()).toBe(0)

    // Preserved concurrent remote category_id change ('c-travel') while applying local amount & note
    expect(updatedPatch).toEqual({
      amount: 1100,
      note: 'Updated offline',
      category_id: 'c-travel',
    })

    const logs = getOfflineConflictLogs()
    expect(logs).toHaveLength(1)
    expect(logs[0].strategy).toBe('three-way-field-merge')
    expect(logs[0].conflictingFields).toEqual(['amount'])
  })

  it('skips queued update cleanly if record was deleted remotely', async () => {
    const mockSupabase = {
      from() {
        return {
          select() {
            return {
              eq() {
                return {
                  maybeSingle: async () => ({ data: null, error: null }),
                }
              },
            }
          },
          update() {
            throw new Error('Should not update deleted record')
          },
        }
      },
    }

    await enqueueOfflineMutation({
      id: 'mut-deleted-1',
      type: 'update',
      table: 'transactions',
      baseSnapshot: { id: 'tx-del', amount: 300 },
      payload: { id: 'tx-del', amount: 450 },
    })

    const summary = await drainOfflineQueue(mockSupabase)
    expect(summary.conflictCount).toBe(1)
    expect(summary.failedCount).toBe(0)
    expect(await getPendingQueueCount()).toBe(0)

    const logs = getOfflineConflictLogs()
    expect(logs[0].strategy).toBe('remote-deleted-skipped')
  })

  it('encrypts queued payloads with WebCrypto AES-GCM when session key is enabled', async () => {
    const enabled = await enableOfflineQueueEncryption('test-session-secret-1234')
    expect(enabled).toBe(true)

    await enqueueOfflineMutation({
      id: 'mut-enc-1',
      type: 'insert',
      table: 'transactions',
      payload: { user_id: 'u1', amount: 4500, note: 'Confidential salary bonus' },
    })

    const decrypted = await getPendingOfflineMutations()
    expect(decrypted).toHaveLength(1)
    expect(decrypted[0].encrypted).toBe(true)
    expect(decrypted[0].encryptedEnvelope?.ciphertext).toBeTruthy()
    expect(decrypted[0].payload.amount).toBe(4500)
    expect(decrypted[0].payload.note).toBe('Confidential salary bonus')

    clearOfflineQueueEncryptionKey({ clearFallbackMap: true })
  })

  it('survives simulated session reload / token refresh using stable per-user device key', async () => {
    const enabled = await enableOfflineQueueEncryptionForUser('user-abc-123')
    expect(enabled).toBe(true)

    await enqueueOfflineMutation({
      id: 'mut-refresh-1',
      type: 'insert',
      table: 'transactions',
      payload: { id: 'tx-ref-1', user_id: 'user-abc-123', amount: 2200, note: 'Queued offline pre-refresh' },
    })

    // Simulate memory reset / token refresh cycle while device key remains persisted for user-abc-123
    clearOfflineQueueEncryptionKey()
    const reEnabled = await enableOfflineQueueEncryptionForUser('user-abc-123')
    expect(reEnabled).toBe(true)

    let insertedRow = null
    const mockSupabase = {
      from() {
        return {
          insert(row) {
            insertedRow = row
            return Promise.resolve({ data: [row], error: null })
          },
        }
      },
    }

    const summary = await drainOfflineQueue(mockSupabase)
    expect(summary.syncedCount).toBe(1)
    expect(summary.lockedCount).toBe(0)
    expect(summary.failedCount).toBe(0)
    expect(insertedRow).toEqual([{
      id: 'tx-ref-1',
      user_id: 'user-abc-123',
      amount: 2200,
      note: 'Queued offline pre-refresh',
    }])

    clearOfflineQueueEncryptionKey({ clearFallbackMap: true })
  })

  it('locks undecryptable offline items cleanly without calling Supabase with null payload and supports discard', async () => {
    await enableOfflineQueueEncryption('original-device-key-secret')

    await enqueueOfflineMutation({
      id: 'mut-locked-1',
      type: 'insert',
      table: 'transactions',
      payload: { id: 'tx-locked', user_id: 'u1', amount: 999, note: 'Secret offline entry' },
    })

    // Simulate key loss / wrong device key so AES-GCM decryption fails
    clearOfflineQueueEncryptionKey()
    await enableOfflineQueueEncryption('different-rotated-or-lost-key')

    const pendingRead = await getPendingOfflineMutations()
    expect(pendingRead).toHaveLength(1)
    expect(pendingRead[0].decryptionFailed).toBe(true)
    expect(pendingRead[0].payload).toBeNull()

    let supabaseMutated = false
    const mockSupabase = {
      from() {
        return {
          insert() {
            supabaseMutated = true
            return Promise.resolve({ error: null })
          },
          update() {
            supabaseMutated = true
            return { eq: () => Promise.resolve({ error: null }) }
          },
        }
      },
    }

    const summary = await drainOfflineQueue(mockSupabase)
    expect(supabaseMutated).toBe(false)
    expect(summary.syncedCount).toBe(0)
    expect(summary.lockedCount).toBe(1)

    const lockedItems = await getLockedOfflineMutations()
    expect(lockedItems).toHaveLength(1)
    expect(lockedItems[0].id).toBe('mut-locked-1')
    expect(lockedItems[0].status).toBe('locked_unrecoverable')
    expect(await getPendingQueueCount()).toBe(0)

    await discardLockedOfflineMutation('mut-locked-1')
    expect(await getLockedOfflineMutations()).toHaveLength(0)

    clearOfflineQueueEncryptionKey({ clearFallbackMap: true })
  })
})
