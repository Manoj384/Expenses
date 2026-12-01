import { supabase } from '../../../lib/supabaseClient'
import { enrichFundsWithCachedNavs } from '../../../utils/mfApi'
import { parseGrowwExcel, parseGrowwCsv } from '../../../utils/growwParser'
import { exportTypedWorkbook } from '../../../utils/spreadsheetIo'
import { formatDateTime, today } from '../../../utils/dateUtils'
import { getCachedPayments } from './sipPortfolioSync'

export async function parseGrowwStatementFile(file) {
  if (!file) return { parsed: [], format: 'unknown' }
  if (file.size <= 0 || file.size > 10 * 1024 * 1024) {
    throw new Error('SIP imports must be between 1 byte and 10 MB.')
  }

  if (file.name.toLowerCase().endsWith('.xlsx')) {
    const buffer = await file.arrayBuffer()
    const parsed = await parseGrowwExcel(buffer)
    return { parsed, format: 'Excel' }
  }

  if (file.name.toLowerCase().endsWith('.xls')) {
    throw new Error('Legacy binary .xls format is disabled for security; export as .xlsx or .csv from Groww.')
  }

  const text = await file.text()
  const parsed = parseGrowwCsv(text)
  return { parsed, format: 'CSV' }
}

export async function syncImportedMutualFunds({ parsedPreview, user }) {
  const enriched = enrichFundsWithCachedNavs(parsedPreview)
  localStorage.setItem('ft_cached_mutual_funds', JSON.stringify(enriched))

  if (user) {
    const payload = enriched.map((h) => ({
      user_id: user.id,
      scheme_name: h.scheme_name,
      fund_house: h.fund_house || null,
      category: h.category || 'Equity',
      folio_number: h.folio_number || null,
      units: parseFloat(h.units) || 0,
      avg_nav: parseFloat(h.avg_nav) || 0,
      invested_amount: parseFloat(h.invested_amount) || 0,
      current_nav: parseFloat(h.current_nav) || 0,
      current_value: parseFloat(h.current_value) || 0,
      last_updated: new Date().toISOString(),
    }))

    await supabase.from('mutual_funds').delete().eq('user_id', user.id)
    await supabase.from('mutual_funds').insert(payload)
  }

  window.dispatchEvent(new CustomEvent('mutual-funds-updated'))
  window.dispatchEvent(new CustomEvent('transaction-updated'))
  return enriched
}

export async function exportSipWorkbook({ displaySips, mutualFunds }) {
  const sipRows = displaySips.map((s) => ({
    'SIP Name': s.name,
    Frequency: s.frequency?.toUpperCase() || 'MONTHLY',
    'Installment Amount (₹)': Number(s.amount || 0),
    'Started On': s.start_date,
    'Next Due Date': s.next_due_date,
    Status: s.active ? 'ACTIVE' : 'PAUSED',
    'Units Held': Number(s.mutual_funds?.units || 0),
    'Total Invested (₹)': Number(s.mutual_funds?.invested_amount || 0),
    'Current Value (₹)': Number(s.mutual_funds?.current_value || 0),
    'Total Profit (₹)': Number(s.mutual_funds?.returns || 0),
    'Folio(s)': s.mutual_funds?.folio_number || '—',
  }))

  const activeMfList = Array.isArray(mutualFunds) ? mutualFunds : []
  const mfRows = activeMfList.map((m) => ({
    'Scheme Name': m.scheme_name,
    'Fund House': m.fund_house || '—',
    Category: m.category || 'Equity',
    'Folio Number': m.folio_number || '—',
    Units: Number(m.units || 0),
    'Average NAV (₹)': Number(m.avg_nav || 0),
    'Total Invested (₹)': Number(m.invested_amount || 0),
    'Current Live NAV (₹)': Number(m.current_nav || 0),
    'Current Valuation (₹)': Number(m.current_value || 0),
    'Returns (₹)': Number((Number(m.current_value || 0) - Number(m.invested_amount || 0)).toFixed(2)),
    XIRR: m.xirr || '—',
  }))

  const sheets = [
    { name: 'SIP Overview', objects: sipRows },
    { name: 'Mutual Fund Holdings', objects: mfRows },
  ]

  const localPayments = getCachedPayments(null, null, [])
  if (localPayments.length > 0) {
    sheets.push({
      name: 'Payment & Top-Up History',
      objects: localPayments.map((p) => ({
        'Date & Time': p.paid_on ? formatDateTime(p.paid_on) : '—',
        'Scheme Name': p.sip_name || '—',
        Type: p.payment_type === 'top_up' ? 'One-Time Top-Up' : 'Regular Installment',
        'Amount (₹)': Number(p.amount || 0),
        'Payment Method': p.payment_method || 'UPI',
        Notes: p.notes || '',
      })),
    })
  }

  await exportTypedWorkbook({
    fileName: `Groww_SIP_Portfolio_Report_${today()}.xlsx`,
    sheets,
  })
}
