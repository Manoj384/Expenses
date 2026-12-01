import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { injectMockAuthSession } from './testHelpers.js'

const ROUTES = [
  { path: '/', name: 'Dashboard' },
  { path: '/transactions', name: 'Transactions' },
  { path: '/planning', name: 'Planning Hub' },
  { path: '/investments', name: 'Investments Hub' },
  { path: '/reports', name: 'Reports & Insights' },
  { path: '/ai-copilot', name: 'AI Assistant' },
  { path: '/settings', name: 'Settings' },
]

test.describe('WCAG 2.1 AA Automated Accessibility Audit', () => {
  test('Login page has zero critical or serious WCAG AA violations', async ({ page }) => {
    await page.goto('/login')
    await expect(page.locator('form')).toBeVisible()

    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze()

    const seriousOrCritical = results.violations.filter(
      (v) => v.impact === 'critical' || v.impact === 'serious'
    )
    expect(seriousOrCritical, JSON.stringify(seriousOrCritical, null, 2)).toEqual([])
  })

  for (const { path, name } of ROUTES) {
    test(`${name} (${path}) has zero critical or serious WCAG AA violations`, async ({ page }) => {
      await injectMockAuthSession(page)
      await page.goto(path)
      await expect(page.locator('main#main-content')).toBeVisible()
      // Let lazy components & skeleton loaders settle
      await page.waitForTimeout(400)

      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze()

      const seriousOrCritical = results.violations.filter(
        (v) => v.impact === 'critical' || v.impact === 'serious'
      )
      expect(seriousOrCritical, JSON.stringify(seriousOrCritical, null, 2)).toEqual([])
    })
  }

  test('Dashboard (/) in Dark Mode has zero critical or serious WCAG AA violations', async ({ page }) => {
    await injectMockAuthSession(page)
    await page.addInitScript(() => {
      window.localStorage.setItem('ft_theme', 'dark')
    })
    await page.goto('/')
    await expect(page.locator('main#main-content')).toBeVisible()
    await page.waitForTimeout(400)

    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze()

    const seriousOrCritical = results.violations.filter(
      (v) => v.impact === 'critical' || v.impact === 'serious'
    )
    expect(seriousOrCritical, JSON.stringify(seriousOrCritical, null, 2)).toEqual([])
  })
})
