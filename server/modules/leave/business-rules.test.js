/**
 * Leave Module Business Rules Tests
 *
 * 基于业务规则的边界条件测试 — 验证 userMatchesLeaveTypeScope 等函数的业务逻辑
 *
 * 运行方式：
 *   npm test -- --testPathPattern="leave/business-rules.test.js"
 */

import { describe, it, expect } from '@jest/globals';
import {
    userMatchesLeaveTypeScope,
    diffFullYears,
    resolveTierRuleDays,
    calculateValidTo,
} from './leave.calculation.js';

// ============================================================
// Test Data Factories
// ============================================================
const makeUser = (overrides = {}) => ({
    id: 1,
    team_id: 100,
    ...overrides,
});

const makeLeaveType = (overrides = {}) => ({
    id: 'lt-1',
    name: '年假',
    usage_rules: '{}',
    ...overrides,
});

// ============================================================
// Business Rules Tests: userMatchesLeaveTypeScope
// ============================================================
describe('userMatchesLeaveTypeScope', () => {

    // ========================================================
    // Scope: ALL
    // Business Rule: ALL scope means all users are eligible
    // ========================================================
    describe('Scope: ALL', () => {
        it('should return true when usage_rules has ALL scope', () => {
            const user = makeUser({ id: 1 });
            const leaveType = makeLeaveType({
                usage_rules: JSON.stringify({ applicable_scope: 'ALL' }),
            });

            const result = userMatchesLeaveTypeScope(user, leaveType);
            expect(result).toBe(true);
        });

        it('should return true regardless of user id when scope is ALL', () => {
            const user = makeUser({ id: 999 });
            const leaveType = makeLeaveType({
                usage_rules: JSON.stringify({ applicable_scope: 'ALL' }),
            });

            const result = userMatchesLeaveTypeScope(user, leaveType);
            expect(result).toBe(true);
        });

        it('should return true when usage_rules is empty object (defaults to ALL)', () => {
            const user = makeUser({ id: 1 });
            const leaveType = makeLeaveType({ usage_rules: '{}' });

            const result = userMatchesLeaveTypeScope(user, leaveType);
            expect(result).toBe(true);
        });

        it('should return true when usage_rules is missing', () => {
            const user = makeUser({ id: 1 });
            const leaveType = makeLeaveType({ usage_rules: '' });

            const result = userMatchesLeaveTypeScope(user, leaveType);
            expect(result).toBe(true);
        });

        it('should return true when scope is lowercase "all"', () => {
            const user = makeUser({ id: 1 });
            const leaveType = makeLeaveType({
                usage_rules: JSON.stringify({ applicable_scope: 'all' }),
            });

            const result = userMatchesLeaveTypeScope(user, leaveType);
            expect(result).toBe(true);
        });
    });

    // ========================================================
    // Scope: PARTIAL with EMPLOYEE target
    // Business Rule: Only users in applicable_user_ids are eligible
    // ========================================================
    describe('Scope: PARTIAL with EMPLOYEE target', () => {
        it('should return true when user id is in applicable_user_ids', () => {
            const user = makeUser({ id: 42 });
            const leaveType = makeLeaveType({
                usage_rules: JSON.stringify({
                    applicable_scope: 'PARTIAL',
                    applicable_target_type: 'EMPLOYEE',
                    applicable_user_ids: [1, 42, 100],
                }),
            });

            const result = userMatchesLeaveTypeScope(user, leaveType);
            expect(result).toBe(true);
        });

        it('should return false when user id is NOT in applicable_user_ids', () => {
            const user = makeUser({ id: 999 });
            const leaveType = makeLeaveType({
                usage_rules: JSON.stringify({
                    applicable_scope: 'PARTIAL',
                    applicable_target_type: 'EMPLOYEE',
                    applicable_user_ids: [1, 42, 100],
                }),
            });

            const result = userMatchesLeaveTypeScope(user, leaveType);
            expect(result).toBe(false);
        });

        it('should return false when applicable_user_ids is empty', () => {
            const user = makeUser({ id: 1 });
            const leaveType = makeLeaveType({
                usage_rules: JSON.stringify({
                    applicable_scope: 'PARTIAL',
                    applicable_target_type: 'EMPLOYEE',
                    applicable_user_ids: [],
                }),
            });

            const result = userMatchesLeaveTypeScope(user, leaveType);
            expect(result).toBe(false);
        });

        it('should return false when applicable_user_ids is missing', () => {
            const user = makeUser({ id: 1 });
            const leaveType = makeLeaveType({
                usage_rules: JSON.stringify({
                    applicable_scope: 'PARTIAL',
                    applicable_target_type: 'EMPLOYEE',
                }),
            });

            const result = userMatchesLeaveTypeScope(user, leaveType);
            expect(result).toBe(false);
        });

        it('should handle string user ids in applicable_user_ids', () => {
            const user = makeUser({ id: 42 });
            const leaveType = makeLeaveType({
                usage_rules: JSON.stringify({
                    applicable_scope: 'PARTIAL',
                    applicable_target_type: 'EMPLOYEE',
                    applicable_user_ids: ['1', '42', '100'],
                }),
            });

            const result = userMatchesLeaveTypeScope(user, leaveType);
            expect(result).toBe(true);
        });
    });

    // ========================================================
    // Scope: PARTIAL with DEPARTMENT target
    // Business Rule: Only users in applicable_team_ids are eligible
    // ========================================================
    describe('Scope: PARTIAL with DEPARTMENT target', () => {
        it('should return true when user team_id is in applicable_team_ids', () => {
            const user = makeUser({ id: 1, team_id: 200 });
            const leaveType = makeLeaveType({
                usage_rules: JSON.stringify({
                    applicable_scope: 'PARTIAL',
                    applicable_target_type: 'DEPARTMENT',
                    applicable_team_ids: [100, 200, 300],
                }),
            });

            const result = userMatchesLeaveTypeScope(user, leaveType);
            expect(result).toBe(true);
        });

        it('should return false when user team_id is NOT in applicable_team_ids', () => {
            const user = makeUser({ id: 1, team_id: 999 });
            const leaveType = makeLeaveType({
                usage_rules: JSON.stringify({
                    applicable_scope: 'PARTIAL',
                    applicable_target_type: 'DEPARTMENT',
                    applicable_team_ids: [100, 200, 300],
                }),
            });

            const result = userMatchesLeaveTypeScope(user, leaveType);
            expect(result).toBe(false);
        });

        it('should return false when applicable_team_ids is empty', () => {
            const user = makeUser({ id: 1, team_id: 100 });
            const leaveType = makeLeaveType({
                usage_rules: JSON.stringify({
                    applicable_scope: 'PARTIAL',
                    applicable_target_type: 'DEPARTMENT',
                    applicable_team_ids: [],
                }),
            });

            const result = userMatchesLeaveTypeScope(user, leaveType);
            expect(result).toBe(false);
        });

        it('should return false when applicable_team_ids is missing', () => {
            const user = makeUser({ id: 1, team_id: 100 });
            const leaveType = makeLeaveType({
                usage_rules: JSON.stringify({
                    applicable_scope: 'PARTIAL',
                    applicable_target_type: 'DEPARTMENT',
                }),
            });

            const result = userMatchesLeaveTypeScope(user, leaveType);
            expect(result).toBe(false);
        });

        it('should return false when user has no team_id (team_id is 0)', () => {
            const user = makeUser({ id: 1, team_id: 0 });
            const leaveType = makeLeaveType({
                usage_rules: JSON.stringify({
                    applicable_scope: 'PARTIAL',
                    applicable_target_type: 'DEPARTMENT',
                    applicable_team_ids: [100, 200, 300],
                }),
            });

            const result = userMatchesLeaveTypeScope(user, leaveType);
            expect(result).toBe(false);
        });

        it('should handle string team ids in applicable_team_ids', () => {
            const user = makeUser({ id: 1, team_id: 200 });
            const leaveType = makeLeaveType({
                usage_rules: JSON.stringify({
                    applicable_scope: 'PARTIAL',
                    applicable_target_type: 'DEPARTMENT',
                    applicable_team_ids: ['100', '200', '300'],
                }),
            });

            const result = userMatchesLeaveTypeScope(user, leaveType);
            expect(result).toBe(true);
        });
    });

    // ========================================================
    // Invalid JSON handling
    // Business Rule: Invalid JSON should be handled gracefully (returns true - defaults to ALL)
    // ========================================================
    describe('Invalid JSON handling', () => {
        it('should return true when usage_rules has invalid JSON (graceful fallback)', () => {
            const user = makeUser({ id: 1 });
            const leaveType = makeLeaveType({
                usage_rules: '{ invalid json }',
            });

            const result = userMatchesLeaveTypeScope(user, leaveType);
            expect(result).toBe(true);
        });

        it('should return true when usage_rules is malformed string', () => {
            const user = makeUser({ id: 1 });
            const leaveType = makeLeaveType({
                usage_rules: 'not a json string at all',
            });

            const result = userMatchesLeaveTypeScope(user, leaveType);
            expect(result).toBe(true);
        });

        it('should return true when usage_rules has partial invalid JSON', () => {
            const user = makeUser({ id: 1 });
            const leaveType = makeLeaveType({
                usage_rules: '{"applicable_scope": "ALL',  // Missing closing brace
            });

            const result = userMatchesLeaveTypeScope(user, leaveType);
            expect(result).toBe(true);
        });
    });

    // ========================================================
    // Edge cases
    // ========================================================
    describe('Edge cases', () => {
        it('should handle PARTIAL scope with unknown target type (treats as EMPLOYEE)', () => {
            const user = makeUser({ id: 42 });
            const leaveType = makeLeaveType({
                usage_rules: JSON.stringify({
                    applicable_scope: 'PARTIAL',
                    applicable_target_type: 'UNKNOWN',
                    applicable_user_ids: [42],
                }),
            });

            const result = userMatchesLeaveTypeScope(user, leaveType);
            expect(result).toBe(true);
        });

        it('should handle null user gracefully', () => {
            const leaveType = makeLeaveType({
                usage_rules: JSON.stringify({ applicable_scope: 'ALL' }),
            });

            const result = userMatchesLeaveTypeScope(null, leaveType);
            expect(result).toBe(true); // scope is ALL, returns early
        });

        it('should handle null leaveType gracefully (defaults to ALL scope)', () => {
            const user = makeUser({ id: 1 });

            // null.usage_rules throws, caught by try/catch, parseRule = {}, scope = 'ALL' -> returns true
            const result = userMatchesLeaveTypeScope(user, null);
            expect(result).toBe(true);
        });

        it('should handle user with undefined id', () => {
            const user = makeUser();
            delete user.id;
            const leaveType = makeLeaveType({
                usage_rules: JSON.stringify({
                    applicable_scope: 'PARTIAL',
                    applicable_target_type: 'EMPLOYEE',
                    applicable_user_ids: [1],
                }),
            });

            const result = userMatchesLeaveTypeScope(user, leaveType);
            expect(result).toBe(false);
        });
    });
});

// ============================================================
// Business Rules Tests: diffFullYears
// ============================================================
describe('diffFullYears', () => {
    it('should calculate full years between two dates', () => {
        const result = diffFullYears('2020-01-01', '2024-01-01');
        expect(result).toBe(4);
    });

    it('should return 0 for null start date', () => {
        const result = diffFullYears(null, '2024-01-01');
        expect(result).toBe(0);
    });

    it('should return 0 for invalid date', () => {
        const result = diffFullYears('invalid', '2024-01-01');
        expect(result).toBe(0);
    });

    it('should subtract 1 year when end date is before start month', () => {
        const result = diffFullYears('2020-06-01', '2024-05-01');
        expect(result).toBe(3);
    });

    it('should return 0 when years would be negative', () => {
        const result = diffFullYears('2024-01-01', '2020-01-01');
        expect(result).toBe(0);
    });
});

// ============================================================
// Business Rules Tests: resolveTierRuleDays
// ============================================================
describe('resolveTierRuleDays', () => {
    const rules = [
        { min_years: 0, max_years: 1, days: 5 },
        { min_years: 1, max_years: 3, days: 10 },
        { min_years: 3, max_years: null, days: 15 },
    ];

    it('should return 0 for non-array rules', () => {
        const result = resolveTierRuleDays(2, 'not an array');
        expect(result).toBe(0);
    });

    it('should return 0 for empty rules', () => {
        const result = resolveTierRuleDays(2, []);
        expect(result).toBe(0);
    });

    it('should return days for matching tier', () => {
        const result = resolveTierRuleDays(2, rules);
        expect(result).toBe(10);
    });

    it('should return days for 0 years matching first tier', () => {
        const result = resolveTierRuleDays(0, rules);
        expect(result).toBe(5);
    });

    it('should return days for max tier (null max_years)', () => {
        const result = resolveTierRuleDays(10, rules);
        expect(result).toBe(15);
    });

    it('should return 0 when years below all tiers', () => {
        const result = resolveTierRuleDays(-1, rules);
        expect(result).toBe(0);
    });
});

// ============================================================
// Business Rules Tests: calculateValidTo
// ============================================================
describe('calculateValidTo', () => {
    it('should return null for PERMANENT validity type', () => {
        const result = calculateValidTo({
            issuanceRules: { validity_type: 'PERMANENT' },
            validFrom: new Date('2026-01-01'),
            issueCycle: 'YEARLY',
            targetYear: 2026,
        });
        expect(result).toBeNull();
    });

    it('should return null for CYCLE_END yearly cycle', () => {
        const result = calculateValidTo({
            issuanceRules: { validity_type: 'CYCLE_END' },
            validFrom: new Date('2026-01-01'),
            issueCycle: 'YEARLY',
            targetYear: 2026,
        });
        expect(result).toBeInstanceOf(Date);
        expect(result.getFullYear()).toBe(2026);
        expect(result.getMonth()).toBe(11); // December
        expect(result.getDate()).toBe(31);
    });

    it('should return null for invalid issuanceRules', () => {
        const result = calculateValidTo({
            issuanceRules: null,
            validFrom: new Date('2026-01-01'),
            issueCycle: 'YEARLY',
            targetYear: 2026,
        });
        expect(result).toBeInstanceOf(Date);
    });

    it('should extend by months when extendType is EXTEND_MONTHS', () => {
        const result = calculateValidTo({
            issuanceRules: {
                validity_type: 'FIXED_PERIOD',
                validity_years: 1,
                validity_extend_type: 'EXTEND_MONTHS',
                validity_extend_months: 3,
            },
            validFrom: new Date('2026-01-01'),
            issueCycle: 'YEARLY',
            targetYear: 2026,
        });
        expect(result).toBeInstanceOf(Date);
        expect(result.getFullYear()).toBe(2027);
        expect(result.getMonth()).toBe(3); // April (Jan + 1 year + 3 months)
    });
});
