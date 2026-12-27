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
    await expect(coreOverview).not.toContainText(/Net Worth/i)
    await expect(coreOverview).toContainText(/Earned \/ Income/i)
    await expect(coreOverview).toContainText(/Spent/i)
    await expect(coreOverview).toContainText(/Net Savings/i)
    await expect(coreOverview).toContainText(/Savings \/ Investment/i)
    await expect(coreOverview).toContainText(/Invested/i)
    await expect(coreOverview).toContainText(/Debt/i)
    await expect(coreOverview.locator('a[href="/mutual-funds"]')).toBeVisible()
    await expect(coreOverview.locator('a[href="/debts"]')).toBeVisible()

    const customizeBtn = page.getByRole('button', { name: /Customize/i })
    await expect(customizeBtn).toHaveAttribute('aria-expanded', 'false')
    await customizeBtn.click()
    await expect(customizeBtn).toHaveAttribute('aria-expanded', 'true')

    // Recent Transactions exposes Voice AI button directly on Dashboard
    await expect(page.getByRole('button', { name: /Voice AI/i }).first()).toBeVisible()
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
      // Verify mobile Add Expense exposes full desktop fields (Type, Amount, Category, Date, Time, Note, Bill)
      await expect(page.getByLabel(/Transaction Type/i)).toBeVisible()
      await expect(page.getByLabel(/Date/i)).toBeVisible()
      await expect(page.getByLabel(/Note \/ Description/i)).toBeVisible()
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

  test('displays logged savings under Savings / Investment, exact debt figure, and omits Net Worth', async ({ page }) => {
    const todayIso = new Date().toISOString().slice(0, 10)
    await page.route('**/rest/v1/transactions*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: { 'content-range': '0-2/3' },
        body: JSON.stringify([
          { id: 't1', user_id: '00000000-0000-0000-0000-000000000001', type: 'income', amount: 10000, date: todayIso, note: 'Salary', category_id: null },
          { id: 't2', user_id: '00000000-0000-0000-0000-000000000001', type: 'expense', amount: 3000, date: todayIso, note: 'Groceries', category_id: null },
          { id: 't3', user_id: '00000000-0000-0000-0000-000000000001', type: 'savings', amount: 1000, date: todayIso, note: 'Emergency Vault', category_id: null },
        ]),
      })
    })
    await page.route('**/rest/v1/debts*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: { 'content-range': '0-0/1' },
        body: JSON.stringify([
          { id: 'd1', name: 'Personal Loan', outstanding: 41000, emi: 3500, due_day: 5, target_date: null, status: 'active', debt_type: 'personal' },
          { id: 'd2', name: 'Money Lent to Friend', outstanding: 250000, emi: 0, due_day: null, target_date: null, status: 'active', debt_type: 'lent' },
        ]),
      })
    })
    await page.route('**/rest/v1/mutual_funds*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: { 'content-range': '0-0/1' },
        body: JSON.stringify([
          { id: 'mf1', scheme_name: 'Nifty 50 Index', units: 100, avg_nav: 200, current_nav: 250, invested_amount: 20000, current_value: 25000 },
        ]),
      })
    })

    await page.goto('/')
    const overview = page.locator('section[aria-label="Core financial overview"]')
    await expect(overview).toBeVisible()
    await expect(overview).not.toContainText(/Net Worth/i)
    await expect(overview).toContainText('10,000')
    await expect(overview).toContainText('3,000')
    await expect(overview).toContainText('7,000')
    await expect(overview).toContainText('1,000')
    await expect(overview).toContainText('25,000')
    await expect(overview).toContainText('41,000')
    await expect(overview).not.toContainText('2,91,000')
  })

  test('opens Quick Add with Voice AI Entry from Dashboard header or Recent Transactions', async ({ page, isMobile }) => {
    await page.goto('/')
    if (!isMobile) {
      const quickAddBtn = page.getByRole('button', { name: /Quick Add/i }).first()
      await quickAddBtn.click()
      const voiceMenuItem = page.getByRole('menuitem', { name: /Voice AI Entry/i })
      await expect(voiceMenuItem).toBeVisible()
      await voiceMenuItem.click()
    } else {
      await page.getByRole('button', { name: /Voice AI/i }).first().click()
    }

    await expect(page.getByRole('heading', { name: /Quick Add Transaction/i })).toBeVisible()
    await expect(page.getByRole('button', { name: /Speak to add transaction|Stop voice input/i })).toBeVisible()
    await expect(page.getByLabel(/Voice transcript or natural phrase/i)).toBeVisible()
  })

  test('renders Cashflow Trend with month picker, updates on Last Month / 3 Months, and shows Loans Overview', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByTestId('dashboard-loans-section')).toBeVisible()
    await expect(page.getByTestId('dashboard-cashflow-title')).toHaveText('Cashflow Trend')
    await expect(page.getByTestId('dashboard-month-picker')).toBeVisible()

    // Click Last Month -> Cashflow Trend subtitle switches to Last Month weekly view
    await page.getByRole('button', { name: 'Last Month' }).click()
    await expect(page.getByText(/Weekly breakdown · Last Month/i)).toBeVisible()

    // Click 3 Months -> Cashflow Trend switches to 3M view
    await page.getByRole('button', { name: '3 Months' }).click()
    await expect(page.getByText(/3M income vs living operating expenses/i)).toBeVisible()
  })
})
