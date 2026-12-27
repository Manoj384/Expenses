export const LOAN_TYPES = [
  { id: 'home', label: 'Home Loan' },
  { id: 'personal', label: 'Personal Loan' },
  { id: 'vehicle', label: 'Vehicle Loan' },
  { id: 'education', label: 'Education Loan' },
  { id: 'business', label: 'Business Loan' },
  { id: 'gold', label: 'Gold Loan' },
  { id: 'other', label: 'Other Loan' },
]

export const LOAN_STATUSES = [
  { id: 'active', label: 'Active', badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800' },
  { id: 'completed', label: 'Completed', badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800' },
  { id: 'closed', label: 'Closed', badgeClass: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700' },
  { id: 'archived', label: 'Archived', badgeClass: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800' },
]

export const INTEREST_METHODS = [
  { id: 'reducing_monthly', label: 'Reducing Balance (Monthly)' },
  { id: 'flat', label: 'Flat Rate' },
  { id: 'zero_interest', label: 'Zero Interest (No-Cost)' },
]

export const PAYMENT_FREQUENCIES = [
  { id: 'monthly', label: 'Monthly' },
  { id: 'quarterly', label: 'Quarterly' },
  { id: 'biweekly', label: 'Bi-Weekly' },
]

export const INSTALLMENT_STATUS_META = {
  paid: { label: 'Paid', badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800' },
  upcoming: { label: 'Upcoming', badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800' },
  partial: { label: 'Partial', badgeClass: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800' },
  overdue: { label: 'Overdue', badgeClass: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800' },
  skipped: { label: 'Skipped', badgeClass: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700' },
}

export const LOAN_EXPENSE_CATEGORIES = [
  'Processing Fee',
  'GST on Processing Fee',
  'Government Tax',
  'Stamp Duty',
  'Registration Charges',
  'Legal Charges',
  'Valuation Charges',
  'Documentation Charges',
  'Insurance Charges',
  'Administrative Charges',
  'Other Expenses',
]

export const EXPENSE_PAYMENT_SOURCES = [
  { id: 'paid_separately', label: 'Paid separately from bank', countsInOutOfPocket: true, countsInTotalCost: true },
  { id: 'deducted_from_disbursement', label: 'Deducted from disbursement', countsInOutOfPocket: false, countsInTotalCost: true },
  { id: 'added_to_principal', label: 'Added to loan principal', countsInOutOfPocket: false, countsInTotalCost: true },
  { id: 'paid_by_other', label: 'Paid by another person', countsInOutOfPocket: false, countsInTotalCost: false },
  { id: 'waived', label: 'Waived by bank', countsInOutOfPocket: false, countsInTotalCost: false },
  { id: 'refunded', label: 'Refunded later', countsInOutOfPocket: false, countsInTotalCost: false },
]

export const DOCUMENT_TYPES = [
  { id: 'agreement', label: 'Loan Agreement' },
  { id: 'sanction_letter', label: 'Sanction Letter' },
  { id: 'repayment_schedule', label: 'Bank Repayment Schedule' },
  { id: 'receipt', label: 'Payment / Fee Receipt' },
  { id: 'rate_revision', label: 'Interest Rate Revision Letter' },
  { id: 'noc', label: 'Closure NOC' },
  { id: 'other', label: 'Other Document' },
]

export function getLoanTypeLabel(id) {
  return LOAN_TYPES.find((t) => t.id === id)?.label || 'Loan'
}

export function getLoanStatusMeta(id) {
  return LOAN_STATUSES.find((s) => s.id === id) || LOAN_STATUSES[0]
}

export function getPaymentSourceLabel(id) {
  return EXPENSE_PAYMENT_SOURCES.find((s) => s.id === id)?.label || 'Paid separately'
}

export function getDocumentTypeLabel(id) {
  return DOCUMENT_TYPES.find((d) => d.id === id)?.label || 'Document'
}
