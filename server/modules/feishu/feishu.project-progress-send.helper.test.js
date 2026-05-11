/**
 * feishu.project-progress-send.helper 单元测试
 */

import { jest } from '@jest/globals';

const mockInvite = jest.fn();
const mockGetMapping = jest.fn();
const mockPrismaFindMany = jest.fn();

jest.unstable_mockModule('./feishu.client.js', () => ({
    default: { inviteUsersToGroup: mockInvite },
}));
jest.unstable_mockModule('./feishu.group.service.js', () => ({
    default: { getFeishuUserIdsWithMapping: mockGetMapping },
}));
jest.unstable_mockModule('../../utils/prisma.js', () => ({
    default: { users: { findMany: mockPrismaFindMany } },
}));
jest.unstable_mockModule('./feishu.logger.js', () => ({
    createFeishuLogger: () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn() }),
}));

const {
    collectMentionUserIdsForProgress,
    shouldInviteForProjectProgressCard,
    inviteProgressMentionOpenIds,
} = await import('./feishu.project-progress-send.helper.js');

describe('feishu.project-progress-send.helper', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    describe('collectMentionUserIdsForProgress', () => {
        it('should dedupe owner and risk mentionUserId', () => {
            const ids = collectMentionUserIdsForProgress({
                projectOwnerId: 10,
                riskItems: [
                    { mentionUserId: 10 },
                    { mentionUserId: 20 },
                ],
            });
            expect(ids.sort((a, b) => a - b)).toEqual([10, 20]);
        });

        it('should return empty when no progress', () => {
            expect(collectMentionUserIdsForProgress(null)).toEqual([]);
        });
    });

    describe('shouldInviteForProjectProgressCard', () => {
        it('should be true only when chat and context project match resolved', () => {
            expect(shouldInviteForProjectProgressCard('cid', { projectId: 5 }, 5)).toBe(true);
            expect(shouldInviteForProjectProgressCard('cid', { projectId: 5 }, 6)).toBe(false);
            expect(shouldInviteForProjectProgressCard('', { projectId: 5 }, 5)).toBe(false);
            expect(shouldInviteForProjectProgressCard('cid', {}, 5)).toBe(false);
        });
    });

    describe('inviteProgressMentionOpenIds', () => {
        it('should continue after a failed batch', async () => {
            mockInvite
                .mockRejectedValueOnce(new Error('batch1 fail'))
                .mockResolvedValue({});

            const many = Array.from({ length: 21 }, (_, i) => `ou_${i}`);
            await inviteProgressMentionOpenIds('chat-1', many);

            expect(mockInvite).toHaveBeenCalledTimes(2);
        });
    });
});
