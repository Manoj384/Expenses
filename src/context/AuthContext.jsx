import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import { useToast } from './ToastContext'

import { logger } from '../utils/logger.js'
import {
  clearOfflineQueueEncryptionKey,
  enableOfflineQueueEncryptionForUser,
} from '../utils/offlineSyncQueue.js'
export const SESSION_EXPIRED_NOTICE_KEY = 'ft_session_expired_notice'
const PRESERVED_UI_KEYS = new Set([
  'ft_theme',
  'ft_sidebar_collapsed',
  'ft_desktop_site',
  'ft_selected_currency',
])

/**
 * Removes sensitive user financial caches from web storage on sign-out while preserving pure UI settings.
 */
export function clearSensitiveLocalCaches() {
  clearOfflineQueueEncryptionKey({ clearFallbackMap: true })
  for (const storeName of ['localStorage', 'sessionStorage']) {
    try {
      const store = typeof window !== 'undefined' ? window[storeName] : null
      if (!store) continue
      const keysToRemove = []
      for (let i = 0; i < store.length; i += 1) {
        const key = store.key(i)
        if (key && key.startsWith('ft_') && !PRESERVED_UI_KEYS.has(key) && key !== SESSION_EXPIRED_NOTICE_KEY) {
          keysToRemove.push(key)
        }
      }
      keysToRemove.forEach((k) => store.removeItem(k))
    } catch {
      // Ignore storage access failures in private/restricted modes
    }
  }
}
const AuthContext = createContext({})

export function getDisplayName(user) {
  const fullName = user?.user_metadata?.full_name?.trim()
  if (fullName) return fullName
  const email = user?.email?.trim()
  if (email && email.includes('@')) {
    const prefix = email.split('@')[0]?.trim()
    if (prefix) return prefix
  }
  return 'there'
}

export function AuthProvider({ children }) {
  const toast = useToast()
  const toastRef = useRef(toast)
  useEffect(() => {
    toastRef.current = toast
  }, [toast])

  const [user, setUser] = useState(null)
  const [session, setSession] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!supabase) {
      setSession(null)
      setUser(null)
      setLoading(false)
      return undefined
    }

    let redirectTimer = null

    // Get current session on mount
    supabase.auth.getSession().then(({ data: { session }, error }) => {
      if (error) {
        // Corrupted/expired session — wipe it so user gets clean login
        logger.warn('[Auth] getSession error, clearing session:', error.message)
        supabase.auth.signOut()
        setSession(null)
        setUser(null)
      } else {
        setSession(session)
        setUser(session?.user ?? null)
        if (session?.user?.id) {
          enableOfflineQueueEncryptionForUser(session.user.id).catch(() => {})
        }
      }
      setLoading(false)
    })

    // Subscribe to auth state changes
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      // TOKEN_REFRESHED_FAILED fires when the 400 refresh_token error happens
      if (event === 'TOKEN_REFRESHED_FAILED' || event === 'SIGNED_OUT') {
        clearSensitiveLocalCaches()
        if (event === 'TOKEN_REFRESHED_FAILED') {
          supabase.auth.signOut().catch(() => {})
        }
        setSession(null)
        setUser(null)
        setLoading(false)
        // Warn the user before redirecting so unsaved changes are explained cleanly
        if (event === 'TOKEN_REFRESHED_FAILED') {
          const expiredMsg = 'Session expired — logging you out. Please sign in again.'
          try {
            window.sessionStorage.setItem(
              SESSION_EXPIRED_NOTICE_KEY,
              'Your session expired and you were signed out. Please sign in again.'
            )
          } catch {}
          toastRef.current?.warning?.(expiredMsg, 4000)
          if (redirectTimer) clearTimeout(redirectTimer)
          redirectTimer = setTimeout(() => {
            window.location.href = '/login?reason=session_expired'
          }, 1200)
        }
        return
      }
      setSession(session)
      setUser(session?.user ?? null)
      if (session?.user?.id) {
        enableOfflineQueueEncryptionForUser(session.user.id).catch(() => {})
      }
      setLoading(false)
    })

    return () => {
      if (redirectTimer) clearTimeout(redirectTimer)
      subscription.unsubscribe()
    }
  }, [])

  const signup = async ({ email, password }) => {
    if (!supabase) throw new Error('Supabase is not configured.')
    const { data, error } = await supabase.auth.signUp({ email, password })
    if (error) throw error
    return data
  }

  const login = async ({ email, password }) => {
    if (!supabase) throw new Error('Supabase is not configured.')
    const { data, error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) throw error
    return data
  }

  const logout = async () => {
    clearSensitiveLocalCaches()
    // Clear any bad stored tokens first
    if (supabase) {
      try { await supabase.auth.signOut() } catch {}
    }
    setSession(null)
    setUser(null)
    // Hard navigation to /login ensures all component state + service worker data is fresh
    window.location.href = '/login'
  }

  const displayName = getDisplayName(user)

  return (
    <AuthContext.Provider value={{ user, displayName, session, loading, signup, login, logout }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}
