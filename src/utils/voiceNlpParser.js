import { suggestCategory } from './smsParser.js'
import { toLocalDateString } from './dateUtils.js'

/**
 * Natural Language Voice & Chatbot Expense Parser
 * Converts plain English voice dictations into structured transactions.
 */
export function parseVoiceExpense(rawText, options = {}) {
  const { quickAddMode = false } = options
  if (!rawText || typeof rawText !== 'string') return null

  const text = rawText.trim()
  if (text.length < 3) return null
  const lower = text.toLowerCase()

  // 1. Guard against non-expense queries (questions, sports, news, weather, general queries)
  const isExplicitLoggingCommand = /^(add expense|log expense|record expense|add income|log income|add savings|transfer)\b/i.test(lower)

  if (!isExplicitLoggingCommand && !quickAddMode) {
    const isQuestionOrGeneralQuery =
      /^(who|what|when|where|why|how|which|whose|whom|is|are|was|were|will|can|could|would|should|tell me|explain|calculate|what's|who's|how's)\b/i.test(lower) ||
      /\?$/.test(lower) ||
      /\b(won|winner|who won|cricket|match|vs|versus|score|wicket|goal|football|ipl|odi|t20|election|weather|whether|climate|temperature|forecast|news|minister|president|capital of|joke|meaning of|define)\b/i.test(lower)

    if (isQuestionOrGeneralQuery) {
      return null
    }
  }

  // 2. Transaction Verb or Currency Requirement Check (relaxed when inside explicit Quick Add Voice mode)
  const hasTxnVerb = /\b(paid|spent|spend|bought|buy|purchased|got|received|credited|earned|salary|cashback|refund|bonus|dividend|recharged|transferred|transfer|saved|saving|savings|invested|invest|send|sent|gave|bill of|cost|ordered|split|add expense|log expense|record expense|add income|log income)\b/i.test(lower)
  const hasCurrencyMarker = /(?:rs\.?|inr|₹|rupees?|bucks)/i.test(lower)

  if (!quickAddMode && !hasTxnVerb && !hasCurrencyMarker) {
    return null
  }

  // 3. Amount Extraction
  const textWithoutDates = text
    .replace(/\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+\d{1,2}(?:st|nd|rd|th)?\b/gi, '')
    .replace(/\b\d{1,2}(?:st|nd|rd|th)?\s+(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b/gi, '')
    .replace(/\b(?:in|year)\s+20\d{2}\b/gi, '')

  let amount = 0
  const explicitCurrencyMatch =
    textWithoutDates.match(/(?:rs\.?|inr|₹)\s*([0-9,]+(?:\.[0-9]{1,2})?)/i) ||
    textWithoutDates.match(/([0-9,]+(?:\.[0-9]{1,2})?)\s*(?:rupees?|rs|bucks|inr)/i)

  if (explicitCurrencyMatch && explicitCurrencyMatch[1]) {
    amount = parseFloat(explicitCurrencyMatch[1].replace(/,/g, ''))
  } else if (hasTxnVerb || quickAddMode) {
    const genericNumberMatch = textWithoutDates.match(/\b([0-9,]+(?:\.[0-9]{1,2})?)\b/)
    if (genericNumberMatch && genericNumberMatch[1]) {
      amount = parseFloat(genericNumberMatch[1].replace(/,/g, ''))
    }
  }

  if (!amount || isNaN(amount) || amount <= 0) {
    return null
  }

  // 4. Transaction Type Extraction
  const isIncome = /\b(got|received|credited|earned|salary|cashback|refund|bonus|dividend)\b/i.test(text)
  const isSavings = !isIncome && /\b(savings|saving|saved|transfer(?:red)?\s+to\s+savings|emergency\s+fund|fd|rd|sip|mutual\s+fund)\b/i.test(text)
  const type = isIncome ? 'income' : isSavings ? 'savings' : 'expense'

  // 5. Payment Method Extraction
  let paymentMethod = quickAddMode ? '' : 'UPI'
  if (/gpay|google pay/i.test(text)) paymentMethod = 'Google Pay'
  else if (/phonepe/i.test(text)) paymentMethod = 'PhonePe'
  else if (/paytm/i.test(text)) paymentMethod = 'Paytm'
  else if (/credit card|\bcard\b/i.test(text)) paymentMethod = 'Credit Card'
  else if (/debit card/i.test(text)) paymentMethod = 'Debit Card'
  else if (/\bcash\b/i.test(text)) paymentMethod = 'Cash'
  else if (/net banking|bank transfer/i.test(text)) paymentMethod = 'Net Banking'
  else if (/\bcred\b/i.test(text)) paymentMethod = 'CRED'
  else if (/\bupi\b/i.test(text)) paymentMethod = 'UPI'

  // 6. Date Extraction (today vs yesterday using timezone-safe local date)
  const dateObj = new Date()
  if (/\byesterday\b/i.test(text)) {
    dateObj.setDate(dateObj.getDate() - 1)
  }
  const date = toLocalDateString(dateObj)

  // 7. Merchant & Purpose Cleaning
  let desc = text
    .replace(/(?:rs\.?|inr|₹)?\s*[0-9,]+(?:\.[0-9]{1,2})?\s*(?:rupees?|rs|bucks|inr)?/gi, '')
    .replace(/\b(add|log|record|expense|income|paid|spent|spend|bought|got|received|transferred|transfer|saved|for|on|via|using|at|from|with|to|into|today|yesterday|rupees?|bucks|gpay|google pay|phonepe|paytm|cash|upi|credit card|debit card|net banking|cred)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()

  if (!desc || desc.length < 2) {
    desc = isIncome ? 'Salary / Income' : isSavings ? 'Transfer / Savings' : 'Direct Expense'
  } else {
    desc = desc.charAt(0).toUpperCase() + desc.slice(1)
  }

  // 8. Category Auto-suggestion
  const { category } = suggestCategory(text + ' ' + desc)

  return {
    amount: amount || 0,
    type,
    description: desc,
    category,
    paymentMethod,
    date,
    rawText: text,
  }
}
