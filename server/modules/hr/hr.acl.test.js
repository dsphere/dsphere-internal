import { jest } from '@jest/globals';
import {
    parseUserContext,
    ensureAuthenticated,
    ensureSalaryReadAccess,
    ensureSalaryWriteAccess,
    ensureLeaveApprovalAccess,
    ensureKpiReadAccess,
    ensureOkrObjectiveCreateAccess,
    ensureOkrObjectiveWriteAccess
} from './hr.acl.js';

jest.mock('../../../auth/index.js');

describe('HR ACL', () => {
    test('parseUserContext reads user headers', () => {
        const req = {
            headers: {
                'x-user-id': '12',
                'x-user-role': 'HR_ADMIN'
            }
        };
        expect(parseUserContext(req)).toEqual({ id: 12, role: 'HR_ADMIN', roles: [], pageAccess: [] });
    });

    test('ensureAuthenticated throws 401 when user missing', () => {
        expect(() => ensureAuthenticated({ id: null, role: '' })).toThrow('Unauthorized');
        try {
            ensureAuthenticated({ id: null, role: '' });
        } catch (error) {
            expect(error.statusCode).toBe(401);
        }
    });

    test('salary read allows self and HR EDIT, denies other employees', () => {
        expect(() => ensureSalaryReadAccess({ id: 9, role: 'LoggedInUser', pageAccess: [] }, 9)).not.toThrow();
        expect(() => ensureSalaryReadAccess({ id: 1, role: 'HR_ADMIN', pageAccess: API_HR_EDIT }, 9)).not.toThrow();
        expect(() => ensureSalaryReadAccess({ id: 2, role: 'LoggedInUser', pageAccess: [] }, 9)).toThrow('Forbidden');
    });

    test('salary write only allowed for HR EDIT', () => {
        expect(() => ensureSalaryWriteAccess({ id: 1, role: 'HR_ADMIN', pageAccess: API_HR_EDIT })).not.toThrow();
        expect(() => ensureSalaryWriteAccess({ id: 1, role: 'LoggedInUser', pageAccess: [] })).toThrow('Forbidden');
    });

    test('leave approval requires HR EDIT', () => {
        expect(() => ensureLeaveApprovalAccess({ id: 1, role: 'Manager', pageAccess: API_HR_EDIT })).not.toThrow();
        expect(() => ensureLeaveApprovalAccess({ id: 2, role: 'LoggedInUser', pageAccess: [] })).toThrow('Forbidden');
    });

    test('kpi read allows self and HR READ/EDIT', () => {
        expect(() => ensureKpiReadAccess({ id: 10, role: 'LoggedInUser', pageAccess: [] }, 10)).not.toThrow();
        expect(() => ensureKpiReadAccess({ id: 1, role: 'Manager', pageAccess: API_HR_READ }, 10)).not.toThrow();
        expect(() => ensureKpiReadAccess({ id: 2, role: 'LoggedInUser', pageAccess: [] }, 10)).toThrow('Forbidden');
    });

    test('okr create allows only self ownerUserId', () => {
        expect(() => ensureOkrObjectiveCreateAccess({ id: 1, role: 'HR_ADMIN', pageAccess: API_HR_EDIT }, { level: 'COMPANY', ownerUserId: 1 })).not.toThrow();
        expect(() => ensureOkrObjectiveCreateAccess({ id: 2, role: 'LoggedInUser', pageAccess: API_OKR_TEAM_EDIT }, { level: 'TEAM', ownerUserId: 2 })).not.toThrow();
        expect(() =>
            ensureOkrObjectiveCreateAccess(
                { id: 2, role: 'LoggedInUser', pageAccess: API_OKR_MEMBER_EDIT },
                { level: 'MEMBER', ownerUserId: 9 },
            ),
        ).toThrow('Forbidden');
    });

    test('okr objective write allows only owner or creator', () => {
        expect(() => ensureOkrObjectiveWriteAccess({ id: 5, role: 'LoggedInUser', pageAccess: API_OKR_MEMBER_EDIT }, { level: 'MEMBER', owner_user_id: 5, created_by: 1 })).not.toThrow();
        expect(() => ensureOkrObjectiveWriteAccess({ id: 1, role: 'Manager', pageAccess: API_HR_EDIT }, { level: 'TEAM', owner_user_id: 9, created_by: 1 })).not.toThrow();
        expect(() => ensureOkrObjectiveWriteAccess({ id: 4, role: 'LoggedInUser', pageAccess: API_OKR_MEMBER_EDIT }, { level: 'MEMBER', owner_user_id: 9, created_by: 7 })).toThrow('Forbidden');
    });
});
