/**
 * Shared multi-format attachment validation and classification helpers.
 * Supports PDFs, images, Word docs, PowerPoint decks, Excel spreadsheets,
 * plain text / Markdown, CSV, JSON, and ZIP archives (up to 25 MB each).
 */

export const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024 // 25 MB

export const SUPPORTED_FILE_EXTENSIONS = new Set([
  '.pdf',
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.gif',
  '.doc',
  '.docx',
  '.ppt',
  '.pptx',
  '.xls',
  '.xlsx',
  '.txt',
  '.md',
  '.csv',
  '.json',
  '.zip',
])

export const SUPPORTED_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/plain',
  'text/csv',
  'text/markdown',
  'application/json',
  'application/zip',
  'application/x-zip-compressed',
])

export const ATTACHMENT_ACCEPT_ATTR =
  '.pdf,.jpg,.jpeg,.png,.webp,.gif,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.md,.csv,.json,.zip'

export const SUPPORTED_TYPES_LABEL = 'PDF, Images, DOC/DOCX, PPT/PPTX, XLS/XLSX, TXT, MD, CSV, JSON, ZIP (max 25 MB)'

export function getFileExtension(fileName = '') {
  const match = String(fileName || '').toLowerCase().match(/(\.[a-z0-9]+)$/)
  return match ? match[1] : ''
}

export function classifyFileKind(fileName = '', mimeType = '') {
  const mime = String(mimeType || '').toLowerCase()
  const ext = getFileExtension(fileName)

  if (mime === 'application/pdf' || ext === '.pdf') return 'pdf'
  if (mime.startsWith('image/') || ['.jpg', '.jpeg', '.png', '.webp', '.gif'].includes(ext)) return 'image'
  if (mime.includes('wordprocessingml') || mime === 'application/msword' || ['.doc', '.docx'].includes(ext)) return 'doc'
  if (mime.includes('presentationml') || mime === 'application/vnd.ms-powerpoint' || ['.ppt', '.pptx'].includes(ext)) return 'ppt'
  if (mime.includes('spreadsheetml') || mime === 'application/vnd.ms-excel' || ['.xls', '.xlsx', '.csv'].includes(ext)) return 'sheet'
  if (mime.startsWith('text/') || mime === 'application/json' || ['.txt', '.md', '.json'].includes(ext)) return 'text'
  if (mime.includes('zip') || ext === '.zip') return 'archive'
  return 'other'
}

export function getFileKindMeta(kind) {
  switch (kind) {
    case 'pdf':
      return { label: 'PDF', badgeClass: 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300' }
    case 'image':
      return { label: 'Image', badgeClass: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300' }
    case 'doc':
      return { label: 'Word Doc', badgeClass: 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300' }
    case 'ppt':
      return { label: 'PPT Deck', badgeClass: 'bg-orange-50 text-orange-700 dark:bg-orange-950/60 dark:text-orange-300' }
    case 'sheet':
      return { label: 'Spreadsheet', badgeClass: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300' }
    case 'text':
      return { label: 'Text / Data', badgeClass: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300' }
    case 'archive':
      return { label: 'ZIP Archive', badgeClass: 'bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300' }
    default:
      return { label: 'File', badgeClass: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300' }
  }
}

export function validateAttachmentFile(file) {
  if (!file) return { valid: false, error: 'Please select a file to upload.' }
  const ext = getFileExtension(file.name)
  const mime = String(file.type || '').toLowerCase()
  const okType = SUPPORTED_MIME_TYPES.has(mime) || SUPPORTED_FILE_EXTENSIONS.has(ext)
  if (!okType) {
    return {
      valid: false,
      error: `Unsupported file type. Allowed: ${SUPPORTED_TYPES_LABEL}.`,
    }
  }
  if (file.size > MAX_ATTACHMENT_BYTES) {
    return { valid: false, error: 'File size exceeds the 25 MB limit.' }
  }
  return { valid: true }
}

export function formatFileSize(bytes) {
  const n = Number(bytes || 0)
  if (n <= 0) return ''
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`
  return `${(n / (1024 * 1024)).toFixed(1)} MB`
}

export function resolveSafeContentType(file) {
  if (file?.type && file.type.trim()) return file.type
  const kind = classifyFileKind(file?.name, '')
  if (kind === 'pdf') return 'application/pdf'
  if (kind === 'text') return 'text/plain'
  return 'application/octet-stream'
}
