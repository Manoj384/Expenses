import { test, expect } from '@playwright/test'
import fs from 'fs'
import { MOCK_USER, MOCK_SESSION } from './testHelpers.js'

const SCREENSHOT_DIR =
  'C:/Users/ManojShankar/.gemini/antigravity-cli/brain/7ad0fa74-fff6-4e4f-87c4-2856d06ed2e1/screenshots'

function ensureScreenshotDir() {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true })
}

async function setupStatefulLoanMock(page, seedEmpty = false) {
  const initialLoans = seedEmpty
    ? []
    : [
        {
          id: 'loan-home-1',
          user_id: MOCK_USER.id,
          loan_name: 'HDFC Home Loan — Flat 402',
          loan_type: 'home',
          lender_name: 'HDFC Bank',
          account_reference: 'HL-99402',
          sanctioned_amount: 3000000,
          disbursed_amount: 3000000,
          current_principal: 2989875.3,
          interest_rate: 8.5,
          interest_type: 'floating',
          interest_method: 'reducing_monthly',
          tenure_months: 240,
          payment_frequency: 'monthly',
          emi_amount: 26034.7,
          emi_manual_override: false,
          start_date: '2026-10-01',
          disbursement_date: '2026-10-01',
          emi_start_date: '2026-11-05',
          due_day: 5,
          end_date: '2046-10-05',
          status: 'active',
          notes: 'Primary home loan',
          created_at: '2026-10-01T10:00:00Z',
        },
        {
          id: 'loan-car-2',
          user_id: MOCK_USER.id,
          loan_name: 'ICICI Auto Loan',
          loan_type: 'vehicle',
          lender_name: 'ICICI Bank',
          account_reference: 'AL-2201',
          sanctioned_amount: 800000,
          disbursed_amount: 800000,
          current_principal: 640000,
          interest_rate: 9.25,
          interest_type: 'fixed',
          interest_method: 'reducing_monthly',
          tenure_months: 60,
          payment_frequency: 'monthly',
          emi_amount: 16702.87,
          emi_manual_override: false,
          start_date: '2025-11-01',
          disbursement_date: '2025-11-01',
          emi_start_date: '2025-12-10',
          due_day: 10,
          end_date: '2030-11-10',
          status: 'active',
          notes: 'SUV loan',
          created_at: '2025-11-01T10:00:00Z',
        },
      ]

  const state = {
    loans: structuredClone(initialLoans),
    installments: seedEmpty
      ? []
      : [
          {
            id: 'inst-1',
            loan_id: 'loan-home-1',
            user_id: MOCK_USER.id,
            installment_number: 1,
            due_date: '2026-11-05',
            opening_balance: 3000000,
            emi_amount: 26034.7,
            principal_component: 4784.7,
            interest_component: 21250,
            additional_charges: 0,
            closing_balance: 2995215.3,
            payment_status: 'paid',
            amount_paid_total: 26034.7,
            is_historical_locked: true,
          },
          {
            id: 'inst-2',
            loan_id: 'loan-home-1',
            user_id: MOCK_USER.id,
            installment_number: 2,
            due_date: '2026-12-05',
            opening_balance: 2995215.3,
            emi_amount: 26034.7,
            principal_component: 4818.59,
            interest_component: 21216.11,
            additional_charges: 0,
            closing_balance: 2990396.71,
            payment_status: 'upcoming',
            amount_paid_total: 0,
            is_historical_locked: false,
          },
          {
            id: 'inst-3',
            loan_id: 'loan-home-1',
            user_id: MOCK_USER.id,
            installment_number: 3,
            due_date: '2027-01-05',
            opening_balance: 2990396.71,
            emi_amount: 26034.7,
            principal_component: 4852.72,
            interest_component: 21181.98,
            additional_charges: 0,
            closing_balance: 2985543.99,
            payment_status: 'upcoming',
            amount_paid_total: 0,
            is_historical_locked: false,
          },
        ],
    payments: seedEmpty
      ? []
      : [
          {
            id: 'pay-1',
            loan_id: 'loan-home-1',
            installment_id: 'inst-1',
            user_id: MOCK_USER.id,
            payment_date: '2026-11-05',
            amount_paid: 26034.7,
            principal_paid: 4784.7,
            interest_paid: 21250,
            late_fee: 0,
            payment_reference: 'NACH-2026-11',
            notes: 'First EMI auto-debit',
            transaction_id: null,
          },
        ],
    expenses: seedEmpty
      ? []
      : [
          {
            id: 'exp-1',
            loan_id: 'loan-home-1',
            user_id: MOCK_USER.id,
            expense_category: 'Processing Fee',
            description: 'Sanction processing fee',
            amount: 10000,
            tax_pct: 18,
            tax_amount: 1800,
            expense_date: '2026-10-01',
            payment_source: 'deducted_from_disbursement',
            payment_status: 'paid',
            transaction_id: null,
          },
          {
            id: 'exp-2',
            loan_id: 'loan-home-1',
            user_id: MOCK_USER.id,
            expense_category: 'Government Tax',
            description: 'MODT & stamp charges',
            amount: 25000,
            tax_pct: null,
            tax_amount: 0,
            expense_date: '2026-10-02',
            payment_source: 'paid_separately',
            payment_status: 'paid',
            transaction_id: 'tx-exp-existing',
          },
          {
            id: 'exp-3',
            loan_id: 'loan-home-1',
            user_id: MOCK_USER.id,
            expense_category: 'Legal Charges',
            description: 'Title verification',
            amount: 5000,
            tax_pct: null,
            tax_amount: 0,
            expense_date: '2026-10-02',
            payment_source: 'paid_separately',
            payment_status: 'paid',
            transaction_id: null,
          },
          {
            id: 'exp-4',
            loan_id: 'loan-home-1',
            user_id: MOCK_USER.id,
            expense_category: 'Valuation Charges',
            description: 'Property valuation report',
            amount: 3000,
            tax_pct: null,
            tax_amount: 0,
            expense_date: '2026-10-02',
            payment_source: 'paid_separately',
            payment_status: 'paid',
            transaction_id: null,
          },
        ],
    prepayments: [],
    interestHistory: [],
    documents: seedEmpty
      ? []
      : [
          {
            id: 'doc-1',
            loan_id: 'loan-home-1',
            user_id: MOCK_USER.id,
            note_id: null,
            is_protected: true,
            document_name: 'HDFC_Sanction_Letter.pdf',
            file_path: `${MOCK_USER.id}/loan-home-1/sanction.pdf`,
            document_type: 'sanction_letter',
            mime_type: 'application/pdf',
            file_size: 245000,
            uploaded_at: '2026-10-01T12:00:00Z',
          },
          {
            id: 'doc-note-1',
            loan_id: 'loan-home-1',
            user_id: MOCK_USER.id,
            note_id: 'note-1',
            is_protected: true,
            document_name: 'Processing_Fee_GST_Receipt.pdf',
            file_path: `${MOCK_USER.id}/loan-home-1/fee-receipt.pdf`,
            document_type: 'receipt',
            mime_type: 'application/pdf',
            file_size: 184320,
            uploaded_at: '2026-10-02T12:00:00Z',
          },
        ],
    notes: seedEmpty
      ? []
      : [
          {
            id: 'note-1',
            loan_id: 'loan-home-1',
            user_id: MOCK_USER.id,
            title: 'Processing Fee & GST Receipt',
            content: 'Fee deducted from disbursement; verified with bank statement.',
            note_category: 'fee_tax',
            is_pinned: true,
            created_at: '2026-10-02T12:00:00Z',
            updated_at: '2026-10-02T12:00:00Z',
          },
        ],
    transactions: [
      {
        id: 'tx-exp-existing',
        user_id: MOCK_USER.id,
        type: 'expense',
        amount: 25000,
        note: 'Home loan stamp duty',
        date: '2026-10-02',
      },
      {
        id: 'tx-exp-free',
        user_id: MOCK_USER.id,
        type: 'expense',
        amount: 5000,
        note: 'Lawyer fee',
        date: '2026-10-03',
      },
    ],
  }

  let seq = 100
  const nextId = (prefix) => `${prefix}-${++seq}`

  await page.route('**/auth/v1/**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ user: MOCK_USER }),
    })
  })

  await page.route('**/storage/v1/**', async (route) => {
    const url = route.request().url()
    if (url.includes('/object/sign/')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ signedURL: '/object/sign/loan-documents/signed.pdf?token=mock' }),
      })
    }
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ Key: 'loan-documents/mock' }),
    })
  })

  await page.route('**/rest/v1/**', async (route) => {
    const req = route.request()
    const urlObj = new URL(req.url())
    const pathname = urlObj.pathname
    const method = req.method()
    const accept = req.headers()['accept'] || ''
    const isSingle = accept.includes('application/vnd.pgrst.object+json')

    const handleTable = (key, prefix) => {
      if (method === 'GET') {
        const loanFilter = urlObj.searchParams.get('loan_id')?.replace('eq.', '')
        const idFilter = urlObj.searchParams.get('id')?.replace('eq.', '')
        let rows = state[key]
        if (loanFilter) rows = rows.filter((r) => r.loan_id === loanFilter)
        if (idFilter) rows = rows.filter((r) => r.id === idFilter)
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(isSingle ? rows[0] || null : rows),
        })
      }
      if (method === 'POST') {
        const body = req.postDataJSON()
        const arr = Array.isArray(body) ? body : [body]
        const inserted = arr.map((item) => ({ id: nextId(prefix), created_at: new Date().toISOString(), ...item }))
        state[key].push(...inserted)
        return route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify(isSingle ? inserted[0] : inserted),
        })
      }
      if (method === 'PATCH') {
        const idFilter = urlObj.searchParams.get('id')?.replace('eq.', '')
        const patch = req.postDataJSON()
        const row = state[key].find((r) => r.id === idFilter)
        if (row) Object.assign(row, patch)
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(isSingle ? row : [row]),
        })
      }
      if (method === 'DELETE') {
        const idFilter = urlObj.searchParams.get('id')?.replace('eq.', '')
        const loanFilter = urlObj.searchParams.get('loan_id')?.replace('eq.', '')
        const lockedFilter = urlObj.searchParams.get('is_historical_locked')
        state[key] = state[key].filter((r) => {
          if (idFilter && r.id === idFilter) return false
          if (loanFilter && r.loan_id === loanFilter) {
            if (lockedFilter === 'eq.false') return r.is_historical_locked !== false
            return false
          }
          return true
        })
        return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
      }
      return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
    }

    if (pathname.endsWith('/loans')) return handleTable('loans', 'loan')
    if (pathname.endsWith('/loan_installments')) return handleTable('installments', 'inst')
    if (pathname.endsWith('/loan_payments')) return handleTable('payments', 'pay')
    if (pathname.endsWith('/loan_expenses')) return handleTable('expenses', 'exp')
    if (pathname.endsWith('/loan_prepayments')) return handleTable('prepayments', 'prep')
    if (pathname.endsWith('/loan_interest_history')) return handleTable('interestHistory', 'ih')
    if (pathname.endsWith('/loan_documents')) return handleTable('documents', 'doc')
    if (pathname.endsWith('/loan_notes')) return handleTable('notes', 'note')
    if (pathname.endsWith('/transactions')) return handleTable('transactions', 'tx')

    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: isSingle ? 'null' : '[]',
    })
  })

  // LIFO order: register RPC handler AFTER **/rest/v1/**
  await page.route('**/rest/v1/rpc/**', async (route) => {
    const url = route.request().url()
    const body = route.request().postDataJSON() || {}

    if (url.includes('/rpc/record_loan_emi_payment')) {
      const loan = state.loans.find((l) => l.id === body.p_loan_id)
      const inst = state.installments.find((i) => i.id === body.p_installment_id)
      const amt = Math.round(Number(body.p_amount_paid) * 100) / 100
      const princ = Math.round(Number(body.p_principal_paid) * 100) / 100
      const intr = Math.round(Number(body.p_interest_paid) * 100) / 100
      const fee = Math.round(Number(body.p_late_fee || 0) * 100) / 100
      loan.current_principal = Math.max(0, Math.round((loan.current_principal - princ) * 100) / 100)
      if (inst) {
        inst.amount_paid_total = Math.round((inst.amount_paid_total + amt) * 100) / 100
        inst.payment_status = inst.amount_paid_total + 0.5 >= inst.emi_amount ? 'paid' : 'partial'
        inst.additional_charges = Math.round((inst.additional_charges + fee) * 100) / 100
        inst.is_historical_locked = true
      }
      const pay = {
        id: nextId('pay'),
        loan_id: loan.id,
        installment_id: inst?.id || null,
        user_id: MOCK_USER.id,
        payment_date: body.p_payment_date,
        amount_paid: amt,
        principal_paid: princ,
        interest_paid: intr,
        late_fee: fee,
        payment_reference: body.p_payment_reference,
        notes: body.p_notes,
        transaction_id: null,
      }
      state.payments.unshift(pay)
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ loan, payment: pay, installment: inst }),
      })
    }

    if (url.includes('/rpc/delete_loan_emi_payment')) {
      const idx = state.payments.findIndex((p) => p.id === body.p_payment_id)
      const [removed] = state.payments.splice(idx, 1)
      const loan = state.loans.find((l) => l.id === removed.loan_id)
      loan.current_principal = Math.min(
        Math.max(loan.sanctioned_amount, loan.disbursed_amount),
        Math.round((loan.current_principal + removed.principal_paid) * 100) / 100
      )
      const inst = state.installments.find((i) => i.id === removed.installment_id)
      if (inst) {
        inst.amount_paid_total = 0
        inst.payment_status = 'upcoming'
        inst.is_historical_locked = false
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ loan, deletedPaymentId: body.p_payment_id }),
      })
    }

    if (url.includes('/rpc/record_loan_prepayment')) {
      const loan = state.loans.find((l) => l.id === body.p_loan_id)
      const amt = Math.round(Number(body.p_amount) * 100) / 100
      const prev = loan.current_principal
      loan.current_principal = Math.max(0, Math.round((loan.current_principal - amt) * 100) / 100)
      const prep = {
        id: nextId('prep'),
        loan_id: loan.id,
        user_id: MOCK_USER.id,
        payment_date: body.p_payment_date,
        amount: amt,
        charges: Number(body.p_charges || 0),
        adjustment_type: body.p_adjustment_type,
        previous_principal: prev,
        new_principal: loan.current_principal,
        previous_emi: loan.emi_amount,
        revised_emi: body.p_revised_emi,
        interest_saved: Number(body.p_interest_saved || 0),
        tenure_saved: Number(body.p_tenure_saved || 0),
        is_lender_confirmed: Boolean(body.p_is_lender_confirmed),
        payment_reference: body.p_payment_reference,
        notes: body.p_notes,
      }
      state.prepayments.unshift(prep)
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ loan, prepayment: prep }),
      })
    }

    if (url.includes('/rpc/delete_loan_prepayment')) {
      const idx = state.prepayments.findIndex((p) => p.id === body.p_prepayment_id)
      const [removed] = state.prepayments.splice(idx, 1)
      const loan = state.loans.find((l) => l.id === removed.loan_id)
      loan.current_principal = Math.round((loan.current_principal + removed.amount) * 100) / 100
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ loan, deletedPrepaymentId: body.p_prepayment_id }),
      })
    }

    if (url.includes('/rpc/record_loan_interest_change')) {
      const loan = state.loans.find((l) => l.id === body.p_loan_id)
      const hist = {
        id: nextId('ih'),
        loan_id: loan.id,
        user_id: MOCK_USER.id,
        previous_rate: loan.interest_rate,
        new_rate: Number(body.p_new_rate),
        effective_date: body.p_effective_date,
        revised_emi: body.p_revised_emi,
        revised_tenure: body.p_revised_tenure,
        bank_reference: body.p_bank_reference,
        notes: body.p_notes,
      }
      loan.interest_rate = Number(body.p_new_rate)
      loan.interest_type = 'floating'
      state.interestHistory.unshift(hist)
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ loan, historyEntry: hist }),
      })
    }

    if (url.includes('/rpc/delete_protected_loan_document')) {
      if (String(body.p_confirm_phrase || '').trim().toUpperCase() !== 'DELETE') {
        return route.fulfill({
          status: 400,
          contentType: 'application/json',
          body: JSON.stringify({ message: 'Explicit confirmation phrase DELETE is required.' }),
        })
      }
      const idx = state.documents.findIndex((d) => d.id === body.p_document_id)
      const [removed] = idx >= 0 ? state.documents.splice(idx, 1) : [null]
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          deletedDocumentId: body.p_document_id,
          filePath: removed?.file_path || null,
          documentName: removed?.document_name || '',
        }),
      })
    }

    if (url.includes('/rpc/delete_loan_record')) {
      const loan = state.loans.find((l) => l.id === body.p_loan_id)
      if (body.p_archive_only) {
        if (loan) loan.status = 'archived'
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ archived: true, loan, deletedLinkedTransactions: 0 }),
        })
      }
      state.loans = state.loans.filter((l) => l.id !== body.p_loan_id)
      state.installments = state.installments.filter((i) => i.loan_id !== body.p_loan_id)
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ archived: false, deletedLoanId: body.p_loan_id, deletedLinkedTransactions: 0 }),
      })
    }

    return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' })
  })

  await page.addInitScript((session) => {
    window.localStorage.setItem('sb-finance-auth-token', JSON.stringify(session))
    window.localStorage.setItem(`ft_onboarding_complete_${session.user.id}`, 'true')
    window.sessionStorage.setItem(`ft_welcome_shown_${session.user.id}`, 'true')
  }, MOCK_SESSION)

  return state
}

test.describe('Loan Management Module End-to-End', () => {
  test('places Loan Management immediately below Transactions in desktop sidebar', async ({ page }) => {
    await setupStatefulLoanMock(page)
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/loans')

    const nav = page.locator('aside nav')
    await expect(nav).toBeVisible()
    const links = await nav.locator('a').allTextContents()
    const txIdx = links.findIndex((t) => t.trim() === 'Transactions')
    const loanIdx = links.findIndex((t) => t.trim() === 'Loan Management')
    expect(txIdx).toBeGreaterThanOrEqual(0)
    expect(loanIdx).toBe(txIdx + 1)
  })

  test('creates a new home loan with auto-calculated EMI and generates schedule', async ({ page }) => {
    await setupStatefulLoanMock(page, true)
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/loans')

    await page.getByTestId('add-loan-btn').click()
    await page.getByTestId('loan-form-name').fill('SBI Home Loan')
    await page.getByTestId('loan-form-lender').fill('State Bank of India')
    await page.getByTestId('loan-form-sanctioned').fill('3000000')
    await page.getByTestId('loan-form-disbursed').fill('3000000')
    await page.getByTestId('loan-form-rate').fill('8.5')
    await page.getByTestId('loan-form-tenure').fill('20')
    await page.getByTestId('loan-form-tenure-unit').selectOption('years')

    await expect(page.getByTestId('loan-form-estimated-emi')).toContainText('26,035')
    await page.getByTestId('loan-form-submit-btn').click()

    await page.getByLabel('Loan management sections').getByRole('button', { name: 'My Loans' }).click()
    await expect(page.getByText('SBI Home Loan')).toBeVisible()
    await expect(page.getByText('State Bank of India')).toBeVisible()
  })

  test('verifies expenses summary (₹44,800 / ₹30,44,800 / net cash received), EMI recording, prepayment scenarios, and details tabs', async ({
    page,
  }) => {
    await setupStatefulLoanMock(page)
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/loans/loan-home-1?tab=expenses')

    // Exact reference math check from prompt
    await expect(page.getByTestId('loan-total-expenses')).toContainText('44,800')
    await expect(page.getByTestId('loan-total-borrowing-cost')).toContainText('30,44,800')
    await expect(page.getByTestId('loan-net-received')).toContainText('29,88,200')

    // Click an expense row to pop up the Charge Detail Card modal
    await page.getByTestId('loan-expense-row-exp-1').click()
    const detailModal = page.getByTestId('loan-expense-detail-modal')
    await expect(detailModal).toBeVisible()
    await expect(detailModal).toContainText('Processing Fee')
    await expect(detailModal).toContainText('11,800')
    ensureScreenshotDir()
    await page.waitForTimeout(200)
    await page.screenshot({ path: `${SCREENSHOT_DIR}/loan-expense-card-popup.png` })
    await detailModal.getByRole('button', { name: 'Close', exact: true }).click()
    await expect(detailModal).not.toBeVisible()

    // Verify Add Charge / Fee modal includes payment method, reference #, notes, and protected receipt upload
    await page.getByTestId('add-loan-expense-btn').click()
    await expect(page.getByTestId('loan-expense-payment-method')).toBeVisible()
    await expect(page.getByTestId('loan-expense-tx-ref')).toBeVisible()
    await expect(page.getByTestId('loan-expense-notes')).toBeVisible()
    await expect(page.getByTestId('loan-expense-receipt-input')).toBeAttached()
    await expect(page.getByText('Attach Receipt / Bill (Image or PDF)')).toBeVisible()
    await page.getByRole('button', { name: 'Cancel' }).click()

    // Record EMI payment for installment #2
    await page.getByLabel('Loan detail sections').getByRole('button', { name: 'EMI Schedule' }).click()
    await page.getByTestId('mark-emi-paid-2').click()
    await page.getByTestId('emi-pay-submit').click()
    await expect(page.getByText('Recorded Payment History (2)')).toBeVisible()

    // Prepayment Scenario A & B UI
    await page.getByLabel('Loan detail sections').getByRole('button', { name: 'Prepayments' }).click()
    await page.getByTestId('prepayment-amount-input').fill('200000')
    await expect(page.getByTestId('prepayment-scenarios')).toBeVisible()
    await expect(page.getByText('Scenario B • Reduce Tenure (Keep EMI)')).toBeVisible()
    await expect(page.getByText('Scenario A • Reduce EMI (Keep Tenure)')).toBeVisible()
    await page.getByTestId('prepayment-submit-btn').click()
    await expect(page.getByText('2,00,000').first()).toBeVisible()

    // Interest History tab
    await page.getByLabel('Loan detail sections').getByRole('button', { name: 'Interest History' }).click()
    await expect(page.getByText('Record Floating Interest Rate Revision')).toBeVisible()

    // Documents tab
    await page.getByLabel('Loan detail sections').getByRole('button', { name: 'Documents' }).click()
    await expect(page.getByText('HDFC_Sanction_Letter.pdf')).toBeVisible()

    // Reports tab on hub
    await page.goto('/loans?tab=reports')
    await expect(page.getByText('Loan-Wise Cost & Savings Summary')).toBeVisible()
    await expect(page.getByText('Loan Charges & Taxes')).toBeVisible()
  })

  test('Notes tab beside Prepayments: auto-suggest, auto-correct, and typed DELETE protection on PDFs/images', async ({
    page,
  }) => {
    ensureScreenshotDir()
    await setupStatefulLoanMock(page)
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/loans')

    // Verify Notes sits immediately besides Prepayments on hub
    const hubNav = page.getByLabel('Loan management sections')
    await expect(hubNav).toBeVisible()
    const hubButtons = await hubNav.locator('button').allTextContents()
    const prepIdx = hubButtons.findIndex((t) => t.trim() === 'Prepayments')
    const notesIdx = hubButtons.findIndex((t) => t.trim() === 'Notes')
    expect(prepIdx).toBeGreaterThanOrEqual(0)
    expect(notesIdx).toBe(prepIdx + 1)

    await hubNav.getByRole('button', { name: 'Notes' }).click()
    await expect(page.getByText('Processing_Fee_GST_Receipt.pdf')).toBeVisible()

    // Open composer and verify auto-suggestion + live auto-correction
    await page.getByTestId('add-loan-note-btn').click()
    await expect(page.getByTestId('note-title-suggestions')).toBeVisible()

    const bodyInput = page.getByTestId('loan-note-body-input')
    await bodyInput.fill('Bank intrest')
    await bodyInput.pressSequentially(' ')
    await expect(bodyInput).toHaveValue('Bank interest ')
    await expect(page.getByTestId('note-autocorrect-banner')).toContainText('intrest')
    await expect(page.getByTestId('note-autocorrect-banner')).toContainText('interest')

    // Save note
    await page.getByTestId('loan-note-title-input').fill('Interest Revision Remark')
    await page.getByTestId('loan-note-submit-btn').click()
    await expect(page.getByText('Interest Revision Remark')).toBeVisible()

    // Screenshot of Notes vault
    await page.waitForTimeout(250)
    await page.screenshot({ path: `${SCREENSHOT_DIR}/loans-notes-desktop-light.png`, fullPage: true })

    // Verify protected delete requires typing DELETE
    await page.getByTestId('delete-protected-doc-doc-note-1').click()
    const confirmSubmit = page.getByTestId('protected-delete-submit-btn')
    await expect(confirmSubmit).toBeDisabled()
    await page.getByTestId('protected-delete-confirm-input').fill('NO')
    await expect(confirmSubmit).toBeDisabled()
    await page.getByTestId('protected-delete-confirm-input').fill('DELETE')
    await expect(confirmSubmit).toBeEnabled()
    await confirmSubmit.click()
    await expect(page.getByRole('alertdialog')).not.toBeVisible()
    await expect(page.getByTestId('loan-note-card-note-1').getByText('Processing_Fee_GST_Receipt.pdf')).not.toBeVisible()

    // Verify Notes also sits immediately beside Prepayments on Loan Details
    await page.goto('/loans/loan-home-1')
    const detailNav = page.getByLabel('Loan detail sections')
    await expect(detailNav).toBeVisible()
    const detailButtons = await detailNav.locator('button').allTextContents()
    const dPrepIdx = detailButtons.findIndex((t) => t.trim() === 'Prepayments')
    const dNotesIdx = detailButtons.findIndex((t) => t.trim() === 'Notes')
    expect(dPrepIdx).toBeGreaterThanOrEqual(0)
    expect(dNotesIdx).toBe(dPrepIdx + 1)
  })

  test('responsive overflow check across 6 viewports & captures screenshots', async ({ page }) => {
    ensureScreenshotDir()
    await setupStatefulLoanMock(page)

    const viewports = [
      { width: 360, height: 800 },
      { width: 375, height: 812 },
      { width: 390, height: 844 },
      { width: 430, height: 932 },
      { width: 768, height: 1024 },
      { width: 1440, height: 900 },
    ]

    for (const vp of viewports) {
      await page.setViewportSize(vp)
      await page.goto('/loans')
      await expect(page.getByRole('heading', { name: 'Loan Management', level: 2 })).toBeVisible()
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
      expect(overflow, `Horizontal overflow detected at ${vp.width}x${vp.height}`).toBe(false)
    }

    // Desktop Light screenshot
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/loans')
    await expect(page.getByTestId('loans-kpi-outstanding')).toBeVisible()
    await page.waitForTimeout(400)
    await page.screenshot({ path: `${SCREENSHOT_DIR}/loans-desktop-light.png`, fullPage: true })

    // Desktop Dark screenshot
    await page.evaluate(() => document.documentElement.classList.add('dark'))
    await page.waitForTimeout(250)
    await page.screenshot({ path: `${SCREENSHOT_DIR}/loans-desktop-dark.png`, fullPage: true })

    // Details Desktop Light screenshot
    await page.evaluate(() => document.documentElement.classList.remove('dark'))
    await page.goto('/loans/loan-home-1')
    await expect(page.locator('#main-content').getByRole('heading', { name: 'HDFC Home Loan — Flat 402' })).toBeVisible()
    await page.waitForTimeout(350)
    await page.screenshot({ path: `${SCREENSHOT_DIR}/loans-details-desktop-light.png`, fullPage: true })

    // Mobile Light screenshot
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/loans?tab=loans')
    await expect(page.getByText('HDFC Home Loan — Flat 402').first()).toBeVisible()
    await page.waitForTimeout(300)
    await page.screenshot({ path: `${SCREENSHOT_DIR}/loans-mobile-light.png`, fullPage: true })
  })
})
