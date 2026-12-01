import { useState, useEffect } from 'react'
import { ShieldCheck, ShieldAlert, KeyRound, Lock, Unlock, Fingerprint } from 'lucide-react'
import { useAdmin } from '../context/AdminContext'
import Modal from './Modal'
import {
  isBiometricsAvailable,
  isBiometricsEnabled,
  registerBiometrics,
  setBiometricsEnabled,
} from '../utils/webAuthn'

export default function AdminLockModal({ isOpen, onClose }) {
  const { isAdmin, enterAdmin, exitAdmin, changePin, hasPin, lockoutRemainingSeconds } = useAdmin()
  const [pinInput, setPinInput] = useState('')
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [showChangePin, setShowChangePin] = useState(false)
  const [pinChangeForm, setPinChangeForm] = useState({ oldPin: '', newPin: '', confirmPin: '' })
  const [bioEnabled, setBioEnabled] = useState(isBiometricsEnabled())
  const [bioSupported, setBioSupported] = useState(false)
  const [registeringBio, setRegisteringBio] = useState(false)

  useEffect(() => {
    isBiometricsAvailable().then((supported) => setBioSupported(supported))
    setBioEnabled(isBiometricsEnabled())
  }, [isOpen])

  const handleToggleBiometrics = async () => {
    setError('')
    setSuccess('')
    if (bioEnabled) {
      setBiometricsEnabled(false)
      setBioEnabled(false)
      setSuccess('Biometric authentication disabled.')
    } else {
      setRegisteringBio(true)
      const res = await registerBiometrics('Personal Wealth User')
      setRegisteringBio(false)
      if (res.success) {
        setBioEnabled(true)
        setSuccess('Biometric authentication enabled successfully!')
      } else {
        setError(res.error || 'Failed to register biometrics.')
      }
    }
  }

  const handleUnlock = async (e) => {
    e.preventDefault()
    setError('')
    setSubmitting(true)
    try {
      if (!hasPin) {
        const setup = await changePin('', pinInput)
        if (!setup.success) {
          setError(setup.error)
          return
        }
      }
      const res = await enterAdmin(pinInput)
      if (res.success) {
        setPinInput('')
        setSuccess('Admin Mode activated!')
        setTimeout(() => {
          setSuccess('')
          onClose()
        }, 700)
      } else {
        setError(res.error)
      }
    } finally {
      setSubmitting(false)
    }
  }

  const handleLock = () => {
    exitAdmin()
    onClose()
  }

  const handleChangePin = async (e) => {
    e.preventDefault()
    setError('')
    setSuccess('')
    if (pinChangeForm.newPin !== pinChangeForm.confirmPin) {
      setError('New PINs do not match.')
      return
    }
    setSubmitting(true)
    try {
      const res = await changePin(pinChangeForm.oldPin, pinChangeForm.newPin)
      if (res.success) {
        setSuccess('PIN changed successfully!')
        setPinChangeForm({ oldPin: '', newPin: '', confirmPin: '' })
        setShowChangePin(false)
      } else {
        setError(res.error)
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={isAdmin ? 'Configuration Lock Unlocked' : 'Unlock Local Configuration'}>
      <div className="space-y-4 py-1">
        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-2.5 rounded-lg flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}
        {success && (
          <div className="bg-green-50 border border-green-200 text-green-700 text-sm px-4 py-2.5 rounded-lg flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 flex-shrink-0" />
            <span>{success}</span>
          </div>
        )}

        {isAdmin ? (
          <div className="space-y-4">
            <div className="p-4 bg-amber-50 rounded-xl border border-amber-200 flex items-start gap-3">
              <ShieldCheck className="h-6 w-6 text-amber-600 flex-shrink-0 mt-0.5" />
              <div>
                <h4 className="font-semibold text-amber-900 text-sm">Local configuration is unlocked</h4>
                <p className="text-xs text-amber-700 mt-1">
                  You can manage categories and payment methods. This does not grant server-side privileges.
                </p>
              </div>
            </div>
            {/* Biometric WebAuthn Hardware Lock Switcher */}
            <div className="p-3.5 bg-slate-50 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Fingerprint className="h-5 w-5 text-indigo-600 dark:text-indigo-400 flex-shrink-0" />
                <div>
                  <strong className="text-xs font-bold text-gray-900 dark:text-white block">
                    Biometric App Lock
                  </strong>
                  <span className="text-[11px] text-gray-500 dark:text-slate-400">
                    Unlock with Fingerprint, Face ID, or Windows Hello
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={handleToggleBiometrics}
                disabled={registeringBio}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  bioEnabled
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'bg-gray-200 dark:bg-slate-700 text-gray-700 dark:text-slate-300 hover:bg-gray-300'
                }`}
              >
                {registeringBio ? 'Registering...' : bioEnabled ? 'Enabled' : 'Enable'}
              </button>
            </div>


            {!showChangePin ? (
              <div className="flex flex-col gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowChangePin(true)}
                  className="btn-secondary flex items-center justify-center gap-2 text-sm"
                >
                  <KeyRound className="h-4 w-4" /> Change Admin PIN
                </button>
                <button
                  type="button"
                  onClick={handleLock}
                  className="btn-danger flex items-center justify-center gap-2 text-sm"
                >
                  <Lock className="h-4 w-4" /> Lock / Exit Admin Mode
                </button>
              </div>
            ) : (
              <form onSubmit={handleChangePin} className="space-y-3 p-4 bg-gray-50 rounded-xl border border-gray-200">
                <h4 className="font-medium text-xs text-gray-700 uppercase tracking-wide">Change Security PIN</h4>
                <div>
                  <label className="label text-xs">Current PIN</label>
                  <input
                    type="password"
                    maxLength={8}
                    className="input-field text-sm py-1.5"
                    value={pinChangeForm.oldPin}
                    onChange={(e) => setPinChangeForm((p) => ({ ...p, oldPin: e.target.value }))}
                    placeholder="Enter current PIN"
                    required
                  />
                </div>
                <div>
                  <label className="label text-xs">New PIN (6–8 digits)</label>
                  <input
                    type="password"
                    maxLength={8}
                    className="input-field text-sm py-1.5"
                    value={pinChangeForm.newPin}
                    onChange={(e) => setPinChangeForm((p) => ({ ...p, newPin: e.target.value }))}
                    placeholder="Enter 6 to 8 digit PIN"
                    required
                  />
                </div>
                <div>
                  <label className="label text-xs">Confirm New PIN</label>
                  <input
                    type="password"
                    maxLength={8}
                    className="input-field text-sm py-1.5"
                    value={pinChangeForm.confirmPin}
                    onChange={(e) => setPinChangeForm((p) => ({ ...p, confirmPin: e.target.value }))}
                    placeholder="Confirm new PIN"
                    required
                  />
                </div>
                <div className="flex gap-2 pt-1">
                  <button
                    type="submit"
                    disabled={submitting || lockoutRemainingSeconds > 0}
                    className="btn-primary text-xs py-1.5 px-3 flex-1 disabled:opacity-50"
                  >
                    {lockoutRemainingSeconds > 0
                      ? `Locked (${lockoutRemainingSeconds}s)`
                      : submitting
                      ? 'Saving...'
                      : 'Save New PIN'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowChangePin(false)}
                    className="btn-secondary text-xs py-1.5 px-3"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}
          </div>
        ) : (
          <form onSubmit={handleUnlock} className="space-y-4">
            <p className="text-sm text-gray-600">
              Enter the local configuration PIN to manage categories and payment methods. This is a convenience lock only; Supabase Row Level Security remains the authorization boundary.
            </p>

            <div>
              <label className="label" htmlFor="admin-pin-input">{hasPin ? 'Local Configuration PIN' : 'Create a Local Configuration PIN'}</label>
              <div className="relative">
                <input
                  id="admin-pin-input"
                  type="password"
                  autoFocus
                  maxLength={8}
                  className="input-field text-center tracking-widest text-lg font-mono"
                  placeholder={hasPin ? '••••••' : '6 to 8 digits'}
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value)}
                  disabled={lockoutRemainingSeconds > 0}
                  required
                />
              </div>
              {lockoutRemainingSeconds > 0 && (
                <p className="text-xs text-rose-600 mt-1.5 font-medium" role="status">
                  PIN entry locked for {lockoutRemainingSeconds}s due to failed attempts.
                </p>
              )}
            </div>

            <div className="flex gap-3 pt-2">
              <button
                type="submit"
                disabled={submitting || lockoutRemainingSeconds > 0}
                className="btn-primary flex-1 flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <Unlock className="h-4 w-4" />
                {lockoutRemainingSeconds > 0
                  ? `Locked (${lockoutRemainingSeconds}s)`
                  : submitting
                  ? 'Verifying...'
                  : hasPin
                  ? 'Unlock Local Configuration'
                  : 'Create & Unlock'}
              </button>
              <button type="button" onClick={onClose} className="btn-secondary">
                Cancel
              </button>
            </div>
          </form>
        )}
      </div>
    </Modal>
  )
}
