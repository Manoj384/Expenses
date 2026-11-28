# Stage 1 Technical Audit Report & Codebase Inventory

**Application:** Personal Finance Intelligence System (`Version_1.1/finance-tracker`)  
**Audit Date:** 2026-11-28  
**Audit Status:** Completed  

---

## 1. Executive Summary

This comprehensive Stage 1 technical report provides an exhaustive architectural inventory of the existing Personal Finance Tracker deployed at `https://my-finance-tracker-b0fa.onrender.com/`. The codebase runs on **React 19 + Vite + Tailwind CSS v4**, backed by **Supabase PostgreSQL**, **Row Level Security (RLS)**, and **Supabase Edge Functions**.

The audit confirms that the application is rich in features (transactions, budgets, mutual funds, SIP schedules, debts, goal tracking, Splitwise group expense settlement, and bank statement parsing), passes an automated 65-test regression suite (`e2e_master_audit.mjs`), and compiles cleanly under Vite. However, it exhibits significant modal sprawl (over 30 popup dialogs), disparate AI utilities, and requires formal isolation between capital transfers and daily operating expenses.

---

## 2. Complete Application Route Inventory (18 Core Routes)

All 18 routes are mapped in `src/App.jsx`, wrapped in `ProtectedRoute` and `PageSuspense` components:

| Route Path | Page Component | Functional Purpose |
| :--- | :--- | :--- |
| `/` & `/dashboard` | `Dashboard.jsx` | Executive financial summary, cash flow trends, recent spends, and quick health metrics. |
| `/transactions` | `Transactions.jsx` | Full transaction ledger with search, multi-filter, pagination, and bulk export. |
| `/budgets` | `Budgets.jsx` | Monthly category spending caps, utilization meters, and burn pace tracking. |
| `/mutual-funds` | `MutualFunds.jsx` | Live AMFI NAV sync, Groww CSV holdings import, capital gains tax, and scheme overlap. |
| `/net-worth` | `NetWorth.jsx` | Asset vs. liability aggregation, asset distribution charts, and historical wealth progression. |
| `/sips` | `SIPs.jsx` | Recurring investment tracking, calendar due dates, month-end leap year clamping. |
| `/debts` | `Debts.jsx` | Loan liabilities, EMI due dates, principal tracking, and payoff calculators. |
| `/goals` | `Goals.jsx` | Target milestone tracking, target dates, priority ranking, and contribution logs. |
| `/statements` | `Statements.jsx` | Bank statement reconciliation, CSV/PDF upload, opening/closing balance verification. |
| `/bills` | `BillReminders.jsx` | Monthly recurring utility and credit card bills, due alerts, and payment markings. |
| `/reminders` | `Reminders.jsx` | Comprehensive notification and recurring alert hub. |
| `/splitwise` | `Splitwise.jsx` | Multi-payer group trip expenses, exact/percentage split math, and debt simplification. |
| `/past-expenses` | `PastExpenses.jsx` | Historical reference ledger for previous years' financial records. |
| `/reports` | `Reports.jsx` | Shareable monthly financial statements and income/expense breakdown charts. |
| `/ai-copilot` | `AiCopilotPage.jsx` | Conversational financial copilot, natural language expense queries, and insights. |
| `/financial-planning`| `FinancialPlanningPage.jsx` | Consolidated FIRE, Coast FIRE, Tax Regime, and cash flow forecast hub. |
| `/shared-trip/:token` | `SharedTripPage.jsx` | Public capability-token view for Splitwise trip participants (synced via edge function). |
| `/login` & `/signup` | `Login.jsx` & `Signup.jsx` | Supabase email/password authentication, validation, and session recovery. |

---

## 3. Database Schema & Tables Inventory

The database is defined across 13 SQL migration files in `supabase/migrations/`:

### Core Entities & Relationships
1. **`categories`**
   - Columns: `id (uuid pk)`, `user_id (uuid fk)`, `name (text)`, `type (text CHECK 'expense', 'income', 'debt', 'sip')`, `created_at`.
   - Constraints: `UNIQUE(user_id, name, type)`.
2. **`payment_methods`**
   - Columns: `id (uuid pk)`, `user_id (uuid fk)`, `name (text)`, `type (text CHECK 'cash', 'online', 'card', 'bank', 'other')`, `created_at`.
   - Constraints: `UNIQUE(user_id, name)`.
3. **`transactions`**
   - Columns: `id (uuid pk)`, `user_id (uuid fk)`, `type (text CHECK 'expense', 'income', 'debit', 'savings', 'investment', 'transfer')`, `amount (numeric(14,2))`, `category_id (uuid fk)`, `payment_method_id (uuid fk)`, `note (text)`, `date (date)`, `created_at`.
   - Indexes: Indexed on `user_id`, `date`, `type`, `category_id`, `payment_method_id`.
4. **`mutual_funds`**
   - Columns: `id (uuid pk)`, `user_id (uuid fk)`, `scheme_code (text)`, `scheme_name (text)`, `folio_number (text)`, `units (numeric)`, `invested_amount (numeric)`, `current_nav (numeric)`, `nav_date (date)`, `is_sip (boolean)`, `sip_amount (numeric)`, `sip_day (integer)`, `created_at`, `updated_at`.
   - Constraints: `UNIQUE(user_id, scheme_code, folio_number)`.
5. **`sips` & `sip_payments`**
   - Columns: `id (uuid pk)`, `user_id (uuid fk)`, `name (text)`, `amount (numeric)`, `frequency (text)`, `start_date (date)`, `next_due_date (date)`, `active (boolean)`, `created_at`.
   - Linked to `sip_payments (id, sip_id, amount, paid_on)`.
6. **`debts` & `debt_payments`**
   - Columns: `id (uuid pk)`, `user_id (uuid fk)`, `name (text)`, `principal (numeric)`, `outstanding (numeric)`, `emi (numeric)`, `due_day (integer)`, `interest_rate (numeric)`, `category (text)`, `lender_contact (text)`, `notes (text)`.
7. **`goals`**
   - Columns: `id (uuid pk)`, `user_id (uuid fk)`, `name (text)`, `target_amount (numeric)`, `current_amount (numeric)`, `target_date (date NOT NULL)`, `category (text)`, `priority (text)`, `status (text)`.
8. **`budgets`**
   - Columns: `id (uuid pk)`, `user_id (uuid fk)`, `category_id (uuid fk)`, `month (text YYYY-MM)`, `limit_amount (numeric)`.
9. **`shared_splitwise_groups`**
   - Columns: `id (uuid pk)`, `share_token (text UNIQUE)`, `owner_id (uuid fk)`, `group_name (text)`, `members (jsonb)`, `expenses (jsonb)`, `total_spend (numeric)`, `created_at`, `updated_at`, `expires_at`.

---

## 4. Financial Calculation Engine Audit

| Calculation Area | Implementation File | Mathematical Formula & Logic | Validation Status |
| :--- | :--- | :--- | :--- |
| **Net Worth** | `NetWorth.jsx`, `Dashboard.jsx` | `(Cash Balances + Mutual Funds NAV Valuation) - Total Outstanding Debts`. | Verified in `e2e_master_audit.mjs` |
| **XIRR Annualized Return** | `src/utils/xirr.js` | Newton-Raphson root solver: $\sum \frac{C_i}{(1 + r)^{(d_i - d_0)/365}} = 0$. Tolerates irregular cash flows. | Verified in `SEC-10-04` |
| **FY 2026-27 Income Tax** | `src/utils/taxCalculator.js` | New Regime slabs (0-4L nil, 4-8L 5%, 8-12L 10%, 12-16L 15%, 16-20L 20%, 20-24L 25%, >24L 30%; ₹75k Std Deduction + Sec 87A rebate giving ₹0 tax up to ₹7.75L). | Verified in `SEC-20-01` |
| **SIP Date Clamping** | `src/utils/sipUtils.js` | Leap year February 29th clamping and 31st to 30-day month clamping. | Verified in `SEC-08-03/04/05` |
| **Debt Payoff Accelerator** | `src/utils/debtRepository.js` | Snowball (sort by lowest balance asc) vs. Avalanche (sort by highest APR desc). | Verified in `SEC-13-01` |
| **Budget Velocity & 50/30/20** | `src/utils/budgetVelocityEngine.js`| Daily allowable pace $= \frac{\text{Remaining Limit}}{\text{Days Left in Month}}$; classifies into Needs (50%), Wants (30%), Savings (20%). | Verified in `SEC-27-02` |

---

## 5. Security & Edge Gateway Architecture

- **Supabase Edge Function (`ai-gateway`):**
  - Keeps `GEMINI_API_KEY` strictly server-side in Supabase Secrets.
  - Requires Bearer auth header containing valid Supabase session JWT.
  - Restricts origins to localhost and authorized production origins (`APP_ORIGIN`).
  - Limits payload size: 20,000 max prompt characters, 10MB maximum request body, and restricts attachment MIME types to `image/jpeg`, `image/png`, `image/webp`, and `application/pdf`.
- **Row Level Security (RLS):**
  - All user tables enforce `auth.uid() = user_id`.
  - Public reads and writes are restricted; link sharing for Splitwise groups relies on token hashing.
- **PIN Cryptography:**
  - `src/utils/cryptoPin.js` enforces PBKDF2 with SHA-256 and 100,000 iterations for application lock and admin access.

---

## 6. Existing Test & Verification Suite

- **Master Regression Suite:** `e2e_master_audit.mjs` executes 65 assertions across 27 sections covering architecture, schema constraints, multi-tenant IDOR immunity, financial math, timezone isolation, AI sentinels, and offline resilience.
- **Static Analysis:** `oxlint` runs with 0 errors and 0 warnings across 185 files.
- **End-to-End Suite:** Playwright tests configured in `e2e/` testing browser flows.
