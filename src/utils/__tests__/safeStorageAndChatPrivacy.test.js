import { describe, it, expect, vi } from 'vitest'
import { safeStorageGet, safeStorageJsonGet, safeStorageJsonSet, safeStorageRemove, safeStorageSet } from '../safeStorage'
import { logger } from '../logger'

describe('safeStorage helper', () => {
  it('writes, reads, and removes JSON payloads safely', () => {
    const storeMap = new Map()
    const mockStorage = {
      getItem: (k) => storeMap.get(k) ?? null,
      setItem: (k, v) => storeMap.set(k, v),
      removeItem: (k) => storeMap.delete(k),
    }
    const prevWindow = globalThis.window
    globalThis.window = { localStorage: mockStorage }
    try {
      expect(safeStorageJsonSet('ft_test_key', { ok: true }, 'unit_test')).toBe(true)
      expect(safeStorageJsonGet('ft_test_key', null, 'unit_test')).toEqual({ ok: true })
      expect(safeStorageGet('ft_test_key', 'unit_test')).toBe('{"ok":true}')
      expect(safeStorageRemove('ft_test_key', 'unit_test')).toBe(true)
      expect(safeStorageJsonGet('ft_test_key', 'fallback', 'unit_test')).toBe('fallback')
    } finally {
      globalThis.window = prevWindow
    }
  })

  it('logs warnings instead of silently swallowing storage write failures', () => {
    const warnSpy = vi.spyOn(logger, 'warn').mockImplementation(() => {})
    const prevWindow = globalThis.window
    globalThis.window = {
      localStorage: {
        getItem: () => '{bad json',
        setItem: () => {
          throw new Error('QuotaExceededError')
        },
        removeItem: () => {},
      },
    }
    try {
      expect(safeStorageSet('k', 'v', 'quota_check')).toBe(false)
      expect(safeStorageJsonGet('k', [], 'parse_check')).toEqual([])
      expect(warnSpy).toHaveBeenCalledTimes(2)
    } finally {
      globalThis.window = prevWindow
      warnSpy.mockRestore()
    }
  })
})
