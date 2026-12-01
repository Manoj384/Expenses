import { test, expect } from '@playwright/test'

const USER_A = {
  id: '11111111-1111-4111-8111-111111111111',
  aud: 'authenticated',
  role: 'authenticated',
  email: 'alice@example.com',
}

const USER_B = {
  id: '22222222-2222-4222-8222-222222222222',
  aud: 'authenticated',
  role: 'authenticated',
  email: 'bob@example.com',
}

function buildSession(user) {
  return {
    access_token: `fake-jwt-for-${user.id}`,
    token_type: 'bearer',
    expires_in: 360000,
    expires_at: Math.floor(Date.now() / 1000) + 360000,
    refresh_token: `fake-refresh-for-${user.id}`,
    user,
  }
}

async function setupMockBackend(page, initialUser) {
  let activeUser = initialUser

  await page.route('**/rest/v1/**', async (route) => {
    const accept = route.request().headers()['accept'] || ''
    const isSingle = accept.includes('application/vnd.pgrst.object+json')
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'content-range': '0-0/0' },
      body: isSingle ? 'null' : '[]',
    })
  })

  await page.route('**/auth/v1/**', async (route) => {
    const url = route.request().url()
    if (url.includes('/logout')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: '{}',
      })
      return
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ user: activeUser }),
    })
  })

  await page.route('**/functions/v1/ai-gateway', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ text: 'Budget snapshot acknowledged safely.' }),
    })
  })

  return {
    async switchSession(user) {
      activeUser = user
      const session = buildSession(user)
      await page.evaluate((nextSession) => {
        window.localStorage.setItem('sb-finance-auth-token', JSON.stringify(nextSession))
        window.localStorage.setItem(`ft_onboarding_complete_${nextSession.user.id}`, 'true')
        window.sessionStorage.setItem(`ft_welcome_shown_${nextSession.user.id}`, 'true')
      }, session)
    },
  }
}

async function triggerSignOut(page) {
  const accountMenu = page.locator('button[aria-label="Account menu"]:visible')
  if ((await accountMenu.count()) > 0) {
    await accountMenu.first().click()
    await page.getByRole('menuitem', { name: /Sign Out/i }).click()
    return
  }

  const openMobileMenu = page.locator('button[aria-label="Open Sidebar Menu"]:visible')
  if ((await openMobileMenu.count()) > 0) {
    await openMobileMenu.first().click()
  }
  await page.locator('button[aria-label="Sign Out"]:visible').first().click()
}

async function openAiSettings(page) {
  const checkbox = page.getByRole('checkbox', { name: /Store chat history on this device/i })
  if ((await checkbox.count()) === 0 || !(await checkbox.isVisible())) {
    await page.locator('button[title="Clear / Settings"]').first().click()
  }
  await expect(checkbox).toBeVisible()
  return checkbox
}

test.describe('AI Chat Privacy & Storage Scoped Isolation', () => {
  test('enforces opt-in default, userId scoping, opt-out wipe, and sign-out cleanup', async ({ page }) => {
    const backend = await setupMockBackend(page, USER_A)

    // Bootstrap same-origin storage and authenticate as User A
    await page.goto('/login')
    await backend.switchSession(USER_A)
    await page.goto('/ai-copilot')

    const input = page.getByPlaceholder(/Ask a question or type/i)
    await expect(input).toBeVisible()

    const optInCheckbox = await openAiSettings(page)
    await expect(optInCheckbox).not.toBeChecked()

    // 1. Default OFF: sending a message does NOT write any ft_ai_chat_history* key
    await input.fill('Ephemeral salary query without opt-in')
    await page.getByRole('button', { name: 'Send message' }).click()
    await expect(page.locator('body')).toContainText('Budget snapshot acknowledged safely.')

    const storageKeysAfterDefaultChat = await page.evaluate(() => Object.keys(window.localStorage))
    expect(storageKeysAfterDefaultChat.filter((k) => k.startsWith('ft_ai_chat_history'))).toEqual([])

    // Reload: message is not persisted across reload when opt-in is off
    await page.reload()
    await expect(page.getByPlaceholder(/Ask a question or type/i)).toBeVisible()
    await expect(page.locator('body')).not.toContainText('Ephemeral salary query without opt-in')

    // 2. Opt IN as User A: stores scoped under ft_ai_chat_history_<USER_A.id> only
    const optInA = await openAiSettings(page)
    await optInA.check()
    await expect(optInA).toBeChecked()

    await page.getByPlaceholder(/Ask a question or type/i).fill('Alice private retirement allocation note')
    await page.getByRole('button', { name: 'Send message' }).click()
    await expect(page.locator('body')).toContainText('Alice private retirement allocation note')

    const scopedCheck = await page.evaluate((uid) => ({
      globalKey: window.localStorage.getItem('ft_ai_chat_history'),
      userAKey: window.localStorage.getItem(`ft_ai_chat_history_${uid}`),
      optInAKey: window.localStorage.getItem(`ft_ai_chat_persist_optin_${uid}`),
    }), USER_A.id)

    expect(scopedCheck.globalKey).toBeNull()
    expect(scopedCheck.optInAKey).toBe('true')
    expect(scopedCheck.userAKey).toContain('Alice private retirement allocation note')

    // Reloading as User A restores Alice's scoped chat history
    await page.reload()
    await expect(page.locator('body')).toContainText('Alice private retirement allocation note')

    // 3. Switching to User B on the same browser must NOT expose User A's chat history
    await backend.switchSession(USER_B)
    await page.goto('/ai-copilot')
    await expect(page.getByPlaceholder(/Ask a question or type/i)).toBeVisible()
    await expect(page.locator('body')).not.toContainText('Alice private retirement allocation note')
    const optInB = await openAiSettings(page)
    await expect(optInB).not.toBeChecked()

    // 4. Switch back to User A and uncheck consent -> immediately wipes stored scoped history
    await backend.switchSession(USER_A)
    await page.goto('/ai-copilot')
    await expect(page.locator('body')).toContainText('Alice private retirement allocation note')

    const optInABack = await openAiSettings(page)
    await optInABack.uncheck()
    const afterUncheck = await page.evaluate((uid) => ({
      history: window.localStorage.getItem(`ft_ai_chat_history_${uid}`),
      optIn: window.localStorage.getItem(`ft_ai_chat_persist_optin_${uid}`),
    }), USER_A.id)
    expect(afterUncheck.history).toBeNull()
    expect(afterUncheck.optIn).toBe('false')

    // 5. Re-enable consent, add a message, then Sign Out -> wipes ft_ai_chat_history_* & opt-in keys
    await optInABack.check()
    await page.getByPlaceholder(/Ask a question or type/i).fill('Alice note cleared at sign-out')
    await page.getByRole('button', { name: 'Send message' }).click()
    await expect(page.locator('body')).toContainText('Alice note cleared at sign-out')

    await triggerSignOut(page)
    await page.waitForURL(/\/login/, { timeout: 10000 })
    await expect(page.locator('input[type="email"]')).toBeVisible({ timeout: 10000 })
    await page.waitForLoadState('domcontentloaded')

    const remainingAiKeys = await page.evaluate(() =>
      Object.keys(window.localStorage).filter((k) => k.startsWith('ft_ai_chat'))
    )
    expect(remainingAiKeys).toEqual([])
  })
})
