# Stage 2 & 3: Problem Catalog & Prioritized Upgrade Roadmap

**Application:** Personal Finance Intelligence System (`Version_1.1/finance-tracker`)  
**Date:** 2026-11-28  
**Status:** Completed  

---

## 1. Problem Catalog (Stage 2 Findings)

### A. Modal Sprawl & Cognitive Overload
* **Finding:** The application currently contains over 40 distinct modal dialog components in `src/components/`. 
* **Impact:** Users are repeatedly interrupted by center-screen popups that detach them from page context. On mobile screens, stacked or nested modals cause scroll clipping and unclickable buttons.
* **Resolution:** Reorganize all modal utilities into contextual slide-over drawers or embed them as dedicated tabs within the 4-Pillar Cockpit views.

### B. Double-Counting Risk in Ledger Summaries
* **Finding:** Historically, debt EMI payments logged through `Debts.jsx` recorded simple `expense` transactions with text notes like `"Debt repayment for..."`. Similarly, SIP debits from bank accounts risk being totaled alongside groceries and dining.
* **Impact:** Monthly "Total Expenses" and "Net Savings" metrics get distorted by treating capital transfers as lifestyle expenditures.
* **Resolution:** Centralize ledger classification in `src/utils/financialMathCore.js`. Partition records with `type IN ('transfer', 'investment', 'savings')` or category `type IN ('debt', 'sip')` as Capital Movements, strictly distinct from Operating Expenses.

### C. Ungrounded AI Defaults
* **Finding:** `geminiAiService.js` had fallback telemetry variables (e.g. `netWorth = 1845000`, `monthlyIncome = 95000`) when telemetry was omitted.
* **Impact:** In the event of a missing context payload, the AI could cite synthetic numbers rather than real database records.
* **Resolution:** Enforce strict grounding. Calculate telemetry directly from `financialMathCore.js` on live Supabase records. If context is empty, the AI must explicitly state that no data was found. All database-changing proposals must emit structured JSON rendered as a two-step confirmation card.

### D. Incomplete & Unencrypted Backup Restore
* **Finding:** Earlier backup utilities exported unencrypted JSON plaintext while displaying "Encrypted backup" text. Furthermore, the restore function only inserted transactions and mutual funds, discarding debts, SIPs, goals, budgets, and categories.
* **Impact:** False sense of privacy for exported files; restoring a backup resulted in a fragmented account with missing liabilities and budgets.
* **Resolution:** Implement Option A in `src/utils/backupRestoreEngine.js`. Encrypt backups using PBKDF2 SHA-256 derived keys and AES-GCM. Restore all 7 entities in topological order with duplicate detection on transactions (`date`, `amount`, `note`, `type`).

---

## 2. Prioritized Upgrade Roadmap (Stage 3 Planning)

```mermaid
flowchart TD
    subgraph Stage_4["Stage 4: Foundational Core Improvements"]
        T3["Task 3: financialMathCore.js\n(Double-Counting Elimination)"]
        T4["Task 4: 4-Pillar Navigation Shell\n(Sidebar, BottomNav & Drawers)"]
        T5["Task 5: Quick-Add & Duplicate Sentinel\n(TransactionForm & Service)"]
    end

    subgraph Stage_5["Stage 5: Individual Feature Enhancements"]
        T6["Task 6: Grounded AI Copilot Hub\n(Live Telemetry & 2-Step Card)"]
        T7["Task 7: Debt Payoff & Budget Velocity\n(Snowball/Avalanche & 50/30/20)"]
        T8["Task 8: Encrypted Backup & Restore\n(Option A Deduplication)"]
    end

    subgraph Stage_6_7["Stage 6 & 7: Verification & Acceptance"]
        T9["Task 9: Full Regression Verification\n(oxlint, audit suites, build)"]
        T10["Task 10: Final Acceptance Deliverable\n(8-Part Report & Verification)"]
    end

    T3 --> T4 --> T5
    T5 --> T6 & T7 & T8
    T6 & T7 & T8 --> T9 --> T10
```

### Dependency Ordering & Rationale
1. **Math Core First (Task 3):** All dashboard cards, budget velocity metrics, and AI grounding depend on a single trusted source of truth for operating expense vs. capital transfer math.
2. **Navigation Shell Second (Task 4):** Grouping the 18 routes under 4 pillars provides the structural host for drawer components and removes visual clutter.
3. **Transaction Intelligence Third (Task 5):** Equips the cashflow pillar with fast inline entry, category auto-suggest, and duplicate detection.
4. **AI Copilot Grounding Fourth (Task 6):** Connects the verified math core to Gemini via `ai-gateway` with interactive two-step confirmation.
5. **Specialized Features Fifth (Tasks 7 & 8):** Delivers Debt Snowball/Avalanche simulations and Option A encrypted backup/restore.
6. **Regression & Acceptance Sixth & Seventh (Tasks 9 & 10):** Validates all 27+ audit sections, confirms 0 lint warnings, clean production build, and compiles final deliverables.
