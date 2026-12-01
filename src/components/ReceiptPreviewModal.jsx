import { useEffect, useState } from 'react'
import Modal from './Modal'
import { Download, ExternalLink, FileText, Image as ImageIcon, Loader2 } from 'lucide-react'
import { extractReceiptStoragePath, resolveReceiptUrl } from '../utils/receiptStorage'

export default function ReceiptPreviewModal({ isOpen, onClose, receiptUrl, title = 'Attached Bill / Receipt' }) {
  const [resolvedUrl, setResolvedUrl] = useState('')
  const [resolving, setResolving] = useState(false)

  useEffect(() => {
    let active = true
    if (!isOpen || !receiptUrl) {
      setResolvedUrl('')
      setResolving(false)
      return undefined
    }

    if (!extractReceiptStoragePath(receiptUrl)) {
      setResolvedUrl(receiptUrl)
      setResolving(false)
      return undefined
    }

    setResolving(true)
    resolveReceiptUrl(receiptUrl)
      .then((signed) => {
        if (active) setResolvedUrl(signed || '')
      })
      .finally(() => {
        if (active) setResolving(false)
      })

    return () => {
      active = false
    }
  }, [isOpen, receiptUrl])

  if (!isOpen || !receiptUrl) return null

  const activeUrl = resolvedUrl || (!extractReceiptStoragePath(receiptUrl) ? receiptUrl : '')
  const isPdf =
    receiptUrl.toLowerCase().includes('.pdf') ||
    receiptUrl.startsWith('data:application/pdf') ||
    receiptUrl.includes('application/pdf')

  const handleDownload = () => {
    if (!activeUrl) return
    const a = document.createElement('a')
    a.href = activeUrl
    a.download = isPdf ? 'Invoice_Receipt.pdf' : 'Bill_Receipt.png'
    a.target = '_blank'
    a.rel = 'noreferrer'
    a.click()
  }

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={title} maxWidth="max-w-2xl">
      <div className="space-y-4">
        <div className="bg-gray-100 dark:bg-slate-950 rounded-2xl p-2 sm:p-4 flex items-center justify-center min-h-[300px] max-h-[70vh] overflow-auto border border-gray-200 dark:border-slate-800">
          {resolving ? (
            <div className="flex flex-col items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <Loader2 className="h-6 w-6 animate-spin text-indigo-600" />
              <span>Unlocking private receipt link...</span>
            </div>
          ) : !activeUrl ? (
            <p className="text-xs text-rose-600 dark:text-rose-400 font-medium">
              Unable to load signed receipt preview. Check connection and try again.
            </p>
          ) : isPdf ? (
            <div className="w-full h-[60vh] flex flex-col items-center justify-center gap-3">
              <iframe
                src={activeUrl}
                title="PDF Document Preview"
                className="w-full h-full rounded-xl border border-gray-200 dark:border-slate-800 hidden sm:block"
              />
              <div className="sm:hidden text-center p-6 space-y-3">
                <div className="inline-flex p-4 bg-rose-100 dark:bg-rose-950 text-rose-600 rounded-full">
                  <FileText className="h-8 w-8" />
                </div>
                <h4 className="font-bold text-sm text-gray-900 dark:text-white">PDF Bill Document</h4>
                <p className="text-xs text-gray-500">Tap below to view or download the full PDF.</p>
                <a
                  href={activeUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="btn-primary text-xs py-2 px-4 inline-flex items-center gap-1.5"
                >
                  <ExternalLink className="h-4 w-4" /> Open Full PDF
                </a>
              </div>
            </div>
          ) : (
            <img
              src={activeUrl}
              alt="Attached Bill / Invoice"
              className="max-h-[65vh] w-auto object-contain rounded-xl shadow-md"
            />
          )}
        </div>

        <div className="flex items-center justify-between pt-2 border-t border-gray-100 dark:border-slate-800">
          <span className="text-xs text-gray-500 flex items-center gap-1.5 font-medium">
            {isPdf ? <FileText className="h-4 w-4 text-rose-500" /> : <ImageIcon className="h-4 w-4 text-blue-500" />}
            <span>{isPdf ? 'PDF Invoice / Document' : 'Image Receipt'}</span>
          </span>

          <div className="flex items-center gap-2">
            <button
              onClick={handleDownload}
              disabled={!activeUrl}
              className="btn-secondary text-xs py-2 px-4 flex items-center gap-1.5 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5 text-emerald-600" />
              <span>Download File</span>
            </button>
            <button onClick={onClose} className="btn-primary text-xs py-2 px-4">
              Close
            </button>
          </div>
        </div>
      </div>
    </Modal>
  )
}
