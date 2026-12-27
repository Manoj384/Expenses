import { useState } from 'react'
import { UploadCloud, Download, Trash2, AlertCircle, Percent, FileText, Lock } from 'lucide-react'
import { formatCurrency } from '../../../utils/formatCurrency'
import { formatDate, today } from '../../../utils/dateUtils'
import { DOCUMENT_TYPES, getDocumentTypeLabel } from '../utils/loanConstants'
import { validateLoanDocumentFile, createLoanDocumentSignedUrl } from '../utils/loanDocumentsStorage'
import { ATTACHMENT_ACCEPT_ATTR } from '../../../utils/fileFormats'
import ProtectedDocumentDeleteModal from './ProtectedDocumentDeleteModal'
import OptimizeImagesToggle from '../../../components/OptimizeImagesToggle'

export function InterestHistoryPanel({ loan, history = [], onRecordRateChange, onDeleteHistory }) {
  const [newRate, setNewRate] = useState(String(loan?.interest_rate ?? ''))
  const [effectiveDate, setEffectiveDate] = useState(today())
  const [revisedEmi, setRevisedEmi] = useState('')
  const [revisedTenure, setRevisedTenure] = useState('')
  const [bankRef, setBankRef] = useState('')
  const [notes, setNotes] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const handleSubmit = async (e) => {
    e.preventDefault()
    const rate = Number(newRate)
    if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
      return setError('Enter a valid interest rate between 0% and 100%.')
    }
    setSaving(true)
    setError('')
    try {
      await onRecordRateChange({
        loanId: loan.id,
        newRate: rate,
        effectiveDate,
        revisedEmi: revisedEmi === '' ? null : Number(revisedEmi),
        revisedTenure: revisedTenure === '' ? null : parseInt(revisedTenure, 10),
        bankReference: bankRef.trim() || null,
        notes: notes.trim() || null,
      })
      setRevisedEmi('')
      setRevisedTenure('')
      setBankRef('')
      setNotes('')
    } catch (err) {
      setError(err?.message || 'Could not record rate revision.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="card space-y-3">
        <div className="flex items-center gap-2">
          <Percent className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Record Floating Interest Rate Revision</h3>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Updates future unlocked installments only. All historical paid/partial EMI rows remain preserved.
        </p>
        <OptimizeImagesToggle />
        {error && (
          <div className="flex items-center gap-2 p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
            <AlertCircle className="w-4 h-4 shrink-0" /> {error}
          </div>
        )}
        <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="label">New Rate (% p.a.) *</label>
            <input type="number" step="0.001" min="0" max="100" value={newRate} onChange={(e) => setNewRate(e.target.value)} className="input-field text-sm tabular-nums" required />
          </div>
          <div>
            <label className="label">Effective Date *</label>
            <input type="date" value={effectiveDate} onChange={(e) => setEffectiveDate(e.target.value)} className="input-field text-sm" required />
          </div>
          <div>
            <label className="label">Revised EMI (opt)</label>
            <input type="number" step="0.01" min="0" value={revisedEmi} onChange={(e) => setRevisedEmi(e.target.value)} placeholder="Auto-recalc if blank" className="input-field text-sm tabular-nums" />
          </div>
          <div>
            <label className="label">Revised Tenure Months (opt)</label>
            <input type="number" min="1" max="600" value={revisedTenure} onChange={(e) => setRevisedTenure(e.target.value)} className="input-field text-sm tabular-nums" />
          </div>
          <div>
            <label className="label">Bank Reference</label>
            <input type="text" value={bankRef} onChange={(e) => setBankRef(e.target.value)} placeholder="Reset letter ref" className="input-field text-sm" />
          </div>
          <div className="flex items-end">
            <button type="submit" disabled={saving} className="btn-primary text-xs px-4 py-2.5 w-full cursor-pointer">
              {saving ? 'Updating...' : 'Apply Rate Change'}
            </button>
          </div>
        </form>
      </div>

      <div className="card p-0 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Rate Revision History ({history.length})</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[540px] text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/80 text-slate-500 uppercase text-[11px]">
              <tr>
                <th className="py-2.5 px-3">Effective Date</th>
                <th className="py-2.5 px-3">Change</th>
                <th className="py-2.5 px-3 text-right">Revised EMI</th>
                <th className="py-2.5 px-3">Reference</th>
                <th className="py-2.5 px-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {history.length === 0 ? (
                <tr><td colSpan={5} className="py-6 text-center text-slate-400">No interest rate changes recorded yet.</td></tr>
              ) : (
                history.map((h) => (
                  <tr key={h.id}>
                    <td className="py-2.5 px-3">{formatDate(h.effective_date)}</td>
                    <td className="py-2.5 px-3 font-semibold tabular-nums">{h.previous_rate}% → {h.new_rate}%</td>
                    <td className="py-2.5 px-3 text-right tabular-nums">{h.revised_emi ? formatCurrency(h.revised_emi) : '—'}</td>
                    <td className="py-2.5 px-3 text-slate-500">{h.bank_reference || h.notes || '—'}</td>
                    <td className="py-2.5 px-3 text-right">
                      <button type="button" onClick={() => onDeleteHistory(h.id)} className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer" aria-label="Delete history entry">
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
    </div>
  )
}

export function LoanDocumentsPanel({ loan, documents = [], onUploadDocument, onDeleteDocument }) {
  const [docType, setDocType] = useState('agreement')
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')
  const [deleteTarget, setDeleteTarget] = useState(null)

  const handleUpload = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const check = validateLoanDocumentFile(file)
    if (!check.valid) return setError(check.error)

    setUploading(true)
    setError('')
    try {
      await onUploadDocument({ loanId: loan.id, file, documentType: docType })
    } catch (err) {
      setError(err?.message || 'Document upload failed.')
    } finally {
      setUploading(false)
    }
  }

  const handleOpen = async (doc) => {
    setError('')
    try {
      const url = await createLoanDocumentSignedUrl(doc.file_path)
      if (url) window.open(url, '_blank', 'noopener,noreferrer')
    } catch (err) {
      setError(err?.message || 'Unable to generate secure signed link.')
    }
  }

  return (
    <div className="space-y-4">
      <div className="card space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Private Loan Documents</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">Stored in private `loan-documents` bucket accessible only by you via signed URLs.</p>
          </div>
          <div className="flex items-center gap-2">
            <select value={docType} onChange={(e) => setDocType(e.target.value)} className="input-field text-xs py-2 w-auto">
              {DOCUMENT_TYPES.map((t) => (
                <option key={t.id} value={t.id}>{t.label}</option>
              ))}
            </select>
            <label className="btn-primary text-xs px-3.5 py-2 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap">
              <UploadCloud className="w-3.5 h-3.5" />
              <span>{uploading ? 'Uploading...' : 'Upload'}</span>
              <input type="file" accept={ATTACHMENT_ACCEPT_ATTR} onChange={handleUpload} disabled={uploading} className="hidden" />
            </label>
          </div>
        </div>
        <OptimizeImagesToggle />
        {error && (
          <div className="flex items-center gap-2 p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
            <AlertCircle className="w-4 h-4 shrink-0" /> {error}
          </div>
        )}
      </div>

      {documents.length === 0 ? (
        <div className="card p-8 text-center text-xs text-slate-400">No documents uploaded for this loan yet.</div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {documents.map((doc) => (
            <div key={doc.id} className="card p-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 flex items-center justify-center shrink-0">
                  <FileText className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">{doc.document_name}</p>
                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[9px] font-bold shrink-0">
                      <Lock className="w-2.5 h-2.5" /> Protected
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">{getDocumentTypeLabel(doc.document_type)}</p>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button type="button" onClick={() => handleOpen(doc)} className="p-1.5 rounded-lg text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 cursor-pointer" aria-label="Download document">
                  <Download className="w-4 h-4" />
                </button>
                <button type="button" onClick={() => setDeleteTarget(doc)} className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer" aria-label="Delete document">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <ProtectedDocumentDeleteModal
        doc={deleteTarget}
        onCancel={() => setDeleteTarget(null)}
        onConfirmDelete={async (doc, confirmPhrase) => {
          await onDeleteDocument(doc, confirmPhrase)
        }}
      />
    </div>
  )
}
