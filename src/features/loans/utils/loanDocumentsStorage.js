import { supabase } from '../../../lib/supabaseClient'

const BUCKET = 'loan-documents'
const MAX_FILE_BYTES = 10 * 1024 * 1024 // 10 MB
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])

export function validateLoanDocumentFile(file) {
  if (!file) return { valid: false, error: 'Please select a file to upload.' }
  if (!ALLOWED_MIME_TYPES.has(file.type)) {
    return { valid: false, error: 'Only PDF, JPG, PNG, and WEBP documents are supported.' }
  }
  if (file.size > MAX_FILE_BYTES) {
    return { valid: false, error: 'File size exceeds the 10 MB limit.' }
  }
  return { valid: true }
}

export async function uploadLoanDocumentFile({ userId, loanId, file }) {
  const check = validateLoanDocumentFile(file)
  if (!check.valid) throw new Error(check.error)
  if (!userId || !loanId) throw new Error('Missing user or loan reference.')

  const safeName = String(file.name || 'document')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 80)
  const filePath = `${userId}/${loanId}/${Date.now()}_${safeName}`

  const { error } = await supabase.storage.from(BUCKET).upload(filePath, file, {
    contentType: file.type,
    upsert: false,
  })
  if (error) throw new Error(error.message || 'Failed to upload loan document.')
  return filePath
}

export async function createLoanDocumentSignedUrl(filePath, ttlSeconds = 3600) {
  if (!filePath || !supabase?.storage) return null
  const cleanPath = String(filePath).replace(/^loan-documents:\/\//, '').replace(/^\/+/, '')
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(cleanPath, ttlSeconds)
  if (error) throw new Error(error.message || 'Could not generate secure download link.')
  return data?.signedUrl || null
}

export async function deleteLoanDocumentFile(filePath) {
  if (!filePath || !supabase?.storage) return
  const cleanPath = String(filePath).replace(/^loan-documents:\/\//, '').replace(/^\/+/, '')
  const { error } = await supabase.storage.from(BUCKET).remove([cleanPath])
  if (error) throw new Error(error.message || 'Could not remove file from storage.')
}
