import { z } from 'zod'
import { today } from './dateUtils.js'

/**
 * Maximum single transaction / SIP / Goal / Asset amount: ₹10 Crore (₹10,00,00,000)
 */
export const MAX_FINANCE_AMOUNT = 100_000_000

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/

const finitePositiveAmount = (label = 'Amount') =>
  z.preprocess(
    (val) => (val === '' || val === null || val === undefined ? NaN : Number(val)),
    z
      .number({ message: `${label} must be a valid number.` })
      .refine((n) => Number.isFinite(n), { message: `${label} must be a valid number.` })
      .refine((n) => n > 0, { message: `${label} must be greater than ₹0.` })
      .refine((n) => n <= MAX_FINANCE_AMOUNT, {
        message: `${label} cannot exceed ₹10 crore (₹10,00,00,000).`,
      })
  )

const finiteNonNegativeAmount = (label = 'Amount') =>
  z.preprocess(
    (val) => (val === '' || val === null || val === undefined ? 0 : Number(val)),
    z
      .number({ message: `${label} must be a valid number.` })
      .refine((n) => Number.isFinite(n), { message: `${label} must be a valid number.` })
      .refine((n) => n >= 0, { message: `${label} cannot be negative.` })
      .refine((n) => n <= MAX_FINANCE_AMOUNT, {
        message: `${label} cannot exceed ₹10 crore (₹10,00,00,000).`,
      })
  )

export const transactionSchema = z.object({
  type: z.enum(['expense', 'income', 'savings', 'debit'], {
    message: 'Transaction type is required.',
  }),
  amount: finitePositiveAmount('Amount'),
  date: z.string().regex(DATE_REGEX, 'Valid date (YYYY-MM-DD) is required.'),
  note: z.string().max(255, 'Note must be 255 characters or fewer.').optional().or(z.literal('')),
})

export function createSipSchema({ isEdit = false, allowPastStart = false, todayStr = today() } = {}) {
  return z.object({
    name: z
      .string({ message: 'SIP / Fund name is required.' })
      .trim()
      .min(1, 'SIP / Fund name is required.')
      .max(120, 'SIP / Fund name must be 120 characters or fewer.'),
    amount: finitePositiveAmount('Installment amount'),
    frequency: z.enum(['monthly', 'weekly', 'quarterly', 'yearly'], {
      message: 'Select a valid SIP frequency.',
    }),
    start_date: z
      .string({ message: 'Start date is required.' })
      .regex(DATE_REGEX, 'Start date must be a valid YYYY-MM-DD date.')
      .refine((d) => isEdit || allowPastStart || d >= todayStr, {
        message: `Start date for a new SIP must be ${todayStr} or in the future (or enable backfill).`,
      }),
    next_due_date: z
      .string()
      .regex(DATE_REGEX, 'Next due date must be YYYY-MM-DD.')
      .optional()
      .or(z.literal(''))
      .or(z.null()),
  })
}

export const sipTopUpSchema = z.object({
  amount: finitePositiveAmount('Top-up amount'),
  date: z.string().regex(DATE_REGEX, 'Valid date is required.'),
})

export function createGoalSchema({ isEdit = false, todayStr = today() } = {}) {
  return z.object({
    name: z
      .string({ message: 'Goal name is required.' })
      .trim()
      .min(1, 'Goal name is required.')
      .max(120, 'Goal name must be 120 characters or fewer.'),
    target_amount: finitePositiveAmount('Target amount'),
    current_amount: finiteNonNegativeAmount('Already saved amount'),
    target_date: z
      .string()
      .optional()
      .or(z.literal(''))
      .refine((d) => !d || DATE_REGEX.test(d), {
        message: 'Target date must be a valid YYYY-MM-DD date.',
      })
      .refine((d) => isEdit || !d || d >= todayStr, {
        message: `Target date must be ${todayStr} or in the future.`,
      }),
    category: z.string().optional(),
    notes: z.string().max(255, 'Notes must be 255 characters or fewer.').optional().or(z.literal('')),
  })
}

export const goalContributionSchema = z.object({
  amount: finitePositiveAmount('Contribution amount'),
  date: z.string().regex(DATE_REGEX, 'Valid date is required.'),
})

export const customAssetSchema = z.object({
  name: z
    .string({ message: 'Asset name is required.' })
    .trim()
    .min(1, 'Asset name is required.')
    .max(120, 'Asset name must be 120 characters or fewer.'),
  value: finiteNonNegativeAmount('Asset value'),
  type: z.enum(['liquid', 'fixed_deposit', 'epf_ppf', 'gold', 'real_estate', 'crypto', 'other']),
  notes: z.string().max(255, 'Notes must be 255 characters or fewer.').optional().or(z.literal('')),
})

export const budgetSchema = z.object({
  monthly_limit: finitePositiveAmount('Monthly budget limit'),
  alert_threshold_pct: z.preprocess(
    (val) => (val === '' || val === null || val === undefined ? 80 : Number(val)),
    z
      .number({ message: 'Alert threshold must be a number.' })
      .min(10, 'Alert threshold must be between 10% and 100%.')
      .max(100, 'Alert threshold must be between 10% and 100%.')
  ),
})

export const debtSchema = z
  .object({
    name: z
      .string({ message: 'Please enter a title / name for this record.' })
      .trim()
      .min(1, 'Please enter a title / name for this record.')
      .max(120, 'Debt title must be 120 characters or fewer.'),
    debt_type: z.enum(['personal', 'bank', 'card', 'lent']).optional(),
    principal: finitePositiveAmount('Principal amount'),
    outstanding: finiteNonNegativeAmount('Outstanding balance'),
    emi: finiteNonNegativeAmount('Monthly EMI'),
    interest_rate: z.preprocess(
      (val) => (val === '' || val === null || val === undefined ? null : Number(val)),
      z
        .number({ message: 'Interest rate must be a valid number.' })
        .refine((n) => Number.isFinite(n), { message: 'Interest rate must be a valid number.' })
        .min(0, 'Interest rate cannot be negative.')
        .max(100, 'Interest rate cannot exceed 100% p.a.')
        .nullable()
    ),
    due_day: z.preprocess(
      (val) => (val === '' || val === null || val === undefined ? null : Number(val)),
      z
        .number({ message: 'Due day must be a valid day of month.' })
        .int('Due day must be a whole day (1-31).')
        .min(1, 'Due day must be between 1 and 31.')
        .max(31, 'Due day must be between 1 and 31.')
        .nullable()
    ),
    start_date: z
      .string()
      .optional()
      .nullable()
      .refine((v) => !v || DATE_REGEX.test(v), { message: 'Start date must be a valid YYYY-MM-DD date.' }),
    target_date: z
      .string()
      .optional()
      .nullable()
      .refine((v) => !v || DATE_REGEX.test(v), { message: 'Target date must be a valid YYYY-MM-DD date.' }),
  })
  .superRefine((data, ctx) => {
    if (data.outstanding > data.principal) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['outstanding'],
        message: 'Outstanding balance cannot exceed the principal amount.',
      })
    }
    if (data.start_date && data.target_date && data.target_date < data.start_date) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['target_date'],
        message: 'Target payoff date cannot be earlier than the start date.',
      })
    }
  })

/**
 * Extracts first error + field-keyed map from a Zod validation result.
 */
export function validateWithSchema(schema, payload) {
  const result = schema.safeParse(payload)
  if (result.success) {
    return { valid: true, data: result.data, firstError: null, fieldErrors: {} }
  }
  const fieldErrors = {}
  for (const issue of result.error.issues) {
    const key = String(issue.path[0] || '_form')
    if (!fieldErrors[key]) {
      fieldErrors[key] = issue.message
    }
  }
  const firstError = result.error.issues[0]?.message || 'Please check the form values.'
  return { valid: false, data: null, firstError, fieldErrors }
}
