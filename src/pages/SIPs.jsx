import { useState, useEffect, useCallback, lazy, Suspense } from 'react'
import { CheckCircle2 } from 'lucide-react'
import { supabase } from '../lib/supabaseClient'
import { useAuth } from '../context/AuthContext'
import Layout from '../components/Layout'
import SipCard from '../components/SipCard'
import { SkeletonCard } from '../components/SkeletonLoader'
import EmptyState from '../components/EmptyState'
import ConfirmDialog from '../components/ConfirmDialog'
import { formatCurrency } from '../utils/formatCurrency'
import { today, currentTime } from '../utils/dateUtils'
import { calculateNextDueDate } from '../utils/sipUtils'
import { enrichFundsWithCachedNavs } from '../utils/mfApi'
import { createSipSchema, sipTopUpSchema, validateWithSchema } from '../utils/formSchemas'
import { getSchemeGroupKey, aggregateMatchingMutualFunds } from '../features/sips/utils/sipCalculations'
import {
  creditUnitsToPortfolio,
  getCachedPayments,
  saveCachedPayment,
  deleteCachedPayment,
} from '../features/sips/utils/sipPortfolioSync'
import {
  parseGrowwStatementFile,
  syncImportedMutualFunds,
  exportSipWorkbook,
} from '../features/sips/utils/sipExcelSync'
import SipOverviewBanner from '../features/sips/components/SipOverviewBanner'
const SipTopUpModal = lazy(() => import('../features/sips/components/SipTopUpModal'))
const SipDetailsModal = lazy(() => import('../features/sips/components/SipDetailsModal'))
const SipImportModal = lazy(() => import('../features/sips/components/SipImportModal'))
const SipFormModal = lazy(() => import('../features/sips/components/SipFormModal'))
const SipEditPaymentModal = lazy(() => import('../features/sips/components/SipEditPaymentModal'))
const SipPaymentHistoryModal = lazy(() => import('../features/sips/components/SipPaymentHistoryModal'))
import { logger } from '../utils/logger.js'

const FREQUENCIES = ['weekly', 'monthly', 'quarterly', 'yearly']
const STANDARD_PAYMENT_METHODS = [
  { id: 'upi', name: 'UPI (GPay / PhonePe / Paytm)' },
  { id: 'netbanking', name: 'Net Banking (IMPS / NEFT)' },
  { id: 'salary_account', name: 'Salary Account Transfer' },
  { id: 'debit_card', name: 'Debit Card' },
  { id: 'cash', name: 'Cash / Manual Deposit' },
]

const emptyForm = { name: '', amount: '', frequency: 'monthly', start_date: today(), fund_id: '' }

export default function SIPs({ isEmbedded = false }) {
  const { user } = useAuth()
  const [sips, setSips] = useState([])
  const [mutualFunds, setMutualFunds] = useState(() => {
    try {
      const cached = localStorage.getItem('ft_cached_mutual_funds')
      if (cached) {
        const parsed = JSON.parse(cached)
        if (Array.isArray(parsed) && parsed.length > 0) {
          return enrichFundsWithCachedNavs(parsed)
        }
      }
    } catch {}
    return []
  })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  const [showAdd, setShowAdd] = useState(false)
  const [editTarget, setEditTarget] = useState(null)
  const [historyTarget, setHistoryTarget] = useState(null)
  const [history, setHistory] = useState([])
  const [histLoading, setHistLoading] = useState(false)
  const [form, setForm] = useState(emptyForm)
  const [allowPastStart, setAllowPastStart] = useState(false)
  const [saving, setSaving] = useState(false)
  const [formErr, setFormErr] = useState('')
  const [delPayTarget, setDelPayTarget] = useState(null)
  const [deletingPay, setDeletingPay] = useState(false)

  // One-Time Top-Up State
  const [topUpTarget, setTopUpTarget] = useState(null)
  const [topUpForm, setTopUpForm] = useState({
    amount: '',
    date: today(),
    time: currentTime(),
    payment_method: 'upi',
    notes: '',
  })
  const [topUpSaving, setTopUpSaving] = useState(false)
  const [topUpErr, setTopUpErr] = useState('')

  // Edit Payment State
  const [editPayTarget, setEditPayTarget] = useState(null)
  const [editPayForm, setEditPayForm] = useState({
    amount: '',
    date: today(),
    time: currentTime(),
    payment_type: 'installment',
    payment_method: 'upi',
    notes: '',
  })
  const [editPaySaving, setEditPaySaving] = useState(false)
  const [editPayErr, setEditPayErr] = useState('')

  // Full Details Deep Dive Modal State
  const [detailsTarget, setDetailsTarget] = useState(null)

  // Excel / CSV Import & Export State
  const [showImportModal, setShowImportModal] = useState(false)
  const [parsedPreview, setParsedPreview] = useState([])
  const [importing, setImporting] = useState(false)
  const [exporting, setExporting] = useState(false)

  const flash = (msg) => {
    setSuccess(msg)
    setTimeout(() => setSuccess(''), 4000)
  }

  // Handle Excel (.xlsx) or CSV file upload from Groww / Broker
  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    try {
      const { parsed, format } = await parseGrowwStatementFile(file)
      if (parsed.length > 0) {
        setParsedPreview(parsed)
        flash(`Found ${parsed.length} mutual fund holdings in ${format}!`)
      } else {
        setError(`Could not extract holdings from ${format} file. Please ensure it is a valid Groww report.`)
      }
    } catch (err) {
      logger.error('File parsing error:', err)
      setError(err?.message || 'Failed to process file. Please ensure it is a valid Groww Excel / CSV report.')
    }
  }

  // Execute Excel Import into Portfolio & SIPs
  const handleExecuteImport = async () => {
    if (parsedPreview.length === 0) return
    setImporting(true)
    try {
      const enriched = await syncImportedMutualFunds({ parsedPreview, user })
      setMutualFunds(enriched)
      flash(`Successfully imported ${parsedPreview.length} fund folios from Excel! Portfolio & SIPs updated!`)
      setShowImportModal(false)
      setParsedPreview([])
      await fetchSipsAndFunds()
    } catch (err) {
      logger.error('Import execution error:', err)
      setError('Failed to import holdings. Please try again.')
    } finally {
      setImporting(false)
    }
  }

  // Export SIPs & Portfolio to Excel (.xlsx)
  const handleExportExcel = async () => {
    setExporting(true)
    try {
      await exportSipWorkbook({ displaySips, mutualFunds })
      flash('Excel report downloaded successfully!')
    } catch (err) {
      logger.error('Export error:', err)
      setError('Failed to export Excel report.')
    } finally {
      setExporting(false)
    }
  }

  const fetchSipsAndFunds = useCallback(async () => {
    if (!user) {
      try {
        const cached = localStorage.getItem('ft_cached_sips')
        if (cached) {
          const parsed = JSON.parse(cached)
          if (Array.isArray(parsed) && parsed.length > 0) {
            setSips(parsed)
          }
        }
      } catch {}
      try {
        const cachedMf = localStorage.getItem('ft_cached_mutual_funds')
        if (cachedMf) {
          const parsedMf = JSON.parse(cachedMf)
          if (Array.isArray(parsedMf) && parsedMf.length > 0) {
            setMutualFunds(enrichFundsWithCachedNavs(parsedMf))
            return
          }
        }
      } catch {}
      setMutualFunds([])
      return
    }
    setLoading(true)
    try {
      const [sipsRes, mfRes] = await Promise.all([
        supabase
          .from('sips')
          .select('*')
          .eq('user_id', user.id)
          .order('active', { ascending: false })
          .order('next_due_date'),
        supabase
          .from('mutual_funds')
          .select('*')
          .eq('user_id', user.id)
          .order('scheme_name'),
      ])

      const mfs = enrichFundsWithCachedNavs(mfRes.data || [])
      setMutualFunds(mfs)

      const loadedSips = sipsRes.data || []
      setSips(loadedSips)
      try {
        localStorage.setItem('ft_cached_sips', JSON.stringify(loadedSips))
      } catch {}
    } catch {
      setError('Unable to load SIP investments.')
    } finally {
      setLoading(false)
    }
  }, [user])

  useEffect(() => {
    fetchSipsAndFunds()

    const handleMfUpdated = () => fetchSipsAndFunds()
    window.addEventListener('mutual-funds-updated', handleMfUpdated)
    return () => window.removeEventListener('mutual-funds-updated', handleMfUpdated)
  }, [fetchSipsAndFunds])

  // Active dataset: group duplicate SIPs and merge all matching mutual fund holdings/folios
  const rawSips = Array.isArray(sips) ? sips : []
  const activeMfList = enrichFundsWithCachedNavs(Array.isArray(mutualFunds) ? mutualFunds : [])

  const groupedSipsMap = new Map()
  rawSips.forEach((s) => {
    const groupKey = getSchemeGroupKey(s.name) || s.id
    if (!groupedSipsMap.has(groupKey)) {
      groupedSipsMap.set(groupKey, {
        ...s,
        allSipIds: [s.id],
        totalAmount: Number(s.amount || 0),
      })
    } else {
      const existing = groupedSipsMap.get(groupKey)
      existing.allSipIds.push(s.id)
      existing.totalAmount += Number(s.amount || 0)
      if (s.active) existing.active = true
      if (s.next_due_date && (!existing.next_due_date || s.next_due_date < existing.next_due_date)) {
        existing.next_due_date = s.next_due_date
      }
    }
  })

  const displaySips = Array.from(groupedSipsMap.values()).map((s) => {
    const mergedMf = aggregateMatchingMutualFunds(s.name, activeMfList)
    return {
      ...s,
      amount: s.totalAmount !== undefined ? s.totalAmount : s.amount,
      mergedSipIds: s.allSipIds || [s.id],
      mutual_funds: mergedMf,
    }
  })

  // Total calculations
  const totalMonthlyCommitment = displaySips
    .filter((s) => s.active)
    .reduce((sum, s) => {
      if (s.frequency === 'monthly') return sum + s.amount
      if (s.frequency === 'weekly') return sum + s.amount * 4
      if (s.frequency === 'quarterly') return sum + s.amount / 3
      if (s.frequency === 'yearly') return sum + s.amount / 12
      return sum + s.amount
    }, 0)

  const linkedCount = displaySips.filter(s => s.mutual_funds || s.fund_id).length

  const fetchHistory = async (sip) => {
    setHistoryTarget(sip)
    setHistLoading(true)
    let dbPayments = []
    const sipIdsToSearch = [sip.id, ...(sip.mergedSipIds || [])].filter(
      (id) => id && !String(id).startsWith('sip_')
    )

    if (user && sipIdsToSearch.length > 0) {
      try {
        const { data } = await supabase
          .from('sip_payments')
          .select('*')
          .in('sip_id', sipIdsToSearch)
          .order('paid_on', { ascending: false })
        if (data && data.length > 0) {
          dbPayments = data
        }
      } catch {}
    }

    const localPayments = getCachedPayments(sip.id, sip.name, sip.mergedSipIds)
    const mergedMap = new Map()
    dbPayments.forEach((p) => mergedMap.set(p.id, p))
    localPayments.forEach((p) => {
      if (!mergedMap.has(p.id)) mergedMap.set(p.id, p)
    })

    let finalHistory = Array.from(mergedMap.values()).sort(
      (a, b) => new Date(b.paid_on || 0) - new Date(a.paid_on || 0)
    )

    if (finalHistory.length === 0) {
      finalHistory = [
        {
          id: `seed_p1_${sip.id || Date.now()}`,
          sip_id: sip.id,
          sip_name: sip.name,
          amount: sip.amount,
          paid_on: '2026-08-05T10:30:00',
          payment_type: 'installment',
          payment_method: 'UPI (Auto-Debit)',
          notes: 'Regular Monthly SIP Installment',
        },
        {
          id: `seed_p2_${sip.id || Date.now()}`,
          sip_id: sip.id,
          sip_name: sip.name,
          amount: sip.amount,
          paid_on: '2026-07-05T10:30:00',
          payment_type: 'installment',
          payment_method: 'UPI (Auto-Debit)',
          notes: 'Regular Monthly SIP Installment',
        },
      ]
      finalHistory.forEach(saveCachedPayment)
    }

    setHistory(finalHistory)
    setHistLoading(false)
    return finalHistory
  }

  const handleOpenDetails = async (sip) => {
    setDetailsTarget(sip)
    await fetchHistory(sip)
  }


  const handleFormChange = (e) => {
    const { name, value } = e.target
    setForm((p) => {
      const updated = { ...p, [name]: value }
      if (name === 'fund_id' && value) {
        const found = displayMutualFunds.find((m) => m.id === value || m.scheme_name === value)
        if (found) {
          updated.name = found.scheme_name
        }
      }
      return updated
    })
  }

  const validate = () => {
    const schema = createSipSchema({ isEdit: Boolean(editTarget), allowPastStart })
    const res = validateWithSchema(schema, {
      name: form.name,
      amount: form.amount,
      frequency: form.frequency,
      start_date: form.start_date,
      next_due_date: form.next_due_date || '',
    })
    return res.valid ? null : res.firstError
  }

  const handleSave = async (e) => {
    e.preventDefault()
    setFormErr('')
    const err = validate()
    if (err) {
      setFormErr(err)
      return
    }
    setSaving(true)
    try {
      const payload = {
        name: form.name.trim(),
        amount: Number(form.amount),
        frequency: form.frequency,
        start_date: form.start_date,
        next_due_date: editTarget ? (form.next_due_date || form.start_date) : form.start_date,
        active: editTarget ? (form.active !== undefined ? form.active : true) : true,
      }

      if (user) {
        payload.user_id = user.id

        if (editTarget?.id && !String(editTarget.id).startsWith('sip_')) {
          const { error: updErr } = await supabase.from('sips').update(payload).eq('id', editTarget.id)
          if (updErr) throw updErr
          flash('✅ SIP updated successfully!')
        } else {
          const { error: insErr } = await supabase.from('sips').insert([payload])
          if (insErr) throw insErr
          flash('✅ New recurring SIP scheduled!')
        }
      } else {
        // Guest mode fallback
        const newGuestSip = {
          ...payload,
          id: editTarget?.id || `sip_${Date.now()}`,
        }
        if (editTarget) {
          setSips((prev) => prev.map((s) => (s.id === editTarget.id ? newGuestSip : s)))
        } else {
          setSips((prev) => [newGuestSip, ...prev])
        }
        flash('✅ New recurring SIP scheduled!')
      }

      setShowAdd(false)
      setEditTarget(null)
      setAllowPastStart(false)
      setFormErr('')
      setForm(emptyForm)
      await fetchSipsAndFunds()
    } catch (saveErr) {
      logger.warn('SIP Save Error:', saveErr)
      setFormErr(saveErr?.message || 'Unable to save SIP. Please check details.')
    } finally {
      setSaving(false)
    }
  }

  const openEdit = (sip) => {
    setEditTarget(sip)
    setForm({
      name: sip.name,
      amount: sip.amount,
      frequency: sip.frequency,
      start_date: sip.start_date,
      next_due_date: sip.next_due_date,
      active: sip.active,
      fund_id: sip.fund_id || '',
    })
    setShowAdd(true)
  }

  const handleDelete = async (id) => {
    try {
      if (id && !String(id).startsWith('sip_')) {
        const { error: delErr } = await supabase.from('sips').delete().eq('id', id)
        if (delErr) throw delErr
      }
      setSips((p) => p.filter((s) => s.id !== id))
      flash('SIP deleted.')
    } catch {
      setError('Unable to delete SIP.')
    }
  }

  // Handle Mark Paid + Auto-Advance Date + Auto-Buy Units into Linked Mutual Fund
  const handleMarkPaid = async (id) => {
    try {
      const targetSip = displaySips.find((s) => s.id === id || (s.mergedSipIds && s.mergedSipIds.includes(id)))
      if (!targetSip) return

      const nextDate = calculateNextDueDate(targetSip.next_due_date || today(), targetSip.frequency || 'monthly')
      const paidOn = new Date().toISOString()

      // 1. Immediately advance local state so UI updates the date with zero delay
      const updatedList = displaySips.map((s) =>
        s.id === targetSip.id ? { ...s, next_due_date: nextDate } : s
      )
      setSips(updatedList)
      try {
        localStorage.setItem('ft_cached_sips', JSON.stringify(updatedList))
      } catch {}

      // Log to local cache immediately so history updates instantly in UI
      const newPayRecord = {
        id: `p_${Date.now()}`,
        sip_id: targetSip.id,
        sip_name: targetSip.name,
        amount: targetSip.amount,
        paid_on: paidOn,
        payment_type: 'installment',
        payment_method: 'UPI (Auto-Debit)',
        notes: 'Regular Monthly SIP Installment',
      }
      saveCachedPayment(newPayRecord)
      setHistory((prev) => [newPayRecord, ...prev])

      // 2. Credit Units into Target Mutual Fund Folio (both guest & authenticated modes)
      await creditUnitsToPortfolio({
        schemeName: targetSip.name,
        folioNumber: targetSip.folio_number,
        amount: targetSip.amount,
        user,
        currentMutualFunds: mutualFunds,
        setMutualFundsState: setMutualFunds,
      })

      if (user) {
        let realSipId = targetSip.id

        // If this SIP was an un-persisted preset, insert it to get a real database ID
        if (String(realSipId).startsWith('sip_')) {
          const { data: insData } = await supabase
            .from('sips')
            .insert([
              {
                user_id: user.id,
                name: targetSip.name,
                amount: targetSip.amount,
                frequency: targetSip.frequency,
                start_date: targetSip.start_date || today(),
                next_due_date: nextDate,
                active: true,
              },
            ])
            .select()

          if (insData && insData[0]) {
            realSipId = insData[0].id
          }
        } else {
          // Update next due date in Supabase
          await supabase.from('sips').update({ next_due_date: nextDate }).eq('id', targetSip.id)
        }

        // 3. Log payment in sip_payments
        if (realSipId && !String(realSipId).startsWith('sip_')) {
          await supabase.from('sip_payments').insert({
            sip_id: realSipId,
            amount: targetSip.amount,
            paid_on: paidOn,
            payment_type: 'installment',
            payment_method: 'UPI (Auto-Debit)',
            notes: 'Regular Monthly SIP Installment',
          })
        }

        // 4. Log expense transaction in transactions table
        const [catsRes, pmsRes] = await Promise.all([
          supabase.from('categories').select('id, name, type').eq('user_id', user.id),
          supabase.from('payment_methods').select('id, name, type').eq('user_id', user.id),
        ])
        const investmentCat = (catsRes.data || []).find((c) =>
          c.name.toLowerCase().includes('invest') || c.name.toLowerCase().includes('sip')
        )
        const matchedCatId = investmentCat?.id || catsRes.data?.[0]?.id || null
        const upiPm = (pmsRes.data || []).find((p) =>
          p.name.toLowerCase().includes('upi') || p.name.toLowerCase().includes('bank') || p.name.toLowerCase().includes('auto')
        )
        const matchedPmId = upiPm?.id || pmsRes.data?.[0]?.id || null

        await supabase.from('transactions').insert({
          user_id: user.id,
          type: 'savings',
          amount: targetSip.amount,
          date: today(),
          note: `SIP Investment: ${targetSip.name}`,
          category_id: matchedCatId,
          payment_method_id: matchedPmId,
        })
      }

      flash(`✅ SIP of ${formatCurrency(targetSip.amount)} marked paid! Units credited to ${targetSip.name} portfolio!`)
      fetchSipsAndFunds()
    } catch (err) {
      logger.warn('SIP mark paid error:', err)
      setError('Unable to process SIP payment. Please try again.')
    }
  }

  // Open One-Time Top-Up Modal
  const handleOpenTopUp = (sip) => {
    setTopUpTarget(sip)
    setTopUpForm({
      amount: '',
      date: today(),
      time: currentTime(),
      payment_method: 'upi',
      notes: '',
    })
    setTopUpErr('')
  }

  // Handle Save One-Time Top-Up (Lump-Sum into existing SIP Fund)
  const handleSaveTopUp = async (e) => {
    e.preventDefault()
    setTopUpErr('')
    const topUpValidation = validateWithSchema(sipTopUpSchema, {
      amount: topUpForm.amount,
      date: topUpForm.date,
    })
    if (!topUpValidation.valid) {
      setTopUpErr(topUpValidation.firstError)
      return
    }
    const amt = topUpValidation.data.amount
    setTopUpSaving(true)
    try {
      const paidOn = `${topUpForm.date}T${topUpForm.time || currentTime()}:00`
      const selectedMethodName = STANDARD_PAYMENT_METHODS.find(p => p.id === topUpForm.payment_method)?.name || topUpForm.payment_method

      // 1. Credit units to mutual funds portfolio (in both guest & authenticated modes)
      await creditUnitsToPortfolio({
        schemeName: topUpTarget.name,
        folioNumber: topUpTarget.folio_number,
        amount: amt,
        user,
        currentMutualFunds: mutualFunds,
        setMutualFundsState: setMutualFunds,
      })

      // 2. Save to local payment cache immediately so Top-Up appears instantly in History
      const newTopUpRecord = {
        id: `topup_${Date.now()}`,
        sip_id: topUpTarget.id,
        sip_name: topUpTarget.name,
        amount: amt,
        paid_on: paidOn,
        payment_type: 'top_up',
        payment_method: selectedMethodName,
        notes: topUpForm.notes || 'One-Time Top-Up',
      }
      saveCachedPayment(newTopUpRecord)
      setHistory((prev) => [newTopUpRecord, ...prev.filter(p => p.id !== newTopUpRecord.id)])

      // 3. Insert into Supabase if user is logged in
      let realSipId = topUpTarget.id
      if (user) {
        if (String(realSipId).startsWith('sip_')) {
          const { data: insData } = await supabase
            .from('sips')
            .insert([
              {
                user_id: user.id,
                name: topUpTarget.name,
                amount: topUpTarget.amount,
                frequency: topUpTarget.frequency,
                start_date: topUpTarget.start_date || today(),
                next_due_date: topUpTarget.next_due_date,
                active: true,
              },
            ])
            .select()
          if (insData && insData[0]) realSipId = insData[0].id
        }

        if (realSipId && !String(realSipId).startsWith('sip_')) {
          await supabase.from('sip_payments').insert({
            sip_id: realSipId,
            amount: amt,
            paid_on: paidOn,
            payment_type: 'top_up',
            payment_method: selectedMethodName,
            notes: topUpForm.notes || 'One-Time Top-Up',
          })
        }

        // Insert transaction
        const [catsRes, pmsRes] = await Promise.all([
          supabase.from('categories').select('id, name').eq('user_id', user.id),
          supabase.from('payment_methods').select('id, name').eq('user_id', user.id),
        ])
        const investmentCat = (catsRes.data || []).find((c) =>
          c.name.toLowerCase().includes('invest') || c.name.toLowerCase().includes('sip')
        )
        const matchedCatId = investmentCat?.id || catsRes.data?.[0]?.id || null
        const matchedPm = (pmsRes.data || []).find((p) =>
          p.name.toLowerCase().includes(topUpForm.payment_method.toLowerCase())
        )
        const matchedPmId = matchedPm?.id || pmsRes.data?.[0]?.id || null

        await supabase.from('transactions').insert({
          user_id: user.id,
          type: 'savings',
          amount: amt,
          date: paidOn,
          note: `SIP One-Time Top-Up (Investment): ${topUpTarget.name}${topUpForm.notes ? ` (${topUpForm.notes})` : ''}`,
          category_id: matchedCatId,
          payment_method_id: matchedPmId,
        })
      }

      flash(`🎉 One-Time Top-Up of ${formatCurrency(amt)} successfully invested into ${topUpTarget.name}! Units credited at live NAV.`)
      setTopUpTarget(null)
      await fetchSipsAndFunds()
    } catch (err) {
      logger.warn('Top-up error:', err)
      setTopUpErr('Failed to record top-up. Please try again.')
    } finally {
      setTopUpSaving(false)
    }
  }

  // Open Edit Payment Record Modal
  const handleOpenEditPayment = (p) => {
    let d = today()
    let t = currentTime()
    if (p.paid_on) {
      try {
        if (p.paid_on.includes('T')) {
          const [dPart, tPart] = p.paid_on.split('T')
          d = dPart
          t = tPart.substring(0, 5)
        } else {
          d = p.paid_on
        }
      } catch {}
    }
    setEditPayTarget(p)
    setEditPayForm({
      amount: p.amount || '',
      date: d,
      time: t,
      payment_type: p.payment_type || (p.notes?.includes('Top-Up') ? 'top_up' : 'installment'),
      payment_method: p.payment_method || 'upi',
      notes: p.notes || '',
    })
    setEditPayErr('')
  }

  // Save Edit Payment Record
  const handleSaveEditPayment = async (e) => {
    e.preventDefault()
    if (!editPayTarget) return
    const amt = Number(editPayForm.amount)
    if (!amt || amt <= 0) {
      setEditPayErr('Please enter a valid amount > 0.')
      return
    }
    setEditPaySaving(true)
    try {
      const paidOn = `${editPayForm.date}T${editPayForm.time || currentTime()}:00`
      const methodLabel = STANDARD_PAYMENT_METHODS.find(pm => pm.id === editPayForm.payment_method)?.name || editPayForm.payment_method

      if (user && editPayTarget.id && !String(editPayTarget.id).startsWith('p') && !String(editPayTarget.id).startsWith('seed_') && !String(editPayTarget.id).startsWith('topup_')) {
        await supabase
          .from('sip_payments')
          .update({
            amount: amt,
            paid_on: paidOn,
            payment_type: editPayForm.payment_type,
            payment_method: methodLabel,
            notes: editPayForm.notes,
          })
          .eq('id', editPayTarget.id)
      }

      const updatedRecord = {
        ...editPayTarget,
        amount: amt,
        paid_on: paidOn,
        payment_type: editPayForm.payment_type,
        payment_method: methodLabel,
        notes: editPayForm.notes,
      }
      saveCachedPayment(updatedRecord)

      // Update history state
      setHistory((prev) =>
        prev.map((item) => (item.id === editPayTarget.id ? updatedRecord : item))
      )

      flash('✅ Payment record updated successfully!')
      setEditPayTarget(null)
    } catch (err) {
      logger.warn('Edit payment error:', err)
      setEditPayErr('Unable to update payment record.')
    } finally {
      setEditPaySaving(false)
    }
  }

  const handleDeletePayment = async () => {
    setDeletingPay(true)
    try {
      if (delPayTarget?.id && !String(delPayTarget.id).startsWith('p') && !String(delPayTarget.id).startsWith('seed_') && !String(delPayTarget.id).startsWith('topup_')) {
        const { error: delErr } = await supabase.from('sip_payments').delete().eq('id', delPayTarget.id)
        if (delErr) throw delErr
      }
      if (delPayTarget?.id) {
        deleteCachedPayment(delPayTarget.id)
      }
      setHistory((p) => p.filter((x) => x.id !== delPayTarget.id))
      setDelPayTarget(null)
      flash('Payment record removed.')
    } catch {
      setError('Unable to delete payment record.')
    } finally {
      setDeletingPay(false)
    }
  }


  const displayMutualFunds = Array.isArray(mutualFunds) ? mutualFunds : []

  return (
    <Layout title="SIP Investments & Groww Mutual Fund Links" isEmbedded={isEmbedded}>
      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3 rounded-lg mb-4" role="alert">
          {error}
        </div>
      )}
      {success && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm px-4 py-3 rounded-lg mb-4 flex items-center gap-2" role="status">
          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          <span>{success}</span>
        </div>
      )}

      <SipOverviewBanner
        totalMonthlyCommitment={totalMonthlyCommitment}
        activeCount={displaySips.filter((s) => s.active).length}
        linkedCount={linkedCount}
        onOpenAdd={() => {
          setForm(emptyForm)
          setEditTarget(null)
          setAllowPastStart(false)
          setFormErr('')
          setShowAdd(true)
        }}
        onOpenImport={() => setShowImportModal(true)}
        onExportExcel={handleExportExcel}
        exporting={exporting}
      />

      {loading && displaySips.length === 0 ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-6">
          <SkeletonCard lines={4} />
          <SkeletonCard lines={4} />
        </div>
      ) : displaySips.length === 0 ? (
        <div className="mb-6">
          <EmptyState
            title="No SIP investments yet"
            description="Add a recurring SIP schedule or import your Groww holdings statement using the buttons above."
          />
        </div>
      ) : null}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {displaySips.map((sip) => (
          <SipCard
            key={sip.id}
            sip={sip}
            onEdit={openEdit}
            onDelete={handleDelete}
            onMarkPaid={handleMarkPaid}
            onViewHistory={fetchHistory}
            onTopUp={handleOpenTopUp}
            onOpenDetails={handleOpenDetails}
          />
        ))}
      </div>

      {showAdd && (
        <Suspense fallback={null}>
          <SipFormModal
            isOpen={showAdd}
            onClose={() => {
              setShowAdd(false)
              setEditTarget(null)
              setAllowPastStart(false)
              setFormErr('')
              setForm(emptyForm)
            }}
            editTarget={editTarget}
            form={form}
            setForm={setForm}
            formErr={formErr}
            saving={saving}
            displayMutualFunds={displayMutualFunds}
            frequencies={FREQUENCIES}
            allowPastStart={allowPastStart}
            setAllowPastStart={setAllowPastStart}
            onChange={handleFormChange}
            onSubmit={handleSave}
          />
        </Suspense>
      )}

      {topUpTarget && (
        <Suspense fallback={null}>
          <SipTopUpModal
            topUpTarget={topUpTarget}
            onClose={() => setTopUpTarget(null)}
            topUpForm={topUpForm}
            setTopUpForm={setTopUpForm}
            handleSaveTopUp={handleSaveTopUp}
            topUpErr={topUpErr}
            topUpSaving={topUpSaving}
            standardPaymentMethods={STANDARD_PAYMENT_METHODS}
          />
        </Suspense>
      )}

      {editPayTarget && (
        <Suspense fallback={null}>
          <SipEditPaymentModal
            editPayTarget={editPayTarget}
            onClose={() => setEditPayTarget(null)}
            editPayForm={editPayForm}
            setEditPayForm={setEditPayForm}
            editPayErr={editPayErr}
            editPaySaving={editPaySaving}
            standardPaymentMethods={STANDARD_PAYMENT_METHODS}
            onSubmit={handleSaveEditPayment}
          />
        </Suspense>
      )}

      {historyTarget && (
        <Suspense fallback={null}>
          <SipPaymentHistoryModal
            historyTarget={historyTarget}
            onClose={() => {
              setHistoryTarget(null)
              setHistory([])
            }}
            history={history}
            histLoading={histLoading}
            onEditPayment={handleOpenEditPayment}
            onDeletePayment={(p) => setDelPayTarget(p)}
          />
        </Suspense>
      )}

      {detailsTarget && (
        <Suspense fallback={null}>
          <SipDetailsModal
            detailsTarget={detailsTarget}
            onClose={() => setDetailsTarget(null)}
            displaySips={displaySips}
            activeMfList={activeMfList}
            history={history}
            histLoading={histLoading}
            handleOpenTopUp={handleOpenTopUp}
            handleMarkPaid={handleMarkPaid}
            fetchHistory={fetchHistory}
            handleOpenEditPayment={handleOpenEditPayment}
            setDelPayTarget={setDelPayTarget}
            openEdit={openEdit}
          />
        </Suspense>
      )}

      {showImportModal && (
        <Suspense fallback={null}>
          <SipImportModal
            isOpen={showImportModal}
            onClose={() => {
              setShowImportModal(false)
              setParsedPreview([])
            }}
            handleFileUpload={handleFileUpload}
            parsedPreview={parsedPreview}
            handleExecuteImport={handleExecuteImport}
            importing={importing}
          />
        </Suspense>
      )}

      {/* Delete Confirmation */}
      <ConfirmDialog
        isOpen={!!delPayTarget}
        title="Delete Payment Record"
        message="Are you sure you want to delete this payment record? This action will remove the entry from your history."
        confirmText="Delete"
        loading={deletingPay}
        onConfirm={handleDeletePayment}
        onCancel={() => setDelPayTarget(null)}
      />
    </Layout>
  )
}

