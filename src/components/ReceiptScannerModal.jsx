import { useState, useRef } from 'react'
import Modal from './Modal'
import { supabase } from '../lib/supabaseClient'
import { useAuth } from '../context/AuthContext'
import { scanReceiptWithAi } from '../utils/aiService'
import { formatCurrency } from '../utils/formatCurrency'
import { today } from '../utils/dateUtils'
import {
  Camera,
  UploadCloud,
  Sparkles,
  FileText,
  RefreshCw,
  AlertCircle,
  Check,
  Store,
  Calendar,
  Tag,
  ListOrdered,
  Loader2,
  Trash2,
  CheckCircle2,
} from 'lucide-react'

const MAX_FILE_SIZE_BYTES = 8 * 1024 * 1024
const ALLOWED_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
  'application/pdf',
])

const COMMON_MERCHANTS = [
  'Swiggy', 'Zomato', 'Amazon', 'Flipkart', 'Blinkit', 'Zepto', 'BigBasket',
  'DMart', 'Reliance', 'Starbucks', 'McDonald', 'Domino', 'Uber', 'Ola',
  'Apollo', 'MedPlus', 'HPCL', 'IOCL', 'BPCL', 'Shell', 'IRCTC', 'PVR',
]

function parseReceiptTextLocally(rawText = '') {
  const lines = rawText.split('\n').map((l) => l.trim()).filter(Boolean)

  let matchedMerchant = ''
  for (const line of lines.slice(0, 8)) {
    for (const cm of COMMON_MERCHANTS) {
      if (line.toLowerCase().includes(cm.toLowerCase())) {
        matchedMerchant = cm
        break
      }
    }
    if (matchedMerchant) break
  }
  if (!matchedMerchant && lines.length > 0) {
    matchedMerchant = lines[0].replace(/[^a-zA-Z0-9\s&]/g, '').slice(0, 28).trim()
  }

  let detectedAmount = ''
  const amountRegexes = [
    /(?:total|grand\s*total|net\s*amount|bill\s*amount|amount\s*paid|subtotal)[\s:₹Rs.]*([\d,]+(?:\.\d{2})?)/i,
    /(?:₹|rs\.?|inr)\s*([\d,]+(?:\.\d{2})?)/i,
  ]
  for (const regex of amountRegexes) {
    const match = rawText.match(regex)
    if (match && match[1]) {
      const cleanAmt = match[1].replace(/,/g, '')
      if (!Number.isNaN(Number(cleanAmt)) && Number(cleanAmt) > 0) {
        detectedAmount = cleanAmt
        break
      }
    }
  }
  if (!detectedAmount) {
    const numbers = rawText.match(/\b\d+(?:\.\d{2})?\b/g) || []
    const validNumbers = numbers
      .map((n) => parseFloat(n))
      .filter((n) => !Number.isNaN(n) && n > 10 && n < 100000 && ![2024, 2025, 2026].includes(n))
    if (validNumbers.length > 0) {
      detectedAmount = String(Math.max(...validNumbers))
    }
  }

  let detectedDate = ''
  const dateMatch = rawText.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})\b/)
  if (dateMatch) {
    let [, d, m, y] = dateMatch
    if (y.length === 2) y = `20${y}`
    detectedDate = `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`
  }

  let category = 'Food & Dining'
  const lower = rawText.toLowerCase()
  if (lower.includes('fuel') || lower.includes('petrol') || lower.includes('diesel') || lower.includes('shell') || lower.includes('hpcl')) {
    category = 'Fuel & Transport'
  } else if (lower.includes('pharmacy') || lower.includes('apollo') || lower.includes('medicine') || lower.includes('hospital')) {
    category = 'Healthcare'
  } else if (lower.includes('dmart') || lower.includes('supermarket') || lower.includes('grocer') || lower.includes('blinkit') || lower.includes('zepto')) {
    category = 'Groceries'
  } else if (lower.includes('cinema') || lower.includes('pvr') || lower.includes('movie') || lower.includes('netflix')) {
    category = 'Entertainment'
  } else if (lower.includes('uber') || lower.includes('ola') || lower.includes('flight') || lower.includes('irctc')) {
    category = 'Travel'
  }

  return {
    amount: detectedAmount,
    merchant: matchedMerchant || 'Scanned Merchant',
    date: detectedDate || today(),
    category,
    payment_method: 'UPI / GPay',
    items: [],
    note: '',
    confidence: 68,
    engine: 'offline-ocr',
  }
}

export default function ReceiptScannerModal({
  isOpen,
  onClose,
  onApplyExtracted,
  onTransactionCreated,
}) {
  const { user } = useAuth()
  const fileInputRef = useRef(null)
  const cameraInputRef = useRef(null)
  const abortControllerRef = useRef(null)

  const [file, setFile] = useState(null)
  const [previewUrl, setPreviewUrl] = useState('')
  const [isScanning, setIsScanning] = useState(false)
  const [ocrStatus, setOcrStatus] = useState('')
  const [scanResult, setScanResult] = useState(null)
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState('')

  const runOfflineTesseract = async (dataUrl) => {
    setOcrStatus('Running offline OCR fallback...')
    const { createWorker } = await import('tesseract.js')
    const worker = await createWorker('eng')
    try {
      const ret = await worker.recognize(dataUrl)
      return parseReceiptTextLocally(ret?.data?.text || '')
    } finally {
      await worker.terminate()
    }
  }

  const performScan = async (dataUrl, mimeType) => {
    setIsScanning(true)
    setError('')
    setOcrStatus('Reading bill with Vision AI...')
    abortControllerRef.current?.abort()
    const controller = new AbortController()
    abortControllerRef.current = controller

    try {
      const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl
      const result = await scanReceiptWithAi(base64, mimeType, { signal: controller.signal })
      setScanResult({
        merchant: result?.merchant || '',
        amount: result?.amount || '',
        date: result?.date || today(),
        category: result?.category || 'Food & Dining',
        payment_method: result?.payment_method || 'UPI / GPay',
        note: result?.note || '',
        items: Array.isArray(result?.items) ? result.items : [],
        confidence: result?.confidence || 92,
        engine: 'vision-ai',
      })
    } catch (err) {
      if (controller.signal.aborted) {
        setError('Scanning was cancelled.')
      } else if (!mimeType.includes('pdf')) {
        try {
          const fallback = await runOfflineTesseract(dataUrl)
          setScanResult(fallback)
        } catch (ocrErr) {
          setError(ocrErr?.message || err?.message || 'Failed to scan receipt. Please enter details manually.')
        }
      } else {
        setError(err?.message || 'Failed to scan PDF receipt. Please enter details manually.')
      }
    } finally {
      setIsScanning(false)
      setOcrStatus('')
    }
  }

  const handleFileChange = (e) => {
    const selected = e.target.files?.[0]
    e.target.value = ''
    if (!selected) return

    if (selected.size > MAX_FILE_SIZE_BYTES) {
      setError('File is too large. Please upload a receipt under 8MB.')
      return
    }
    if (selected.type && !ALLOWED_TYPES.has(selected.type)) {
      setError('Unsupported file format. Please use JPG, PNG, WebP, HEIC, or PDF.')
      return
    }

    setError('')
    setScanResult(null)
    setFile(selected)

    const reader = new FileReader()
    reader.onload = () => {
      const dataUrl = String(reader.result || '')
      setPreviewUrl(dataUrl)
      performScan(dataUrl, selected.type || 'image/jpeg')
    }
    reader.readAsDataURL(selected)
  }

  const handleCancelScan = () => {
    abortControllerRef.current?.abort()
    setIsScanning(false)
    setOcrStatus('')
    setError('Scanning was cancelled.')
  }

  const handleClose = () => {
    abortControllerRef.current?.abort()
    setFile(null)
    setPreviewUrl('')
    setScanResult(null)
    setError('')
    setOcrStatus('')
    onClose()
  }

  const handleApply = () => {
    if (!scanResult || !onApplyExtracted) return
    onApplyExtracted({
      amount: scanResult.amount || '',
      date: scanResult.date || today(),
      note: scanResult.merchant
        ? `${scanResult.merchant}${scanResult.note ? ` - ${scanResult.note}` : ''}`
        : (scanResult.note || ''),
      category: scanResult.category || '',
      payment_method: scanResult.payment_method || '',
      previewUrl,
      file,
    })
    handleClose()
  }

  const handleSaveDirectly = async (e) => {
    e.preventDefault()
    if (!scanResult?.amount || !user) return

    setIsSaving(true)
    setError('')
    try {
      const [catsRes, pmsRes] = await Promise.all([
        supabase.from('categories').select('id, name, type').eq('user_id', user.id),
        supabase.from('payment_methods').select('id, name').eq('user_id', user.id),
      ])

      const matchedCat = (catsRes.data || []).find((c) =>
        c.name.toLowerCase().includes(String(scanResult.category || '').toLowerCase())
      ) || catsRes.data?.[0]
      const matchedPm = (pmsRes.data || []).find((pm) =>
        pm.name.toLowerCase().includes(String(scanResult.payment_method || '').toLowerCase())
      ) || pmsRes.data?.[0]

      const { error: insertErr } = await supabase.from('transactions').insert({
        user_id: user.id,
        amount: parseFloat(scanResult.amount),
        type: 'expense',
        note: `Receipt: ${scanResult.merchant || 'Scanned Merchant'}`,
        date: scanResult.date || today(),
        category_id: matchedCat?.id || null,
        payment_method_id: matchedPm?.id || null,
      })
      if (insertErr) throw insertErr

      try {
        const confetti = (await import('canvas-confetti')).default
        confetti({ particleCount: 55, spread: 60, origin: { y: 0.7 } })
      } catch {}

      if (onTransactionCreated) onTransactionCreated()
      handleClose()
    } catch (err) {
      setError(err?.message || 'Failed to save expense')
    } finally {
      setIsSaving(false)
    }
  }

  const isPdf = previewUrl.startsWith('data:application/pdf') || file?.name?.toLowerCase().endsWith('.pdf')

  return (
    <Modal isOpen={isOpen} onClose={handleClose} title="AI Bill & Receipt Scanner" maxWidth="max-w-xl">
      <div className="space-y-4 text-xs">
        <div className="p-3.5 bg-gradient-to-r from-blue-50 to-indigo-50 dark:from-slate-800 dark:to-indigo-950/40 rounded-2xl border border-blue-100 dark:border-slate-700 flex items-start gap-3">
          <div className="p-2 rounded-xl bg-blue-600 text-white shrink-0">
            <Sparkles className="h-4 w-4" />
          </div>
          <div className="space-y-1">
            <h4 className="font-bold text-gray-900 dark:text-white">
              Smart Vision AI + Offline OCR Extraction
            </h4>
            <p className="text-gray-600 dark:text-slate-300">
              Capture with camera or upload an image/PDF invoice. Automatically detects merchant, total, date, and line items with offline OCR fallback.
            </p>
          </div>
        </div>

        <input
          type="file"
          ref={fileInputRef}
          accept="image/*,application/pdf"
          onChange={handleFileChange}
          className="hidden"
        />
        <input
          type="file"
          ref={cameraInputRef}
          accept="image/*"
          capture="environment"
          onChange={handleFileChange}
          className="hidden"
        />

        {!previewUrl ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => cameraInputRef.current?.click()}
              className="border-2 border-dashed border-blue-300 dark:border-blue-700 hover:border-blue-500 rounded-2xl p-6 text-center cursor-pointer transition-colors bg-blue-50/40 dark:bg-blue-950/20 hover:bg-blue-100/50 flex flex-col items-center justify-center space-y-2"
            >
              <div className="p-3 bg-blue-600 text-white rounded-2xl shadow-xs">
                <Camera className="h-6 w-6" />
              </div>
              <p className="text-xs font-bold text-gray-900 dark:text-white">Snap with Camera</p>
              <p className="text-[11px] text-gray-400">Direct mobile / webcam capture</p>
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="border-2 border-dashed border-gray-300 dark:border-slate-700 hover:border-blue-500 rounded-2xl p-6 text-center cursor-pointer transition-colors hover:bg-gray-50 dark:hover:bg-slate-800/50 flex flex-col items-center justify-center space-y-2"
            >
              <div className="p-3 bg-gray-100 dark:bg-slate-800 text-gray-600 dark:text-slate-300 rounded-2xl">
                <UploadCloud className="h-6 w-6" />
              </div>
              <p className="text-xs font-bold text-gray-900 dark:text-white">Upload Photo or PDF</p>
              <p className="text-[11px] text-gray-400">PNG, JPG, WebP, HEIC, PDF (Max 8MB)</p>
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="relative rounded-2xl overflow-hidden border border-gray-200 dark:border-slate-700 bg-slate-950 flex items-center justify-center max-h-48">
              {isPdf ? (
                <div className="p-8 flex flex-col items-center justify-center text-slate-300">
                  <FileText className="h-12 w-12 text-rose-500 mb-2" />
                  <span className="text-xs font-mono">{file?.name}</span>
                </div>
              ) : (
                <img src={previewUrl} alt="Receipt Preview" className="max-h-48 object-contain w-full" />
              )}
              <button
                type="button"
                onClick={() => {
                  setPreviewUrl('')
                  setFile(null)
                  setScanResult(null)
                }}
                className="absolute top-2 right-2 p-1.5 rounded-lg bg-black/60 hover:bg-black/80 text-white"
                title="Clear receipt"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="text-xs text-blue-600 dark:text-blue-400 font-semibold hover:underline flex items-center gap-1"
            >
              <RefreshCw className="h-3 w-3" /> Change Bill Image / Document
            </button>
          </div>
        )}

        {isScanning && (
          <div className="p-4 bg-blue-50 dark:bg-blue-950/40 rounded-2xl border border-blue-200 dark:border-blue-800 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Loader2 className="h-5 w-5 text-blue-600 dark:text-blue-400 animate-spin shrink-0" />
              <div>
                <p className="text-xs font-bold text-gray-900 dark:text-white">{ocrStatus || 'Scanning receipt...'}</p>
                <p className="text-[11px] text-gray-500 dark:text-slate-400">
                  Detecting total amount, merchant, and line items
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleCancelScan}
              className="px-2.5 py-1 rounded-xl bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 text-xs text-gray-700 dark:text-slate-200 hover:text-rose-600 font-semibold"
            >
              Cancel
            </button>
          </div>
        )}

        {error && (
          <div className="p-3 bg-red-50 dark:bg-rose-950/40 border border-red-200 dark:border-rose-800 rounded-xl text-red-700 dark:text-rose-300 text-xs flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {scanResult && !isScanning && (
          <form onSubmit={handleSaveDirectly} className="p-3.5 bg-emerald-50/60 dark:bg-slate-800 rounded-2xl border border-emerald-200 dark:border-emerald-800/40 space-y-3">
            <div className="flex items-center justify-between border-b border-emerald-200/60 dark:border-slate-700 pb-2">
              <span className="text-xs font-bold text-emerald-800 dark:text-emerald-400 flex items-center gap-1.5">
                <Check className="h-4 w-4 text-emerald-600" /> Extracted Bill Summary
              </span>
              {scanResult.confidence && (
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 font-bold">
                  {scanResult.engine === 'offline-ocr' ? 'Offline OCR' : `${scanResult.confidence}% confidence`}
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="text-gray-500 dark:text-slate-400 flex items-center gap-1 text-[11px] mb-1">
                  <Store className="h-3 w-3" /> Merchant / Store
                </label>
                <input
                  type="text"
                  value={scanResult.merchant}
                  onChange={(e) => setScanResult((prev) => ({ ...prev, merchant: e.target.value }))}
                  className="input-field text-xs py-1.5"
                />
              </div>

              <div>
                <label className="text-gray-500 dark:text-slate-400 text-[11px] mb-1 block">
                  Total Amount ({formatCurrency(0).replace(/[0-9.,\s]/g, '') || '₹'})
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={scanResult.amount}
                  onChange={(e) => setScanResult((prev) => ({ ...prev, amount: e.target.value }))}
                  className="input-field text-xs py-1.5 font-bold text-emerald-700 dark:text-emerald-400"
                />
              </div>

              <div>
                <label className="text-gray-500 dark:text-slate-400 flex items-center gap-1 text-[11px] mb-1">
                  <Calendar className="h-3 w-3" /> Date
                </label>
                <input
                  type="date"
                  value={scanResult.date}
                  onChange={(e) => setScanResult((prev) => ({ ...prev, date: e.target.value }))}
                  className="input-field text-xs py-1.5"
                />
              </div>

              <div>
                <label className="text-gray-500 dark:text-slate-400 flex items-center gap-1 text-[11px] mb-1">
                  <Tag className="h-3 w-3" /> Category
                </label>
                <input
                  type="text"
                  value={scanResult.category}
                  onChange={(e) => setScanResult((prev) => ({ ...prev, category: e.target.value }))}
                  className="input-field text-xs py-1.5"
                />
              </div>
            </div>

            {Array.isArray(scanResult.items) && scanResult.items.length > 0 && (
              <div className="pt-2 border-t border-emerald-200/50 dark:border-slate-700 space-y-1.5">
                <span className="text-[11px] font-bold text-gray-700 dark:text-slate-300 flex items-center gap-1">
                  <ListOrdered className="h-3 w-3 text-blue-600" /> Itemized Breakdown ({scanResult.items.length} items):
                </span>
                <div className="max-h-32 overflow-y-auto divide-y divide-gray-100 dark:divide-slate-700 border border-gray-100 dark:border-slate-700 rounded-lg p-1.5 bg-white dark:bg-slate-900 text-[11px]">
                  {scanResult.items.map((it, idx) => (
                    <div key={idx} className="py-1 flex items-center justify-between">
                      <span className="truncate max-w-[180px] font-medium text-gray-800 dark:text-slate-200">
                        {it.name || `Item #${idx + 1}`}
                      </span>
                      <strong className="text-gray-900 dark:text-white font-mono">
                        {formatCurrency(it.price || 0)}
                      </strong>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={handleClose}
                className="btn-secondary flex-1 py-2 text-xs"
              >
                Cancel
              </button>
              {onApplyExtracted ? (
                <button
                  type="button"
                  onClick={handleApply}
                  className="btn-primary flex-1 py-2 text-xs font-bold shadow-xs"
                >
                  Auto-fill Details into Form
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={isSaving || !scanResult.amount}
                  className="btn-primary flex-1 py-2 text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  {isSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                  <span>Save to Expenses</span>
                </button>
              )}
            </div>
          </form>
        )}
      </div>
    </Modal>
  )
}
