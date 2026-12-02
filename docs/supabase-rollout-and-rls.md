# Live Supabase Rollout & Staging CI RLS Verification

This guide covers deploying the database migrations and Supabase Edge Functions added during security, privacy, and cross-device hardening, plus configuring GitHub Actions secrets so staging RLS tests run in CI.

## 1. Apply Pending SQL Migrations

Run via the linked Supabase CLI project inside `finance-tracker/`:

```bash
npx supabase link --project-ref <YOUR_PROJECT_REF>
npx supabase db push
```

Pending migrations covered:
- `014_security_storage_and_rpc.sql` — Private `receipts` bucket with owner RLS, shared-trip passcode hash column, durable `debt_repayments` & `goal_metadata` tables, and `get_operating_summary` RPC.
- `015_shared_trip_rate_limits.sql` — Durable Postgres brute-force protection table (`public.shared_trip_rate_limits`) and `check_and_record_trip_auth_attempt(...)` RPC.
- `016_transaction_time_and_receipt_path.sql` — Cross-device `tx_time` and `receipt_path` columns on `public.transactions`.

## 2. Deploy Edge Functions

Deploy both authenticated Edge Functions:

```bash
npx supabase functions deploy ai-gateway
npx supabase functions deploy shared-trip
```

Ensure required Edge Function secrets are set (`GEMINI_API_KEY`, `APP_ORIGIN`, `SUPABASE_SERVICE_ROLE_KEY`, etc.).

## 3. Enable Live Staging RLS Tests in GitHub Actions

`.github/workflows/ci.yml` includes both `rls-integration` (ephemeral local Supabase CLI container) and `rls-integration-staging` (real staging project). To activate `rls-integration-staging`, add these repository secrets under **GitHub -> Settings -> Secrets and variables -> Actions**:

- `STAGING_SUPABASE_URL`
- `STAGING_SUPABASE_ANON_KEY`
- `SUPABASE_TEST_USER_A_EMAIL`
- `SUPABASE_TEST_USER_A_PASSWORD`
- `SUPABASE_TEST_USER_B_EMAIL`
- `SUPABASE_TEST_USER_B_PASSWORD`

When configured, pushes/PRs to `main` execute `npm run test:e2e:rls` automatically against real staging RLS policies without skipping.
