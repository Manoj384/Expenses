import { describe, it, expect } from 'vitest'
import {
  MAX_ATTACHMENT_BYTES,
  classifyFileKind,
  validateAttachmentFile,
  formatFileSize,
  resolveSafeContentType,
} from '../fileFormats.js'

describe('Multi-Format Attachment Validation & Classification', () => {
  it('classifies PDFs, images, Word docs, PPT decks, spreadsheets, text, and archives accurately', () => {
    expect(classifyFileKind('sanction.pdf', 'application/pdf')).toBe('pdf')
    expect(classifyFileKind('receipt.png', 'image/png')).toBe('image')
    expect(classifyFileKind('agreement.docx', '')).toBe('doc')
    expect(classifyFileKind('pitch.pptx', '')).toBe('ppt')
    expect(classifyFileKind('budget.xlsx', '')).toBe('sheet')
    expect(classifyFileKind('ledger.csv', 'text/csv')).toBe('sheet')
    expect(classifyFileKind('notes.md', '')).toBe('text')
    expect(classifyFileKind('backup.zip', '')).toBe('archive')
  })

  it('accepts valid multi-format files and rejects unsupported types or files > 25 MB', () => {
    expect(validateAttachmentFile({ name: 'report.pdf', type: 'application/pdf', size: 1024 }).valid).toBe(true)
    expect(validateAttachmentFile({ name: 'deck.pptx', type: '', size: 4096 }).valid).toBe(true)
    expect(validateAttachmentFile({ name: 'doc.docx', type: '', size: 8192 }).valid).toBe(true)

    expect(validateAttachmentFile({ name: 'malware.exe', type: 'application/x-msdownload', size: 512 }).valid).toBe(false)
    expect(validateAttachmentFile({ name: 'huge.pdf', type: 'application/pdf', size: MAX_ATTACHMENT_BYTES + 1 }).valid).toBe(false)
  })

  it('formats file sizes cleanly and resolves fallback MIME types', () => {
    expect(formatFileSize(500)).toBe('500 B')
    expect(formatFileSize(2048)).toBe('2 KB')
    expect(formatFileSize(2 * 1024 * 1024)).toBe('2.0 MB')
    expect(resolveSafeContentType({ name: 'a.pdf', type: '' })).toBe('application/pdf')
    expect(resolveSafeContentType({ name: 'b.pptx', type: '' })).toBe('application/octet-stream')
  })
})
