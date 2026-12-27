/**
 * Offline-first Auto-Suggestion & Auto-Correction assistant for Loan Notes.
 * Zero external API calls required — works instantaneously on desktop & mobile.
 */

export const LOAN_NOTE_CATEGORIES = [
  { id: 'general', label: 'General Note', badgeClass: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300' },
  { id: 'sanction', label: 'Sanction & Agreement', badgeClass: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300' },
  { id: 'payment_proof', label: 'EMI / Payment Proof', badgeClass: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300' },
  { id: 'fee_tax', label: 'Fee & Tax Proof', badgeClass: 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300' },
  { id: 'prepayment', label: 'Prepayment Proof', badgeClass: 'bg-cyan-50 text-cyan-700 dark:bg-cyan-950/60 dark:text-cyan-300' },
  { id: 'rate_revision', label: 'Rate Revision Letter', badgeClass: 'bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300' },
  { id: 'legal', label: 'Legal / Valuation', badgeClass: 'bg-purple-50 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300' },
  { id: 'closure_noc', label: 'Closure / NOC', badgeClass: 'bg-teal-50 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300' },
]

export function getNoteCategoryMeta(id) {
  return LOAN_NOTE_CATEGORIES.find((c) => c.id === id) || LOAN_NOTE_CATEGORIES[0]
}

// Curated loan, banking, Indian finance & common English typo corrections
export const TYPO_CORRECTIONS = {
  // Banking & Loan terms
  intrest: 'interest',
  interst: 'interest',
  intreset: 'interest',
  pricipal: 'principal',
  princpal: 'principal',
  principel: 'principal',
  proccessing: 'processing',
  procesing: 'processing',
  proccesing: 'processing',
  reciept: 'receipt',
  recipt: 'receipt',
  receit: 'receipt',
  agrement: 'agreement',
  agreemnt: 'agreement',
  agreament: 'agreement',
  santion: 'sanction',
  sancton: 'sanction',
  sancation: 'sanction',
  prepaymnt: 'prepayment',
  prepaymet: 'prepayment',
  foreclousre: 'foreclosure',
  forclosure: 'foreclosure',
  forclousre: 'foreclosure',
  insurence: 'insurance',
  insuranc: 'insurance',
  repyment: 'repayment',
  repaymnt: 'repayment',
  repaymet: 'repayment',
  penlty: 'penalty',
  penality: 'penalty',
  statment: 'statement',
  statemnt: 'statement',
  morgage: 'mortgage',
  mortage: 'mortgage',
  tenur: 'tenure',
  tenuer: 'tenure',
  goverment: 'government',
  govermnt: 'government',
  bannk: 'bank',
  ammount: 'amount',
  amout: 'amount',
  paymnt: 'payment',
  paymet: 'payment',
  disbursment: 'disbursement',
  disbursemnt: 'disbursement',
  disbursd: 'disbursed',
  verfication: 'verification',
  varification: 'verification',
  certficate: 'certificate',
  certifcate: 'certificate',
  valution: 'valuation',
  valuaton: 'valuation',
  regstration: 'registration',
  registraton: 'registration',
  colateral: 'collateral',
  collaterl: 'collateral',
  guarntor: 'guarantor',
  gurantor: 'guarantor',
  floting: 'floating',
  cheqe: 'cheque',
  checkque: 'cheque',
  refrence: 'reference',
  refernce: 'reference',
  referance: 'reference',
  recieved: 'received',
  recived: 'received',
  seperate: 'separate',
  seprate: 'separate',
  adress: 'address',
  addres: 'address',
  nomine: 'nominee',
  acount: 'account',
  accout: 'account',
  balence: 'balance',
  balace: 'balance',
  chargs: 'charges',
  chrages: 'charges',
  deductd: 'deducted',
  deduted: 'deducted',
  approvd: 'approved',
  aproved: 'approved',
  submited: 'submitted',
  uploded: 'uploaded',
  documnt: 'document',
  documet: 'document',
  documnts: 'documents',
  instalment: 'installment',
  instalmnt: 'installment',
  installmnt: 'installment',
  emii: 'EMI',
  emis: 'EMIs',
  gstt: 'GST',
  nocc: 'NOC',
  modtt: 'MODT',
  utrr: 'UTR',
  nachh: 'NACH',
  hdfcc: 'HDFC',
  icicii: 'ICICI',
  sbii: 'SBI',
  mclr: 'MCLR',
  eblr: 'EBLR',
  repoo: 'repo',
  revison: 'revision',
  revisd: 'revised',
  comission: 'commission',
  stampp: 'stamp',
  dutty: 'duty',
  leagl: 'legal',
  opnion: 'opinion',
  clousre: 'closure',
  closur: 'closure',
  waivd: 'waived',
  refnd: 'refund',
  refundd: 'refunded',
  // Common English typos
  teh: 'the',
  adn: 'and',
  taht: 'that',
  wiht: 'with',
  thsi: 'this',
  fromm: 'from',
  totla: 'total',
  mothly: 'monthly',
  yeraly: 'yearly',
  datte: 'date',
  pleas: 'please',
  updte: 'update',
  updtd: 'updated',
  confrimed: 'confirmed',
  confrmed: 'confirmed',
  pnding: 'pending',
  complt: 'complete',
  complted: 'completed',
  transction: 'transaction',
  transection: 'transaction',
  transferd: 'transferred',
  dwnload: 'download',
  scann: 'scan',
  imge: 'image',
  attched: 'attached',
  atached: 'attached',
  atachment: 'attachment',
}

const UPPER_ACRONYMS = new Set(['EMI', 'EMIs', 'GST', 'NOC', 'MODT', 'UTR', 'NACH', 'HDFC', 'ICICI', 'SBI', 'MCLR', 'EBLR'])

export const TITLE_SUGGESTIONS = [
  { text: 'Sanction Letter & Approved Terms', category: 'sanction' },
  { text: 'Signed Loan Agreement Copy', category: 'sanction' },
  { text: 'Processing Fee & GST Receipt', category: 'fee_tax' },
  { text: 'Stamp Duty & MODT Registration Proof', category: 'fee_tax' },
  { text: 'Legal Opinion & Property Valuation Report', category: 'legal' },
  { text: 'EMI Payment Receipt', category: 'payment_proof' },
  { text: 'Part-Prepayment Acknowledgment Letter', category: 'prepayment' },
  { text: 'Floating Interest Rate Revision Notice', category: 'rate_revision' },
  { text: 'Loan Closure NOC & Original Document Return', category: 'closure_noc' },
  { text: 'Bank Repayment Statement', category: 'payment_proof' },
  { text: 'Loan Insurance Policy Certificate', category: 'general' },
  { text: 'Disbursement Advice & Net Credit Proof', category: 'sanction' },
]

export const BODY_SNIPPETS = [
  'Attached PDF copy verified against bank statement.',
  'Processing fee and 18% GST deducted from loan disbursement.',
  'Floating interest rate revised as per RBI repo / EBLR reset letter.',
  'Prepayment applied toward reducing tenure while keeping EMI unchanged.',
  'Paid via NEFT/IMPS; UTR reference saved for tax filing (Section 24b / 80C).',
  'Original signed agreement stored safely; scanned copy attached permanently.',
  'NOC received after full loan closure — keep permanently for property/vehicle records.',
  'Legal verification and valuation completed by bank-empaneled agency.',
  'Follow up with loan officer regarding revised amortization schedule.',
]

function matchCase(original, replacement) {
  if (UPPER_ACRONYMS.has(replacement)) return replacement
  if (!original) return replacement
  if (original === original.toUpperCase() && original.length > 1) return replacement.toUpperCase()
  if (original[0] === original[0].toUpperCase()) {
    return replacement[0].toUpperCase() + replacement.slice(1)
  }
  return replacement
}

/**
 * Checks a single word token and returns the corrected form if found in dictionary.
 */
export function correctSingleWord(word) {
  if (!word) return null
  const match = String(word).match(/^([^a-zA-Z]*)([a-zA-Z]+)([^a-zA-Z]*)$/)
  if (!match) return null
  const [, prefix, core, suffix] = match
  const lookup = TYPO_CORRECTIONS[core.toLowerCase()]
  if (!lookup) return null
  const cased = matchCase(core, lookup)
  if (cased === core) return null
  return {
    original: word,
    corrected: `${prefix}${cased}${suffix}`,
    coreOriginal: core,
    coreCorrected: cased,
  }
}

/**
 * Auto-corrects the word immediately before the trailing delimiter (space/newline/punctuation).
 * Returns { text, changed: { original, corrected } | null }.
 */
export function autoCorrectLastWord(text) {
  const str = String(text || '')
  const match = str.match(/^(.*?)([a-zA-Z]+)([\s.,;:!?)])$/)
  if (!match) return { text: str, changed: null }
  const [, before, word, delim] = match
  const fixed = correctSingleWord(word)
  if (!fixed) return { text: str, changed: null }
  return {
    text: `${before}${fixed.corrected}${delim}`,
    changed: { original: fixed.coreOriginal, corrected: fixed.coreCorrected },
  }
}

/**
 * Finds unique typo suggestions in a full block of text without mutating it.
 */
export function findSpellingSuggestions(text) {
  const seen = new Set()
  const suggestions = []
  const tokens = String(text || '').split(/\s+/)
  for (const tok of tokens) {
    const fixed = correctSingleWord(tok)
    if (fixed && !seen.has(fixed.coreOriginal.toLowerCase())) {
      seen.add(fixed.coreOriginal.toLowerCase())
      suggestions.push({ original: fixed.coreOriginal, corrected: fixed.coreCorrected })
    }
  }
  return suggestions.slice(0, 6)
}

/**
 * Fixes typos, duplicate spaces, and sentence start capitalization across the whole note.
 */
export function polishNoteText(text) {
  const raw = String(text || '')
  if (!raw.trim()) return { text: '', fixesCount: 0 }
  let fixesCount = 0

  let corrected = raw.replace(/\b[a-zA-Z]+\b/g, (word) => {
    const fixed = correctSingleWord(word)
    if (fixed) {
      fixesCount += 1
      return fixed.coreCorrected
    }
    return word
  })

  // Normalize repeated horizontal spaces (preserving intentional newlines)
  corrected = corrected
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/^[ \t]+|[ \t]+$/gm, '')
    .replace(/(^|[.!?]\s+|\n)([a-z])/g, (_, sep, ch) => `${sep}${ch.toUpperCase()}`)
    .trim()

  return { text: corrected, fixesCount }
}

/**
 * Returns smart title or body auto-suggestions based on what the user is typing
 * plus the user's own previous note titles for personalization.
 */
export function getNoteAutoSuggestions({ query = '', field = 'title', existingNotes = [] } = {}) {
  const q = String(query || '').trim().toLowerCase()

  if (field === 'title') {
    const userTitles = [...new Set((existingNotes || []).map((n) => (n.title || '').trim()).filter(Boolean))]
      .map((text) => ({ text, category: null, isHistory: true }))
    const pool = [...userTitles, ...TITLE_SUGGESTIONS]
    if (!q) return pool.slice(0, 5)
    const tokens = q.split(/\s+/).filter(Boolean)
    return pool
      .filter((item) => {
        const lower = item.text.toLowerCase()
        if (lower === q) return false
        return tokens.some((tok) => tok.length >= 2 && lower.includes(tok))
      })
      .slice(0, 5)
  }

  // Body phrase / snippet suggestions
  if (!q) return BODY_SNIPPETS.slice(0, 4).map((text) => ({ text }))
  const lastWord = q.split(/\s+/).pop() || ''
  if (lastWord.length < 2) return BODY_SNIPPETS.slice(0, 3).map((text) => ({ text }))
  return BODY_SNIPPETS
    .filter((s) => {
      const lower = s.toLowerCase()
      return !q.includes(lower) && (lower.includes(lastWord) || q.split(/\s+/).some((w) => w.length >= 3 && lower.includes(w)))
    })
    .slice(0, 4)
    .map((text) => ({ text }))
}

/**
 * Infers a clean note title and category when a user attaches a PDF or image.
 */
export function inferNoteFromFilename(fileName) {
  const clean = String(fileName || '')
    .replace(/\.[a-z0-9]+$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  const lower = clean.toLowerCase()

  let category = 'general'
  if (/\b(sanction|agreement|offer|terms)\b/.test(lower)) category = 'sanction'
  else if (/\b(noc|closure|closed|release)\b/.test(lower)) category = 'closure_noc'
  else if (/\b(prepay\w*|part.?pay\w*|foreclos\w*)\b/.test(lower)) category = 'prepayment'
  else if (/\b(rate|reset|mclr|eblr|repo|revision|floating)\b/.test(lower)) category = 'rate_revision'
  else if (/\b(fee|fees|gst|tax|stamp|modt|duty|registr\w*)\b/.test(lower)) category = 'fee_tax'
  else if (/\b(legal|valuat\w*|title|encumbrance|ec)\b/.test(lower)) category = 'legal'
  else if (/\b(emi|emis|receipt|payment|nach|utr|statement|challan)\b/.test(lower)) category = 'payment_proof'

  return {
    suggestedTitle: clean ? clean.replace(/\b\w/g, (c) => c.toUpperCase()).slice(0, 100) : '',
    suggestedCategory: category,
  }
}

/**
 * Suggests a note category from live title/body keywords (word-boundary safe).
 */
export function inferNoteCategoryFromText(text) {
  const lower = String(text || '').toLowerCase()
  if (!lower.trim()) return null
  if (/\b(noc|closure|closed|full settlement|original docs)\b/.test(lower)) return 'closure_noc'
  if (/\b(prepay\w*|part pay\w*|foreclos\w*|lump sum)\b/.test(lower)) return 'prepayment'
  if (/\b(interest rate|rate revision|floating|mclr|eblr|repo|reset)\b/.test(lower)) return 'rate_revision'
  if (/\b(processing fee|gst|stamp duty|modt|registration|government tax)\b/.test(lower)) return 'fee_tax'
  if (/\b(legal|valuation|title deed|encumbrance)\b/.test(lower)) return 'legal'
  if (/\b(sanction|agreement|disbursement|offer letter)\b/.test(lower)) return 'sanction'
  if (/\b(emi|emis|receipt|nach|utr|paid|installment)\b/.test(lower)) return 'payment_proof'
  return null
}
