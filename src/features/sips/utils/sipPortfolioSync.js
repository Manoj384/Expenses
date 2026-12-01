import { supabase } from '../../../lib/supabaseClient'
import { enrichFundsWithCachedNavs } from '../../../utils/mfApi'
import { logger } from '../../../utils/logger.js'
import { getSchemeGroupKey } from './sipCalculations'

const LOCAL_PAYMENTS_KEY = 'ft_sip_payments_cache'

export function getCachedPayments(sipId, sipName, mergedIds = []) {
  try {
    const raw = localStorage.getItem(LOCAL_PAYMENTS_KEY)
    if (raw) {
      const list = JSON.parse(raw)
      const idSet = new Set([sipId, ...(mergedIds || [])].filter(Boolean))
      const targetKey = getSchemeGroupKey(sipName)

      if (!sipId && !sipName && (!mergedIds || mergedIds.length === 0)) {
        return list
      }

      return list.filter((p) => {
        if (idSet.has(p.sip_id)) return true
        if (p.sip_name && targetKey && getSchemeGroupKey(p.sip_name) === targetKey) return true
        return false
      })
    }
  } catch {}
  return []
}

export function saveCachedPayment(payRecord) {
  try {
    const raw = localStorage.getItem(LOCAL_PAYMENTS_KEY)
    const list = raw ? JSON.parse(raw) : []
    const updated = [payRecord, ...list.filter((p) => p.id !== payRecord.id)]
    localStorage.setItem(LOCAL_PAYMENTS_KEY, JSON.stringify(updated))
  } catch {}
}

export function deleteCachedPayment(payId) {
  try {
    const raw = localStorage.getItem(LOCAL_PAYMENTS_KEY)
    if (raw) {
      const list = JSON.parse(raw)
      const updated = list.filter((p) => p.id !== payId)
      localStorage.setItem(LOCAL_PAYMENTS_KEY, JSON.stringify(updated))
    }
  } catch {}
}

/**
 * Atomically credits units bought to a single target folio without double-counting aggregated folios.
 */
export async function creditUnitsToPortfolio({
  schemeName,
  folioNumber,
  amount,
  user,
  currentMutualFunds,
  setMutualFundsState,
}) {
  const amt = Number(amount)
  if (!amt || amt <= 0) return

  const currentList = Array.isArray(currentMutualFunds) ? [...currentMutualFunds] : []
  const groupKey = getSchemeGroupKey(schemeName)
  const normSip = (schemeName || '').toLowerCase().trim()
  const firstWord = normSip.split(/\s+/)[0]

  let targetIndex = currentList.findIndex(
    (m) => folioNumber && m.folio_number && String(m.folio_number) === String(folioNumber)
  )

  if (targetIndex === -1) {
    targetIndex = currentList.findIndex((m) => {
      const mfKey = getSchemeGroupKey(m.scheme_name)
      if (mfKey && groupKey && mfKey === groupKey) return true
      const normMf = (m.scheme_name || '').toLowerCase().trim()
      if (normMf.includes(normSip) || normSip.includes(normMf)) return true
      if (firstWord && normMf.startsWith(firstWord)) return true
      return false
    })
  }

  const liveNav = targetIndex >= 0
    ? Number(currentList[targetIndex].current_nav || currentList[targetIndex].avg_nav || 100)
    : 100

  const unitsBought = liveNav > 0 ? parseFloat((amt / liveNav).toFixed(3)) : 0
  let updatedList = []

  if (targetIndex >= 0) {
    const existing = currentList[targetIndex]
    const newUnits = parseFloat((Number(existing.units || 0) + unitsBought).toFixed(3))
    const newInvested = parseFloat((Number(existing.invested_amount || 0) + amt).toFixed(2))
    const newCurrentVal = parseFloat((newUnits * liveNav).toFixed(2))
    const newAvgNav = newUnits > 0 ? parseFloat((newInvested / newUnits).toFixed(4)) : liveNav

    const updatedHolding = {
      ...existing,
      units: newUnits,
      invested_amount: newInvested,
      current_value: newCurrentVal,
      avg_nav: newAvgNav,
      current_nav: liveNav,
      last_updated: new Date().toISOString(),
    }

    updatedList = currentList.map((m, idx) => (idx === targetIndex ? updatedHolding : m))

    if (user && existing.id && !String(existing.id).startsWith('mf_') && !String(existing.id).startsWith('seed_')) {
      try {
        await supabase
          .from('mutual_funds')
          .update({
            units: newUnits,
            invested_amount: newInvested,
            current_value: newCurrentVal,
            avg_nav: newAvgNav,
            last_updated: new Date().toISOString(),
          })
          .eq('id', existing.id)
      } catch (err) {
        logger.warn('Supabase MF update error:', err)
      }
    }
  } else {
    const newHolding = {
      id: `mf_${Date.now()}`,
      user_id: user?.id || null,
      scheme_name: schemeName,
      fund_house: `${schemeName.split(' ')[0]} Mutual Fund`,
      category: 'Equity',
      folio_number: folioNumber || `FOLIO-${Date.now().toString().slice(-6)}`,
      units: unitsBought,
      invested_amount: amt,
      current_nav: liveNav,
      avg_nav: liveNav,
      current_value: parseFloat((unitsBought * liveNav).toFixed(2)),
      last_updated: new Date().toISOString(),
    }
    updatedList = [newHolding, ...currentList]

    if (user) {
      try {
        const { data: insData } = await supabase
          .from('mutual_funds')
          .insert({
            user_id: user.id,
            scheme_name: schemeName,
            fund_house: newHolding.fund_house,
            category: 'Equity',
            folio_number: newHolding.folio_number,
            units: unitsBought,
            invested_amount: amt,
            current_nav: liveNav,
            avg_nav: liveNav,
            current_value: newHolding.current_value,
            last_updated: new Date().toISOString(),
          })
          .select('*')
        if (insData?.[0]) {
          updatedList[0] = insData[0]
        }
      } catch (err) {
        logger.warn('Supabase MF insert error:', err)
      }
    }
  }

  try {
    localStorage.setItem('ft_cached_mutual_funds', JSON.stringify(updatedList))
  } catch {}

  if (setMutualFundsState) {
    setMutualFundsState(enrichFundsWithCachedNavs(updatedList))
  }

  window.dispatchEvent(new CustomEvent('mutual-funds-updated'))
  window.dispatchEvent(new CustomEvent('transaction-updated'))

  return updatedList
}
