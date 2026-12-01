import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import {
  createInMemoryRateLimiter,
  executeSharedTripAction,
  getRateLimitKey,
  isRecord,
} from './authHelpers.ts'

const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
const appOrigin = Deno.env.get('APP_ORIGIN') ?? ''
const allowedOrigins = new Set(['http://localhost:5173', appOrigin].filter(Boolean))

const memoryLimiter = createInMemoryRateLimiter()

function corsHeaders(origin: string | null) {
  return {
    'Access-Control-Allow-Origin': origin && allowedOrigins.has(origin) ? origin : '',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type': 'application/json',
    Vary: 'Origin',
  }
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

Deno.serve(async (request) => {
  const headers = corsHeaders(request.headers.get('origin'))
  if (request.method === 'OPTIONS') return new Response('ok', { headers })
  if (request.method !== 'POST') return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405, headers })

  if (!supabaseUrl || !serviceRoleKey) {
    return new Response(JSON.stringify({ error: 'Shared trip service is not configured.' }), { status: 500, headers })
  }

  try {
    const body = await request.json()
    if (!isRecord(body)) return new Response(JSON.stringify({ error: 'Invalid request payload.' }), { status: 400, headers })

    const action = body.action
    const shareToken = body.shareToken
    const supabase = createClient(supabaseUrl, serviceRoleKey)
    const callerUserId = await getAuthenticatedUserId(request)
    const rateKey = getRateLimitKey(request, typeof shareToken === 'string' ? shareToken : '')

    const result = await executeSharedTripAction({
      action,
      shareToken,
      body,
      callerUserId,
      rateKey,
      supabase,
      memoryLimiter,
    })

    if (result.status === 403 && result.body?.code === 'PASSCODE_INVALID') {
      console.warn('[shared-trip] Invalid passcode attempt for token', String(shareToken).slice(0, 12))
    }

    return new Response(JSON.stringify(result.body), { status: result.status, headers })
  } catch (error) {
    console.error('shared-trip error', error instanceof Error ? error.message : 'Unknown error')
    return new Response(JSON.stringify({ error: 'Unable to process the shared trip request.' }), { status: 500, headers })
  }
})
