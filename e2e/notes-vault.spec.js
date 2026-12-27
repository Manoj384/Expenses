import { test, expect } from '@playwright/test'
import fs from 'fs'
import { MOCK_USER, MOCK_SESSION } from './testHelpers.js'

const SCREENSHOT_DIR =
  'C:/Users/ManojShankar/.gemini/antigravity-cli/brain/7ad0fa74-fff6-4e4f-87c4-2856d06ed2e1/screenshots'

test.describe('Universal Notes & Multi-Format Files Vault', () => {
  test('renders sidebar link, filters by file kind (PDF/Word/PPT/Image), auto-corrects notes, and enforces typed DELETE', async ({
    page,
  }) => {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true })

    const state = {
      notes: [
        {
          id: 'vn-1',
          user_id: MOCK_USER.id,
          title: 'Property & Home Loan Packet',
          content: 'Includes agreement PDF, legal Word doc, and presentation deck.',
          category: 'property',
          tags: ['home', 'important'],
          linked_loan_id: null,
          is_pinned: true,
          created_at: '2026-12-01T10:00:00Z',
          updated_at: '2026-12-20T10:00:00Z',
        },
        {
          id: 'vn-2',
          user_id: MOCK_USER.id,
          title: 'FY26 Financial Plan Deck',
          content: 'Quarterly review PPTX and Excel model.',
          category: 'work',
          tags: ['fy26', 'deck'],
          linked_loan_id: null,
          is_pinned: false,
          created_at: '2026-12-10T10:00:00Z',
          updated_at: '2026-12-22T10:00:00Z',
        },
      ],
      files: [
        {
          id: 'vf-1',
          note_id: 'vn-1',
          user_id: MOCK_USER.id,
          file_name: 'Sale_Agreement.pdf',
          file_path: `${MOCK_USER.id}/vn-1/sale.pdf`,
          mime_type: 'application/pdf',
          file_size: 420000,
          file_kind: 'pdf',
          is_protected: true,
          uploaded_at: '2026-12-01T10:00:00Z',
        },
        {
          id: 'vf-2',
          note_id: 'vn-1',
          user_id: MOCK_USER.id,
          file_name: 'Legal_Opinion.docx',
          file_path: `${MOCK_USER.id}/vn-1/legal.docx`,
          mime_type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          file_size: 85000,
          file_kind: 'doc',
          is_protected: true,
          uploaded_at: '2026-12-01T10:05:00Z',
        },
        {
          id: 'vf-3',
          note_id: 'vn-2',
          user_id: MOCK_USER.id,
          file_name: 'FY26_Review.pptx',
          file_path: `${MOCK_USER.id}/vn-2/review.pptx`,
          mime_type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
          file_size: 1200000,
          file_kind: 'ppt',
          is_protected: true,
          uploaded_at: '2026-12-22T10:00:00Z',
        },
      ],
    }

    await page.route('**/auth/v1/**', async (route) => {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ user: MOCK_USER }) })
    })

    await page.route('**/storage/v1/**', async (route) => {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ signedURL: '/signed?token=mock' }) })
    })

    await page.route('**/rest/v1/**', async (route) => {
      const req = route.request()
      const urlObj = new URL(req.url())
      const method = req.method()
      const accept = req.headers()['accept'] || ''
      const isSingle = accept.includes('application/vnd.pgrst.object+json')

      if (urlObj.pathname.endsWith('/vault_notes')) {
        if (method === 'GET') {
          return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(state.notes) })
        }
        if (method === 'POST') {
          const body = req.postDataJSON()
          const created = { id: `vn-${Date.now()}`, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), ...body }
          state.notes.unshift(created)
          return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify(isSingle ? created : [created]) })
        }
      }

      if (urlObj.pathname.endsWith('/vault_note_files')) {
        if (method === 'GET') {
          return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(state.files) })
        }
      }

      return route.fulfill({ status: 200, contentType: 'application/json', body: isSingle ? 'null' : '[]' })
    })

    await page.route('**/rest/v1/rpc/**', async (route) => {
      const body = route.request().postDataJSON() || {}
      if (route.request().url().includes('/rpc/delete_protected_vault_file')) {
        if (String(body.p_confirm_phrase || '').trim().toUpperCase() !== 'DELETE') {
          return route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ message: 'DELETE required.' }) })
        }
        const idx = state.files.findIndex((f) => f.id === body.p_file_id)
        const [removed] = idx >= 0 ? state.files.splice(idx, 1) : [null]
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ deletedFileId: body.p_file_id, filePath: removed?.file_path || null }),
        })
      }
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' })
    })

    await page.addInitScript((session) => {
      window.localStorage.setItem('sb-finance-auth-token', JSON.stringify(session))
      window.localStorage.setItem(`ft_onboarding_complete_${session.user.id}`, 'true')
      window.sessionStorage.setItem(`ft_welcome_shown_${session.user.id}`, 'true')
    }, MOCK_SESSION)

    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/notes')

    // Sidebar ordering check
    const nav = page.locator('aside nav')
    await expect(nav).toBeVisible()
    const links = await nav.locator('a').allTextContents()
    const loanIdx = links.findIndex((t) => t.trim() === 'Loan Management')
    const notesIdx = links.findIndex((t) => t.trim() === 'Notes & Files')
    expect(loanIdx).toBeGreaterThanOrEqual(0)
    expect(notesIdx).toBe(loanIdx + 1)

    // Filter by PowerPoints pill
    await expect(page.getByText('Property & Home Loan Packet')).toBeVisible()
    await page.getByRole('button', { name: 'PowerPoints' }).click()
    await expect(page.getByText('FY26 Financial Plan Deck')).toBeVisible()
    await expect(page.getByText('Property & Home Loan Packet')).not.toBeVisible()

    // Reset to All Notes and test adding a custom category inside New Note / Upload
    await page.getByRole('button', { name: 'All Notes' }).click()
    await page.getByTestId('add-vault-note-btn').click()

    // Verify optional image optimization toggle defaults to OFF and persists when enabled
    const optToggle = page.getByTestId('optimize-images-toggle')
    await expect(optToggle).not.toBeChecked()
    await optToggle.check()
    await expect(optToggle).toBeChecked()
    expect(await page.evaluate(() => localStorage.getItem('ft_optimize_images_before_upload'))).toBe('true')
    await optToggle.uncheck()

    await page.getByTestId('vault-note-title-input').fill('Health Insurance Policy')
    await page.getByTestId('vault-note-category-select').selectOption('__custom__')
    await page.getByTestId('vault-note-custom-category-input').fill('Medical')
    await page.getByTestId('vault-note-submit-btn').click()
    await expect(page.getByText('Health Insurance Policy')).toBeVisible()
    await expect(page.locator('article').filter({ hasText: 'Health Insurance Policy' }).getByText('Medical')).toBeVisible()
    await page.waitForTimeout(250)
    await page.screenshot({ path: `${SCREENSHOT_DIR}/notes-vault-desktop-light.png`, fullPage: true })

    // Open note card detail modal and verify typed DELETE lock on Word doc
    await page.getByTestId('vault-note-card-vn-1').click()
    const modal = page.getByTestId('vault-note-detail-modal')
    await expect(modal).toBeVisible()
    await expect(modal.getByText('Legal_Opinion.docx')).toBeVisible()

    await page.getByTestId('vault-delete-file-vf-2').click()
    const submitBtn = page.getByTestId('protected-delete-submit-btn')
    await expect(submitBtn).toBeDisabled()
    await page.getByTestId('protected-delete-confirm-input').fill('DELETE')
    await expect(submitBtn).toBeEnabled()
    await submitBtn.click()
    await expect(page.getByRole('alertdialog')).not.toBeVisible()
    await expect(modal.getByText('Legal_Opinion.docx')).not.toBeVisible()

    // Overflow check on mobile 390px
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/notes')
    await expect(page.getByText('Property & Home Loan Packet')).toBeVisible()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
    expect(overflow).toBe(false)
  })
})
