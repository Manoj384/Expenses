import { logger } from './logger.js'

function getWebStorage(area = 'localStorage') {
  try {
    if (typeof window !== 'undefined' && window[area] && typeof window[area].getItem === 'function') {
      return window[area]
    }
  } catch {
    // Restricted storage environment
  }
  return null
}

export function safeStorageGet(key, context = key, area = 'localStorage') {
  const storage = getWebStorage(area)
  if (!storage) return null
  try {
    return storage.getItem(key)
  } catch (error) {
    logger.warn(`[SafeStorage] Read failed (${context}):`, error)
    return null
  }
}

export function safeStorageSet(key, value, context = key, area = 'localStorage') {
  const storage = getWebStorage(area)
  if (!storage) return false
  try {
    storage.setItem(key, String(value))
    return true
  } catch (error) {
    logger.warn(`[SafeStorage] Write failed (${context}):`, error)
    return false
  }
}

export function safeStorageRemove(key, context = key, area = 'localStorage') {
  const storage = getWebStorage(area)
  if (!storage) return false
  try {
    storage.removeItem(key)
    return true
  } catch (error) {
    logger.warn(`[SafeStorage] Remove failed (${context}):`, error)
    return false
  }
}

export function safeStorageJsonGet(key, fallback = null, context = key, area = 'localStorage') {
  const raw = safeStorageGet(key, context, area)
  if (!raw) return fallback
  try {
    return JSON.parse(raw)
  } catch (error) {
    logger.warn(`[SafeStorage] JSON parse failed (${context}):`, error)
    return fallback
  }
}

export function safeStorageJsonSet(key, value, context = key, area = 'localStorage') {
  try {
    return safeStorageSet(key, JSON.stringify(value), context, area)
  } catch (error) {
    logger.warn(`[SafeStorage] JSON stringify failed (${context}):`, error)
    return false
  }
}
