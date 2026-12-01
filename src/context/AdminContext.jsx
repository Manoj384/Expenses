import { createContext, useContext, useState, useEffect, useCallback } from 'react'
import {
  setStoredPinPbkdf2,
  getStoredPinHashRecord,
  verifyPinWithHash,
  migrateLegacyPin,
  getPinLockoutStatus,
  recordPinFailure,
  resetPinLockout,
} from '../utils/cryptoPin'

const AdminContext = createContext({})
const ADMIN_STATE_KEY = 'ft_admin_active'

export function AdminProvider({ children }) {
  const [isAdmin, setIsAdmin] = useState(() => {
    try {
      return sessionStorage.getItem(ADMIN_STATE_KEY) === 'true'
    } catch {
      return false
    }
  })
  const [hasPin, setHasPin] = useState(() => Boolean(getStoredPinHashRecord()))
  const [lockoutRemainingSeconds, setLockoutRemainingSeconds] = useState(
    () => getPinLockoutStatus().remainingSeconds
  )

  useEffect(() => {
    migrateLegacyPin()
      .then((migrated) => {
        if (migrated) setHasPin(true)
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    try {
      sessionStorage.setItem(ADMIN_STATE_KEY, isAdmin ? 'true' : 'false')
    } catch {}
  }, [isAdmin])

  const syncLockoutCountdown = useCallback(() => {
    const status = getPinLockoutStatus()
    setLockoutRemainingSeconds(status.remainingSeconds)
    return status
  }, [])

  useEffect(() => {
    if (lockoutRemainingSeconds <= 0) return
    const timer = setInterval(() => {
      const status = getPinLockoutStatus()
      setLockoutRemainingSeconds(status.remainingSeconds)
      if (status.remainingSeconds <= 0) {
        clearInterval(timer)
      }
    }, 1000)
    return () => clearInterval(timer)
  }, [lockoutRemainingSeconds])

  const verifyPin = useCallback(async (inputPin) => {
    const lockStatus = syncLockoutCountdown()
    if (lockStatus.isLocked) {
      return {
        success: false,
        error: `Too many wrong PIN attempts. Try again in ${lockStatus.remainingSeconds}s.`,
        remainingSeconds: lockStatus.remainingSeconds,
      }
    }

    const hashRecord = getStoredPinHashRecord()
    if (!hashRecord) {
      return {
        success: false,
        error: 'No local configuration PIN has been set yet.',
        remainingSeconds: 0,
      }
    }

    try {
      const ok = await verifyPinWithHash(inputPin, hashRecord)
      if (ok) {
        resetPinLockout()
        setLockoutRemainingSeconds(0)
        return { success: true, remainingSeconds: 0 }
      }
      const nextLock = recordPinFailure()
      setLockoutRemainingSeconds(nextLock.remainingSeconds)
      return {
        success: false,
        error: nextLock.isLocked
          ? `Too many wrong PIN attempts. Locked for ${nextLock.remainingSeconds}s.`
          : 'Incorrect PIN.',
        remainingSeconds: nextLock.remainingSeconds,
      }
    } catch (err) {
      return {
        success: false,
        error: err?.message || 'Unable to verify PIN securely.',
        remainingSeconds: 0,
      }
    }
  }, [syncLockoutCountdown])

  const enterAdmin = useCallback(async (inputPin) => {
    const res = await verifyPin(inputPin)
    if (res.success) {
      setIsAdmin(true)
    }
    return res
  }, [verifyPin])

  const exitAdmin = useCallback(() => {
    setIsAdmin(false)
  }, [])

  const changePin = useCallback(async (oldPin, newPin) => {
    const existingHash = getStoredPinHashRecord()
    if (existingHash) {
      const check = await verifyPin(oldPin)
      if (!check.success) {
        return check
      }
    }
    if (!/^\d{6,8}$/.test(newPin || '')) {
      return { success: false, error: 'New PIN must contain 6 to 8 digits.' }
    }
    try {
      await setStoredPinPbkdf2(newPin)
      resetPinLockout()
      setLockoutRemainingSeconds(0)
      setHasPin(true)
      return { success: true }
    } catch (err) {
      return { success: false, error: err?.message || 'Failed to save PIN securely.' }
    }
  }, [verifyPin])

  return (
    <AdminContext.Provider
      value={{
        isAdmin,
        enterAdmin,
        exitAdmin,
        changePin,
        verifyPin,
        hasPin,
        lockoutRemainingSeconds,
      }}
    >
      {children}
    </AdminContext.Provider>
  )
}

export function useAdmin() {
  const context = useContext(AdminContext)
  if (!context) {
    throw new Error('useAdmin must be used within an AdminProvider')
  }
  return context
}
