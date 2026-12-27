import { useState, useEffect, useCallback, useMemo } from 'react'
import {
  StickyNote,
  Plus,
  Search,
  Pin,
  ShieldCheck,
  AlertTriangle,
  AlertCircle,
  Edit3,
  Trash2,
  Lock,
  UploadCloud,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  FileSpreadsheet,
  Presentation,
  FileArchive,
  File,
  Sparkles,
  Wand2,
  Check,
  Undo2,
  X,
} from 'lucide-react'
import Layout from '../components/Layout'
import LoadingSpinner from '../components/LoadingSpinner'
import { PageHeader } from '../components/DesignSystem'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { formatDate } from '../utils/dateUtils'
import {
  ATTACHMENT_ACCEPT_ATTR,
  SUPPORTED_TYPES_LABEL,
  classifyFileKind,
  getFileKindMeta,
  validateAttachmentFile,
  formatFileSize,
} from '../utils/fileFormats'
import {
  autoCorrectLastWord,
  findSpellingSuggestions,
  polishNoteText,
  inferNoteFromFilename,
} from '../features/loans/utils/loanNotesAssistant'
import ProtectedDocumentDeleteModal from '../features/loans/components/ProtectedDocumentDeleteModal'
import OptimizeImagesToggle from '../components/OptimizeImagesToggle'
import { formatSavingsSummary } from '../utils/imageOptimizer'
import {
  fetchNotesVaultData,
  saveVaultNoteWithFiles,
  deleteVaultNoteRecord,
  deleteProtectedVaultFileAndObject,
  createVaultFileSignedUrl,
} from '../features/notes/api/notesVaultRepository'

const VAULT_CATEGORIES = [
  { id: 'general', label: 'General' },
  { id: 'finance', label: 'Finance' },
  { id: 'loans', label: 'Loans & EMIs' },
  { id: 'tax', label: 'Tax & Receipts' },
  { id: 'property', label: 'Property' },
  { id: 'insurance', label: 'Insurance' },
  { id: 'work', label: 'Work / Decks' },
  { id: 'personal', label: 'Personal' },
  { id: 'other', label: 'Other' },
]

const FILE_KIND_FILTERS = [
  { id: 'all', label: 'All Notes' },
  { id: 'pdf', label: 'PDFs' },
  { id: 'image', label: 'Images' },
  { id: 'doc', label: 'Word Docs' },
  { id: 'ppt', label: 'PowerPoints' },
  { id: 'sheet', label: 'Spreadsheets' },
  { id: 'text', label: 'Text / Data' },
  { id: 'archive', label: 'ZIP' },
]

function KindIcon({ kind, className = 'w-5 h-5' }) {
  switch (kind) {
    case 'image':
      return <ImageIcon className={`${className} text-indigo-500`} />
    case 'pdf':
      return <FileText className={`${className} text-rose-500`} />
    case 'doc':
      return <FileText className={`${className} text-blue-600`} />
    case 'ppt':
      return <Presentation className={`${className} text-orange-500`} />
    case 'sheet':
      return <FileSpreadsheet className={`${className} text-emerald-600`} />
    case 'archive':
      return <FileArchive className={`${className} text-amber-600`} />
    default:
      return <File className={`${className} text-slate-500`} />
  }
}

function VaultFileTile({ file, onOpen, onRequestDelete }) {
  const kind = file.file_kind || classifyFileKind(file.file_name, file.mime_type)
  const meta = getFileKindMeta(kind)
  const [thumbUrl, setThumbUrl] = useState(null)

  useEffect(() => {
    let cancelled = false
    if (kind !== 'image' || !file.file_path) return
    createVaultFileSignedUrl(file.file_path, 3600)
      .then((u) => {
        if (!cancelled) setThumbUrl(u)
      })
      .catch(() => {
        if (!cancelled) setThumbUrl(null)
      })
    return () => {
      cancelled = true
    }
  }, [kind, file.file_path])

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 overflow-hidden flex flex-col">
      <button
        type="button"
        onClick={() => onOpen(file)}
        className="relative h-20 w-full flex items-center justify-center bg-slate-100 dark:bg-slate-800 hover:opacity-95 transition-opacity cursor-pointer overflow-hidden"
        title={`Open ${file.file_name}`}
      >
        {kind === 'image' && thumbUrl ? (
          <img src={thumbUrl} alt={file.file_name} className="w-full h-full object-cover" />
        ) : (
          <div className="flex flex-col items-center gap-1">
            <KindIcon kind={kind} className="w-6 h-6" />
            <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${meta.badgeClass}`}>
              {meta.label}
            </span>
          </div>
        )}
        <span className="absolute top-1 left-1 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-600/90 text-white text-[9px] font-bold">
          <Lock className="w-2.5 h-2.5" /> Protected
        </span>
      </button>
      <div className="p-2 flex items-center justify-between gap-1 text-[11px]">
        <div className="min-w-0">
          <p className="font-semibold text-slate-800 dark:text-slate-100 truncate">{file.file_name}</p>
          <p className="text-[10px] text-slate-500 dark:text-slate-400">
            {meta.label} {formatFileSize(file.file_size) ? `• ${formatFileSize(file.file_size)}` : ''}
          </p>
        </div>
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={() => onOpen(file)}
            aria-label={`Open ${file.file_name}`}
            className="p-1 rounded-lg text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 cursor-pointer"
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            data-testid={`vault-delete-file-${file.id}`}
            onClick={() => onRequestDelete(file)}
            aria-label={`Unlock and delete ${file.file_name}`}
            className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  )
}

export default function NotesVaultPage() {
  const { user } = useAuth()
  const toast = useToast()

  const [notes, setNotes] = useState([])
  const [files, setFiles] = useState([])
  const [loans, setLoans] = useState([])
  const [loading, setLoading] = useState(true)
  const [schemaPending, setSchemaPending] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [actionError, setActionError] = useState('')

  const [searchQuery, setSearchQuery] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [fileKindFilter, setFileKindFilter] = useState('all')

  const [composerOpen, setComposerOpen] = useState(false)
  const [editingNote, setEditingNote] = useState(null)
  const [viewingNote, setViewingNote] = useState(null)
  const [deleteFileTarget, setDeleteFileTarget] = useState(null)

  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [category, setCategory] = useState('general')
  const [customCategoryInput, setCustomCategoryInput] = useState('')
  const [tagsText, setTagsText] = useState('')
  const [linkedLoanId, setLinkedLoanId] = useState('')
  const [isPinned, setIsPinned] = useState(false)
  const [queuedFiles, setQueuedFiles] = useState([])
  const [dragActive, setDragActive] = useState(false)
  const [autoCorrect, setAutoCorrect] = useState(true)
  const [lastCorrection, setLastCorrection] = useState(null)
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)

  const loadAll = useCallback(async () => {
    if (!user?.id) return
    setLoading(true)
    setLoadError('')
    setSchemaPending(false)
    try {
      const res = await fetchNotesVaultData(user.id)
      setNotes(res.notes)
      setFiles(res.files)
      setLoans(res.loans)
    } catch (err) {
      if (err?.isSchemaPending) {
        setSchemaPending(true)
      } else {
        setLoadError(err?.message || 'Unable to load Notes Vault.')
      }
    } finally {
      setLoading(false)
    }
  }, [user?.id])

  useEffect(() => {
    loadAll()
  }, [loadAll])

  const filesByNoteId = useMemo(() => {
    const map = new Map()
    for (const f of files) {
      if (!map.has(f.note_id)) map.set(f.note_id, [])
      map.get(f.note_id).push(f)
    }
    return map
  }, [files])

  const allCategories = useMemo(() => {
    const baseIds = new Set(VAULT_CATEGORIES.map((c) => c.id))
    const extras = []
    for (const n of notes) {
      const id = String(n.category || '').trim()
      if (id && !baseIds.has(id) && !extras.some((e) => e.id === id)) {
        extras.push({ id, label: id })
      }
    }
    return [...VAULT_CATEGORIES, ...extras]
  }, [notes])

  const filteredNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return notes.filter((n) => {
      const attached = filesByNoteId.get(n.id) || []
      if (categoryFilter !== 'all' && n.category !== categoryFilter) return false
      if (fileKindFilter !== 'all' && !attached.some((f) => (f.file_kind || classifyFileKind(f.file_name, f.mime_type)) === fileKindFilter)) {
        return false
      }
      if (q) {
        const hay = [
          n.title,
          n.content,
          ...(Array.isArray(n.tags) ? n.tags : []),
          ...attached.map((f) => f.file_name),
        ].join(' ').toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [notes, filesByNoteId, categoryFilter, fileKindFilter, searchQuery])

  const spellingSuggestions = useMemo(() => findSpellingSuggestions(`${title} ${content}`), [title, content])

  const openNewComposer = () => {
    setEditingNote(null)
    setTitle('')
    setContent('')
    setCategory('general')
    setCustomCategoryInput('')
    setTagsText('')
    setLinkedLoanId('')
    setIsPinned(false)
    setQueuedFiles([])
    setLastCorrection(null)
    setFormError('')
    setComposerOpen(true)
  }

  const openEditComposer = (note) => {
    setEditingNote(note)
    setTitle(note.title || '')
    setContent(note.content || '')
    setCategory(note.category || 'general')
    setCustomCategoryInput('')
    setTagsText(Array.isArray(note.tags) ? note.tags.join(', ') : '')
    setLinkedLoanId(note.linked_loan_id || '')
    setIsPinned(Boolean(note.is_pinned))
    setQueuedFiles([])
    setLastCorrection(null)
    setFormError('')
    setViewingNote(null)
    setComposerOpen(true)
  }

  const handleFieldChange = (field, nextVal) => {
    const prevVal = field === 'title' ? title : content
    let finalVal = nextVal
    if (autoCorrect && nextVal.length === prevVal.length + 1) {
      const res = autoCorrectLastWord(nextVal)
      if (res.changed) {
        finalVal = res.text
        setLastCorrection({ field, prevText: nextVal, original: res.changed.original, corrected: res.changed.corrected })
      }
    }
    if (field === 'title') setTitle(finalVal)
    else setContent(finalVal)
    if (formError) setFormError('')
  }

  const handlePolish = () => {
    const t = polishNoteText(title)
    const c = polishNoteText(content)
    setTitle(t.text)
    setContent(c.text)
    const fixes = t.fixesCount + c.fixesCount
    setLastCorrection(fixes > 0 ? { field: 'both', prevText: null, original: `${fixes} typo(s)`, corrected: 'fixed' } : null)
  }

  const queueFiles = (fileList) => {
    const arr = Array.from(fileList || [])
    for (const f of arr) {
      const check = validateAttachmentFile(f)
      if (!check.valid) {
        setFormError(`${f.name}: ${check.error}`)
        return
      }
    }
    setQueuedFiles((prev) => [...prev, ...arr])
    setFormError('')
    if (!title.trim() && arr[0]) {
      const { suggestedTitle } = inferNoteFromFilename(arr[0].name)
      if (suggestedTitle) setTitle(suggestedTitle)
    }
  }

  const handleOpenFile = async (file) => {
    setActionError('')
    try {
      const url = await createVaultFileSignedUrl(file.file_path)
      if (url) window.open(url, '_blank', 'noopener,noreferrer')
    } catch (err) {
      setActionError(err?.message || 'Unable to generate secure file link.')
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (saving) return
    const cleanTitle = title.trim()
    const resolvedCategory = category === '__custom__' ? customCategoryInput.trim() : category
    if (!cleanTitle) return setFormError('Please enter a note title.')
    if (!resolvedCategory) return setFormError('Please enter a name for the new category.')
    if (resolvedCategory.length > 60) return setFormError('Category name must be 60 characters or fewer.')

    setSaving(true)
    setFormError('')
    try {
      const tags = [...new Set(tagsText.split(',').map((t) => t.trim()).filter(Boolean))].slice(0, 10)
      const { optimizationResults } = await saveVaultNoteWithFiles({
        userId: user.id,
        editNoteId: editingNote?.id || null,
        payload: {
          title: cleanTitle,
          content: content.trim(),
          category: resolvedCategory,
          tags,
          linked_loan_id: linkedLoanId || null,
          is_pinned: isPinned,
        },
        files: queuedFiles,
      })
      const savingsMsg = formatSavingsSummary(optimizationResults)
      toast.success(
        queuedFiles.length > 0
          ? `Note saved with ${queuedFiles.length} protected file(s)${savingsMsg ? ` · ${savingsMsg}` : ''}.`
          : editingNote
            ? 'Note updated safely (existing files preserved).'
            : 'Note saved to vault.'
      )
      setComposerOpen(false)
      setQueuedFiles([])
      await loadAll()
    } catch (err) {
      setFormError(err?.message || 'Failed to save note.')
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteNote = async (note) => {
    const attached = filesByNoteId.get(note.id) || []
    if (attached.length > 0) {
      setActionError(`"${note.title}" has ${attached.length} protected file(s). Unlock and type DELETE on each file first.`)
      return
    }
    setActionError('')
    try {
      await deleteVaultNoteRecord({ userId: user.id, noteId: note.id })
      toast.info('Note deleted.')
      setViewingNote(null)
      await loadAll()
    } catch (err) {
      setActionError(err?.message || 'Could not delete note.')
    }
  }

  const handleConfirmDeleteFile = async (doc, confirmPhrase) => {
    await deleteProtectedVaultFileAndObject({ fileId: doc.id, confirmPhrase })
    toast.info(`Deleted protected file "${doc.document_name}".`)
    await loadAll()
  }

  return (
    <Layout title="Notes & Files">
      <div className="space-y-5 pb-20 sm:pb-6">
        <PageHeader
          title="Notes & Files Vault"
          description="Store all kinds of notes alongside PDFs, images, Word docs, PowerPoint decks, Excel sheets, text, CSV, JSON, and ZIP archives."
          actions={
            <button
              type="button"
              data-testid="add-vault-note-btn"
              disabled={schemaPending}
              onClick={openNewComposer}
              className="btn-primary text-sm px-4 py-2.5 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Plus className="w-4 h-4" /> New Note / Upload
            </button>
          }
        />

        {schemaPending && (
          <div role="alert" className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">Database migration required</p>
              <p className="mt-0.5 opacity-90">
                Run <code>supabase/migrations/020_universal_notes_vault.sql</code> in Supabase Dashboard → SQL Editor to activate the universal Notes &amp; Files Vault and expand multi-format upload limits (25 MB).
              </p>
            </div>
          </div>
        )}

        <div className="rounded-2xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/25 px-4 py-3 flex items-start gap-2.5 text-xs text-emerald-900 dark:text-emerald-200">
          <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
          <p>
            <strong>Permanent File Protection:</strong> Every PDF, image, Word doc, PPT, Excel sheet, or archive is stored privately with a database delete lock. Nothing can be erased unless you explicitly unlock it and type <code>DELETE</code>.
          </p>
        </div>

        {(loadError || actionError) && (
          <div role="alert" className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between gap-2">
            <span className="flex items-center gap-2"><AlertCircle className="w-4 h-4 shrink-0" /> {loadError || actionError}</span>
            <button type="button" onClick={() => { setLoadError(''); setActionError('') }} className="cursor-pointer"><X className="w-3.5 h-3.5" /></button>
          </div>
        )}

        {/* Filters */}
        <div className="card p-3.5 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="sm:col-span-2 relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search titles, text, tags, filenames (pdf, docx, pptx...)"
                className="input-field pl-9 text-xs py-2"
              />
            </div>
            <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} className="input-field text-xs py-2">
              <option value="all">All Categories</option>
              {allCategories.map((c) => (
                <option key={c.id} value={c.id}>{c.label}</option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {FILE_KIND_FILTERS.map((fk) => (
              <button
                key={fk.id}
                type="button"
                onClick={() => setFileKindFilter(fk.id)}
                className={`px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  fileKindFilter === fk.id
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {fk.label}
              </button>
            ))}
          </div>
        </div>

        {/* Composer */}
        {composerOpen && (
          <form onSubmit={handleSubmit} data-testid="vault-note-composer" className="card border-indigo-200 dark:border-indigo-800 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                {editingNote ? 'Edit Note & Add Files' : 'Create Note & Attach Any File'}
              </h3>
              <div className="flex items-center gap-2">
                <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300 cursor-pointer">
                  <input type="checkbox" checked={autoCorrect} onChange={(e) => setAutoCorrect(e.target.checked)} className="rounded border-slate-300 text-indigo-600" />
                  Auto-correct
                </label>
                <button type="button" onClick={handlePolish} className="btn-secondary text-[11px] px-2.5 py-1.5 inline-flex items-center gap-1 cursor-pointer">
                  <Wand2 className="w-3 h-3" /> Fix Spelling
                </button>
                <button type="button" onClick={() => setComposerOpen(false)} className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer" aria-label="Close composer">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {formError && (
              <div role="alert" className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
                {formError}
              </div>
            )}

            {lastCorrection && (
              <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 text-[11px] text-indigo-800 dark:text-indigo-200">
                <span className="inline-flex items-center gap-1.5">
                  <Check className="w-3 h-3" /> Auto-corrected <strong>{lastCorrection.original}</strong> → <strong>{lastCorrection.corrected}</strong>
                </span>
                {lastCorrection.prevText !== null && (
                  <button
                    type="button"
                    onClick={() => {
                      if (lastCorrection.field === 'title') setTitle(lastCorrection.prevText)
                      else setContent(lastCorrection.prevText)
                      setLastCorrection(null)
                    }}
                    className="inline-flex items-center gap-1 font-semibold underline cursor-pointer"
                  >
                    <Undo2 className="w-3 h-3" /> Undo
                  </button>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="label">Title *</label>
                <input
                  type="text"
                  data-testid="vault-note-title-input"
                  value={title}
                  onChange={(e) => handleFieldChange('title', e.target.value)}
                  placeholder="e.g. Property Deed, Q4 Deck, Tax Proofs..."
                  spellCheck
                  autoCorrect="on"
                  autoCapitalize="sentences"
                  className="input-field text-sm"
                  required
                />
              </div>
              <div>
                <label className="label">Category</label>
                <select
                  data-testid="vault-note-category-select"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="input-field text-sm"
                >
                  {allCategories.map((c) => (
                    <option key={c.id} value={c.id}>{c.label}</option>
                  ))}
                  <option value="__custom__">+ Add New Category...</option>
                </select>
                {category === '__custom__' && (
                  <input
                    type="text"
                    data-testid="vault-note-custom-category-input"
                    value={customCategoryInput}
                    onChange={(e) => setCustomCategoryInput(e.target.value)}
                    placeholder="e.g. Medical, Passport, Vehicle"
                    maxLength={60}
                    className="input-field text-sm mt-2"
                    required
                  />
                )}
              </div>
            </div>

            <div>
              <label className="label">Notes / Content</label>
              <textarea
                rows={4}
                data-testid="vault-note-body-input"
                value={content}
                onChange={(e) => handleFieldChange('content', e.target.value)}
                placeholder="Write details, summaries, links, checklists, or key references..."
                spellCheck
                autoCorrect="on"
                autoCapitalize="sentences"
                className="input-field text-sm leading-relaxed"
              />
            </div>

            {spellingSuggestions.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-semibold uppercase text-rose-500">Spelling:</span>
                {spellingSuggestions.map((sp) => (
                  <button
                    key={sp.original}
                    type="button"
                    onClick={() => {
                      const rx = new RegExp(`\\b${sp.original}\\b`, 'gi')
                      setTitle((p) => p.replace(rx, sp.corrected))
                      setContent((p) => p.replace(rx, sp.corrected))
                    }}
                    className="px-2 py-0.5 rounded-full bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-[11px] text-rose-700 dark:text-rose-300 cursor-pointer"
                  >
                    {sp.original} → <strong>{sp.corrected}</strong>
                  </button>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="label">Tags (comma separated)</label>
                <input type="text" value={tagsText} onChange={(e) => setTagsText(e.target.value)} placeholder="tax, 2026, important" className="input-field text-sm" />
              </div>
              <div>
                <label className="label">Link to Loan (Optional)</label>
                <select value={linkedLoanId} onChange={(e) => setLinkedLoanId(e.target.value)} className="input-field text-sm">
                  <option value="">— Standalone note —</option>
                  {loans.map((l) => (
                    <option key={l.id} value={l.id}>{l.loan_name}</option>
                  ))}
                </select>
              </div>
            </div>

            {/* Multi-format dropzone */}
            <div
              onDragOver={(e) => { e.preventDefault(); setDragActive(true) }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault()
                setDragActive(false)
                queueFiles(e.dataTransfer.files)
              }}
              className={`rounded-2xl border-2 border-dashed p-5 text-center transition-colors ${
                dragActive ? 'border-indigo-500 bg-indigo-50/50 dark:bg-indigo-950/30' : 'border-slate-300 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/40'
              }`}
            >
              <UploadCloud className="w-6 h-6 text-indigo-600 dark:text-indigo-400 mx-auto mb-1.5" />
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Drop any files here, or{' '}
                <label className="text-indigo-600 dark:text-indigo-400 underline cursor-pointer">
                  browse
                  <input
                    type="file"
                    multiple
                    accept={ATTACHMENT_ACCEPT_ATTR}
                    data-testid="vault-note-file-input"
                    onChange={(e) => {
                      queueFiles(e.target.files)
                      e.target.value = ''
                    }}
                    className="hidden"
                  />
                </label>
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">{SUPPORTED_TYPES_LABEL}</p>
              {queuedFiles.length > 0 && (
                <div className="mt-3 flex flex-wrap justify-center gap-2">
                  {queuedFiles.map((f, idx) => (
                    <span key={`${f.name}-${idx}`} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-medium">
                      <KindIcon kind={classifyFileKind(f.name, f.type)} className="w-3.5 h-3.5" />
                      <span className="max-w-[170px] truncate">{f.name}</span>
                      <button type="button" onClick={() => setQueuedFiles((p) => p.filter((_, i) => i !== idx))} className="text-slate-400 hover:text-rose-600 cursor-pointer">
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="flex flex-col gap-2">
                <OptimizeImagesToggle />
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer">
                  <input type="checkbox" checked={isPinned} onChange={(e) => setIsPinned(e.target.checked)} className="rounded border-slate-300 text-indigo-600" />
                  <Pin className="w-3.5 h-3.5" /> Pin to top
                </label>
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={() => setComposerOpen(false)} disabled={saving} className="btn-secondary text-xs px-4 py-2 cursor-pointer">Cancel</button>
                <button type="submit" disabled={saving} data-testid="vault-note-submit-btn" className="btn-primary text-xs px-5 py-2 cursor-pointer">
                  {saving ? 'Saving...' : editingNote ? 'Save Changes' : 'Save Protected Note'}
                </button>
              </div>
            </div>
          </form>
        )}

        {/* Notes Grid */}
        {loading ? (
          <div className="py-12"><LoadingSpinner text="Loading Notes & Files Vault..." /></div>
        ) : filteredNotes.length === 0 ? (
          <div className="card p-10 text-center space-y-2">
            <StickyNote className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" />
            <p className="text-sm font-bold text-slate-800 dark:text-slate-200">Your Notes &amp; Files Vault is empty</p>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Save any kind of note with PDFs, images, Word documents, PowerPoint presentations, Excel sheets, text files, CSV, JSON, or ZIP archives.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredNotes.map((note) => {
              const attached = filesByNoteId.get(note.id) || []
              const catLabel = allCategories.find((c) => c.id === note.category)?.label || note.category || 'General'
              return (
                <article
                  key={note.id}
                  onClick={() => setViewingNote(note)}
                  data-testid={`vault-note-card-${note.id}`}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 shadow-2xs hover:border-indigo-300 dark:hover:border-indigo-700 transition-colors cursor-pointer flex flex-col gap-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 mb-1">
                        {note.is_pinned && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold">
                            <Pin className="w-2.5 h-2.5" /> Pinned
                          </span>
                        )}
                        <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] font-semibold">
                          {catLabel}
                        </span>
                      </div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">{note.title}</h3>
                      <p className="text-[11px] text-slate-400">Updated {formatDate(String(note.updated_at || note.created_at).slice(0, 10))}</p>
                    </div>
                    <div className="flex gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                      <button type="button" onClick={() => openEditComposer(note)} className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-indigo-600 cursor-pointer" aria-label="Edit note">
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteNote(note)}
                        className={`p-1.5 rounded-lg border cursor-pointer ${attached.length > 0 ? 'border-emerald-200 dark:border-emerald-800 text-emerald-600' : 'border-rose-200 dark:border-rose-800 text-rose-600'}`}
                        aria-label="Delete note"
                      >
                        {attached.length > 0 ? <Lock className="w-3.5 h-3.5" /> : <Trash2 className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>
                  {note.content && (
                    <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-3 whitespace-pre-wrap">{note.content}</p>
                  )}
                  {attached.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-auto pt-2 border-t border-slate-100 dark:border-slate-800">
                      {attached.slice(0, 4).map((f) => {
                        const kind = f.file_kind || classifyFileKind(f.file_name, f.mime_type)
                        const meta = getFileKindMeta(kind)
                        return (
                          <span key={f.id} className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold ${meta.badgeClass}`}>
                            <Lock className="w-2.5 h-2.5" /> {meta.label}
                          </span>
                        )
                      })}
                      {attached.length > 4 && (
                        <span className="text-[10px] text-slate-400 self-center">+{attached.length - 4} more</span>
                      )}
                    </div>
                  )}
                </article>
              )
            })}
          </div>
        )}
      </div>

      {/* View Note Card Modal */}
      {viewingNote && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          data-testid="vault-note-detail-modal"
          onClick={() => setViewingNote(null)}
        >
          <div onClick={(e) => e.stopPropagation()} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-2xl sm:rounded-2xl w-full sm:max-w-2xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">{viewingNote.title}</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {allCategories.find((c) => c.id === viewingNote.category)?.label || viewingNote.category || 'General'} • Updated {formatDate(String(viewingNote.updated_at || viewingNote.created_at).slice(0, 10))}
                </p>
              </div>
              <button type="button" onClick={() => setViewingNote(null)} className="p-1.5 text-slate-400 hover:text-slate-700 cursor-pointer" aria-label="Close note">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {viewingNote.content && (
                <p className="text-sm text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">{viewingNote.content}</p>
              )}
              {(filesByNoteId.get(viewingNote.id) || []).length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    Protected Attachments ({(filesByNoteId.get(viewingNote.id) || []).length})
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {(filesByNoteId.get(viewingNote.id) || []).map((f) => (
                      <VaultFileTile
                        key={f.id}
                        file={f}
                        onOpen={handleOpenFile}
                        onRequestDelete={(target) => setDeleteFileTarget({ ...target, document_name: target.file_name })}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>
            <div className="px-5 py-3.5 border-t border-slate-100 dark:border-slate-800 flex justify-between gap-2">
              <button type="button" onClick={() => handleDeleteNote(viewingNote)} className="text-xs font-semibold text-rose-600 px-3 py-2 cursor-pointer">
                Delete Note
              </button>
              <div className="flex gap-2">
                <button type="button" onClick={() => setViewingNote(null)} className="btn-secondary text-xs px-4 py-2 cursor-pointer">Close</button>
                <button type="button" onClick={() => openEditComposer(viewingNote)} className="btn-primary text-xs px-4 py-2 cursor-pointer">Edit / Add Files</button>
              </div>
            </div>
          </div>
        </div>
      )}

      <ProtectedDocumentDeleteModal
        doc={deleteFileTarget}
        onCancel={() => setDeleteFileTarget(null)}
        onConfirmDelete={handleConfirmDeleteFile}
      />
    </Layout>
  )
}
