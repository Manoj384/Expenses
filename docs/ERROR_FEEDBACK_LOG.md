# Error Feedback Registry

Every bug or error feedback reported during development is permanently recorded here and automatically re-checked on every `git push` / `npm run check:push` via `scripts/check-error-feedback.mjs` (backed by `scripts/error-feedback-checks.json`).

When reporting a new issue, add an entry here AND a matching check in `scripts/error-feedback-checks.json` so it can never regress silently.

| ID | Date | Error Feedback Reported | Root Cause & Fix | Automated Check | Status |
| --- | --- | --- | --- | --- | --- |
| `ERR-001` | 2026-12-27 | `42601: too few parameters specified for RAISE` in `record_loan_interest_change` | Literal `%` in `'0% and 100%'` treated as PL/pgSQL format specifier → escaped to `0%% and 100%%` in `018_loan_management.sql` | Forbids unescaped `'Interest rate must be between 0% and 100%.'` | FIXED |
| `ERR-002` | 2026-12-27 | `42703: column rc.table_schema does not exist` in `019_loan_notes_and_protected_docs.sql` | `information_schema.referential_constraints` uses `constraint_schema` → switched to `rc.constraint_schema` | Forbids `rc.table_schema` across all `supabase/migrations/*.sql` | FIXED |
| `ERR-003` | 2026-12-27 | `"reminder"` misclassified as `payment_proof` in Loan Notes | Substring regex `/emi/` matched `"r-emi-nder"` → switched to word-boundary `\bemi\b` | Requires `\b` boundary in `inferNoteCategoryFromText` | FIXED |
| `ERR-004` | 2026-12-27 | `ConfirmDialog` Cancel button & custom labels broken across 17 call sites | Callers passed `onClose`/`confirmLabel`/`danger` instead of `onCancel`/`confirmText`/`confirmVariant` | Scans `src/` for `<ConfirmDialog` using `onClose=`, `confirmLabel=`, or bare `danger` | FIXED |
| `ERR-005` | 2026-12-27 | `Invalid workflow file: .github/workflows/ci.yml` (`Unrecognized named-value: 'secrets'`) | `secrets.*` used inside job-level `if:` → moved to step `env:` + output flag | Forbids `if:.*secrets\.` in `.github/workflows/*.yml` | FIXED |
| `ERR-006` | 2026-12-27 | `ERROR: relation "public.emc_documents" does not exist (42P01)` in CI | `011_*` sorts before `20261005_*` on fresh DBs → guarded with `to_regclass(...) IS NOT NULL` | Requires `to_regclass('public.emc_documents')` in `011_phase1_security_hardening.sql` | FIXED |
| `ERR-007` | 2026-12-27 | Dashboard Cashflow Trend ignored `Last Month` / `3 Months` | `historicalTrends` hardcoded `lastNMonths(6)` → synced dynamically with `datePreset`, month picker, and `1M/3M/6M/12M` switcher | Forbids `lastNMonths(6)` in `Dashboard.jsx` | FIXED |
| `ERR-008` | 2026-12-27 | Loan Expenses modal missing Payment Method & Transaction Reference # inputs | State/view modal had `payment_method` & `transaction_reference`, form lacked inputs → added both + Notes | Requires `loan-expense-payment-method` & `loan-expense-tx-ref` test IDs | FIXED |
| `ERR-009` | 2026-12-27 | Dashboard `e2e/a11y.spec.js` WCAG AA color-contrast failure (`4.34:1`) | `text-slate-500` on `bg-slate-100` in Cashflow Trend toggle → switched to `text-slate-600` | Checks toggle uses `text-slate-600` instead of `text-slate-500` | FIXED |
| `ERR-010` | 2026-12-27 | `MalformedJWT` logged in live Supabase during Playwright runs | Mock token connected to unmocked `**/realtime/v1/**` WebSocket → closed via `page.routeWebSocket` in `e2e/testHelpers.js` | Requires `routeWebSocket('**/realtime/v1/**'` in `e2e/testHelpers.js` | FIXED |
| `ERR-011` | 2026-12-27 | Duplicate `graphify/` and `graphifyy/` folders inside repo | Removed duplicate legacy folders, kept only `Version_1.1/graphify-out/` | Forbids `graphify/` or `graphifyy/` dirs inside `finance-tracker/` | FIXED |
| `ERR-012` | 2026-12-27 | `es-toolkit` high-severity vulnerability (`GHSA-mc5p-3gj7-h877`) | Upgraded transitive `es-toolkit` to `1.54.0` via `npm audit fix` | Enforced by `npm audit --omit=dev --audit-level=high` stage | FIXED |
| `ERR-013` | 2026-12-27 | `getOptimizeImagesPref()` passed `'false'` as `safeStorageGet` context | `safeStorageGet(key, context)` expects a description string → fixed context label | Forbids `safeStorageGet(IMAGE_OPTIMIZE_PREF_KEY, 'false')` | FIXED |
| `ERR-014` | 2026-12-27 | Unable to add custom category in Notes & Files | Fixed enum CHECK on `vault_notes.category` → relaxed via `021_vault_custom_categories.sql` + `+ Add New Category...` UI | Requires `vault_notes_category_length_chk` in `021_vault_custom_categories.sql` | FIXED |
