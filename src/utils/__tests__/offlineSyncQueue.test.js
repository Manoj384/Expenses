import { describe, it, expect, beforeEach } from 'vitest'
import {
  clearOfflineConflictLogs,
  clearOfflineQueue,
  drainOfflineQueue,
  enqueueOfflineMutation,
  getOfflineConflictLogs,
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
})
