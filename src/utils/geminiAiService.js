/**
 * Real Conversational AI Engine powered by Google Gemini API
 * Provides deep financial reasoning, overspending analysis, tax optimization,
 * portfolio diagnosis, as well as general knowledge & weather with local zero-config fallback.
 */

import { supabase } from '../lib/supabaseClient.js'
import { isAiPrivacyConsentEnabled } from './aiPrivacy.js'

// Provider credentials are intentionally never stored in the browser.

export const getGeminiApiKey = () => ''
export const saveGeminiApiKey = () => false

/**
 * Builds an enriched system prompt with live financial context
 */
export function buildSystemPrompt(context = {}) {
  const {
    userName = 'there',
    netWorth = null,
    investedAmount = null,
    currentPortfolio = null,
    monthlyIncome = null,
    monthlyExpense = null,
    upcomingBills = [],
    recentTransactions = []
  } = context

  const safeName = (typeof userName === 'string' && userName.trim()) ? userName.trim() : 'there'
  const introLine = safeName === 'there'
    ? "You are the user's Personal Elite AI Financial Advisor & Wealth Copilot.\nYou have direct, real-time access to the user's actual financial telemetry:"
    : `You are ${safeName}'s Personal Elite AI Financial Advisor & Wealth Copilot.\nYou have direct, real-time access to ${safeName}'s actual financial telemetry:`

  const formatTelemetry = (val) =>
    typeof val === 'number' ? `₹${Number(val).toLocaleString('en-IN')}` : 'Not recorded yet'

  const billSummary = (upcomingBills || [])
    .slice(0, 5)
    .map(b => `${b.name || 'Bill'}: ₹${Number(b.amount || 0).toLocaleString('en-IN')} due day ${b.due_day}`)
    .join(', ') || 'No pending bills'

  const recentTxnSummary = (recentTransactions || [])
    .slice(0, 8)
    .map(t => `${t.date || ''} - ${t.note || 'Expense'}: ₹${Number(t.amount || 0)} (${t.type || 'expense'})`)
    .join('; ')

  return `${introLine}
- Net Worth: ${formatTelemetry(netWorth)}
- Monthly Take-Home Income: ${formatTelemetry(monthlyIncome)}
- This Month's Expenses: ${formatTelemetry(monthlyExpense)}
- Mutual Funds Invested: ${formatTelemetry(investedAmount)} (Current Value: ${formatTelemetry(currentPortfolio)})
- Upcoming Bills: ${billSummary}
- Recent Spends: ${recentTxnSummary || 'None recorded yet'}

Guidelines for your responses:
1. Speak directly to ${safeName === 'there' ? 'the user' : safeName} with concise, high-impact intelligence grounded strictly in the telemetry above. Never hallucinate amounts or transactions.
2. If the user asks to add, record, or log an expense or income, you MUST format your proposal in a markdown JSON block:
\`\`\`json
{
  "action": "PROPOSE_TRANSACTION",
  "data": {
    "type": "expense",
    "amount": 0,
    "note": "description",
    "date": "YYYY-MM-DD",
    "category": "suggested category"
  }
}
\`\`\`
State clearly that user confirmation is required before it is saved.
3. Keep conversational responses under 3-4 crisp sentences suitable for fast reading and voice speech synthesis.
4. Format currency in Indian Rupees (₹).`
}

/**
 * Extracts an AI proposed transaction from response text if present
 */
export function parseProposedTransaction(text) {
  if (!text || typeof text !== 'string') return null
  const match = text.match(/```json\s*([\s\S]*?)\s*```/)
  if (!match) return null
  try {
    const parsed = JSON.parse(match[1])
    if (parsed.action === 'PROPOSE_TRANSACTION' && parsed.data && parsed.data.amount > 0) {
      return parsed
    }
  } catch {}
  return null
}

/**
 * Extracts structured availability info from Supabase Edge Function errors
 */
export function classifyEdgeFunctionError(error, data) {
  const status = error?.context?.status || error?.status || data?.status || null
  const rawMessage = error?.message || data?.error || 'AI service is currently unavailable.'
  const lower = String(rawMessage).toLowerCase()
  const isEdgeUnavailable =
    status === 404 ||
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504 ||
    error?.name === 'FunctionsHttpError' ||
    error?.name === 'FunctionsFetchError' ||
    error?.name === 'FunctionsRelayError' ||
    lower.includes('edge function') ||
    lower.includes('not configured') ||
    lower.includes('failed to send a request') ||
    lower.includes('404')

  let friendlyMessage = rawMessage
  if (status === 404) {
    friendlyMessage = 'AI Edge Function (ai-gateway) is not deployed (404).'
  } else if (status && status >= 500) {
    friendlyMessage = `AI Edge Function encountered a server error (${status}).`
  } else if (isEdgeUnavailable && !lower.includes('not configured')) {
    friendlyMessage = 'AI Edge Function (ai-gateway) is currently unreachable.'
  }

  return { status, message: friendlyMessage, isEdgeUnavailable }
}

/**
 * Executes a query against Gemini API with automatic model cascading
 */
export async function queryGeminiAi(userPrompt, context = {}) {
  try {
    if (!supabase?.functions) {
      return {
        success: false,
        text: null,
        error: 'Supabase AI gateway is not configured in this environment.',
        isEdgeUnavailable: true,
        status: null,
      }
    }
    const allowContext = isAiPrivacyConsentEnabled()
    const systemInstruction = allowContext
      ? buildSystemPrompt(context)
      : 'You are a helpful Personal Finance Assistant. Answer only using general financial guidance and do not fabricate user balances or transactions (user financial context sharing is disabled in Settings).'
    const { data, error } = await supabase.functions.invoke('ai-gateway', {
      body: {
        prompt: userPrompt,
        systemInstruction,
        maxOutputTokens: 450,
        temperature: 0.5,
      },
    })
    if (error || !data?.text) {
      const classified = classifyEdgeFunctionError(error, data)
      return {
        success: false,
        text: null,
        error: classified.message,
        isEdgeUnavailable: classified.isEdgeUnavailable,
        status: classified.status,
      }
    }
    return {
      success: true,
      text: data.text.trim(),
      speechText: data.text.replace(/[*_#`]/g, ''),
      isEdgeUnavailable: false,
    }
  } catch (err) {
    const classified = classifyEdgeFunctionError(err, null)
    return {
      success: false,
      text: null,
      error: classified.message,
      isEdgeUnavailable: classified.isEdgeUnavailable,
      status: classified.status,
    }
  }
}
