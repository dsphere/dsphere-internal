# Leave Module Issues — Change Log

## 2026-05-09 Fixed Issues

### ✅ Bug 1: cancelLeaveRequestAndUnfreeze 状态更新错误 — 已修复

**File:** `server/modules/leave/leave.repository.js:461`

**Problem:**
```javascript
// 修复前（错误）
status: request.status || 'CANCELLED',

// 修复后（正确）
status: 'CANCELLED',
```

**Commit:** `b0aa1112` — fix: correct cancelLeaveRequestAndUnfreeze status update and audit action_type

---

### ✅ Bug 2: createLeaveRequestAndFreeze 审计日志 action_type 错误 — 已修复

**File:** `server/modules/leave/leave.repository.js:415`

**Problem:**
```javascript
// 修复前（错误）
action_type: 'REQUEST_CANCEL',  // 创建请求却写 CANCEL

// 修复后（正确）
action_type: 'REQUEST_CREATE',
```

**Commit:** `b0aa1112`

---

### ✅ Issue 3: JSON.parse 缺少异常处理 — 已修复

**File:** `server/modules/leave/leave.calculation.js:163`

**Problem:**
```javascript
const parseRule = JSON.parse(leaveType.usage_rules || '{}');
```

**Fix:**
```javascript
let parseRule;
try {
    parseRule = JSON.parse(leaveType.usage_rules || '{}');
} catch {
    parseRule = {};
}
```

**Commit:** `7ce0936c` — fix: handle invalid JSON gracefully and use ESM-compatible randomUUID

---

### ✅ Issue 4: ESM Compatibility — bulkUpsertWorkdays — 已修复

**File:** `server/modules/leave/leave.repository.js:668`

**Problem:** 使用 `require('uuid')` 内联调用，非 ESM 兼容

**Fix:** 替换为已导入的 `randomUUID()`

**Commit:** `7ce0936c`

---

### ℹ️ Issue 5: leave.service.js Facade Coverage — 低优先级

**File:** `server/modules/leave/leave.service.js`

**Status:** Facade 文件覆盖率 54.2%，但所有子服务均有 ≥90% 覆盖率

---

## Summary

| # | Issue | Status | Fix Commit |
|---|-------|--------|------------|
| 1 | cancelLeaveRequestAndUnfreeze 状态更新错误 | ✅ 已修复 | b0aa1112 |
| 2 | createLeaveRequestAndFreeze action_type 错误 | ✅ 已修复 | b0aa1112 |
| 3 | JSON.parse 缺少异常处理 | ✅ 已修复 | 7ce0936c |
| 4 | ESM require('uuid') | ✅ 已修复 | 7ce0936c |
| 5 | leave.service.js facade coverage | ℹ️ 低优先级 | - |
| 6 | cancelLeaveRequestAndUnfreeze 单元测试不完整 | ✅ 已修复 | ef527951 |
| 7 | createLeaveRequestAndFreeze 单元测试不完整 | ✅ 已修复 | ef527951 |

---

### ✅ Bug 6: cancelLeaveRequestAndUnfreeze 单元测试不完整 — 已修复

**File:** `server/modules/leave/leave.repository.test.js:1107`

**Problem:**
- 测试中定义了 `result` 变量但未使用
- 未验证 `cancelLeaveRequestAndUnfreeze` 调用时是否传递了 `status: 'CANCELLED'`

**Fix:**
- 移除未使用的 `result` 变量
- 新增测试用例验证 `mockRequestsUpdate` 被调用时包含 `status: 'CANCELLED'`

**Commit:** `ef527951` — test: add business scenario and repository tests verifying cancel flow

---

### ✅ Bug 7: createLeaveRequestAndFreeze 单元测试不完整 — 已修复

**File:** `server/modules/leave/leave.repository.test.js:917`

**Problem:**
- 未验证 `createLeaveRequestAndFreeze` 创建请求时审计日志的 `action_type` 是否正确

**Fix:**
- 新增测试用例验证审计日志 `action_type` 为 `REQUEST_CREATE`，而非 `REQUEST_CANCEL`

**Commit:** `ef527951` — test: add business scenario and repository tests verifying cancel flow

---

**Last Updated:** 2026-05-09
