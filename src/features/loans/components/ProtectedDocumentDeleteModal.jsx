import { useState, useEffect } from 'react'
import { ShieldAlert, X } from 'lucide-react'

/**
 * Requires the owner to explicitly type DELETE before a permanently protected
 * loan PDF or image attachment can be removed from database and storage.
 */
export default function ProtectedDocumentDeleteModal({ doc, onCancel, onConfirmDelete }) {
  const [confirmText, setConfirmText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    setConfirmText('')
    setError('')
    setBusy(false)
  }, [doc?.id])

  if (!doc) return null

  const unlocked = confirmText.trim().toUpperCase() === 'DELETE'

  const handleConfirm = async (e) => {
    e.preventDefault()
    if (!unlocked || busy) return
    setBusy(true)
    setError('')
    try {
      await onConfirmDelete(doc, 'DELETE')
      onCancel()
    } catch (err) {
      setError(err?.message || 'Unable to delete protected attachment.')
      setBusy(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="protected-del-title"
    >
      <form
        onSubmit={handleConfirm}
        className="relative bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800 rounded-2xl shadow-2xl w-full max-w-md p-5 space-y-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div className="p-2 rounded-xl bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 shrink-0">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <h3 id="protected-del-title" className="text-base font-bold text-slate-900 dark:text-slate-100">
                Delete Protected Attachment?
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 break-all">
                {doc.document_name}
              </p>
            </div>
          </div>
          <button type="button" onClick={onCancel} disabled={busy} aria-label="Close" className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl p-3">
          This image/PDF is <strong>locked &amp; permanently protected</strong> against accidental erasure. It cannot be deleted by editing a note or removing a loan. Type <strong>DELETE</strong> below only if you permanently want to erase it.
        </p>

        {error && (
          <p role="alert" className="text-xs text-rose-600 dark:text-rose-400 font-medium">
            {error}
          </p>
        )}

        <div>
          <label htmlFor="protected-delete-confirm-input" className="label text-xs">
            Type <span className="font-mono font-bold text-rose-600">DELETE</span> to unlock:
          </label>
          <input
            id="protected-delete-confirm-input"
            data-testid="protected-delete-confirm-input"
            type="text"
            autoComplete="off"
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
            placeholder="DELETE"
            className="input-field text-sm font-mono uppercase tracking-wider"
          />
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onCancel} disabled={busy} className="btn-secondary text-xs px-4 py-2 cursor-pointer">
            Keep File Safe
          </button>
          <button
            type="submit"
            disabled={!unlocked || busy}
            data-testid="protected-delete-submit-btn"
            className="px-4 py-2 rounded-xl text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
          >
            {busy ? 'Deleting...' : 'Permanently Delete'}
          </button>
        </div>
      </form>
    </div>
  )
}
