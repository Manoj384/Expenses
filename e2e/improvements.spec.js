import { test, expect } from '@playwright/test'
import { injectMockAuthSession } from './testHelpers.js'

test.describe('Core Improvements Verification', () => {
  test('Login page displays clear session-expired notice when redirected with reason=session_expired', async ({ page }) => {
    await page.goto('/login?reason=session_expired')
    const alert = page.locator('[role="alert"]')
    await expect(alert).toBeVisible()
    await expect(alert).toContainText(/session expired/i)
  })

  test('AI Copilot displays graceful inline Edge Function unavailable banner on 404', async ({ page }) => {
    await injectMockAuthSession(page)

    await page.route('**/functions/v1/ai-gateway', async (route) => {
      await route.fulfill({
        status: 404,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Function not found' }),
      })
    })

    await page.goto('/ai-copilot')
    const input = page.getByPlaceholder(/Ask a question or type/i)
    await expect(input).toBeVisible()
    await input.fill('Explain asset allocation strategy in detail')
    await page.getByRole('button', { name: 'Send message' }).click()

    const banner = page.locator('[role="alert"]').filter({ hasText: /AI service unavailable/i })
    await expect(banner).toBeVisible({ timeout: 10000 })
    await expect(banner).toContainText(/Setup required/i)
  })

  test('NetWorth plots real baseline snapshot instead of synthetic 38.9% multipliers', async ({ page }) => {
    await injectMockAuthSession(page)
    await page.goto('/net-worth')

    await expect(page.getByRole('heading', { name: /Net Worth Growth Trajectory/i })).toBeVisible()
    await expect(page.locator('body')).not.toContainText('+38.9% 6-Month Growth')
    await expect(page.locator('body')).toContainText(/Baseline Snapshot/i)
  })

  test('NotificationCenter virtualises notification list cleanly when count exceeds 20', async ({ page }) => {
    await injectMockAuthSession(page)

    // Override sips endpoint before goto so >20 overdue SIP notifications are generated
    const overdueSips = Array.from({ length: 26 }, (_, i) => ({
      id: `00000000-0000-0000-0000-0000000001${String(i).padStart(2, '0')}`,
      user_id: '00000000-0000-0000-0000-000000000001',
      name: `Overdue SIP ${i + 1}`,
      amount: 2500,
      frequency: 'monthly',
      next_due_date: '2026-01-01',
      active: true,
    }))

    await page.route('**/rest/v1/sips*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: { 'content-range': `0-25/${overdueSips.length}` },
        body: JSON.stringify(overdueSips),
      })
    })

    await page.goto('/')
    const bellBtn = page.locator('header button[aria-label="Notifications"]')
    await expect(bellBtn).toBeVisible()
    await bellBtn.click()

    const virtualList = page.locator('[data-testid="virtualized-notification-list"]:visible')
    await expect(virtualList).toBeVisible({ timeout: 10000 })
  })

  test('MutualFunds, NetWorth, and Reports render 1 primary CTA plus unified Tools dropdown', async ({ page }) => {
    await injectMockAuthSession(page)

    await page.goto('/mutual-funds')
    await expect(page.getByRole('button', { name: 'Add Fund' })).toBeVisible()
    const mfTools = page.getByRole('button', { name: 'Tools' }).first()
    await expect(mfTools).toBeVisible()
    await mfTools.click()
    await expect(page.getByRole('menuitem', { name: /Rebalance Engine/i })).toBeVisible()
    await page.keyboard.press('Escape')

    await page.goto('/net-worth')
    await expect(page.getByRole('button', { name: 'Add Asset' })).toBeVisible()
    const nwTools = page.getByRole('button', { name: 'Tools' }).first()
    await nwTools.click()
    await expect(page.getByRole('menuitem', { name: /FIRE Simulator/i })).toBeVisible()
    await page.keyboard.press('Escape')

    await page.goto('/reports')
    await expect(page.getByRole('button', { name: /Executive Report/i })).toBeVisible()
    const repTools = page.getByRole('button', { name: 'Tools' }).first()
    await repTools.click()
    await expect(page.getByRole('menuitem', { name: /Tax Planner/i })).toBeVisible()
  })
})
