/**
 * Real Conversational AI Engine powered by Google Gemini API
 * Provides deep financial reasoning, overspending analysis, tax optimization,
 * portfolio diagnosis, as well as general knowledge & weather with local zero-config fallback.
 */

import { supabase } from '../lib/supabaseClient.js'

// Provider credentials are intentionally never stored in the browser.

export const getGeminiApiKey = () => ''
export const saveGeminiApiKey = () => false

/**
 * Builds an enriched system prompt with live financial context
 */
export function buildSystemPrompt(context = {}) {
  const {
    netWorth = null,
    investedAmount = null,
    currentPortfolio = null,
    monthlyIncome = null,
    monthlyExpense = null,
    upcomingBills = [],
    recentTransactions = []
  } = context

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

  return `You are Manoj's Personal Elite AI Financial Advisor & Wealth Copilot.
You have direct, real-time access to Manoj's actual financial telemetry:
- Net Worth: ${formatTelemetry(netWorth)}
- Monthly Take-Home Income: ${formatTelemetry(monthlyIncome)}
- This Month's Expenses: ${formatTelemetry(monthlyExpense)}
- Mutual Funds Invested: ${formatTelemetry(investedAmount)} (Current Value: ${formatTelemetry(currentPortfolio)})
- Upcoming Bills: ${billSummary}
- Recent Spends: ${recentTxnSummary || 'None recorded yet'}

Guidelines for your responses:
1. Speak directly to Manoj with concise, high-impact intelligence grounded strictly in the telemetry above. Never hallucinate amounts or transactions.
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
 * Executes a query against Gemini API with automatic model cascading
 */
export async function queryGeminiAi(userPrompt, context = {}) {
  try {
    if (!supabase?.functions) {
      throw new Error('Supabase AI gateway is not configured in this environment.')
    }
    const { data, error } = await supabase.functions.invoke('ai-gateway', {
      body: {
        prompt: userPrompt,
        systemInstruction: buildSystemPrompt(context),
        maxOutputTokens: 450,
        temperature: 0.5,
      },
    })
    if (error || !data?.text) throw new Error(error?.message || data?.error || 'AI request failed')
    return {
      success: true,
      text: data.text.trim(),
      speechText: data.text.replace(/[*_#`]/g, ''),
    }
  } catch (err) {
    return { success: false, text: null, error: err.message || 'AI request failed' }
  }
}
