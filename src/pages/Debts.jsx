import { useState, useEffect, useCallback, useMemo, lazy, Suspense } from 'react'
import { CreditCard, AlertCircle, RefreshCw, Info } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import Layout from '../components/Layout'
import DebtCard from '../components/DebtCard'
import { SkeletonCard } from '../components/SkeletonLoader'
import EmptyState from '../components/EmptyState'
import { formatCurrency } from '../utils/formatCurrency'
import { fireMilestoneConfetti } from '../utils/confetti'
import DebtOverviewBanner from '../features/debts/components/DebtOverviewBanner'
import {
  fetchUserDebts,
  saveUserDebt,
  deleteUserDebt,
  fetchRecentDebtRepaymentsWindow,
} from '../features/debts/api/debtRepository'
import {
  emptyDebtForm,
  normalizeDebt,
  validateDebtForm,
  buildDebtPayload,
  calculateDebtOverviewMetrics,
  filterAndSortDebts,
  isDebtSettled,
} from '../features/debts/utils/debtHelpers'
import {
  recordRepaymentAction,
  deleteRepaymentAction,
  editRepaymentAction,
  reopenDebtAction,
  createSplitShareDebts,
  migrateLocalDebtDataToSupabase,
} from '../features/debts/utils/debtRepayments'

const DebtDetailsModal = lazy(() => import('../components/DebtDetailsModal'))
const SplitBillModal = lazy(() => import('../components/SplitBillModal'))
const DebtPayoffOptimizerModal = lazy(() => import('../components/DebtPayoffOptimizerModal'))
const DebtFormModal = lazy(() => import('../features/debts/components/DebtFormModal'))

export default function Debts({ isEmbedded = false }) {
  const { user } = useAuth()
  const toast = useToast()

  const [debts, setDebts] = useState([])
  const [comparisonRepayments, setComparisonRepayments] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [migrationBanner, setMigrationBanner] = useState(null) // { tone: 'success' | 'warning', text: string }

  const [tabFilter, setTabFilter] = useState('active')
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [sortBy, setSortBy] = useState('outstanding_desc')

  const [showModal, setShowModal] = useState(false)
  const [editingDebt, setEditingDebt] = useState(null)
  const [form, setForm] = useState(emptyDebtForm)
  const [saving, setSaving] = useState(false)

  const [detailsDebtId, setDetailsDebtId] = useState(null)
  const [showSplitModal, setShowSplitModal] = useState(false)
  const [showOptimizer, setShowOptimizer] = useState(false)

  const fetchData = useCallback(async () => {
    if (!user?.id) return
    setLoading(true)
    setLoadError('')
    try {
      const now = new Date()
      const twoMonthsStart = new Date(now.getFullYear(), now.getMonth() - 1, 1)
      const [debtsRes, recentRepayments] = await Promise.all([
        fetchUserDebts(user.id),
        fetchRecentDebtRepaymentsWindow(user.id, twoMonthsStart.toISOString()),
      ])

      const rawDebts = debtsRes.debts || []
      setDebts(rawDebts.map(normalizeDebt))
      setComparisonRepayments(recentRepayments || [])

      // One-time safe deduplicated migration of localStorage debt data
      const migrationResult = await migrateLocalDebtDataToSupabase(rawDebts, user.id)
      if (!migrationResult.alreadyCompleted) {
        if (migrationResult.migratedRepaymentsCount > 0 || migrationResult.migratedMetadataCount > 0) {
          setMigrationBanner({
            tone: 'success',
            text: `Synced ${migrationResult.migratedRepaymentsCount} local repayment record(s) and ${migrationResult.migratedMetadataCount} metadata entry(ies) safely to your account.`,
          })
          // Refresh normalized debts + comparison window if metadata/repayments migrated
          const [refreshedDebts, refreshedWindow] = await Promise.all([
            fetchUserDebts(user.id),
            fetchRecentDebtRepaymentsWindow(user.id, twoMonthsStart.toISOString()),
          ])
          setDebts((refreshedDebts.debts || []).map(normalizeDebt))
          setComparisonRepayments(refreshedWindow || [])
        } else if (migrationResult.schemaUpgradePending) {
          setMigrationBanner({
            tone: 'warning',
            text: 'Database upgrade pending: run supabase/migrations/014_security_storage_and_rpc.sql and 017_atomic_debt_operations.sql in Supabase SQL Editor to sync local repayment history.',
          })
        }
        if (migrationResult.errors.length > 0) {
          toast.error(migrationResult.errors[0])
        }
      }
    } catch (err) {
      const msg = err?.message || 'Could not load debts from Supabase.'
      setLoadError(msg)
    } finally {
      setLoading(false)
    }
  }, [user?.id, toast])

  useEffect(() => {
    fetchData()
  }, [fetchData])

  const openAdd = () => {
    setEditingDebt(null)
    setForm(emptyDebtForm())
    setShowModal(true)
  }

  const openEdit = (debt) => {
    const normalized = normalizeDebt(debt)
    setEditingDebt(normalized)
    setForm({
      name: normalized.name || '',
      person_name: normalized.person_name || '',
      debt_type: normalized.debt_type || 'personal',
      principal: normalized.principal ?? '',
      outstanding: normalized.outstanding ?? '',
      emi: normalized.emi || '',
      due_day: normalized.due_day || '',
      notes: normalized.notes || '',
      target_date: normalized.target_date || '',
      start_date: normalized.start_date || '',
      interest_rate:
        normalized.interest_rate !== null && normalized.interest_rate !== undefined
          ? String(normalized.interest_rate)
          : '',
      institution: normalized.institution || '',
    })
    setShowModal(true)
  }

  const handleSaveDebt = async (e) => {
    e.preventDefault()
    if (saving) return

    const validation = validateDebtForm(form, Boolean(editingDebt))
    if (!validation.valid) {
      toast.error(validation.firstError)
      return
    }

    setSaving(true)
    try {
      const payload = buildDebtPayload(form)
      const { debt: savedRow, strippedExtendedColumns } = await saveUserDebt({
        editDebtId: editingDebt?.id || null,
        userId: user.id,
        payload,
      })

      if (strippedExtendedColumns && savedRow?.id) {
        // Pre-migration 017 compatibility fallback cache cleanly
        localStorage.setItem(
          `ft_debt_extra_${savedRow.id}`,
          JSON.stringify({
            institution: payload.institution || '',
            interestRate: payload.interest_rate !== null ? String(payload.interest_rate) : '',
            startDate: payload.start_date || '',
          })
        )
      }

      toast.success(editingDebt ? 'Debt record updated.' : 'Debt record added.')
      setShowModal(false)
      setEditingDebt(null)
      await fetchData()
    } catch (err) {
      toast.error(err?.message || 'Failed to save debt record.')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (id) => {
    try {
      const res = await deleteUserDebt({ debtId: id, userId: user.id, deleteLinkedTxns: true })
      const removedTxns = Number(res?.deletedLinkedTransactions || 0)
      toast.info(
        removedTxns > 0
          ? `Debt record deleted along with ${removedTxns} linked transaction${removedTxns === 1 ? '' : 's'}.`
          : 'Debt record deleted.'
      )
      setDebts((prev) => prev.filter((d) => d.id !== id))
      if (detailsDebtId === id) setDetailsDebtId(null)
    } catch (err) {
      toast.error(err?.message || 'Could not delete debt record.')
      throw err
    }
  }

  const applyDebtUpdateLocally = (updatedDebt) => {
    if (!updatedDebt?.id) return
    const normalized = normalizeDebt(updatedDebt)
    setDebts((prev) => prev.map((d) => (d.id === normalized.id ? normalized : d)))
  }

  const handleRepay = async (id, amount, notes = '', dateStr = '', logTxn = true) => {
    const targetDebt = debts.find((d) => d.id === id)
    const result = await recordRepaymentAction({
      debtId: id,
      amount,
      notes,
      date: dateStr,
      logTxn,
      targetDebt,
      userId: user.id,
    })

    applyDebtUpdateLocally(result.debt)
    const now = new Date()
    const twoMonthsStart = new Date(now.getFullYear(), now.getMonth() - 1, 1)
    fetchRecentDebtRepaymentsWindow(user.id, twoMonthsStart.toISOString()).then(setComparisonRepayments)

    if (result.isSettlement) {
      fireMilestoneConfetti()
      toast.success(
        targetDebt?.debt_type === 'lent'
          ? `Collected in full from ${targetDebt.name}!`
          : `Settled "${targetDebt?.name}" in full!`
      )
    } else {
      toast.success(`Recorded ${formatCurrency(amount)}.`)
    }
    return result
  }

  const handleSettleFull = async (id, amount, notes = '', dateStr = '', logTxn = true) => {
    return handleRepay(id, amount, notes, dateStr, logTxn)
  }

  const handleDeleteRepayment = async (debtId, repaymentId) => {
    const targetDebt = debts.find((d) => d.id === debtId)
    const result = await deleteRepaymentAction({
      debtId,
      repaymentId,
      targetDebt,
      userId: user.id,
    })
    applyDebtUpdateLocally(result.debt)
    const now = new Date()
    const twoMonthsStart = new Date(now.getFullYear(), now.getMonth() - 1, 1)
    fetchRecentDebtRepaymentsWindow(user.id, twoMonthsStart.toISOString()).then(setComparisonRepayments)
    toast.info(`Reverted ${formatCurrency(result.revertedAmount)} and restored remaining balance.`)
    return result
  }

  const handleEditRepayment = async (debtId, repaymentId, newAmount, newNotes, newDate, previousRepayment) => {
    const targetDebt = debts.find((d) => d.id === debtId)
    const result = await editRepaymentAction({
      debtId,
      repaymentId,
      amount: newAmount,
      notes: newNotes,
      date: newDate,
      targetDebt,
      previousRepayment,
      userId: user.id,
    })
    applyDebtUpdateLocally(result.debt)
    const now = new Date()
    const twoMonthsStart = new Date(now.getFullYear(), now.getMonth() - 1, 1)
    fetchRecentDebtRepaymentsWindow(user.id, twoMonthsStart.toISOString()).then(setComparisonRepayments)
    toast.success('Repayment record & linked transaction updated.')
    return result
  }

  const handleReopenDebt = async (debtId, newOutstanding) => {
    const targetDebt = debts.find((d) => d.id === debtId)
    const result = await reopenDebtAction({
      debtId,
      newOutstanding,
      targetDebt,
      userId: user.id,
    })
    applyDebtUpdateLocally(result.debt)
    toast.success(`Debt reopened with balance ${formatCurrency(result.newOutstanding)}.`)
    return result
  }

  const handleSaveSplits = async (validFriends, desc) => {
    try {
      const inserted = await createSplitShareDebts({ validFriends, desc, userId: user.id })
      toast.success(`Added ${inserted.length} lent share${inserted.length === 1 ? '' : 's'} under Money Lent.`)
      await fetchData()
      setTabFilter('lent')
    } catch (err) {
      toast.error(err?.message || 'Failed to save split bill records.')
      throw err
    }
  }

  const metrics = useMemo(
    () => calculateDebtOverviewMetrics(debts, comparisonRepayments),
    [debts, comparisonRepayments]
  )

  const debtsCountByTab = useMemo(() => {
    let active = 0
    let lent = 0
    let cleared = 0
    for (const d of debts) {
      if (isDebtSettled(d)) cleared += 1
      else if (d.debt_type === 'lent') lent += 1
      else active += 1
    }
    return { active, lent, cleared, all: debts.length }
  }, [debts])

  const filteredDebts = useMemo(
    () =>
      filterAndSortDebts(debts, {
        tabFilter,
        categoryFilter,
        searchQuery,
        sortBy,
      }),
    [debts, tabFilter, categoryFilter, searchQuery, sortBy]
  )

  const activeDetailsDebt = useMemo(
    () => debts.find((d) => d.id === detailsDebtId) || null,
    [debts, detailsDebtId]
  )

  const pageContent = (
    <>
      <div className="space-y-5 pb-20 sm:pb-6">
        <DebtOverviewBanner
          metrics={metrics}
          debtsCountByTab={debtsCountByTab}
          tabFilter={tabFilter}
          setTabFilter={setTabFilter}
          categoryFilter={categoryFilter}
          setCategoryFilter={setCategoryFilter}
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
          sortBy={sortBy}
          setSortBy={setSortBy}
          onOpenAdd={openAdd}
          onOpenOptimizer={() => setShowOptimizer(true)}
          onOpenSplitBill={() => setShowSplitModal(true)}
        />

        {migrationBanner && (
          <div
            className={`flex items-center justify-between gap-3 p-3.5 rounded-xl border text-xs ${
              migrationBanner.tone === 'warning'
                ? 'bg-amber-50 dark:bg-amber-900/20 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200'
                : 'bg-emerald-50 dark:bg-emerald-900/20 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
            }`}
          >
            <div className="flex items-center gap-2">
              <Info className="w-4 h-4 shrink-0" />
              <span>{migrationBanner.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setMigrationBanner(null)}
              className="font-semibold hover:underline cursor-pointer shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {loadError && (
          <div
            role="alert"
            className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-rose-50 dark:bg-rose-900/30 border border-rose-200 dark:border-rose-800 text-sm text-rose-700 dark:text-rose-200"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">Unable to load debts &amp; loans</p>
                <p className="text-xs opacity-90 mt-0.5">{loadError}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={fetchData}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer self-start sm:self-center shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Retry
            </button>
          </div>
        )}

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
          </div>
        ) : filteredDebts.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-2xl p-8">
            <EmptyState
              icon={CreditCard}
              title={
                searchQuery || categoryFilter !== 'all'
                  ? 'No matching debt records'
                  : tabFilter === 'cleared'
                    ? 'No settled debts yet'
                    : tabFilter === 'lent'
                      ? 'No money lent records'
                      : 'No active borrowings'
              }
              description={
                searchQuery || categoryFilter !== 'all'
                  ? 'Try adjusting your search query or clearing the category filter.'
                  : tabFilter === 'cleared'
                    ? 'Paid-off loans and collected receivables will automatically appear here.'
                    : 'Track personal IOUs, bank EMIs, card balances, and money lent with automatic transaction syncing.'
              }
              actionLabel={
                searchQuery || categoryFilter !== 'all' ? 'Clear Filters' : 'Add Debt or Loan'
              }
              onAction={() => {
                if (searchQuery || categoryFilter !== 'all') {
                  setSearchQuery('')
                  setCategoryFilter('all')
                } else {
                  openAdd()
                }
              }}
            />
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 items-stretch">
            {filteredDebts.map((debt) => (
              <DebtCard
                key={debt.id}
                debt={debt}
                onEdit={openEdit}
                onDelete={handleDelete}
                onRepay={handleRepay}
                onSettleFull={handleSettleFull}
                onViewDetails={(d) => setDetailsDebtId(d.id)}
                onReopen={(d) => setDetailsDebtId(d.id)}
              />
            ))}
          </div>
        )}
      </div>

      {/* Add / Edit Debt Form Modal */}
      <Suspense fallback={null}>
        {showModal && (
          <DebtFormModal
            isOpen={showModal}
            editingDebt={editingDebt}
            form={form}
            setForm={setForm}
            saving={saving}
            onClose={() => !saving && setShowModal(false)}
            onSubmit={handleSaveDebt}
          />
        )}
      </Suspense>

      {/* Full Details & Repayment History Modal */}
      <Suspense fallback={null}>
        {Boolean(activeDetailsDebt) && (
          <DebtDetailsModal
            isOpen={Boolean(activeDetailsDebt)}
            onClose={() => setDetailsDebtId(null)}
            debt={activeDetailsDebt}
            onEditDebt={openEdit}
            onDeleteDebt={handleDelete}
            onDeleteRepayment={handleDeleteRepayment}
            onEditRepayment={handleEditRepayment}
            onReopenDebt={handleReopenDebt}
            onRecordPayment={handleRepay}
          />
        )}
      </Suspense>

      {/* Split Bill Modal */}
      <Suspense fallback={null}>
        {showSplitModal && (
          <SplitBillModal
            isOpen={showSplitModal}
            onClose={() => setShowSplitModal(false)}
            onSaveSplits={handleSaveSplits}
          />
        )}
      </Suspense>

      {/* Payoff Optimizer Modal */}
      <Suspense fallback={null}>
        {showOptimizer && (
          <DebtPayoffOptimizerModal
            isOpen={showOptimizer}
            onClose={() => setShowOptimizer(false)}
            debts={debts}
          />
        )}
      </Suspense>
    </>
  )
  return isEmbedded ? pageContent : <Layout>{pageContent}</Layout>
}
