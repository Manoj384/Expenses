import { useState } from 'react'
import Modal from './Modal'
import {
  Share2,
  Copy,
  Check,
  Send,
  Lock,
  QrCode,
  Sparkles,
  ExternalLink,
  Target,
  RefreshCw,
} from 'lucide-react'
import { getShareUrl, rotateSharedTripToken, setSharedTripPasscode } from '../features/splitwise/api/sharedTripService'

export default function ShareTripModal({ isOpen, onClose, group, onUpdateBudget, onTokenRotated }) {
  const [copied, setCopied] = useState(false)
  const [tripBudget, setTripBudget] = useState(group?.budget ? String(group.budget) : '')
  const [savingBudget, setSavingBudget] = useState(false)
  const [budgetSaved, setBudgetSaved] = useState(false)
  const [collaboratorPin, setCollaboratorPin] = useState('')
  const [savingPin, setSavingPin] = useState(false)
  const [pinMsg, setPinMsg] = useState('')
  const [rotatedTokenState, setRotatedTokenState] = useState(null)
  const [confirmRotate, setConfirmRotate] = useState(false)
  const [rotatingToken, setRotatingToken] = useState(false)
  const [rotateStatus, setRotateStatus] = useState({ type: '', text: '' })

  if (!group) return null

  const activeRotatedToken = rotatedTokenState?.groupId === group.id ? rotatedTokenState.token : ''
  const shareToken = activeRotatedToken || group.share_token || 'pending'
  const shareUrl = getShareUrl(shareToken)

  const handleCopyLink = () => {
    try {
      navigator.clipboard.writeText(shareUrl)
      setCopied(true)
      setTimeout(() => setCopied(false), 3000)
    } catch {}
  }

  const handleSaveBudget = (e) => {
    e.preventDefault()
    if (onUpdateBudget) {
      setSavingBudget(true)
      onUpdateBudget(parseFloat(tripBudget) || 0)
      setSavingBudget(false)
      setBudgetSaved(true)
      setTimeout(() => setBudgetSaved(false), 2500)
    }
  }

  const whatsappText = encodeURIComponent(
    `Hey guys! Here is our shared trip expenses ledger for ${group.icon || '🏖️'} ${group.name}:\n${shareUrl}\n\nAnyone with this link can view the split balances, add new expenses, and edit receipts!`
  )
  const whatsappUrl = `https://api.whatsapp.com/send?text=${whatsappText}`

  // Simple clean SVG QR Code representation with deep link
  const qrSvgUrl = `https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=${encodeURIComponent(shareUrl)}`

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`Share Trip: ${group.icon || '🏖️'} ${group.name}`} size="md">
      <div className="space-y-4 text-xs">
        {/* Privacy Assurance Banner */}
        <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 rounded-xl flex items-start gap-2.5 text-emerald-800 dark:text-emerald-300">
          <Lock className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
          <div className="space-y-0.5">
            <h5 className="font-bold text-[11px] uppercase tracking-wider">Group-Isolated Sharing</h5>
            <p className="text-[11px] leading-relaxed text-emerald-700 dark:text-emerald-200">
              Anyone with this link can <strong>only view and edit this specific group ({group.name})</strong>.
              Your other groups, personal bank accounts, salaries, and private expenses remain 100% hidden and protected.
            </p>
          </div>
        </div>

        {/* Shareable Link Box */}
        <div className="space-y-1.5">
          <label className="label">Public Trip Link</label>
          <div className="flex items-center gap-2">
            <input
              type="text"
              readOnly
              value={shareUrl}
              className="input-field text-xs font-mono bg-gray-50 dark:bg-slate-800/80 select-all"
            />
            <button
              onClick={handleCopyLink}
              className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all shrink-0 ${
                copied
                  ? 'bg-emerald-600 text-white'
                  : 'bg-gray-100 hover:bg-gray-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-gray-800 dark:text-white'
              }`}
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copied ? 'Copied!' : 'Copy'}</span>
            </button>
          </div>
        </div>

        {/* Action Buttons: WhatsApp & Test Link */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noreferrer"
            className="p-2.5 bg-[#25D366] hover:bg-[#20ba59] text-white rounded-xl font-bold flex items-center justify-center gap-2 shadow-xs transition-colors"
          >
            <Send className="h-4 w-4" />
            <span>Share via WhatsApp</span>
          </a>

          <a
            href={shareUrl}
            target="_blank"
            rel="noreferrer"
            className="p-2.5 bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/60 text-blue-600 dark:text-blue-300 rounded-xl font-bold flex items-center justify-center gap-2 border border-blue-200 dark:border-blue-800 transition-colors"
          >
            <ExternalLink className="h-4 w-4" />
            <span>Preview Trip Link</span>
          </a>
        </div>

        {/* Quick QR Code for In-Person Phone Scans */}
        <div className="p-3 bg-gray-50 dark:bg-slate-800/60 rounded-xl border border-gray-100 dark:border-slate-800 flex items-center gap-4">
          <div className="w-20 h-20 rounded-lg overflow-hidden bg-white p-1 border border-gray-200 shrink-0">
            <img
              src={qrSvgUrl}
              alt="QR Code"
              className="w-full h-full object-contain"
              loading="lazy"
            />
          </div>
          <div>
            <h5 className="font-bold text-gray-900 dark:text-white flex items-center gap-1.5">
              <QrCode className="h-3.5 w-3.5 text-blue-600" />
              <span>Scan to Join on Phone</span>
            </h5>
            <p className="text-[11px] text-gray-500 dark:text-slate-400 mt-0.5">
              Friends can point their mobile camera at this QR code to instantly open the trip ledger without logging in.
            </p>
          </div>
        </div>

        {/* Optional Trip Budget Configuration */}
        <form onSubmit={handleSaveBudget} className="pt-2 border-t border-gray-100 dark:border-slate-800 space-y-2">
          <div className="flex items-center justify-between">
            <label className="label flex items-center gap-1.5 mb-0">
              <Target className="h-3.5 w-3.5 text-purple-600" />
              <span>Trip Budget (Optional)</span>
            </label>
            {budgetSaved && <span className="text-[10px] text-emerald-600 font-bold">Saved!</span>}
          </div>

          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 font-bold">₹</span>
              <input
                type="number"
                min="0"
                step="100"
                placeholder="e.g. 50000"
                value={tripBudget}
                onChange={(e) => setTripBudget(e.target.value)}
                className="input-field text-xs pl-7"
              />
            </div>
            <button
              type="submit"
              disabled={savingBudget}
              className="btn-secondary text-xs px-3 font-bold shrink-0"
            >
              {savingBudget ? 'Saving...' : 'Set Budget'}
            </button>
          </div>
          <p className="text-[10px] text-gray-400">
            Everyone in this trip will see a visual progress gauge comparing total group spend against this budget.
          </p>
        </form>

        {/* Collaborator Edit Passcode (protects remote mutations from link leaks) */}
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            setPinMsg('')
            setSavingPin(true)
            try {
              await setSharedTripPasscode(shareToken, collaboratorPin)
              setPinMsg(collaboratorPin.trim() ? 'Collaborator edit passcode updated.' : 'Collaborator edit passcode cleared (owner-only edits).')
              setCollaboratorPin('')
            } catch (err) {
              setPinMsg(err?.message || 'Unable to update passcode.')
            } finally {
              setSavingPin(false)
            }
          }}
          className="pt-2 border-t border-gray-100 dark:border-slate-800 space-y-2"
        >
          <div className="flex items-center justify-between">
            <label className="label flex items-center gap-1.5 mb-0" htmlFor="trip-collab-pin">
              <Lock className="h-3.5 w-3.5 text-indigo-600" />
              <span>Collaborator Edit Passcode (4–32 chars)</span>
            </label>
            {pinMsg && <span className="text-[10px] text-indigo-600 dark:text-indigo-400 font-semibold">{pinMsg}</span>}
          </div>
          <div className="flex items-center gap-2">
            <input
              id="trip-collab-pin"
              type="password"
              minLength={4}
              maxLength={32}
              placeholder="Set PIN so friends can add/edit expenses"
              value={collaboratorPin}
              onChange={(e) => setCollaboratorPin(e.target.value)}
              className="input-field text-xs flex-1"
            />
            <button type="submit" disabled={savingPin || (collaboratorPin.trim().length > 0 && collaboratorPin.trim().length < 4)} className="btn-secondary text-xs px-3 font-bold shrink-0">
              {savingPin ? 'Saving...' : collaboratorPin.trim() ? 'Save PIN' : 'Owner-Only'}
            </button>
          </div>
          <p className="text-[10px] text-gray-400">
            Visitors without this PIN can view balances read-only; editing expenses requires the PIN or your owner session.
          </p>
        </form>

        {/* Rotate / Revoke Share Link */}
        <div className="p-3.5 rounded-xl bg-amber-50/70 dark:bg-amber-900/10 border border-amber-200 dark:border-amber-800/40 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-amber-800 dark:text-amber-300">
              <RefreshCw size={14} />
              <span>Rotate Share Link</span>
            </div>
            {!confirmRotate && (
              <button
                type="button"
                disabled={rotatingToken || shareToken === 'pending'}
                onClick={() => {
                  setRotateStatus({ type: '', text: '' })
                  setConfirmRotate(true)
                }}
                className="px-2.5 py-1 rounded-lg bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 disabled:opacity-50 cursor-pointer"
              >
                Rotate Share Link
              </button>
            )}
          </div>

          {confirmRotate && (
            <div className="space-y-2 p-2.5 rounded-lg bg-white/90 dark:bg-slate-900/80 border border-amber-200 dark:border-amber-800/40">
              <p className="text-[11px] text-amber-900 dark:text-amber-200">
                Existing share links will immediately stop working and visitors using old URLs will be denied. Generate a new link?
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={rotatingToken}
                  onClick={async () => {
                    setRotatingToken(true)
                    setRotateStatus({ type: '', text: '' })
                    const previousToken = shareToken
                    try {
                      const updatedGroup = await rotateSharedTripToken(previousToken)
                      setRotatedTokenState({ groupId: group.id, token: updatedGroup.share_token })
                      setConfirmRotate(false)
                      setRotateStatus({
                        type: 'success',
                        text: 'Share link rotated! Previous links are now revoked.',
                        newUrl: updatedGroup.shareUrl || getShareUrl(updatedGroup.share_token),
                      })
                      await onTokenRotated?.(updatedGroup, previousToken)
                    } catch (err) {
                      setRotateStatus({
                        type: 'error',
                        text: err instanceof Error ? err.message : 'Unable to rotate share link.',
                      })
                    } finally {
                      setRotatingToken(false)
                    }
                  }}
                  className="px-3 py-1 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700 disabled:opacity-50 cursor-pointer"
                >
                  {rotatingToken ? 'Rotating...' : 'Confirm Rotate'}
                </button>
                <button
                  type="button"
                  disabled={rotatingToken}
                  onClick={() => setConfirmRotate(false)}
                  className="btn-secondary text-xs py-1"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {rotateStatus.text && (
            <div className="space-y-1.5">
              <p className={`text-[11px] font-medium ${rotateStatus.type === 'error' ? 'text-red-600 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
                {rotateStatus.text}
              </p>
              {rotateStatus.newUrl && (
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={rotateStatus.newUrl}
                    aria-label="New rotated share link"
                    className="input-field text-[11px] font-mono py-1 flex-1"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(rotateStatus.newUrl)
                      setCopied(true)
                      setTimeout(() => setCopied(false), 2000)
                    }}
                    className="btn-primary text-xs py-1 px-2.5 shrink-0"
                  >
                    Copy New Link
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex justify-end pt-2 border-t border-gray-100 dark:border-slate-800">
          <button type="button" onClick={onClose} className="btn-secondary text-xs">
            Close
          </button>
        </div>
      </div>
    </Modal>
  )
}
