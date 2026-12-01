import { test, expect } from '@playwright/test'

/**
 * Real Supabase Local Instance RLS Cross-User Isolation Integration Test
 *
 * How to run against a real local Supabase stack:
 *   1. npx supabase start
 *   2. Set SUPABASE_LOCAL_URL=http://127.0.0.1:54321
 *      SUPABASE_ANON_KEY=<local anon key>
 *      SUPABASE_SERVICE_ROLE_KEY=<local service_role key>
 *   3. npm run test:e2e:rls
 */

const SUPABASE_URL = process.env.SUPABASE_LOCAL_URL || process.env.VITE_SUPABASE_URL || 'http://127.0.0.1:54321'
const ANON_KEY = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || ''
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || ''
const STAGING_USER_A_EMAIL = process.env.SUPABASE_TEST_USER_A_EMAIL || ''
const STAGING_USER_A_PASSWORD = process.env.SUPABASE_TEST_USER_A_PASSWORD || ''
const STAGING_USER_B_EMAIL = process.env.SUPABASE_TEST_USER_B_EMAIL || ''
const STAGING_USER_B_PASSWORD = process.env.SUPABASE_TEST_USER_B_PASSWORD || ''
const HAS_STAGING_ACCOUNTS = Boolean(
  ANON_KEY &&
  STAGING_USER_A_EMAIL &&
  STAGING_USER_A_PASSWORD &&
  STAGING_USER_B_EMAIL &&
  STAGING_USER_B_PASSWORD
)

async function isSupabaseReachable() {
  if (!ANON_KEY || (!SERVICE_ROLE_KEY && !HAS_STAGING_ACCOUNTS)) return false
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/`, {
      headers: { apikey: ANON_KEY },
      signal: AbortSignal.timeout(3000),
    })
    return res.ok || res.status === 401
  } catch {
    return false
  }
}

async function signInUser(email, password) {
  const tokenRes = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: {
      apikey: ANON_KEY,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ email, password }),
  })
  if (!tokenRes.ok) {
    throw new Error(`Failed to sign in test user ${email}: ${tokenRes.status}`)
  }
  const session = await tokenRes.json()
  return { user: session.user, session }
}

async function createAndSignInUser(email, password) {
  const createRes = await fetch(`${SUPABASE_URL}/auth/v1/admin/users`, {
    method: 'POST',
    headers: {
      apikey: SERVICE_ROLE_KEY,
      Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      email,
      password,
      email_confirm: true,
    }),
  })
  if (!createRes.ok) {
    throw new Error(`Failed to create test user ${email}: ${createRes.status}`)
  }
  const userData = await createRes.json()
  const signed = await signInUser(email, password)
  return { user: userData, session: signed.session }
}

async function deleteTestUser(userId) {
  if (!userId || !SERVICE_ROLE_KEY) return
  await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${userId}`, {
    method: 'DELETE',
    headers: {
      apikey: SERVICE_ROLE_KEY,
      Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
    },
  }).catch(() => {})
}

test.describe('Real Supabase RLS Cross-User Isolation Integration', () => {
  let available = false
  let userA = null
  let userB = null

  let provisionedEphemeral = false

  test.beforeAll(async () => {
    available = await isSupabaseReachable()
    if (!available) return

    if (HAS_STAGING_ACCOUNTS) {
      userA = await signInUser(STAGING_USER_A_EMAIL, STAGING_USER_A_PASSWORD)
      userB = await signInUser(STAGING_USER_B_EMAIL, STAGING_USER_B_PASSWORD)
    } else {
      provisionedEphemeral = true
      const suffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`
      userA = await createAndSignInUser(`rls-a-${suffix}@example.com`, 'TestPass!123')
      userB = await createAndSignInUser(`rls-b-${suffix}@example.com`, 'TestPass!123')
    }
  })

  test.afterAll(async () => {
    if (!available || !provisionedEphemeral) return
    await deleteTestUser(userA?.user?.id)
    await deleteTestUser(userB?.user?.id)
  })

  test('RLS blocks User B from reading or mutating User A financial rows', async ({ page }) => {
    test.skip(!available, 'Local Supabase instance not running (start with `npx supabase start` + env keys).')

    const tokenA = userA.session.access_token
    const tokenB = userB.session.access_token
    const idA = userA.user.id

    // 1. Seed User A transaction & custom asset via real REST endpoint using User A's JWT
    const txRes = await fetch(`${SUPABASE_URL}/rest/v1/transactions`, {
      method: 'POST',
      headers: {
        apikey: ANON_KEY,
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
        Prefer: 'return=representation',
      },
      body: JSON.stringify({
        user_id: idA,
        type: 'expense',
        amount: 9999,
        date: new Date().toISOString().slice(0, 10),
        note: 'USER_A_CONFIDENTIAL_SECRET',
      }),
    })
    expect(txRes.ok).toBe(true)
    const [createdTx] = await txRes.json()

    const nwRes = await fetch(`${SUPABASE_URL}/rest/v1/net_worth_history`, {
      method: 'POST',
      headers: {
        apikey: ANON_KEY,
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
        Prefer: 'return=representation',
      },
      body: JSON.stringify({
        user_id: idA,
        snapshot_month: '2026-11',
        total_assets: 500000,
        total_liabilities: 0,
        net_worth: 500000,
      }),
    })
    expect(nwRes.ok).toBe(true)

    // 2. Verify User B cannot read User A's transaction or net_worth_history rows
    const readTxAsB = await fetch(`${SUPABASE_URL}/rest/v1/transactions?id=eq.${createdTx.id}`, {
      headers: { apikey: ANON_KEY, Authorization: `Bearer ${tokenB}` },
    })
    expect(readTxAsB.ok).toBe(true)
    expect(await readTxAsB.json()).toEqual([])

    const readNwAsB = await fetch(`${SUPABASE_URL}/rest/v1/net_worth_history?user_id=eq.${idA}`, {
      headers: { apikey: ANON_KEY, Authorization: `Bearer ${tokenB}` },
    })
    expect(readNwAsB.ok).toBe(true)
    expect(await readNwAsB.json()).toEqual([])

    // 3. Verify User B cannot spoof insert with user_id = User A (403 RLS policy violation)
    const spoofInsert = await fetch(`${SUPABASE_URL}/rest/v1/transactions`, {
      method: 'POST',
      headers: {
        apikey: ANON_KEY,
        Authorization: `Bearer ${tokenB}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        user_id: idA,
        type: 'expense',
        amount: 123,
        date: new Date().toISOString().slice(0, 10),
        note: 'SPOOFED_BY_B',
      }),
    })
    expect(spoofInsert.status).toBeGreaterThanOrEqual(400)

    // 4. Verify User B's browser UI never shows User A's confidential transaction
    await page.addInitScript((session) => {
      window.localStorage.setItem('sb-finance-auth-token', JSON.stringify(session))
      window.localStorage.setItem(`ft_onboarding_complete_${session.user.id}`, 'true')
    }, userB.session)

    await page.goto('/transactions')
    await expect(page.locator('body')).not.toContainText('USER_A_CONFIDENTIAL_SECRET')
  })
})
