import { test, expect } from '@playwright/test'
import { injectMockAuthSession } from './testHelpers.js'

test.describe('Dashboard & Core Visual Components', () => {
  test.beforeEach(async ({ page }) => {
    await injectMockAuthSession(page)
  })

  test('should render dashboard layout, top navbar, and quick access', async ({ page }) => {
    await page.goto('/')
    await expect(page).toHaveURL('/')

    // Verify main header exists with Overview / Dashboard title
    const header = page.locator('header')
    await expect(header).toBeVisible()
    await expect(page.locator('header h1')).toContainText(/Overview|Financial Dashboard|Dashboard/i)

    // Verify immediate 5-second core financial overview & Customize toggle
    const coreOverview = page.locator('section[aria-label="Core financial overview"]')
    await expect(coreOverview).toBeVisible()
    await expect(coreOverview).toContainText(/Net Worth/i)
    await expect(coreOverview).toContainText(/Earned/i)
    await expect(coreOverview).toContainText(/Spent/i)
    await expect(coreOverview).toContainText(/Savings/i)
    await expect(coreOverview).toContainText(/Invested/i)
    await expect(coreOverview).toContainText(/Total Debt/i)

    const customizeBtn = page.getByRole('button', { name: /Customize/i })
    await expect(customizeBtn).toHaveAttribute('aria-expanded', 'false')
    await customizeBtn.click()
    await expect(customizeBtn).toHaveAttribute('aria-expanded', 'true')
  })

  test('should display responsive sidebar or navigation toggle', async ({ page, isMobile }) => {
    await page.goto('/')

    if (isMobile) {
      const hamburger = page.locator('button[aria-label="Open Sidebar Menu"]')
      await expect(hamburger).toBeVisible()
      await hamburger.click()
      const mobileDrawer = page.locator('.fixed.inset-0.z-50')
      await expect(mobileDrawer).toBeVisible()
      await expect(mobileDrawer.getByRole('button', { name: /Search/i })).toBeVisible()
      await expect(mobileDrawer.getByRole('button', { name: /Dark Theme|Light Theme/i })).toBeVisible()

      // Close drawer and verify mobile floating quick-add + More bottom sheet
      await mobileDrawer.locator('button[aria-label="Close Sidebar"]').click()
      const moreBtn = page.locator('button[aria-label="More navigation options"]')
      await expect(moreBtn).toBeVisible()
      await moreBtn.click()
      await expect(page.locator('[aria-label="More navigation menu"]')).toBeVisible()
      await page.locator('button[aria-label="Close more menu"]').click()

      const fabBtn = page.locator('button[aria-label="Quick add expense"]')
      await expect(fabBtn).toBeVisible()
      await fabBtn.click()
      await expect(page.getByRole('heading', { name: /Quick Expense/i })).toBeVisible()
      await page.keyboard.press('Escape')

      // Verify clean mobile top bar: only menu, full title, and notifications (extra actions hidden)
      await expect(page.locator('header button[aria-label="Global Search"]')).toBeHidden()
      await expect(page.locator('header button[aria-label="Toggle Color Theme"]')).toBeHidden()
      const bellBtn = page.locator('header button[aria-label="Notifications"]')
      await expect(bellBtn).toBeVisible()
      const bellBox = await bellBtn.boundingBox()
      expect(bellBox).not.toBeNull()
      expect(bellBox.x).toBeGreaterThanOrEqual(0)
      await bellBtn.click()
      const notifDialog = page.getByRole('dialog', { name: /Alerts and Daily Reminders/i })
      await expect(notifDialog).toBeVisible()
      const notifBox = await notifDialog.boundingBox()
      expect(notifBox).not.toBeNull()
      expect(notifBox.y).toBeGreaterThanOrEqual(0)
      expect(notifBox.height).toBeGreaterThan(100)
    } else {
      const desktopSidebar = page.locator('aside')
      await expect(desktopSidebar).toBeVisible()
    }
  })
})
