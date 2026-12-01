import { CreditCard, Building, User, ArrowUpRight } from 'lucide-react'
import { debtSchema, validateWithSchema } from '../../../utils/formSchemas'

export const emptyDebtForm = {
  name: '',
  debt_type: 'personal',
  person_name: '',
  principal: '',
  outstanding: '',
  emi: '0',
  due_day: '',
  target_date: '',
  notes: '',
}

export const DEBT_TYPES = [
  {
    id: 'personal',
    label: 'Friends & Family Borrowing',
    desc: 'Money borrowed from relatives or friends',
    icon: User,
    color: 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300',
  },
  {
    id: 'lent',
    label: 'Money Lent (To Collect)',
    desc: 'Money given to friends to collect back',
    icon: ArrowUpRight,
    color: 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300',
  },
  {
    id: 'card',
    label: 'Credit Card EMI',
    desc: 'Credit card installments or balance',
    icon: CreditCard,
    color: 'border-purple-500 bg-purple-50/70 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300',
  },
  {
    id: 'bank',
    label: 'Bank / Personal Loan',
    desc: 'Personal, auto, education, or home loan',
    icon: Building,
    color: 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300',
  },
]

export function normalizeDebt(d) {
  let extra = {}
  try {
    const raw = localStorage.getItem(`ft_debt_extra_${d.id}`) || localStorage.getItem(`ft_debt_extra_${d.name}`)
    if (raw) extra = JSON.parse(raw)
  } catch {}

  let type = d.debt_type || extra.debt_type || 'personal'
  const pName = d.person_name || extra.person_name || ''
  const notes = d.notes || extra.notes || ''
  const target_date = d.target_date || extra.target_date || null
  const name = d.name || ''

  if (!d.debt_type && !extra.debt_type) {
    if (name.includes('💸') || name.toLowerCase().includes('lent') || name.toLowerCase().includes('lend')) type = 'lent'
    else if (name.includes('💳') || name.toLowerCase().includes('card') || name.toLowerCase().includes('emi')) type = 'card'
    else if (name.includes('🏦') || name.toLowerCase().includes('bank') || name.toLowerCase().includes('loan')) type = 'bank'
    else type = 'personal'
  }

  const status = d.status || (Number(d.outstanding) <= 0 ? 'cleared' : 'active')

  return {
    ...d,
    debt_type: type,
    person_name: pName,
    notes,
    target_date,
    status,
  }
}

export function validateDebtForm(form) {
  if (form.outstanding === '') return 'Outstanding balance must be 0 or more.'
  const res = validateWithSchema(debtSchema, {
    name: form.name,
    principal: form.principal,
    outstanding: form.outstanding,
    emi: form.emi === '' ? 0 : form.emi,
  })
  return res.valid ? null : res.firstError
}

export function buildDebtPayload(form, userId) {
  return {
    user_id: userId,
    name: form.name.trim(),
    debt_type: form.debt_type || 'personal',
    person_name: form.person_name.trim() || null,
    principal: Number(form.principal),
    outstanding: Number(form.outstanding),
    emi: Number(form.emi) || 0,
    due_day: form.due_day !== '' ? Number(form.due_day) : null,
    target_date: form.target_date || null,
    notes: form.notes.trim() || null,
    status: Number(form.outstanding) <= 0 ? 'cleared' : 'active',
  }
}
