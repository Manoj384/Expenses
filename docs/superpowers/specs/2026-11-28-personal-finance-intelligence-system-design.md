# Design Document: AI-Powered Personal Finance Intelligence System

**Date:** 2026-11-28  
**Author:** Antigravity Architect & Engineering Team  
**Status:** Pending Review  
**Target Application:** Personal Finance Tracker (`Version_1.1/finance-tracker`)  
**Deployment Target:** Render (`https://my-finance-tracker-b0fa.onrender.com/`) + Supabase Backend  

---

## 1. Intent and the Why

The goal is to upgrade the existing deployed Personal Finance Tracker into an **AI-Powered Personal Finance Intelligence System**. 
Currently, the application is functionally rich (featuring transactions, budgets, mutual funds, SIPs, debts, statements, Splitwise, and automated checks), but it suffers from:
1. **Cognitive Overhead & Modal Bloat:** Over 30 separate popups, floating widgets, and tools scattered across an 18-tab sidebar.
2. **Double-Counting Risks:** Transfers, SIP investments, and debt principal repayments risk being conflated with daily operational expenses in aggregated summaries.
3. **Fragmented Intelligence:** AI tools (anomaly detection, chatbot, auto-pilot, OCR, and voice companion) operate as isolated experiments rather than a unified, grounded financial copilot.
4. **Data Reliability & Safety:** Need for strict server-side RLS enforcement, capability-token link protection, PBKDF2 PIN hashing, and verified, atomic backup/restore workflows.

This project delivers an **upgrade** of the existing application in place—preserving 100% of existing user data, database schemas, financial calculation formulas, and active URLs—while consolidating the experience into a cohesive, quiet, and reliable financial intelligence platform.

---

## 2. Goals, Non-Goals, and Anti-Goals

### Goals
- **Consolidate Navigation (4-Pillar Cockpit):** Group all capabilities into 4 logical pillars (Daily Cashflow, Wealth & Portfolio, Liabilities & Planning, and AI Copilot) without breaking existing URL routes.
- **Eliminate Modal Bloat:** Transition standalone popup modals into contextual slide-out drawers or inline tab views.
- **Strict Grounding for AI:** The AI Assistant must only answer questions grounded in actual user records fetched from Supabase. Never hallucinate or fabricate transactions or statistics.
- **Two-Step Confirmation for Mutations:** Any action proposed by AI (e.g. logging an expense, adjusting a budget) must display a clear preview and require user confirmation.
- **Zero Double-Counting:** Centralize financial math in `financialMathCore.js` so transfers between accounts, mutual fund SIP debits, and debt EMI principal payments do not distort operating expense totals.
- **Deterministic Forecasting:** Implement transparent mathematical models for debt payoff (Snowball vs. Avalanche), cash-flow forecasting, and emergency fund analysis. AI interprets the output; it does not invent numbers.
- **Security & RLS Hardening:** Guarantee multi-tenant data isolation across all Supabase tables, eliminate any public RLS write policies, keep provider keys server-side in the Supabase Edge Function (`ai-gateway`), and protect PINs with PBKDF2 SHA-256.
- **Verified Backup & Atomic Restore:** Support client-side encrypted JSON backup and batched, transactional restoration across all tables (transactions, funds, SIPs, debts, goals, budgets, categories, and payment methods).

### Non-Goals
- Rebuilding the application from scratch in a new framework or different backend (stays React 19 + Vite + Supabase + Tailwind).
- Introducing paid external banking aggregators (Plaid/Yodlee) that require ongoing subscription fees or breach local Indian banking regulations.
- Executing speculative automated trading or direct broker order placement.

### Anti-Goals (What would make this a failure)
- Losing or corrupting any existing user transactions, mutual fund folios, SIP schedules, debts, or goals.
- Modifying verified financial formulas (e.g., XIRR Newton-Raphson solver, FY 2026-27 tax slabs, SIP step-up compounding) without regression test validation.
- Breaking backward compatibility with bookmarks or existing URLs (`/transactions`, `/budgets`, `/mutual-funds`, etc.).
- Exposing API keys or database master credentials in client bundles.
- Implementing non-functional UI placeholders ("dummy buttons") that give a false appearance of completion.

---

## 3. Constraints & Rules

1. **Non-Negotiable Rules:**
   - Zero data loss across all Supabase tables.
   - Backward compatibility: All 18 existing routes remain valid.
   - Database migrations only for schema additions; existing columns preserved.
   - All financial math verified against `e2e_master_audit.mjs` (must maintain 100% pass rate).
   - No frontend API secrets (`VITE_GEMINI_API_KEY` strictly prohibited; all requests route via `ai-gateway`).
   - Strict adherence to the 7 implementation stages.
   - **Do not commit or push to git** during this upgrade workflow without explicit user authorization.

---

## 4. Architectural Approaches Considered

### Approach 1: Unified 4-Pillar Cockpit Architecture *(Selected)*
- **Concept:** Reorganize the app shell into 4 primary functional pillars:
  1. **Daily Cashflow & Ledger:** Transactions, Quick-Add, Budgets, Bill Reminders, Categories, Payment Methods.
  2. **Wealth & Portfolio:** Net Worth, Mutual Funds (Groww/AMFI NAV), SIP Tracking, Capital Gains Tax.
  3. **Liabilities & Planning:** Debts & Loans, Snowball/Avalanche Simulator, Goals, Cash-Flow Projections.
  4. **AI Intelligence Hub:** Grounded Copilot, Receipt OCR, Anomaly Sentinel, Morning Briefing.
- **UX & Modals:** Collapsible clean sidebar, global quick-action bar (`Cmd+K`), and slide-out drawers replacing disconnected floating modals.
- **Math & Data:** Centralized `financialMathCore.js` preventing double counting across transfers, SIPs, and loan EMIs.
- **Why Selected:** It completely solves modal bloat and navigation fatigue while keeping all underlying database tables, calculation engines, and existing routes intact.

### Approach 2: In-Place Page Enrichment (18-Tab Sidebar)
- **Concept:** Retain the flat 18-item sidebar menu. Add tabs/accordions inside each isolated page.
- **Why Rejected:** Leaves the sidebar cluttered with 18 items, causes mobile navigation fatigue, and keeps features siloed in disparate corners.

### Approach 3: Headless Domain Model Refactor First
- **Concept:** Build a headless Node.js ledger engine first with 100+ tests, then rebuild the UI on top.
- **Why Rejected:** Defers all UI and UX improvements, risks breaking existing working pages during the migration, and violates the requirement to upgrade the existing working application incrementally.

---

## 5. Detailed Module Architecture

```mermaid
flowchart TD
    subgraph UI_Shell["Module 1: Unified 4-Pillar Cockpit"]
        Nav[Collapsible High-Density Navigation]
        Pillar1["1. Daily Cashflow\n(/dashboard, /transactions, /budgets, /bills)"]
        Pillar2["2. Wealth & Portfolio\n(/net-worth, /mutual-funds, /sips)"]
        Pillar3["3. Liabilities & Planning\n(/debts, /goals, /financial-planning)"]
        Pillar4["4. AI Copilot Hub\n(/ai-copilot, Anomaly Sentinel, OCR)"]
        Drawers[Contextual Slide-Over Drawers]
    end

    subgraph Core_Math["Module 3, 5, 6, 7, 8: Deterministic Math Core"]
        MathEngine["financialMathCore.js\n• Net Worth Engine\n• Double-Counting Guard\n• XIRR Solver\n• Snowball/Avalanche Engine\n• Cashflow Projection"]
    end

    subgraph AI_Layer["Module 2 & 4: Grounded AI Intelligence"]
        AIGateway["Supabase Edge Function: ai-gateway\n• Server-Side Gemini 2.5\n• Strict Auth & MIME Allowlist\n• Rate & Size Limits"]
        Copilot["AI Copilot Service\n• Grounded DB Context\n• 2-Step Confirmation Modal"]
        ReceiptOCR["OCR & Parser Engine"]
    end

    subgraph Data_Storage["Module 9 & 10: Security & Persistence"]
        SupabaseDB[("PostgreSQL (Supabase)\n• RLS auth.uid() Isolation\n• Encrypted Backups\n• Offline Queue DB")]
        SyncQueue["IndexedDB Offline Sync Queue"]
    end

    Nav --> Pillar1 & Pillar2 & Pillar3 & Pillar4
    Pillar1 & Pillar2 & Pillar3 --> Drawers
    Pillar1 & Pillar2 & Pillar3 --> MathEngine
    MathEngine --> SupabaseDB
    Pillar4 --> Copilot --> AIGateway --> SupabaseDB
    Pillar1 --> SyncQueue --> SupabaseDB
```

### Module 1: Modern UI/UX (4-Pillar Cockpit)
- **Navigation Shell:** Clean, responsive sidebar with active indicators, keyboard navigation shortcuts, and unified dark/light theme consistency.
- **Mobile Experience:** Bottom navigation bar on mobile devices mapped to the 4 pillars, with pull-to-refresh and tactile haptic feedback.
- **Drawer Architecture:** Slide-over panels for Transaction Inspection, Quick Ingest, and Toolkits—replacing detached center-screen modals.
- **Global Search (`Cmd+K`):** Jump to any transaction, fund, goal, debt, or settings screen in under 2 keystrokes.

### Module 2: Grounded AI Financial Assistant
- **Strict Grounding:** The assistant queries the user's verified financial summary (ledger balance, current monthly spend, active budgets, debts, and SIPs) before forming responses.
- **Transaction Proposals:** If the user asks "Add lunch for 450", the AI constructs a draft transaction object with guessed category and payment method, then displays a **Transaction Confirmation Card** requiring explicit approval.
- **No Hallucinations:** When asked about statistics not present in the database, the AI explicitly states that no records match rather than guessing.

### Module 3: Smart Financial Dashboard & Math Core
- **Centralized Engine (`financialMathCore.js`):**
  - **Operating Income:** Salary, freelance, dividends, interest (excluding transfers).
  - **Operating Expenses:** Living costs, dining, utilities (excluding investments and debt principal).
  - **Capital Transfers:** SIP contributions and debt principal repayments tracked separately to avoid double-counting.
  - **True Net Worth:** (Liquid Cash + Mutual Funds Current NAV + Custom Assets) - (Total Outstanding Debts).

### Module 4: Transaction Intelligence
- **Quick-Add & Split Transactions:** Modal-less inline entry with keyboard navigation (`Enter` to submit, `Tab` between fields).
- **Duplicate Detection Sentinel:** Real-time warning if a transaction with matching amount, type, and date (+/- 24 hours) already exists.
- **Bulk Import & Parsers:**
  - Groww Mutual Funds CSV parser.
  - Bank statement PDF/CSV parser with row sanity check and memory isolation.
  - Receipt OCR parser with confidence scores and field extraction.

### Module 5: Budget Management & Velocity
- **50/30/20 Envelope Rule:** Real-time breakdown of spending into Needs, Wants, and Savings.
- **Smart Budget Velocity:** Burn rate projection indicating whether current daily spending pace will breach category allocations before month-end.
- **Daily Safe-to-Spend Allowance:** `(Remaining Category Budget) / (Days Remaining in Month)`.

### Module 6: Investments (Portfolio & Wealth)
- **Groww & AMFI NAV Sync:** Auto-fetch live NAVs for mutual fund folios with synchronous fallback caching to prevent zero-value resets.
- **Analytics:** XIRR calculation via Newton-Raphson iteration, Absolute Returns, and Equity LTCG/STCG tax estimation.
- **Asset Allocation Charts:** Interactive category/market-cap distribution visualizations.

### Module 7: Debt Management (Liabilities & Payoff)
- **Liabilities Ledger:** Principal balance, interest rates (APR), minimum monthly EMIs, and due dates.
- **Payoff Accelerator:** Interactive toggle between **Debt Snowball** (lowest balance first) and **Debt Avalanche** (highest interest first), projecting debt-free milestones and total interest saved.

### Module 8: Deterministic Financial Forecasting
- **Cashflow Horizon (30 / 60 / 90 Days):** Deterministic forward-looking projection combining recurring bills, scheduled SIPs, debt EMIs, and historical average daily spend.
- **Emergency Fund Runway:** Calculates exact months of survival based on fixed vs. discretionary burn rates.

### Module 9: Security, RLS & Data Integrity
- **RLS Guardrails:** Every table enforces `auth.uid() = user_id`. No public write access.
- **Client Security:** Zero `VITE_*` secrets. Server-side key isolation via `ai-gateway`.
- **PIN Cryptography:** PBKDF2 SHA-256 with 100,000 iterations for biometric and administrative lockouts.

### Module 10: Backup and Recovery
- **Encrypted Local Export:** User-passphrase protected PBKDF2 AES-GCM encrypted JSON export.
- **Atomic Batched Restoration (Option A Strategy):**
  - **Safe Merge & Deduplicate by Default:** Restores records across all 7 entities in topological order (Categories & Payment Methods -> Transactions -> Mutual Funds -> SIPs -> Debts -> Goals -> Budgets). Deduplicates identical transactions matching `(date, amount, note, type)` to preserve new transactions logged since backup creation.
  - **Optional Clean Replace Mode:** Explicit toggle with confirmation dialog (requires typing `CONFIRM`) to wipe user's existing records before importing backup.
  - **Pre-restore Snapshot:** Takes an in-memory/localStorage snapshot prior to restoration to allow immediate undo if network errors occur mid-batch.

### Module 11: Multi-Tier Verification Suite
- **Unit & Math Regression:** `e2e_master_audit.mjs` (27 sections, 65+ assertions).
- **Browser E2E:** Playwright browser test suite covering authentication, dashboard metrics, budgets, and transactions.
- **Zero-Warning Linter:** Clean `oxlint` rule validation across all files.

---

## 6. The 7 Controlled Implementation Stages

1. **Stage 1: Comprehensive Application Audit & Inventory**
   - Produce technical inventory of all existing 18 routes, 30+ components, database tables, and calculation utilities.
2. **Stage 2: Bug, Security & UX Vulnerability Identification**
   - Document all edge cases, UX bottlenecks, and modal redundancies.
3. **Stage 3: Prioritized Upgrade Plan**
   - Detailed task-by-task execution roadmap ordered by risk and dependency.
4. **Stage 4: Foundational Core Improvements**
   - Establish `financialMathCore.js`, unify navigation into the 4-Pillar shell, and clean up modal triggers into drawers.
5. **Stage 5: Individual Feature Enhancements**
   - Implement Grounded AI Copilot, Smart Debt Payoff Simulator, 50/30/20 Budget Velocity, and Encrypted Backup/Restore.
6. **Stage 6: Exhaustive Regression & E2E Testing**
   - Execute `oxlint`, `npm test` (`e2e_master_audit.mjs`), Playwright E2E suites, and verify production build.
7. **Stage 7: Deployment Verification & Final Documentation**
   - Provide complete 8-section acceptance report and production release guide.

---

## 7. What is Decided vs. Left to the Builder

### Decided by this Document & Human Partner:
- **Navigation Shell:** 4-Pillar Cockpit navigation structure (Daily Cashflow, Wealth & Portfolio, Liabilities & Planning, AI Copilot).
- **Route & Component Invariants:** Preservation of all 18 existing routes and modal component exports for strict test and backward compatibility (`SEC-01-01` and `SEC-01-02`).
- **Route Mapping:**
  - **1. Daily Cashflow:** Dashboard (`/dashboard`), Transactions (`/transactions`), Budgets (`/budgets`), Bill Reminders (`/bills`), Splitwise (`/splitwise`), Statements (`/statements`).
  - **2. Wealth & Portfolio:** Net Worth (`/net-worth`), Mutual Funds (`/mutual-funds`), SIPs (`/sips`), Reports (`/reports`).
  - **3. Liabilities & Planning:** Debts (`/debts`), Goals (`/goals`), Financial Planning (`/financial-planning`), Past Expenses (`/past-expenses`), Reminders (`/reminders`).
  - **4. AI Copilot Hub:** AI Copilot (`/ai-copilot`), Anomaly Sentinel, Voice & Autonomous Supervisor.
- **Double-Counting Resolution:** Use existing `transactions.type IN ('transfer', 'investment', 'savings')` and `categories.type IN ('debt', 'sip')` in `financialMathCore.js` to cleanly partition capital movements from operating expenses without mutating historical data or breaking test benchmarks (`SEC-07-01`).
- **AI Telemetry Architecture:** Client-side mathematical aggregation in `financialMathCore.js` injected as structured system telemetry into `ai-gateway`, avoiding heavy Deno edge queries while maintaining strict parameter limits.
- **Backup Restoration Strategy (Option A):** Safe Merge & Deduplicate by default across all 7 entities, with an optional "Clean Replace" mode requiring explicit `CONFIRM` typing.
- **Security Boundaries:** Prohibition of `VITE_GEMINI_API_KEY` on the client; all AI calls route through `ai-gateway`.
- **User Confirmation:** AI actions require explicit two-step user confirmation dialogs.
- **Git Safety:** No git commits or pushes without explicit user command.

### Left to the Builder:
- Precise CSS styling classes and micro-interactions (using existing Tailwind palette).
- Exact animation timings for slide-over drawer transitions (using standard 200ms ease-out).
- Internal chunk splitting optimizations in `vite.config.js`.
