---
description: Commit/push verification progress-bar reporting, live deploy status, and CI regression guardrails for Finance Tracker
---

# Finance Tracker Agent Rules

## Commit & Push Verification Reporting (Always Required)
Whenever creating a commit or pushing to remote:
1. Run `npm run check:push` (or `node scripts/commit-status.mjs`).
2. After pushing, run `npm run check:live -- --watch` (or `npm run push:watch`) to report **real live progress** from **Supabase**, **GitHub Actions**, and **Render** (never mocked values, never print secrets).
3. In your reply to the user, **always include**:
   - The **progress bar** output showing each stage (`Error Feedback Registry Check`, `Diff & Whitespace Check`, `Oxlint`, `Vitest`, `Master E2E & Security Audit`, `Dependency Security Audit`, `Production Build`).
   - A concise **PASS / WARN / FAIL** summary with exact elapsed time, warning count/details, commit hash, and push target.
   - Live **Supabase / GitHub Actions / Render** status table with progress bars and GitHub Actions run link.
   - If any check fails, stop before pushing and show the failing tail.

## Error Feedback Registry
- Log every user-reported error or bug feedback in `docs/ERROR_FEEDBACK_LOG.md` and add a matching regression check in `scripts/error-feedback-checks.json` so Stage 1 (`npm run check:errors`) verifies it before future commits and pushes.

## CI, Security & Accessibility Guardrails
- **GitHub Actions:** Never reference `secrets.*` in a job-level `if:` expression; inspect secrets inside a step's `env:` block and gate later steps on an output flag.
- **Supabase Migrations:** Always escape literal `%` as `%%` in PL/pgSQL `RAISE EXCEPTION`, use `rc.constraint_schema` (not `rc.table_schema`) with `information_schema.referential_constraints`, and guard tables created in later-sorting migrations with `to_regclass(...) IS NOT NULL`.
- **WCAG AA Contrast:** Do not place `text-slate-500` on light-mode `bg-slate-100` / `bg-slate-50` (`4.34:1` < `4.5:1`); use `text-slate-600` or darker.
- **Playwright Mocks:** Keep `**/realtime/v1/**` WebSocket routes closed in E2E helpers so mock tokens never send `MalformedJWT` requests to live Supabase.
- **Secrets Hygiene:** Keep `RENDER_API_KEY`, `RENDER_SERVICE_ID`, `RENDER_APP_URL`, and `GITHUB_TOKEN` only in local gitignored `.env.local` — never commit them and never prefix them with `VITE_`.
