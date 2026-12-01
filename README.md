# Finance Tracker — Wealth & Portfolio OS

Personal finance, investment, debt, and AI copilot web application built with **React**, **Vite**, **Tailwind CSS**, and **Supabase** (PostgreSQL + Row Level Security + Deno Edge Functions).

---

## Core Features

- **5-Second Dashboard (`/`):** Net Worth, Earned, Operating Spend, Savings / Transfers, Invested Value, Total Debt, 6-Month Cashflow Trend, Category Breakdown, and Upcoming Commitments powered by SQL RPC `get_operating_summary` with client-side fallback (`financialMathCore.js`).
- **Transactions (`/transactions`):** Multi-currency entry, receipt attachments via private signed storage URLs, background AI category sentinel, bank/SMS/Excel statement import (`read-excel-file` / PDF.js / Tesseract OCR), and IndexedDB offline sync with 3-way field-level conflict resolution.
- **Planning (`/planning`):** Monthly budgets with 50/30/20 velocity tracking, recurring bill reminders, and SIP-linked savings goals (`goal_metadata` + `goals` tables).
- **Investments & Wealth (`/investments`):** Mutual fund portfolio tracking with AMFI live NAV caching, Groww `.xlsx`/`.csv` import/export, SIP schedules (month-end & leap-year clamped) with XIRR Newton-Raphson solver, net worth snapshots, Debts/Borrowings payoff optimizer (Snowball & Avalanche), and Splitwise group/trip settlement ledger with collaborator passcode-protected sharing.
- **Reports & AI Assistant (`/reports`, `/ai-copilot`):** Multi-period analytics, FIRE & income tax calculators, natural-language command routing, two-step confirmed AI proposals, and AES-GCM-256 encrypted backup/restore.

---

## Project Structure

```text
finance-tracker/
├── docs/                        # Developer guides (Telegram bot setup, architecture notes)
├── e2e/                         # Playwright desktop/mobile E2E, a11y, and Supabase RLS specs
├── public/                      # PWA manifest, icons, and explicit-rule Service Worker (sw.js)
├── src/
│   ├── components/              # Shared modals, layout cockpit, navigation, charts
│   ├── config/                  # Centralized navigation (navigation.js)
│   ├── context/                 # AuthContext (clears ft_* caches on sign-out), Theme, Currency, Admin PIN
│   ├── features/                # Modular feature slices (ai, debts, goals, sips, splitwise, dashboard)
│   ├── lib/                     # Supabase client & offline localDB helpers
│   ├── pages/                   # Route views & consolidated hub workspaces
│   ├── services/                # Shared API services
│   └── utils/                   # Financial math core, XIRR, parsers, crypto, offline queue, safeStorage
└── supabase/
    ├── functions/               # Deno Edge Functions (ai-gateway, shared-trip, telegram-bot)
    └── migrations/              # Forward-only SQL schema & RLS migrations (001–014)
```

---

## Environment Variables

Configure locally in `.env` (never commit `.env` or put server secrets in `VITE_*` variables):

| Variable | Where | Purpose |
| :--- | :--- | :--- |
| `VITE_SUPABASE_URL` | Frontend `.env` / Render | Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | Frontend `.env` / Render | Public Supabase anonymous key (scoped by RLS) |
| `VITE_APP_URL` | Frontend `.env` / Render | Canonical app origin for shared trip links |
| `GEMINI_API_KEY` | Supabase Edge Secret | Gemini key used solely inside `ai-gateway` |
| `APP_ORIGIN` | Supabase Edge Secret | Allowed browser origin for Edge Function CORS |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `TELEGRAM_ALLOWED_CHAT_ID`, `TELEGRAM_FINANCE_USER_ID` | Supabase Edge Secrets | Used strictly server-side in `telegram-bot` |

---

## Local Development & Verification Commands

```bash
npm install
npm run dev          # Start Vite dev server on http://localhost:5173
npm run lint         # Oxlint check (0 warnings / 0 errors enforced)
npm test             # Vitest unit test suite
npm run audit        # 83-point architecture, math, and security audit (e2e_master_audit.mjs)
npm run build        # Production bundle build
npm run test:e2e     # Playwright Desktop & Mobile Chromium suite + @axe-core/playwright WCAG AA checks
npm run test:e2e:rls # Live Supabase cross-user RLS isolation integration test
```

---

## Database Migrations & Edge Functions

Apply migrations sequentially in your Supabase project (`supabase/migrations/001_*.sql` through `014_security_storage_and_rpc.sql`):

```bash
npx supabase db push
npx supabase functions deploy ai-gateway
npx supabase functions deploy shared-trip
npx supabase functions deploy telegram-bot --no-verify-jwt
```

See [SECURITY_DEPLOYMENT.md](./SECURITY_DEPLOYMENT.md) and [docs/telegram-bot-deployment.md](./docs/telegram-bot-deployment.md) for production checklist details.

---

## Security & Privacy Model

- **Database Isolation:** All financial tables enforce Postgres Row Level Security (`auth.uid() = user_id` / `owner_id`) and `get_operating_summary` runs with `SECURITY INVOKER`.
- **Private Receipts:** Receipt files are stored in the private `receipts` bucket scoped by user folder and viewed via short-lived signed URLs (`resolveReceiptUrl`).
- **AI Privacy & Gateway:** User AI requests route through authenticated `ai-gateway` with JWT verification and PII/privacy controls. Local chat history persistence in `AiChatbotWidget` is **disabled by default** (opt-in and user-scoped).
- **Shared Trip Collaborator Passcodes:** Passcodes in `shared-trip` use salted PBKDF2 (`210,000` iterations, SHA-256) with constant-time verification and per-token attempt rate limiting.
- **Deployment Headers:** [render.yaml](./render.yaml) sets `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and `Permissions-Policy`.
