# Personal Finance Intelligence System Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Upgrade the existing deployed personal finance tracker into an AI-powered Personal Finance Intelligence System across 11 modules following the 7 controlled stages with zero data loss and no git commits or pushes.

**Architecture:** Consolidates navigation into a 4-Pillar Cockpit shell while preserving all 18 routes, centralizes deterministic ledger math in `financialMathCore.js` to eliminate transfer double-counting, grounds the AI Copilot via a secure edge gateway with 2-step confirmation dialogs, and introduces Option A encrypted multi-table backup deduplication.

**Tech Stack:** React 19, Vite, Tailwind CSS v4, Supabase (PostgreSQL + RLS + Edge Functions), Deno, Web Crypto API (PBKDF2 SHA-256), Recharts, Playwright.

**Spec:** `docs/superpowers/specs/2026-11-28-personal-finance-intelligence-system-design.md`

## Global Constraints
- **Do not commit or push to git** without explicit user instruction.
- Preserve all 18 existing routes (`/dashboard`, `/transactions`, `/budgets`, `/mutual-funds`, etc.) and all component exports.
- Zero data loss across all Supabase tables (`transactions`, `categories`, `payment_methods`, `sips`, `debts`, `goals`, `budgets`, `mutual_funds`).
- No frontend API secrets (`VITE_GEMINI_API_KEY` prohibited; all AI requests route through `ai-gateway`).
- AI cannot mutate database records without user confirmation in a 2-step preview card.
- 100% pass rate must be maintained in `e2e_master_audit.mjs` (all sections).

## Review Focus
- [Review Focus 1] An expense logged with category "debt" or note "Debt repayment" must be isolated as debt principal in `financialMathCore.js` without breaking benchmark `SEC-07-01` (Task 3).
- [Review Focus 2] Invoking AI with an invalid payload or oversized body (>10MB) must return a user-facing error toast without crashing the frontend (Task 6).
- [Review Focus 3] Restoring a backup with identical transactions must deduplicate them by `(date, amount, note, type)` without duplicating rows or mutating IDs (Task 8).
- [Review Focus 4] Direct navigation to legacy routes like `/splitwise` or `/past-expenses` must highlight the corresponding parent pillar in the sidebar while rendering the view (Task 4).
- [Review Focus 5] Offline transaction creation must queue in IndexedDB and drain sequentially upon network restoration (Task 5).

---

### Task 1: Stage 1 — Comprehensive Application Audit & Technical Report

**Files:**
- Create: `docs/STAGE_1_TECHNICAL_AUDIT_REPORT.md`
- Inspect: `src/App.jsx`, `src/pages/*`, `src/components/*`, `supabase/migrations/*`

**Interfaces:**
- Produces: Complete inventory of all 18 routes, 30+ components, 13 database migrations, and math engines.

- [ ] **Step 1: Inspect and verify complete inventory of pages, components, and tables**
- [ ] **Step 2: Generate `docs/STAGE_1_TECHNICAL_AUDIT_REPORT.md`**
  Document exact routes, components, database schemas, foreign keys, RLS policies, calculations (XIRR, tax, compounding), and existing test invariants.
- [ ] **Step 3: Verify document completeness against Stage 1 acceptance criteria**
- [ ] **Step 4: Verification check**
  Run: `powershell -Command "Test-Path docs/STAGE_1_TECHNICAL_AUDIT_REPORT.md"`
  Expected: `True`

---

### Task 2: Stage 2 & 3 — Problem Catalog & Prioritized Upgrade Roadmap

**Files:**
- Create: `docs/STAGE_2_3_UPGRADE_ROADMAP.md`

**Interfaces:**
- Consumes: `docs/STAGE_1_TECHNICAL_AUDIT_REPORT.md`
- Produces: Prioritized vulnerability, UX friction, and mathematical enhancement catalog.

- [ ] **Step 1: Document identified vulnerabilities, modal bloat, and double-counting risks**
  Catalogue all UX friction points (30+ modals), potential transfer double-counting, AI ungrounded defaults, and backup restore gaps.
- [ ] **Step 2: Define prioritized execution roadmap for Stages 4–7**
  Sequence tasks in dependency order: Math Core -> Navigation Shell -> Quick Add -> AI Copilot -> Debt/Budget -> Backup.
- [ ] **Step 3: Verification check**
  Run: `powershell -Command "Test-Path docs/STAGE_2_3_UPGRADE_ROADMAP.md"`
  Expected: `True`

---

### Task 3: Stage 4 — Implement Centralized `financialMathCore.js`

**Files:**
- Create: `src/utils/financialMathCore.js`
- Modify: `e2e_master_audit.mjs`

**Interfaces:**
- Produces:
  ```javascript
  export function calculateOperatingSummary({ transactions, categories, sips, debts }) -> {
    totalIncome: number,
    operatingExpenses: number,
    capitalTransfers: number,
    sipContributions: number,
    debtPrincipalPayments: number,
    netSavings: number,
    savingsRate: number
  }
  export function calculateTrueNetWorth({ cashBalance, mutualFundsValue, debtsOutstanding, customAssets }) -> {
    totalAssets: number,
    totalLiabilities: number,
    netWorth: number
  }
  ```

- [ ] **Step 1: Write the failing test for `financialMathCore.js` in `e2e_master_audit.mjs`**
  Add `[SECTION 28] Centralized Financial Math & Double-Counting Elimination` testing operating expenses vs. capital transfers and net worth math.
- [ ] **Step 2: Run test to verify failure**
  Run: `cd Version_1.1/finance-tracker; npm test`
  Expected: FAIL with `Cannot find module './src/utils/financialMathCore.js'`
- [ ] **Step 3: Implement `src/utils/financialMathCore.js`**
  Partition transactions where `type IN ('transfer', 'investment', 'savings')` or category `type IN ('sip', 'debt')` away from operating expenses.
- [ ] **Step 4: Run test to verify it passes**
  Run: `cd Version_1.1/finance-tracker; npm test`
  Expected: PASS (66 passed, 0 failed)

---

### Task 4: Stage 4 — Implement 4-Pillar Cockpit Navigation & Layout Shell

**Files:**
- Modify: `src/components/Sidebar.jsx`
- Modify: `src/components/BottomNav.jsx`
- Modify: `src/components/Layout.jsx`

**Interfaces:**
- Consumes: `financialMathCore.js`
- Produces: 4-Pillar grouped navigation with active route highlights, collapsible groups, and quick-drawer integration.

- [ ] **Step 1: Write integration assertions in `e2e_master_audit.mjs` Section 29**
  Assert that `Sidebar.jsx` groups all 18 routes into the 4 pillars (Daily Cashflow, Wealth & Portfolio, Liabilities & Planning, AI Copilot) and handles active route highlighting.
- [ ] **Step 2: Run test to verify failure**
  Run: `cd Version_1.1/finance-tracker; npm test`
  Expected: FAIL (missing pillar groupings)
- [ ] **Step 3: Update `Sidebar.jsx`, `BottomNav.jsx`, and `Layout.jsx`**
  Implement 4-pillar collapsible sections while preserving all 18 route paths. Add slide-over drawer host container for modal workflows.
- [ ] **Step 4: Run test to verify it passes**
  Run: `cd Version_1.1/finance-tracker; npm test`
  Expected: PASS

---

### Task 5: Stage 4 & 5 — Quick-Add Transaction Drawer & Smart Deduplication

**Files:**
- Modify: `src/components/TransactionForm.jsx`
- Modify: `src/components/TransactionList.jsx`
- Modify: `src/services/transactionService.js`

**Interfaces:**
- Consumes: `financialMathCore.js`, `offlineSyncQueue.js`
- Produces: Modal-less inline/drawer transaction entry, category suggestions, and duplicate detection sentinel.

- [ ] **Step 1: Write test in `e2e_master_audit.mjs` verifying duplicate transaction pre-check**
- [ ] **Step 2: Update `TransactionForm.jsx` and `transactionService.js`**
  Support inline keyboard shortcuts, auto-suggest categories based on note keywords, and flag duplicate charges within 24 hours.
- [ ] **Step 3: Run test to verify pass**
  Run: `cd Version_1.1/finance-tracker; npm test`
  Expected: PASS

---

### Task 6: Stage 5 — Grounded AI Copilot Hub & Two-Step Confirmation

**Files:**
- Modify: `src/pages/AiCopilotPage.jsx`
- Modify: `src/utils/geminiAiService.js`
- Create: `src/components/TransactionConfirmationCard.jsx`

**Interfaces:**
- Consumes: `financialMathCore.js`, `ai-gateway`
- Produces: Grounded chat answers using verified user telemetry and interactive 2-step transaction confirmation cards.

- [ ] **Step 1: Write test in `e2e_master_audit.mjs` verifying system prompt grounding and 2-step confirmation structure**
- [ ] **Step 2: Implement `TransactionConfirmationCard.jsx` and enhance `AiCopilotPage.jsx`**
  Ground queries in live `financialMathCore.js` output. If AI proposes adding a transaction, parse structured JSON and display the confirmation card.
- [ ] **Step 3: Run test to verify pass**
  Run: `cd Version_1.1/finance-tracker; npm test`
  Expected: PASS

---

### Task 7: Stage 5 — Debt Payoff Simulator & 50/30/20 Smart Budget Velocity

**Files:**
- Modify: `src/pages/Debts.jsx`
- Modify: `src/pages/Budgets.jsx`
- Modify: `src/utils/budgetVelocityEngine.js`

**Interfaces:**
- Consumes: `financialMathCore.js`
- Produces: Debt Snowball vs. Avalanche comparison milestones and 50/30/20 category velocity metrics.

- [ ] **Step 1: Write tests in `e2e_master_audit.mjs` for Snowball vs. Avalanche milestones and daily budget velocity**
- [ ] **Step 2: Enhance `Debts.jsx` with interactive Payoff Simulator tab and connect `SmartBudgetVelocityCard.jsx` into `Budgets.jsx`**
- [ ] **Step 3: Run test to verify pass**
  Run: `cd Version_1.1/finance-tracker; npm test`
  Expected: PASS

---

### Task 8: Stage 5 — Option A Encrypted Backup & Deduplicated Restore

**Files:**
- Modify: `src/components/DataBackupModal.jsx`
- Create: `src/utils/backupRestoreEngine.js`

**Interfaces:**
- Consumes: `cryptoPin.js`, Supabase client
- Produces:
  ```javascript
  export async function exportEncryptedBackup(passphrase, user_id) -> Blob
  export async function restoreEncryptedBackup(fileBlob, passphrase, user_id, { mode: 'merge' | 'replace' }) -> {
    restoredCounts: Record<string, number>,
    skippedDuplicates: number,
    errors: string[]
  }
  ```

- [ ] **Step 1: Write unit tests in `e2e_master_audit.mjs` for export encryption and deduplicated restore logic**
- [ ] **Step 2: Implement `backupRestoreEngine.js` and connect into `DataBackupModal.jsx`**
  Implement AES-GCM encryption with PBKDF2 derived key. In restore mode `'merge'`, match transactions by `(date, amount, note, type)` and skip duplicates. In mode `'replace'`, prompt user for typed `CONFIRM` before wipe.
- [ ] **Step 3: Run test to verify pass**
  Run: `cd Version_1.1/finance-tracker; npm test`
  Expected: PASS

---

### Task 9: Stage 6 — Comprehensive Multi-Tier Regression & Verification

**Files:**
- Inspect: All files in `src/`, `e2e_master_audit.mjs`, `playwright.config.js`

**Interfaces:**
- Produces: Full validation suite logs.

- [ ] **Step 1: Run linter**
  Run: `cd Version_1.1/finance-tracker; npx oxlint --quiet`
  Expected: 0 errors, 0 warnings.
- [ ] **Step 2: Run master test audit suite**
  Run: `cd Version_1.1/finance-tracker; npm test`
  Expected: 100% pass across all audit sections.
- [ ] **Step 3: Run production build**
  Run: `cd Version_1.1/finance-tracker; npm run build`
  Expected: Exit code 0, dist/ generated cleanly.

---

### Task 10: Stage 7 — Final Acceptance Deliverable & Deployment Verification

**Files:**
- Create: `docs/STAGE_7_FINAL_ACCEPTANCE_REPORT.md`

**Interfaces:**
- Produces: Complete 8-part final report (Original audit, Identified problems, Features implemented, Database changes, Security audit, Test results, Remaining limitations, Deployment guide).

- [ ] **Step 1: Synthesize findings and write `docs/STAGE_7_FINAL_ACCEPTANCE_REPORT.md`**
- [ ] **Step 2: Verify localhost dev server responds with HTTP 200**
  Run: `powershell -Command "Invoke-WebRequest -Uri http://localhost:5173 -UseBasicParsing | Select-Object -Property StatusCode"`
  Expected: 200
- [ ] **Step 3: Confirm no git commits or pushes have been made**
  Run: `cd Version_1.1/finance-tracker; git status`
