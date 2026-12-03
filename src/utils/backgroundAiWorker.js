/**
 * Background AI Autonomous Maintenance Worker & Supervisor
 * Runs continuously in the background to audit transactions, auto-classify
 * uncategorized/generic notes (local heuristics + AI Gateway when consented),
 * detect duplicates/anomalies, monitor urgent bills, and maintain cache hygiene.
 */

import { runFullAiAnomalyAudit } from './anomalyDetector.js'
import { extractUserHabitProfile } from './habitMemory.js'
import { auditTransactionsBatch } from './backgroundAiReviewer.js'
import { classifyUncategorizedBatchWithAi } from './categorySuggestionEngine.js'
import { isAiPrivacyConsentEnabled } from './aiPrivacy.js'

class BackgroundAiWorker {
  constructor() {
    this.timerId = null
    this.isRunning = false
    this.lastAuditTime = null
    this.contextProvider = null
    this.sweepInFlight = false
    this.subscribers = new Set()
    this.status = {
      active: false,
      lastAuditTime: null,
      healthStatus: 'HEALTHY',
      aiPowered: false,
      fixableCategoriesCount: 0,
      duplicateCount: 0,
      urgentBillsCount: 0,
      actionsTaken: [],
    }
  }

  setContextProvider(providerFn) {
    this.contextProvider = typeof providerFn === 'function' ? providerFn : null
  }

  getStatus() {
    return this.status
  }

  start(context = {}) {
    if (typeof context === 'function') {
      this.setContextProvider(context)
    }
    if (this.isRunning) return
    this.isRunning = true
    this.status = { ...this.status, active: true }

    const runInitialOrScheduled = async () => {
      const resolved =
        this.contextProvider
          ? await this.contextProvider().catch(() => null)
          : typeof context === 'object'
            ? context
            : {}
      if (resolved) {
        await this.runMaintenanceSweep(resolved)
      }
    }

    if (typeof context === 'object' && Object.keys(context).length > 0) {
      this.runMaintenanceSweep(context)
    } else if (this.contextProvider) {
      runInitialOrScheduled()
    }

    // Run automatic autonomous maintenance cycle every 15 minutes
    this.timerId = setInterval(() => {
      runInitialOrScheduled()
    }, 15 * 60 * 1000)
  }

  stop() {
    this.isRunning = false
    this.status = { ...this.status, active: false }
    if (this.timerId) {
      clearInterval(this.timerId)
      this.timerId = null
    }
  }

  subscribe(callback) {
    this.subscribers.add(callback)
    return () => this.subscribers.delete(callback)
  }

  notify(event) {
    this.subscribers.forEach((cb) => {
      try {
        cb(event)
      } catch {
        // Isolate subscriber errors
      }
    })
  }

  async runMaintenanceSweep(context = {}) {
    if (this.sweepInFlight) return this.status
    this.sweepInFlight = true
    this.lastAuditTime = new Date()

    const userId = context.userId || null
    const txns = context.transactions || []
    const categories = context.categories || []
    const bills = context.bills || []
    const debts = context.debts || []
    const sips = context.sips || []

    const results = {
      timestamp: this.lastAuditTime,
      actionsTaken: [],
      healthStatus: 'HEALTHY',
      fixableCategoriesCount: 0,
      duplicateCount: 0,
      urgentBillsCount: 0,
      aiPowered: Boolean(userId && isAiPrivacyConsentEnabled(userId)),
    }

    try {
      // 1. Audit Transactions (Local heuristics + learned habits + duplicate swipe check)
      if (txns.length > 0) {
        let auditMap = auditTransactionsBatch(txns, categories)

        // 2. If AI Privacy Consent is enabled, batch-classify ambiguous/uncategorized notes via Gemini AI Gateway
        if (results.aiPowered) {
          const aiBatch = await classifyUncategorizedBatchWithAi({
            transactions: txns,
            categories,
            userId,
          })
          if (aiBatch.classifiedCount > 0) {
            auditMap = auditTransactionsBatch(txns, categories)
            results.actionsTaken.push(
              `AI classified ${aiBatch.classifiedCount} uncategorized note${aiBatch.classifiedCount === 1 ? '' : 's'}`
            )
          }
        }

        const fixable = Object.values(auditMap).filter((a) => a?.status === 'suggest_fix')
        results.fixableCategoriesCount = fixable.length
        if (fixable.length > 0) {
          results.actionsTaken.push(
            `${fixable.length} transaction${fixable.length === 1 ? '' : 's'} have AI category suggestions`
          )
        }

        const anomalyAudit = runFullAiAnomalyAudit(txns)
        results.duplicateCount = anomalyAudit.duplicates.length
        if (anomalyAudit.duplicates.length > 0) {
          results.actionsTaken.push(`Flagged ${anomalyAudit.duplicates.length} duplicate swipes for review`)
          results.healthStatus = 'ACTION_REQUIRED'
        }
      }

      // 3. Urgent Due Date Sentinel (<24 hours)
      const todayDay = new Date().getDate()
      const urgentBills = bills.filter((b) => {
        const dueDay = Number(b.due_day) || 1
        return dueDay - todayDay === 1 || dueDay === todayDay
      })
      results.urgentBillsCount = urgentBills.length

      if (urgentBills.length > 0) {
        results.actionsTaken.push(`${urgentBills.length} bills due today/tomorrow`)
        if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
          new Notification('⚡ AI Financial Auto-Pilot Alert', {
            body: `${urgentBills[0].name} (₹${urgentBills[0].amount}) is due now! Pay today to avoid late fees.`,
            icon: '/favicon.ico',
          })
        }
      }

      // 4. Cache Garbage Collection & Integrity Check
      if (typeof localStorage !== 'undefined') {
        const cacheTimestamp = localStorage.getItem('ft_amfi_cache_time')
        if (cacheTimestamp && Date.now() - Number(cacheTimestamp) > 48 * 60 * 60 * 1000) {
          localStorage.removeItem('ft_amfi_nav_cache')
          localStorage.setItem('ft_amfi_cache_time', String(Date.now()))
          results.actionsTaken.push('Refreshed stale AMFI NAV cache')
        }
      }

      // 5. Synchronize Evolving AI Habit Profile
      if (txns.length > 0) {
        extractUserHabitProfile(txns, debts, sips)
        results.actionsTaken.push('Synchronized AI spending habit persona')
      }

      this.status = {
        active: this.isRunning,
        lastAuditTime: this.lastAuditTime,
        healthStatus: results.healthStatus,
        aiPowered: results.aiPowered,
        fixableCategoriesCount: results.fixableCategoriesCount,
        duplicateCount: results.duplicateCount,
        urgentBillsCount: results.urgentBillsCount,
        actionsTaken: results.actionsTaken,
      }

      this.notify({ type: 'MAINTENANCE_CYCLE_COMPLETE', results: this.status })
      if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
        window.dispatchEvent(new CustomEvent('ft-ai-background-status', { detail: this.status }))
      }
    } catch {
      results.healthStatus = 'ERROR'
    } finally {
      this.sweepInFlight = false
    }

    return results
  }
}

export const backgroundAiWorker = new BackgroundAiWorker()
