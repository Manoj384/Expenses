export const AI_PRIVACY_CONSENT_KEY = 'ft_ai_privacy_consent'

/**
 * Returns whether sending live financial context to the AI gateway is permitted.
 * In browser environments, defaults to OFF (`false`) unless explicitly enabled in Settings.
 * In headless unit tests without DOM storage, allows caller-supplied context evaluation.
 */
export function isAiPrivacyConsentEnabled() {
  if (typeof localStorage === 'undefined') return true
  try {
    return localStorage.getItem(AI_PRIVACY_CONSENT_KEY) === 'true'
  } catch {
    return false
  }
}

export function setAiPrivacyConsent(enabled) {
  try {
    localStorage.setItem(AI_PRIVACY_CONSENT_KEY, enabled ? 'true' : 'false')
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('ai-privacy-changed', { detail: { enabled: Boolean(enabled) } }))
    }
  } catch {}
}
