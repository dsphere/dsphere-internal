import { beforeEach, describe, expect, it, jest } from '@jest/globals';

const mockPrisma = {
    llm_gateway_policies: {
        create: jest.fn(),
        findMany: jest.fn(),
    },
    users: {
        findMany: jest.fn(),
    },
};

jest.unstable_mockModule('../../../utils/prisma.js', () => ({
    default: mockPrisma,
}));

const { dlpPolicyService } = await import('./dlpPolicyService.js');

describe('dlpPolicyService.create', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    it('stores created_by when actor user id is provided', async () => {
        mockPrisma.llm_gateway_policies.create.mockResolvedValue({ id: 1 });

        await dlpPolicyService.create(
            'tenant-1',
            {
                name: 'Mask emails',
                type: 'email',
                config: { action: 'mask' },
                priority: 1,
                enabled: true,
            },
            42
        );

        expect(mockPrisma.llm_gateway_policies.create).toHaveBeenCalledWith({
            data: expect.objectContaining({
                tenant_id: 'tenant-1',
                created_by: '42',
            }),
        });
    });
});

describe('dlpPolicyService.list', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    it('enriches policy with creator name and avatar', async () => {
        mockPrisma.llm_gateway_policies.findMany.mockResolvedValue([
            {
                id: 1,
                tenant_id: 'tenant-1',
                name: 'Mask emails',
                type: 'email',
                config: { action: 'mask' },
                priority: 0,
                enabled: true,
                created_by: '42',
            },
        ]);
        mockPrisma.users.findMany.mockResolvedValue([
            { id: 42, name: 'Alice Zhang', avatar_url: 'https://avatar.example/alice.png' },
        ]);

        const result = await dlpPolicyService.list('tenant-1');

        expect(mockPrisma.users.findMany).toHaveBeenCalledWith({
            where: {
                tenant_id: 'tenant-1',
                id: { in: [42] },
            },
            select: {
                id: true,
                name: true,
                avatar_url: true,
            },
        });
        expect(result[0]).toEqual(expect.objectContaining({
            created_by: '42',
            created_by_name: 'Alice Zhang',
            created_by_avatar_url: 'https://avatar.example/alice.png',
        }));
    });
});
