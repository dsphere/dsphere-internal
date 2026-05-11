import { jest } from '@jest/globals';

const mockExecute = jest.fn();

jest.unstable_mockModule('../../db.js', () => ({
    default: { execute: mockExecute },
}));

const { checkMemberLimit } = await import('./billing.service.js');

describe('checkMemberLimit', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    test('allows when tenantId is missing', async () => {
        const r = await checkMemberLimit(null);
        expect(r).toEqual({ allowed: true, current: 0, max: null });
        expect(mockExecute).not.toHaveBeenCalled();
    });

    test('allows when no non-cancelled subscription', async () => {
        mockExecute
            .mockResolvedValueOnce([[]])
            .mockResolvedValueOnce([[{ cnt: '12' }]]);
        const r = await checkMemberLimit('tenant-x');
        expect(r.allowed).toBe(true);
        expect(r.current).toBe(12);
        expect(r.max).toBeNull();
    });

    test('blocks when member count equals purchased seats', async () => {
        mockExecute
            .mockResolvedValueOnce([[{ seat_count: 3, max_members: null }]])
            .mockResolvedValueOnce([[{ cnt: '3' }]]);
        const r = await checkMemberLimit('tenant-x');
        expect(r.allowed).toBe(false);
        expect(r.current).toBe(3);
        expect(r.max).toBe(3);
    });

    test('allows when under purchased seats', async () => {
        mockExecute
            .mockResolvedValueOnce([[{ seat_count: 10, max_members: null }]])
            .mockResolvedValueOnce([[{ cnt: '4' }]]);
        const r = await checkMemberLimit('tenant-x');
        expect(r.allowed).toBe(true);
        expect(r.current).toBe(4);
        expect(r.max).toBe(10);
    });

    test('applies plan max_members as ceiling when lower than purchased seats', async () => {
        mockExecute
            .mockResolvedValueOnce([[{ seat_count: 20, max_members: 5 }]])
            .mockResolvedValueOnce([[{ cnt: '4' }]]);
        const r = await checkMemberLimit('tenant-x');
        expect(r.allowed).toBe(true);
        expect(r.max).toBe(5);
    });

    test('blocks when at plan max_members cap', async () => {
        mockExecute
            .mockResolvedValueOnce([[{ seat_count: 20, max_members: 5 }]])
            .mockResolvedValueOnce([[{ cnt: '5' }]]);
        const r = await checkMemberLimit('tenant-x');
        expect(r.allowed).toBe(false);
        expect(r.max).toBe(5);
    });
});
