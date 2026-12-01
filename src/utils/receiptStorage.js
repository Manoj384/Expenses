import { supabase } from '../lib/supabaseClient'

export const PRIVATE_RECEIPT_PREFIX = 'receipts://'
const PUBLIC_RECEIPT_PATH_MARKER = '/storage/v1/object/public/receipts/'
const SIGNED_URL_TTL_SECONDS = 3600

export function buildPrivateReceiptRef(filePath) {
  if (!filePath) return ''
  const normalized = String(filePath).replace(/^\/+/, '')
  return `${PRIVATE_RECEIPT_PREFIX}${normalized}`
}

export function extractReceiptStoragePath(rawValue) {
  if (!rawValue || typeof rawValue !== 'string') return null
  if (rawValue.startsWith(PRIVATE_RECEIPT_PREFIX)) {
    return rawValue.slice(PRIVATE_RECEIPT_PREFIX.length).replace(/^\/+/, '')
  }
  const publicIdx = rawValue.indexOf(PUBLIC_RECEIPT_PATH_MARKER)
  if (publicIdx !== -1) {
    return rawValue.slice(publicIdx + PUBLIC_RECEIPT_PATH_MARKER.length).split('?')[0]
  }
  return null
}

export async function resolveReceiptUrl(rawValue) {
  if (!rawValue || typeof rawValue !== 'string') return null
  const storagePath = extractReceiptStoragePath(rawValue)
  if (!storagePath) {
    return rawValue
  }
  if (!supabase?.storage) return null
  try {
    const { data, error } = await supabase.storage
      .from('receipts')
      .createSignedUrl(storagePath, SIGNED_URL_TTL_SECONDS)
    if (!error && data?.signedUrl) {
      return data.signedUrl
    }
  } catch {
    // Fall back gracefully when offline or bucket is unavailable
  }
  return null
}
