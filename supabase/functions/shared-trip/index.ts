import { serve } from 'https://deno.land/std@0.224.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const supabaseUrl = Deno.env.get('SUPABASE_URL') || ''
const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') || ''
const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''
const appOrigin = Deno.env.get('APP_ORIGIN') || ''
const allowedOrigins = new Set(['http://localhost:5173', appOrigin].filter(Boolean))
const STRICT_SHARE_TOKEN_PATTERN = /^trip_[a-f0-9]{48}$/
const LEGACY_SHARE_TOKEN_PATTERN = /^trip_(?:[a-f0-9]{48}|[a-z0-9]{9})$/
const MAX_NAME_LENGTH = 160
const MAX_DESCRIPTION_LENGTH = 20_000
const MAX_MEMBERS = 100
const MAX_EXPENSES = 5_000

function corsHeaders(origin: string | null) {
  return {
    'Access-Control-Allow-Origin': origin && allowedOrigins.has(origin) ? origin : '',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type': 'application/json',
    Vary: 'Origin',
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function validateToken(value: unknown): value is string {
  return typeof value === 'string' && LEGACY_SHARE_TOKEN_PATTERN.test(value)
}

async function hashPasscode(passcode: string, shareToken: string): Promise<string> {
  const enc = new TextEncoder()
  const digest = await crypto.subtle.digest('SHA-256', enc.encode(`trip_pin:${shareToken}:${passcode.trim()}`))
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  }
  return diff === 0
}

async function getAuthenticatedUserId(request: Request): Promise<string | null> {
  const authorization = request.headers.get('Authorization')
  if (!authorization?.startsWith('Bearer ') || !supabaseUrl || !supabaseAnonKey) return null
  try {
    const authClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authorization } },
    })
    const { data: { user }, error } = await authClient.auth.getUser()
    return error || !user ? null : user.id
  } catch {
    return null
  }
}

function validateUpdates(value: unknown) {
  if (!isRecord(value)) return null
  const updates: Record<string, unknown> = {}
  if (value.name !== undefined) {
    if (typeof value.name !== 'string' || !value.name.trim() || value.name.length > MAX_NAME_LENGTH) return null
    updates.name = value.name.trim()
  }
  if (value.icon !== undefined) {
    if (typeof value.icon !== 'string' || value.icon.length > 16) return null
    updates.icon = value.icon
  }
  if (value.budget !== undefined) {
    const budget = Number(value.budget)
    if (!Number.isFinite(budget) || budget < 0 || budget > 100_000_000) return null
    updates.budget = budget
  }
  if (value.description !== undefined) {
    if (typeof value.description !== 'string' || value.description.length > MAX_DESCRIPTION_LENGTH) return null
    updates.description = value.description
  }
  if (value.members !== undefined) {
    if (!Array.isArray(value.members) || value.members.length > MAX_MEMBERS) return null
    updates.members = value.members
  }
  if (value.expenses !== undefined) {
    if (!Array.isArray(value.expenses) || value.expenses.length > MAX_EXPENSES) return null
    updates.expenses = value.expenses
  }
  return Object.keys(updates).length ? updates : null
}

function sanitizeGroupResponse(row: Record<string, unknown>) {
  const { edit_passcode_hash: passcodeHash, ...safeFields } = row
  return {
    ...safeFields,
    requiresPasscode: Boolean(passcodeHash),
  }
}

serve(async (request) => {
  const headers = corsHeaders(request.headers.get('origin'))
  if (request.method === 'OPTIONS') return new Response('ok', { headers })
  if (request.method !== 'POST') return new Response(JSON.stringify({ error: 'Method not allowed.' }), { status: 405, headers })
  if (!supabaseUrl || !serviceRoleKey) {
    return new Response(JSON.stringify({ error: 'Shared trip service is not configured.' }), { status: 503, headers })
  }

  try {
    const body = await request.json()
    const { action, shareToken, passcode } = body
    if (!validateToken(shareToken)) {
      return new Response(JSON.stringify({ error: 'Invalid shared trip link.' }), { status: 400, headers })
    }

    const supabase = createClient(supabaseUrl, serviceRoleKey)
    const callerUserId = await getAuthenticatedUserId(request)

    if (action === 'get') {
      const { data, error } = await supabase
        .from('shared_splitwise_groups')
        .select('id, owner_id, share_token, name, description, icon, budget, members, expenses, edit_passcode_hash, created_at, updated_at')
        .eq('share_token', shareToken)
        .maybeSingle()
      if (error) throw error
      if (!data) return new Response(JSON.stringify({ error: 'Shared trip not found or link has expired.' }), { status: 404, headers })
      return new Response(JSON.stringify({ group: sanitizeGroupResponse(data) }), { headers })
    }

    if (action === 'set_passcode') {
      if (!callerUserId) {
        return new Response(JSON.stringify({ error: 'Sign in as the trip owner to set a collaborator passcode.' }), { status: 401, headers })
      }
      const cleanPass = typeof passcode === 'string' ? passcode.trim() : ''
      if (cleanPass && (cleanPass.length < 4 || cleanPass.length > 32)) {
        return new Response(JSON.stringify({ error: 'Passcode must be between 4 and 32 characters.' }), { status: 400, headers })
      }
      const passcodeHash = cleanPass ? await hashPasscode(cleanPass, shareToken) : null
      const { data, error } = await supabase
        .from('shared_splitwise_groups')
        .update({ edit_passcode_hash: passcodeHash, updated_at: new Date().toISOString() })
        .eq('share_token', shareToken)
        .eq('owner_id', callerUserId)
        .select('id, owner_id, share_token, name, description, icon, budget, members, expenses, edit_passcode_hash, created_at, updated_at')
        .maybeSingle()
      if (error) throw error
      if (!data) return new Response(JSON.stringify({ error: 'Only the trip owner can configure the edit passcode.' }), { status: 403, headers })
      return new Response(JSON.stringify({ group: sanitizeGroupResponse(data) }), { headers })
    }

    if (action === 'update') {
      const { data: currentGroup, error: fetchErr } = await supabase
        .from('shared_splitwise_groups')
        .select('id, owner_id, edit_passcode_hash')
        .eq('share_token', shareToken)
        .maybeSingle()

      if (fetchErr) throw fetchErr
      if (!currentGroup) return new Response(JSON.stringify({ error: 'Shared trip not found or link has expired.' }), { status: 404, headers })

      const isOwner = Boolean(callerUserId && currentGroup.owner_id === callerUserId)
      if (!STRICT_SHARE_TOKEN_PATTERN.test(shareToken) && !isOwner) {
        return new Response(JSON.stringify({ error: 'Legacy trip links are read-only; ask the owner to regenerate or sign in.' }), { status: 403, headers })
      }

      if (currentGroup.edit_passcode_hash && !isOwner) {
        const cleanPass = typeof passcode === 'string' ? passcode.trim() : ''
        if (!cleanPass) {
          return new Response(JSON.stringify({ error: 'Collaborator edit passcode is required.', code: 'PASSCODE_REQUIRED' }), { status: 401, headers })
        }
        const providedHash = await hashPasscode(cleanPass, shareToken)
        if (!constantTimeEqual(providedHash, String(currentGroup.edit_passcode_hash))) {
          return new Response(JSON.stringify({ error: 'Invalid collaborator edit passcode.', code: 'PASSCODE_INVALID' }), { status: 403, headers })
        }
      } else if (!currentGroup.edit_passcode_hash && !isOwner) {
        // Require either a configured collaborator passcode or owner session for remote mutations
        return new Response(JSON.stringify({ error: 'Trip owner must enable a collaborator passcode before external edits are allowed.', code: 'PASSCODE_NOT_SET' }), { status: 403, headers })
      }

      const updates = validateUpdates(body.updates)
      if (!updates) return new Response(JSON.stringify({ error: 'Invalid shared trip update.' }), { status: 400, headers })

      const { data, error } = await supabase
        .from('shared_splitwise_groups')
        .update({ ...updates, updated_at: new Date().toISOString() })
        .eq('share_token', shareToken)
        .select('id, owner_id, share_token, name, description, icon, budget, members, expenses, edit_passcode_hash, created_at, updated_at')
        .maybeSingle()
      if (error) throw error
      if (!data) return new Response(JSON.stringify({ error: 'Shared trip not found or link has expired.' }), { status: 404, headers })
      return new Response(JSON.stringify({ group: sanitizeGroupResponse(data) }), { headers })
    }

    return new Response(JSON.stringify({ error: 'Unsupported action.' }), { status: 400, headers })
  } catch (error) {
    console.error('shared-trip error', error instanceof Error ? error.message : 'Unknown error')
    return new Response(JSON.stringify({ error: 'Unable to process the shared trip request.' }), { status: 500, headers })
  }
})
