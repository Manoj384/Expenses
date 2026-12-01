import { useState, useEffect, useCallback, lazy, Suspense } from 'react'
import { useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabaseClient'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import Layout from '../components/Layout'
import TransactionForm from '../components/TransactionForm'
import TransactionList from '../components/TransactionList'
import Modal from '../components/Modal'
import LoadingSpinner from '../components/LoadingSpinner'
import ToolsMenu from '../components/ToolsMenu'
import { SkeletonTable } from '../components/SkeletonLoader'
import CategoryManager from '../components/CategoryManager'
import PaymentMethodManager from '../components/PaymentMethodManager'
import {
  PageHeader,
  TabNavigation,
  SearchInput,
  ErrorState,
} from '../components/DesignSystem'
const AdminLockModal = lazy(() => import('../components/AdminLockModal'))
const PastExpenses = lazy(() => import('./PastExpenses'))
const Statements = lazy(() => import('./Statements'))
const StatementImportModal = lazy(() => import('../components/StatementImportModal'))
const SmsUpiParserModal = lazy(() => import('../components/SmsUpiParserModal'))
const MerchantAnalyticsModal = lazy(() => import('../components/MerchantAnalyticsModal'))
const AuditLogModal = lazy(() => import('../components/AuditLogModal'))
import { retryFetch } from '../utils/retryFetch'
import {
  Plus,
  X,
  Tag,
  CreditCard,
  ChevronLeft,
  ChevronRight,
  Upload,
  Smartphone,
  Store,
  ShieldCheck,
  GitMerge,
  ListOrdered,
  History,
  FileText,
  Calendar,
} from 'lucide-react'

const PAGE_SIZE = 25

const WORKSPACE_TABS = [
  { id: 'ledger', label: 'Transaction Ledger', icon: ListOrdered },
  { id: 'archive', label: 'Historical Archive', icon: History },
  { id: 'statements', label: 'Bank Statements & OCR', icon: FileText },
]

export default function Transactions({ initialTab = 'ledger' }) {
  const { user } = useAuth()
  const toast = useToast()
  const [searchParams, setSearchParams] = useSearchParams()
  const urlTab = searchParams.get('tab')
  const urlType = searchParams.get('type') || ''

  const [workspaceTab, setWorkspaceTab] = useState(
    urlTab && WORKSPACE_TABS.some((t) => t.id === urlTab) ? urlTab : initialTab
  )

  useEffect(() => {
    if (urlTab && WORKSPACE_TABS.some((t) => t.id === urlTab)) {
      setWorkspaceTab(urlTab)
    } else if (initialTab) {
      setWorkspaceTab(initialTab)
    }
  }, [urlTab, initialTab])

  const handleWorkspaceTab = (tabId) => {
    setWorkspaceTab(tabId)
    setSearchParams({ tab: tabId }, { replace: true })
  }

  const [transactions, setTransactions] = useState([])
  const [categories, setCategories] = useState([])
  const [paymentMethods, setPaymentMethods] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [page, setPage] = useState(1)
  const [totalCount, setTotalCount] = useState(0)

  const [showAdd, setShowAdd] = useState(false)
  const [showImportModal, setShowImportModal] = useState(false)
  const [showSmsModal, setShowSmsModal] = useState(false)
  const [showMerchantModal, setShowMerchantModal] = useState(false)
  const [showAuditModal, setShowAuditModal] = useState(false)
  const [editTarget, setEditTarget] = useState(null)
  const [showCat, setShowCat] = useState(false)
  const [showMethods, setShowMethods] = useState(false)
  const [showAdminLock, setShowAdminLock] = useState(false)
  const [showDateFilters, setShowDateFilters] = useState(false)
  const [mergingDups, setMergingDups] = useState(false)

  const [searchQuery, setSearchQuery] = useState('')
  const [sortBy, setSortBy] = useState('date_desc')
  const [filters, setFilters] = useState({
    type: urlType,
    category_id: '',
    payment_method_id: '',
    start_date: '',
    end_date: '',
  })

  useEffect(() => {
    if (urlType && urlType !== filters.type) {
      setFilters((prev) => ({ ...prev, type: urlType }))
    }
  }, [urlType, filters.type])

  const fetchFiltersData = useCallback(async () => {
    if (!user) return
    const [catsRes, pmRes] = await Promise.all([
      supabase.from('categories').select('id, name, type').eq('user_id', user.id).order('name'),
      supabase.from('payment_methods').select('id, name, type').eq('user_id', user.id).order('name'),
    ])
    setCategories(catsRes.data || [])
    setPaymentMethods(pmRes.data || [])
  }, [user])

  const fetchTransactions = useCallback(async () => {
    if (!user) return
    setLoading(true)
    setError('')
    try {
      const from = (page - 1) * PAGE_SIZE
      const to = from + PAGE_SIZE - 1

      let q = supabase
        .from('transactions')
        .select('*, categories(name), payment_methods(id, name, type)', { count: 'exact' })
        .eq('user_id', user.id)

      if (sortBy === 'date_asc') {
        q = q.order('date', { ascending: true }).order('created_at', { ascending: true })
      } else if (sortBy === 'amount_desc') {
        q = q.order('amount', { ascending: false }).order('date', { ascending: false })
      } else if (sortBy === 'amount_asc') {
        q = q.order('amount', { ascending: true }).order('date', { ascending: false })
      } else {
        q = q.order('date', { ascending: false }).order('created_at', { ascending: false })
      }

      q = q.range(from, to)

      if (filters.type) {
        if (filters.type === 'savings') {
          q = q.or('type.eq.savings,note.ilike.%[Savings]%')
        } else {
          q = q.eq('type', filters.type)
        }
      }
      if (filters.category_id) q = q.eq('category_id', filters.category_id)
      if (filters.payment_method_id) q = q.eq('payment_method_id', filters.payment_method_id)
      if (filters.start_date) q = q.gte('date', filters.start_date)
      if (filters.end_date) q = q.lte('date', filters.end_date)

      const trimmed = searchQuery.trim()
      if (trimmed) {
        const numericVal = Number(trimmed)
        if (Number.isFinite(numericVal) && /^\d+(\.\d+)?$/.test(trimmed)) {
          q = q.or(`amount.eq.${numericVal},note.ilike.%${trimmed}%`)
        } else {
          q = q.ilike('note', `%${trimmed}%`)
        }
      }

      const { data, error: fetchErr, count } = await retryFetch(() => q)
      if (fetchErr) throw fetchErr

      const normalizedData = (data || []).map((t) => {
        const isSavings =
          t.type === 'savings' ||
          t.note?.startsWith('[Savings]') ||
          (typeof localStorage !== 'undefined' && localStorage.getItem(`ft_tx_type_${t.id}`) === 'savings')
        return isSavings ? { ...t, type: 'savings' } : t
      })

      setTransactions(normalizedData)
      setTotalCount(count || 0)
    } catch (err) {
      setError(
        err?.message
          ? `Unable to load transactions: ${err.message}`
          : 'Unable to load transactions. Please try again.'
      )
    } finally {
      setLoading(false)
    }
  }, [user, filters, page, searchQuery, sortBy])

  useEffect(() => {
    fetchFiltersData()
  }, [fetchFiltersData])

  useEffect(() => {
    fetchTransactions()

    if (!user) return
    const channel = supabase
      .channel(`realtime-tx-${user.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'transactions', filter: `user_id=eq.${user.id}` },
        () => {
          fetchTransactions()
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [fetchTransactions, user])

  useEffect(() => {
    const handleTxUpdated = () => {
      fetchFiltersData()
      fetchTransactions()
    }
    window.addEventListener('transaction-updated', handleTxUpdated)
    return () => window.removeEventListener('transaction-updated', handleTxUpdated)
  }, [fetchFiltersData, fetchTransactions])

  const handleDelete = async (transaction) => {
    if (!transaction || !user) return
    try {
      const { error: delErr } = await supabase
        .from('transactions')
        .delete()
        .eq('id', transaction.id)
        .eq('user_id', user.id)
      if (delErr) throw delErr
      setTransactions((prev) => prev.filter((t) => t.id !== transaction.id))
      window.dispatchEvent(new CustomEvent('transaction-updated'))

      toast.action('Transaction deleted.', 'Undo', async () => {
        const { id, created_at, categories: _cat, payment_methods: _pm, ...restoredTransaction } = transaction
        const { data, error: restoreErr } = await supabase
          .from('transactions')
          .insert({ ...restoredTransaction, user_id: user.id })
          .select('*, categories(name), payment_methods(id, name, type)')
          .single()
        if (restoreErr) {
          setError(`Unable to restore transaction: ${restoreErr.message}`)
          return
        }
        setTransactions((prev) => [data, ...prev])
        toast.success('Transaction restored.')
      })
    } catch (err) {
      setError(
        err?.message
          ? `Unable to delete transaction: ${err.message}`
          : 'Unable to delete transaction. Please try again.'
      )
    }
  }

  const handleFormSuccess = () => {
    setShowAdd(false)
    setEditTarget(null)
    setPage(1)
    fetchTransactions()
    window.dispatchEvent(new CustomEvent('transaction-updated'))
  }

  const handleFilterChange = (e) => {
    setPage(1)
    setFilters((prev) => ({ ...prev, [e.target.name]: e.target.value }))
  }

  const clearFilters = () => {
    setPage(1)
    setSearchQuery('')
    setSortBy('date_desc')
    setFilters({ type: '', category_id: '', payment_method_id: '', start_date: '', end_date: '' })
  }

  const hasFilters = Object.values(filters).some(Boolean) || Boolean(searchQuery.trim()) || sortBy !== 'date_desc'

  const handleBatchImport = async (rows = []) => {
    if (!user || rows.length === 0) return
    try {
      const toInsert = []
      for (const r of rows) {
        const matchedCat = categories.find(
          (c) => c.name.toLowerCase() === (r.suggested_category || '').toLowerCase()
        )
        toInsert.push({
          user_id: user.id,
          type: r.type || 'expense',
          amount: parseFloat(r.amount),
          note: r.description || null,
          category_id: matchedCat?.id || null,
          payment_method_id: paymentMethods[0]?.id || null,
          date: r.date || new Date().toISOString().slice(0, 10),
        })
      }

      const { error: insErr } = await supabase.from('transactions').insert(toInsert)
      if (insErr) throw insErr
      setSuccess(`Imported ${toInsert.length} transactions from statement!`)
      setTimeout(() => setSuccess(''), 4000)
      fetchTransactions()
    } catch {
      setError('Statement import failed. Please try again.')
    }
  }

  const handleMergeDuplicateTransactions = async () => {
    if (!user || mergingDups) return
    setMergingDups(true)
    setError('')
    try {
      const { data: allRows, error: fetchErr } = await supabase
        .from('transactions')
        .select('id, date, amount, type, note, created_at')
        .eq('user_id', user.id)
        .order('created_at', { ascending: true })
        .limit(2500)

      if (fetchErr) throw fetchErr

      const seen = new Set()
      const duplicateIds = []
      for (const tx of allRows || []) {
        const key = `${tx.date || ''}|${Math.round(Number(tx.amount || 0) * 100)}|${tx.type || 'expense'}|${String(tx.note || '').trim().toLowerCase()}`
        if (seen.has(key)) {
          duplicateIds.push(tx.id)
        } else {
          seen.add(key)
        }
      }

      if (duplicateIds.length === 0) {
        toast.info('No duplicate transactions found in your ledger.')
        return
      }

      for (let i = 0; i < duplicateIds.length; i += 50) {
        const chunk = duplicateIds.slice(i, i + 50)
        const { error: delErr } = await supabase
          .from('transactions')
          .delete()
          .in('id', chunk)
          .eq('user_id', user.id)
        if (delErr) throw delErr
      }

      toast.success(
        `Merged & removed ${duplicateIds.length} duplicate transaction${duplicateIds.length === 1 ? '' : 's'}!`
      )
      window.dispatchEvent(new CustomEvent('transaction-updated'))
      fetchTransactions()
    } catch {
      setError('Unable to deduplicate transactions right now.')
    } finally {
      setMergingDups(false)
    }
  }

  return (
    <Layout title="Transactions">
      <PageHeader
        title="Transactions"
        description="Unified ledger for income, operating expenses, transfers, statements, and categories"
        actions={
          workspaceTab === 'ledger' && (
            <>
              <button
                type="button"
                onClick={() => setShowAdd(true)}
                className="btn-primary text-xs sm:text-sm inline-flex items-center gap-1.5"
              >
                <Plus className="h-4 w-4" /> Add Transaction
              </button>

              <ToolsMenu
                label="Import"
                icon={Upload}
                items={[
                  {
                    label: 'CSV / Bank Statement',
                    hint: 'Batch import CSV or XLS rows',
                    icon: FileText,
                    onClick: () => setShowImportModal(true),
                  },
                  {
                    label: 'SMS / UPI Alert Parser',
                    hint: 'Paste bank & UPI alerts',
                    icon: Smartphone,
                    onClick: () => setShowSmsModal(true),
                  },
                  {
                    label: 'Receipt OCR & Statements',
                    hint: 'Switch to document parser tab',
                    icon: Upload,
                    onClick: () => handleWorkspaceTab('statements'),
                  },
                ]}
              />

              <ToolsMenu
                label="Tools"
                items={[
                  {
                    label: 'Merchant Analytics',
                    hint: 'Top vendors & average ticket',
                    icon: Store,
                    onClick: () => setShowMerchantModal(true),
                  },
                  {
                    label: mergingDups ? 'Merging Duplicates...' : 'Merge Duplicates',
                    hint: 'Scan & deduplicate exact copies',
                    icon: GitMerge,
                    disabled: mergingDups,
                    onClick: handleMergeDuplicateTransactions,
                  },
                  {
                    label: 'Audit & Webhooks',
                    hint: 'Security trail & webhooks',
                    icon: ShieldCheck,
                    onClick: () => setShowAuditModal(true),
                  },
                  { divider: true },
                  {
                    label: 'Manage Categories',
                    icon: Tag,
                    onClick: () => setShowCat(true),
                  },
                  {
                    label: 'Payment Methods',
                    icon: CreditCard,
                    onClick: () => setShowMethods(true),
                  },
                ]}
              />
            </>
          )
        }
      />

      <TabNavigation
        tabs={WORKSPACE_TABS}
        activeTab={workspaceTab}
        onChange={handleWorkspaceTab}
        ariaLabel="Transaction workspace views"
      />

      {workspaceTab === 'archive' ? (
        <Suspense fallback={<LoadingSpinner text="Loading historical archive..." />}>
          <PastExpenses isEmbedded />
        </Suspense>
      ) : workspaceTab === 'statements' ? (
        <Suspense fallback={<LoadingSpinner text="Loading statement parser..." />}>
          <Statements isEmbedded />
        </Suspense>
      ) : (
        <>
          {error && (
            <div className="mb-4">
              <ErrorState message={error} onRetry={fetchTransactions} />
            </div>
          )}
          {success && (
            <div
              className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-[#15803D] dark:text-emerald-300 text-sm px-4 py-3 rounded-xl mb-4"
              role="status"
            >
              {success}
            </div>
          )}

          {/* Unified Compact FilterBar */}
          <div className="card p-3.5 sm:p-4 mb-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 items-center">
              <SearchInput
                value={searchQuery}
                onChange={(val) => {
                  setPage(1)
                  setSearchQuery(val)
                }}
                placeholder="Search notes or exact amount..."
                ariaLabel="Search transactions"
                className="lg:col-span-4"
              />

              <select
                name="type"
                aria-label="Filter by transaction type"
                className="input-field py-1.5 text-xs sm:text-sm lg:col-span-2"
                value={filters.type}
                onChange={handleFilterChange}
              >
                <option value="">All Types</option>
                <option value="expense">Expense</option>
                <option value="income">Income</option>
                <option value="savings">Transfer / Savings</option>
                <option value="debit">Debit</option>
              </select>

              <select
                name="category_id"
                aria-label="Filter by category"
                className="input-field py-1.5 text-xs sm:text-sm lg:col-span-2"
                value={filters.category_id}
                onChange={handleFilterChange}
              >
                <option value="">All Categories</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.type})
                  </option>
                ))}
              </select>

              <select
                name="payment_method_id"
                aria-label="Filter by payment method"
                className="input-field py-1.5 text-xs sm:text-sm lg:col-span-2"
                value={filters.payment_method_id}
                onChange={handleFilterChange}
              >
                <option value="">All Accounts</option>
                {paymentMethods.map((pm) => (
                  <option key={pm.id} value={pm.id}>
                    {pm.name}
                  </option>
                ))}
              </select>

              <div className="flex items-center gap-2 lg:col-span-2">
                <select
                  aria-label="Sort transactions"
                  className="input-field py-1.5 text-xs flex-1"
                  value={sortBy}
                  onChange={(e) => {
                    setPage(1)
                    setSortBy(e.target.value)
                  }}
                >
                  <option value="date_desc">Newest first</option>
                  <option value="date_asc">Oldest first</option>
                  <option value="amount_desc">Highest amount</option>
                  <option value="amount_asc">Lowest amount</option>
                </select>

                <button
                  type="button"
                  onClick={() => setShowDateFilters((d) => !d)}
                  aria-expanded={showDateFilters}
                  aria-label="Toggle date range filter"
                  title="Date range filter"
                  className={`p-2 rounded-xl border transition-colors ${
                    showDateFilters || filters.start_date || filters.end_date
                      ? 'border-[#4F46E5] bg-indigo-50 dark:bg-indigo-950/60 text-[#4F46E5] dark:text-indigo-300'
                      : 'border-[#E2E8F0] dark:border-[#334155] text-[#64748B] dark:text-[#94A3B8] hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <Calendar className="h-4 w-4" />
                </button>
              </div>
            </div>

            {(showDateFilters || filters.start_date || filters.end_date || hasFilters) && (
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1.5">
                    <label htmlFor="tx-filter-start" className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                      From
                    </label>
                    <input
                      id="tx-filter-start"
                      type="date"
                      name="start_date"
                      className="input-field text-xs py-1 px-2 w-auto"
                      value={filters.start_date}
                      onChange={handleFilterChange}
                    />
                  </div>
                  <div className="flex items-center gap-1.5">
                    <label htmlFor="tx-filter-end" className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                      To
                    </label>
                    <input
                      id="tx-filter-end"
                      type="date"
                      name="end_date"
                      className="input-field text-xs py-1 px-2 w-auto"
                      value={filters.end_date}
                      onChange={handleFilterChange}
                    />
                  </div>
                </div>

                {hasFilters && (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="btn-secondary text-xs py-1 px-2.5 inline-flex items-center gap-1"
                  >
                    <X className="h-3.5 w-3.5" /> Reset Filters
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Transaction List */}
          <div className="card">
            {loading ? (
              <SkeletonTable rows={8} />
            ) : (
              <TransactionList
                transactions={transactions}
                onEdit={setEditTarget}
                onDelete={handleDelete}
              />
            )}
          </div>

          {/* Pagination Controls */}
          {!loading && totalCount > PAGE_SIZE && (
            <div className="flex items-center justify-between px-1 py-3">
              <p className="text-xs text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                Showing {((page - 1) * PAGE_SIZE) + 1}–{Math.min(page * PAGE_SIZE, totalCount)} of {totalCount} transactions
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page === 1}
                  aria-label="Previous page"
                  className="p-1.5 rounded-lg border border-[#E2E8F0] dark:border-[#334155] text-[#64748B] dark:text-[#94A3B8] hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <span className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC] tabular-nums">
                  Page {page} of {Math.ceil(totalCount / PAGE_SIZE)}
                </span>
                <button
                  type="button"
                  onClick={() => setPage((p) => Math.min(Math.ceil(totalCount / PAGE_SIZE), p + 1))}
                  disabled={page >= Math.ceil(totalCount / PAGE_SIZE)}
                  aria-label="Next page"
                  className="p-1.5 rounded-lg border border-[#E2E8F0] dark:border-[#334155] text-[#64748B] dark:text-[#94A3B8] hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

          <Modal isOpen={showAdd} onClose={() => setShowAdd(false)} title="Add Transaction">
            <TransactionForm onSuccess={handleFormSuccess} onCancel={() => setShowAdd(false)} />
          </Modal>

          <Modal isOpen={!!editTarget} onClose={() => setEditTarget(null)} title="Edit Transaction">
            {editTarget && (
              <TransactionForm
                editData={editTarget}
                onSuccess={handleFormSuccess}
                onCancel={() => setEditTarget(null)}
              />
            )}
          </Modal>

          <Modal
            isOpen={showCat}
            onClose={() => {
              setShowCat(false)
              fetchFiltersData()
            }}
            title="Manage Categories"
            maxWidth="max-w-xl"
          >
            <CategoryManager onAdminRequest={() => setShowAdminLock(true)} />
          </Modal>

          <Modal
            isOpen={showMethods}
            onClose={() => {
              setShowMethods(false)
              fetchFiltersData()
            }}
            title="Manage Payment Methods"
            maxWidth="max-w-xl"
          >
            <PaymentMethodManager onAdminRequest={() => setShowAdminLock(true)} />
          </Modal>

          <Suspense fallback={null}>
            <AdminLockModal isOpen={showAdminLock} onClose={() => setShowAdminLock(false)} />
          </Suspense>

          <Suspense fallback={null}>
            {showImportModal && (
              <StatementImportModal
                isOpen={showImportModal}
                onClose={() => setShowImportModal(false)}
                onImportSuccess={handleBatchImport}
                categories={categories}
                paymentMethods={paymentMethods}
              />
            )}

            {showSmsModal && (
              <SmsUpiParserModal
                isOpen={showSmsModal}
                onClose={() => setShowSmsModal(false)}
                onTransactionsImported={() => {
                  fetchTransactions()
                  setSuccess('Bank SMS & UPI transactions successfully imported!')
                  setTimeout(() => setSuccess(''), 4000)
                }}
              />
            )}

            {showMerchantModal && (
              <MerchantAnalyticsModal
                isOpen={showMerchantModal}
                onClose={() => setShowMerchantModal(false)}
                transactions={transactions}
              />
            )}

            {showAuditModal && (
              <AuditLogModal
                isOpen={showAuditModal}
                onClose={() => setShowAuditModal(false)}
                transactions={transactions}
              />
            )}
          </Suspense>
        </>
      )}
    </Layout>
  )
}
