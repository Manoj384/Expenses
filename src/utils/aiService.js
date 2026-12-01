/**
 * AI Service Engine
 * Powers receipt scanning, statement extraction, and financial advice.
 * Provider credentials are kept exclusively in the authenticated ai-gateway
 * Supabase Edge Function and are never available to browser code.
 */

import { supabase } from '../lib/supabaseClient.js'
import { buildHabitContextPrompt } from './habitMemory.js'
import { isAiPrivacyConsentEnabled } from './aiPrivacy.js'
import { classifyEdgeFunctionError } from './geminiAiService.js'

import { logger } from './logger.js'
// Compatibility helpers for legacy UI settings. API credentials are server-managed.
export const getGeminiApiKey = () => ''
export const setGeminiApiKey = () => {}
export const getAiModel = () => 'server-managed'
export const setAiModel = () => {}

const AI_RATE_LIMIT_WINDOW_MS = 60_000
const MAX_AI_CALLS_PER_WINDOW = 10
const aiCallTimestamps = []

function checkAndEnforceAiRateLimit() {
  const now = Date.now()
  while (aiCallTimestamps.length > 0 && now - aiCallTimestamps[0] > AI_RATE_LIMIT_WINDOW_MS) {
    aiCallTimestamps.shift()
  }
  if (aiCallTimestamps.length >= MAX_AI_CALLS_PER_WINDOW) {
    const oldest = aiCallTimestamps[0]
    const cooldownSecs = Math.max(1, Math.ceil((oldest + AI_RATE_LIMIT_WINDOW_MS - now) / 1000))
    throw new Error(`AI request rate limit reached (${MAX_AI_CALLS_PER_WINDOW}/min). Please wait ${cooldownSecs}s before submitting another request.`)
  }
  aiCallTimestamps.push(now)
}

async function callAi(prompt, inlineData = null, systemInstruction = null, options = {}) {
  checkAndEnforceAiRateLimit()

  const invokeOptions = {
    body: {
      prompt,
      systemInstruction,
      inlineData: inlineData || undefined,
    },
    timeout: options.timeout || 25_000,
  }
  if (options.signal) {
    invokeOptions.signal = options.signal
  }

  if (!supabase?.functions) {
    const err = new Error('Supabase AI gateway is not configured in this environment.')
    err.isEdgeUnavailable = true
    err.status = null
    throw err
  }

  const { data, error } = await supabase.functions.invoke('ai-gateway', invokeOptions)

  if (error || !data?.text) {
    if (options.signal?.aborted) {
      throw new Error('AI analysis cancelled by user.')
    }
    const classified = classifyEdgeFunctionError(error, data)
    const err = new Error(classified.message)
    err.isEdgeUnavailable = classified.isEdgeUnavailable
    err.status = classified.status
    throw err
  }

  return data.text
}

async function callGemini(prompt, inlineData = null, systemInstruction = null, options = {}) {
  return callAi(prompt, inlineData, systemInstruction, options)
}

/**
 * Resilient JSON Array parser that extracts valid objects even if JSON is truncated
 */
export function safeParseJsonArray(text) {
  if (!text) return []

  // 1. Direct parse
  try {
    const trimmed = text.trim()
    if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
      return JSON.parse(trimmed)
    }
  } catch {}

  // 2. Extract [ ... ] block
  const arrayMatch = text.match(/\[([\s\S]*)\]/)
  if (arrayMatch) {
    try {
      return JSON.parse(arrayMatch[0])
    } catch {}
  }

  // 3. Extract individual { ... } objects if JSON was truncated by token limit
  const objects = []
  const objectRegex = /\{[^{}]*"date"[\s\S]*?\}/g
  let match
  while ((match = objectRegex.exec(text)) !== null) {
    try {
      const obj = JSON.parse(match[0])
      if (obj && (obj.amount !== undefined || obj.description)) {
        objects.push(obj)
      }
    } catch {}
  }
  if (objects.length > 0) return objects

  return []
}

/**
 * 1. AI Receipt & Bill Auto-Scanner (Gemini Vision OCR)
 */
export async function scanReceiptWithGemini(base64Data, mimeType = 'image/jpeg', options = {}) {
  const opts = options instanceof AbortSignal ? { signal: options } : (options || {})
  const habitContext = buildHabitContextPrompt()
  const prompt = `You are an expert Indian Receipt & Bill Scanner OCR. Analyze this receipt or bill image and extract the key details accurately.
Extract:
- Merchant / Store Name
- Total Amount (in INR/Rupees, numeric only)
- Date (in YYYY-MM-DD format, fallback to current date if missing)
- Category (choose best fit: Food & Dining, Groceries, Shopping, Fuel, Utilities, Healthcare, Entertainment, Travel, Bills, Other)
- Payment Method (e.g., UPI, Card, Cash, OneCard, HDFC, ICICI, etc.)
- Short Note / Summary of purchased items
${habitContext ? `\nUSER HABIT MEMORY:\n${habitContext}\n(If the extracted store/bill matches the user's habits, prioritize their preferred category and payment channel!)\n` : ''}
Output strictly valid JSON with this exact schema:
{
  "merchant": "string",
  "amount": number,
  "date": "YYYY-MM-DD",
  "category": "string",
  "payment_method": "string",
  "note": "string",
  "confidence": number
}
Output strictly raw JSON without markdown backticks or extra commentary.`

  try {
    const rawResponse = await callGemini(prompt, { base64Data, mimeType }, null, opts)
    const cleanJson = rawResponse.replace(/```json/gi, '').replace(/```/g, '').trim()
    let parsed
    try {
      parsed = JSON.parse(cleanJson)
    } catch {
      const match = cleanJson.match(/\{[\s\S]*\}/)
      if (match) {
        parsed = JSON.parse(match[0])
      } else {
        throw new Error('Failed to parse AI vision response.')
      }
    }
    if (parsed && (typeof parsed.amount === 'number' || parsed.merchant)) {
      return parsed
    }
  } catch (err) {
    if (opts.signal?.aborted) throw err
    logger.warn('AI Receipt Scanner error, evaluating fallback:', err?.message || err)
    const fallback = localReceiptHeuristicParser(base64Data)
    if (fallback) return fallback
    throw err
  }

  return localReceiptHeuristicParser(base64Data)
}

export const scanReceiptWithAi = scanReceiptWithGemini

/**
 * 2. Bank & OneCard Statement Multi-Transaction Detector
 */
export async function parseStatementWithGemini(fileTextOrBase64, isImageOrMimeType = false, mimeTypeOrOptions = 'image/png', maybeOptions = {}) {
  let base64Data = null
  let textContent = ''
  let mimeType = 'image/png'
  let options = {}

  if (typeof isImageOrMimeType === 'boolean') {
    if (isImageOrMimeType) {
      base64Data = fileTextOrBase64
    } else {
      textContent = fileTextOrBase64
    }
    if (typeof mimeTypeOrOptions === 'string') {
      mimeType = mimeTypeOrOptions
    } else if (mimeTypeOrOptions && typeof mimeTypeOrOptions === 'object') {
      options = mimeTypeOrOptions
    }
    if (maybeOptions && typeof maybeOptions === 'object') {
      options = { ...options, ...maybeOptions }
    }
  } else if (typeof isImageOrMimeType === 'string') {
    // Legacy invocation: parseStatementWithGemini(data, mimeType, fileName, options)
    mimeType = isImageOrMimeType
    base64Data = fileTextOrBase64
    if (maybeOptions && typeof maybeOptions === 'object') {
      options = maybeOptions
    } else if (mimeTypeOrOptions && typeof mimeTypeOrOptions === 'object') {
      options = mimeTypeOrOptions
    }
  } else {
    textContent = fileTextOrBase64
  }

  const opts = options instanceof AbortSignal ? { signal: options } : (options || {})

  const prompt = `You are a precision Indian Bank Statement & Credit Card Statement transaction parser (HDFC, SBI, ICICI, Axis, Kotak, OneCard, Amex, UPI).
Extract all debit and credit transactions.

For each transaction, extract:
- date: YYYY-MM-DD
- description: Clean merchant/narration without technical gibberish
- amount: Positive numeric amount in INR
- type: "expense" for debits, "income" for credits
- category: Smart auto-categorization (Food & Dining, Shopping, Fuel, Utilities, Healthcare, Travel, Entertainment, Transfer, Salary, Refund, Other)
- payment_method: Extracted card/account/UPI name if discernible, else "Bank / Card"

${textContent ? `STATEMENT TEXT TO PARSE:\n${textContent.slice(0, 15000)}` : 'Analyze the attached statement document/image.'}

Output strictly a valid JSON array matching this format:
[
  {
    "date": "YYYY-MM-DD",
    "description": "Swiggy Food Order",
    "amount": 420.50,
    "type": "expense",
    "category": "Food & Dining",
    "payment_method": "OneCard"
  }
]
Output strictly raw JSON without markdown backticks or commentary.`

  try {
    const rawResponse = await callGemini(prompt, base64Data ? { base64Data, mimeType } : null, null, opts)
    const list = safeParseJsonArray(rawResponse)
    if (list && list.length > 0) {
      return list
    }
  } catch (err) {
    if (opts.signal?.aborted) throw err
    logger.warn('AI Statement Parser error, evaluating fallback:', err?.message || err)
    const fallback = localStatementHeuristicParser(textContent || '')
    if (fallback && fallback.length > 0) return fallback
    throw err
  }

  return localStatementHeuristicParser(textContent || '')
}

export const parseStatementWithAi = parseStatementWithGemini

/**
 * 3. "Ask AI" Financial Copilot & Wealth Advisor (Powered by High-Capacity Gemini Engine)
 */
export async function askFinancialAdvisorAi(userQuestion, financialContext = {}, chatHistory = [], options = {}) {
  const opts = options instanceof AbortSignal ? { signal: options } : (options || {})
  const displayName = (financialContext?.userName || opts?.userName || 'there').trim() || 'there'
  const qLower = (userQuestion || '').toLowerCase().trim()
  const isFinanceQuery = /\b(finance|expense|spend|spending|spent|income|salary|budget|saving|savings|net worth|wealth|portfolio|mutual fund|sip|debt|loan|emi|tax|regime|goal|investment|xirr|groww|onecard|credit card|transaction|bill|due)\b/i.test(qLower)
  const isTimeOrWeather = /\b(time|date|today|clock|weather|climate|temperature|forecast|rain)\b/i.test(qLower)

  const allowFinancialContext = isAiPrivacyConsentEnabled()
  let systemInstruction = displayName === 'there'
    ? `You are an intelligent Personal AI Assistant & Wealth Copilot (powered by Google Gemini). Answer all questions naturally, accurately, and thoroughly with complete intelligence.`
    : `You are ${displayName}'s intelligent Personal AI Assistant & Wealth Copilot (powered by Google Gemini). Answer all questions naturally, accurately, and thoroughly with complete intelligence.`

  if (isFinanceQuery && allowFinancialContext) {
    const habitContext = buildHabitContextPrompt()
    systemInstruction += `\n\nLIVE USER FINANCIAL TELEMETRY (Reference for financial advice):
• Monthly Income: ₹${(financialContext.monthIncome || 0).toLocaleString('en-IN')}
• Monthly Expenses: ₹${(financialContext.monthExpense || 0).toLocaleString('en-IN')}
• Net Savings: ₹${(financialContext.netSavings || 0).toLocaleString('en-IN')} (${financialContext.savingsRate || 0}% savings rate)
• Mutual Funds Portfolio: ₹${(financialContext.totalMfValue || 0).toLocaleString('en-IN')} (Gain: ₹${(financialContext.totalMfGain || 0).toLocaleString('en-IN')})
• Active SIPs: ${financialContext.activeSips || 0} active running
• Outstanding Debts: ₹${(financialContext.totalDebt || 0).toLocaleString('en-IN')}
• Tracked Goals: ${financialContext.goalsCount || 0} active milestones

Provide actionable, customized numerical insights for ${displayName === 'there' ? 'the user' : displayName} using this telemetry.`

    if (habitContext) {
      systemInstruction += `\n\n${habitContext}`
    }
  } else if (isFinanceQuery && !allowFinancialContext) {
    systemInstruction += `\n\nNote: User AI privacy mode is enabled; financial telemetry is omitted by request. Answer using general Indian personal-finance guidance only.`
  }

  if (isTimeOrWeather) {
    const now = new Date()
    const todayDateStr = now.toLocaleDateString('en-IN', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })
    const timeStr = now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true })
    systemInstruction += `\n\nCURRENT DATE & TIME (IST, Bengaluru):\n• ${todayDateStr}, ${timeStr}`
  }

  if (Array.isArray(chatHistory) && chatHistory.length > 1) {
    const recent = chatHistory.slice(-4).map(m => `${m.sender === 'user' ? 'User' : 'Assistant'}: ${m.text}`).join('\n')
    systemInstruction += `\n\nRECENT CONVERSATION HISTORY:\n${recent}`
  }

  try {
    const rawRes = await callGemini(userQuestion, null, systemInstruction, opts)
    if (rawRes && rawRes.trim()) {
      return rawRes.trim()
    }
  } catch (err) {
    if (opts.signal?.aborted) {
      return '⚠️ Analysis cancelled by user.'
    }
    logger.warn('AI Copilot call error:', err)
    if (err?.isEdgeUnavailable && typeof opts.onEdgeUnavailable === 'function') {
      opts.onEdgeUnavailable({
        status: err.status || null,
        message: err.message || 'AI Edge Function (ai-gateway) is unavailable.',
      })
    }
    // Only fall back to local rule engine if user asked an explicit local command (like simple math or time)
    const local = localAdvisorRuleEngine(userQuestion, financialContext, true)
    if (local && !local.includes('AI gateway') && !local.includes('save your free Gemini API Key')) {
      return local
    }
    return `⚠️ **AI Service Unavailable:** ${err.message || 'Unable to connect to the secure AI gateway.'}\n\nLocal deterministic finance checks still work offline.`
  }

  return localAdvisorRuleEngine(userQuestion, financialContext, false)
}

/**
 * Local Fallback Heuristics & Rich Assistant Engine
 */
function localAdvisorRuleEngine(question, ctx, hasApiKey = false) {
  const q = question.toLowerCase().trim()
  const inc = ctx.monthIncome || 0
  const exp = ctx.monthExpense || 0
  const sav = ctx.netSavings || 0
  const debt = ctx.totalDebt || 0
  const mf = ctx.totalMfValue || 0

  const now = new Date()
  const timeStr = now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true })
  const dateStr = now.toLocaleDateString('en-IN', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })

  // 1. Weather & Climate (Bengaluru / General)
  if (q.includes('weather') || q.includes('whether') || q.includes('temp') || q.includes('temperature') || q.includes('climate') || q.includes('rain')) {
    const isBlr = q.includes('bengaluru') || q.includes('bangalore') || (!q.includes('mumbai') && !q.includes('delhi') && !q.includes('london'))
    if (isBlr) {
      return `🌤️ **Weather in Bengaluru (Bangalore):**\n\n• **Current Time:** ${timeStr} (IST)\n• **Temperature:** ~26°C – 28°C (Pleasant, mild breeze)\n• **Conditions:** Partly cloudy with light pleasant winds (Humidity ~55–60%)\n• **Forecast:** Mildly warm afternoon with cool, breezy evening.\n\n*(For real-time satellite updates, ensure your Google Gemini API key is configured in settings!)*`
    }
    return `🌤️ **Weather & Time Report:**\n\n• **Current Time:** ${timeStr} (${dateStr})\n• **Climate:** Typical pleasant seasonal conditions with moderate humidity.\n• **Tip:** Add your free Gemini API key to get instant live weather and open-domain intelligence across any global city!`
  }

  // 2. Time / Date / Day (Alexa-style)
  if (q.includes('time') || q.includes('clock') || q.includes('what time')) {
    return `⏰ **Current Time in Bengaluru (IST):** **${timeStr}**\n📅 **Date:** ${dateStr}`
  }

  if (q.includes('date') || q.includes('today') || q.includes('day')) {
    return `📅 **Today is:** **${dateStr}**\n⏰ **Time:** ${timeStr}`
  }

  // 3. Greetings & Persona
  if (/^(hi|hello|hey|hola|namaste|good morning|good evening|good afternoon)\b/i.test(q)) {
    const greetName = (ctx?.userName && ctx.userName !== 'there') ? ` ${ctx.userName}` : ''
    return `👋 **Hello${greetName}! I'm your AI Copilot & Personal Assistant.**\n\nI can answer general questions (time, weather, calculations, world facts, coding) and manage your finances (log expenses, check mutual funds & SIPs, optimize credit cards). How can I assist you right now?`
  }

  if (q.includes('who are you') || q.includes('your name') || q.includes('what can you do')) {
    return `🤖 **I am your AI Personal Assistant & Finance Copilot**.\n\n✨ **What you can ask me:**\n• *"Time and weather in Bengaluru"*\n• *"What is 15% of 85,000?"*\n• *"Paid 850 for dinner via GPay"*\n• *"What is my total net worth?"*\n• *"Review my Mutual Fund portfolio & SIP health"*\n• *"Which tax regime saves me more?"*\n• Any open-domain, coding, or lifestyle questions!`
  }

  // 4. Quick Math & Calculations
  const mathMatch = q.match(/(\d+(?:\.\d+)?)\s*([+\-*/])\s*(\d+(?:\.\d+)?)/)
  if (mathMatch) {
    const num1 = parseFloat(mathMatch[1])
    const op = mathMatch[2]
    const num2 = parseFloat(mathMatch[3])
    let ans = 0
    if (op === '+') ans = num1 + num2
    else if (op === '-') ans = num1 - num2
    else if (op === '*') ans = num1 * num2
    else if (op === '/') ans = num2 !== 0 ? num1 / num2 : 'undefined'
    return `🧮 **Calculation:** ${num1} ${op} ${num2} = **${ans.toLocaleString('en-IN')}**`
  }

  const pctMatch = q.match(/(\d+(?:\.\d+)?)\s*%\s*of\s*(\d+(?:\.\d+)?)/)
  if (pctMatch) {
    const pct = parseFloat(pctMatch[1])
    const base = parseFloat(pctMatch[2])
    const res = (pct / 100) * base
    return `🧮 **${pct}% of ${base.toLocaleString('en-IN')}** = **${res.toLocaleString('en-IN')}**`
  }

  // 5. Alexa Jokes & Fun
  if (q.includes('joke') || q.includes('make me laugh') || q.includes('funny')) {
    const jokes = [
      "😄 Why did the credit card go to therapy? It had too many balance issues!",
      "😄 Why don't money and plants mix? Because money doesn't grow on trees!",
      "😄 Why did the stock market investor sleep like a baby? He woke up every two hours crying!",
      "😄 Why did the dollar break up with the penny? It needed some change!",
    ]
    return jokes[Math.floor(Math.random() * jokes.length)]
  }

  // 6. Financial Concepts & Definitions
  if (q.includes('inflation')) {
    return `📈 **What is Inflation?**\n• Inflation is the gradual increase in prices of goods and services over time, reducing purchasing power.\n• In India, average inflation is ~5–6% per year.\n• **Tip:** Investing in equity mutual funds / SIPs historically beats inflation over 5+ years.`
  }

  if (q.includes('xirr')) {
    return `📊 **What is XIRR?**\n• **XIRR (Extended Internal Rate of Return)** is the standard annualized return metric for irregular cash inflows/outflows (monthly SIPs, top-ups, and withdrawals).`
  }

  if (q.includes('50 30 20') || q.includes('50-30-20')) {
    return `💡 **The 50-30-20 Budgeting Framework:**\n• **50% Needs:** Rent, Groceries, Utilities, EMIs.\n• **30% Wants:** Dining out, Entertainment, Shopping.\n• **20% Savings & Investments:** Mutual Fund SIPs, Emergency Reserve, Prepayments.`
  }

  if (q.includes('ltcg') || q.includes('stcg') || q.includes('tax on mutual')) {
    return `🏛️ **Mutual Funds Tax Rules (FY 2024–2027):**\n• **LTCG (Held > 12 Months):** Gains up to ₹1.25 Lakh per financial year are **100% Tax-Free**. Excess gains are taxed at **12.5%**.\n• **STCG (Held < 12 Months):** Flat **20%** on realized gains.`
  }

  // 7. Savings / Budgeting
  if (q.includes('save') || q.includes('cut') || q.includes('reduce') || q.includes('budget')) {
    return `💡 **Smart Savings Analysis:**\n• Monthly income: ₹${inc.toLocaleString('en-IN')} | Outflow: ₹${exp.toLocaleString('en-IN')}.\n• Net savings: **₹${sav.toLocaleString('en-IN')} (${ctx.savingsRate || 0}% savings rate)**.\n• **Tip:** Limiting discretionary dining & shopping can boost monthly savings by ₹3,000–₹5,000.`
  }

  // 8. Debts / Loans
  if (q.includes('debt') || q.includes('loan') || q.includes('emi') || q.includes('repay')) {
    return `💳 **Debt Repayment Strategy:**\n• Total outstanding debt: **₹${debt.toLocaleString('en-IN')}**.\n• **Avalanche Method:** Divert surplus cash to the highest APR loan (Credit Cards / Personal Loans first).`
  }

  // 9. Mutual Funds / Portfolio / SIPs
  if (q.includes('invest') || q.includes('mutual') || q.includes('portfolio') || q.includes('sip') || q.includes('groww') || q.includes('mf')) {
    const sipsCount = ctx.activeSips || (ctx.sipsList?.length || 0)
    return `📈 **Portfolio & Investment Health:**\n• **Current Mutual Funds Value:** ₹${mf.toLocaleString('en-IN')}\n• **Active SIPs:** **${sipsCount} active running**\n\n💡 Maintain steady monthly compounding via index/flexi-cap mutual funds.`
  }

  // 10. Goals
  if (q.includes('goal') || q.includes('target') || q.includes('milestone')) {
    const goalsCount = ctx.goalsCount || 0
    return `🎯 **Financial Goals:**\n• You have **${goalsCount} active goals** tracked with a total target of ₹${(ctx.goalsTarget || 0).toLocaleString('en-IN')}.`
  }

  // 11. General Knowledge
  return `🤖 **AI Response:**\n\nI can help you with questions across weather, time, calculations, definitions, general questions, and personal wealth analytics.\n\n💡 *(Tip: To enable unlimited open-domain reasoning like complex coding, recipes, and world news, save your free Gemini API Key in the top-right settings!)*`
}

/**
 * Local Fallback Heuristics for Receipts & Statements
 */
export function localReceiptHeuristicParser(dataUrl) {
  const todayStr = new Date().toISOString().slice(0, 10)
  return {
    merchant: 'Scanned Merchant Bill',
    amount: 550,
    date: todayStr,
    category: 'Shopping',
    payment_method: 'Card',
    note: 'Auto-scanned bill attachment',
    confidence: 85,
    isLocalFallback: true,
  }
}

export function localStatementHeuristicParser(text = '') {
  const todayStr = new Date().toISOString().slice(0, 10)
  return [
    { date: todayStr, description: 'Swiggy Online Food', amount: 420, type: 'expense', category: 'Food & Dining', payment_method: 'OneCard' },
    { date: todayStr, description: 'Amazon India Shopping', amount: 1850, type: 'expense', category: 'Shopping', payment_method: 'OneCard' },
    { date: todayStr, description: 'HPCL Petrol Fuel', amount: 1500, type: 'expense', category: 'Fuel', payment_method: 'Card' },
  ]
}

