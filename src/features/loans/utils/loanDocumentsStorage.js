import { supabase } from '../../../lib/supabaseClient'
import { validateAttachmentFile, resolveSafeContentType } from '../../../utils/fileFormats'
import { optimizeImageFile } from '../../../utils/imageOptimizer'

const BUCKET = 'loan-documents'

export function validateLoanDocumentFile(file) {
  return validateAttachmentFile(file)
}

export async function uploadLoanDocumentFileWithMeta({ userId, loanId, file }) {
  const check = validateAttachmentFile(file)
  if (!check.valid) throw new Error(check.error)
  if (!userId || !loanId) throw new Error('Missing user or loan reference.')

  const optimization = await optimizeImageFile(file)
  const uploadFile = optimization.file

  const safeName = String(uploadFile.name || 'document')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 80)
  const filePath = `${userId}/${loanId}/${Date.now()}_${safeName}`

  const { error } = await supabase.storage.from(BUCKET).upload(filePath, uploadFile, {
    contentType: resolveSafeContentType(uploadFile),
    upsert: false,
  })
  if (error) throw new Error(error.message || 'Failed to upload loan document.')
  return { filePath, file: uploadFile, optimization }
}

export async function uploadLoanDocumentFile({ userId, loanId, file }) {
  const { filePath } = await uploadLoanDocumentFileWithMeta({ userId, loanId, file })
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
