import { useState, useEffect, useCallback, lazy, Suspense } from 'react'
import { CreditCard } from 'lucide-react'
import { supabase } from '../lib/supabaseClient'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import Layout from '../components/Layout'
import DebtCard from '../components/DebtCard'
import { SkeletonCard } from '../components/SkeletonLoader'
import EmptyState from '../components/EmptyState'
import { formatCurrency } from '../utils/formatCurrency'
import { fireMilestoneConfetti } from '../utils/confetti'
import DebtOverviewBanner from '../features/debts/components/DebtOverviewBanner'
const DebtDetailsModal = lazy(() => import('../components/DebtDetailsModal'))
const SplitBillModal = lazy(() => import('../components/SplitBillModal'))
const DebtPayoffOptimizerModal = lazy(() => import('../components/DebtPayoffOptimizerModal'))
const DebtFormModal = lazy(() => import('../features/debts/components/DebtFormModal'))
import {
  emptyDebtForm,
  normalizeDebt,
  validateDebtForm,
  buildDebtPayload,
} from '../features/debts/utils/debtHelpers'
import {
  patchDebtBalance,
  recordRepaymentAction,
  deleteRepaymentAction,
  editRepaymentAction,
  createSplitShareDebts,
} from '../features/debts/utils/debtRepayments'

export default function Debts({ isEmbedded = false }) {
  const { user } = useAuth()
  const { success: toastSuccess, error: toastError } = useToast()
  const [debts, setDebts] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [tabFilter, setTabFilter] = useState('active')

  const [showModal, setShowModal] = useState(false)
  const [showSplitModal, setShowSplitModal] = useState(false)
  const [showOptimizerModal, setShowOptimizerModal] = useState(false)
  const [detailsTarget, setDetailsTarget] = useState(null)
  const [editTarget, setEditTarget] = useState(null)
  const [form, setForm] = useState(emptyDebtForm)
  const [saving, setSaving] = useState(false)
  const [formErr, setFormErr] = useState('')

  useEffect(() => {
    const handleOpenOpt = () => setShowOptimizerModal(true)
    window.addEventListener('open-debt-optimizer', handleOpenOpt)
    return () => window.removeEventListener('open-debt-optimizer', handleOpenOpt)
  }, [])

  const fetchDebts = useCallback(async () => {
    if (!user) return
    try {
      const { data, error: fetchErr } = await supabase
        .from('debts')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })

      if (fetchErr) throw fetchErr
      setDebts((data || []).map(normalizeDebt))
    } catch {
      setError('Unable to load debts and borrowings.')
    } finally {
      setLoading(false)
    }
  }, [user])

  useEffect(() => {
    if (user) {
      fetchDebts()
    }
  }, [fetchDebts, user])

  const handleChange = (e) => {
    const { name, value } = e.target
    setForm((prev) => ({
      ...prev,
      [name]: value,
      outstanding:
        name === 'principal' && !editTarget && prev.outstanding === ''
          ? value
          : name === 'outstanding'
          ? value
          : prev.outstanding,
    }))
  }

  const handleSave = async (e) => {
    e.preventDefault()
    setFormErr('')
    const err = validateDebtForm(form)
    if (err) {
      setFormErr(err)
      return
    }

    setSaving(true)
    try {
      const fullPayload = buildDebtPayload(form, user.id)
      let res = editTarget?.id
        ? await supabase.from('debts').update(fullPayload).eq('id', editTarget.id)
        : await supabase.from('debts').insert(fullPayload)

      if (res.error && (res.error.code === 'PGRST204' || res.error.message?.includes('column') || res.error.message?.includes('schema cache'))) {
        const basicPayload = {
          user_id: user.id,
          name: form.name.trim(),
          principal: Number(form.principal),
          outstanding: Number(form.outstanding),
          emi: Number(form.emi) || 0,
          due_day: form.due_day !== '' ? Number(form.due_day) : null,
        }
        res = editTarget?.id
          ? await supabase.from('debts').update(basicPayload).eq('id', editTarget.id)
          : await supabase.from('debts').insert(basicPayload).select()
      }

      if (res.error) throw res.error

      const savedId = editTarget?.id || res.data?.[0]?.id || form.name.trim()
      try {
        localStorage.setItem(`ft_debt_extra_${savedId}`, JSON.stringify({
          notes: form.notes.trim(),
          person_name: form.person_name.trim(),
          debt_type: form.debt_type,
          target_date: form.target_date,
        }))
      } catch {}

      toastSuccess(editTarget ? 'Borrowing / debt record updated!' : 'New borrowing / loan recorded!')
      setShowModal(false)
      setEditTarget(null)
      setForm(emptyDebtForm)
      fetchDebts()
    } catch (saveErr) {
      setFormErr(saveErr?.message || 'Unable to save debt record.')
    } finally {
      setSaving(false)
    }
  }

  const openEdit = (debt) => {
    setEditTarget(debt)
    setForm({
      name: debt.name || '',
      debt_type: debt.debt_type || 'personal',
      person_name: debt.person_name || '',
      principal: String(debt.principal || ''),
      outstanding: String(debt.outstanding || ''),
      emi: String(debt.emi || 0),
      due_day: debt.due_day !== null && debt.due_day !== undefined ? String(debt.due_day) : '',
      target_date: debt.target_date || '',
      notes: debt.notes || '',
    })
    setShowModal(true)
  }

  const handleDelete = async (id) => {
    try {
      const { error: delErr } = await supabase.from('debts').delete().eq('id', id)
      if (delErr) throw delErr
      setDebts((prev) => prev.filter((d) => d.id !== id))
      toastSuccess('Record removed.')
    } catch {
      toastError('Unable to delete debt record.')
    }
  }

  const handleUpdateOutstanding = async (id, newOutstanding, repayAmt, logTxn, debtName, notes = '') => {
    try {
      const targetDebt = debts.find((d) => d.id === id)
      const { isNowCleared } = await recordRepaymentAction({
        id,
        newOutstanding,
        repayAmt,
        logTxn,
        debtName,
        notes,
        targetDebt,
        userId: user?.id,
      })

      if (isNowCleared) {
        fireMilestoneConfetti()
      }

      toastSuccess(
        isNowCleared
          ? `"${debtName}" has been fully settled and cleared!`
          : `Recorded payment of ${formatCurrency(repayAmt)}!`
      )
      fetchDebts()
    } catch {
      toastError('Failed to record repayment.')
    }
  }

  const handleDeleteRepayment = async (debtId, repaymentId) => {
    try {
      const targetDebt = debts.find((d) => d.id === debtId)
      const res = await deleteRepaymentAction({
        debtId,
        repaymentId,
        targetDebt,
        userId: user?.id,
      })
      if (!res) return

      setDebts((prev) => prev.map((d) => (d.id === debtId ? res.updatedDebt : d)))
      if (detailsTarget?.id === debtId) {
        setDetailsTarget(res.updatedDebt)
      }
      toastSuccess(`Repayment of ${formatCurrency(res.revertedAmount)} reverted! Balance restored.`)
      fetchDebts()
    } catch {
      toastError('Failed to revert repayment.')
    }
  }

  const handleEditRepayment = async (debtId, repaymentId, { amount, notes, date }) => {
    try {
      const targetDebt = debts.find((d) => d.id === debtId)
      const updatedDebt = await editRepaymentAction({
        debtId,
        repaymentId,
        amount,
        notes,
        date,
        targetDebt,
        userId: user?.id,
      })
      if (!updatedDebt) return

      setDebts((prev) => prev.map((d) => (d.id === debtId ? updatedDebt : d)))
      if (detailsTarget?.id === debtId) {
        setDetailsTarget(updatedDebt)
      }
      toastSuccess('Repayment details updated successfully.')
      fetchDebts()
    } catch {
      toastError('Failed to update repayment.')
    }
  }

  const handleReopenDebt = async (debtId, newOutstanding) => {
    try {
      const amt = Number(newOutstanding)
      await patchDebtBalance(debtId, { outstanding: amt, status: 'active', cleared_at: null }, amt)

      setDebts((prev) =>
        prev.map((d) => (d.id === debtId ? { ...d, outstanding: amt, status: 'active', cleared_at: null } : d))
      )
      if (detailsTarget?.id === debtId) {
        setDetailsTarget((prev) => (prev ? { ...prev, outstanding: amt, status: 'active', cleared_at: null } : null))
      }

      toastSuccess(`Debt record reopened with outstanding balance of ${formatCurrency(amt)}.`)
      fetchDebts()
    } catch {
      toastError('Failed to reopen debt record.')
    }
  }

  const handleSaveSplits = async (validFriends, desc) => {
    if (!user) return
    await createSplitShareDebts({ validFriends, desc, userId: user.id })
    toastSuccess(`Saved ${validFriends.length} split shares as lent debts!`)
    fetchDebts()
  }

  const handleSettleDebt = async (id, fullAmt, logTxn, notes = '') => {
    const targetDebt = debts.find((d) => d.id === id)
    await handleUpdateOutstanding(id, 0, fullAmt, logTxn, targetDebt?.name || 'Debt', notes)
  }

  const filteredDebts = debts.filter((d) => {
    const isCleared = d.status === 'cleared' || Number(d.outstanding) <= 0
    if (tabFilter === 'active') return !isCleared && d.debt_type !== 'lent'
    if (tabFilter === 'cleared') return isCleared
    if (tabFilter === 'lent') return d.debt_type === 'lent'
    return true
  })

  const activeBorrowings = debts.filter(
    (d) => d.status !== 'cleared' && Number(d.outstanding) > 0 && d.debt_type !== 'lent'
  )
  const totalOutstanding = activeBorrowings.reduce((s, d) => s + Number(d.outstanding), 0)
  const totalEmi = activeBorrowings.reduce((s, d) => s + Number(d.emi || 0), 0)

  const moneyLentList = debts.filter(
    (d) => d.debt_type === 'lent' && d.status !== 'cleared' && Number(d.outstanding) > 0
  )
  const totalToCollect = moneyLentList.reduce((s, d) => s + Number(d.outstanding), 0)
  const clearedCount = debts.filter((d) => d.status === 'cleared' || Number(d.outstanding) <= 0).length

  return (
    <Layout title="Debts, Borrowings & Loans Tracker" isEmbedded={isEmbedded}>
      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 text-xs px-4 py-3 rounded-lg mb-4">
          {error}
        </div>
      )}

      <DebtOverviewBanner
        totalOutstanding={totalOutstanding}
        totalEmi={totalEmi}
        totalToCollect={totalToCollect}
        clearedCount={clearedCount}
        activeCount={activeBorrowings.length}
        moneyLentCount={moneyLentList.length}
        totalCount={debts.length}
        tabFilter={tabFilter}
        onTabChange={setTabFilter}
        onOpenOptimizer={() => setShowOptimizerModal(true)}
        onOpenSplit={() => setShowSplitModal(true)}
        onOpenAdd={() => {
          setEditTarget(null)
          setForm(emptyDebtForm)
          setFormErr('')
          setShowModal(true)
        }}
      />

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          <SkeletonCard lines={4} />
          <SkeletonCard lines={4} />
          <SkeletonCard lines={4} />
        </div>
      ) : filteredDebts.length === 0 ? (
        <EmptyState
          icon={CreditCard}
          title={
            tabFilter === 'cleared'
              ? 'No Cleared Debts Yet'
              : tabFilter === 'lent'
              ? 'No Money Lent to Collect'
              : 'No Active Debts'
          }
          message={
            tabFilter === 'cleared'
              ? 'When you repay your debts or borrowings from friends, click "Settle" to move them here!'
              : 'Add loans or money borrowed from friends & family to track repayments.'
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filteredDebts.map((debt) => (
            <DebtCard
              key={debt.id}
              debt={debt}
              onViewDetails={(d) => setDetailsTarget(d)}
              onEdit={openEdit}
              onDelete={handleDelete}
              onUpdateOutstanding={handleUpdateOutstanding}
              onSettleDebt={handleSettleDebt}
            />
          ))}
        </div>
      )}

      {showModal && (
        <Suspense fallback={null}>
          <DebtFormModal
            isOpen={showModal}
            onClose={() => setShowModal(false)}
            editTarget={editTarget}
            form={form}
            setForm={setForm}
            formErr={formErr}
            saving={saving}
            onChange={handleChange}
            onSubmit={handleSave}
          />
        </Suspense>
      )}

      {detailsTarget && (
        <Suspense fallback={null}>
          <DebtDetailsModal
            isOpen={!!detailsTarget}
            onClose={() => setDetailsTarget(null)}
            debt={detailsTarget}
            onEdit={(d) => {
              setDetailsTarget(null)
              openEdit(d)
            }}
            onOpenSettle={(d) => {
              setDetailsTarget(null)
              handleSettleDebt(d.id, Number(d.outstanding), true)
            }}
            onDeleteRepayment={handleDeleteRepayment}
            onEditRepayment={handleEditRepayment}
            onDeleteDebt={handleDelete}
            onReopenDebt={handleReopenDebt}
          />
        </Suspense>
      )}

      {showSplitModal && (
        <Suspense fallback={null}>
          <SplitBillModal
            isOpen={showSplitModal}
            onClose={() => setShowSplitModal(false)}
            onSaveSplits={handleSaveSplits}
          />
        </Suspense>
      )}

      {showOptimizerModal && (
        <Suspense fallback={null}>
          <DebtPayoffOptimizerModal
            isOpen={showOptimizerModal}
            onClose={() => setShowOptimizerModal(false)}
            debts={debts}
          />
        </Suspense>
      )}
    </Layout>
  )
}
