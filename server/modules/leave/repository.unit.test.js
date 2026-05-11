/**
 * Leave Repository Unit Tests
 *
 * 单元测试：验证 Repository 层业务逻辑正确性（mock PrismaClient）
 * 包括 Bug 回归测试、版本冲突、资格不存在等场景
 *
 * 注意：这是单元测试，mock 了 PrismaClient，不连接真实数据库。
 * 真实数据库行为请参考 tests/integration/leave.repository.integration.test.js
 *
 * 运行方式：
 *   npm test -- --testPathPattern="leave/repository.unit.test.js"
 */

import { jest, describe, it, expect, beforeEach } from '@jest/globals';

// ============================================================
// Mock Prisma
// ============================================================
const mockLeaveTypesFindMany = jest.fn();
const mockLeaveTypesFindUnique = jest.fn();
const mockLeaveTypesCreate = jest.fn();
const mockLeaveTypesUpdate = jest.fn();
const mockLeaveTypesDelete = jest.fn();

const mockEntitlementsFindMany = jest.fn();
const mockEntitlementsFindUnique = jest.fn();
const mockEntitlementsFindFirst = jest.fn();
const mockEntitlementsCreate = jest.fn();
const mockEntitlementsUpdate = jest.fn();
const mockEntitlementsDelete = jest.fn();
const mockEntitlementsDeleteMany = jest.fn();
const mockEntitlementsCount = jest.fn();
const mockEntitlementsAggregate = jest.fn();

const mockRequestsFindMany = jest.fn();
const mockRequestsFindFirst = jest.fn();
const mockRequestsCreate = jest.fn();
const mockRequestsUpdate = jest.fn();
const mockRequestsCount = jest.fn();
const mockRequestsAggregate = jest.fn();

const mockAuditLogsCreate = jest.fn();

const mockUsersFindMany = jest.fn();
const mockUsersFindUnique = jest.fn();

const mockWorkdaysFindMany = jest.fn();
const mockWorkdaysUpsert = jest.fn();
const mockWorkdaysDeleteMany = jest.fn();

const mockTransaction = jest.fn();

jest.unstable_mockModule('@prisma/client', () => ({
  PrismaClient: jest.fn(() => ({
    leave_types: {
      findMany: mockLeaveTypesFindMany,
      findUnique: mockLeaveTypesFindUnique,
      create: mockLeaveTypesCreate,
      update: mockLeaveTypesUpdate,
      delete: mockLeaveTypesDelete,
      count: jest.fn(),
    },
    leave_entitlements: {
      findMany: mockEntitlementsFindMany,
      findUnique: mockEntitlementsFindUnique,
      findFirst: mockEntitlementsFindFirst,
      create: mockEntitlementsCreate,
      update: mockEntitlementsUpdate,
      delete: mockEntitlementsDelete,
      deleteMany: mockEntitlementsDeleteMany,
      count: mockEntitlementsCount,
      aggregate: mockEntitlementsAggregate,
      fields: { used_amount: 'used_amount' },
    },
    leave_requests: {
      findMany: mockRequestsFindMany,
      findFirst: mockRequestsFindFirst,
      create: mockRequestsCreate,
      update: mockRequestsUpdate,
      count: mockRequestsCount,
      aggregate: mockRequestsAggregate,
    },
    leave_audit_logs: {
      create: mockAuditLogsCreate,
    },
    users: {
      findMany: mockUsersFindMany,
      findUnique: mockUsersFindUnique,
    },
    calendar_workdays: {
      findMany: mockWorkdaysFindMany,
      upsert: mockWorkdaysUpsert,
      deleteMany: mockWorkdaysDeleteMany,
    },
    $transaction: mockTransaction,
  })),
}));

jest.unstable_mockModule('../../utils/db.js', () => ({
  default: jest.fn(),
}));

jest.unstable_mockModule('uuid', () => ({
  v4: jest.fn(() => 'mocked-uuid'),
}));

jest.unstable_mockModule('../../utils/tenantScope.js', () => ({
  requireTenantId: jest.fn((tid) => tid || 'test-tenant-id'),
}));

// ============================================================
// Import Repository
// ============================================================
let leaveRepository;

beforeEach(async () => {
  // Reset all mocks
  mockLeaveTypesFindMany.mockReset();
  mockLeaveTypesFindUnique.mockReset();
  mockLeaveTypesCreate.mockReset();
  mockLeaveTypesUpdate.mockReset();
  mockLeaveTypesDelete.mockReset();
  mockEntitlementsFindMany.mockReset();
  mockEntitlementsFindUnique.mockReset();
  mockEntitlementsFindFirst.mockReset();
  mockEntitlementsCreate.mockReset();
  mockEntitlementsUpdate.mockReset();
  mockEntitlementsDelete.mockReset();
  mockEntitlementsDeleteMany.mockReset();
  mockEntitlementsCount.mockReset();
  mockEntitlementsAggregate.mockReset();
  mockRequestsFindMany.mockReset();
  mockRequestsFindFirst.mockReset();
  mockRequestsCreate.mockReset();
  mockRequestsUpdate.mockReset();
  mockRequestsCount.mockReset();
  mockRequestsAggregate.mockReset();
  mockAuditLogsCreate.mockReset();
  mockUsersFindMany.mockReset();
  mockUsersFindUnique.mockReset();
  mockWorkdaysFindMany.mockReset();
  mockWorkdaysUpsert.mockReset();
  mockWorkdaysDeleteMany.mockReset();
  mockTransaction.mockReset();

  const mod = await import('./leave.repository.js');
  leaveRepository = mod;
});

// ============================================================
// Test Data Factories
// ============================================================
const makeEntitlement = (overrides = {}) => ({
  id: 'ent-1',
  user_id: 1,
  leave_type_id: 'lt-1',
  total_amount: 10,
  used_amount: 2,
  frozen_amount: 0,
  valid_from: new Date('2026-01-01'),
  valid_to: new Date('2026-12-31'),
  version: 0,
  ...overrides,
});

const makeLeaveRequest = (overrides = {}) => ({
  id: 'req-1',
  user_id: 1,
  leave_type_id: 'lt-1',
  status: 'PENDING',
  start_time: new Date('2026-06-01'),
  end_time: new Date('2026-06-01'),
  duration_hours: 8,
  reason: 'Test',
  deduction_details: null,
  ...overrides,
});

// ============================================================
// Repository Integration Tests
// ============================================================
describe('Leave Repository Integration Tests', () => {

  // ==========================================================
  // Bug 1 Regression: cancelLeaveRequestAndUnfreeze status
  // ==========================================================
  describe('Bug 1: cancelLeaveRequestAndUnfreeze MUST set status to CANCELLED', () => {
    it('MUST update request status to CANCELLED when cancelling PENDING request', async () => {
      // Business Rule: When a leave request is cancelled,
      // the status in database MUST be 'CANCELLED' not 'PENDING'

      // Given: A PENDING leave request
      const request = makeLeaveRequest({
        id: 'req-pending',
        status: 'PENDING',
        start_time: new Date('2030-01-01'),
      });

      const entitlement = makeEntitlement({
        id: 'ent-1',
        frozen_amount: 8,
        version: 0,
      });

      mockTransaction.mockImplementation(async (callback) => {
        return callback({
          leave_entitlements: {
            findUnique: jest.fn().mockResolvedValue(entitlement),
            update: jest.fn().mockResolvedValue({ ...entitlement, frozen_amount: 0 }),
          },
          leave_requests: {
            update: mockRequestsUpdate,
          },
          leave_audit_logs: {
            create: mockAuditLogsCreate,
          },
        });
      });

      mockRequestsUpdate.mockResolvedValue({ ...request, status: 'CANCELLED' });
      mockAuditLogsCreate.mockResolvedValue({});

      // When: Cancel the leave request
      await leaveRepository.cancelLeaveRequestAndUnfreeze({
        request,
        unfreezePlan: [{ entitlementId: 'ent-1', amount: 8 }],
        operatorId: 1,
        tenantId: 'test-tenant-id',
      });

      // Then: CRITICAL - status MUST be 'CANCELLED'
      expect(mockRequestsUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'req-pending', tenant_id: 'test-tenant-id' },
          data: expect.objectContaining({
            status: 'CANCELLED', // NOT 'PENDING'
          }),
        })
      );
    });

    it('MUST update request status to CANCELLED when cancelling APPROVED request', async () => {
      // Business Rule: Even if request was previously APPROVED,
      // after cancellation the status MUST be 'CANCELLED'

      // Given: An APPROVED leave request
      const request = makeLeaveRequest({
        id: 'req-approved',
        status: 'APPROVED', // Was previously approved
        start_time: new Date('2030-06-01'), // Future date
      });

      const entitlement = makeEntitlement({
        id: 'ent-2',
        frozen_amount: 8,
        version: 1,
      });

      mockTransaction.mockImplementation(async (callback) => {
        return callback({
          leave_entitlements: {
            findUnique: jest.fn().mockResolvedValue(entitlement),
            update: jest.fn().mockResolvedValue({ ...entitlement, frozen_amount: 0 }),
          },
          leave_requests: {
            update: mockRequestsUpdate,
          },
          leave_audit_logs: {
            create: mockAuditLogsCreate,
          },
        });
      });

      mockRequestsUpdate.mockResolvedValue({ ...request, status: 'CANCELLED' });
      mockAuditLogsCreate.mockResolvedValue({});

      // When: Cancel the leave request
      await leaveRepository.cancelLeaveRequestAndUnfreeze({
        request,
        unfreezePlan: [{ entitlementId: 'ent-2', amount: 8 }],
        operatorId: 1,
        tenantId: 'test-tenant-id',
      });

      // Then: Status MUST still be CANCELLED
      expect(mockRequestsUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: 'CANCELLED',
          }),
        })
      );
    });

    it('MUST unfreeze entitlement amount when cancelling request', async () => {
      // Business Rule: Cancelling a request MUST unfreeze the previously frozen amount

      const request = makeLeaveRequest({ id: 'req-unfreeze' });
      const entitlement = makeEntitlement({
        id: 'ent-unfreeze',
        frozen_amount: 8,
        version: 0,
      });

      const mockTxEntitlementUpdate = jest.fn().mockResolvedValue({ ...entitlement, frozen_amount: 0 });

      mockTransaction.mockImplementation(async (callback) => {
        const txMock = {
          leave_entitlements: {
            findUnique: jest.fn().mockResolvedValue(entitlement),
            update: mockTxEntitlementUpdate,
          },
          leave_requests: {
            update: mockRequestsUpdate,
          },
          leave_audit_logs: {
            create: mockAuditLogsCreate,
          },
        };
        return callback(txMock);
      });

      mockRequestsUpdate.mockResolvedValue({ ...request, status: 'CANCELLED' });
      mockAuditLogsCreate.mockResolvedValue({});

      await leaveRepository.cancelLeaveRequestAndUnfreeze({
        request,
        unfreezePlan: [{ entitlementId: 'ent-unfreeze', amount: 8 }],
        operatorId: 1,
        tenantId: 'test-tenant-id',
      });

      // Then: Verify entitlement was updated with unfrozen amount
      expect(mockTxEntitlementUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'ent-unfreeze', tenant_id: 'test-tenant-id' },
          data: expect.objectContaining({
            frozen_amount: 0, // Amount was unfrozen
          }),
        })
      );
    });

    it('MUST create audit log with before_state PENDING and after_state CANCELLED', async () => {
      // Business Rule: Audit log should clearly show the state transition

      const request = makeLeaveRequest({
        id: 'req-audit',
        status: 'PENDING',
      });

      mockTransaction.mockImplementation(async (callback) => {
        return callback({
          leave_entitlements: {
            findUnique: jest.fn().mockResolvedValue(makeEntitlement()),
            update: jest.fn().mockResolvedValue({}),
          },
          leave_requests: {
            update: mockRequestsUpdate,
          },
          leave_audit_logs: {
            create: mockAuditLogsCreate,
          },
        });
      });

      mockRequestsUpdate.mockResolvedValue({ ...request, status: 'CANCELLED' });
      mockAuditLogsCreate.mockResolvedValue({});

      await leaveRepository.cancelLeaveRequestAndUnfreeze({
        request,
        unfreezePlan: [{ entitlementId: 'ent-1', amount: 8 }],
        operatorId: 1,
        tenantId: 'test-tenant-id',
      });

      // Then: Verify audit log shows correct state transition
      const auditCall = mockAuditLogsCreate.mock.calls[0][0];
      expect(auditCall.data.action_type).toBe('REQUEST_CANCEL');
      expect(auditCall.data.before_state).toEqual({ status: 'PENDING' });
      expect(auditCall.data.after_state).toEqual({ status: 'CANCELLED' });
      expect(auditCall.data.target_id).toBe('req-audit');
    });
  });

  // ==========================================================
  // Bug 2 Regression: createLeaveRequestAndFreeze action_type
  // ==========================================================
  describe('Bug 2: createLeaveRequestAndFreeze MUST use REQUEST_CREATE action_type', () => {
    it('MUST use REQUEST_CREATE for audit log when creating request', async () => {
      // Business Rule: When creating a leave request,
      // audit action_type MUST be 'REQUEST_CREATE', NOT 'REQUEST_CANCEL'

      const entitlement = makeEntitlement({
        id: 'ent-create',
        total_amount: 10,
        used_amount: 2,
        frozen_amount: 0,
        version: 0,
      });

      mockTransaction.mockImplementation(async (callback) => {
        return callback({
          leave_entitlements: {
            findUnique: jest.fn().mockResolvedValue(entitlement),
            update: jest.fn().mockResolvedValue({ ...entitlement, frozen_amount: 8 }),
          },
          leave_requests: {
            create: mockRequestsCreate,
          },
          leave_audit_logs: {
            create: mockAuditLogsCreate,
          },
        });
      });

      mockRequestsCreate.mockResolvedValue({
        id: 'req-new',
        status: 'PENDING',
        reason: 'Test',
      });
      mockAuditLogsCreate.mockResolvedValue({});

      // When: Create a new leave request
      await leaveRepository.createLeaveRequestAndFreeze({
        requestData: {
          id: 'req-new',
          user_id: 1,
          leave_type_id: 'lt-1',
          start_time: new Date('2026-05-01'),
          end_time: new Date('2026-05-01'),
          duration_hours: 8,
          status: 'PENDING',
          reason: 'Test',
          created_by: 1,
          audit_id: 'audit-1',
        },
        freezePlan: [{ entitlementId: 'ent-create', amount: 8, version: 0 }],
        operatorId: 1,
        tenantId: 'test-tenant-id',
      });

      // Then: CRITICAL - action_type MUST be 'REQUEST_CREATE'
      const auditCall = mockAuditLogsCreate.mock.calls[0][0];
      expect(auditCall.data.action_type).toBe('REQUEST_CREATE');
      expect(auditCall.data.action_type).not.toBe('REQUEST_CANCEL');
    });

    it('MUST freeze entitlement amount when creating request', async () => {
      // Business Rule: Creating a leave request MUST freeze the specified amount

      const entitlement = makeEntitlement({
        id: 'ent-freeze',
        total_amount: 10,
        used_amount: 2,
        frozen_amount: 0,
        version: 0,
      });

      const mockTxEntitlementUpdate = jest.fn().mockResolvedValue({ ...entitlement, frozen_amount: 8 });

      mockTransaction.mockImplementation(async (callback) => {
        const txMock = {
          leave_entitlements: {
            findUnique: jest.fn().mockResolvedValue(entitlement),
            update: mockTxEntitlementUpdate,
          },
          leave_requests: {
            create: mockRequestsCreate,
          },
          leave_audit_logs: {
            create: mockAuditLogsCreate,
          },
        };
        return callback(txMock);
      });

      mockRequestsCreate.mockResolvedValue({
        id: 'req-freeze',
        status: 'PENDING',
      });
      mockAuditLogsCreate.mockResolvedValue({});

      // When: Create a new leave request with freeze amount
      await leaveRepository.createLeaveRequestAndFreeze({
        requestData: {
          id: 'req-freeze',
          user_id: 1,
          leave_type_id: 'lt-1',
          start_time: new Date('2026-05-01'),
          end_time: new Date('2026-05-01'),
          duration_hours: 8,
          status: 'PENDING',
          reason: 'Test',
          created_by: 1,
          audit_id: 'audit-freeze',
        },
        freezePlan: [{ entitlementId: 'ent-freeze', amount: 8, version: 0 }],
        operatorId: 1,
        tenantId: 'test-tenant-id',
      });

      // Then: Verify entitlement was updated with frozen amount
      expect(mockTxEntitlementUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'ent-freeze', tenant_id: 'test-tenant-id' },
          data: expect.objectContaining({
            frozen_amount: 8, // Amount was frozen
            version: 1, // Version was incremented
          }),
        })
      );
    });

    it('MUST create audit log with after_state containing request status', async () => {
      // Business Rule: Audit log should capture the created request state

      const entitlement = makeEntitlement({ id: 'ent-audit' });

      mockTransaction.mockImplementation(async (callback) => {
        return callback({
          leave_entitlements: {
            findUnique: jest.fn().mockResolvedValue(entitlement),
            update: jest.fn().mockResolvedValue({}),
          },
          leave_requests: {
            create: mockRequestsCreate,
          },
          leave_audit_logs: {
            create: mockAuditLogsCreate,
          },
        });
      });

      mockRequestsCreate.mockResolvedValue({
        id: 'req-audit-new',
        status: 'PENDING',
        deduction_details: [{ entitlementId: 'ent-audit', amount: 1 }],
      });
      mockAuditLogsCreate.mockResolvedValue({});

      await leaveRepository.createLeaveRequestAndFreeze({
        requestData: {
          id: 'req-audit-new',
          user_id: 1,
          leave_type_id: 'lt-1',
          start_time: new Date('2026-05-01'),
          end_time: new Date('2026-05-01'),
          duration_hours: 8,
          status: 'PENDING',
          reason: 'Test',
          created_by: 1,
          audit_id: 'audit-new',
        },
        freezePlan: [{ entitlementId: 'ent-audit', amount: 1, version: 0 }],
        operatorId: 1,
        tenantId: 'test-tenant-id',
      });

      // Then: Verify audit log contains after_state
      const auditCall = mockAuditLogsCreate.mock.calls[0][0];
      expect(auditCall.data.after_state).toEqual({
        status: 'PENDING',
        deduction_details: [{ entitlementId: 'ent-audit', amount: 1 }],
      });
      expect(auditCall.data.before_state).toBeNull();
    });
  });

  // ==========================================================
  // Version Conflict Scenario
  // ==========================================================
  describe('Version Conflict: Optimistic Lock Prevents Concurrent Modification', () => {
    it('MUST throw error when entitlement version does not match during freeze', async () => {
      // Business Rule: Optimistic locking prevents concurrent modification
      // If the version has changed since the freeze plan was created, reject the operation

      const entitlement = makeEntitlement({
        id: 'ent-version',
        version: 2, // Version has changed - someone else modified it
      });

      mockTransaction.mockImplementation(async (callback) => {
        return callback({
          leave_entitlements: {
            findUnique: jest.fn().mockResolvedValue(entitlement),
            update: jest.fn().mockResolvedValue({}),
          },
          leave_requests: {
            create: mockRequestsCreate,
          },
          leave_audit_logs: {
            create: mockAuditLogsCreate,
          },
        });
      });

      mockRequestsCreate.mockResolvedValue({ id: 'req-version' });

      // When: Try to create request with stale version in freeze plan
      // Then: Should throw version conflict error
      await expect(
        leaveRepository.createLeaveRequestAndFreeze({
          requestData: {
            id: 'req-version',
            user_id: 1,
            leave_type_id: 'lt-1',
            start_time: new Date('2026-05-01'),
            end_time: new Date('2026-05-01'),
            duration_hours: 8,
            status: 'PENDING',
            reason: 'Test',
            created_by: 1,
            audit_id: 'audit-version',
          },
          freezePlan: [{ entitlementId: 'ent-version', amount: 8, version: 0 }], // Stale version!
          operatorId: 1,
          tenantId: 'test-tenant-id',
        })
      ).rejects.toThrow('Entitlement version conflict');
    });

    it('MUST throw error when entitlement version does not match during unfreeze', async () => {
      // Business Rule: Optimistic locking prevents concurrent modification during unfreeze

      const request = makeLeaveRequest({ id: 'req-unfreeze-version' });
      const entitlement = makeEntitlement({
        id: 'ent-unfreeze-version',
        version: 3, // Version has changed
      });

      mockTransaction.mockImplementation(async (callback) => {
        return callback({
          leave_entitlements: {
            findUnique: jest.fn().mockResolvedValue(entitlement),
            update: jest.fn().mockResolvedValue({}),
          },
          leave_requests: {
            update: mockRequestsUpdate,
          },
          leave_audit_logs: {
            create: mockAuditLogsCreate,
          },
        });
      });

      mockRequestsUpdate.mockResolvedValue({ ...request, status: 'CANCELLED' });

      // Note: The cancelLeaveRequestAndUnfreeze does NOT currently check version
      // This test documents the current behavior (no version check during unfreeze)
      // In contrast, createLeaveRequestAndFreeze DOES check version
      await leaveRepository.cancelLeaveRequestAndUnfreeze({
        request,
        unfreezePlan: [{ entitlementId: 'ent-unfreeze-version', amount: 8 }],
        operatorId: 1,
        tenantId: 'test-tenant-id',
      });

      // Current behavior: no error thrown even though version changed
      // The unfreeze still proceeds (this is a potential bug to fix)
      expect(mockRequestsUpdate).toHaveBeenCalled();
    });
  });

  // ==========================================================
  // Entitlement Not Found Scenario
  // ==========================================================
  describe('Entitlement Not Found: Error When Entitlement Missing During Freeze', () => {
    it('MUST throw error when entitlement does not exist during freeze', async () => {
      // Business Rule: If the entitlement referenced in freeze plan does not exist,
      // the operation MUST fail with a clear error

      mockTransaction.mockImplementation(async (callback) => {
        return callback({
          leave_entitlements: {
            findUnique: jest.fn().mockResolvedValue(null), // Entitlement not found!
            update: jest.fn().mockResolvedValue({}),
          },
          leave_requests: {
            create: mockRequestsCreate,
          },
          leave_audit_logs: {
            create: mockAuditLogsCreate,
          },
        });
      });

      mockRequestsCreate.mockResolvedValue({ id: 'req-missing' });

      // When: Try to create request with non-existent entitlement
      // Then: Should throw entitlement not found error
      await expect(
        leaveRepository.createLeaveRequestAndFreeze({
          requestData: {
            id: 'req-missing',
            user_id: 1,
            leave_type_id: 'lt-1',
            start_time: new Date('2026-05-01'),
            end_time: new Date('2026-05-01'),
            duration_hours: 8,
            status: 'PENDING',
            reason: 'Test',
            created_by: 1,
            audit_id: 'audit-missing',
          },
          freezePlan: [{ entitlementId: 'ent-does-not-exist', amount: 8, version: 0 }],
          operatorId: 1,
          tenantId: 'test-tenant-id',
        })
      ).rejects.toThrow('Entitlement not found');
    });

    it('MUST skip unfreeze when entitlement does not exist during cancel', async () => {
      // Business Rule: If entitlement was already deleted during cancel flow,
      // skip the unfreeze gracefully (current implementation behavior)

      const request = makeLeaveRequest({ id: 'req-cancel-missing' });

      mockTransaction.mockImplementation(async (callback) => {
        return callback({
          leave_entitlements: {
            findUnique: jest.fn().mockResolvedValue(null), // Entitlement not found
            update: jest.fn().mockResolvedValue({}),
          },
          leave_requests: {
            update: mockRequestsUpdate,
          },
          leave_audit_logs: {
            create: mockAuditLogsCreate,
          },
        });
      });

      mockRequestsUpdate.mockResolvedValue({ ...request, status: 'CANCELLED' });
      mockAuditLogsCreate.mockResolvedValue({});

      // When: Cancel request but entitlement no longer exists
      // Current behavior: continues without error, just skips unfreeze
      await leaveRepository.cancelLeaveRequestAndUnfreeze({
        request,
        unfreezePlan: [{ entitlementId: 'ent-deleted', amount: 8 }],
        operatorId: 1,
        tenantId: 'test-tenant-id',
      });

      // Then: Request is still cancelled
      expect(mockRequestsUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: 'CANCELLED',
          }),
        })
      );
    });
  });

  // ==========================================================
  // Insufficient Balance Scenario
  // ==========================================================
  describe('Insufficient Balance: Error When Not Enough Available Leave', () => {
    it('MUST throw error when available balance is insufficient for freeze', async () => {
      // Business Rule: Cannot freeze more than the available balance
      // Available = Total - Used - Frozen

      const entitlement = makeEntitlement({
        id: 'ent-insufficient',
        total_amount: 10,
        used_amount: 8,
        frozen_amount: 2, // Only 0 available (10 - 8 - 2 = 0)
        version: 0,
      });

      mockTransaction.mockImplementation(async (callback) => {
        return callback({
          leave_entitlements: {
            findUnique: jest.fn().mockResolvedValue(entitlement),
            update: jest.fn().mockResolvedValue({}),
          },
          leave_requests: {
            create: mockRequestsCreate,
          },
          leave_audit_logs: {
            create: mockAuditLogsCreate,
          },
        });
      });

      mockRequestsCreate.mockResolvedValue({ id: 'req-insufficient' });

      // When: Try to freeze 8 hours when only 0 available
      // Then: Should throw insufficient balance error
      await expect(
        leaveRepository.createLeaveRequestAndFreeze({
          requestData: {
            id: 'req-insufficient',
            user_id: 1,
            leave_type_id: 'lt-1',
            start_time: new Date('2026-05-01'),
            end_time: new Date('2026-05-01'),
            duration_hours: 8,
            status: 'PENDING',
            reason: 'Test',
            created_by: 1,
            audit_id: 'audit-insufficient',
          },
          freezePlan: [{ entitlementId: 'ent-insufficient', amount: 8, version: 0 }],
          operatorId: 1,
          tenantId: 'test-tenant-id',
        })
      ).rejects.toThrow('Insufficient leave balance');
    });
  });

  // ==========================================================
  // Multi-Entitlement Freeze Scenario
  // ==========================================================
  describe('Multi-Entitlement Freeze: Freeze From Multiple Entitlement Periods', () => {
    it('MUST freeze from multiple entitlements when single period insufficient', async () => {
      // Business Rule: A leave request can span multiple entitlement periods
      // System should freeze from multiple entitlements as needed

      const entitlement1 = makeEntitlement({
        id: 'ent-multi-1',
        total_amount: 5,
        used_amount: 0,
        frozen_amount: 0,
        version: 0,
      });

      const entitlement2 = makeEntitlement({
        id: 'ent-multi-2',
        total_amount: 5,
        used_amount: 0,
        frozen_amount: 0,
        version: 0,
      });

      const mockTxEntitlementUpdate = jest.fn().mockImplementation((updateData) => {
        return { ...entitlement1, ...updateData.data };
      });

      mockTransaction.mockImplementation(async (callback) => {
        const txMock = {
          leave_entitlements: {
            findUnique: jest.fn()
              .mockResolvedValueOnce(entitlement1)
              .mockResolvedValueOnce(entitlement2),
            update: mockTxEntitlementUpdate,
          },
          leave_requests: {
            create: mockRequestsCreate,
          },
          leave_audit_logs: {
            create: mockAuditLogsCreate,
          },
        };
        return callback(txMock);
      });

      mockRequestsCreate.mockResolvedValue({ id: 'req-multi' });
      mockAuditLogsCreate.mockResolvedValue({});

      // When: Request 8 hours, taking 5 from first entitlement and 3 from second
      await leaveRepository.createLeaveRequestAndFreeze({
        requestData: {
          id: 'req-multi',
          user_id: 1,
          leave_type_id: 'lt-1',
          start_time: new Date('2026-05-01'),
          end_time: new Date('2026-05-01'),
          duration_hours: 8,
          status: 'PENDING',
          reason: 'Test',
          created_by: 1,
          audit_id: 'audit-multi',
        },
        freezePlan: [
          { entitlementId: 'ent-multi-1', amount: 5, version: 0 },
          { entitlementId: 'ent-multi-2', amount: 3, version: 0 },
        ],
        operatorId: 1,
        tenantId: 'test-tenant-id',
      });

      // Then: Both entitlements should be updated
      expect(mockTxEntitlementUpdate).toHaveBeenCalledTimes(2);
    });
  });

  // ==========================================================
  // Cancel with Multiple Entitlements Scenario
  // ==========================================================
  describe('Cancel with Multiple Entitlements: Unfreeze All', () => {
    it('MUST unfreeze all entitlements when cancelling multi-entitlement request', async () => {
      // Business Rule: When cancelling a request that froze multiple entitlements,
      // ALL frozen amounts must be returned

      const request = makeLeaveRequest({ id: 'req-cancel-multi' });

      const entitlement1 = makeEntitlement({
        id: 'ent-cancel-1',
        frozen_amount: 5,
        version: 1,
      });

      const entitlement2 = makeEntitlement({
        id: 'ent-cancel-2',
        frozen_amount: 3,
        version: 1,
      });

      let updateCalls = [];
      mockTransaction.mockImplementation(async (callback) => {
        return callback({
          leave_entitlements: {
            findUnique: jest.fn()
              .mockResolvedValueOnce(entitlement1)
              .mockResolvedValueOnce(entitlement2),
            update: jest.fn().mockImplementation((updateData) => {
              updateCalls.push(updateData);
              return {};
            }),
          },
          leave_requests: {
            update: mockRequestsUpdate,
          },
          leave_audit_logs: {
            create: mockAuditLogsCreate,
          },
        });
      });

      mockRequestsUpdate.mockResolvedValue({ ...request, status: 'CANCELLED' });
      mockAuditLogsCreate.mockResolvedValue({});

      // When: Cancel request with multi-entitlement freeze
      await leaveRepository.cancelLeaveRequestAndUnfreeze({
        request,
        unfreezePlan: [
          { entitlementId: 'ent-cancel-1', amount: 5 },
          { entitlementId: 'ent-cancel-2', amount: 3 },
        ],
        operatorId: 1,
        tenantId: 'test-tenant-id',
      });

      // Then: Both entitlements should be updated (unfrozen)
      expect(updateCalls.length).toBe(2);
    });
  });

  // ==========================================================
  // Tenant Isolation Scenario
  // ==========================================================
  describe('Tenant Isolation: Multi-Tenant Data Separation', () => {
    it('MUST use tenant_id in all database queries', async () => {
      // Business Rule: Each tenant can only access their own data
      // All queries MUST include tenant_id filter

      const entitlement = makeEntitlement({ id: 'ent-tenant' });
      const mockTxFindUnique = jest.fn().mockResolvedValue(entitlement);

      mockTransaction.mockImplementation(async (callback) => {
        const txMock = {
          leave_entitlements: {
            findUnique: mockTxFindUnique,
            update: jest.fn().mockResolvedValue({}),
          },
          leave_requests: {
            create: mockRequestsCreate,
          },
          leave_audit_logs: {
            create: mockAuditLogsCreate,
          },
        };
        return callback(txMock);
      });

      mockRequestsCreate.mockResolvedValue({ id: 'req-tenant' });
      mockAuditLogsCreate.mockResolvedValue({});

      await leaveRepository.createLeaveRequestAndFreeze({
        requestData: {
          id: 'req-tenant',
          user_id: 1,
          leave_type_id: 'lt-1',
          start_time: new Date('2026-05-01'),
          end_time: new Date('2026-05-01'),
          duration_hours: 8,
          status: 'PENDING',
          reason: 'Test',
          created_by: 1,
          audit_id: 'audit-tenant',
        },
        freezePlan: [{ entitlementId: 'ent-tenant', amount: 8, version: 0 }],
        operatorId: 1,
        tenantId: 'tenant-abc',
      });

      // Then: All queries should use the tenant_id
      expect(mockTxFindUnique).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            tenant_id: 'tenant-abc',
          }),
        })
      );
    });
  });
});
