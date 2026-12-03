import { test, expect } from '@playwright/test'
import { injectMockAuthSession } from './testHelpers.js'

test.describe('Transactions Flow & Visual Validation', () => {
  test.beforeEach(async ({ page }) => {
    await injectMockAuthSession(page)
  })

  test('should load transactions page cleanly', async ({ page }) => {
    await page.goto('/transactions')
    await expect(page).toHaveURL('/transactions')
    await expect(page.locator('header h1')).toContainText(/Transactions/i)
  })

  test('should open Add Transaction modal when clicking Add Transaction button', async ({ page }) => {
    await page.goto('/transactions')
    const addBtn = page.getByRole('button', { name: /Add Transaction/i }).first()
    await expect(addBtn).toBeVisible()
    await addBtn.click()

    // Modal should become visible with dialog title and Voice AI Quick Fill
    const modalHeading = page.getByRole('heading', { name: 'Add Transaction' })
    await expect(modalHeading).toBeVisible()
    await expect(page.locator('label[for="amount"]')).toBeVisible()

    const speakBtn = page.getByRole('button', { name: /Speak to add transaction/i })
    await expect(speakBtn).toBeVisible()

    const voiceInput = page.getByLabel(/Voice transcript or natural phrase/i)
    await voiceInput.fill('Spent 450 on petrol via GPay')
    await page.getByRole('button', { name: 'Auto-Fill' }).click()

    await expect(page.locator('#amount')).toHaveValue('450')
    await expect(page.locator('#type')).toHaveValue('expense')
    await expect(page.locator('#note')).toHaveValue(/petrol/i)
  })

  test('allows selecting and changing expense category freely without reverting', async ({ page }) => {
    await page.route('**/rest/v1/categories*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          { id: 'cat-other', name: 'Other Expenses', type: 'expense' },
          { id: 'cat-food', name: 'Food & Dining', type: 'expense' },
          { id: 'cat-travel', name: 'Travel', type: 'expense' },
        ]),
      })
    })

    await page.goto('/transactions')
    await page.getByRole('button', { name: /Add Transaction/i }).first().click()

    const categorySelect = page.locator('#category_id')
    await expect(categorySelect).toHaveValue('')

    await categorySelect.selectOption('cat-other')
    await expect(categorySelect).toHaveValue('cat-other')

    await categorySelect.selectOption('cat-food')
    await expect(categorySelect).toHaveValue('cat-food')

    await categorySelect.selectOption('cat-travel')
    await expect(categorySelect).toHaveValue('cat-travel')
  })

  test('shows live category auto-suggestion when typing in notes and applies without clobbering manual choice', async ({ page }) => {
    await page.route('**/rest/v1/categories*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          { id: 'cat-other', name: 'Other Expenses', type: 'expense' },
          { id: 'cat-food', name: 'Food & Dining', type: 'expense' },
          { id: 'cat-travel', name: 'Travel', type: 'expense' },
        ]),
      })
    })

    await page.goto('/transactions')
    await page.getByRole('button', { name: /Add Transaction/i }).first().click()

    // 1. Typing in Note with no manual category selected shows banner & auto-selects Food & Dining
    await page.locator('#note').fill('Swiggy dinner order')
    await expect(page.getByTestId('note-category-suggestion')).toContainText(/Belongs to\s*Food & Dining/i)
    await expect(page.locator('#category_id')).toHaveValue('cat-food')

    // 2. If user manually picked Travel first, typing a food note offers an Apply button without overwriting Travel
    await page.locator('#category_id').selectOption('cat-travel')
    await page.locator('#note').fill('Zomato biryani lunch')
    await expect(page.locator('#category_id')).toHaveValue('cat-travel')
    await page.getByTestId('apply-category-suggestion-btn').click()
    await expect(page.locator('#category_id')).toHaveValue('cat-food')
  })
})
