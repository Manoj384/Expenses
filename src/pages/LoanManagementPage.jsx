import { useState, useEffect, useCallback, useMemo, lazy, Suspense } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  LayoutDashboard,
  Landmark,
  CalendarClock,
  ReceiptIndianRupee,
  Zap,
  StickyNote,
  BarChart2,
  Plus,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react'
import Layout from '../components/Layout'
import LoadingSpinner from '../components/LoadingSpinner'
import { PageHeader, TabNavigation } from '../components/DesignSystem'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import {
  fetchLoanWorkspaceData,
  fetchUserExpenseTransactionsForLinking,
  saveLoanRecord,
  replaceUnlockedInstallments,
  updateInstallmentStatus,
  recordLoanEmiPaymentRpc,
  deleteLoanEmiPaymentRpc,
  saveLoanExpenseWithReceipt,
  deleteLoanExpenseRecord,
  recordLoanPrepaymentRpc,
  deleteLoanPrepaymentRpc,
  deleteLoanRecordRpc,
  uploadAndSaveProtectedLoanDocument,
  deleteProtectedLoanDocumentAndFile,
  saveLoanNoteWithAttachments,
  deleteLoanNoteRecord,
} from '../features/loans/api/loanRepository'
import {
  generateAmortizationSchedule,
  mergeScheduleWithHistory,
  calculateLoanDashboardMetrics,
} from '../features/loans/utils/loanCalculations'
import { today } from '../utils/dateUtils'
import MyLoansTab from '../features/loans/components/MyLoansTab'
import EmiScheduleTab from '../features/loans/components/EmiScheduleTab'
import LoanExpensesTab from '../features/loans/components/LoanExpensesTab'
import PrepaymentsTab from '../features/loans/components/PrepaymentsTab'
import LoanNotesTab from '../features/loans/components/LoanNotesTab'
import LoanReportsTab from '../features/loans/components/LoanReportsTab'
import LoanFormModal from '../features/loans/components/LoanFormModal'

const LoanDashboardTab = lazy(() => import('../features/loans/components/LoanDashboardTab'))

const TABS = [
  { id: 'dashboard', label: 'Loan Dashboard', icon: LayoutDashboard },
  { id: 'loans', label: 'My Loans', icon: Landmark },
  { id: 'schedule', label: 'EMI Schedule', icon: CalendarClock },
  { id: 'expenses', label: 'Loan Expenses & Charges', icon: ReceiptIndianRupee },
  { id: 'prepayments', label: 'Prepayments', icon: Zap },
  { id: 'notes', label: 'Notes', icon: StickyNote },
  { id: 'reports', label: 'Reports & Analytics', icon: BarChart2 },
]

export default function LoanManagementPage() {
  const { user } = useAuth()
  const toast = useToast()
  const [searchParams, setSearchParams] = useSearchParams()
  const urlTab = searchParams.get('tab')
  const [activeTab, setActiveTab] = useState(
    urlTab && TABS.some((t) => t.id === urlTab) ? urlTab : 'dashboard'
  )

  const [data, setData] = useState({
    loans: [],
    installments: [],
    payments: [],
    expenses: [],
    prepayments: [],
    interestHistory: [],
    documents: [],
    notes: [],
    notesSchemaPending: false,
  })
  const [linkableTxns, setLinkableTxns] = useState([])
  const [loading, setLoading] = useState(true)
  const [schemaPending, setSchemaPending] = useState(false)
  const [loadError, setLoadError] = useState('')

  const [selectedLoanId, setSelectedLoanId] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')

  const [showLoanModal, setShowLoanModal] = useState(false)
  const [editingLoan, setEditingLoan] = useState(null)
  const [savingLoan, setSavingLoan] = useState(false)

  useEffect(() => {
    if (urlTab && TABS.some((t) => t.id === urlTab)) {
      setActiveTab(urlTab)
    }
  }, [urlTab])

  const loadAll = useCallback(async () => {
    if (!user?.id) return
    setLoading(true)
    setLoadError('')
    setSchemaPending(false)
    try {
      const [workspace, txns] = await Promise.all([
        fetchLoanWorkspaceData(user.id),
        fetchUserExpenseTransactionsForLinking(user.id),
      ])
      setData(workspace)
      setLinkableTxns(txns)
    } catch (err) {
      if (err?.isSchemaPending) {
        setSchemaPending(true)
      } else {
        setLoadError(err?.message || 'Unable to load Loan Management data.')
      }
    } finally {
      setLoading(false)
    }
  }, [user?.id])

  useEffect(() => {
    loadAll()
  }, [loadAll])

  const metrics = useMemo(
    () =>
      calculateLoanDashboardMetrics({
        ...data,
        selectedLoanId,
        statusFilter,
        dateFrom,
        dateTo,
      }),
    [data, selectedLoanId, statusFilter, dateFrom, dateTo]
  )

  const handleSelectTab = (tabId) => {
    setActiveTab(tabId)
    setSearchParams({ tab: tabId }, { replace: true })
  }

  const regenerateFutureSchedule = async (loanRow, existingInstallments = []) => {
    if (!loanRow || Number(loanRow.current_principal) <= 0) {
      await replaceUnlockedInstallments({ userId: user.id, loanId: loanRow.id, newInstallments: [] })
      return
    }
    const locked = existingInstallments.filter(
      (i) => i.loan_id === loanRow.id && (i.is_historical_locked || i.payment_status === 'paid' || i.payment_status === 'partial')
    )
    const remainingMonths = Math.max(1, Number(loanRow.tenure_months || 12) - locked.length)
    const future = generateAmortizationSchedule(loanRow, {
      openingBalance: locked.length > 0 ? loanRow.current_principal : loanRow.disbursed_amount,
      remainingMonths,
      startDate: locked.length > 0 ? today() : loanRow.emi_start_date,
    })
    const merged = mergeScheduleWithHistory(locked, future.installments)
    const onlyFuture = merged.slice(locked.length)
    await replaceUnlockedInstallments({ userId: user.id, loanId: loanRow.id, newInstallments: onlyFuture })
  }

  const handleSaveLoan = async (payload, agreementFile) => {
    setSavingLoan(true)
    try {
      const savedLoan = await saveLoanRecord({
        userId: user.id,
        editLoanId: editingLoan?.id || null,
        payload,
      })

      await regenerateFutureSchedule(savedLoan, data.installments)

      if (agreementFile && !editingLoan) {
        await uploadAndSaveProtectedLoanDocument({
          userId: user.id,
          loanId: savedLoan.id,
          file: agreementFile,
          documentType: 'agreement',
        })
      }

      toast.success(editingLoan ? 'Loan updated and future schedule refreshed.' : 'Loan created with full amortization schedule.')
      setShowLoanModal(false)
      setEditingLoan(null)
      await loadAll()
    } finally {
      setSavingLoan(false)
    }
  }

  const handleArchiveLoan = async (loanId) => {
    await deleteLoanRecordRpc({ loanId, archiveOnly: true })
    toast.info('Loan archived. Historical records remain preserved.')
    await loadAll()
  }

  const handleDeleteLoan = async (loanId) => {
    const res = await deleteLoanRecordRpc({ loanId, archiveOnly: false })
    toast.info(`Loan deleted${res?.deletedLinkedTransactions ? ` along with ${res.deletedLinkedTransactions} linked transaction(s)` : ''}.`)
    await loadAll()
  }

  const handleRecordPayment = async (params) => {
    await recordLoanEmiPaymentRpc(params)
    toast.success('EMI payment recorded atomically.')
    await loadAll()
  }

  const handleUpdateInstallmentStatus = async (installmentId, paymentStatus) => {
    await updateInstallmentStatus({ userId: user.id, installmentId, paymentStatus })
    toast.info(`Installment marked as ${paymentStatus}.`)
    await loadAll()
  }

  const handleDeletePayment = async (paymentId) => {
    await deleteLoanEmiPaymentRpc(paymentId)
    toast.info('EMI payment reverted and principal restored.')
    await loadAll()
  }

  const handleSaveExpense = async ({ receiptFile, ...params }) => {
    await saveLoanExpenseWithReceipt({ userId: user.id, receiptFile, ...params })
    toast.success(
      receiptFile
        ? 'Loan charge saved with protected receipt image/PDF.'
        : params.editExpenseId
          ? 'Loan charge updated.'
          : 'Loan expense recorded.'
    )
    await loadAll()
  }

  const handleDeleteExpense = async (expenseId) => {
    await deleteLoanExpenseRecord({ userId: user.id, expenseId })
    toast.info('Loan charge deleted.')
    await loadAll()
  }

  const handleRecordPrepayment = async (params) => {
    const res = await recordLoanPrepaymentRpc(params)
    if (res?.loan) {
      await regenerateFutureSchedule(res.loan, data.installments)
    }
    toast.success('Prepayment recorded and future schedule updated.')
    await loadAll()
  }

  const handleDeletePrepayment = async (prepaymentId) => {
    const res = await deleteLoanPrepaymentRpc(prepaymentId)
    if (res?.loan) {
      await regenerateFutureSchedule(res.loan, data.installments)
    }
    toast.info('Prepayment reverted and principal restored.')
    await loadAll()
  }

  const handleSaveNote = async ({ editNoteId, payload, files = [] }) => {
    await saveLoanNoteWithAttachments({ userId: user.id, editNoteId, payload, files })
    toast.success(
      files.length > 0
        ? `Note saved with ${files.length} permanently protected attachment(s).`
        : editNoteId
          ? 'Note updated safely (existing files preserved).'
          : 'Note saved.'
    )
    await loadAll()
  }

  const handleDeleteNote = async (noteId) => {
    await deleteLoanNoteRecord({ userId: user.id, noteId })
    toast.info('Note removed.')
    await loadAll()
  }

  const handleDeleteProtectedDoc = async (doc, confirmPhrase) => {
    await deleteProtectedLoanDocumentAndFile({ documentId: doc.id, confirmPhrase })
    toast.info(`Deleted protected attachment "${doc.document_name}".`)
    await loadAll()
  }

  return (
    <Layout title="Loan Management">
      <div className="space-y-5 pb-20 sm:pb-6">
        <PageHeader
          title="Loan Management"
          description="Track home, personal, vehicle & education loans, EMI schedules, processing fees, GST, prepayments, and floating-rate changes."
          actions={
            <button
              type="button"
              data-testid="add-loan-btn"
              onClick={() => {
                setEditingLoan(null)
                setShowLoanModal(true)
              }}
              className="btn-primary text-sm px-4 py-2.5 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add Loan</span>
            </button>
          }
        />

        {schemaPending && (
          <div role="alert" className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">Database migration required</p>
              <p className="mt-0.5 opacity-90">
                Run <code>supabase/migrations/018_loan_management.sql</code> in Supabase Dashboard → SQL Editor to create the Loan Management tables, private document bucket, RLS policies, and atomic RPCs.
              </p>
            </div>
          </div>
        )}

        {loadError && (
          <div role="alert" className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-200 flex items-center justify-between gap-3">
            <span>{loadError}</span>
            <button type="button" onClick={loadAll} className="btn-secondary text-xs px-3 py-1.5 inline-flex items-center gap-1 cursor-pointer">
              <RefreshCw className="w-3.5 h-3.5" /> Retry
            </button>
          </div>
        )}

        <TabNavigation
          tabs={TABS}
          activeTab={activeTab}
          onChange={handleSelectTab}
          ariaLabel="Loan management sections"
        />

        {loading ? (
          <div className="py-12">
            <LoadingSpinner text="Loading loan portfolio..." />
          </div>
        ) : (
          <>
            {activeTab === 'dashboard' && (
              <Suspense fallback={<LoadingSpinner text="Loading dashboard charts..." />}>
                <LoanDashboardTab
                  loans={data.loans}
                  metrics={metrics}
                  selectedLoanId={selectedLoanId}
                  setSelectedLoanId={setSelectedLoanId}
                  statusFilter={statusFilter}
                  setStatusFilter={setStatusFilter}
                  dateFrom={dateFrom}
                  setDateFrom={setDateFrom}
                  dateTo={dateTo}
                  setDateTo={setDateTo}
                  onOpenAddLoan={() => {
                    setEditingLoan(null)
                    setShowLoanModal(true)
                  }}
                />
              </Suspense>
            )}

            {activeTab === 'loans' && (
              <MyLoansTab
                loans={data.loans}
                installments={data.installments}
                expenses={data.expenses}
                onOpenAddLoan={() => {
                  setEditingLoan(null)
                  setShowLoanModal(true)
                }}
                onEditLoan={(loan) => {
                  setEditingLoan(loan)
                  setShowLoanModal(true)
                }}
                onArchiveLoan={handleArchiveLoan}
                onDeleteLoan={handleDeleteLoan}
              />
            )}

            {activeTab === 'schedule' && (
              <EmiScheduleTab
                loans={data.loans}
                installments={data.installments}
                payments={data.payments}
                onRecordPayment={handleRecordPayment}
                onUpdateStatus={handleUpdateInstallmentStatus}
                onDeletePayment={handleDeletePayment}
              />
            )}

            {activeTab === 'expenses' && (
              <LoanExpensesTab
                loans={data.loans}
                expenses={data.expenses}
                linkableTransactions={linkableTxns}
                onSaveExpense={handleSaveExpense}
                onDeleteExpense={handleDeleteExpense}
              />
            )}

            {activeTab === 'prepayments' && (
              <PrepaymentsTab
                loans={data.loans}
                installments={data.installments}
                prepayments={data.prepayments}
                onRecordPrepayment={handleRecordPrepayment}
                onDeletePrepayment={handleDeletePrepayment}
              />
            )}

            {activeTab === 'notes' && (
              <LoanNotesTab
                loans={data.loans}
                notes={data.notes}
                documents={data.documents}
                notesSchemaPending={data.notesSchemaPending}
                onSaveNote={handleSaveNote}
                onDeleteNote={handleDeleteNote}
                onDeleteProtectedDoc={handleDeleteProtectedDoc}
              />
            )}

            {activeTab === 'reports' && (
              <LoanReportsTab
                loans={data.loans}
                installments={data.installments}
                payments={data.payments}
                expenses={data.expenses}
                prepayments={data.prepayments}
              />
            )}
          </>
        )}
      </div>

      <LoanFormModal
        isOpen={showLoanModal}
        editingLoan={editingLoan}
        saving={savingLoan}
        onClose={() => !savingLoan && setShowLoanModal(false)}
        onSave={handleSaveLoan}
      />
    </Layout>
  )
}
