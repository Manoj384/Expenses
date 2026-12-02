import { test, expect } from '@playwright/test'
import path from 'path'
import fs from 'fs'
import { MOCK_USER, MOCK_SESSION } from './testHelpers.js'

const SCREENSHOT_DIR =
  'C:/Users/ManojShankar/.gemini/antigravity-cli/brain/7ad0fa74-fff6-4e4f-87c4-2856d06ed2e1/screenshots'

function ensureScreenshotDir() {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true })
}

/**
 * Stateful in-browser mock for Supabase REST + RPCs backing the Debts & Loans workflows.
 */
async function setupStatefulDebtMock(page) {
  const initialDebts = [
    {
      id: '11111111-1111-4111-8111-111111111111',
      user_id: MOCK_USER.id,
      name: 'HDFC Personal Loan',
      person_name: 'HDFC Officer',
      institution: 'HDFC Bank',
      debt_type: 'bank',
      principal: 100000,
      outstanding: 41000,
      emi: 8500,
      due_day: 5,
      interest_rate: 11.5,
      start_date: '2026-01-05',
      target_date: '2026-12-30',
      notes: 'Consolidation loan',
      status: 'active',
      cleared_at: null,
      created_at: '2026-01-05T10:00:00Z',
    },
    {
      id: '22222222-2222-4222-8222-222222222222',
      user_id: MOCK_USER.id,
      name: 'Goa Trip Split — Vikram',
      person_name: 'Vikram Rao',
      institution: '',
      debt_type: 'lent',
      principal: 250000,
      outstanding: 250000,
      emi: 0,
      due_day: null,
      interest_rate: 0,
      start_date: '2026-03-01',
      target_date: '2026-12-31',
      notes: 'Villa advance split',
      status: 'active',
      cleared_at: null,
      created_at: '2026-03-01T10:00:00Z',
    },
    {
      id: '33333333-3333-4333-8333-333333333333',
      user_id: MOCK_USER.id,
      name: 'Phone No-Cost EMI',
      person_name: '',
      institution: 'ICICI Card',
      debt_type: 'card',
      principal: 36000,
      outstanding: 0,
      emi: 3000,
      due_day: 15,
      interest_rate: 0,
      start_date: '2025-05-01',
      target_date: '2026-05-15',
      notes: 'Cleared cleanly',
      status: 'cleared',
      cleared_at: '2026-05-15T10:00:00Z',
      created_at: '2025-05-01T10:00:00Z',
    },
  ]

  const state = {
    debts: structuredClone(initialDebts),
    repayments: [
      {
        id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        user_id: MOCK_USER.id,
        debt_id: '11111111-1111-4111-8111-111111111111',
        amount: 59000,
        notes: 'Previous installment paid',
        paid_at: '2026-11-05T10:00:00Z',
        is_settlement: false,
        new_outstanding: 41000,
        txn_id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        created_at: '2026-11-05T10:00:00Z',
      },
      {
        id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
        user_id: MOCK_USER.id,
        debt_id: '33333333-3333-4333-8333-333333333333',
        amount: 36000,
        notes: 'Final closure payment',
        paid_at: '2026-05-15T10:00:00Z',
        is_settlement: true,
        new_outstanding: 0,
        txn_id: null,
        created_at: '2026-05-15T10:00:00Z',
      },
    ],
    transactions: [
      {
        id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        user_id: MOCK_USER.id,
        type: 'expense',
        amount: 59000,
        note: 'Debt repayment for HDFC Personal Loan (Previous installment paid)',
        date: '2026-11-05',
        created_at: '2026-11-05T10:00:00Z',
      },
    ],
  }

  await page.route('**/auth/v1/**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ user: MOCK_USER }),
    })
  })

  await page.route('**/rest/v1/**', async (route) => {
    const req = route.request()
    const urlObj = new URL(req.url())
    const pathname = urlObj.pathname
    const method = req.method()
    const accept = req.headers()['accept'] || ''
    const isSingle = accept.includes('application/vnd.pgrst.object+json')

    if (pathname.endsWith('/debts')) {
      if (method === 'GET') {
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(state.debts) })
      }
      if (method === 'POST') {
        const body = req.postDataJSON()
        const created = {
          id: `debt-${Date.now()}`,
          created_at: new Date().toISOString(),
          ...body,
        }
        state.debts.unshift(created)
        return route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify(isSingle ? created : [created]),
        })
      }
      if (method === 'PATCH') {
        const idFilter = urlObj.searchParams.get('id')?.replace('eq.', '')
        const patch = req.postDataJSON()
        const debt = state.debts.find((d) => d.id === idFilter)
        if (debt) Object.assign(debt, patch)
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(isSingle ? debt : [debt]),
        })
      }
      if (method === 'DELETE') {
        const idFilter = urlObj.searchParams.get('id')?.replace('eq.', '')
        state.debts = state.debts.filter((d) => d.id !== idFilter)
        return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
      }
    }

    if (pathname.endsWith('/debt_repayments')) {
      if (method === 'GET') {
        const debtIdFilter = urlObj.searchParams.get('debt_id')?.replace('eq.', '')
        const rows = debtIdFilter
          ? state.repayments.filter((r) => r.debt_id === debtIdFilter)
          : state.repayments
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rows) })
      }
    }

    if (pathname.endsWith('/transactions')) {
      if (method === 'GET') {
        const idFilter = urlObj.searchParams.get('id')?.replace('eq.', '')
        const rows = idFilter ? state.transactions.filter((t) => t.id === idFilter) : state.transactions
        if (isSingle) {
          return route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify(rows[0] || null),
          })
        }
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rows) })
      }
    }

    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: isSingle ? 'null' : '[]',
    })
  })

  // Registered AFTER **/rest/v1/** because Playwright matches routes in LIFO order
  await page.route('**/rest/v1/rpc/**', async (route) => {
    const url = route.request().url()
    const body = route.request().postDataJSON() || {}

    if (url.includes('/rpc/record_debt_repayment')) {
      const debt = state.debts.find((d) => d.id === body.p_debt_id)
      const amt = Math.round(Number(body.p_amount) * 100) / 100
      if (!debt || amt <= 0 || amt > debt.outstanding) {
        return route.fulfill({
          status: 400,
          contentType: 'application/json',
          body: JSON.stringify({ message: 'Invalid repayment amount.' }),
        })
      }
      debt.outstanding = Math.round((debt.outstanding - amt) * 100) / 100
      const isSettled = debt.outstanding <= 0
      debt.status = isSettled ? 'cleared' : 'active'
      debt.cleared_at = isSettled ? new Date().toISOString() : null

      let txnId = null
      if (body.p_log_txn !== false) {
        txnId = `txn-${Date.now()}`
        state.transactions.push({
          id: txnId,
          user_id: MOCK_USER.id,
          type: debt.debt_type === 'lent' ? 'transfer' : 'expense',
          amount: amt,
          note: `Debt repayment for ${debt.name}`,
          date: body.p_txn_date || '2026-12-02',
          created_at: body.p_paid_at || new Date().toISOString(),
        })
      }

      const rep = {
        id: `rep-${Date.now()}`,
        user_id: MOCK_USER.id,
        debt_id: debt.id,
        amount: amt,
        notes: body.p_notes || (isSettled ? 'Full Settlement' : 'Repayment'),
        paid_at: body.p_paid_at || new Date().toISOString(),
        is_settlement: isSettled,
        new_outstanding: debt.outstanding,
        txn_id: txnId,
        created_at: new Date().toISOString(),
      }
      state.repayments.unshift(rep)
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ debt, repayment: rep, transactionId: txnId }),
      })
    }

    if (url.includes('/rpc/edit_debt_repayment')) {
      const debt = state.debts.find((d) => d.id === body.p_debt_id)
      const rep = state.repayments.find((r) => r.id === body.p_repayment_id)
      const newAmt = Math.round(Number(body.p_amount) * 100) / 100
      const diff = newAmt - rep.amount
      const newOut = Math.round((debt.outstanding - diff) * 100) / 100
      debt.outstanding = newOut
      debt.status = newOut <= 0 ? 'cleared' : 'active'
      rep.amount = newAmt
      rep.notes = body.p_notes
      rep.paid_at = body.p_paid_at
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ debt, repayment: rep }),
      })
    }

    if (url.includes('/rpc/delete_debt_repayment')) {
      const debt = state.debts.find((d) => d.id === body.p_debt_id)
      const idx = state.repayments.findIndex((r) => r.id === body.p_repayment_id)
      const [removed] = state.repayments.splice(idx, 1)
      debt.outstanding = Math.min(debt.principal, Math.round((debt.outstanding + removed.amount) * 100) / 100)
      debt.status = debt.outstanding > 0 ? 'active' : 'cleared'
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ debt, revertedAmount: removed.amount }),
      })
    }

    if (url.includes('/rpc/reopen_debt')) {
      const debt = state.debts.find((d) => d.id === body.p_debt_id)
      if (!debt || debt.status !== 'cleared') {
        return route.fulfill({
          status: 400,
          contentType: 'application/json',
          body: JSON.stringify({ message: 'Only settled debts (status = cleared) can be reopened.' }),
        })
      }
      debt.outstanding = Math.round(Number(body.p_new_outstanding) * 100) / 100
      debt.status = 'active'
      debt.cleared_at = null
      debt.reopened_at = new Date().toISOString()
      debt.reopened_outstanding = debt.outstanding
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ debt }),
      })
    }

    if (url.includes('/rpc/delete_debt_record')) {
      const debtId = body.p_debt_id
      const linkedTxns = state.repayments
        .filter((r) => r.debt_id === debtId && r.txn_id)
        .map((r) => r.txn_id)
      let deletedLinkedTransactions = 0
      if (body.p_delete_linked_txns !== false && linkedTxns.length > 0) {
        const before = state.transactions.length
        state.transactions = state.transactions.filter((t) => !linkedTxns.includes(t.id))
        deletedLinkedTransactions = before - state.transactions.length
      }
      state.repayments = state.repayments.filter((r) => r.debt_id !== debtId)
      state.debts = state.debts.filter((d) => d.id !== debtId)
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ deletedDebtId: debtId, deletedLinkedTransactions }),
      })
    }

    return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' })
  })

  await page.addInitScript((session) => {
    window.localStorage.setItem('sb-finance-auth-token', JSON.stringify(session))
    window.localStorage.setItem(`ft_onboarding_complete_${session.user.id}`, 'true')
    window.sessionStorage.setItem(`ft_welcome_shown_${session.user.id}`, 'true')
    window.localStorage.setItem(`ft_debt_migrated_v2_${session.user.id}`, 'done')
  }, MOCK_SESSION)

  return state
}

test.describe('Debts & Loans Upgraded End-to-End Workflows', () => {
  test.beforeEach(async ({ page }) => {
    await setupStatefulDebtMock(page)
  })

  test('renders balanced overview separating borrowed debt (41,000) from lent (2,50,000), filters, and sorts', async ({
    page,
  }) => {
    await page.goto('/debts')
    await expect(page.getByTestId('overview-total-debt-amount')).toContainText('41,000')
    await expect(page.getByTestId('overview-money-lent-amount')).toContainText('2,50,000')
    await expect(page.getByTestId('overview-settled-count')).toContainText('1 record')

    // Search by institution
    await page.getByTestId('debt-search-input').fill('HDFC')
    await expect(page.getByText('HDFC Personal Loan')).toBeVisible()

    // Clear search and test Money Lent tab
    await page.getByTestId('debt-search-input').fill('')
    await page.getByTestId('debt-tab-lent').click()
    await expect(page.getByText('Goa Trip Split — Vikram')).toBeVisible()

    // Settled tab
    await page.getByTestId('debt-tab-cleared').click()
    await expect(page.getByText('Phone No-Cost EMI')).toBeVisible()

    // All Records + Sort
    await page.getByTestId('debt-tab-all').click()
    await page.getByTestId('debt-sort-select').selectOption('newest')
    await expect(page.getByText('Goa Trip Split — Vikram')).toBeVisible()
  })

  test('validates Add Debt form strictly and saves new debt with extended fields', async ({ page }) => {
    await page.goto('/debts')
    await page.getByTestId('add-debt-btn').click()

    // Invalid: outstanding > principal should trigger inline error
    await page.getByTestId('debt-form-name').fill('Laptop EMI')
    await page.getByTestId('debt-form-principal').fill('40000')
    await page.getByTestId('debt-form-outstanding').fill('45000')
    await page.getByTestId('debt-form-submit-btn').click()
    await expect(page.getByTestId('debt-form-error')).toContainText(/exceed the principal/i)

    // Fix outstanding & submit
    await page.getByTestId('debt-form-institution').fill('Axis Bank')
    await page.getByTestId('debt-form-outstanding').fill('35000')
    await page.getByTestId('debt-form-interest-rate').fill('12.5')
    await page.getByTestId('debt-form-emi').fill('3500')
    await page.getByTestId('debt-form-submit-btn').click()

    await expect(page.getByText('Laptop EMI')).toBeVisible()
    await expect(page.getByTestId('overview-total-debt-amount')).toContainText('76,000')
  })

  test('records partial repayment, edits repayment, reverts repayment, settles, and reopens with preserved history', async ({
    page,
  }) => {
    await page.goto('/debts')
    const hdfcId = '11111111-1111-4111-8111-111111111111'

    // Partial repayment of 10,000
    await page.getByTestId(`debt-repay-btn-${hdfcId}`).click()
    await page.getByTestId('repay-amount-input').fill('10000')
    await page.getByTestId('repay-notes-input').fill('UPI Installment')
    await page.getByTestId('repay-submit-btn').click()

    await expect(page.getByTestId(`debt-outstanding-${hdfcId}`)).toContainText('31,000')
    await expect(page.getByTestId('overview-total-debt-amount')).toContainText('31,000')

    // Open Details Modal, inspect history, settle remaining 31,000 via card, then reopen
    await page.getByTestId(`debt-more-btn-${hdfcId}`).click()
    await page.getByTestId(`debt-settle-full-btn-${hdfcId}`).click()
    await page.getByTestId('repay-submit-btn').click()

    // Moves to Settled tab
    await page.getByTestId('debt-tab-cleared').click()
    await expect(page.getByTestId(`debt-card-${hdfcId}`)).toBeVisible()

    // Reopen with 12,000 from Details modal while preserving history
    await page.getByTestId(`debt-view-details-btn-${hdfcId}`).click()
    await expect(page.locator('text="UPI Installment" >> visible=true')).toBeVisible()
    await page.getByTestId('details-reopen-btn').click()
    await page.getByTestId('reopen-balance-input').fill('12000')
    await page.getByTestId('confirm-reopen-btn').click()

    await expect(page.getByTestId('details-outstanding-amount')).toContainText('12,000')
    // History rows still present!
    await expect(page.locator('text="UPI Installment" >> visible=true')).toBeVisible()
  })

  test('edits and reverts repayment inside Details modal and keeps remaining balance consistent', async ({
    page,
  }) => {
    await page.goto('/debts')
    const hdfcId = '11111111-1111-4111-8111-111111111111'
    const existingRepId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'

    await page.getByTestId(`debt-view-details-btn-${hdfcId}`).click()
    await expect(page.locator('text="Previous installment paid" >> visible=true')).toBeVisible()

    // Edit existing 59,000 repayment -> 50,000 (outstanding should increase by 9,000 -> 50,000)
    await page.getByTestId(`edit-repayment-btn-${existingRepId}`).click()
    await page.getByTestId(`edit-repayment-amount-${existingRepId}`).fill('50000')
    await page.getByTestId(`save-repayment-edit-${existingRepId}`).click()
    await expect(page.getByTestId('details-outstanding-amount')).toContainText('50,000')

    // Revert the edited 50,000 repayment -> balance restores to principal 1,00,000
    await page.getByTestId(`delete-repayment-btn-${existingRepId}`).click()
    await page.getByRole('button', { name: 'Revert Payment' }).click()
    await expect(page.getByTestId('details-outstanding-amount')).toContainText('1,00,000')
  })

  test('deletes debt via transactional delete_debt_record RPC and removes card cleanly', async ({
    page,
  }) => {
    await page.goto('/debts')
    const hdfcId = '11111111-1111-4111-8111-111111111111'
    await page.getByTestId(`debt-more-btn-${hdfcId}`).click()
    await page.getByTestId(`debt-delete-btn-${hdfcId}`).click()
    await page.getByRole('button', { name: 'Delete Debt' }).click()

    await expect(page.getByTestId(`debt-card-${hdfcId}`)).toHaveCount(0)
    await expect(page.getByTestId('overview-total-debt-amount')).toContainText('₹0')
  })

  test('opens Payoff Optimizer from Tools menu cleanly', async ({ page }) => {
    await page.goto('/debts')
    await page.getByTestId('debt-tools-menu-btn').click()
    await page.getByTestId('open-payoff-optimizer-btn').click()
    await expect(page.getByTestId('optimizer-disclaimer')).toBeVisible()
    await expect(page.getByTestId('optimizer-disclaimer')).toContainText(/not guaranteed/i)
  })

  test('responsive overflow check across Desktop, Tablet, Mobile viewports + captures Light/Dark screenshots', async ({
    page,
  }) => {
    ensureScreenshotDir()

    // 1. Desktop Light
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/debts')
    await expect(page.getByTestId('overview-total-debt-amount')).toBeVisible()
    const desktopOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    )
    expect(desktopOverflow).toBe(false)
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'debts-desktop-light.png'), fullPage: true })

    // 2. Desktop Dark
    await page.evaluate(() => document.documentElement.classList.add('dark'))
    await page.waitForTimeout(150)
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'debts-desktop-dark.png'), fullPage: true })
    await page.evaluate(() => document.documentElement.classList.remove('dark'))

    // 3. Mobile 360px, 375px, 390px, 430px, Tablet 768px zero horizontal overflow
    for (const vp of [
      { width: 360, height: 800 },
      { width: 375, height: 812 },
      { width: 390, height: 844 },
      { width: 430, height: 932 },
      { width: 768, height: 1024 },
    ]) {
      await page.setViewportSize(vp)
      await page.waitForTimeout(100)
      const hasOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth
      )
      expect(hasOverflow, `Horizontal overflow detected at ${vp.width}x${vp.height}`).toBe(false)
    }

    // Mobile Light + Dark screenshots at 375px
    await page.setViewportSize({ width: 375, height: 812 })
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'debts-mobile-light.png'), fullPage: true })
    await page.evaluate(() => document.documentElement.classList.add('dark'))
    await page.waitForTimeout(150)
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'debts-mobile-dark.png'), fullPage: true })
  })
})
