import { describe, it, expect } from 'vitest'
import { parseVoiceExpense } from '../voiceNlpParser'

describe('voiceNlpParser', () => {
  it('parses expense dictation with currency, payment method, and purpose', () => {
    const res = parseVoiceExpense('Spent 450 on petrol via GPay')
    expect(res).not.toBeNull()
    expect(res.amount).toBe(450)
    expect(res.type).toBe('expense')
    expect(res.paymentMethod).toBe('Google Pay')
    expect(res.description).toMatch(/petrol/i)
  })

  it('parses concise phrases inside Quick Add mode even without explicit verbs', () => {
    const res = parseVoiceExpense('1200 groceries cash', { quickAddMode: true })
    expect(res).not.toBeNull()
    expect(res.amount).toBe(1200)
    expect(res.type).toBe('expense')
    expect(res.paymentMethod).toBe('Cash')
  })

  it('classifies income and savings transfers accurately', () => {
    const income = parseVoiceExpense('Received 85000 salary via net banking', { quickAddMode: true })
    expect(income.type).toBe('income')
    expect(income.amount).toBe(85000)

    const savings = parseVoiceExpense('Transferred 5000 to emergency fund savings', { quickAddMode: true })
    expect(savings.type).toBe('savings')
    expect(savings.amount).toBe(5000)
  })

  it('ignores non-transaction questions in general chat mode', () => {
    expect(parseVoiceExpense('What is the weather forecast today?')).toBeNull()
  })
})
