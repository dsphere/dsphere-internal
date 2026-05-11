# Leave Module Test Refactor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Refactor leave module tests from ~6,851 lines to ~1,725 lines by replacing coverage-driven tests with business-scenario-driven tests.

**Architecture:** Create 7 new test files organized by business scenario (request lifecycle, balance operations, admin operations, etc.), then delete the old 13 test files.

**Tech Stack:** Jest, describe/it blocks, mock Prisma/knex, existing test helpers

---

## File Map

### New Files to Create
- `modules/leave/request.lifecycle.test.js` - Request lifecycle scenarios (~400 lines)
- `modules/leave/balance.lifecycle.test.js` - Balance operations (~400 lines)
- `modules/leave/admin.operations.test.js` - Admin operations (~200 lines)
- `modules/leave/repository.integration.test.js` - Repository integration (~300 lines)
- `modules/leave/approval.workflow.test.js` - Approval workflow (~150 lines)
- `modules/leave/business-rules.test.js` - Meaningful boundary conditions (~150 lines)

### Rename
- `modules/leave/leave.supervisorChain.test.js` → `modules/leave/supervisor.chain.test.js`

### Files to Delete (after new files verified)
- `modules/leave/leave.repository.test.js`
- `modules/leave/leave.service.test.js`
- `modules/leave/leave.request.service.test.js`
- `modules/leave/leave.controller.test.js`
- `modules/leave/leave.calculation.test.js`
- `modules/leave/leave.business-scenarios.test.js`
- `modules/leave/leave.repository-bugs.test.js`
- `modules/leave/leave.settlement.service.test.js`
- `modules/leave/leave.report.service.test.js`
- `modules/leave/leave.approval.test.js`
- `modules/leave/leave.carryover.service.test.js`

### Helper Data to Preserve
- Keep `modules/leave/mock-data.js` - Shared test data builders

---

## Task 1: Create request.lifecycle.test.js

**Files:**
- Create: `modules/leave/request.lifecycle.test.js`
- Reference: `modules/leave/leave.business-scenarios.test.js` (scenarios to preserve), `modules/leave/leave.request.service.js`

- [ ] **Step 1: Create request.lifecycle.test.js skeleton**

```javascript
import { jest, describe, it, expect, beforeEach } from '@jest/globals';

const mockPrisma = {
  leave_entitlements: { findUnique: jest.fn(), update: jest.fn(), findMany: jest.fn() },
  leave_requests: { create: jest.fn(), update: jest.fn(), findUnique: jest.fn() },
  leave_audit_logs: { create: jest.fn() },
};
const mockTransaction = jest.fn();

jest.unstable_mockModule('../../utils/db.js', () => ({ default: { $transaction: mockTransaction } }));
jest.unstable_mockModule('@prisma/client', () => ({ PrismaClient: jest.fn(() => mockPrisma) }));

describe('Request Lifecycle', () => {
  // Tests go here
});
```

- [ ] **Step 2: Add Create Request scenario**
  - Valid request → PENDING status + frozen balances
  - Invalid: insufficient balance
  - Invalid: leave type not ACTIVE

- [ ] **Step 3: Add Approve Request scenario**
  - PENDING → APPROVED + dispatch APPROVE action

- [ ] **Step 4: Add Reject Request scenario**
  - PENDING → REJECTED + balances unfrozen

- [ ] **Step 5: Add Cancel Request scenarios**
  - Cancel PENDING → CANCELLED + unfrozen
  - Cancel APPROVED → CANCELLED + unfrozen
  - Cancel started approved leave → error

- [ ] **Step 6: Run tests to verify they pass**

```bash
NODE_OPTIONS="--experimental-vm-modules" npx jest modules/leave/request.lifecycle.test.js --no-coverage
```

- [ ] **Step 7: Commit**

---

## Task 2: Create balance.lifecycle.test.js

**Files:**
- Create: `modules/leave/balance.lifecycle.test.js`
- Reference: `modules/leave/leave.carryover.service.js`, `modules/leave/leave.settlement.service.js`

- [ ] **Step 1: Create balance.lifecycle.test.js skeleton**

```javascript
import { jest, describe, it, expect, beforeEach } from '@jest/globals';
// ... mock setup
describe('Balance Lifecycle', () => {
  // Tests go here
});
```

- [ ] **Step 2: Add Insufficient Balance scenario**
  - Cannot create request if frozen + used >= total

- [ ] **Step 3: Add Multi-Entitlement Freeze scenario**
  - One request freezes from multiple entitlements

- [ ] **Step 4: Add Yearly Balance Generation scenario**
  - AUTO types create entitlements for eligible users

- [ ] **Step 5: Add Balance Adjustment scenario**
  - Admin adjusts → creates audit log with ENTITLEMENT_ADJUST

- [ ] **Step 6: Add Carryover scenario**
  - Unused days carry to next year within limits

- [ ] **Step 7: Run tests to verify they pass**

```bash
NODE_OPTIONS="--experimental-vm-modules" npx jest modules/leave/balance.lifecycle.test.js --no-coverage
```

- [ ] **Step 8: Commit**

---

## Task 3: Create admin.operations.test.js

**Files:**
- Create: `modules/leave/admin.operations.test.js`
- Reference: `modules/leave/leave.report.service.js`

- [ ] **Step 1: Create admin.operations.test.js skeleton**

```javascript
describe('Admin Operations', () => {
  // Tests go here
});
```

- [ ] **Step 2: Add Leave Type CRUD scenarios**
  - Create, update, delete leave types

- [ ] **Step 3: Add User Balance Admin scenarios**
  - View user balances
  - Adjust user balance

- [ ] **Step 4: Run tests to verify they pass**

```bash
NODE_OPTIONS="--experimental-vm-modules" npx jest modules/leave/admin.operations.test.js --no-coverage
```

- [ ] **Step 5: Commit**

---

## Task 4: Create repository.integration.test.js

**Files:**
- Create: `modules/leave/repository.integration.test.js`
- Reference: `modules/leave/leave.repository-bugs.test.js` (bugs to preserve)

- [ ] **Step 1: Create repository.integration.test.js skeleton**

```javascript
describe('Repository Integration', () => {
  // Tests go here
});
```

- [ ] **Step 2: Add Bug 1 regression test**
  - cancelLeaveRequestAndUnfreeze must set status to CANCELLED

- [ ] **Step 3: Add Bug 2 regression test**
  - createLeaveRequestAndFreeze must use action_type REQUEST_CREATE

- [ ] **Step 4: Add Version Conflict scenario**
  - Optimistic lock prevents concurrent modification

- [ ] **Step 5: Add Entitlement Not Found scenario**
  - Error when entitlement missing during freeze

- [ ] **Step 6: Run tests to verify they pass**

```bash
NODE_OPTIONS="--experimental-vm-modules" npx jest modules/leave/repository.integration.test.js --no-coverage
```

- [ ] **Step 7: Commit**

---

## Task 5: Create approval.workflow.test.js

**Files:**
- Create: `modules/leave/approval.workflow.test.js`
- Reference: `modules/leave/leave.approval.js`

- [ ] **Step 1: Create approval.workflow.test.js skeleton**

```javascript
describe('Approval Workflow', () => {
  // Tests go here
});
```

- [ ] **Step 2: Add Approval Chain scenarios**
  - Single approver
  - Multi-level approver chain

- [ ] **Step 3: Add Step Resolution scenarios**
  - buildDefaultApprovalSteps
  - resolveApprovalStepsFromStore

- [ ] **Step 4: Run tests to verify they pass**

```bash
NODE_OPTIONS="--experimental-vm-modules" npx jest modules/leave/approval.workflow.test.js --no-coverage
```

- [ ] **Step 5: Commit**

---

## Task 6: Create business-rules.test.js

**Files:**
- Create: `modules/leave/business-rules.test.js`
- Reference: `modules/leave/leave.calculation.js`

- [ ] **Step 1: Create business-rules.test.js skeleton**

```javascript
describe('Business Rules', () => {
  // Tests go here
});
```

- [ ] **Step 2: Add Invalid JSON handling scenario**
  - userMatchesLeaveTypeScope handles invalid JSON gracefully (returns true)

- [ ] **Step 3: Add Scope Matching scenarios**
  - ALL scope → returns true
  - PARTIAL with EMPLOYEE → checks applicable_user_ids
  - PARTIAL with DEPARTMENT → checks applicable_team_ids

- [ ] **Step 4: Run tests to verify they pass**

```bash
NODE_OPTIONS="--experimental-vm-modules" npx jest modules/leave/business-rules.test.js --no-coverage
```

- [ ] **Step 5: Commit**

---

## Task 7: Rename supervisorChain.test.js

**Files:**
- Rename: `modules/leave/leave.supervisorChain.test.js` → `modules/leave/supervisor.chain.test.js`

- [ ] **Step 1: Copy file to new name**

```bash
cp modules/leave/leave.supervisorChain.test.js modules/leave/supervisor.chain.test.js
```

- [ ] **Step 2: Verify tests pass**

```bash
NODE_OPTIONS="--experimental-vm-modules" npx jest modules/leave/supervisor.chain.test.js --no-coverage
```

- [ ] **Step 3: Commit rename**

---

## Task 8: Verify All New Tests Pass

**Files:**
- Test: All new test files

- [ ] **Step 1: Run full leave module test suite**

```bash
NODE_OPTIONS="--experimental-vm-modules" npx jest modules/leave/ --no-coverage 2>&1 | tail -20
```

Expected: All new test files pass

- [ ] **Step 2: Check line count**

```bash
wc -l modules/leave/*.test.js
```

Expected: ~1,725 lines total (down from 6,851)

---

## Task 9: Delete Old Test Files

**Files:**
- Delete: `leave.repository.test.js`, `leave.service.test.js`, `leave.request.service.test.js`, `leave.controller.test.js`, `leave.calculation.test.js`, `leave.business-scenarios.test.js`, `leave.repository-bugs.test.js`, `leave.settlement.service.test.js`, `leave.report.service.test.js`, `leave.approval.test.js`, `leave.carryover.service.test.js`

- [ ] **Step 1: Delete leave.repository.test.js**

```bash
rm modules/leave/leave.repository.test.js
```

- [ ] **Step 2: Delete leave.service.test.js**

```bash
rm modules/leave/leave.service.test.js
```

- [ ] **Step 3: Delete leave.request.service.test.js**

```bash
rm modules/leave/leave.request.service.test.js
```

- [ ] **Step 4: Delete leave.controller.test.js**

```bash
rm modules/leave/leave.controller.test.js
```

- [ ] **Step 5: Delete leave.calculation.test.js**

```bash
rm modules/leave/leave.calculation.test.js
```

- [ ] **Step 6: Delete leave.business-scenarios.test.js**

```bash
rm modules/leave/leave.business-scenarios.test.js
```

- [ ] **Step 7: Delete leave.repository-bugs.test.js**

```bash
rm modules/leave/leave.repository-bugs.test.js
```

- [ ] **Step 8: Delete leave.settlement.service.test.js**

```bash
rm modules/leave/leave.settlement.service.test.js
```

- [ ] **Step 9: Delete leave.report.service.test.js**

```bash
rm modules/leave/leave.report.service.test.js
```

- [ ] **Step 10: Delete leave.approval.test.js**

```bash
rm modules/leave/leave.approval.test.js
```

- [ ] **Step 11: Delete leave.carryover.service.test.js**

```bash
rm modules/leave/leave.carryover.service.test.js
```

- [ ] **Step 12: Run final test suite**

```bash
NODE_OPTIONS="--experimental-vm-modules" npx jest modules/leave/ --no-coverage 2>&1 | tail -20
```

Expected: All tests pass, line count ~1,725

---

## Task 10: Final Commit and Update Docs

**Files:**
- Modify: `docs/superpowers/specs/2026-05-09-leave-module-issues.md`

- [ ] **Step 1: Run final verification**

```bash
NODE_OPTIONS="--experimental-vm-modules" npx jest modules/leave/ --no-coverage
wc -l modules/leave/*.test.js | tail -1
```

- [ ] **Step 2: Commit all changes**

```bash
git add -A modules/leave/
git add docs/superpowers/
git commit -m "refactor: replace coverage-driven tests with business-scenario tests

Reduced from 6,851 lines to ~1,725 lines (75% reduction)
New structure organized by business scenario:
- request.lifecycle.test.js
- balance.lifecycle.test.js
- admin.operations.test.js
- repository.integration.test.js
- approval.workflow.test.js
- business-rules.test.js
- supervisor.chain.test.js

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

## Success Criteria Check

- [ ] Line count reduced by 70%+ (from 6,851 to ~1,725)
- [ ] All core business scenarios covered
- [ ] No functionality lost
- [ ] All tests pass
