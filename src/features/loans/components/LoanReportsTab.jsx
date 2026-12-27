import { useState, useMemo } from 'react'
import { Download, Printer } from 'lucide-react'
import { formatCurrency } from '../../../utils/formatCurrency'
import { formatDate } from '../../../utils/dateUtils'
import { calculateLoanDashboardMetrics, calculateLoanExpenseSummary } from '../utils/loanCalculations'
import { exportLoanReportExcel, exportLoanSummaryPdf } from '../utils/loanExports'

export default function LoanReportsTab({ loans, installments, payments, expenses, prepayments }) {
  const [selectedLoanId, setSelectedLoanId] = useState('all')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')

  const metrics = useMemo(
    () =>
      calculateLoanDashboardMetrics({
        loans,
        installments,
        payments,
        expenses,
        prepayments,
        selectedLoanId,
        statusFilter: 'all',
        dateFrom,
        dateTo,
      }),
    [loans, installments, payments, expenses, prepayments, selectedLoanId, dateFrom, dateTo]
  )

  const loanBreakdownRows = useMemo(() => {
    const scopedLoans = (loans || []).filter((l) => selectedLoanId === 'all' || l.id === selectedLoanId)
    return scopedLoans.map((loan) => {
      const lPays = (payments || []).filter((p) => p.loan_id === loan.id)
      const lExps = (expenses || []).filter((e) => e.loan_id === loan.id)
      const lPreps = (prepayments || []).filter((p) => p.loan_id === loan.id)
      const expSummary = calculateLoanExpenseSummary(loan, lExps)
      const interestPaid = lPays.reduce((s, p) => s + Number(p.interest_paid || 0), 0)
      const prepSaved = lPreps.reduce((s, p) => s + Number(p.interest_saved || 0), 0)
      return {
        id: loan.id,
        name: loan.loan_name,
        lender: loan.lender_name,
        sanctioned: Number(loan.sanctioned_amount || 0),
        outstanding: Number(loan.current_principal || 0),
        charges: expSummary.totalAdditionalExpenses,
        interestPaid,
        totalCost: expSummary.totalBorrowingCost + interestPaid,
        prepSaved,
        status: loan.status,
      }
    })
  }, [loans, payments, expenses, prepayments, selectedLoanId])

  const handleExcel = () => {
    exportLoanReportExcel({
      loans: (loans || []).filter((l) => selectedLoanId === 'all' || l.id === selectedLoanId),
      payments: (payments || []).filter((p) => selectedLoanId === 'all' || p.loan_id === selectedLoanId),
      expenses: (expenses || []).filter((e) => selectedLoanId === 'all' || e.loan_id === selectedLoanId),
      prepayments: (prepayments || []).filter((p) => selectedLoanId === 'all' || p.loan_id === selectedLoanId),
    })
  }

  const handlePdf = () => {
    exportLoanSummaryPdf({
      title: 'Loan Management — Reports & Analytics',
      subtitle: `${selectedLoanId === 'all' ? 'All Loans' : loanBreakdownRows[0]?.name || 'Loan'} • ${dateFrom || 'Inception'} to ${dateTo || 'Present'}`,
      metricsRows: [
        { label: 'Total Borrowed', value: formatCurrency(metrics.totalBorrowed) },
        { label: 'Additional Charges', value: formatCurrency(metrics.totalAdditionalCharges) },
        { label: 'Interest Paid', value: formatCurrency(metrics.totalInterestPaid) },
        { label: 'Prepayment Savings', value: formatCurrency(metrics.totalPrepaymentSavings) },
      ],
      tableHeaders: ['Loan', 'Lender', 'Sanctioned', 'Outstanding', 'Charges', 'Interest Paid', 'Est. Saved', 'Status'],
      tableRows: loanBreakdownRows.map((r) => [
        r.name,
        r.lender,
        formatCurrency(r.sanctioned),
        formatCurrency(r.outstanding),
        formatCurrency(r.charges),
        formatCurrency(r.interestPaid),
        formatCurrency(r.prepSaved),
        r.status,
      ]),
    })
  }

  return (
    <div className="space-y-4">
      <div className="card p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 flex-1">
          <select value={selectedLoanId} onChange={(e) => setSelectedLoanId(e.target.value)} className="input-field text-xs py-2">
            <option value="all">All Loans</option>
            {(loans || []).map((l) => (
              <option key={l.id} value={l.id}>{l.loan_name}</option>
            ))}
          </select>
          <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="input-field text-xs py-2" aria-label="Report start date" />
          <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="input-field text-xs py-2" aria-label="Report end date" />
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button type="button" onClick={handleExcel} className="btn-secondary text-xs px-3.5 py-2 inline-flex items-center gap-1.5 cursor-pointer">
            <Download className="w-3.5 h-3.5" /> Export Excel
          </button>
          <button type="button" onClick={handlePdf} className="btn-secondary text-xs px-3.5 py-2 inline-flex items-center gap-1.5 cursor-pointer">
            <Printer className="w-3.5 h-3.5" /> Export PDF
          </button>
        </div>
      </div>

      {/* Report Metric Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
        <div className="card p-3.5">
          <span className="text-slate-500 dark:text-slate-400">Total Borrowing Cost</span>
          <p className="text-lg font-bold text-slate-900 dark:text-slate-100 tabular-nums mt-1">{formatCurrency(metrics.totalBorrowingCost + metrics.totalInterestPaid)}</p>
        </div>
        <div className="card p-3.5">
          <span className="text-slate-500 dark:text-slate-400">Loan Charges &amp; Taxes</span>
          <p className="text-lg font-bold text-rose-700 dark:text-rose-400 tabular-nums mt-1">{formatCurrency(metrics.totalAdditionalCharges)}</p>
        </div>
        <div className="card p-3.5">
          <span className="text-slate-500 dark:text-slate-400">Prepayment Savings (Est.)</span>
          <p className="text-lg font-bold text-emerald-700 dark:text-emerald-400 tabular-nums mt-1">{formatCurrency(metrics.totalPrepaymentSavings)}</p>
        </div>
        <div className="card p-3.5">
          <span className="text-slate-500 dark:text-slate-400">Overdue / Completed</span>
          <p className="text-lg font-bold text-slate-900 dark:text-slate-100 tabular-nums mt-1">{metrics.overdueCount} / {metrics.completedLoansCount}</p>
        </div>
      </div>

      {/* Loan-Wise Breakdown */}
      <div className="card p-0 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Loan-Wise Cost &amp; Savings Summary</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[740px] text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/80 text-slate-500 uppercase text-[11px]">
              <tr>
                <th className="py-2.5 px-3">Loan</th>
                <th className="py-2.5 px-3 text-right">Sanctioned</th>
                <th className="py-2.5 px-3 text-right">Outstanding</th>
                <th className="py-2.5 px-3 text-right">Charges</th>
                <th className="py-2.5 px-3 text-right">Interest Paid</th>
                <th className="py-2.5 px-3 text-right">Prepay Saved</th>
                <th className="py-2.5 px-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loanBreakdownRows.length === 0 ? (
                <tr><td colSpan={7} className="py-6 text-center text-slate-400">No loan data to report.</td></tr>
              ) : (
                loanBreakdownRows.map((r) => (
                  <tr key={r.id}>
                    <td className="py-2.5 px-3">
                      <p className="font-semibold text-slate-900 dark:text-slate-100">{r.name}</p>
                      <p className="text-[11px] text-slate-500">{r.lender}</p>
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums">{formatCurrency(r.sanctioned)}</td>
                    <td className="py-2.5 px-3 text-right tabular-nums font-semibold">{formatCurrency(r.outstanding)}</td>
                    <td className="py-2.5 px-3 text-right tabular-nums text-rose-700 dark:text-rose-400">{formatCurrency(r.charges)}</td>
                    <td className="py-2.5 px-3 text-right tabular-nums text-amber-700 dark:text-amber-400">{formatCurrency(r.interestPaid)}</td>
                    <td className="py-2.5 px-3 text-right tabular-nums text-emerald-700 dark:text-emerald-400">{formatCurrency(r.prepSaved)}</td>
                    <td className="py-2.5 px-3 capitalize">{r.status}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Overdue Watchlist */}
      {metrics.overdueInstallments.length > 0 && (
        <div className="card space-y-2 border-rose-200 dark:border-rose-800/70">
          <h3 className="text-sm font-bold text-rose-700 dark:text-rose-400">Overdue Installments ({metrics.overdueInstallments.length})</h3>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {metrics.overdueInstallments.map((inst) => {
              const loan = loans.find((l) => l.id === inst.loan_id)
              return (
                <div key={inst.id} className="py-2 flex items-center justify-between">
                  <span>{loan?.loan_name || 'Loan'} • #{inst.installment_number} (Due {formatDate(inst.due_date)})</span>
                  <span className="font-bold tabular-nums text-rose-600">{formatCurrency(inst.emi_amount)}</span>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
