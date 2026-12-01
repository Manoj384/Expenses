import { createClient } from '@supabase/supabase-js'

const isBrowser = typeof window !== 'undefined'

function readEnvVar(key) {
  if (typeof import.meta !== 'undefined' && import.meta.env?.[key]) {
    return import.meta.env[key]
  }
  if (typeof process !== 'undefined' && process.env?.[key]) {
    return process.env[key]
  }
  return ''
}

const supabaseUrl = readEnvVar('VITE_SUPABASE_URL')
const supabaseAnonKey = readEnvVar('VITE_SUPABASE_ANON_KEY')

export const missingSupabaseEnvVars = [
  !supabaseUrl ? 'VITE_SUPABASE_URL' : null,
  !supabaseAnonKey ? 'VITE_SUPABASE_ANON_KEY' : null,
].filter(Boolean)

export const isSupabaseConfigured = missingSupabaseEnvVars.length === 0

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storageKey: 'sb-finance-auth-token',
        storage: isBrowser ? window.localStorage : undefined,
      },
    })
  : null
