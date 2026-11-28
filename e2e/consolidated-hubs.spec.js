import { test, expect } from '@playwright/test'
import { injectMockAuthSession } from './testHelpers.js'

test.describe('Consolidated 6-Section Master Hub Architecture', () => {
  test.beforeEach(async ({ page }) => {
    await injectMockAuthSession(page)
  })

  test('should render consolidated Planning hub tabs and switch smoothly', async ({ page }) => {
    await page.goto('/planning')
    await expect(page).toHaveURL('/planning')
    await expect(page.locator('header h1')).toContainText(/Planning/i)

    await expect(page.getByRole('button', { name: /Budgets/i }).first()).toBeVisible()
    await expect(page.getByRole('button', { name: /Savings Goals/i }).first()).toBeVisible()
    await expect(page.getByRole('button', { name: /Debts & Loans/i }).first()).toBeVisible()
    await expect(page.getByRole('button', { name: /Bills & Reminders/i }).first()).toBeVisible()
    await expect(page.getByRole('button', { name: /Shared Expenses/i }).first()).toBeVisible()

    await page.getByRole('button', { name: /Savings Goals/i }).first().click()
    await expect(page).toHaveURL(/tab=goals/)
  })

  test('should render consolidated Investments & Wealth hub and switch tabs', async ({ page }) => {
    await page.goto('/investments')
    await expect(page).toHaveURL('/investments')
    await expect(page.locator('header h1')).toContainText(/Investments & Wealth/i)

    await expect(page.getByRole('button', { name: /Portfolio & Mutual Funds/i }).first()).toBeVisible()
    await expect(page.getByRole('button', { name: /SIPs & Contributions/i }).first()).toBeVisible()
    await expect(page.getByRole('button', { name: /Net Worth & Assets/i }).first()).toBeVisible()

    await page.getByRole('button', { name: /Net Worth & Assets/i }).first().click()
    await expect(page).toHaveURL(/tab=net-worth/)
  })

  test('should render unified Settings & Administration hub', async ({ page }) => {
    await page.goto('/settings')
    await expect(page).toHaveURL('/settings')
    await expect(page.locator('header h1')).toContainText(/Settings & Administration/i)

    await expect(page.getByRole('button', { name: /Preferences & Account/i })).toBeVisible()
    await expect(page.getByRole('button', { name: /Categories/i })).toBeVisible()
    await expect(page.getByRole('button', { name: /Payment Methods/i })).toBeVisible()
    await expect(page.getByRole('button', { name: /Security & Locks/i })).toBeVisible()
    await expect(page.getByRole('button', { name: /Backup & Recovery/i })).toBeVisible()
  })

  test('should render single global Quick Add drawer from cockpit header', async ({ page }) => {
    await page.goto('/')
    const quickAddBtn = page.getByRole('button', { name: /Quick Add/i }).first()
    await expect(quickAddBtn).toBeVisible()
    await quickAddBtn.click()
    await expect(page.getByRole('heading', { name: /Quick Add Transaction/i })).toBeVisible()
  })

  test('should render consolidated Reports & Insights hub and AI Assistant workspace', async ({ page }) => {
    await page.goto('/reports')
    await expect(page.locator('header h1')).toContainText(/Reports & Insights/i)
    await expect(page.getByRole('button', { name: /Forecasting, Tax & FIRE Lab/i })).toBeVisible()

    await page.goto('/ai-copilot')
    await expect(page.locator('header h1')).toContainText(/AI Financial Assistant/i)
  })

  test('should toggle Switch to Desktop site mode cleanly', async ({ page }) => {
    await page.goto('/')
    const desktopToggle = page.getByRole('button', { name: /Switch to Desktop site/i }).first()
    await expect(desktopToggle).toBeVisible()
    await desktopToggle.click()

    await expect(page.locator('html')).toHaveClass(/force-desktop-mode/)
    const mobileToggle = page.getByRole('button', { name: /Switch to Mobile view/i }).first()
    await expect(mobileToggle).toBeVisible()
    await mobileToggle.click()
    await expect(page.locator('html')).not.toHaveClass(/force-desktop-mode/)
  })
})
