import { useState, useEffect, useRef, lazy, Suspense } from 'react'
import { supabase } from '../lib/supabaseClient'
import { useAuth } from '../context/AuthContext'
import { today, currentTime } from '../utils/dateUtils'
import { Paperclip, FileText, Image as ImageIcon, X, UploadCloud, Camera, Sparkles, Clock, AlertTriangle, Mic, MicOff } from 'lucide-react'
const ReceiptScannerModal = lazy(() => import('./ReceiptScannerModal'))
import { hapticSuccess } from '../utils/haptics'
import {
  inferLocalCategorySuggestion,
  suggestCategoryWithAi,
  learnNoteCategoryMapping,
} from '../utils/categorySuggestionEngine'
import { parseVoiceExpense } from '../utils/voiceNlpParser'
import { enqueueOfflineMutation } from '../utils/offlineSyncQueue'
import { recordTransactionAudit } from '../utils/txAuditLog'
import { MAX_FINANCE_AMOUNT, transactionSchema, validateWithSchema } from '../utils/formSchemas'
import { buildPrivateReceiptRef, resolveReceiptUrl } from '../utils/receiptStorage'

const DRAFT_STORAGE_KEY = 'ft_tx_form_draft_v1'
const LAST_CAT_KEY = 'ft_last_quick_category_id'
const LAST_METHOD_KEY = 'ft_last_quick_payment_method_id'

const TRANSACTION_TYPES = [
  { value: 'expense', label: 'Expense' },
  { value: 'income',  label: 'Income'  },
  { value: 'savings', label: 'Transfer / Savings' },
  { value: 'debit',   label: 'Debit'   },
]

export default function TransactionForm({ onSuccess, onCancel, editData = null, minimal = false, initialType = null, autoStartVoice = false }) {
  const { user } = useAuth()
  const fileInputRef = useRef(null)
  const submittingRef = useRef(false)
  const recognitionRef = useRef(null)
  const pendingVoiceCategoryRef = useRef('')
  const [categories, setCategories] = useState([])
  const [paymentMethods, setPaymentMethods] = useState([])
  const [loadingCats, setLoadingCats] = useState(false)
  const [loadingMethods, setLoadingMethods] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [showAiScanner, setShowAiScanner] = useState(false)
  const [duplicateWarning, setDuplicateWarning] = useState(null)
  const [voiceListening, setVoiceListening] = useState(false)
  const [voiceInput, setVoiceInput] = useState('')
  const [voiceFeedback, setVoiceFeedback] = useState('')
  const [categorySuggestion, setCategorySuggestion] = useState(null)
  const [suggestingWithAi, setSuggestingWithAi] = useState(false)
  const [creatingSuggestedCat, setCreatingSuggestedCat] = useState(false)
  const [dismissedSuggestionNote, setDismissedSuggestionNote] = useState('')
  const manualCategoryPickedRef = useRef(Boolean(editData?.category_id))
  const aiSuggestionAbortRef = useRef(null)
  const speechSupported =
    typeof window !== 'undefined' &&
    Boolean(window.SpeechRecognition || window.webkitSpeechRecognition)

  const initialTime = (() => {
    if (editData?.tx_time) return editData.tx_time
    if (editData?.time) return editData.time
    if (editData?.created_at) {
      try {
        const d = new Date(editData.created_at)
        return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
      } catch {}
    }
    if (editData?.id) {
      try {
        const saved = localStorage.getItem(`ft_tx_time_${editData.id}`)
        if (saved) return saved
      } catch {}
    }
    return currentTime()
  })()

  const effectiveInitialType = (() => {
    if (!editData) return initialType || 'expense'
    if (editData.type === 'savings') return 'savings'
    try {
      if (editData.id && localStorage.getItem(`ft_tx_type_${editData.id}`) === 'savings') return 'savings'
    } catch {}
    if (editData.note && editData.note.startsWith('[Savings]')) return 'savings'
    return editData.type ?? 'expense'
  })()

  const cleanInitialNote = (() => {
    if (!editData?.note) return ''
    if (editData.note.startsWith('[Savings] ')) return editData.note.slice(10)
    if (editData.note === '[Savings]') return ''
    return editData.note
  })()

  const [form, setForm] = useState(() => {
    let rememberedMethod = ''
    try {
      rememberedMethod = localStorage.getItem(LAST_METHOD_KEY) || ''
    } catch {}

    if (!editData && !minimal && !initialType) {
      try {
        const savedDraft = sessionStorage.getItem(DRAFT_STORAGE_KEY)
        if (savedDraft) {
          const parsed = JSON.parse(savedDraft)
          if (parsed && typeof parsed === 'object' && (parsed.amount || parsed.note)) {
            const currentDay = today()
            return {
              type: parsed.type || 'expense',
              amount: parsed.amount || '',
              category_id: parsed.category_id || '',
              payment_method_id: parsed.payment_method_id || rememberedMethod || '',
              note: parsed.note || '',
              date: parsed.date && parsed.date >= currentDay ? parsed.date : currentDay,
              time: parsed.time || currentTime(),
            }
          }
        }
      } catch {}
    }
    return {
      type:              effectiveInitialType,
      amount:            editData?.amount            ?? '',
      category_id:       editData?.category_id       ?? '',
      payment_method_id: editData?.payment_method_id ?? rememberedMethod,
      note:              cleanInitialNote,
      date:              editData?.date              ?? today(),
      time:              initialTime,
    }
  })

  // Auto-save form draft during new entry so browser refresh doesn't discard data
  useEffect(() => {
    if (editData) return
    try {
      if (form.amount || form.note) {
        sessionStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(form))
      }
    } catch {}
  }, [form, editData])

  const initialReceipt = editData?.receipt_path || editData?.receipt_url || ''
  const [file, setFile] = useState(null)
  const [fileName, setFileName] = useState(initialReceipt ? 'Attached Document' : '')
  const [previewUrl, setPreviewUrl] = useState(initialReceipt)
  const [displayPreviewUrl, setDisplayPreviewUrl] = useState(
    initialReceipt && !initialReceipt.startsWith('receipts://') ? initialReceipt : ''
  )

  useEffect(() => {
    let active = true
    if (!previewUrl) {
      setDisplayPreviewUrl('')
      return undefined
    }
    if (!previewUrl.startsWith('receipts://') && !previewUrl.includes('/storage/v1/object/public/receipts/')) {
      setDisplayPreviewUrl(previewUrl)
      return undefined
    }
    resolveReceiptUrl(previewUrl).then((signed) => {
      if (active && signed) setDisplayPreviewUrl(signed)
    })
    return () => {
      active = false
    }
  }, [previewUrl])

  const [showQuickCat, setShowQuickCat] = useState(false)
  const [quickCatName, setQuickCatName] = useState('')
  const [addingQuickCat, setAddingQuickCat] = useState(false)

  // Load categories (include expense, sip, and debt types for outflows/savings) and payment methods
  const loadCats = async () => {
    if (!user) return
    setLoadingCats(true)
    const allowedTypes = form.type === 'income' ? ['income'] : ['expense', 'sip', 'debt']
    const { data } = await supabase
      .from('categories')
      .select('id, name, type')
      .eq('user_id', user.id)
      .in('type', allowedTypes)
      .order('name')
    const loaded = data || []
    setCategories(loaded)
    // Prevent remembered SIP/Debt categories from silently reclassifying normal expenses as capital transfers
    if (!editData && form.type === 'expense') {
      setForm((prev) => {
        if (!prev.category_id) return prev
        const chosen = loaded.find((c) => String(c.id) === String(prev.category_id))
        if (chosen && (chosen.type === 'sip' || chosen.type === 'debt')) {
          return { ...prev, category_id: '' }
        }
        return prev
      })
    }
    setLoadingCats(false)
  }

  useEffect(() => {
    loadCats()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, form.type])

  useEffect(() => {
    if (!user) return
    setLoadingMethods(true)
    supabase
      .from('payment_methods')
      .select('id, name, type')
      .eq('user_id', user.id)
      .order('type')
      .order('name')
      .then(({ data }) => {
        setPaymentMethods(data || [])
        setLoadingMethods(false)
      })
  }, [user])

  const handleChange = (e) => {
    const { name, value } = e.target

    if (name === 'category_id') {
      manualCategoryPickedRef.current = Boolean(value)
      setForm((prev) => ({
        ...prev,
        category_id: value,
      }))
      return
    }

    if (name === 'note') {
      if (value !== dismissedSuggestionNote) {
        setDismissedSuggestionNote('')
      }
      const localSuggestion = inferLocalCategorySuggestion({
        note: value,
        type: form.type,
        categories,
        userId: user?.id,
      })
      setCategorySuggestion(localSuggestion)

      setForm((prev) => ({
        ...prev,
        note: value,
        category_id:
          !manualCategoryPickedRef.current && localSuggestion?.categoryId
            ? localSuggestion.categoryId
            : prev.category_id,
      }))
      return
    }

    setForm((prev) => {
      return {
        ...prev,
        [name]: value,
        ...(name === 'type' && ((value === 'income') !== (prev.type === 'income'))
          ? { category_id: '' }
          : {}),
      }
    })
  }

  // Background AI refinement when note has no strong local rule match (consented users only)
  useEffect(() => {
    if (aiSuggestionAbortRef.current) {
      aiSuggestionAbortRef.current.abort()
      aiSuggestionAbortRef.current = null
    }

    const cleanNote = String(form.note || '').trim()
    if (editData || cleanNote.length < 4 || cleanNote === dismissedSuggestionNote) {
      setSuggestingWithAi(false)
      return undefined
    }

    const localCheck = inferLocalCategorySuggestion({
      note: cleanNote,
      type: form.type,
      categories,
      userId: user?.id,
    })
    if (localCheck) {
      setCategorySuggestion(localCheck)
      setSuggestingWithAi(false)
      return undefined
    }

    let active = true
    const timer = setTimeout(async () => {
      if (!active) return
      const controller = new AbortController()
      aiSuggestionAbortRef.current = controller
      setSuggestingWithAi(true)
      try {
        const aiRes = await suggestCategoryWithAi({
          note: cleanNote,
          type: form.type,
          categories,
          userId: user?.id,
          signal: controller.signal,
        })
        if (!active || controller.signal.aborted) return
        if (aiRes) {
          setCategorySuggestion(aiRes)
          if (!manualCategoryPickedRef.current && aiRes.categoryId) {
            setForm((prev) => ({
              ...prev,
              category_id: prev.category_id || aiRes.categoryId,
            }))
          }
        }
      } finally {
        if (active) setSuggestingWithAi(false)
      }
    }, 550)

    return () => {
      active = false
      clearTimeout(timer)
      if (aiSuggestionAbortRef.current) {
        aiSuggestionAbortRef.current.abort()
        aiSuggestionAbortRef.current = null
      }
    }
  }, [form.note, form.type, categories, user?.id, editData, dismissedSuggestionNote])

  const handleApplySuggestedCategory = async (suggestion) => {
    if (!suggestion) return
    if (suggestion.categoryId) {
      manualCategoryPickedRef.current = true
      setForm((prev) => ({ ...prev, category_id: suggestion.categoryId }))
      return
    }
    if (!user?.id || !suggestion.suggestedCategoryName || creatingSuggestedCat) return
    setCreatingSuggestedCat(true)
    try {
      const catType = form.type === 'income' ? 'income' : 'expense'
      const { data: createdCat, error: createErr } = await supabase
        .from('categories')
        .insert({
          user_id: user.id,
          name: suggestion.suggestedCategoryName,
          type: catType,
        })
        .select('id, name, type')
        .single()
      if (!createErr && createdCat) {
        await loadCats()
        manualCategoryPickedRef.current = true
        setForm((prev) => ({ ...prev, category_id: createdCat.id }))
        setCategorySuggestion((prev) =>
          prev ? { ...prev, categoryId: createdCat.id, categoryName: createdCat.name, needsCreation: false } : prev
        )
      }
    } finally {
      setCreatingSuggestedCat(false)
    }
  }

  // Inline duplicate transaction check before submission
  useEffect(() => {
    if (!user || editData || !form.amount || Number(form.amount) <= 0 || !form.date) {
      setDuplicateWarning(null)
      return
    }

    const timer = setTimeout(async () => {
      try {
        const { data } = await supabase
          .from('transactions')
          .select('id, amount, date, note, type')
          .eq('user_id', user.id)
          .eq('date', form.date)
          .eq('amount', Number(form.amount))
          .limit(1)

        if (data && data.length > 0) {
          const match = data[0]
          setDuplicateWarning({
            id: match.id,
            amount: match.amount,
            date: match.date,
            note: match.note,
          })
        } else {
          setDuplicateWarning(null)
        }
      } catch {
        // silent fallback
      }
    }, 350)

    return () => clearTimeout(timer)
  }, [user, editData, form.amount, form.date])

  const handleFileSelect = (e) => {
    const selected = e.target.files?.[0]
    if (!selected) return

    // 5MB limit
    if (selected.size > 5 * 1024 * 1024) {
      setError('Receipt file size must be less than 5MB.')
      return
    }

    setError('')
    setFile(selected)
    setFileName(selected.name)

    const reader = new FileReader()
    reader.onload = () => {
      setPreviewUrl(reader.result)
    }
    reader.readAsDataURL(selected)
  }

  const handleApplyExtracted = ({ amount, date, note, category, payment_method, previewUrl: scannedUrl, file: scannedFile }) => {
    // Attempt auto category matching
    let matchedCatId = form.category_id
    if (category && categories.length > 0) {
      const match = categories.find((c) => c.name.toLowerCase().includes(category.toLowerCase()) || category.toLowerCase().includes(c.name.toLowerCase()))
      if (match) matchedCatId = match.id
    }

    // Attempt auto payment method matching
    let matchedPmId = form.payment_method_id
    if (payment_method && paymentMethods.length > 0) {
      const match = paymentMethods.find((pm) => pm.name.toLowerCase().includes(payment_method.toLowerCase()) || pm.type.toLowerCase().includes(payment_method.toLowerCase()))
      if (match) matchedPmId = match.id
    }

    setForm((prev) => ({
      ...prev,
      amount: amount ? String(amount) : prev.amount,
      date: date || prev.date,
      note: note || prev.note,
      category_id: matchedCatId,
      payment_method_id: matchedPmId,
    }))

    if (scannedUrl) setPreviewUrl(scannedUrl)
    if (scannedFile) {
      setFile(scannedFile)
      setFileName(scannedFile.name)
    }
  }

  useEffect(() => {
    if (!pendingVoiceCategoryRef.current || categories.length === 0) return
    const target = pendingVoiceCategoryRef.current.toLowerCase()
    const match = categories.find(
      (c) => c.name.toLowerCase().includes(target) || target.includes(c.name.toLowerCase())
    )
    if (match) {
      setForm((prev) => ({ ...prev, category_id: match.id }))
      pendingVoiceCategoryRef.current = ''
    }
  }, [categories])

  const autoStartedVoiceRef = useRef(false)

  useEffect(() => {
    if (autoStartVoice && !editData && !autoStartedVoiceRef.current) {
      autoStartedVoiceRef.current = true
      const timer = setTimeout(() => {
        handleToggleVoiceInput()
      }, 180)
      return () => clearTimeout(timer)
    }
    return undefined
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStartVoice, editData])

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.abort?.()
      } catch {}
    }
  }, [])

  const applyVoiceTranscript = (rawTranscript) => {
    const cleanText = String(rawTranscript || '').trim()
    if (!cleanText) return
    const parsed = parseVoiceExpense(cleanText, { quickAddMode: true })
    if (!parsed) {
      setVoiceFeedback('Could not detect an amount. Try saying e.g. "Spent 450 on petrol via GPay".')
      return
    }

    const nextType = parsed.type || 'expense'
    let matchedCatId = ''
    if (nextType === form.type && parsed.category && categories.length > 0) {
      const targetCat = parsed.category.toLowerCase()
      const catMatch = categories.find(
        (c) => c.name.toLowerCase().includes(targetCat) || targetCat.includes(c.name.toLowerCase())
      )
      if (catMatch) matchedCatId = catMatch.id
      pendingVoiceCategoryRef.current = ''
    } else if (parsed.category) {
      pendingVoiceCategoryRef.current = parsed.category
    }

    let matchedPm = null
    if (paymentMethods.length > 0) {
      const lowerRaw = cleanText.toLowerCase()
      matchedPm = paymentMethods.find((pm) => lowerRaw.includes(pm.name.toLowerCase()))
      if (!matchedPm && parsed.paymentMethod) {
        const lowerMethod = parsed.paymentMethod.toLowerCase()
        matchedPm = paymentMethods.find(
          (pm) =>
            pm.name.toLowerCase().includes(lowerMethod) ||
            lowerMethod.includes(pm.name.toLowerCase()) ||
            pm.type.toLowerCase() === lowerMethod
        )
      }
    }

    setError('')
    setForm((prev) => ({
      ...prev,
      type: nextType,
      amount: String(parsed.amount),
      date: parsed.date || prev.date,
      note: parsed.description || prev.note,
      category_id: matchedCatId || (nextType === prev.type ? prev.category_id : ''),
      payment_method_id: matchedPm ? matchedPm.id : prev.payment_method_id,
    }))
    hapticSuccess()
    setVoiceFeedback(
      `Filled ₹${parsed.amount} (${nextType}${parsed.category ? ` · ${parsed.category}` : ''}${matchedPm ? ` · ${matchedPm.name}` : ''}). Review and save!`
    )
  }

  const handleToggleVoiceInput = () => {
    if (!speechSupported) {
      setVoiceFeedback('Live microphone dictation is unavailable in this browser. Type a quick phrase below instead.')
      return
    }

    if (voiceListening) {
      try {
        recognitionRef.current?.stop?.()
      } catch {}
      setVoiceListening(false)
      return
    }

    try {
      const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition
      const recognition = new SpeechRecognition()
      recognition.continuous = false
      recognition.interimResults = false
      recognition.lang = 'en-IN'

      recognition.onstart = () => {
        setVoiceListening(true)
        setVoiceFeedback('Listening... Speak naturally, e.g. "Spent 450 on petrol via GPay"')
      }

      recognition.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript || ''
        setVoiceListening(false)
        setVoiceInput(transcript)
        applyVoiceTranscript(transcript)
      }

      recognition.onerror = (event) => {
        setVoiceListening(false)
        if (event?.error === 'not-allowed') {
          setVoiceFeedback('Microphone access blocked. Allow mic permission or type your phrase below.')
        } else {
          setVoiceFeedback('Could not hear clearly. Try again or type your phrase below.')
        }
      }

      recognition.onend = () => {
        setVoiceListening(false)
      }

      recognitionRef.current = recognition
      recognition.start()
    } catch {
      setVoiceListening(false)
      setVoiceFeedback('Unable to start microphone. Type a quick phrase below to auto-fill.')
    }
  }

  const handleRemoveFile = () => {
    setFile(null)
    setFileName('')
    setPreviewUrl('')
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const validate = () => {
    const res = validateWithSchema(transactionSchema, {
      type: form.type,
      amount: form.amount,
      date: form.date,
      note: form.note,
    })
    return res.valid ? null : res.firstError
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    // Scenario 1: Synchronous mutex lock against rapid double-clicks
    if (submittingRef.current || saving) return

    setError('')
    const err = validate()
    if (err) {
      setError(err)
      return
    }

    submittingRef.current = true
    setSaving(true)
    try {
      const finalTime = form.time || currentTime()
      const combinedDateTime = new Date(`${form.date}T${finalTime}:00`).toISOString()

      const baseSnapshot = editData?.id
        ? {
            id: editData.id,
            user_id: user?.id,
            type: editData.type,
            amount: Number(editData.amount),
            category_id: editData.category_id || null,
            payment_method_id: editData.payment_method_id || null,
            note: editData.note || null,
            date: editData.date,
          }
        : null

      const offlinePayload = {
        ...(editData?.id ? { id: editData.id } : {}),
        user_id: user?.id,
        type: form.type,
        amount: Number(form.amount),
        category_id: form.category_id || null,
        payment_method_id: form.payment_method_id || null,
        note: form.note.trim() || null,
        date: form.date,
        created_at: combinedDateTime,
      }

      // Scenario 2: If browser is offline during save or edit, queue locally with baseSnapshot for 3-way merge
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        const queued = await enqueueOfflineMutation({
          type: editData?.id ? 'update' : 'insert',
          table: 'transactions',
          payload: offlinePayload,
          baseSnapshot,
        })
        if (queued) {
          try {
        if (form.category_id) {
          localStorage.setItem(LAST_CAT_KEY, String(form.category_id))
          const chosenCat = categories.find((c) => String(c.id) === String(form.category_id))
          if (chosenCat && form.note?.trim()) {
            learnNoteCategoryMapping(user?.id, form.note, chosenCat)
          }
        }
        if (form.payment_method_id) localStorage.setItem(LAST_METHOD_KEY, String(form.payment_method_id))
      } catch {}

      try { sessionStorage.removeItem(DRAFT_STORAGE_KEY) } catch {}
          window.dispatchEvent(new CustomEvent('transaction-updated'))
          hapticSuccess()
          onSuccess()
          return
        }
      }

      // Scenario 5: Optimistic concurrency guard before mutating an existing record
      if (editData?.id && user) {
        const { data: freshRow, error: fetchErr } = await supabase
          .from('transactions')
          .select('id, amount, date, type, note')
          .eq('id', editData.id)
          .eq('user_id', user.id)
          .maybeSingle()

        if (!fetchErr && !freshRow) {
          throw new Error('Concurrency conflict: This transaction was deleted in another tab or session.')
        }
        if (freshRow) {
          const changedRemotely =
            Number(freshRow.amount) !== Number(editData.amount) ||
            String(freshRow.date) !== String(editData.date) ||
            String(freshRow.note || '') !== String(editData.note || '')
          if (changedRemotely) {
            throw new Error('Concurrency conflict: This record was modified in another tab while you were editing. Refresh before saving.')
          }
        }
      }

      let finalReceiptUrl = previewUrl

      // Upload to Supabase Storage if file is attached
      if (file && user) {
        try {
          const ext = file.name.split('.').pop()
          const filePath = `${user.id}/${Date.now()}_${Math.random().toString(36).substring(7)}.${ext}`
          const { data: uploadData, error: uploadErr } = await supabase.storage
            .from('receipts')
            .upload(filePath, file)

          if (!uploadErr && uploadData) {
            finalReceiptUrl = buildPrivateReceiptRef(uploadData.path || filePath)
          }
        } catch {
          // Fallback to data URL
        }
      }

      const persistedReceiptPath =
        finalReceiptUrl && !finalReceiptUrl.startsWith('data:') ? finalReceiptUrl : null

      const fullPayload = {
        user_id:           user.id,
        type:              form.type,
        amount:            Number(form.amount),
        category_id:       form.category_id || null,
        payment_method_id: form.payment_method_id || null,
        note:              form.note.trim() || null,
        tx_time:           finalTime,
        receipt_path:      persistedReceiptPath,
        date:              form.date,
        created_at:        combinedDateTime,
      }

      let res = editData?.id
        ? await supabase.from('transactions').update(fullPayload).eq('id', editData.id).eq('user_id', user.id)
        : await supabase.from('transactions').insert(fullPayload).select()

      // Fallback if DB check constraint rejects type 'savings'
      if (res.error && (res.error.code === '23514' || res.error.message?.includes('check constraint') || res.error.message?.includes('transactions_type_check'))) {
        if (form.type === 'savings') {
          const fallbackNote = form.note.trim()
            ? (form.note.includes('[Savings]') ? form.note.trim() : `[Savings] ${form.note.trim()}`)
            : '[Savings]'
          const fallbackPayload = {
            ...fullPayload,
            type: 'expense',
            note: fallbackNote,
          }
          res = editData?.id
            ? await supabase.from('transactions').update(fallbackPayload).eq('id', editData.id).eq('user_id', user.id)
            : await supabase.from('transactions').insert(fallbackPayload).select()

          if (!res.error) {
            const savedId = editData?.id || res.data?.[0]?.id
            if (savedId) {
              try { localStorage.setItem(`ft_tx_type_${savedId}`, 'savings') } catch {}
            }
          }
        }
      }

      // Fallback if receipt_url or created_at modification is rejected by schema cache
      if (res.error && (res.error.code === 'PGRST204' || res.error.message?.includes('column') || res.error.message?.includes('schema cache'))) {
        const basicPayload = {
          user_id:           user.id,
          type:              form.type,
          amount:            Number(form.amount),
          category_id:       form.category_id || null,
          payment_method_id: form.payment_method_id || null,
          note:              form.note.trim() || null,
          date:              form.date,
        }

        res = editData?.id
          ? await supabase.from('transactions').update(basicPayload).eq('id', editData.id).eq('user_id', user.id)
          : await supabase.from('transactions').insert(basicPayload).select()

        if (res.error && (res.error.code === '23514' || res.error.message?.includes('check constraint') || res.error.message?.includes('transactions_type_check'))) {
          if (form.type === 'savings') {
            const fallbackNote = form.note.trim()
              ? (form.note.includes('[Savings]') ? form.note.trim() : `[Savings] ${form.note.trim()}`)
              : '[Savings]'
            res = editData?.id
              ? await supabase.from('transactions').update({ ...basicPayload, type: 'expense', note: fallbackNote }).eq('id', editData.id).eq('user_id', user.id)
              : await supabase.from('transactions').insert({ ...basicPayload, type: 'expense', note: fallbackNote }).select()

            if (!res.error) {
              const savedId = editData?.id || res.data?.[0]?.id
              if (savedId) {
                try { localStorage.setItem(`ft_tx_type_${savedId}`, 'savings') } catch {}
              }
            }
          }
        }
      }

      if (res.error) throw res.error

      const savedId = editData?.id || res.data?.[0]?.id
      if (savedId) {
        try {
          localStorage.setItem(`ft_tx_time_${savedId}`, finalTime)
          if (form.type === 'savings') {
            localStorage.setItem(`ft_tx_type_${savedId}`, 'savings')
          } else {
            localStorage.removeItem(`ft_tx_type_${savedId}`)
          }
          if (finalReceiptUrl) {
            localStorage.setItem(`ft_receipt_${savedId}`, finalReceiptUrl)
          }
        } catch {}

        // Immutable Audit Log Entry
        recordTransactionAudit({
          userId: user?.id,
          transactionId: savedId,
          action: editData?.id ? 'UPDATED' : 'CREATED',
          before: editData || null,
          after: fullPayload,
        })
      }

      try {
        if (form.category_id) {
          localStorage.setItem(LAST_CAT_KEY, String(form.category_id))
          const chosenCat = categories.find((c) => String(c.id) === String(form.category_id))
          if (chosenCat && form.note?.trim()) {
            learnNoteCategoryMapping(user?.id, form.note, chosenCat)
          }
        }
        if (form.payment_method_id) localStorage.setItem(LAST_METHOD_KEY, String(form.payment_method_id))
      } catch {}

      try { sessionStorage.removeItem(DRAFT_STORAGE_KEY) } catch {}
      window.dispatchEvent(new CustomEvent('transaction-updated'))
      hapticSuccess()
      onSuccess()
    } catch (err) {
      const msg = err?.message || 'Unable to save transaction. Your entered data has been preserved.'
      // Network failure fallback queue for new transactions and edits
      if (/failed to fetch|network|offline/i.test(msg) && user) {
        const queued = await enqueueOfflineMutation({
          type: editData?.id ? 'update' : 'insert',
          table: 'transactions',
          payload: {
            ...(editData?.id ? { id: editData.id } : {}),
            user_id: user.id,
            type: form.type,
            amount: Number(form.amount),
            category_id: form.category_id || null,
            payment_method_id: form.payment_method_id || null,
            note: form.note.trim() || null,
            date: form.date,
          },
          baseSnapshot: editData?.id
            ? {
                id: editData.id,
                user_id: user.id,
                type: editData.type,
                amount: Number(editData.amount),
                category_id: editData.category_id || null,
                payment_method_id: editData.payment_method_id || null,
                note: editData.note || null,
                date: editData.date,
              }
            : null,
        })
        if (queued) {
          try {
        if (form.category_id) {
          localStorage.setItem(LAST_CAT_KEY, String(form.category_id))
          const chosenCat = categories.find((c) => String(c.id) === String(form.category_id))
          if (chosenCat && form.note?.trim()) {
            learnNoteCategoryMapping(user?.id, form.note, chosenCat)
          }
        }
        if (form.payment_method_id) localStorage.setItem(LAST_METHOD_KEY, String(form.payment_method_id))
      } catch {}

      try { sessionStorage.removeItem(DRAFT_STORAGE_KEY) } catch {}
          window.dispatchEvent(new CustomEvent('transaction-updated'))
          onSuccess()
          return
        }
      }
      setError(msg)
    } finally {
      submittingRef.current = false
      setSaving(false)
    }
  }

  const isPdf =
    fileName.toLowerCase().endsWith('.pdf') ||
    previewUrl.startsWith('data:application/pdf') ||
    previewUrl.includes('.pdf')

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      {error && (
        <div className="bg-red-50 dark:bg-rose-950/40 border border-red-200 dark:border-rose-800 text-red-700 dark:text-rose-300 text-xs px-4 py-3 rounded-xl font-medium" role="alert">
          {error}
        </div>
      )}

      {/* Voice AI Quick Fill */}
      {!editData && (
        <div className="p-3 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/80 dark:border-indigo-800/50 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-900 dark:text-indigo-200">
              <Sparkles className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
              <span>Voice AI Quick Fill</span>
            </div>
            <button
              type="button"
              onClick={handleToggleVoiceInput}
              aria-label={voiceListening ? 'Stop voice input' : 'Speak to add transaction'}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                voiceListening
                  ? 'bg-rose-600 text-white animate-pulse shadow-sm'
                  : 'bg-indigo-600 hover:bg-indigo-700 text-white'
              }`}
            >
              {voiceListening ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
              <span>{voiceListening ? 'Listening...' : 'Speak'}</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="text"
              value={voiceInput}
              onChange={(e) => setVoiceInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  applyVoiceTranscript(voiceInput)
                }
              }}
              aria-label="Voice transcript or natural phrase"
              placeholder='Or type e.g. "Spent 450 on petrol via GPay"'
              className="input-field text-xs py-1.5 px-2.5 flex-1 bg-white dark:bg-slate-900"
            />
            <button
              type="button"
              onClick={() => applyVoiceTranscript(voiceInput)}
              disabled={!voiceInput.trim()}
              className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-indigo-200 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300 text-xs font-semibold hover:bg-indigo-50 dark:hover:bg-slate-700 disabled:opacity-50"
            >
              Auto-Fill
            </button>
          </div>

          {voiceFeedback && (
            <p className="text-[11px] font-medium text-indigo-800 dark:text-indigo-300" role="status">
              {voiceFeedback}
            </p>
          )}
        </div>
      )}

      {/* Type (hidden in minimal mobile quick-add mode) */}
      {!minimal && (
        <div>
          <label className="label" htmlFor="type">Transaction Type</label>
          <select id="type" name="type" className="input-field" value={form.type} onChange={handleChange}>
            {TRANSACTION_TYPES.map((t) => (
              <option key={t.value} value={t.value}>{t.label}</option>
            ))}
          </select>
        </div>
      )}

      {/* Amount */}
      <div>
        <label className="label" htmlFor="amount">Amount (₹)</label>
        <input
          id="amount"
          name="amount"
          type="number"
          min="0.01"
          max={MAX_FINANCE_AMOUNT}
          step="0.01"
          autoFocus={minimal}
          className="input-field text-lg font-bold"
          value={form.amount}
          onChange={handleChange}
          placeholder="0.00"
          required
        />
      </div>

      {/* Category */}
      <div>
        <div className="flex items-center justify-between mb-1">
          <label className="label mb-0 flex items-center gap-1.5" htmlFor="category_id">
            <span>Category</span>
            {loadingCats && <span className="text-gray-400 text-xs">Loading...</span>}
            {categorySuggestion?.categoryId &&
              String(form.category_id) === String(categorySuggestion.categoryId) && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-[10px] font-semibold normal-case tracking-normal">
                  <Sparkles className="w-2.5 h-2.5" />
                  Suggested from note
                </span>
              )}
          </label>
          <button
            type="button"
            onClick={() => setShowQuickCat((p) => !p)}
            className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline"
          >
            {showQuickCat ? 'Cancel' : '+ New Category'}
          </button>
        </div>

        {showQuickCat && (
          <div className="flex gap-2 mb-2">
            <input
              type="text"
              value={quickCatName}
              onChange={(e) => setQuickCatName(e.target.value)}
              placeholder="New category name (e.g. Pet Care)"
              className="input-field text-xs py-1.5 px-2.5 flex-1"
              maxLength={60}
            />
            <button
              type="button"
              disabled={addingQuickCat || !quickCatName.trim()}
              onClick={async () => {
                if (!user || !quickCatName.trim()) return
                setAddingQuickCat(true)
                const catType = form.type === 'income' ? 'income' : 'expense'
                try {
                  const { data, error: cErr } = await supabase
                    .from('categories')
                    .insert({ user_id: user.id, name: quickCatName.trim(), type: catType })
                    .select('id, name, type')
                    .single()
                  if (!cErr && data) {
                    await loadCats()
                    setForm((prev) => ({ ...prev, category_id: data.id }))
                    setQuickCatName('')
                    setShowQuickCat(false)
                  }
                } finally {
                  setAddingQuickCat(false)
                }
              }}
              className="btn-primary text-xs py-1.5 px-3 whitespace-nowrap"
            >
              {addingQuickCat ? 'Adding...' : 'Add'}
            </button>
          </div>
        )}

        <select id="category_id" name="category_id" className="input-field" value={form.category_id} onChange={handleChange}>
          <option value="">— Select Category (Optional) —</option>
          {form.type === 'income' ? (
            categories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))
          ) : (
            <>
              <optgroup label="Operating Expenses (Counts in Spent)">
                {categories
                  .filter((c) => c.type === 'expense')
                  .map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
              </optgroup>
              {categories.some((c) => c.type === 'sip') && (
                <optgroup label="SIP / Investment (Excluded from Spent)">
                  {categories
                    .filter((c) => c.type === 'sip')
                    .map((c) => (
                      <option key={c.id} value={c.id}>{c.name} (SIP)</option>
                    ))}
                </optgroup>
              )}
              {categories.some((c) => c.type === 'debt') && (
                <optgroup label="Debt / Loan (Excluded from Spent)">
                  {categories
                    .filter((c) => c.type === 'debt')
                    .map((c) => (
                      <option key={c.id} value={c.id}>{c.name} (DEBT)</option>
                    ))}
                </optgroup>
              )}
            </>
          )}
        </select>

        {(() => {
          const selectedCat = categories.find((c) => String(c.id) === String(form.category_id))
          const isCapitalTransfer =
            form.type === 'savings' ||
            (selectedCat && (selectedCat.type === 'sip' || selectedCat.type === 'debt'))
          if (!isCapitalTransfer) return null
          return (
            <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] px-2.5 py-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 text-indigo-800 dark:text-indigo-200 border border-indigo-200/70 dark:border-indigo-800">
              <span>
                Counts under <strong>Transfers / Invested</strong> (not Operating Spent).
              </span>
              {form.type === 'savings' && (
                <button
                  type="button"
                  onClick={() => setForm((prev) => ({ ...prev, type: 'expense' }))}
                  className="font-semibold underline whitespace-nowrap"
                >
                  Use Expense
                </button>
              )}
            </div>
          )
        })()}
      </div>

      {/* Payment Method */}
      <div>
        <label className="label" htmlFor="payment_method_id">
          Payment Method {loadingMethods && <span className="text-gray-400 text-xs ml-1">Loading...</span>}
        </label>
        <select
          id="payment_method_id"
          name="payment_method_id"
          className="input-field"
          value={form.payment_method_id}
          onChange={handleChange}
        >
          <option value="">— Select Payment Method (e.g. GPay, OneCard, Cash) —</option>
          {paymentMethods.map((pm) => (
            <option key={pm.id} value={pm.id}>
              {pm.name} ({pm.type.toUpperCase()})
            </option>
          ))}
        </select>
      </div>

      {/* Date & Time, Note, Bill Attachment (omitted in minimal mobile mode) */}
      {!minimal && (
        <>
      {/* Date & Time */}
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label" htmlFor="date">Date</label>
          <input id="date" name="date" type="date" className="input-field" value={form.date} onChange={handleChange} required />
        </div>
        <div>
          <label className="label flex items-center gap-1" htmlFor="time">
            <Clock className="h-3 w-3 text-gray-400" />
            <span>Time</span>
          </label>
          <input id="time" name="time" type="time" className="input-field font-mono" value={form.time} onChange={handleChange} required />
        </div>
      </div>

      {/* Note */}
      <div>
        <label className="label" htmlFor="note">Note / Description (optional)</label>
        <input
          id="note"
          name="note"
          type="text"
          className="input-field"
          value={form.note}
          onChange={handleChange}
          placeholder="e.g. Swiggy order, Fuel at Shell, Amazon deal"
          maxLength={255}
        />

        {/* Live Note-to-Category Suggestion Indicator */}
        {(suggestingWithAi || (categorySuggestion && form.note !== dismissedSuggestionNote)) && (
          <div
            data-testid="note-category-suggestion"
            className="mt-2 px-3 py-2 rounded-xl border border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/70 dark:bg-indigo-950/30 flex items-center justify-between gap-2 text-xs"
          >
            {suggestingWithAi ? (
              <div className="flex items-center gap-2 text-indigo-700 dark:text-indigo-300">
                <Sparkles className="w-3.5 h-3.5 animate-pulse shrink-0" />
                <span>Analyzing note to suggest category...</span>
              </div>
            ) : (
              <>
                <div className="min-w-0 flex items-start gap-2 text-indigo-900 dark:text-indigo-200">
                  <Sparkles className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <p className="font-semibold leading-snug">
                      Belongs to{' '}
                      <span className="text-indigo-700 dark:text-indigo-300 underline decoration-indigo-300">
                        {categorySuggestion.suggestedCategoryName}
                      </span>
                      {categorySuggestion.categoryId &&
                        String(form.category_id) === String(categorySuggestion.categoryId) && (
                          <span className="ml-1.5 inline-flex items-center px-1.5 py-0.2 rounded bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300 text-[10px] font-semibold">
                            Selected
                          </span>
                        )}
                    </p>
                    {categorySuggestion.reason && (
                      <p className="text-[11px] text-indigo-700/80 dark:text-indigo-300/80 truncate">
                        {categorySuggestion.reason}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {(!categorySuggestion.categoryId ||
                    String(form.category_id) !== String(categorySuggestion.categoryId)) && (
                    <button
                      type="button"
                      data-testid="apply-category-suggestion-btn"
                      disabled={creatingSuggestedCat}
                      onClick={() => handleApplySuggestedCategory(categorySuggestion)}
                      className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold whitespace-nowrap cursor-pointer disabled:opacity-50"
                    >
                      {creatingSuggestedCat
                        ? 'Creating...'
                        : categorySuggestion.needsCreation
                          ? `+ Create & Use`
                          : `Apply`}
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label="Dismiss category suggestion"
                    onClick={() => {
                      setDismissedSuggestionNote(form.note)
                      setCategorySuggestion(null)
                    }}
                    className="p-1 rounded-md text-indigo-500 hover:text-indigo-700 dark:hover:text-indigo-200 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* Bill Image / PDF Attachment Upload */}
      <div>
        <label className="label flex items-center justify-between">
          <span className="flex items-center gap-1.5 font-bold">
            <Paperclip className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
            <span>Attach Bill / Invoice (Image or PDF)</span>
          </span>
          <span className="text-[10px] text-gray-400 font-normal">Max 5MB (PNG, JPG, PDF)</span>
        </label>

        <input
          type="file"
          ref={fileInputRef}
          accept="image/*,application/pdf"
          onChange={handleFileSelect}
          className="hidden"
          id="billFileInput"
        />

        {previewUrl ? (
          <div className="p-3 bg-blue-50/60 dark:bg-slate-800/60 border border-blue-200 dark:border-slate-700 rounded-xl flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 overflow-hidden">
              {isPdf ? (
                <div className="p-2 bg-rose-100 dark:bg-rose-950 text-rose-600 rounded-lg flex-shrink-0">
                  <FileText className="h-5 w-5" />
                </div>
              ) : (
                <img
                  src={displayPreviewUrl || previewUrl}
                  alt="Bill Preview"
                  className="h-10 w-10 object-cover rounded-lg border border-gray-200 dark:border-slate-700 flex-shrink-0"
                />
              )}
              <div className="min-w-0">
                <p className="text-xs font-bold text-gray-800 dark:text-slate-100 truncate">
                  {fileName || 'Attached Receipt'}
                </p>
                <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium">
                  Ready to attach
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={handleRemoveFile}
              className="p-1.5 rounded-lg text-gray-600 dark:text-slate-300 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-slate-700 transition-colors"
              title="Remove file"
              aria-label="Remove attached file"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setShowAiScanner(true)}
              className="border border-blue-300 dark:border-blue-700/60 bg-blue-50/60 dark:bg-blue-950/40 hover:bg-blue-100/70 rounded-xl p-3 flex items-center justify-center gap-2 text-xs font-bold text-blue-700 dark:text-blue-300 transition-colors shadow-xs"
            >
              <Sparkles className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              <span>AI Auto-Scan Bill</span>
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="border border-gray-200 dark:border-slate-700 hover:border-gray-300 rounded-xl p-3 flex items-center justify-center gap-2 text-xs font-semibold text-gray-600 dark:text-slate-300 hover:bg-gray-50 dark:hover:bg-slate-800/50 transition-colors"
            >
              <UploadCloud className="h-4 w-4 text-gray-500" />
              <span>Attach File Manually</span>
            </button>
          </div>
        )}
      </div>
        </>
      )}

      {duplicateWarning && (
        <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs flex items-start gap-2.5 shadow-xs">
          <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div>
            <span className="font-bold">Duplicate Warning:</span> An entry of ₹{duplicateWarning.amount} already exists on {duplicateWarning.date}{duplicateWarning.note ? ` ("${duplicateWarning.note}")` : ''}.
          </div>
        </div>
      )}

      <div className="flex gap-3 pt-3 border-t border-gray-100 dark:border-slate-800">
        <button type="submit" className="btn-primary flex-1 py-2.5 font-bold" disabled={saving}>
          {saving ? 'Saving...' : editData ? 'Update Transaction' : 'Add Transaction'}
        </button>
        {onCancel && (
          <button
            type="button"
            className="btn-secondary py-2.5"
            onClick={() => {
              if (!editData) {
                try { sessionStorage.removeItem(DRAFT_STORAGE_KEY) } catch {}
              }
              onCancel()
            }}
            disabled={saving}
          >
            Cancel
          </button>
        )}
      </div>

      {showAiScanner && (
        <Suspense fallback={null}>
          <ReceiptScannerModal
            isOpen={showAiScanner}
            onClose={() => setShowAiScanner(false)}
            onApplyExtracted={handleApplyExtracted}
          />
        </Suspense>
      )}
    </form>
  )
}
