import { describe, it, expect } from 'vitest'
import { buildPrivateReceiptRef, extractReceiptStoragePath } from '../receiptStorage'
import { clearSensitiveLocalCaches } from '../../context/AuthContext'

describe('securityHardening utilities', () => {
  it('stores private receipt references and extracts storage paths from both private and legacy URLs', () => {
    const privateRef = buildPrivateReceiptRef('/user-123/receipt_1.png')
    expect(privateRef).toBe('receipts://user-123/receipt_1.png')
    expect(extractReceiptStoragePath(privateRef)).toBe('user-123/receipt_1.png')

    const legacyPublic = 'https://example.supabase.co/storage/v1/object/public/receipts/user-123/old.pdf?t=1'
    expect(extractReceiptStoragePath(legacyPublic)).toBe('user-123/old.pdf')
    expect(extractReceiptStoragePath('data:image/png;base64,abc')).toBeNull()
  })

  it('clears sensitive ft_* caches on sign-out while keeping UI theme/currency preferences', () => {
    const storeMap = new Map([
      ['ft_theme', 'dark'],
      ['ft_selected_currency', 'INR'],
      ['ft_cached_mutual_funds', '[{"scheme":"secret"}]'],
      ['ft_goal_notes', '{"g1":"secret"}'],
      ['ft_debt_repayments_1', '[{"amount":1000}]'],
    ])
    const mockStorage = {
      get length() {
        return storeMap.size
      },
      key(idx) {
        return Array.from(storeMap.keys())[idx] ?? null
      },
      removeItem(k) {
        storeMap.delete(k)
      },
    }
    const prevWindow = globalThis.window
    globalThis.window = { localStorage: mockStorage, sessionStorage: mockStorage }
    try {
      clearSensitiveLocalCaches()
    } finally {
      globalThis.window = prevWindow
    }

    expect(storeMap.has('ft_theme')).toBe(true)
    expect(storeMap.has('ft_selected_currency')).toBe(true)
    expect(storeMap.has('ft_cached_mutual_funds')).toBe(false)
    expect(storeMap.has('ft_goal_notes')).toBe(false)
    expect(storeMap.has('ft_debt_repayments_1')).toBe(false)
  })
})
