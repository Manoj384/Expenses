import { supabase } from '../../../lib/supabaseClient'
import { logger } from '../../../utils/logger'
import { uploadLoanDocumentFileWithMeta, deleteLoanDocumentFile } from '../utils/loanDocumentsStorage'

export const LOAN_COLUMNS =
  'id, user_id, loan_name, loan_type, lender_name, account_reference, sanctioned_amount, disbursed_amount, current_principal, interest_rate, interest_type, interest_method, tenure_months, payment_frequency, emi_amount, emi_manual_override, start_date, disbursement_date, emi_start_date, due_day, end_date, status, notes, archived_at, created_at, updated_at'

export const INSTALLMENT_COLUMNS =
  'id, loan_id, user_id, installment_number, due_date, opening_balance, emi_amount, principal_component, interest_component, additional_charges, closing_balance, payment_status, amount_paid_total, is_historical_locked, created_at, updated_at'

export const PAYMENT_COLUMNS =
  'id, loan_id, installment_id, user_id, payment_date, amount_paid, principal_paid, interest_paid, late_fee, payment_reference, payment_method, notes, receipt_path, transaction_id, created_at, updated_at'

export const EXPENSE_COLUMNS =
  'id, loan_id, user_id, expense_category, description, amount, tax_pct, tax_amount, expense_date, payment_method, paid_to, payment_source, payment_status, transaction_reference, transaction_id, receipt_path, notes, created_at, updated_at'

export const PREPAYMENT_COLUMNS =
  'id, loan_id, user_id, payment_date, amount, charges, adjustment_type, previous_principal, new_principal, previous_emi, revised_emi, interest_saved, tenure_saved, is_lender_confirmed, payment_reference, notes, receipt_path, transaction_id, created_at, updated_at'

export const INTEREST_HISTORY_COLUMNS =
  'id, loan_id, user_id, previous_rate, new_rate, effective_date, revised_emi, revised_tenure, bank_reference, notes, created_at, updated_at'

export const DOCUMENT_COLUMNS =
  'id, loan_id, user_id, note_id, is_protected, document_name, file_path, document_type, mime_type, file_size, uploaded_at'

export const DOCUMENT_COLUMNS_LEGACY =
  'id, loan_id, user_id, document_name, file_path, document_type, mime_type, file_size, uploaded_at'

export const NOTE_COLUMNS =
  'id, loan_id, user_id, title, content, note_category, is_pinned, created_at, updated_at'

export function isLoanSchemaMissingError(error) {
  if (!error) return false
  const code = String(error.code || '')
  const msg = String(error.message || '').toLowerCase()
  return (
    code === 'PGRST205' ||
    code === 'PGRST202' ||
    code === '42P01' ||
    code === '42883' ||
    msg.includes('could not find the table') ||
    msg.includes('could not find the function') ||
    (msg.includes('relation') && msg.includes('does not exist'))
  )
}

export class LoanSchemaPendingError extends Error {
  constructor() {
    super('Loan Management database migration is pending. Run supabase/migrations/018_loan_management.sql in Supabase SQL Editor.')
    this.name = 'LoanSchemaPendingError'
    this.isSchemaPending = true
  }
}

function handleError(error, fallback) {
  if (isLoanSchemaMissingError(error)) {
    throw new LoanSchemaPendingError()
  }
  const msg = String(error?.message || error?.details || fallback).trim()
  throw new Error(msg || fallback)
}

export async function fetchLoanWorkspaceData(userId) {
  if (!userId) {
    return {
      loans: [],
      installments: [],
      payments: [],
      expenses: [],
      prepayments: [],
      interestHistory: [],
      documents: [],
      notes: [],
      notesSchemaPending: false,
    }
  }

  const results = await Promise.all([
    supabase.from('loans').select(LOAN_COLUMNS).eq('user_id', userId).order('created_at', { ascending: false }),
    supabase.from('loan_installments').select(INSTALLMENT_COLUMNS).eq('user_id', userId).order('due_date', { ascending: true }),
    supabase.from('loan_payments').select(PAYMENT_COLUMNS).eq('user_id', userId).order('payment_date', { ascending: false }),
    supabase.from('loan_expenses').select(EXPENSE_COLUMNS).eq('user_id', userId).order('expense_date', { ascending: false }),
    supabase.from('loan_prepayments').select(PREPAYMENT_COLUMNS).eq('user_id', userId).order('payment_date', { ascending: false }),
    supabase.from('loan_interest_history').select(INTEREST_HISTORY_COLUMNS).eq('user_id', userId).order('effective_date', { ascending: false }),
    supabase.from('loan_documents').select(DOCUMENT_COLUMNS).eq('user_id', userId).order('uploaded_at', { ascending: false }),
    supabase.from('loan_notes').select(NOTE_COLUMNS).eq('user_id', userId).order('is_pinned', { ascending: false }).order('updated_at', { ascending: false }),
  ])

  for (let i = 0; i < 6; i += 1) {
    if (results[i].error) handleError(results[i].error, 'Failed to load loan management records.')
  }

  let documents = results[6].data || []
  let notesSchemaPending = false
  if (results[6].error) {
    const errMsg = String(results[6].error.message || '').toLowerCase()
    if (errMsg.includes('note_id') || errMsg.includes('is_protected') || results[6].error.code === '42703') {
      notesSchemaPending = true
      const fallbackDocs = await supabase
        .from('loan_documents')
        .select(DOCUMENT_COLUMNS_LEGACY)
        .eq('user_id', userId)
        .order('uploaded_at', { ascending: false })
      if (fallbackDocs.error) handleError(fallbackDocs.error, 'Failed to load loan documents.')
      documents = (fallbackDocs.data || []).map((d) => ({ ...d, note_id: null, is_protected: true }))
    } else {
      handleError(results[6].error, 'Failed to load loan documents.')
    }
  }

  let notes = []
  if (results[7].error) {
    if (isLoanSchemaMissingError(results[7].error)) {
      notesSchemaPending = true
    } else {
      handleError(results[7].error, 'Failed to load loan notes.')
    }
  } else {
    notes = results[7].data || []
  }

  return {
    loans: results[0].data || [],
    installments: results[1].data || [],
    payments: results[2].data || [],
    expenses: results[3].data || [],
    prepayments: results[4].data || [],
    interestHistory: results[5].data || [],
    documents,
    notes,
    notesSchemaPending,
  }
}

export async function fetchUserExpenseTransactionsForLinking(userId) {
  if (!userId) return []
  const { data, error } = await supabase
    .from('transactions')
    .select('id, date, amount, type, note')
    .eq('user_id', userId)
    .in('type', ['expense', 'debit'])
    .order('date', { ascending: false })
    .limit(100)
  if (error) {
    logger.warn('[loanRepository] Could not fetch transactions for linking:', error.message)
    return []
  }
  return data || []
}

export async function saveLoanRecord({ userId, editLoanId, payload }) {
  if (!userId) throw new Error('Sign in required to save a loan.')
  if (editLoanId) {
    const { data, error } = await supabase
      .from('loans')
      .update(payload)
      .eq('id', editLoanId)
      .eq('user_id', userId)
      .select(LOAN_COLUMNS)
      .single()
    if (error) handleError(error, 'Failed to update loan.')
    return data
  }

  const { data, error } = await supabase
    .from('loans')
    .insert({ ...payload, user_id: userId })
    .select(LOAN_COLUMNS)
    .single()
  if (error) handleError(error, 'Failed to create loan.')
  return data
}

export async function replaceUnlockedInstallments({ userId, loanId, newInstallments }) {
  if (!userId || !loanId) return []
  // Delete ONLY non-locked future/unpaid installments — never overwrite historical paid/partial records
  const { error: delError } = await supabase
    .from('loan_installments')
    .delete()
    .eq('loan_id', loanId)
    .eq('user_id', userId)
    .eq('is_historical_locked', false)
    .not('payment_status', 'in', '(paid,partial)')
  if (delError) handleError(delError, 'Failed to refresh future amortization installments.')

  if (!newInstallments || newInstallments.length === 0) return []
  const rows = newInstallments.map((r) => ({
    loan_id: loanId,
    user_id: userId,
    installment_number: r.installment_number,
    due_date: r.due_date,
    opening_balance: r.opening_balance,
    emi_amount: r.emi_amount,
    principal_component: r.principal_component,
    interest_component: r.interest_component,
    additional_charges: r.additional_charges || 0,
    closing_balance: r.closing_balance,
    payment_status: r.payment_status || 'upcoming',
    amount_paid_total: r.amount_paid_total || 0,
    is_historical_locked: false,
  }))

  const { data, error: insError } = await supabase
    .from('loan_installments')
    .insert(rows)
    .select(INSTALLMENT_COLUMNS)
  if (insError) handleError(insError, 'Failed to save amortization schedule.')
  return data || []
}

export async function updateInstallmentStatus({ userId, installmentId, paymentStatus }) {
  const { data, error } = await supabase
    .from('loan_installments')
    .update({ payment_status: paymentStatus })
    .eq('id', installmentId)
    .eq('user_id', userId)
    .select(INSTALLMENT_COLUMNS)
    .single()
  if (error) handleError(error, 'Failed to update installment status.')
  return data
}

export async function recordLoanEmiPaymentRpc(params) {
  const { data, error } = await supabase.rpc('record_loan_emi_payment', {
    p_loan_id: params.loanId,
    p_installment_id: params.installmentId || null,
    p_payment_date: params.paymentDate,
    p_amount_paid: params.amountPaid,
    p_principal_paid: params.principalPaid,
    p_interest_paid: params.interestPaid,
    p_late_fee: params.lateFee || 0,
    p_payment_reference: params.paymentReference || null,
    p_payment_method: params.paymentMethod || null,
    p_notes: params.notes || null,
    p_log_txn: Boolean(params.logTxn),
  })
  if (error) handleError(error, 'Failed to record EMI payment atomically.')
  return data
}

export async function deleteLoanEmiPaymentRpc(paymentId) {
  const { data, error } = await supabase.rpc('delete_loan_emi_payment', { p_payment_id: paymentId })
  if (error) handleError(error, 'Failed to delete EMI payment atomically.')
  return data
}

export async function saveLoanExpenseRecord({ userId, editExpenseId, payload, createLedgerTxn = false }) {
  if (!userId) throw new Error('Sign in required to save loan expense.')
  let finalPayload = { ...payload }

  // If user requested creating a corresponding general Expense transaction (and none linked yet)
  if (createLedgerTxn && !finalPayload.transaction_id && finalPayload.payment_source === 'paid_separately') {
    const totalAmt = Math.round((Number(finalPayload.amount || 0) + Number(finalPayload.tax_amount || 0)) * 100) / 100
    const { data: txRow, error: txErr } = await supabase
      .from('transactions')
      .insert({
        user_id: userId,
        type: 'expense',
        amount: totalAmt,
        date: finalPayload.expense_date,
        note: `Loan Charge: ${finalPayload.expense_category}${finalPayload.description ? ` — ${finalPayload.description}` : ''}`,
      })
      .select('id')
      .single()
    if (txErr) handleError(txErr, 'Failed to create linked expense transaction.')
    finalPayload.transaction_id = txRow.id
  }

  if (editExpenseId) {
    const { data, error } = await supabase
      .from('loan_expenses')
      .update(finalPayload)
      .eq('id', editExpenseId)
      .eq('user_id', userId)
      .select(EXPENSE_COLUMNS)
      .single()
    if (error) handleError(error, 'Failed to update loan expense.')
    return data
  }

  const { data, error } = await supabase
    .from('loan_expenses')
    .insert({ ...finalPayload, user_id: userId })
    .select(EXPENSE_COLUMNS)
    .single()
  if (error) handleError(error, 'Failed to add loan expense.')
  return data
}

export async function deleteLoanExpenseRecord({ userId, expenseId }) {
  const { error } = await supabase
    .from('loan_expenses')
    .delete()
    .eq('id', expenseId)
    .eq('user_id', userId)
  if (error) handleError(error, 'Failed to delete loan expense.')
}

export async function recordLoanPrepaymentRpc(params) {
  const { data, error } = await supabase.rpc('record_loan_prepayment', {
    p_loan_id: params.loanId,
    p_payment_date: params.paymentDate,
    p_amount: params.amount,
    p_charges: params.charges || 0,
    p_adjustment_type: params.adjustmentType,
    p_revised_emi: params.revisedEmi ?? null,
    p_interest_saved: params.interestSaved || 0,
    p_tenure_saved: params.tenureSaved || 0,
    p_is_lender_confirmed: Boolean(params.isLenderConfirmed),
    p_payment_reference: params.paymentReference || null,
    p_notes: params.notes || null,
    p_log_txn: Boolean(params.logTxn),
  })
  if (error) handleError(error, 'Failed to record prepayment atomically.')
  return data
}

export async function deleteLoanPrepaymentRpc(prepaymentId) {
  const { data, error } = await supabase.rpc('delete_loan_prepayment', { p_prepayment_id: prepaymentId })
  if (error) handleError(error, 'Failed to delete prepayment atomically.')
  return data
}

export async function recordLoanInterestChangeRpc(params) {
  const { data, error } = await supabase.rpc('record_loan_interest_change', {
    p_loan_id: params.loanId,
    p_new_rate: params.newRate,
    p_effective_date: params.effectiveDate,
    p_revised_emi: params.revisedEmi ?? null,
    p_revised_tenure: params.revisedTenure ?? null,
    p_bank_reference: params.bankReference || null,
    p_notes: params.notes || null,
  })
  if (error) handleError(error, 'Failed to record interest rate revision.')
  return data
}

export async function deleteLoanInterestHistoryRecord({ userId, historyId }) {
  const { error } = await supabase
    .from('loan_interest_history')
    .delete()
    .eq('id', historyId)
    .eq('user_id', userId)
  if (error) handleError(error, 'Failed to delete interest history record.')
}

export async function saveLoanDocumentRecord({ userId, payload }) {
  const { data, error } = await supabase
    .from('loan_documents')
    .insert({ is_protected: true, ...payload, user_id: userId })
    .select(DOCUMENT_COLUMNS)
    .single()
  if (error) {
    if (String(error.message || '').toLowerCase().includes('note_id') || error.code === '42703') {
      const legacyPayload = { ...payload }
      delete legacyPayload.note_id
      delete legacyPayload.is_protected
      const fb = await supabase
        .from('loan_documents')
        .insert({ ...legacyPayload, user_id: userId })
        .select(DOCUMENT_COLUMNS_LEGACY)
        .single()
      if (fb.error) handleError(fb.error, 'Failed to save document metadata.')
      return { ...fb.data, note_id: null, is_protected: true }
    }
    handleError(error, 'Failed to save document metadata.')
  }
  return data
}

export async function deleteProtectedLoanDocumentRpc({ documentId, confirmPhrase }) {
  const { data, error } = await supabase.rpc('delete_protected_loan_document', {
    p_document_id: documentId,
    p_confirm_phrase: confirmPhrase,
  })
  if (error) handleError(error, 'Protected document could not be deleted.')
  return data
}

export async function saveLoanNoteRecord({ userId, editNoteId, payload }) {
  if (!userId) throw new Error('Sign in required to save a note.')
  if (editNoteId) {
    const { data, error } = await supabase
      .from('loan_notes')
      .update(payload)
      .eq('id', editNoteId)
      .eq('user_id', userId)
      .select(NOTE_COLUMNS)
      .single()
    if (error) handleError(error, 'Failed to update loan note.')
    return data
  }
  const { data, error } = await supabase
    .from('loan_notes')
    .insert({ ...payload, user_id: userId })
    .select(NOTE_COLUMNS)
    .single()
  if (error) handleError(error, 'Failed to create loan note.')
  return data
}

export async function deleteLoanNoteRecord({ userId, noteId }) {
  const { error } = await supabase
    .from('loan_notes')
    .delete()
    .eq('id', noteId)
    .eq('user_id', userId)
  if (error) handleError(error, 'Cannot delete note while protected attachments are linked.')
}

/**
 * Shared atomic-style helper to upload a PDF/image to private storage and persist
 * a protected metadata row in `loan_documents` (`is_protected: true`).
 */
export async function uploadAndSaveProtectedLoanDocument({
  userId,
  loanId,
  file,
  noteId = null,
  documentType = null,
}) {
  const { filePath, file: uploadedFile, optimization } = await uploadLoanDocumentFileWithMeta({ userId, loanId, file })
  const doc = await saveLoanDocumentRecord({
    userId,
    payload: {
      loan_id: loanId,
      ...(noteId ? { note_id: noteId } : {}),
      is_protected: true,
      document_name: uploadedFile.name,
      file_path: filePath,
      document_type: documentType || (uploadedFile.type.startsWith('image/') ? 'receipt' : 'other'),
      mime_type: uploadedFile.type,
      file_size: uploadedFile.size,
    },
  })
  return { filePath, doc, optimization }
}

/**
 * Shared helper that unlocks & deletes a protected document via RPC FIRST, then
 * removes the underlying private storage object only after DB confirmation.
 */
export async function deleteProtectedLoanDocumentAndFile({ documentId, confirmPhrase }) {
  const res = await deleteProtectedLoanDocumentRpc({ documentId, confirmPhrase })
  if (res?.filePath) {
    await deleteLoanDocumentFile(res.filePath)
  }
  return res
}

/**
 * Shared helper used by both LoanManagementPage and LoanDetailsPage to save a
 * loan expense/charge and optionally attach a permanently protected receipt file.
 */
export async function saveLoanExpenseWithReceipt({
  userId,
  editExpenseId = null,
  createLedgerTxn = false,
  receiptFile = null,
  payload,
}) {
  const nextPayload = { ...payload }
  if (receiptFile) {
    const { filePath } = await uploadAndSaveProtectedLoanDocument({
      userId,
      loanId: nextPayload.loan_id,
      file: receiptFile,
      documentType: 'receipt',
    })
    nextPayload.receipt_path = filePath
  }
  return saveLoanExpenseRecord({ userId, editExpenseId, createLedgerTxn, payload: nextPayload })
}

/**
 * Shared helper used by both LoanManagementPage and LoanDetailsPage to save a
 * loan note and upload any queued PDF/image attachments as protected documents.
 */
export async function saveLoanNoteWithAttachments({ userId, editNoteId = null, payload, files = [] }) {
  const saved = await saveLoanNoteRecord({ userId, editNoteId, payload })
  for (const file of files) {
    await uploadAndSaveProtectedLoanDocument({
      userId,
      loanId: saved.loan_id,
      noteId: saved.id,
      file,
    })
  }
  return saved
}

export async function deleteLoanRecordRpc({ loanId, archiveOnly = false }) {
  const { data, error } = await supabase.rpc('delete_loan_record', {
    p_loan_id: loanId,
    p_archive_only: Boolean(archiveOnly),
  })
  if (error) handleError(error, 'Failed to archive/delete loan record.')
  return data
}
