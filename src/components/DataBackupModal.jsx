import { useState } from 'react'
import Modal from './Modal'
import { supabase } from '../lib/supabaseClient'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { downloadBackupFile } from '../utils/offlineStorage'
import { encryptBackupData, decryptBackupData, reconcileTransactions } from '../utils/backupRestoreEngine'
import pastExpenses from '../data/past_expenses.json'
import savedGrowwData from '../data/groww_holdings.json'
import defaultSips from '../data/default_sips.json'
import {
  Download,
  Upload,
  Database,
  Trash2,
  Lock,
  Key,
  RotateCcw,
} from 'lucide-react'

const SNAPSHOT_KEY = 'ft_pre_restore_snapshot'

export default function DataBackupModal({ isOpen, onClose }) {
  const { user } = useAuth()
  const { success: toastSuccess, error: toastError } = useToast()
  const [exporting, setExporting] = useState(false)
  const [importing, setImporting] = useState(false)
  const [undoing, setUndoing] = useState(false)
  const [passphrase, setPassphrase] = useState('')
  const [restorePassphrase, setRestorePassphrase] = useState('')
  const [restoreMode, setRestoreMode] = useState('merge') // 'merge' (default Option A) or 'replace'
  const [replaceConfirmText, setReplaceConfirmText] = useState('')
  const [hasUndoSnapshot, setHasUndoSnapshot] = useState(() => {
    try {
      return Boolean(localStorage.getItem(SNAPSHOT_KEY))
    } catch {
      return false
    }
  })
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)
  const [deleteInputText, setDeleteInputText] = useState('')
  const [purgingData, setPurgingData] = useState(false)

  if (!isOpen) return null

  const chunkArray = (arr, size = 50) => {
    const chunks = []
    for (let i = 0; i < arr.length; i += size) {
      chunks.push(arr.slice(i, i + size))
    }
    return chunks
  }

  const fetchAllCloudEntities = async (userId) => {
    const [catRes, pmRes, txRes, mfRes, debtRes, sipRes, goalRes, budRes] = await Promise.all([
      supabase.from('categories').select('*').eq('user_id', userId),
      supabase.from('payment_methods').select('*').eq('user_id', userId),
      supabase.from('transactions').select('*').eq('user_id', userId),
      supabase.from('mutual_funds').select('*').eq('user_id', userId),
      supabase.from('debts').select('*').eq('user_id', userId),
      supabase.from('sips').select('*').eq('user_id', userId),
      supabase.from('goals').select('*').eq('user_id', userId),
      supabase.from('budgets').select('*').eq('user_id', userId),
    ])

    return {
      categories: catRes.data || [],
      payment_methods: pmRes.data || [],
      transactions: txRes.data || [],
      mutual_funds: mfRes.data || [],
      debts: debtRes.data || [],
      sips: sipRes.data || [],
      goals: goalRes.data || [],
      budgets: budRes.data || [],
    }
  }

  const handlePurgeAllData = async () => {
    if (deleteInputText.trim().toUpperCase() !== 'DELETE') {
      toastError('Please type DELETE to confirm data erasure.')
      return
    }
    if (!user) {
      toastError('You must be signed in to manage cloud data.')
      return
    }
    setPurgingData(true)
    try {
      await Promise.all([
        supabase.from('transactions').delete().eq('user_id', user.id),
        supabase.from('mutual_funds').delete().eq('user_id', user.id),
        supabase.from('debts').delete().eq('user_id', user.id),
        supabase.from('sips').delete().eq('user_id', user.id),
        supabase.from('goals').delete().eq('user_id', user.id),
        supabase.from('budgets').delete().eq('user_id', user.id),
      ])
      toastSuccess('All personal financial records have been permanently wiped.')
      setShowDeleteConfirm(false)
      setDeleteInputText('')
      onClose()
      setTimeout(() => window.location.reload(), 1200)
    } catch (err) {
      toastError(err?.message || 'Failed to erase records.')
    } finally {
      setPurgingData(false)
    }
  }

  const handleExportAll = async () => {
    setExporting(true)
    try {
      let categories = []
      let paymentMethods = []
      let txns = []
      let mfs = savedGrowwData
      let debts = []
      let sips = defaultSips
      let goals = []
      let budgets = []

      if (user) {
        const snapshot = await fetchAllCloudEntities(user.id)
        categories = snapshot.categories
        paymentMethods = snapshot.payment_methods
        txns = snapshot.transactions
        if (snapshot.mutual_funds.length > 0) mfs = snapshot.mutual_funds
        debts = snapshot.debts
        if (snapshot.sips.length > 0) sips = snapshot.sips
        goals = snapshot.goals
        budgets = snapshot.budgets
      }

      const backupData = {
        version: '1.2',
        exportedAt: new Date().toISOString(),
        user_email: user?.email || 'local_user',
        stats: {
          categories_count: categories.length,
          payment_methods_count: paymentMethods.length,
          transactions_count: txns.length,
          past_expenses_count: pastExpenses.length,
          mutual_funds_count: mfs.length,
          sips_count: sips.length,
          debts_count: debts.length,
          goals_count: goals.length,
          budgets_count: budgets.length,
        },
        data: {
          categories,
          payment_methods: paymentMethods,
          transactions: txns,
          past_expenses: pastExpenses,
          mutual_funds: mfs,
          sips,
          debts,
          goals,
          budgets,
        },
      }

      const finalBackup = await encryptBackupData(backupData, passphrase)
      const filename = `FinanceTracker_Backup_${new Date().toISOString().slice(0, 10)}${passphrase ? '_encrypted' : ''}.json`
      downloadBackupFile(finalBackup, filename)
      toastSuccess(passphrase ? `Password-encrypted backup downloaded (${filename})!` : `Full database backup downloaded (${filename})!`)
      onClose()
    } catch {
      toastError('Export failed. Please try again.')
    } finally {
      setExporting(false)
    }
  }

  const applyTopologicalRestore = async (userId, payloadData, mode = 'merge') => {
    const stats = []

    if (mode === 'replace') {
      await Promise.all([
        supabase.from('transactions').delete().eq('user_id', userId),
        supabase.from('mutual_funds').delete().eq('user_id', userId),
        supabase.from('debts').delete().eq('user_id', userId),
        supabase.from('sips').delete().eq('user_id', userId),
        supabase.from('goals').delete().eq('user_id', userId),
        supabase.from('budgets').delete().eq('user_id', userId),
      ])
    }

    // Topological Step 1: Categories & Payment Methods
    if (Array.isArray(payloadData.categories) && payloadData.categories.length > 0) {
      const cats = payloadData.categories.map(({ created_at, ...c }) => ({ ...c, user_id: userId }))
      for (const chunk of chunkArray(cats)) {
        const { error } = await supabase.from('categories').upsert(chunk, { onConflict: 'id' })
        if (error) console.warn('Category batch error:', error)
      }
      stats.push(`${cats.length} categories`)
    }

    if (Array.isArray(payloadData.payment_methods) && payloadData.payment_methods.length > 0) {
      const pms = payloadData.payment_methods.map(({ created_at, ...p }) => ({ ...p, user_id: userId }))
      for (const chunk of chunkArray(pms)) {
        const { error } = await supabase.from('payment_methods').upsert(chunk, { onConflict: 'id' })
        if (error) console.warn('Payment method batch error:', error)
      }
      stats.push(`${pms.length} payment methods`)
    }

    // Topological Step 2: Transactions (with Option A deduplication in merge mode)
    if (Array.isArray(payloadData.transactions) && payloadData.transactions.length > 0) {
      let txns = payloadData.transactions.map(({ created_at, ...t }) => ({ ...t, user_id: userId }))

      if (mode === 'merge') {
        const { data: existingTxns } = await supabase
          .from('transactions')
          .select('date, amount, note, type')
          .eq('user_id', userId)
        const { toInsert, skippedDuplicates } = reconcileTransactions(existingTxns || [], txns)
        txns = toInsert
        if (skippedDuplicates > 0) {
          stats.push(`${skippedDuplicates} duplicate txns skipped`)
        }
      }

      for (const chunk of chunkArray(txns)) {
        const { error } = await supabase.from('transactions').upsert(chunk, { onConflict: 'id' })
        if (error) console.warn('Transaction batch error:', error)
      }
      stats.push(`${txns.length} transactions`)
    }

    // Topological Step 3: Mutual Funds
    if (Array.isArray(payloadData.mutual_funds) && payloadData.mutual_funds.length > 0) {
      const mfs = payloadData.mutual_funds.map(({ created_at, ...m }) => ({ ...m, user_id: userId }))
      for (const chunk of chunkArray(mfs)) {
        const { error } = await supabase.from('mutual_funds').upsert(chunk, { onConflict: 'id' })
        if (error) console.warn('Mutual fund batch error:', error)
      }
      stats.push(`${mfs.length} funds`)
    }

    // Topological Step 4: SIPs (strictly excludes fund_id column guardrail)
    if (Array.isArray(payloadData.sips) && payloadData.sips.length > 0) {
      const sips = payloadData.sips.map(({ created_at, fund_id, ...s }) => ({ ...s, user_id: userId }))
      for (const chunk of chunkArray(sips)) {
        const { error } = await supabase.from('sips').upsert(chunk, { onConflict: 'id' })
        if (error) console.warn('SIP batch error:', error)
      }
      stats.push(`${sips.length} SIPs`)
    }

    // Topological Step 5: Debts
    if (Array.isArray(payloadData.debts) && payloadData.debts.length > 0) {
      const debts = payloadData.debts.map(({ created_at, ...d }) => ({ ...d, user_id: userId }))
      for (const chunk of chunkArray(debts)) {
        const { error } = await supabase.from('debts').upsert(chunk, { onConflict: 'id' })
        if (error) console.warn('Debt batch error:', error)
      }
      stats.push(`${debts.length} debts`)
    }

    // Topological Step 6: Goals (strictly excludes notes/description column guardrail)
    if (Array.isArray(payloadData.goals) && payloadData.goals.length > 0) {
      const goals = payloadData.goals.map(({ created_at, notes, description, ...g }) => ({ ...g, user_id: userId }))
      for (const chunk of chunkArray(goals)) {
        const { error } = await supabase.from('goals').upsert(chunk, { onConflict: 'id' })
        if (error) console.warn('Goal batch error:', error)
      }
      stats.push(`${goals.length} goals`)
    }

    // Topological Step 7: Budgets
    if (Array.isArray(payloadData.budgets) && payloadData.budgets.length > 0) {
      const budgets = payloadData.budgets.map(({ created_at, ...b }) => ({ ...b, user_id: userId }))
      for (const chunk of chunkArray(budgets)) {
        const { error } = await supabase.from('budgets').upsert(chunk, { onConflict: 'id' })
        if (error) console.warn('Budget batch error:', error)
      }
      stats.push(`${budgets.length} budgets`)
    }

    return stats
  }

  const handleImportBackup = (e) => {
    const file = e.target.files?.[0]
    if (!file) return

    if (restoreMode === 'replace' && replaceConfirmText.trim().toUpperCase() !== 'CONFIRM') {
      toastError('Please type CONFIRM to unlock Clean Replace mode.')
      e.target.value = ''
      return
    }

    const MAX_BACKUP_SIZE = 15 * 1024 * 1024 // 15MB
    if (file.size <= 0 || file.size > MAX_BACKUP_SIZE) {
      toastError('Backup file must be between 1 byte and 15 MB.')
      return
    }

    if (!file.name.toLowerCase().endsWith('.json')) {
      toastError('Please select a valid JSON backup file (.json).')
      return
    }

    setImporting(true)
    const reader = new FileReader()
    reader.onload = async (evt) => {
      try {
        const text = evt.target?.result
        if (!text || typeof text !== 'string') throw new Error('File content is empty.')
        const rawJson = JSON.parse(text)
        const decrypted = await decryptBackupData(rawJson, restorePassphrase)
        const payloadData = decrypted.data || decrypted
        if (!payloadData || typeof payloadData !== 'object') {
          throw new Error('Invalid backup file format: missing data collection.')
        }

        if (user) {
          // Capture Pre-Restore Snapshot in localStorage for instant undo safety
          const preSnapshot = await fetchAllCloudEntities(user.id)
          try {
            localStorage.setItem(
              SNAPSHOT_KEY,
              JSON.stringify({ savedAt: new Date().toISOString(), data: preSnapshot })
            )
            setHasUndoSnapshot(true)
          } catch {}

          const stats = await applyTopologicalRestore(user.id, payloadData, restoreMode)
          const summary = stats.length > 0 ? stats.join(', ') : 'all records'
          toastSuccess(`Successfully restored ${summary}!`)
          window.dispatchEvent(new CustomEvent('transaction-updated'))
          window.dispatchEvent(new CustomEvent('mutual-funds-updated'))
        } else {
          toastSuccess('Offline backup file validated successfully.')
        }

        setReplaceConfirmText('')
        onClose()
      } catch (err) {
        toastError(err?.message || 'Failed to parse backup JSON file.')
      } finally {
        setImporting(false)
      }
    }
    reader.readAsText(file)
  }

  const handleUndoLastRestore = async () => {
    if (!user) return
    setUndoing(true)
    try {
      const raw = localStorage.getItem(SNAPSHOT_KEY)
      if (!raw) throw new Error('No pre-restore snapshot found.')
      const parsed = JSON.parse(raw)
      if (!parsed?.data) throw new Error('Invalid snapshot structure.')

      await applyTopologicalRestore(user.id, parsed.data, 'replace')
      localStorage.removeItem(SNAPSHOT_KEY)
      setHasUndoSnapshot(false)
      window.dispatchEvent(new CustomEvent('transaction-updated'))
      window.dispatchEvent(new CustomEvent('mutual-funds-updated'))
      toastSuccess('Reverted to pre-restore snapshot successfully!')
    } catch (err) {
      toastError(err?.message || 'Failed to undo restore.')
    } finally {
      setUndoing(false)
    }
  }

  const isReplaceLocked = restoreMode === 'replace' && replaceConfirmText.trim().toUpperCase() !== 'CONFIRM'

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Data Backup & Disaster Recovery">
      <div className="space-y-5 text-xs">
        <div className="p-3.5 bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800/70 rounded-xl text-indigo-900 dark:text-indigo-200 flex items-start gap-2.5">
          <Database className="h-5 w-5 text-indigo-600 dark:text-indigo-400 flex-shrink-0 mt-0.5" />
          <div>
            <strong className="block font-semibold mb-0.5">100% Data Safety &amp; Portability</strong>
            Export an optional AES-GCM encrypted snapshot across all 8 database entities (Categories, Payment Methods, Transactions, Mutual Funds, SIPs, Debts, Goals, and Budgets).
          </div>
        </div>

        {/* Action Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* Download Backup */}
          <div className="p-4 rounded-xl border border-gray-200 dark:border-slate-800 bg-gray-50 dark:bg-slate-900/60 flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-2 mb-2 font-bold text-gray-900 dark:text-white">
                <Download className="h-4 w-4 text-emerald-600 dark:text-emerald-400" /> Export Full Backup
              </div>
              <p className="text-gray-500 dark:text-slate-400 mb-3 text-[11px]">Save a complete encrypted or plain snapshot to your computer.</p>

              <div className="mb-3">
                <label className="block text-[11px] font-medium text-gray-700 dark:text-slate-300 mb-1 flex items-center gap-1">
                  <Lock className="w-3 h-3 text-slate-500" /> Optional Encryption Passphrase
                </label>
                <input
                  type="password"
                  value={passphrase}
                  onChange={(e) => setPassphrase(e.target.value)}
                  placeholder="Leave blank for plain JSON"
                  className="input-field text-xs py-1 px-2.5 w-full bg-white dark:bg-slate-800"
                />
              </div>
            </div>
            <button
              onClick={handleExportAll}
              disabled={exporting}
              className="btn btn-primary text-xs w-full flex items-center justify-center gap-1.5"
            >
              <Download className="h-3.5 w-3.5" />
              {exporting ? 'Generating...' : (passphrase ? 'Download Encrypted JSON' : 'Download JSON')}
            </button>
          </div>

          {/* Restore Backup */}
          <div className="p-4 rounded-xl border border-gray-200 dark:border-slate-800 bg-gray-50 dark:bg-slate-900/60 flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-2 mb-2 font-bold text-gray-900 dark:text-white">
                <Upload className="h-4 w-4 text-indigo-600 dark:text-indigo-400" /> Restore from JSON
              </div>
              <p className="text-gray-500 dark:text-slate-400 mb-2 text-[11px]">Topological batched restore with pre-restore rollback protection.</p>

              <div className="mb-2">
                <label className="block text-[11px] font-medium text-gray-700 dark:text-slate-300 mb-1 flex items-center gap-1">
                  <Key className="w-3 h-3 text-slate-500" /> Decryption Passphrase (if encrypted)
                </label>
                <input
                  type="password"
                  value={restorePassphrase}
                  onChange={(e) => setRestorePassphrase(e.target.value)}
                  placeholder="Passphrase used during export"
                  className="input-field text-xs py-1 px-2.5 w-full bg-white dark:bg-slate-800"
                />
              </div>

              <div className="mb-3">
                <label className="block text-[11px] font-medium text-gray-700 dark:text-slate-300 mb-1">
                  Restore Mode (Option A)
                </label>
                <div className="flex items-center gap-3 text-[11px]">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="restoreMode"
                      value="merge"
                      checked={restoreMode === 'merge'}
                      onChange={() => {
                        setRestoreMode('merge')
                        setReplaceConfirmText('')
                      }}
                      className="text-indigo-600 focus:ring-indigo-500 h-3.5 w-3.5"
                    />
                    <span className="font-semibold text-gray-800 dark:text-slate-200">Safe Merge</span>
                    <span className="text-gray-400 text-[10px]">(Deduplicate)</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="restoreMode"
                      value="replace"
                      checked={restoreMode === 'replace'}
                      onChange={() => setRestoreMode('replace')}
                      className="text-rose-600 focus:ring-rose-500 h-3.5 w-3.5"
                    />
                    <span className="font-semibold text-rose-600">Clean Replace</span>
                  </label>
                </div>
                {restoreMode === 'replace' && (
                  <div className="mt-2 space-y-1.5">
                    <p className="text-[10px] text-rose-600 dark:text-rose-400 font-medium">
                      Clean Replace erases existing cloud records before importing. Type <strong>CONFIRM</strong> below to proceed:
                    </p>
                    <input
                      type="text"
                      value={replaceConfirmText}
                      onChange={(e) => setReplaceConfirmText(e.target.value)}
                      placeholder="Type CONFIRM"
                      className="input-field text-xs py-1 px-2.5 w-full uppercase font-mono bg-white dark:bg-slate-800"
                    />
                  </div>
                )}
              </div>
            </div>

            <div className="space-y-2">
              <label
                className={`btn btn-secondary text-xs w-full flex items-center justify-center gap-1.5 ${
                  isReplaceLocked || importing ? 'opacity-50 pointer-events-none' : 'cursor-pointer'
                }`}
              >
                <Upload className="h-3.5 w-3.5" />
                <span>{importing ? 'Restoring...' : 'Select Backup File'}</span>
                <input
                  type="file"
                  accept=".json"
                  disabled={isReplaceLocked || importing}
                  onChange={handleImportBackup}
                  className="hidden"
                />
              </label>

              {hasUndoSnapshot && user && (
                <button
                  type="button"
                  onClick={handleUndoLastRestore}
                  disabled={undoing}
                  className="w-full py-1.5 px-2.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 text-[11px] font-semibold flex items-center justify-center gap-1.5 hover:bg-amber-100 dark:hover:bg-amber-900/40 transition-colors"
                >
                  <RotateCcw className="h-3 w-3" />
                  {undoing ? 'Reverting...' : 'Undo Last Restore (Pre-Restore Snapshot)'}
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Data Retention & Privacy (Delete My Data) */}
        <div className="p-4 rounded-xl border border-rose-200 bg-rose-50/50 dark:bg-rose-950/20 dark:border-rose-900/40 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 font-bold text-rose-700 dark:text-rose-400">
                <Trash2 className="h-4 w-4" /> Data Retention &amp; Account Data Wipe
              </div>
              <p className="text-gray-500 dark:text-slate-400 text-[11px] mt-1">
                Permanently purge all your transactions, mutual funds, SIPs, debts, goals, and budgets from the cloud.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowDeleteConfirm(!showDeleteConfirm)}
              className="btn btn-xs bg-rose-600 hover:bg-rose-700 text-white rounded-lg px-2.5 py-1 whitespace-nowrap font-bold"
            >
              {showDeleteConfirm ? 'Cancel' : 'Delete All Data'}
            </button>
          </div>

          {showDeleteConfirm && (
            <div className="pt-3 border-t border-rose-200 dark:border-rose-900/60 space-y-2">
              <p className="text-[11px] font-semibold text-rose-800 dark:text-rose-300">
                ⚠️ This action is irreversible. Type <span className="font-mono font-black text-rose-900 dark:text-rose-200">DELETE</span> below to confirm permanent wipeout:
              </p>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={deleteInputText}
                  onChange={(e) => setDeleteInputText(e.target.value)}
                  placeholder="Type DELETE"
                  className="input-field text-xs py-1.5 px-3 max-w-xs uppercase font-mono bg-white dark:bg-slate-800"
                />
                <button
                  type="button"
                  onClick={handlePurgeAllData}
                  disabled={deleteInputText.trim().toUpperCase() !== 'DELETE' || purgingData}
                  className="btn btn-xs bg-rose-700 hover:bg-rose-800 disabled:opacity-50 text-white rounded-lg px-3 py-1.5 font-bold whitespace-nowrap"
                >
                  {purgingData ? 'Purging...' : 'Confirm Wipeout'}
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="flex justify-end pt-2">
          <button onClick={onClose} className="btn btn-secondary text-xs">Close</button>
        </div>
      </div>
    </Modal>
  )
}
