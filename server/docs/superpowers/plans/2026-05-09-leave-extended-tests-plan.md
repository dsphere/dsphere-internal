# Leave Module Extended Tests Plan

## Goal

Add new business scenario tests to cover E2E workflows, concurrency/boundaries, and approval edge cases.

---

## New Test Files

### 1. request.e2e.test.js - End-to-End Workflows (~300 lines)

**Scenarios:**
- Create → Approve → Verify frozen becomes used
- Create → Reject → Verify balances unfrozen
- Create → Cancel (PENDING) → Verify unfrozen
- Create → Approve → Cancel (APPROVED + future) → Verify unfrozen
- Create → Approve → Start date passes → Verify status changes

### 2. concurrency.boundaries.test.js - Concurrency & Date/Balance Boundaries (~250 lines)

**Scenarios:**
- Concurrent requests for same entitlement (race condition)
- Request spanning year boundary (start 2025, end 2026)
- Balance with fractional hours (0.5 days)
- Multiple requests same day (morning vs afternoon)
- Year-end balance carryover with pending request

### 3. approval.edge-cases.test.js - Approval Edge Cases (~200 lines)

**Scenarios:**
- Approver is the requester (self-approval)
- No approver configured (default chain)
- Approver no longer active/exists
- Approval chain has gap (missing step)
- Approver rejects then re-approves

---

## Tasks

- [ ] Task 1: Create request.e2e.test.js
- [ ] Task 2: Create concurrency.boundaries.test.js
- [ ] Task 3: Create approval.edge-cases.test.js
- [ ] Task 4: Run all tests, verify pass
- [ ] Task 5: Commit
