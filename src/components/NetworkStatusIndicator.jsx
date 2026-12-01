import { useState, useEffect } from 'react'
import { Wifi, WifiOff, RefreshCw, AlertTriangle, Trash2 } from 'lucide-react'
import {
  discardLockedOfflineMutation,
  getLockedOfflineMutations,
} from '../utils/offlineSyncQueue'

export default function NetworkStatusIndicator() {
  const [isOnline, setIsOnline] = useState(navigator.onLine)
  const [wasOffline, setWasOffline] = useState(false)
  const [updateAvailable, setUpdateAvailable] = useState(false)
  const [swReg, setSwReg] = useState(null)
  const [lockedItems, setLockedItems] = useState([])

  useEffect(() => {
    const refreshLocked = () => {
      getLockedOfflineMutations()
        .then((items) => setLockedItems(items))
        .catch(() => {})
    }
    refreshLocked()

    const handleOnline = () => {
      setIsOnline(true)
      if (wasOffline) {
        setTimeout(() => setWasOffline(false), 3000)
      }
    }

    const handleOffline = () => {
      setIsOnline(false)
      setWasOffline(true)
    }

    const handlePwaUpdate = (e) => {
      setUpdateAvailable(true)
      setSwReg(e.detail?.registration || null)
    }

    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    window.addEventListener('pwa-update-available', handlePwaUpdate)
    window.addEventListener('ft-offline-queue-change', refreshLocked)

    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
      window.removeEventListener('pwa-update-available', handlePwaUpdate)
      window.removeEventListener('ft-offline-queue-change', refreshLocked)
    }
  }, [wasOffline])

  const handleApplyUpdate = () => {
    if (swReg?.waiting) {
      swReg.waiting.postMessage({ type: 'SKIP_WAITING' })
    }
    window.location.reload()
  }

  const handleDiscardLocked = async () => {
    for (const item of lockedItems) {
      await discardLockedOfflineMutation(item.id)
    }
    setLockedItems([])
  }

  if (lockedItems.length > 0) {
    return (
      <div
        role="alert"
        className="text-[11px] font-semibold px-2.5 py-1 rounded-full flex items-center gap-1.5 bg-rose-100 text-rose-800 border border-rose-300 shadow-xs flex-shrink-0"
        title="One or more locally cached offline mutations could not be decrypted after key reset. Re-enter those entries manually and discard locked items."
      >
        <AlertTriangle className="h-3.5 w-3.5 text-rose-600 shrink-0" />
        <span className="hidden sm:inline">{lockedItems.length} locked offline entry</span>
        <button
          type="button"
          onClick={handleDiscardLocked}
          className="text-[10px] font-bold bg-rose-600 hover:bg-rose-700 text-white px-2 py-0.5 rounded-full inline-flex items-center gap-1"
        >
          <Trash2 className="h-2.5 w-2.5" /> Discard
        </button>
      </div>
    )
  }

  if (updateAvailable) {
    return (
      <div className="text-[11px] font-semibold px-2 sm:px-2.5 py-1 rounded-full flex items-center gap-1.5 bg-blue-100 text-blue-800 border border-blue-300 shadow-xs flex-shrink-0">
        <RefreshCw className="h-3 w-3 text-blue-600 animate-spin" />
        <span className="hidden sm:inline">New version available!</span>
        <button
          onClick={handleApplyUpdate}
          className="text-[10px] font-bold bg-blue-600 hover:bg-blue-700 text-white px-2 py-0.5 rounded-full"
        >
          Update
        </button>
      </div>
    )
  }

  if (isOnline && !wasOffline) return null

  return (
    <div
      className={`text-[11px] font-semibold px-2 sm:px-2.5 py-1 rounded-full flex items-center gap-1.5 transition-all flex-shrink-0 ${
        isOnline
          ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
          : 'bg-amber-100 text-amber-800 border border-amber-300 animate-pulse'
      }`}
      title={isOnline ? 'Online - Cloud Sync Active' : 'Offline Mode - Data served from Local Shadow Cache'}
    >
      {isOnline ? (
        <>
          <Wifi className="h-3 w-3 text-emerald-600" />
          <span className="hidden sm:inline">Back Online</span>
        </>
      ) : (
        <>
          <WifiOff className="h-3 w-3 text-amber-600" />
          <span className="hidden sm:inline">Offline (Shadow Cache Active)</span>
        </>
      )}
    </div>
  )
}
