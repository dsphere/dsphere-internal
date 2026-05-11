/**
 * feishu.personal-summary.service — 单元测试
 * 验证 PRD 056 的 sendRealtimeAlert 和 checkIterationDeadlineAlerts
 */

import { jest } from '@jest/globals';

const mockPrisma = {
    users: { findUnique: jest.fn(), findMany: jest.fn() },
    product_iterations: { findMany: jest.fn() },
    rd_tasks: { findMany: jest.fn() },
    iteration_feishu_groups: { findUnique: jest.fn().mockResolvedValue(null) },
};

const mockFeishuClient = {
    sendBotMessage: jest.fn().mockResolvedValue({}),
    sendAdvancedMessage: jest.fn().mockResolvedValue({}),
    getUserIdByPhoneOrEmail: jest.fn(),
};

const mockHasBeenPushed = jest.fn().mockResolvedValue(false);
const mockMarkPushed = jest.fn().mockResolvedValue(undefined);
const mockIsRealtimeAlertsEnabled = jest.fn().mockResolvedValue(true);
const mockIsPersonalDigestEnabled = jest.fn().mockResolvedValue(true);
const mockGetPersonalDigestChannel = jest.fn().mockResolvedValue('p2p');
const mockGetRdDigestGroupChatId = jest.fn().mockResolvedValue(null);
const mockIsUserDigestPaused = jest.fn().mockResolvedValue(false);
const mockGetPersonalDigestTemplateId = jest.fn().mockResolvedValue(null);
const mockFormatDate = jest.fn(() => '2026-03-27');

jest.unstable_mockModule('../../utils/prisma.js', () => ({ default: mockPrisma }));
jest.unstable_mockModule('./feishu.client.js', () => ({ default: mockFeishuClient }));
jest.unstable_mockModule('./feishu.logger.js', () => ({
    createFeishuLogger: () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn() }),
}));
jest.unstable_mockModule('./feishu.automation.config.service.js', () => ({
    isPersonalDigestEnabled: mockIsPersonalDigestEnabled,
    isRealtimeAlertsEnabled: mockIsRealtimeAlertsEnabled,
    getPersonalDigestChannel: mockGetPersonalDigestChannel,
    getRdDigestGroupChatId: mockGetRdDigestGroupChatId,
    isUserDigestPaused: mockIsUserDigestPaused,
    getPersonalDigestTemplateId: mockGetPersonalDigestTemplateId,
}));
jest.unstable_mockModule('./feishu.push-state.service.js', () => ({
    hasBeenPushed: mockHasBeenPushed,
    markPushed: mockMarkPushed,
    ENTITY_TYPES: { USER: 'USER', ITERATION: 'ITERATION', PROJECT: 'PROJECT' },
    PUSH_KINDS: { PERSONAL_DIGEST: 'PERSONAL_DIGEST', REALTIME_ALERT: 'REALTIME_ALERT', HEALTH_SNAPSHOT: 'HEALTH_SNAPSHOT' },
}));
jest.unstable_mockModule('./feishu.automation-query.service.js', () => ({
    getPersonalDailySummary: jest.fn(),
    getIterationProgress: jest.fn(),
}));
jest.unstable_mockModule('./feishu.card-templates.js', () => ({
    buildPersonalDigestCard: jest.fn(() => ({ type: 'template', content: { type: 'template', data: { template_id: 'AAqKPkiu0WlD6', template_variable: {} } } })),
    buildRealtimeAlertCard: jest.fn(() => ({ type: 'interactive', content: { mock: true } })),
    buildHealthSnapshotCard: jest.fn(() => ({ type: 'interactive', content: { mock: true } })),
    buildDeadlineDmCard: jest.fn(() => ({ type: 'interactive', content: { mock: true } })),
    buildDeadlineGroupCard: jest.fn(() => ({ type: 'interactive', content: { mock: true } })),
}));
jest.unstable_mockModule('./feishu.holiday.service.js', () => ({
    formatDate: mockFormatDate,
}));
jest.unstable_mockModule('./feishu.binding.service.js', () => ({
    findActiveIterationBindings: jest.fn().mockResolvedValue([]),
}));

const { sendRealtimeAlert, checkIterationDeadlineAlerts } = await import('./feishu.personal-summary.service.js');
const { buildRealtimeAlertCard } = await import('./feishu.card-templates.js');

describe('sendRealtimeAlert', () => {
    beforeEach(() => jest.clearAllMocks());

    it('should skip when realtime alerts are disabled', async () => {
        mockIsRealtimeAlertsEnabled.mockResolvedValueOnce(false);
        await sendRealtimeAlert({ userId: 1, taskTitle: 'test', taskType: '研发任务', triggerReason: 'test' });
        expect(mockFeishuClient.sendBotMessage).not.toHaveBeenCalled();
    });

    it('should skip when user has no open_id', async () => {
        mockPrisma.users.findUnique.mockResolvedValue({ email: null });
        await sendRealtimeAlert({ userId: 1, taskTitle: 'test', taskType: '研发任务', triggerReason: 'test' });
        expect(mockFeishuClient.sendBotMessage).not.toHaveBeenCalled();
    });

    it('should send bot message when user has valid open_id', async () => {
        mockPrisma.users.findUnique.mockResolvedValue({ email: 'z@test.com' });
        mockFeishuClient.getUserIdByPhoneOrEmail.mockResolvedValue({
            user_list: [{ user_id: 'ou_abc123' }],
        });

        await sendRealtimeAlert({
            userId: 1, taskTitle: '#101 bug', taskType: '研发任务',
            priority: 'Critical', triggerReason: 'Critical 任务已指派给你',
            taskUrl: 'https://example.com/task/1',
        });

        expect(buildRealtimeAlertCard).toHaveBeenCalledWith({
            taskTitle: '#101 bug',
            taskType: '研发任务',
            priority: 'Critical',
            triggerReason: 'Critical 任务已指派给你',
            taskUrl: 'https://example.com/task/1',
        });
        expect(mockFeishuClient.sendBotMessage).toHaveBeenCalledWith(
            'ou_abc123',
            expect.any(String),
            'interactive',
        );
    });
});

describe('checkIterationDeadlineAlerts', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockHasBeenPushed.mockResolvedValue(false);
        mockPrisma.iteration_feishu_groups.findUnique.mockResolvedValue(null);
        mockPrisma.users.findMany.mockResolvedValue([
            { id: 1, name: 'U1', email: 'u1@test.com' },
            { id: 2, name: 'U2', email: 'u2@test.com' },
        ]);
    });

    it('should skip when realtime alerts are disabled', async () => {
        mockIsRealtimeAlertsEnabled.mockResolvedValueOnce(false);
        await checkIterationDeadlineAlerts();
        expect(mockPrisma.product_iterations.findMany).not.toHaveBeenCalled();
    });

    it('should skip when no urgent iterations exist', async () => {
        mockPrisma.product_iterations.findMany.mockResolvedValue([]);
        await checkIterationDeadlineAlerts();
        expect(mockPrisma.rd_tasks.findMany).not.toHaveBeenCalled();
    });

    it('should send alerts to users with incomplete tasks in urgent iterations', async () => {
        const twoDaysLater = new Date(Date.now() + 2 * 86400000);
        mockPrisma.product_iterations.findMany.mockResolvedValue([
            { id: 'iter-1', name: 'v2.0', end_date: twoDaysLater, status: 'InProgress' },
        ]);
        mockPrisma.rd_tasks.findMany.mockResolvedValue([
            { id: 'task-1', assigned_to: 1 },
            { id: 'task-2', assigned_to: 1 },
            { id: 'task-3', assigned_to: 2 },
        ]);
        mockPrisma.users.findUnique.mockImplementation(({ where: { id } }) =>
            Promise.resolve({ email: id === 1 ? 'u1@test.com' : 'u2@test.com', name: `U${id}` })
        );
        mockFeishuClient.getUserIdByPhoneOrEmail.mockResolvedValue({
            user_list: [{ user_id: 'ou_user' }],
        });

        await checkIterationDeadlineAlerts();

        expect(mockFeishuClient.sendBotMessage).toHaveBeenCalledTimes(2);
        expect(mockMarkPushed).toHaveBeenCalledTimes(2);
    });

    it('should skip user if already pushed for this iteration+date', async () => {
        const twoDaysLater = new Date(Date.now() + 2 * 86400000);
        mockPrisma.product_iterations.findMany.mockResolvedValue([
            { id: 'iter-1', name: 'v2.0', end_date: twoDaysLater, status: 'InProgress' },
        ]);
        mockPrisma.rd_tasks.findMany.mockResolvedValue([
            { id: 'task-1', assigned_to: 1 },
        ]);
        mockHasBeenPushed.mockResolvedValueOnce(true);

        await checkIterationDeadlineAlerts();

        expect(mockFeishuClient.sendBotMessage).not.toHaveBeenCalled();
    });
});
