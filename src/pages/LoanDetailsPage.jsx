import { useState, useEffect, useCallback, useMemo } from 'react'
import { useParams, useSearchParams, Link } from 'react-router-dom'
import {
  ArrowLeft,
  LayoutDashboard,
  CalendarClock,
  CreditCard,
  ReceiptIndianRupee,
  Zap,
  StickyNote,
  Percent,
  FileText,
  Edit3,
  Trash2,
} from 'lucide-react'
import Layout from '../components/Layout'
import LoadingSpinner from '../components/LoadingSpinner'
import ConfirmDialog from '../components/ConfirmDialog'
import { TabNavigation } from '../components/DesignSystem'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { formatCurrency } from '../utils/formatCurrency'
import { formatDate, today } from '../utils/dateUtils'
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
  recordLoanInterestChangeRpc,
  deleteLoanInterestHistoryRecord,
  uploadAndSaveProtectedLoanDocument,
  deleteProtectedLoanDocumentAndFile,
  saveLoanNoteWithAttachments,
  deleteLoanNoteRecord,
} from '../features/loans/api/loanRepository'
import {
  calculateLoanProgress,
  calculateLoanExpenseSummary,
  generateAmortizationSchedule,
  mergeScheduleWithHistory,
} from '../features/loans/utils/loanCalculations'
import { getLoanTypeLabel, getLoanStatusMeta } from '../features/loans/utils/loanConstants'
import EmiScheduleTab from '../features/loans/components/EmiScheduleTab'
import LoanExpensesTab from '../features/loans/components/LoanExpensesTab'
import PrepaymentsTab from '../features/loans/components/PrepaymentsTab'
import LoanNotesTab from '../features/loans/components/LoanNotesTab'
import { InterestHistoryPanel, LoanDocumentsPanel } from '../features/loans/components/InterestAndDocsPanels'
import LoanFormModal from '../features/loans/components/LoanFormModal'

const DETAIL_TABS = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'schedule', label: 'EMI Schedule', icon: CalendarClock },
  { id: 'payments', label: 'Payments', icon: CreditCard },
  { id: 'expenses', label: 'Expenses & Charges', icon: ReceiptIndianRupee },
  { id: 'prepayments', label: 'Prepayments', icon: Zap },
  { id: 'notes', label: 'Notes', icon: StickyNote },
  { id: 'interest', label: 'Interest History', icon: Percent },
  { id: 'documents', label: 'Documents', icon: FileText },
]

export default function LoanDetailsPage() {
  const { loanId } = useParams()
  const [searchParams, setSearchParams] = useSearchParams()
  const { user } = useAuth()
  const toast = useToast()

  const urlTab = searchParams.get('tab')
  const [activeTab, setActiveTab] = useState(
    urlTab && DETAIL_TABS.some((t) => t.id === urlTab) ? urlTab : 'overview'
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
  const [showEditModal, setShowEditModal] = useState(false)
  const [savingEdit, setSavingEdit] = useState(false)
  const [deletePayTarget, setDeletePayTarget] = useState(null)

  const loadAll = useCallback(async () => {
    if (!user?.id) return
    setLoading(true)
    try {
      const [ws, txns] = await Promise.all([
        fetchLoanWorkspaceData(user.id),
        fetchUserExpenseTransactionsForLinking(user.id),
      ])
      setData(ws)
      setLinkableTxns(txns)
    } catch (err) {
      toast.error(err?.message || 'Could not load loan details.')
    } finally {
      setLoading(false)
    }
  }, [user?.id, toast])

  useEffect(() => {
    loadAll()
  }, [loadAll])

  const loan = useMemo(() => data.loans.find((l) => l.id === loanId) || null, [data.loans, loanId])
  const loanInstallments = useMemo(() => data.installments.filter((i) => i.loan_id === loanId), [data.installments, loanId])
  const loanPayments = useMemo(() => data.payments.filter((p) => p.loan_id === loanId), [data.payments, loanId])
  const loanExpenses = useMemo(() => data.expenses.filter((e) => e.loan_id === loanId), [data.expenses, loanId])
  const loanPrepayments = useMemo(() => data.prepayments.filter((p) => p.loan_id === loanId), [data.prepayments, loanId])
  const loanHistory = useMemo(() => data.interestHistory.filter((h) => h.loan_id === loanId), [data.interestHistory, loanId])
  const loanDocs = useMemo(() => data.documents.filter((d) => d.loan_id === loanId), [data.documents, loanId])
  const loanNotes = useMemo(() => (data.notes || []).filter((n) => n.loan_id === loanId), [data.notes, loanId])

  const expSummary = useMemo(() => calculateLoanExpenseSummary(loan, loanExpenses), [loan, loanExpenses])
  const progress = useMemo(() => calculateLoanProgress(loan), [loan])

  const totalInterestPaid = useMemo(
    () => loanPayments.reduce((s, p) => s + Number(p.interest_paid || 0), 0),
    [loanPayments]
  )

  const nextInstallment = useMemo(
    () =>
      loanInstallments
        .filter((i) => i.payment_status !== 'paid' && i.payment_status !== 'skipped')
        .sort((a, b) => a.due_date.localeCompare(b.due_date))[0] || null,
    [loanInstallments]
  )

  const timeline = useMemo(() => {
    const items = [
      ...loanPayments.map((p) => ({
        id: `pay-${p.id}`,
        date: p.payment_date,
        label: `EMI Payment • ${formatCurrency(p.amount_paid)}`,
        sub: `Principal ${formatCurrency(p.principal_paid)} • Interest ${formatCurrency(p.interest_paid)}`,
        tone: 'emerald',
      })),
      ...loanPrepayments.map((p) => ({
        id: `prep-${p.id}`,
        date: p.payment_date,
        label: `Prepayment • ${formatCurrency(p.amount)}`,
        sub: `Est. interest saved ${formatCurrency(p.interest_saved)} (${p.adjustment_type.replace(/_/g, ' ')})`,
        tone: 'indigo',
      })),
      ...loanExpenses.map((e) => ({
        id: `exp-${e.id}`,
        date: e.expense_date,
        label: `Charge: ${e.expense_category} • ${formatCurrency(Number(e.amount) + Number(e.tax_amount || 0))}`,
        sub: e.description || e.payment_source.replace(/_/g, ' '),
        tone: 'rose',
      })),
      ...loanHistory.map((h) => ({
        id: `rate-${h.id}`,
        date: h.effective_date,
        label: `Rate Changed: ${h.previous_rate}% → ${h.new_rate}%`,
        sub: h.bank_reference || 'Floating rate revision',
        tone: 'amber',
      })),
    ]
    return items.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))
  }, [loanPayments, loanPrepayments, loanExpenses, loanHistory])

  const regenerateFuture = async (loanRow) => {
    if (!loanRow) return
    const locked = loanInstallments.filter(
      (i) => i.is_historical_locked || i.payment_status === 'paid' || i.payment_status === 'partial'
    )
    const remainingMonths = Math.max(1, Number(loanRow.tenure_months || 12) - locked.length)
    const future = generateAmortizationSchedule(loanRow, {
      openingBalance: locked.length > 0 ? loanRow.current_principal : loanRow.disbursed_amount,
      remainingMonths,
      startDate: locked.length > 0 ? today() : loanRow.emi_start_date,
    })
    const merged = mergeScheduleWithHistory(locked, future.installments)
    await replaceUnlockedInstallments({ userId: user.id, loanId: loanRow.id, newInstallments: merged.slice(locked.length) })
  }

  if (loading) {
    return (
      <Layout title="Loan Details">
        <div className="py-16"><LoadingSpinner text="Loading loan details..." /></div>
      </Layout>
    )
  }

  if (!loan) {
    return (
      <Layout title="Loan Not Found">
        <div className="card p-8 text-center space-y-3">
          <p className="text-sm text-slate-600 dark:text-slate-300">This loan could not be found or you do not have access.</p>
          <Link to="/loans" className="btn-primary text-xs px-4 py-2 inline-flex items-center gap-1.5">
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Loan Management
          </Link>
        </div>
      </Layout>
    )
  }

  const statusMeta = getLoanStatusMeta(loan.status)

  return (
    <Layout title={loan.loan_name}>
      <div className="space-y-5 pb-20 sm:pb-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <Link to="/loans" className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline mb-1.5">
              <ArrowLeft className="w-3.5 h-3.5" /> Back to Loan Management
            </Link>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100">{loan.loan_name}</h1>
              <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-semibold">
                {getLoanTypeLabel(loan.loan_type)}
              </span>
              <span className={`px-2 py-0.5 rounded-md border text-xs font-semibold ${statusMeta.badgeClass}`}>
                {statusMeta.label}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {loan.lender_name} {loan.account_reference ? `• Ref: ${loan.account_reference}` : ''} • {loan.interest_rate}% ({loan.interest_type})
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowEditModal(true)}
            className="btn-secondary text-xs px-3.5 py-2 inline-flex items-center gap-1.5 cursor-pointer self-start sm:self-center"
          >
            <Edit3 className="w-3.5 h-3.5" /> Edit Loan
          </button>
        </div>

        <TabNavigation
          tabs={DETAIL_TABS}
          activeTab={activeTab}
          onChange={(t) => {
            setActiveTab(t)
            setSearchParams({ tab: t }, { replace: true })
          }}
          ariaLabel="Loan detail sections"
        />

        {activeTab === 'overview' && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <Stat label="Original Sanctioned" value={formatCurrency(loan.sanctioned_amount)} />
              <Stat label="Net Disbursed Received" value={formatCurrency(expSummary.netCashReceived)} sub={`Disbursed: ${formatCurrency(loan.disbursed_amount)}`} />
              <Stat label="Current Principal" value={formatCurrency(loan.current_principal)} highlight="indigo" />
              <Stat label="Monthly EMI" value={formatCurrency(loan.emi_amount)} sub={`Due day ${loan.due_day}`} />
              <Stat label="Total Principal Paid" value={formatCurrency(progress.repaid)} highlight="emerald" />
              <Stat label="Total Interest Paid" value={formatCurrency(totalInterestPaid)} highlight="amber" />
              <Stat label="Additional Charges" value={formatCurrency(expSummary.totalAdditionalExpenses)} highlight="rose" />
              <Stat label="Next / Completion" value={nextInstallment ? formatDate(nextInstallment.due_date) : 'Paid Off'} sub={loan.end_date ? `Target: ${formatDate(loan.end_date)}` : `${loan.tenure_months} mo tenure`} />
            </div>

            <div className="card space-y-2">
              <div className="flex justify-between text-xs font-semibold">
                <span>Repayment Progress</span>
                <span className="tabular-nums">{progress.pct}% ({formatCurrency(progress.repaid)} repaid)</span>
              </div>
              <div className="h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div className="h-full rounded-full bg-indigo-600 transition-all" style={{ width: `${progress.pct}%` }} />
              </div>
            </div>

            <div className="card space-y-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Activity Timeline</h3>
              {timeline.length === 0 ? (
                <p className="text-xs text-slate-400 py-4 text-center">No payments, charges, prepayments, or rate revisions recorded yet.</p>
              ) : (
                <div className="space-y-3 border-l-2 border-slate-200 dark:border-slate-700 pl-4 ml-1">
                  {timeline.slice(0, 15).map((item) => (
                    <div key={item.id} className="relative text-xs">
                      <span className="w-2.5 h-2.5 rounded-full bg-indigo-500 absolute -left-[21px] top-1 ring-2 ring-white dark:ring-slate-900" />
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">{item.label}</span>
                        <span className="text-[11px] text-slate-400">{formatDate(item.date)}</span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{item.sub}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'schedule' && (
          <EmiScheduleTab
            loans={data.loans}
            selectedLoan={loan}
            installments={data.installments}
            payments={data.payments}
            showLoanSelector={false}
            onRecordPayment={async (params) => {
              await recordLoanEmiPaymentRpc(params)
              toast.success('EMI payment recorded.')
              await loadAll()
            }}
            onUpdateStatus={async (id, status) => {
              await updateInstallmentStatus({ userId: user.id, installmentId: id, paymentStatus: status })
              toast.info(`Installment marked ${status}.`)
              await loadAll()
            }}
            onDeletePayment={async (id) => {
              await deleteLoanEmiPaymentRpc(id)
              toast.info('Payment reverted.')
              await loadAll()
            }}
          />
        )}

        {activeTab === 'payments' && (
          <div className="card p-0 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">All EMI Payments ({loanPayments.length})</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/80 text-slate-500 uppercase text-[11px]">
                  <tr>
                    <th className="py-2.5 px-3">Date</th>
                    <th className="py-2.5 px-3 text-right">Amount</th>
                    <th className="py-2.5 px-3 text-right">Principal</th>
                    <th className="py-2.5 px-3 text-right">Interest</th>
                    <th className="py-2.5 px-3 text-right">Late Fee</th>
                    <th className="py-2.5 px-3">Reference</th>
                    <th className="py-2.5 px-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {loanPayments.length === 0 ? (
                    <tr><td colSpan={7} className="py-8 text-center text-slate-400">No payments logged yet. Use the EMI Schedule tab to record payments.</td></tr>
                  ) : (
                    loanPayments.map((p) => (
                      <tr key={p.id}>
                        <td className="py-2.5 px-3">{formatDate(p.payment_date)}</td>
                        <td className="py-2.5 px-3 text-right font-bold tabular-nums">{formatCurrency(p.amount_paid)}</td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-indigo-700 dark:text-indigo-400">{formatCurrency(p.principal_paid)}</td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-amber-700 dark:text-amber-400">{formatCurrency(p.interest_paid)}</td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-rose-600">{Number(p.late_fee) > 0 ? formatCurrency(p.late_fee) : '—'}</td>
                        <td className="py-2.5 px-3 text-slate-500">{p.payment_reference || p.notes || '—'}</td>
                        <td className="py-2.5 px-3 text-right">
                          <button type="button" onClick={() => setDeletePayTarget(p)} className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer" aria-label="Revert payment">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeTab === 'expenses' && (
          <LoanExpensesTab
            loans={data.loans}
            selectedLoan={loan}
            expenses={data.expenses}
            linkableTransactions={linkableTxns}
            onSaveExpense={async ({ receiptFile, ...params }) => {
              await saveLoanExpenseWithReceipt({ userId: user.id, receiptFile, ...params })
              toast.success(receiptFile ? 'Loan charge saved with protected receipt.' : 'Loan charge saved.')
              await loadAll()
            }}
            onDeleteExpense={async (expenseId) => {
              await deleteLoanExpenseRecord({ userId: user.id, expenseId })
              toast.info('Loan charge deleted.')
              await loadAll()
            }}
          />
        )}

        {activeTab === 'prepayments' && (
          <PrepaymentsTab
            loans={data.loans}
            selectedLoan={loan}
            installments={data.installments}
            prepayments={data.prepayments}
            onRecordPrepayment={async (params) => {
              const res = await recordLoanPrepaymentRpc(params)
              if (res?.loan) await regenerateFuture(res.loan)
              toast.success('Prepayment recorded.')
              await loadAll()
            }}
            onDeletePrepayment={async (prepaymentId) => {
              const res = await deleteLoanPrepaymentRpc(prepaymentId)
              if (res?.loan) await regenerateFuture(res.loan)
              toast.info('Prepayment reverted.')
              await loadAll()
            }}
          />
        )}

        {activeTab === 'notes' && (
          <LoanNotesTab
            loans={data.loans}
            selectedLoan={loan}
            notes={loanNotes}
            documents={loanDocs}
            notesSchemaPending={data.notesSchemaPending}
            onSaveNote={async ({ editNoteId, payload, files = [] }) => {
              await saveLoanNoteWithAttachments({ userId: user.id, editNoteId, payload, files })
              toast.success(
                files.length > 0
                  ? `Note saved with ${files.length} permanently protected attachment(s).`
                  : editNoteId
                    ? 'Note updated safely (existing files preserved).'
                    : 'Note saved.'
              )
              await loadAll()
            }}
            onDeleteNote={async (noteId) => {
              await deleteLoanNoteRecord({ userId: user.id, noteId })
              toast.info('Note removed.')
              await loadAll()
            }}
            onDeleteProtectedDoc={async (doc, confirmPhrase) => {
              await deleteProtectedLoanDocumentAndFile({ documentId: doc.id, confirmPhrase })
              toast.info(`Deleted protected attachment "${doc.document_name}".`)
              await loadAll()
            }}
          />
        )}

        {activeTab === 'interest' && (
          <InterestHistoryPanel
            loan={loan}
            history={loanHistory}
            onRecordRateChange={async (params) => {
              const res = await recordLoanInterestChangeRpc(params)
              if (res?.loan) await regenerateFuture(res.loan)
              toast.success('Interest rate revised for future installments.')
              await loadAll()
            }}
            onDeleteHistory={async (historyId) => {
              await deleteLoanInterestHistoryRecord({ userId: user.id, historyId })
              toast.info('Interest history record removed.')
              await loadAll()
            }}
          />
        )}

        {activeTab === 'documents' && (
          <LoanDocumentsPanel
            loan={loan}
            documents={loanDocs}
            onUploadDocument={async ({ file, documentType }) => {
              await uploadAndSaveProtectedLoanDocument({
                userId: user.id,
                loanId: loan.id,
                file,
                documentType,
              })
              toast.success('Document uploaded securely.')
              await loadAll()
            }}
            onDeleteDocument={async (doc, confirmPhrase) => {
              await deleteProtectedLoanDocumentAndFile({ documentId: doc.id, confirmPhrase })
              toast.info(`Deleted protected attachment "${doc.document_name}".`)
              await loadAll()
            }}
          />
        )}
      </div>

      <LoanFormModal
        isOpen={showEditModal}
        editingLoan={loan}
        saving={savingEdit}
        onClose={() => !savingEdit && setShowEditModal(false)}
        onSave={async (payload) => {
          setSavingEdit(true)
          try {
            const updated = await saveLoanRecord({ userId: user.id, editLoanId: loan.id, payload })
            await regenerateFuture(updated)
            toast.success('Loan updated.')
            setShowEditModal(false)
            await loadAll()
          } finally {
            setSavingEdit(false)
          }
        }}
      />

      <ConfirmDialog
        isOpen={Boolean(deletePayTarget)}
        onCancel={() => setDeletePayTarget(null)}
        onConfirm={async () => {
          await deleteLoanEmiPaymentRpc(deletePayTarget.id)
          setDeletePayTarget(null)
          toast.info('Payment reverted.')
          await loadAll()
        }}
        title="Revert EMI Payment?"
        message="This restores principal balance and deletes any linked ledger transaction."
        confirmText="Revert Payment"
        confirmVariant="danger"
      />
    </Layout>
  )
}

function Stat({ label, value, sub, highlight }) {
  const cls = {
    indigo: 'text-indigo-700 dark:text-indigo-300',
    emerald: 'text-emerald-700 dark:text-emerald-400',
    amber: 'text-amber-700 dark:text-amber-400',
    rose: 'text-rose-700 dark:text-rose-400',
  }[highlight] || 'text-slate-900 dark:text-slate-100'

  return (
    <div className="card p-3.5">
      <span className="text-[11px] text-slate-500 dark:text-slate-400 block">{label}</span>
      <p className={`text-base sm:text-lg font-bold tabular-nums mt-0.5 ${cls}`}>{value}</p>
      {sub && <span className="text-[11px] text-slate-500 dark:text-slate-400">{sub}</span>}
    </div>
  )
}
