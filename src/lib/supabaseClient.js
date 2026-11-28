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

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey)

if (isBrowser && !isSupabaseConfigured) {
  throw new Error('Missing Supabase environment variables (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY). Please check your .env file.')
}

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
