import { supabase } from '../../../lib/supabaseClient'
import { validateAttachmentFile, classifyFileKind, resolveSafeContentType } from '../../../utils/fileFormats'
import { optimizeImageFile } from '../../../utils/imageOptimizer'

const BUCKET = 'notes-vault'

export const VAULT_NOTE_COLUMNS =
  'id, user_id, title, content, category, tags, linked_loan_id, is_pinned, created_at, updated_at'

export const VAULT_FILE_COLUMNS =
  'id, note_id, user_id, file_name, file_path, mime_type, file_size, file_kind, is_protected, uploaded_at'

export function isNotesVaultSchemaMissingError(error) {
  if (!error) return false
  const code = String(error.code || '')
  const msg = String(error.message || '').toLowerCase()
  return (
    code === 'PGRST205' ||
    code === 'PGRST202' ||
    code === '42P01' ||
    code === '42883' ||
    msg.includes('could not find the table') ||
    msg.includes('could not find the function') ||
    (msg.includes('relation') && msg.includes('does not exist'))
  )
}

export class NotesVaultSchemaPendingError extends Error {
  constructor() {
    super('Notes Vault database migration is pending. Run supabase/migrations/020_universal_notes_vault.sql in Supabase SQL Editor.')
    this.name = 'NotesVaultSchemaPendingError'
    this.isSchemaPending = true
  }
}

function handleError(error, fallback) {
  if (isNotesVaultSchemaMissingError(error)) {
    throw new NotesVaultSchemaPendingError()
  }
  const msg = String(error?.message || error?.details || fallback).trim()
  throw new Error(msg || fallback)
}

export async function fetchNotesVaultData(userId) {
  if (!userId) return { notes: [], files: [], loans: [] }

  const [notesRes, filesRes, loansRes] = await Promise.all([
    supabase
      .from('vault_notes')
      .select(VAULT_NOTE_COLUMNS)
      .eq('user_id', userId)
      .order('is_pinned', { ascending: false })
      .order('updated_at', { ascending: false }),
    supabase
      .from('vault_note_files')
      .select(VAULT_FILE_COLUMNS)
      .eq('user_id', userId)
      .order('uploaded_at', { ascending: false }),
    supabase
      .from('loans')
      .select('id, loan_name')
      .eq('user_id', userId)
      .order('created_at', { ascending: false }),
  ])

  if (notesRes.error) handleError(notesRes.error, 'Failed to load notes.')
  if (filesRes.error) handleError(filesRes.error, 'Failed to load note attachments.')

  // Loans link dropdown is optional — don't block Notes Vault if migration 018 isn't run yet
  const loans = loansRes.error ? [] : loansRes.data || []

  return {
    notes: notesRes.data || [],
    files: filesRes.data || [],
    loans,
  }
}

export async function createVaultFileSignedUrl(filePath, ttlSeconds = 3600) {
  if (!filePath || !supabase?.storage) return null
  const cleanPath = String(filePath).replace(/^notes-vault:\/\//, '').replace(/^\/+/, '')
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(cleanPath, ttlSeconds)
  if (error) throw new Error(error.message || 'Could not generate secure download link.')
  return data?.signedUrl || null
}

export async function saveVaultNoteWithFiles({ userId, editNoteId = null, payload, files = [] }) {
  if (!userId) throw new Error('Sign in required to save a note.')

  let savedNote
  if (editNoteId) {
    const { data, error } = await supabase
      .from('vault_notes')
      .update(payload)
      .eq('id', editNoteId)
      .eq('user_id', userId)
      .select(VAULT_NOTE_COLUMNS)
      .single()
    if (error) handleError(error, 'Failed to update note.')
    savedNote = data
  } else {
    const { data, error } = await supabase
      .from('vault_notes')
      .insert({ ...payload, user_id: userId })
      .select(VAULT_NOTE_COLUMNS)
      .single()
    if (error) handleError(error, 'Failed to create note.')
    savedNote = data
  }

  const optimizationResults = []
  for (const file of files) {
    const check = validateAttachmentFile(file)
    if (!check.valid) throw new Error(`${file.name}: ${check.error}`)

    const opt = await optimizeImageFile(file)
    optimizationResults.push(opt)
    const uploadFile = opt.file

    const safeName = String(uploadFile.name || 'file')
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .slice(0, 100)
    const filePath = `${userId}/${savedNote.id}/${Date.now()}_${safeName}`

    const { error: upErr } = await supabase.storage.from(BUCKET).upload(filePath, uploadFile, {
      contentType: resolveSafeContentType(uploadFile),
      upsert: false,
    })
    if (upErr) throw new Error(upErr.message || `Failed to upload ${uploadFile.name}.`)

    const { error: metaErr } = await supabase.from('vault_note_files').insert({
      note_id: savedNote.id,
      user_id: userId,
      file_name: uploadFile.name,
      file_path: filePath,
      mime_type: resolveSafeContentType(uploadFile),
      file_size: uploadFile.size,
      file_kind: classifyFileKind(uploadFile.name, uploadFile.type),
      is_protected: true,
    })
    if (metaErr) handleError(metaErr, `Failed to record metadata for ${uploadFile.name}.`)
  }

  return { note: savedNote, optimizationResults }
}

export async function deleteVaultNoteRecord({ userId, noteId }) {
  const { error } = await supabase
    .from('vault_notes')
    .delete()
    .eq('id', noteId)
    .eq('user_id', userId)
  if (error) handleError(error, 'Cannot delete note while protected files are attached.')
}

export async function deleteProtectedVaultFileAndObject({ fileId, confirmPhrase }) {
  const { data, error } = await supabase.rpc('delete_protected_vault_file', {
    p_file_id: fileId,
    p_confirm_phrase: confirmPhrase,
  })
  if (error) handleError(error, 'Protected file could not be deleted.')

  if (data?.filePath && supabase?.storage) {
    const cleanPath = String(data.filePath).replace(/^notes-vault:\/\//, '').replace(/^\/+/, '')
    const { error: remErr } = await supabase.storage.from(BUCKET).remove([cleanPath])
    if (remErr) throw new Error(remErr.message || 'Database record removed, but storage cleanup failed.')
  }
  return data
}
