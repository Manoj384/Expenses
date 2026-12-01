import { useState, useEffect, useRef, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTheme } from '../context/ThemeContext'
import { parseAiAppCommand } from '../utils/aiCommandRouter'
import {
  Sparkles,
  Bot,
  Send,
  Mic,
  MicOff,
  X,
  Maximize2,
  Minimize2,
  Settings,
  Trash2,
  CheckCircle2,
  Plus,
  ArrowRight,
  TrendingUp,
  CreditCard,
  Calendar,
  Zap,
  HelpCircle,
  ShieldAlert,
  ChevronDown,
  ChevronUp,
} from 'lucide-react'
import { askFinancialAdvisorAi } from '../utils/aiService'
import { parseProposedTransaction } from '../utils/geminiAiService'
import { calculateOperatingSummary } from '../utils/financialMathCore'
import { parseVoiceExpense } from '../utils/voiceNlpParser'
import { formatCurrency } from '../utils/formatCurrency'
import { supabase } from '../lib/supabaseClient'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import TransactionConfirmationCard from './TransactionConfirmationCard'
import { isAiPrivacyConsentEnabled } from '../utils/aiPrivacy'
import { getOrFetchAiContext, invalidateAiContextCache } from '../utils/aiContextCache'
import { today, toLocalDateString, startOfMonth as getStartOfMonth, endOfMonth as getEndOfMonth } from '../utils/dateUtils'

import { logger } from '../utils/logger.js'
function parseSipTargetQuery(text) {
  const lower = text.toLowerCase()

  // 1. Extract Target Amount (e.g. 5 lakh, 5lakh, 1 crore, 50k, 500000)
  let target = 0
  const crMatch = lower.match(/([0-9.]+)\s*(?:cr|crore|crores)/)
  const lakhMatch = lower.match(/([0-9.]+)\s*(?:lakh|lakhs|lac|lacs|l\b)/)
  const kMatch = lower.match(/([0-9.]+)\s*(?:k|thousand)/)
  const numMatch = lower.match(/(?:rs\.?|inr|₹)?\s*([0-9,]+(?:\.[0-9]+)?)/)

  if (crMatch) {
    target = parseFloat(crMatch[1]) * 10000000
  } else if (lakhMatch) {
    target = parseFloat(lakhMatch[1]) * 100000
  } else if (kMatch) {
    target = parseFloat(kMatch[1]) * 1000
  } else if (numMatch) {
    const rawVal = parseFloat(numMatch[1].replace(/,/g, ''))
    if (rawVal >= 1000) target = rawVal
  }

  // 2. Extract Duration in Years or Months
  let years = 0
  const yearMatch = lower.match(/([0-9.]+)\s*(?:year|years|yr|yrs)/)
  const monthMatch = lower.match(/([0-9.]+)\s*(?:month|months|mo|mos)/)

  if (yearMatch) {
    years = parseFloat(yearMatch[1])
  } else if (monthMatch) {
    years = parseFloat(monthMatch[1]) / 12
  }

  if (target > 0 && years > 0) {
    return { target, years }
  }
  return null
}

function calculateReverseSip(target, years) {
  const months = Math.round(years * 12)
  const calcForRate = (annualRate) => {
    const r = annualRate / 1200
    const p = (target * r) / ((Math.pow(1 + r, months) - 1) * (1 + r))
    const monthlySip = Math.round(p)
    const totalInvested = monthlySip * months
    const totalGain = Math.max(0, target - totalInvested)
    return { monthlySip, totalInvested, totalGain }
  }

  const moderate = calcForRate(12)
  const aggressive = calcForRate(14)
  const conservative = calcForRate(10)

  return `🎯 **SIP Target Goal Calculator:**\n\n• **Target Corpus:** **₹${target.toLocaleString('en-IN')}**\n• **Timeframe:** **${years} Years (${months} months)**\n\n📌 **Recommended Monthly SIP (@ 12% p.a. Balanced Growth):**\n• **Monthly Investment:** **₹${moderate.monthlySip.toLocaleString('en-IN')} / month**\n• **Total You Will Invest:** ₹${moderate.totalInvested.toLocaleString('en-IN')}\n• **Estimated Wealth Gain:** **+₹${moderate.totalGain.toLocaleString('en-IN')}**\n\n📊 **Alternative Return Scenarios:**\n• **Aggressive Mid/Small Cap (@ 14% p.a.):** **₹${aggressive.monthlySip.toLocaleString('en-IN')} / month** (Gain: +₹${aggressive.totalGain.toLocaleString('en-IN')})\n• **Conservative Hybrid/Large Cap (@ 10% p.a.):** **₹${conservative.monthlySip.toLocaleString('en-IN')} / month** (Gain: +₹${conservative.totalGain.toLocaleString('en-IN')})\n\n💡 **Action Plan:** Setting up an automated monthly SIP of **₹${moderate.monthlySip.toLocaleString('en-IN')}** in a diversified Flexi Cap or Large & Mid Cap fund will comfortably reach your **₹${target.toLocaleString('en-IN')}** goal in ${years} years!`
}

function calculateForwardSip(monthlyAmt, years) {
  const months = Math.round(years * 12)
  const calcForRate = (annualRate) => {
    const r = annualRate / 1200
    const fv = monthlyAmt * ((Math.pow(1 + r, months) - 1) / r) * (1 + r)
    const finalValue = Math.round(fv)
    const totalInvested = monthlyAmt * months
    const totalGain = Math.max(0, finalValue - totalInvested)
    return { finalValue, totalInvested, totalGain }
  }

  const moderate = calcForRate(12)
  const aggressive = calcForRate(14)

  return `📈 **SIP Wealth Growth Calculator:**\n\n• **Monthly SIP:** **₹${monthlyAmt.toLocaleString('en-IN')} / month**\n• **Duration:** **${years} Years (${months} months)**\n• **Total Invested:** ₹${moderate.totalInvested.toLocaleString('en-IN')}\n\n🏆 **Expected Maturity Value (@ 12% p.a.):**\n• **Final Portfolio Value:** **₹${moderate.finalValue.toLocaleString('en-IN')}**\n• **Wealth Gain:** **+₹${moderate.totalGain.toLocaleString('en-IN')}** (+${Math.round((moderate.totalGain / moderate.totalInvested) * 100)}% gain)\n\n• **At 14% Aggressive Return:** **₹${aggressive.finalValue.toLocaleString('en-IN')}** (Gain: +₹${aggressive.totalGain.toLocaleString('en-IN')})`
}

const QUICK_PROMPTS = [
  { label: '🍔 Food Last Month', prompt: 'How much did I spend on food last month?' },
  { label: '📊 Month Comparison', prompt: 'Compare this month with last month' },
  { label: '🎯 Set Food Budget', prompt: 'Set Food budget to 8000' },
  { label: '🏆 Add Savings Goal', prompt: 'Create goal Emergency Fund target 200000' },
  { label: '🧾 Add Bill', prompt: 'Add bill WiFi 999 due day 10' },
  { label: '⛽ Log ₹450 Petrol', prompt: 'I spent ₹450 on petrol today' },
]

export default function AiChatbotWidget({ isEmbedded = false, initialPrompt = '' }) {
  const { user, displayName } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const { isDark, toggleTheme } = useTheme()
  const handledInitialPromptRef = useRef('')
  const [isOpen, setIsOpen] = useState(false)
  const [isExpanded, setIsExpanded] = useState(false)
  const [inputMessage, setInputMessage] = useState('')
  const [loading, setLoading] = useState(false)
  const [savingProposalId, setSavingProposalId] = useState(null)
  const [isListening, setIsListening] = useState(false)
  const [speechSupported, setSpeechSupported] = useState(true)
  const [showSettings, setShowSettings] = useState(false)
  const [edgeError, setEdgeError] = useState(null)
  const [financialContext, setFinancialContext] = useState({})
  const [chatHistory, setChatHistory] = useState(() => {
    try {
      const saved = localStorage.getItem('ft_ai_chat_history')
      if (saved) return JSON.parse(saved)
    } catch {}
    return [
      {
        id: 'welcome',
        sender: 'ai',
        text: '👋 **Hello! I am your AI Copilot & Voice Assistant** (like an intelligent Alexa for your finances and daily questions).\n\n✨ **What I can do:**\n• **General Queries:** Ask *"What time is it?"*, *"What is today\'s date?"*, *"Calculate 15% of 85,000"*\n• **Fast & Voice Expense Logging:** *"Spent ₹350 on petrol via GPay"*\n• **Live Portfolio & Spending:** *"Review my Mutual Fund portfolio"*, *"What did I spend on Food this month?"*\n\nHow can I help you today?',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      },
    ]
  })

  const messagesEndRef = useRef(null)
  const recognitionRef = useRef(null)

  // Sync chat history to localStorage
  useEffect(() => {
    try {
      localStorage.setItem('ft_ai_chat_history', JSON.stringify(chatHistory.slice(-30)))
    } catch {}
  }, [chatHistory])

  // Scroll to bottom of chat
  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }

  useEffect(() => {
    if (isOpen) {
      scrollToBottom()
    }
  }, [isOpen, chatHistory, loading])

  // Initialize Speech Recognition
  useEffect(() => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SpeechRecognition) {
      setSpeechSupported(false)
      return
    }

    const recognition = new SpeechRecognition()
    recognition.continuous = false
    recognition.interimResults = false
    recognition.lang = 'en-IN'

    recognition.onstart = () => {
      setIsListening(true)
    }

    recognition.onresult = (event) => {
      const transcript = event.results[0][0].transcript
      setInputMessage(transcript)
      setIsListening(false)
    }

    recognition.onerror = () => {
      setIsListening(false)
    }

    recognition.onend = () => {
      setIsListening(false)
    }

    recognitionRef.current = recognition
  }, [])

  // Listen for global open event & keyboard shortcut (Ctrl + J)
  useEffect(() => {
    const handleOpenEvent = () => setIsOpen(true)
    const handleKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'j') {
        e.preventDefault()
        setIsOpen((prev) => !prev)
      }
    }

    window.addEventListener('open-ai-chat', handleOpenEvent)
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('open-ai-chat', handleOpenEvent)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [])

  // Load Real-time Financial Context from Supabase (cached for 60s, invalidated on writes)
  const loadFinancialContext = useCallback(async (force = false) => {
    if (!user) return
    try {
      const { data: ctx } = await getOrFetchAiContext({
        userId: `widget_${user.id}`,
        force,
        fetcher: async () => {
          const now = new Date()
          const startOfMonth = getStartOfMonth(now)
          const endOfMonth = getEndOfMonth(now)
          const lastMonthStart = toLocalDateString(new Date(now.getFullYear(), now.getMonth() - 1, 1))
          const lastMonthEnd = toLocalDateString(new Date(now.getFullYear(), now.getMonth(), 0))

          // 1. Transactions (This Month + Last Month) & Categories
          const [{ data: txns }, { data: lastTxns }, { data: cats }] = await Promise.all([
            supabase
              .from('transactions')
              .select('*, categories(name)')
              .eq('user_id', user.id)
              .gte('date', startOfMonth)
              .lte('date', endOfMonth),
            supabase
              .from('transactions')
              .select('*, categories(name)')
              .eq('user_id', user.id)
              .gte('date', lastMonthStart)
              .lte('date', lastMonthEnd),
            supabase
              .from('categories')
              .select('id, name, type')
              .eq('user_id', user.id),
          ])

          const opSummary = calculateOperatingSummary({
            transactions: txns || [],
            categories: cats || [],
          })
          const lastOpSummary = calculateOperatingSummary({
            transactions: lastTxns || [],
            categories: cats || [],
          })

          const income = opSummary.totalIncome
          const expense = opSummary.operatingExpenses

          const catNameMap = new Map((cats || []).map((c) => [c.id, c.name]))
          const buildCatSpend = (list) => {
            const map = {}
            ;(list || []).forEach((t) => {
              if (t.type !== 'income' && t.type !== 'savings' && t.type !== 'transfer' && t.type !== 'investment') {
                const amt = Number(t.amount) || 0
                const cat = t.categories?.name || catNameMap.get(t.category_id) || 'Other'
                map[cat] = (map[cat] || 0) + amt
              }
            })
            return map
          }
          const categorySpend = buildCatSpend(txns)
          const lastMonthCategorySpend = buildCatSpend(lastTxns)

          // 2. Debts, SIPs, Mutual Funds, Goals in parallel
          const [{ data: debts }, { data: sipsData }, { data: mfsData }, { data: goalsData }] = await Promise.all([
            supabase.from('debts').select('*').eq('user_id', user.id),
            supabase.from('sips').select('*').eq('user_id', user.id).eq('active', true),
            supabase.from('mutual_funds').select('*').eq('user_id', user.id),
            supabase.from('goals').select('*').eq('user_id', user.id),
          ])

          let totalDebt = 0
          if (debts) {
            debts.forEach((d) => {
              totalDebt += Number(d.outstanding) || 0
            })
          }

          const sipsList = sipsData || []
          const mfList = mfsData || []

          let totalMfValue = 0
          let totalMfGain = 0
          mfList.forEach((mf) => {
            const curVal = Number(mf.current_value) || (Number(mf.units || 0) * Number(mf.current_nav || mf.nav || 0))
            const invVal = Number(mf.invested_amount) || (Number(mf.units || 0) * Number(mf.avg_nav || mf.nav || 0))
            totalMfValue += curVal
            totalMfGain += (curVal - invVal)
          })

          const goalsList = goalsData || []
          const goalsCount = goalsList.length
          const goalsTarget = goalsList.reduce((sum, g) => sum + (Number(g.target_amount) || 0), 0)

          const netSavings = income - expense
          const savingsRate = income > 0 ? Math.round((netSavings / income) * 100) : 0

          return {
            userName: displayName,
            monthIncome: income,
            monthExpense: expense,
            lastMonthIncome: lastOpSummary.totalIncome,
            lastMonthExpense: lastOpSummary.operatingExpenses,
            lastMonthCategorySpend,
            netSavings,
            savingsRate,
            totalDebt,
            activeSips: sipsList.length,
            sipsList,
            debtsList: debts || [],
            totalMfValue,
            totalMfGain,
            mfList,
            goalsCount,
            goalsTarget,
            goalsList,
            categorySpend,
            recentTxns: txns || [],
          }
        },
      })
      setFinancialContext(ctx)
    } catch (err) {
      logger.warn('Failed to load live AI financial context:', err)
    }
  }, [user, displayName])

  useEffect(() => {
    if (isOpen || isEmbedded) {
      loadFinancialContext()
    }
  }, [isOpen, isEmbedded, loadFinancialContext])

  const toggleMic = () => {
    if (!speechSupported) {
      toast.warning('Voice dictation is not supported in this browser. Please use Chrome/Edge.')
      return
    }

    if (isListening) {
      recognitionRef.current?.stop()
      setIsListening(false)
    } else {
      try {
        recognitionRef.current?.start()
      } catch {
        setIsListening(false)
      }
    }
  }

  // Deterministic, strictly DB-grounded answers for core financial questions
  const answerGroundedFinanceQuestion = (text, ctx) => {
    const q = text.toLowerCase().trim()

    // 1. "Show my total debt"
    if (/(total\s+debt|outstanding\s+debt|my\s+loans?|how\s+much\s+debt)/i.test(q) && !/additional|extra|pay\s+\d/i.test(q)) {
      const activeLoans = (ctx.debtsList || []).filter((d) => Number(d.outstanding || 0) > 0)
      if (activeLoans.length === 0) {
        return '✅ **Debt Summary:** You currently have **₹0** outstanding debt recorded in your database.'
      }
      const lines = activeLoans.map(
        (d) => `• **${d.name || 'Loan'}:** ${formatCurrency(d.outstanding)} (${d.interest_rate || 0}% APR, EMI: ${formatCurrency(d.emi || 0)})`
      )
      return `💳 **Your Outstanding Liabilities:**\n\n• **Total Debt:** **${formatCurrency(ctx.totalDebt || 0)}**\n\n${lines.join('\n')}`
    }

    // 2. "Compare this month with last month"
    if (/compare.*(this|current)\s+month.*last\s+month|last\s+month\s+vs\s+this\s+month/i.test(q)) {
      const curInc = ctx.monthIncome || 0
      const curExp = ctx.monthExpense || 0
      const lastInc = ctx.lastMonthIncome || 0
      const lastExp = ctx.lastMonthExpense || 0
      const expDiff = curExp - lastExp
      return `📊 **Month-over-Month Comparison (Verified DB Records):**\n\n• **This Month:** Income **${formatCurrency(curInc)}** · Expenses **${formatCurrency(curExp)}**\n• **Last Month:** Income **${formatCurrency(lastInc)}** · Expenses **${formatCurrency(lastExp)}**\n• **Spending Variance:** ${expDiff > 0 ? `+${formatCurrency(expDiff)} higher` : `${formatCurrency(Math.abs(expDiff))} lower`} than last month.`
    }

    // 3. "How much did I spend on [category] last month?"
    if (/how\s+much.*spend.*last\s+month|spent\s+on\s+.*last\s+month/i.test(q)) {
      const catMap = ctx.lastMonthCategorySpend || {}
      const entries = Object.entries(catMap)
      if (entries.length === 0) {
        return 'ℹ️ **Last Month Spending:** Zero operating expense records were found in your database for last month.'
      }
      const match = entries.find(([cat]) => q.includes(cat.toLowerCase()))
      if (match) {
        return `🧾 **Last Month ${match[0]} Spend:** You spent **${formatCurrency(match[1])}** on **${match[0]}** last month.`
      }
      const breakdown = entries
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([cat, amt]) => `• **${cat}:** ${formatCurrency(amt)}`)
        .join('\n')
      return `🧾 **Last Month Expense Breakdown (Total: ${formatCurrency(ctx.lastMonthExpense || 0)}):**\n\n${breakdown}`
    }

    // 4. "Can I afford a ₹X purchase this month?"
    const affordMatch = q.match(/can\s+i\s+afford\s+(?:a\s+)?(?:₹|rs\.?|inr)?\s*([0-9,]+)/i)
    if (affordMatch) {
      const purchaseAmt = parseFloat(affordMatch[1].replace(/,/g, '')) || 0
      const curSurplus = (ctx.monthIncome || 0) - (ctx.monthExpense || 0)
      const safetyBuffer = 5000
      const spendableMargin = curSurplus - safetyBuffer
      if (ctx.monthIncome === 0 && ctx.monthExpense === 0) {
        return `ℹ️ **Affordability Check:** No income or expense records are logged for this month yet, so affordability cannot be confirmed from your ledger.`
      }
      const canAfford = spendableMargin >= purchaseAmt
      return `${canAfford ? '✅' : '⚠️'} **Affordability Analysis for ${formatCurrency(purchaseAmt)}:**\n\n• **Current Month Income:** ${formatCurrency(ctx.monthIncome || 0)}\n• **Current Living Spend:** ${formatCurrency(ctx.monthExpense || 0)}\n• **Unspent Surplus:** ${formatCurrency(curSurplus)}\n• **Spendable Margin (after ₹5,000 buffer):** **${formatCurrency(spendableMargin)}**\n\n**Verdict:** ${
        canAfford
          ? `Yes — you have ${formatCurrency(spendableMargin - purchaseAmt)} left over after your ₹5,000 safety buffer.`
          : `Tight budget — this purchase exceeds your safe spendable margin by **${formatCurrency(Math.abs(spendableMargin - purchaseAmt))}**. Consider deferring or adjusting variable spending.`
      }`
    }

    // 5. "How much money can I save by [Month/December]?"
    const saveByMatch = q.match(/save\s+by\s+(january|february|march|april|may|june|july|august|september|october|november|december|year\s*end)/i)
    if (saveByMatch) {
      const months = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']
      const targetToken = saveByMatch[1].toLowerCase()
      const targetIdx = targetToken.includes('year') ? 11 : months.indexOf(targetToken)
      const curIdx = new Date().getMonth()
      const monthsRemaining = targetIdx >= curIdx ? (targetIdx - curIdx + 1) : (12 - curIdx + targetIdx + 1)
      const monthlyRate = Math.max(0, ctx.netSavings || 0)
      const projectedTotal = monthlyRate * monthsRemaining
      return `📈 **Projected Savings Forecast:**\n\n• **Current Monthly Net Surplus:** ${formatCurrency(monthlyRate)}/month\n• **Horizon (${monthsRemaining} month${monthsRemaining === 1 ? '' : 's'} including current month):** **${formatCurrency(projectedTotal)}**\n\n*Assumption: Deterministic projection assuming your current income (${formatCurrency(ctx.monthIncome || 0)}) and living expense pace (${formatCurrency(ctx.monthExpense || 0)}) continue steadily.*`
    }

    // 6. "If I pay an additional ₹X every month, how much earlier can I close this loan?"
    const extraPayMatch = q.match(/(?:pay|add|additional|extra)\s+(?:of\s+)?(?:₹|rs\.?|inr)?\s*([0-9,]+).*(?:loan|debt|earlier|close|payoff)/i)
    if (extraPayMatch) {
      const extraAmt = parseFloat(extraPayMatch[1].replace(/,/g, '')) || 0
      const activeLoans = (ctx.debtsList || []).filter((d) => Number(d.outstanding || 0) > 0)
      if (activeLoans.length === 0) {
        return '✅ **Loan Payoff Check:** You have ₹0 active debt recorded in your database.'
      }
      const primaryLoan = [...activeLoans].sort((a, b) => Number(b.outstanding) - Number(a.outstanding))[0]
      const principal = Number(primaryLoan.outstanding || 0)
      const apr = Number(primaryLoan.interest_rate || 10)
      const r = apr / 1200
      const baseEmi = Number(primaryLoan.emi || Math.max(1000, Math.round(principal * 0.03)))

      const simulateMonths = (monthlyPay) => {
        if (monthlyPay <= principal * r) return { months: 360, totalInterest: Math.round(principal * r * 360) }
        let bal = principal
        let m = 0
        let totalInt = 0
        while (bal > 0 && m < 360) {
          const interest = bal * r
          totalInt += interest
          bal = bal + interest - monthlyPay
          m += 1
        }
        return { months: m, totalInterest: Math.round(totalInt) }
      }

      const baseSim = simulateMonths(baseEmi)
      const accelSim = simulateMonths(baseEmi + extraAmt)
      const monthsSaved = Math.max(0, baseSim.months - accelSim.months)
      const interestSaved = Math.max(0, baseSim.totalInterest - accelSim.totalInterest)

      return `🚀 **Loan Prepayment Simulation (${primaryLoan.name || 'Primary Loan'}):**\n\n• **Current Balance:** ${formatCurrency(principal)} @ ${apr}% APR\n• **Baseline Payoff (${formatCurrency(baseEmi)}/mo):** ${baseSim.months} months\n• **With +${formatCurrency(extraAmt)}/mo (${formatCurrency(baseEmi + extraAmt)}/mo):** **${accelSim.months} months**\n• **Time Saved:** **${monthsSaved} months earlier**\n• **Total Interest Saved:** **${formatCurrency(interestSaved)}**`
    }

    return null
  }

  // Prepare proposed transaction, module creation, navigation, or grounded answer (NEVER writes without confirmation)
  const executeDatabaseIntent = async (text) => {
    if (!user || !text) return { handled: false }

    const appCmd = parseAiAppCommand(text)
    if (appCmd) {
      if (appCmd.kind === 'NAVIGATE') {
        navigate(appCmd.path)
        return {
          handled: true,
          text: `Opened **${appCmd.label}** (${appCmd.path}).`,
        }
      }
      if (appCmd.kind === 'THEME') {
        if ((appCmd.mode === 'dark' && !isDark) || (appCmd.mode === 'light' && isDark)) {
          toggleTheme()
        }
        return {
          handled: true,
          text: `Switched appearance to **${appCmd.mode === 'dark' ? 'Dark Theme' : 'Light Theme'}**.`,
        }
      }
      if (appCmd.kind === 'EVENT') {
        window.dispatchEvent(new CustomEvent(appCmd.eventName))
        return {
          handled: true,
          text: `Launched **${appCmd.label}**.`,
        }
      }
      if (appCmd.kind === 'PROPOSE_ACTION') {
        return {
          handled: true,
          proposal: {
            action: appCmd.action,
            data: appCmd.data,
          },
          text: `Ready to save this **${appCmd.action.replace('CREATE_', '').toLowerCase()}**. Review the details below and click **Confirm & Save**.`,
        }
      }
    }

    const groundedAnswer = answerGroundedFinanceQuestion(text, financialContext)
    if (groundedAnswer) {
      return {
        handled: true,
        text: groundedAnswer,
      }
    }

    const parsed = parseVoiceExpense(text)
    if (parsed && parsed.amount > 0) {
      try {
        const [catsRes, pmsRes] = await Promise.all([
          supabase.from('categories').select('id, name, type').eq('user_id', user.id),
          supabase.from('payment_methods').select('id, name, type').eq('user_id', user.id),
        ])

        const categories = catsRes.data || []
        const paymentMethods = pmsRes.data || []
        const targetType = parsed.type === 'income' ? 'income' : 'expense'

        let matchedCat = null
        if (categories.length > 0) {
          const catQuery = (parsed.category || '').toLowerCase().trim()
          matchedCat = categories.find((c) =>
            c.name.toLowerCase() === catQuery ||
            c.name.toLowerCase().includes(catQuery) ||
            catQuery.includes(c.name.toLowerCase())
          ) || categories.find((c) => c.type === targetType) || categories[0]
        }

        let matchedPm = null
        if (paymentMethods.length > 0) {
          const pmQuery = (parsed.paymentMethod || '').toLowerCase().trim()
          matchedPm = paymentMethods.find((pm) =>
            pm.name.toLowerCase() === pmQuery ||
            pm.name.toLowerCase().includes(pmQuery) ||
            pmQuery.includes(pm.name.toLowerCase()) ||
            pm.type.toLowerCase().includes(pmQuery)
          ) || paymentMethods[0]
        }

        const draftData = {
          type: targetType,
          amount: Number(parsed.amount),
          category: matchedCat?.name || parsed.category || 'Uncategorized',
          category_id: matchedCat?.id || null,
          paymentMethod: matchedPm?.name || parsed.paymentMethod || 'Default',
          payment_method_id: matchedPm?.id || null,
          note: parsed.description || 'AI Suggested Transaction',
          date: parsed.date || today(),
        }

        return {
          handled: true,
          proposal: {
            action: 'ADD_TRANSACTION',
            data: draftData,
          },
          text: 'I drafted a transaction from your message. Review the details below and click **Confirm & Add Transaction** to save it.',
        }
      } catch (dbErr) {
        logger.warn('Draft transaction prep failed:', dbErr)
      }
    }

    return { handled: false }
  }

  // Commit proposed action ONLY after explicit user approval
  const handleConfirmProposal = async (msgId, proposalData, actionType = 'ADD_TRANSACTION') => {
    if (!user || !proposalData) return
    setSavingProposalId(msgId)
    try {
      if (actionType === 'CREATE_BUDGET') {
        const { data: cats } = await supabase
          .from('categories')
          .select('id, name, type')
          .eq('user_id', user.id)
        const queryCat = (proposalData.category || '').toLowerCase()
        let matched = (cats || []).find(
          (c) =>
            c.type === 'expense' &&
            (c.name.toLowerCase().includes(queryCat) || queryCat.includes(c.name.toLowerCase()))
        )
        if (!matched) {
          const { data: newCat, error: catErr } = await supabase
            .from('categories')
            .insert({ user_id: user.id, name: proposalData.category || 'General', type: 'expense' })
            .select('id, name')
            .single()
          if (catErr) throw catErr
          matched = newCat
        }

        const { data: existingBudget } = await supabase
          .from('budgets')
          .select('id')
          .eq('user_id', user.id)
          .eq('category_id', matched.id)
          .maybeSingle()

        const { error: budgetErr } = existingBudget?.id
          ? await supabase
              .from('budgets')
              .update({ monthly_limit: Number(proposalData.monthly_limit) })
              .eq('id', existingBudget.id)
              .eq('user_id', user.id)
          : await supabase.from('budgets').insert({
              user_id: user.id,
              category_id: matched.id,
              monthly_limit: Number(proposalData.monthly_limit),
            })
        if (budgetErr) throw budgetErr
        toast.success(`Budget for ${matched.name} saved!`)
        setChatHistory((prev) =>
          prev.map((m) =>
            m.id === msgId
              ? {
                  ...m,
                  proposalConfirmed: true,
                  isAction: true,
                  transaction: {
                    description: `Budget: ${matched.name}`,
                    amount: proposalData.monthly_limit,
                    category: 'Budgets',
                  },
                }
              : m
          )
        )
        return
      }

      if (actionType === 'CREATE_GOAL') {
        const { error: goalErr } = await supabase.from('goals').insert({
          user_id: user.id,
          name: proposalData.name,
          target_amount: Number(proposalData.target_amount),
          saved_amount: 0,
        })
        if (goalErr) throw goalErr
        toast.success(`Goal "${proposalData.name}" created!`)
        setChatHistory((prev) =>
          prev.map((m) =>
            m.id === msgId
              ? {
                  ...m,
                  proposalConfirmed: true,
                  isAction: true,
                  transaction: {
                    description: `Goal: ${proposalData.name}`,
                    amount: proposalData.target_amount,
                    category: 'Savings Goals',
                  },
                }
              : m
          )
        )
        return
      }

      if (actionType === 'CREATE_BILL') {
        const { error: billErr } = await supabase.from('bills').insert({
          user_id: user.id,
          name: proposalData.name,
          amount: Number(proposalData.amount),
          due_day: Number(proposalData.due_day || 5),
          category: 'utilities',
          frequency: 'monthly',
          is_paid: false,
        })
        if (billErr) throw billErr
        toast.success(`Bill "${proposalData.name}" added!`)
        setChatHistory((prev) =>
          prev.map((m) =>
            m.id === msgId
              ? {
                  ...m,
                  proposalConfirmed: true,
                  isAction: true,
                  transaction: {
                    description: `Bill: ${proposalData.name}`,
                    amount: proposalData.amount,
                    category: `Due Day ${proposalData.due_day || 5}`,
                  },
                }
              : m
          )
        )
        return
      }

      if (actionType === 'CREATE_SIP') {
        const { error: sipErr } = await supabase.from('sips').insert({
          user_id: user.id,
          name: proposalData.name,
          amount: Number(proposalData.amount),
          frequency: proposalData.frequency || 'monthly',
          next_due_date: today(),
          active: true,
        })
        if (sipErr) throw sipErr
        toast.success(`SIP "${proposalData.name}" scheduled!`)
        setChatHistory((prev) =>
          prev.map((m) =>
            m.id === msgId
              ? {
                  ...m,
                  proposalConfirmed: true,
                  isAction: true,
                  transaction: {
                    description: `SIP: ${proposalData.name}`,
                    amount: proposalData.amount,
                    category: proposalData.frequency || 'monthly',
                  },
                }
              : m
          )
        )
        return
      }

      if (actionType === 'CREATE_DEBT') {
        const { error: debtErr } = await supabase.from('debts').insert({
          user_id: user.id,
          name: proposalData.name,
          type: 'borrowed',
          principal: Number(proposalData.outstanding),
          outstanding: Number(proposalData.outstanding),
          emi: Number(proposalData.emi || 0),
          status: 'active',
        })
        if (debtErr) throw debtErr
        toast.success(`Loan "${proposalData.name}" added!`)
        setChatHistory((prev) =>
          prev.map((m) =>
            m.id === msgId
              ? {
                  ...m,
                  proposalConfirmed: true,
                  isAction: true,
                  transaction: {
                    description: `Loan: ${proposalData.name}`,
                    amount: proposalData.outstanding,
                    category: 'Debts & Loans',
                  },
                }
              : m
          )
        )
        return
      }

      let categoryId = proposalData.category_id || null
      let paymentMethodId = proposalData.payment_method_id || null

      if (!categoryId && proposalData.category) {
        const { data: cats } = await supabase.from('categories').select('id, name, type').eq('user_id', user.id)
        const catQ = proposalData.category.toLowerCase()
        const found = (cats || []).find((c) => c.name.toLowerCase().includes(catQ) || catQ.includes(c.name.toLowerCase()))
        categoryId = found?.id || cats?.[0]?.id || null
      }

      if (!paymentMethodId) {
        const { data: pms } = await supabase.from('payment_methods').select('id').eq('user_id', user.id).limit(1)
        paymentMethodId = pms?.[0]?.id || null
      }

      const newTxn = {
        user_id: user.id,
        amount: Number(proposalData.amount),
        type: proposalData.type === 'income' ? 'income' : 'expense',
        category_id: categoryId,
        payment_method_id: paymentMethodId,
        note: proposalData.note || 'AI Confirmed Transaction',
        date: proposalData.date || today(),
      }

      const { data, error } = await supabase.from('transactions').insert([newTxn]).select()
      if (error) throw error

      invalidateAiContextCache()
      await loadFinancialContext(true)
      window.dispatchEvent(new CustomEvent('transaction-updated'))
      toast.success('Transaction saved to ledger!')

      setChatHistory((prev) =>
        prev.map((m) =>
          m.id === msgId
            ? {
                ...m,
                proposalConfirmed: true,
                isAction: true,
                transaction: {
                  ...(data?.[0] || newTxn),
                  description: proposalData.note,
                  category: proposalData.category || 'Uncategorized',
                },
              }
            : m
        )
      )
    } catch (err) {
      toast.error(err?.message || 'Failed to save transaction.')
    } finally {
      setSavingProposalId(null)
    }
  }

  const handleDismissProposal = (msgId) => {
    setChatHistory((prev) =>
      prev.map((m) => (m.id === msgId ? { ...m, proposalDismissed: true } : m))
    )
  }

  const handleSendMessage = async (customPrompt) => {
    const queryText = (customPrompt || inputMessage).trim()
    if (!queryText || loading) return

    setInputMessage('')

    const userMessage = {
      id: Date.now().toString(),
      sender: 'user',
      text: queryText,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    }

    setChatHistory((prev) => [...prev, userMessage])
    setLoading(true)

    try {
      // Step 1: Check for draft transaction proposal (requires confirmation)
      const dbResult = await executeDatabaseIntent(queryText)
      if (dbResult.handled) {
        const aiMessage = {
          id: (Date.now() + 1).toString(),
          sender: 'ai',
          text: dbResult.text,
          proposal: dbResult.proposal,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        }
        setChatHistory((prev) => [...prev, aiMessage])
        setLoading(false)
        return
      }

      // Step 2: Query AI Advisor (send financial context ONLY if privacy consent is enabled)
      setEdgeError(null)
      const consentEnabled = isAiPrivacyConsentEnabled()
      const aiResponse = await askFinancialAdvisorAi(
        queryText,
        consentEnabled ? financialContext : { userName: financialContext.userName },
        chatHistory,
        {
          onEdgeUnavailable: (errInfo) => setEdgeError(errInfo),
        }
      )

      const parsedProposal = parseProposedTransaction(aiResponse || '')
      const cleanText = (aiResponse || '')
        .replace(/ACTION:\s*ADD_TRANSACTION\s*\{[\s\S]*?\}/i, '')
        .trim()

      const aiMessage = {
        id: (Date.now() + 1).toString(),
        sender: 'ai',
        text: cleanText || 'Please review the proposed transaction below.',
        proposal: parsedProposal || null,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      }

      setChatHistory((prev) => [...prev, aiMessage])
    } catch (err) {
      if (err?.isEdgeUnavailable) {
        setEdgeError({ status: err.status || null, message: err.message })
      }
      setChatHistory((prev) => [
        ...prev,
        {
          id: (Date.now() + 1).toString(),
          sender: 'ai',
          text: `⚠️ **Error Processing Request:** ${err.message || 'Unable to connect to the secure AI gateway.'}`,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ])
    } finally {
      setLoading(false)
    }
  }

  const sendRef = useRef(null)
  useEffect(() => {
    sendRef.current = handleSendMessage
  })

  useEffect(() => {
    const clean = (initialPrompt || '').trim()
    if (!clean || !user || handledInitialPromptRef.current === clean) return
    handledInitialPromptRef.current = clean
    const timer = setTimeout(() => {
      sendRef.current?.(clean)
    }, 120)
    return () => clearTimeout(timer)
  }, [initialPrompt, user])

  const handleClearHistory = () => {
    const welcome = [
      {
        id: 'welcome',
        sender: 'ai',
        text: '👋 **Chat history cleared.** How can I assist with your finances today?',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      },
    ]
    setChatHistory(welcome)
    localStorage.removeItem('ft_ai_chat_history')
  }

  const shouldRender = isEmbedded || isOpen

  return (
    <>
      {/* Grounded AI Financial Assistant (Embedded inline or Floating Widget) */}
      {shouldRender && (
        <div
          className={
            isEmbedded
              ? 'flex flex-col bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl overflow-hidden h-[560px]'
              : `fixed z-50 transition-all duration-300 flex flex-col bg-white dark:bg-slate-900 shadow-2xl border border-gray-200 dark:border-slate-800 overflow-hidden ${
                  isExpanded
                    ? 'inset-2 sm:inset-6 md:inset-10 rounded-2xl'
                    : 'bottom-2 sm:bottom-6 right-2 sm:right-6 w-[calc(100vw-1rem)] sm:w-[420px] md:w-[460px] h-[580px] max-h-[88vh] rounded-2xl'
                }`
          }
        >
          {/* Header */}
          <div className="bg-slate-900 dark:bg-slate-800 px-4 py-3 text-white flex items-center justify-between flex-shrink-0 border-b border-slate-800">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="p-1.5 rounded-xl bg-blue-600">
                <Bot className="h-4 w-4 text-white" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold truncate flex items-center gap-1.5">
                  AI Financial Assistant
                  <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-emerald-500/20 text-emerald-300 font-semibold border border-emerald-500/30">
                    Grounded
                  </span>
                </h3>
                <p className="text-[10px] text-slate-300 truncate">
                  Natural language entry, spending analysis &amp; forecasting
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1">
              <button
                onClick={() => setShowSettings(!showSettings)}
                className={`p-1.5 rounded-lg hover:bg-white/10 transition-colors ${showSettings ? 'bg-white/20 text-amber-300' : 'text-slate-300'}`}
                title="Clear / Settings"
              >
                <Settings className="h-4 w-4" />
              </button>
              {!isEmbedded && (
                <>
                  <button
                    onClick={() => setIsExpanded(!isExpanded)}
                    className="hidden sm:flex p-1.5 rounded-lg text-slate-300 hover:bg-white/10 transition-colors"
                    title={isExpanded ? 'Minimize Window' : 'Expand Window'}
                  >
                    {isExpanded ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
                  </button>
                  <button
                    onClick={() => setIsOpen(false)}
                    className="p-1.5 rounded-lg text-slate-300 hover:bg-white/10 hover:text-white transition-colors"
                    title="Close Chat"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Settings Panel Accordion */}
          {showSettings && (
            <div className="p-3.5 bg-gray-50 dark:bg-slate-800/90 border-b border-gray-200 dark:border-slate-700 text-xs space-y-3 animate-in slide-in-from-top-2 duration-200">
              <div className="flex items-center justify-between font-bold text-gray-800 dark:text-slate-200">
                <span>Secure AI Copilot</span>
                <button
                  onClick={handleClearHistory}
                  className="text-[11px] font-semibold text-rose-500 hover:text-rose-600 flex items-center gap-1"
                  title="Clear conversation memory"
                >
                  <Trash2 className="h-3 w-3" /> Clear Chat
                </button>
              </div>
              <p className="text-[11px] leading-relaxed text-gray-600 dark:text-slate-300">
                AI requests are sent through the authenticated server gateway. Provider API keys are never stored in this browser.
              </p>
              <button
                onClick={() => setShowSettings(false)}
                className="px-2.5 py-1 rounded-lg text-gray-500 hover:bg-gray-200 dark:hover:bg-slate-700"
              >
                Close
              </button>
            </div>
          )}

          {/* Edge Function Unavailable Banner */}
          {edgeError && (
            <div
              role="alert"
              className="px-3.5 py-2.5 bg-amber-50 dark:bg-amber-950/50 border-b border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-[11px] flex items-center justify-between gap-2 flex-shrink-0"
            >
              <div className="flex items-center gap-2 min-w-0">
                <ShieldAlert className="h-4 w-4 text-amber-600 dark:text-amber-400 flex-shrink-0" />
                <div className="min-w-0">
                  <span className="font-bold">AI service unavailable: </span>
                  <span>{edgeError.message}</span>
                  <span
                    className="ml-1.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-200/70 dark:bg-amber-900/70 text-[10px] font-semibold cursor-help"
                    title="Deploy the Supabase Edge Function: supabase functions deploy ai-gateway, and set GEMINI_API_KEY in project secrets."
                  >
                    <HelpCircle className="h-3 w-3" /> Setup required
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEdgeError(null)}
                aria-label="Dismiss AI gateway notice"
                className="p-1 rounded hover:bg-amber-200/50 dark:hover:bg-amber-900/50 flex-shrink-0"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Chat Messages Area */}
          <div className="flex-1 p-3.5 space-y-3.5 overflow-y-auto bg-gray-50/50 dark:bg-slate-950/50 text-xs">
            {chatHistory.map((msg) => (
              <div
                key={msg.id}
                className={`flex gap-2.5 ${msg.sender === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                {msg.sender === 'ai' && (
                  <div className="h-7 w-7 rounded-full bg-gradient-to-br from-blue-600 to-indigo-600 flex items-center justify-center text-white flex-shrink-0 shadow-xs mt-0.5">
                    <Bot className="h-4 w-4" />
                  </div>
                )}

                <div
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 leading-relaxed shadow-xs ${
                    msg.sender === 'user'
                      ? 'bg-blue-600 text-white rounded-tr-xs'
                      : 'bg-white dark:bg-slate-800 text-gray-900 dark:text-slate-100 border border-gray-100 dark:border-slate-700/80 rounded-tl-xs'
                  }`}
                >
                  {/* Markdown-style content rendering */}
                  <div className="space-y-1.5 whitespace-pre-wrap">
                    {msg.text.split('\n').map((line, idx) => {
                      if (!line.trim()) return <div key={idx} className="h-1" />
                      // Render only known markdown syntax as React nodes. Raw HTML stays text.
                      const parts = line.split(/(\*\*[^*]+\*\*)/g)
                      return (
                        <p key={idx} className="leading-relaxed">
                          {parts.map((part, partIndex) =>
                            part.startsWith('**') && part.endsWith('**')
                              ? <strong key={partIndex}>{part.slice(2, -2)}</strong>
                              : <span key={partIndex}>{part}</span>,
                          )}
                        </p>
                      )
                    })}
                  </div>

                  {/* Two-Step Confirmation Card for AI Proposed Actions */}
                  {msg.proposal && !msg.proposalConfirmed && !msg.proposalDismissed && (
                    <TransactionConfirmationCard
                      proposal={msg.proposal}
                      onConfirm={(data, actionType) => handleConfirmProposal(msg.id, data, actionType)}
                      onCancel={() => handleDismissProposal(msg.id)}
                      loading={savingProposalId === msg.id}
                    />
                  )}

                  {msg.proposalDismissed && (
                    <div className="mt-2 text-[11px] text-slate-400 italic">
                      Draft cancelled — nothing was saved to database.
                    </div>
                  )}

                  {/* Interactive Action Card after confirmation & save */}
                  {msg.isAction && msg.transaction && (
                    <div className="mt-2.5 p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 flex items-center justify-between">
                      <div>
                        <div className="font-bold text-[11px] text-emerald-900 dark:text-emerald-200">
                          {msg.transaction.description}
                        </div>
                        <div className="text-[10px] text-emerald-700 dark:text-emerald-300">
                          {formatCurrency(msg.transaction.amount)} • {msg.transaction.category}
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded-full text-[9px] font-bold bg-emerald-600 text-white">
                        Confirmed & Saved
                      </span>
                    </div>
                  )}

                  <div
                    className={`text-[9px] mt-1 text-right ${
                      msg.sender === 'user' ? 'text-blue-100' : 'text-gray-600 dark:text-slate-400'
                    }`}
                  >
                    {msg.timestamp}
                  </div>
                </div>
              </div>
            ))}

            {loading && (
              <div className="flex items-center gap-2 text-gray-500 dark:text-slate-400 text-xs pl-9">
                <div className="flex gap-1">
                  <span className="h-2 w-2 bg-blue-600 rounded-full animate-bounce"></span>
                  <span className="h-2 w-2 bg-indigo-600 rounded-full animate-bounce [animation-delay:0.2s]"></span>
                  <span className="h-2 w-2 bg-purple-600 rounded-full animate-bounce [animation-delay:0.4s]"></span>
                </div>
                <span>Analyzing finance data...</span>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Quick Prompts Carousel */}
          <div className="px-3 py-1.5 bg-gray-100/80 dark:bg-slate-850 border-t border-gray-200 dark:border-slate-800 flex items-center gap-1.5 overflow-x-auto no-scrollbar flex-shrink-0">
            {QUICK_PROMPTS.map((qp, i) => (
              <button
                key={i}
                onClick={() => handleSendMessage(qp.prompt)}
                disabled={loading}
                className="whitespace-nowrap px-2.5 py-1 rounded-full text-[10px] font-medium bg-white dark:bg-slate-800 hover:bg-blue-50 hover:text-blue-600 dark:hover:bg-slate-700 border border-gray-200 dark:border-slate-700 text-gray-700 dark:text-slate-300 transition-colors shadow-2xs"
              >
                {qp.label}
              </button>
            ))}
          </div>

          {/* Input & Voice Bar */}
          <div className="p-3 bg-white dark:bg-slate-900 border-t border-gray-200 dark:border-slate-800 flex-shrink-0">
            <form
              onSubmit={(e) => {
                e.preventDefault()
                handleSendMessage()
              }}
              className="flex items-center gap-2"
            >
              <div className="relative flex-1">
                <input
                  type="text"
                  value={inputMessage}
                  onChange={(e) => setInputMessage(e.target.value)}
                  placeholder="Ask a question or type 'Spent ₹350 on fuel'..."
                  disabled={loading}
                  className="w-full pl-3 pr-9 py-2 rounded-xl text-xs bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 text-gray-900 dark:text-white placeholder-gray-400 dark:placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all"
                />

                {/* Voice Dictation Mic Button */}
                <button
                  type="button"
                  onClick={toggleMic}
                  className={`absolute right-1.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg transition-colors ${
                    isListening
                      ? 'bg-rose-500 text-white animate-pulse'
                      : 'text-gray-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400'
                  }`}
                  title={isListening ? 'Listening... click to stop' : 'Voice Dictate'}
                  aria-label={isListening ? 'Stop voice dictation' : 'Start voice dictation'}
                >
                  {isListening ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                </button>
              </div>

              <button
                type="submit"
                disabled={!inputMessage.trim() || loading}
                className="p-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed text-white shadow-xs transition-colors"
                title="Send Message"
                aria-label="Send message"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  )
}
