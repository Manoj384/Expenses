/**
 * Playwright E2E Mock Session Helper
 * Seeds authenticated Supabase session into local storage
 */

export const MOCK_USER = {
  id: '00000000-0000-0000-0000-000000000001',
  aud: 'authenticated',
  role: 'authenticated',
  email: 'test@example.com',
}

export const MOCK_SESSION = {
  access_token: 'fake-jwt-token-for-e2e-testing',
  token_type: 'bearer',
  expires_in: 360000,
  expires_at: Math.floor(Date.now() / 1000) + 360000,
  refresh_token: 'fake-refresh-token-for-e2e',
  user: MOCK_USER,
}

export async function injectMockAuthSession(page) {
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
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ user: MOCK_USER }),
    })
  })

  // Prevent mock E2E tokens from connecting to live Supabase Realtime WebSockets (avoids MalformedJWT logs)
  if (typeof page.routeWebSocket === 'function') {
    await page.routeWebSocket('**/realtime/v1/**', (ws) => {
      ws.close()
    })
  }

  await page.addInitScript((session) => {
    window.localStorage.setItem('sb-finance-auth-token', JSON.stringify(session))
    window.localStorage.setItem('ft_onboarding_complete_00000000-0000-0000-0000-000000000001', 'true')
    window.sessionStorage.setItem('ft_welcome_shown_00000000-0000-0000-0000-000000000001', 'true')
  }, MOCK_SESSION)
}
