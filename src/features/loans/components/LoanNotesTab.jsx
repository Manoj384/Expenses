import { useState, useMemo, useEffect } from 'react'
import {
  ShieldCheck,
  Sparkles,
  UploadCloud,
  FileText,
  Image as ImageIcon,
  Plus,
  Edit3,
  Trash2,
  Pin,
  ExternalLink,
  Search,
  AlertTriangle,
  AlertCircle,
  Check,
  Undo2,
  Wand2,
  X,
  Lock,
} from 'lucide-react'
import { formatDate } from '../../../utils/dateUtils'
import { validateLoanDocumentFile, createLoanDocumentSignedUrl } from '../utils/loanDocumentsStorage'
import { ATTACHMENT_ACCEPT_ATTR, SUPPORTED_TYPES_LABEL, classifyFileKind, getFileKindMeta, formatFileSize } from '../../../utils/fileFormats'
import {
  LOAN_NOTE_CATEGORIES,
  getNoteCategoryMeta,
  autoCorrectLastWord,
  findSpellingSuggestions,
  polishNoteText,
  getNoteAutoSuggestions,
  inferNoteFromFilename,
  inferNoteCategoryFromText,
} from '../utils/loanNotesAssistant'
import ProtectedDocumentDeleteModal from './ProtectedDocumentDeleteModal'
import OptimizeImagesToggle from '../../../components/OptimizeImagesToggle'

function AttachmentThumbnail({ doc, onOpen, onRequestDelete }) {
  const kind = classifyFileKind(doc.document_name, doc.mime_type)
  const kindMeta = getFileKindMeta(kind)
  const isImage = kind === 'image'
  const [signedUrl, setSignedUrl] = useState(null)

  useEffect(() => {
    let cancelled = false
    if (!isImage || !doc.file_path) return
    createLoanDocumentSignedUrl(doc.file_path, 3600)
      .then((url) => {
        if (!cancelled) setSignedUrl(url)
      })
      .catch(() => {
        if (!cancelled) setSignedUrl(null)
      })
    return () => {
      cancelled = true
    }
  }, [isImage, doc.file_path])

  return (
    <div className="group rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 overflow-hidden flex flex-col">
      <button
        type="button"
        onClick={() => onOpen(doc)}
        className="relative h-24 w-full flex items-center justify-center bg-slate-100 dark:bg-slate-800 hover:opacity-95 transition-opacity cursor-pointer overflow-hidden"
        title={`Open ${doc.document_name}`}
      >
        {isImage && signedUrl ? (
          <img src={signedUrl} alt={doc.document_name} className="w-full h-full object-cover" />
        ) : isImage ? (
          <ImageIcon className="w-7 h-7 text-indigo-500" />
        ) : (
          <div className="flex flex-col items-center gap-1 text-slate-600 dark:text-slate-300">
            <FileText className="w-7 h-7" />
            <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${kindMeta.badgeClass}`}>
              {kindMeta.label}
            </span>
          </div>
        )}
        <span className="absolute top-1.5 left-1.5 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-emerald-600/90 text-white text-[9px] font-bold shadow-xs">
          <Lock className="w-2.5 h-2.5" /> Protected
        </span>
      </button>

      <div className="p-2 flex items-center justify-between gap-1.5 text-[11px]">
        <div className="min-w-0">
          <p className="font-semibold text-slate-800 dark:text-slate-100 truncate">{doc.document_name}</p>
          <p className="text-[10px] text-slate-500 dark:text-slate-400">
            {kindMeta.label} {formatFileSize(doc.file_size) ? `• ${formatFileSize(doc.file_size)}` : ''}
          </p>
        </div>
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={() => onOpen(doc)}
            aria-label={`Download ${doc.document_name}`}
            className="p-1 rounded-lg text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 cursor-pointer"
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            data-testid={`delete-protected-doc-${doc.id}`}
            onClick={() => onRequestDelete(doc)}
            aria-label={`Unlock and delete ${doc.document_name}`}
            title="Protected file — requires typing DELETE to remove"
            className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  )
}

export default function LoanNotesTab({
  loans = [],
  selectedLoan = null,
  notes = [],
  documents = [],
  notesSchemaPending = false,
  onSaveNote,
  onDeleteNote,
  onDeleteProtectedDoc,
}) {
  const [filterLoanId, setFilterLoanId] = useState(selectedLoan?.id || 'all')
  const [filterCategory, setFilterCategory] = useState('all')
  const [searchQuery, setSearchQuery] = useState('')

  const [composerOpen, setComposerOpen] = useState(false)
  const [editingNote, setEditingNote] = useState(null)
  const [loanId, setLoanId] = useState(selectedLoan?.id || loans[0]?.id || '')
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [noteCategory, setNoteCategory] = useState('general')
  const [isPinned, setIsPinned] = useState(false)
  const [autoCorrectEnabled, setAutoCorrectEnabled] = useState(true)
  const [lastCorrection, setLastCorrection] = useState(null)
  const [queuedFiles, setQueuedFiles] = useState([])
  const [dragActive, setDragActive] = useState(false)
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)
  const [actionError, setActionError] = useState('')
  const [protectedDeleteDoc, setProtectedDeleteDoc] = useState(null)

  const effectiveLoanId = selectedLoan?.id || filterLoanId

  const docsByNoteId = useMemo(() => {
    const map = new Map()
    for (const d of documents || []) {
      if (!d.note_id) continue
      if (!map.has(d.note_id)) map.set(d.note_id, [])
      map.get(d.note_id).push(d)
    }
    return map
  }, [documents])

  const filteredNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return (notes || [])
      .filter((n) => {
        if (effectiveLoanId !== 'all' && n.loan_id !== effectiveLoanId) return false
        if (filterCategory !== 'all' && n.note_category !== filterCategory) return false
        if (q) {
          const attached = (docsByNoteId.get(n.id) || []).map((d) => d.document_name).join(' ')
          const hay = `${n.title} ${n.content} ${attached}`.toLowerCase()
          if (!hay.includes(q)) return false
        }
        return true
      })
      .sort((a, b) => {
        if (Boolean(a.is_pinned) !== Boolean(b.is_pinned)) return a.is_pinned ? -1 : 1
        return String(b.updated_at || b.created_at || '').localeCompare(String(a.updated_at || a.created_at || ''))
      })
  }, [notes, effectiveLoanId, filterCategory, searchQuery, docsByNoteId])

  const titleSuggestions = useMemo(
    () => getNoteAutoSuggestions({ query: title, field: 'title', existingNotes: notes }),
    [title, notes]
  )

  const bodySuggestions = useMemo(
    () => getNoteAutoSuggestions({ query: content, field: 'body', existingNotes: notes }),
    [content, notes]
  )

  const spellingSuggestions = useMemo(
    () => findSpellingSuggestions(`${title} ${content}`),
    [title, content]
  )

  const suggestedCategory = useMemo(() => {
    const inferred = inferNoteCategoryFromText(`${title} ${content}`)
    return inferred && inferred !== noteCategory ? inferred : null
  }, [title, content, noteCategory])

  const openNewComposer = () => {
    setEditingNote(null)
    setLoanId(selectedLoan?.id || (filterLoanId !== 'all' ? filterLoanId : loans[0]?.id || ''))
    setTitle('')
    setContent('')
    setNoteCategory('general')
    setIsPinned(false)
    setQueuedFiles([])
    setLastCorrection(null)
    setFormError('')
    setComposerOpen(true)
  }

  const openEditComposer = (note) => {
    setEditingNote(note)
    setLoanId(note.loan_id)
    setTitle(note.title || '')
    setContent(note.content || '')
    setNoteCategory(note.note_category || 'general')
    setIsPinned(Boolean(note.is_pinned))
    setQueuedFiles([])
    setLastCorrection(null)
    setFormError('')
    setComposerOpen(true)
  }

  const handleFieldChange = (field, nextVal) => {
    const prevVal = field === 'title' ? title : content
    let finalVal = nextVal

    if (autoCorrectEnabled && nextVal.length === prevVal.length + 1) {
      const result = autoCorrectLastWord(nextVal)
      if (result.changed) {
        finalVal = result.text
        setLastCorrection({
          field,
          prevText: nextVal,
          original: result.changed.original,
          corrected: result.changed.corrected,
        })
      }
    }

    if (field === 'title') setTitle(finalVal)
    else setContent(finalVal)
    if (formError) setFormError('')
  }

  const handleUndoCorrection = () => {
    if (!lastCorrection) return
    if (lastCorrection.field === 'title') setTitle(lastCorrection.prevText)
    else setContent(lastCorrection.prevText)
    setLastCorrection(null)
  }

  const handlePolish = () => {
    const t = polishNoteText(title)
    const c = polishNoteText(content)
    setTitle(t.text)
    setContent(c.text)
    const total = t.fixesCount + c.fixesCount
    setLastCorrection(
      total > 0 ? { field: 'both', prevText: null, original: `${total} typo(s)`, corrected: 'polished' } : null
    )
  }

  const handleApplySpellingFix = (orig, corr) => {
    const rx = new RegExp(`\\b${orig}\\b`, 'gi')
    setTitle((prev) => prev.replace(rx, corr))
    setContent((prev) => prev.replace(rx, corr))
  }

  const queueSelectedFiles = (fileList) => {
    const arr = Array.from(fileList || [])
    if (arr.length === 0) return
    const valid = []
    for (const file of arr) {
      const check = validateLoanDocumentFile(file)
      if (!check.valid) {
        setFormError(`${file.name}: ${check.error}`)
        return
      }
      valid.push(file)
    }
    setQueuedFiles((prev) => [...prev, ...valid])
    setFormError('')

    // Auto-suggest title & category from first attached PDF/image if blank
    if (!title.trim() && valid[0]) {
      const { suggestedTitle, suggestedCategory: cat } = inferNoteFromFilename(valid[0].name)
      if (suggestedTitle) setTitle(suggestedTitle)
      if (cat && noteCategory === 'general') setNoteCategory(cat)
    }
  }

  const handleOpenAttachment = async (doc) => {
    setActionError('')
    try {
      const url = await createLoanDocumentSignedUrl(doc.file_path)
      if (url) window.open(url, '_blank', 'noopener,noreferrer')
    } catch (err) {
      setActionError(err?.message || 'Unable to open secure document link.')
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (saving) return
    const cleanTitle = title.trim()
    if (!loanId) return setFormError('Please select a loan.')
    if (!cleanTitle) return setFormError('Please enter a note title.')

    setSaving(true)
    setFormError('')
    try {
      await onSaveNote({
        editNoteId: editingNote?.id || null,
        payload: {
          loan_id: loanId,
          title: cleanTitle,
          content: content.trim(),
          note_category: noteCategory,
          is_pinned: isPinned,
        },
        files: queuedFiles,
      })
      setComposerOpen(false)
      setQueuedFiles([])
    } catch (err) {
      setFormError(err?.message || 'Could not save note and attachments.')
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteNoteClick = async (note) => {
    const attached = docsByNoteId.get(note.id) || []
    if (attached.length > 0) {
      setActionError(
        `"${note.title}" has ${attached.length} protected PDF/image attachment(s). To erase them, unlock and type DELETE on each file first.`
      )
      return
    }
    setActionError('')
    try {
      await onDeleteNote(note.id)
    } catch (err) {
      setActionError(err?.message || 'Could not delete note.')
    }
  }

  const editingExistingDocs = editingNote ? docsByNoteId.get(editingNote.id) || [] : []

  return (
    <div className="space-y-4">
      {notesSchemaPending && (
        <div role="alert" className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">Loan Notes database upgrade pending</p>
            <p className="mt-0.5 opacity-90">
              Run <code>supabase/migrations/019_loan_notes_and_protected_docs.sql</code> in Supabase Dashboard → SQL Editor to activate permanent note storage &amp; database-enforced PDF/image delete protection.
            </p>
          </div>
        </div>
      )}

      {/* Permanent Protection Banner */}
      <div className="rounded-2xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/25 px-4 py-3 flex items-start gap-2.5 text-xs text-emerald-900 dark:text-emerald-200">
        <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
        <p>
          <strong>Protected Vault:</strong> Every PDF and image stored under Notes is permanently locked in private storage. Editing a note, archiving or removing a loan, or accidental clicks can <strong>never</strong> erase them unless you explicitly unlock a file and type <code>DELETE</code>.
        </p>
      </div>

      {actionError && (
        <div role="alert" className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between gap-2">
          <span className="flex items-center gap-2"><AlertCircle className="w-4 h-4 shrink-0" /> {actionError}</span>
          <button type="button" onClick={() => setActionError('')} className="p-0.5 cursor-pointer"><X className="w-3.5 h-3.5" /></button>
        </div>
      )}

      {/* Toolbar */}
      <div className="card p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 flex-1">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search notes, PDFs, images..."
              spellCheck
              autoCorrect="on"
              className="input-field pl-8 text-xs py-2"
            />
          </div>
          {!selectedLoan && (
            <select value={filterLoanId} onChange={(e) => setFilterLoanId(e.target.value)} className="input-field text-xs py-2">
              <option value="all">All Loans</option>
              {loans.map((l) => (
                <option key={l.id} value={l.id}>{l.loan_name}</option>
              ))}
            </select>
          )}
          <select value={filterCategory} onChange={(e) => setFilterCategory(e.target.value)} className="input-field text-xs py-2">
            <option value="all">All Categories</option>
            {LOAN_NOTE_CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>{c.label}</option>
            ))}
          </select>
        </div>
        <button
          type="button"
          data-testid="add-loan-note-btn"
          disabled={loans.length === 0 || notesSchemaPending}
          onClick={openNewComposer}
          className="btn-primary text-xs px-4 py-2 inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-50"
        >
          <Plus className="w-3.5 h-3.5" /> Add Note / PDF / Image
        </button>
      </div>

      {/* Composer Card */}
      {composerOpen && (
        <form
          onSubmit={handleSubmit}
          data-testid="loan-note-composer"
          className="card border-indigo-200 dark:border-indigo-800/70 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                {editingNote ? 'Edit Note & Add Protected Attachments' : 'New Loan Note with PDF / Image Vault'}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Smart auto-suggestion &amp; auto-correction enabled as you type.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoCorrectEnabled}
                  onChange={(e) => setAutoCorrectEnabled(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600"
                />
                Auto-correct
              </label>
              <button
                type="button"
                onClick={handlePolish}
                data-testid="note-polish-btn"
                className="btn-secondary text-[11px] px-2.5 py-1.5 inline-flex items-center gap-1 cursor-pointer"
                title="Fix spelling, spacing, and capitalization"
              >
                <Wand2 className="w-3 h-3" /> Fix Spelling &amp; Format
              </button>
              <button type="button" onClick={() => setComposerOpen(false)} className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer" aria-label="Close note editor">
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {formError && (
            <div role="alert" className="flex items-start gap-2 p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          {lastCorrection && (
            <div data-testid="note-autocorrect-banner" className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800/70 text-[11px] text-indigo-800 dark:text-indigo-200">
              <span className="inline-flex items-center gap-1.5">
                <Check className="w-3 h-3" />
                Auto-corrected <strong>{lastCorrection.original}</strong> → <strong>{lastCorrection.corrected}</strong>
              </span>
              {lastCorrection.prevText !== null && (
                <button type="button" onClick={handleUndoCorrection} className="inline-flex items-center gap-1 font-semibold underline cursor-pointer">
                  <Undo2 className="w-3 h-3" /> Undo
                </button>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {!selectedLoan && (
              <div>
                <label className="label">Loan *</label>
                <select value={loanId} onChange={(e) => setLoanId(e.target.value)} className="input-field text-sm" required>
                  {loans.map((l) => (
                    <option key={l.id} value={l.id}>{l.loan_name}</option>
                  ))}
                </select>
              </div>
            )}
            <div className={selectedLoan ? 'sm:col-span-2' : 'sm:col-span-1'}>
              <label className="label">Note Title *</label>
              <input
                type="text"
                data-testid="loan-note-title-input"
                value={title}
                onChange={(e) => handleFieldChange('title', e.target.value)}
                placeholder="e.g. Sanction Letter, GST Receipt, NOC..."
                spellCheck
                autoCorrect="on"
                autoCapitalize="sentences"
                className="input-field text-sm"
                required
              />
            </div>
            <div>
              <label className="label">Category</label>
              <select value={noteCategory} onChange={(e) => setNoteCategory(e.target.value)} className="input-field text-sm">
                {LOAN_NOTE_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>{c.label}</option>
                ))}
              </select>
            </div>
          </div>

          {/* Live Title Auto-Suggestions */}
          {titleSuggestions.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5" data-testid="note-title-suggestions">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mr-1">Suggestions:</span>
              {titleSuggestions.map((s) => (
                <button
                  key={s.text}
                  type="button"
                  onClick={() => {
                    setTitle(s.text)
                    if (s.category) setNoteCategory(s.category)
                  }}
                  className="px-2.5 py-1 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:border-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300 text-[11px] font-medium text-slate-600 dark:text-slate-300 transition-colors cursor-pointer"
                >
                  {s.isHistory ? '↺ ' : '+ '}
                  {s.text}
                </button>
              ))}
            </div>
          )}

          {suggestedCategory && (
            <button
              type="button"
              onClick={() => setNoteCategory(suggestedCategory)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-[11px] text-amber-800 dark:text-amber-200 cursor-pointer"
            >
              <Sparkles className="w-3 h-3" />
              Suggested category: <strong>{getNoteCategoryMeta(suggestedCategory).label}</strong> (Click to apply)
            </button>
          )}

          <div>
            <label className="label">Notes / Details</label>
            <textarea
              rows={4}
              data-testid="loan-note-body-input"
              value={content}
              onChange={(e) => handleFieldChange('content', e.target.value)}
              placeholder="Write remarks, reference numbers, bank officer details, or terms..."
              spellCheck
              autoCorrect="on"
              autoCapitalize="sentences"
              className="input-field text-sm leading-relaxed"
            />
          </div>

          {/* Spelling Suggestion Chips */}
          {spellingSuggestions.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5" data-testid="note-spelling-suggestions">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-rose-500 mr-1">Spelling:</span>
              {spellingSuggestions.map((sp) => (
                <button
                  key={sp.original}
                  type="button"
                  onClick={() => handleApplySpellingFix(sp.original, sp.corrected)}
                  className="px-2 py-0.5 rounded-full bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-[11px] text-rose-700 dark:text-rose-300 cursor-pointer hover:bg-rose-100"
                >
                  {sp.original} → <strong>{sp.corrected}</strong>
                </button>
              ))}
            </div>
          )}

          {/* Body Phrase Quick-Inserts */}
          {bodySuggestions.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mr-1">Quick phrases:</span>
              {bodySuggestions.map((s) => (
                <button
                  key={s.text}
                  type="button"
                  onClick={() => setContent((prev) => (prev.trim() ? `${prev.trim()} ${s.text}` : s.text))}
                  className="px-2.5 py-1 rounded-full bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/70 dark:border-indigo-800/60 text-[11px] text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/40 cursor-pointer text-left"
                >
                  + {s.text.length > 52 ? `${s.text.slice(0, 52)}…` : s.text}
                </button>
              ))}
            </div>
          )}

          {/* Protected PDF / Image Upload Dropzone */}
          <div
            onDragOver={(e) => {
              e.preventDefault()
              setDragActive(true)
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault()
              setDragActive(false)
              queueSelectedFiles(e.dataTransfer.files)
            }}
            className={`rounded-2xl border-2 border-dashed p-4 text-center transition-colors ${
              dragActive
                ? 'border-indigo-500 bg-indigo-50/60 dark:bg-indigo-950/30'
                : 'border-slate-300 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/40'
            }`}
          >
            <UploadCloud className="w-6 h-6 text-indigo-600 dark:text-indigo-400 mx-auto mb-1.5" />
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Drop PDF or Images here, or{' '}
              <label className="text-indigo-600 dark:text-indigo-400 underline cursor-pointer">
                browse files
                <input
                  type="file"
                  multiple
                  accept={ATTACHMENT_ACCEPT_ATTR}
                  data-testid="loan-note-file-input"
                  onChange={(e) => {
                    queueSelectedFiles(e.target.files)
                    e.target.value = ''
                  }}
                  className="hidden"
                />
              </label>
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {SUPPORTED_TYPES_LABEL} • Stored permanently with delete lock
            </p>

            {queuedFiles.length > 0 && (
              <div className="mt-3 flex flex-wrap justify-center gap-2">
                {queuedFiles.map((f, idx) => (
                  <span key={`${f.name}-${idx}`} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-medium">
                    {f.type.startsWith('image/') ? <ImageIcon className="w-3.5 h-3.5 text-indigo-500" /> : <FileText className="w-3.5 h-3.5 text-rose-500" />}
                    <span className="max-w-[160px] truncate">{f.name}</span>
                    <button
                      type="button"
                      onClick={() => setQueuedFiles((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-slate-400 hover:text-rose-600 cursor-pointer"
                      aria-label={`Remove queued ${f.name}`}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          {editingExistingDocs.length > 0 && (
            <div className="space-y-2">
              <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                <Lock className="w-3 h-3" /> Existing Protected Attachments (kept safe automatically when saving edits)
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {editingExistingDocs.map((doc) => (
                  <AttachmentThumbnail
                    key={doc.id}
                    doc={doc}
                    onOpen={handleOpenAttachment}
                    onRequestDelete={setProtectedDeleteDoc}
                  />
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="flex flex-col gap-2">
              <OptimizeImagesToggle />
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer">
                <input type="checkbox" checked={isPinned} onChange={(e) => setIsPinned(e.target.checked)} className="rounded border-slate-300 text-indigo-600" />
                <Pin className="w-3.5 h-3.5" /> Pin note to top
              </label>
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={() => setComposerOpen(false)} disabled={saving} className="btn-secondary text-xs px-4 py-2 cursor-pointer">
                Cancel
              </button>
              <button type="submit" disabled={saving} data-testid="loan-note-submit-btn" className="btn-primary text-xs px-5 py-2 cursor-pointer">
                {saving ? 'Saving...' : editingNote ? 'Save Note Changes' : 'Save Protected Note'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Notes Grid */}
      {filteredNotes.length === 0 ? (
        <div className="card p-10 text-center space-y-2">
          <FileText className="w-9 h-9 text-slate-300 dark:text-slate-600 mx-auto" />
          <p className="text-sm font-bold text-slate-800 dark:text-slate-200">No loan notes saved yet</p>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Store sanction letters, EMI receipts, NOCs, legal reports, screenshots, and notes permanently. Nothing is ever deleted unless you explicitly unlock it.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredNotes.map((note) => {
            const loan = loans.find((l) => l.id === note.loan_id)
            const catMeta = getNoteCategoryMeta(note.note_category)
            const attached = docsByNoteId.get(note.id) || []

            return (
              <article
                key={note.id}
                data-testid={`loan-note-card-${note.id}`}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 sm:p-5 shadow-2xs space-y-3 flex flex-col"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 mb-1">
                      {note.is_pinned && (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-indigo-100 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold">
                          <Pin className="w-2.5 h-2.5" /> Pinned
                        </span>
                      )}
                      <span className={`px-2 py-0.5 rounded-md text-[10px] font-semibold ${catMeta.badgeClass}`}>
                        {catMeta.label}
                      </span>
                      {!selectedLoan && loan && (
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 truncate max-w-[140px]">
                          • {loan.loan_name}
                        </span>
                      )}
                    </div>
                    <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">{note.title}</h4>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Updated {formatDate(String(note.updated_at || note.created_at).slice(0, 10))}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditComposer(note)}
                      aria-label={`Edit note ${note.title}`}
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteNoteClick(note)}
                      aria-label={`Delete note ${note.title}`}
                      title={attached.length > 0 ? 'Protected files attached — unlock files first' : 'Delete note'}
                      className={`p-1.5 rounded-lg border cursor-pointer ${
                        attached.length > 0
                          ? 'border-emerald-200 dark:border-emerald-800/60 text-emerald-600 dark:text-emerald-400 opacity-70'
                          : 'border-rose-200 dark:border-rose-800/60 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30'
                      }`}
                    >
                      {attached.length > 0 ? <Lock className="w-3.5 h-3.5" /> : <Trash2 className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

                {note.content && (
                  <p className="text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                    {note.content}
                  </p>
                )}

                {attached.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                    {attached.map((doc) => (
                      <AttachmentThumbnail
                        key={doc.id}
                        doc={doc}
                        onOpen={handleOpenAttachment}
                        onRequestDelete={setProtectedDeleteDoc}
                      />
                    ))}
                  </div>
                )}
              </article>
            )
          })}
        </div>
      )}

      {/* Standalone Protected Delete Modal */}
      <ProtectedDocumentDeleteModal
        doc={protectedDeleteDoc}
        onCancel={() => setProtectedDeleteDoc(null)}
        onConfirmDelete={async (doc, confirmPhrase) => {
          await onDeleteProtectedDoc(doc, confirmPhrase)
        }}
      />
    </div>
  )
}
