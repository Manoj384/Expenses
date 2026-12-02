import { describe, it, expect, vi, beforeEach } from 'vitest'

const mockRpc = vi.fn()
const mockFrom = vi.fn()

vi.mock('../../../../lib/supabaseClient', () => ({
  supabase: {
    rpc: (...args) => mockRpc(...args),
    from: (...args) => mockFrom(...args),
  },
}))

import {
  recordRepaymentAction,
  editRepaymentAction,
  deleteRepaymentAction,
  reopenDebtAction,
  migrateLocalDebtDataToSupabase,
  validateRepaymentAmount,
  validateReopenBalance,
} from '../debtRepayments'

function createChainableQuery(resolvedValue) {
  const chain = {
    select: vi.fn(() => chain),
    eq: vi.fn(() => chain),
    order: vi.fn(() => Promise.resolve(resolvedValue)),
    insert: vi.fn(() => chain),
    update: vi.fn(() => chain),
    single: vi.fn(() => Promise.resolve(resolvedValue)),
  }
  return chain
}

function createMemoryStorage() {
  const store = new Map()
  return {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear(),
  }
}

describe('debtRepayments atomic operations & migration', () => {
  const userId = '00000000-0000-0000-0000-000000000001'
  const sampleDebt = {
    id: 'debt-1',
    user_id: userId,
    name: 'HDFC Loan',
    debt_type: 'bank',
    principal: 50000,
    outstanding: 30000,
    status: 'active',
  }

  let onlineFlag = true

  beforeEach(() => {
    vi.clearAllMocks()
    const localStorage = createMemoryStorage()
    onlineFlag = true
    globalThis.window = { localStorage }
    globalThis.localStorage = localStorage
    Object.defineProperty(globalThis, 'navigator', {
      value: {
        get onLine() {
          return onlineFlag
        },
      },
      configurable: true,
    })
  })

  it('validates repayment bounds strictly without silent clamping', () => {
    expect(
      validateRepaymentAmount({ amount: 0, currentOutstanding: 30000, principal: 50000 }).valid
    ).toBe(false)
    expect(
      validateRepaymentAmount({ amount: -100, currentOutstanding: 30000, principal: 50000 }).valid
    ).toBe(false)
    expect(
      validateRepaymentAmount({ amount: 30001, currentOutstanding: 30000, principal: 50000 }).valid
    ).toBe(false)
    expect(
      validateRepaymentAmount({
        amount: 25000,
        currentOutstanding: 10000,
        principal: 50000,
        isEdit: true,
        previousAmount: 10000,
      }).valid
    ).toBe(false)
  })

  it('rejects reopen balance above principal or <= 0', () => {
    expect(validateReopenBalance({ newOutstanding: 0, principal: 50000 }).valid).toBe(false)
    expect(validateReopenBalance({ newOutstanding: 50001, principal: 50000 }).valid).toBe(false)
    expect(validateReopenBalance({ newOutstanding: 20000, principal: 50000 }).valid).toBe(true)
  })

  it('invokes atomic record_debt_repayment RPC and propagates DB errors without corrupting cache', async () => {
    // 1. Offline guard
    onlineFlag = false
    await expect(
      recordRepaymentAction({
        debtId: 'debt-1',
        amount: 5000,
        date: '2026-12-01',
        targetDebt: sampleDebt,
        userId,
      })
    ).rejects.toThrow(/offline/i)
    expect(mockRpc).not.toHaveBeenCalled()

    // 2. RPC error propagation (simulating transaction rollback inside Postgres)
    onlineFlag = true
    mockRpc.mockResolvedValueOnce({
      data: null,
      error: { message: 'Amount exceeds remaining balance', code: '22023' },
    })

    await expect(
      recordRepaymentAction({
        debtId: 'debt-1',
        amount: 5000,
        date: '2026-12-01',
        targetDebt: sampleDebt,
        userId,
      })
    ).rejects.toThrow(/Amount exceeds remaining balance/i)
    expect(window.localStorage.getItem('ft_debt_repayments_debt-1')).toBeNull()

    // 3. Successful atomic RPC refreshes cache from DB
    const updatedDebt = { ...sampleDebt, outstanding: 25000 }
    const repRow = {
      id: 'rep-uuid-1',
      debt_id: 'debt-1',
      amount: 5000,
      paid_at: '2026-12-01T12:00:00Z',
      txn_id: 'txn-uuid-1',
    }
    mockRpc.mockResolvedValueOnce({
      data: { debt: updatedDebt, repayment: repRow, transactionId: 'txn-uuid-1' },
      error: null,
    })
    mockFrom.mockReturnValueOnce(createChainableQuery({ data: [repRow], error: null }))

    const result = await recordRepaymentAction({
      debtId: 'debt-1',
      amount: 5000,
      notes: 'EMI Dec',
      date: '2026-12-01',
      logTxn: true,
      targetDebt: sampleDebt,
      userId,
    })

    expect(mockRpc).toHaveBeenCalledWith('record_debt_repayment', {
      p_debt_id: 'debt-1',
      p_amount: 5000,
      p_paid_at: expect.any(String),
      p_notes: 'EMI Dec',
      p_log_txn: true,
      p_txn_date: '2026-12-01',
    })
    expect(result.newOutstanding).toBe(25000)
    expect(result.transactionId).toBe('txn-uuid-1')
    expect(JSON.parse(window.localStorage.getItem('ft_debt_repayments_debt-1'))).toHaveLength(1)
  })

  it('calls edit_debt_repayment, delete_debt_repayment, and reopen_debt RPCs cleanly', async () => {
    const prevRep = { id: 'rep-uuid-1', amount: 5000 }
    mockRpc.mockResolvedValueOnce({
      data: {
        debt: { ...sampleDebt, outstanding: 28000 },
        repayment: { id: 'rep-uuid-1', amount: 2000 },
      },
      error: null,
    })
    mockFrom.mockReturnValueOnce(createChainableQuery({ data: [{ id: 'rep-uuid-1', amount: 2000 }], error: null }))

    const editRes = await editRepaymentAction({
      debtId: 'debt-1',
      repaymentId: 'rep-uuid-1',
      amount: 2000,
      notes: 'Corrected',
      date: '2026-12-01',
      targetDebt: { ...sampleDebt, outstanding: 25000 },
      previousRepayment: prevRep,
      userId,
    })
    expect(editRes.newOutstanding).toBe(28000)

    mockRpc.mockResolvedValueOnce({
      data: { debt: { ...sampleDebt, outstanding: 30000 }, revertedAmount: 2000 },
      error: null,
    })
    mockFrom.mockReturnValueOnce(createChainableQuery({ data: [], error: null }))

    const delRes = await deleteRepaymentAction({
      debtId: 'debt-1',
      repaymentId: 'rep-uuid-1',
      targetDebt: { ...sampleDebt, outstanding: 28000 },
      userId,
    })
    expect(delRes.revertedAmount).toBe(2000)

    mockRpc.mockResolvedValueOnce({
      data: { debt: { ...sampleDebt, outstanding: 15000, status: 'active' } },
      error: null,
    })
    const reopenRes = await reopenDebtAction({
      debtId: 'debt-1',
      newOutstanding: 15000,
      targetDebt: { ...sampleDebt, outstanding: 0, status: 'cleared' },
      userId,
    })
    expect(reopenRes.newOutstanding).toBe(15000)

    // Rejects reopening an already-active debt
    await expect(
      reopenDebtAction({
        debtId: 'debt-1',
        newOutstanding: 15000,
        targetDebt: { ...sampleDebt, outstanding: 10000, status: 'active' },
        userId,
      })
    ).rejects.toThrow(/Only settled debts can be reopened/i)
  })

  it('migrates via migrate_legacy_debt_repayments RPC using stable legacy_id (preserving duplicate amount/date/note payments with distinct IDs)', async () => {
    const localRows = [
      {
        id: 'local_already_synced',
        amount: 5000,
        notes: 'Duplicate already in DB',
        paid_at: '2026-11-10T10:00:00Z',
        is_settlement: false,
        new_outstanding: 25000,
      },
      {
        id: 'local_same_day_1',
        amount: 3000,
        notes: 'Installment',
        paid_at: '2026-11-15T10:00:00Z',
        is_settlement: false,
        new_outstanding: 22000,
      },
      {
        id: 'local_same_day_2',
        amount: 3000,
        notes: 'Installment',
        paid_at: '2026-11-15T16:00:00Z',
        is_settlement: false,
        new_outstanding: 19000,
      },
    ]
    window.localStorage.setItem('ft_debt_repayments_debt-1', JSON.stringify(localRows))
    window.localStorage.setItem(
      'ft_debt_extra_debt-1',
      JSON.stringify({ institution: 'HDFC Bank', interestRate: '11.5', startDate: '2026-01-05' })
    )

    // 1. Existing DB repayments fetch
    mockFrom.mockReturnValueOnce(
      createChainableQuery({
        data: [
          {
            id: 'db-rep-1',
            legacy_client_id: 'local_already_synced',
            debt_id: 'debt-1',
            amount: 5000,
            notes: 'Duplicate already in DB',
            paid_at: '2026-11-10T10:00:00Z',
          },
        ],
        error: null,
      })
    )
    // 2. Server-side RPC receives BOTH distinct-ID payments (local_same_day_1 & local_same_day_2)
    mockRpc.mockResolvedValueOnce({
      data: { insertedCount: 2, skippedCount: 0 },
      error: null,
    })
    // 3. Refreshed DB rows fetch
    mockFrom.mockReturnValueOnce(
      createChainableQuery({
        data: [
          { id: 'db-rep-3', legacy_client_id: 'local_same_day_2', debt_id: 'debt-1', amount: 3000, paid_at: '2026-11-15T16:00:00Z' },
          { id: 'db-rep-2', legacy_client_id: 'local_same_day_1', debt_id: 'debt-1', amount: 3000, paid_at: '2026-11-15T10:00:00Z' },
          { id: 'db-rep-1', legacy_client_id: 'local_already_synced', debt_id: 'debt-1', amount: 5000, paid_at: '2026-11-10T10:00:00Z' },
        ],
        error: null,
      })
    )
    // 4. Patch extended debt metadata
    mockFrom.mockReturnValueOnce(createChainableQuery({ data: { id: 'debt-1' }, error: null }))

    const report = await migrateLocalDebtDataToSupabase([sampleDebt], userId)

    expect(mockRpc).toHaveBeenCalledWith('migrate_legacy_debt_repayments', {
      p_debt_id: 'debt-1',
      p_entries: expect.arrayContaining([
        expect.objectContaining({ legacy_id: 'local_same_day_1', amount: 3000 }),
        expect.objectContaining({ legacy_id: 'local_same_day_2', amount: 3000 }),
      ]),
    })
    expect(report.migratedRepaymentsCount).toBe(2)
    expect(report.skippedDuplicatesCount).toBe(1)
    expect(report.migratedMetadataCount).toBe(1)
    expect(report.backupKeysCreated).toContain('ft_debt_repayments_backup_debt-1')
    expect(window.localStorage.getItem('ft_debt_repayments_backup_debt-1')).toBeTruthy()
    expect(window.localStorage.getItem('ft_debt_extra_debt-1')).toBeNull()
    expect(window.localStorage.getItem(`ft_debt_migrated_v2_${userId}`)).toBe('done')

    // Calling migration a second time skips immediately
    const secondReport = await migrateLocalDebtDataToSupabase([sampleDebt], userId)
    expect(secondReport.alreadyCompleted).toBe(true)
  })

  it('handles missing debt_repayments table (PGRST205) cleanly as schemaUpgradePending without corrupting local backups', async () => {
    window.localStorage.setItem(
      'ft_debt_repayments_debt-1',
      JSON.stringify([{ id: 'local_1', amount: 2500, paid_at: '2026-11-10T10:00:00Z' }])
    )
    mockFrom.mockReturnValueOnce(
      createChainableQuery({
        data: null,
        error: { code: 'PGRST205', message: "Could not find the table 'public.debt_repayments' in the schema cache" },
      })
    )

    const report = await migrateLocalDebtDataToSupabase([sampleDebt], userId)
    expect(report.schemaUpgradePending).toBe(true)
    expect(report.errors).toEqual([])
    expect(window.localStorage.getItem('ft_debt_repayments_backup_debt-1')).toBeTruthy()
    expect(window.localStorage.getItem(`ft_debt_migrated_v2_${userId}`)).toBeNull()
  })
})
