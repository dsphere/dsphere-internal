/**
 * feishu.project-weekly-ai.push.service 单元测试
 */

import { jest } from '@jest/globals';

const mockLoggerInfo = jest.fn();

const mockGenerateDraft = jest.fn();
const mockFindActive = jest.fn();
const mockSend = jest.fn();
const mockHasBeenPushed = jest.fn();
const mockMarkPushed = jest.fn();
const mockPrismaFindUnique = jest.fn();
const mockIsProjectAutomationEnabled = jest.fn();
const mockIsProjectAiWeeklyEnabled = jest.fn();
const mockIsWorkday = jest.fn();

jest.unstable_mockModule('./feishu.project-weekly-ai.llm.service.js', () => ({
    generateProjectWeeklyAiDraft: mockGenerateDraft,
}));
jest.unstable_mockModule('./feishu.binding.service.js', () => ({
    findActiveProjectBindings: mockFindActive,
}));
jest.unstable_mockModule('./feishu.client.js', () => ({
    default: { sendAdvancedMessage: mockSend },
}));
jest.unstable_mockModule('./feishu.push-state.service.js', () => ({
    ENTITY_TYPES: { PROJECT: 'project' },
    PUSH_KINDS: { PROJECT_AI_WEEKLY: 'project_ai_weekly', PROJECT_AI_WEEKLY_CMD: 'project_ai_weekly_cmd' },
    getPushState: jest.fn(),
    hasBeenPushed: mockHasBeenPushed,
    markPushed: mockMarkPushed,
}));
jest.unstable_mockModule('./feishu.automation.config.service.js', () => ({
    isProjectAutomationEnabled: mockIsProjectAutomationEnabled,
    isProjectAiWeeklyEnabled: mockIsProjectAiWeeklyEnabled,
}));
jest.unstable_mockModule('./feishu.holiday.service.js', () => ({
    isWorkday: mockIsWorkday,
}));
jest.unstable_mockModule('./feishu.project-weekly-ai.window.js', () => ({
    getProjectWeeklyReportWindow: jest.fn(() => ({
        fridayYmd: '2026-04-10',
        saturdayYmd: '2026-04-04',
    })),
    isFridayShanghai: jest.fn(() => true),
}));
jest.unstable_mockModule('../../utils/prisma.js', () => ({
    default: { projects: { findUnique: mockPrismaFindUnique } },
}));
jest.unstable_mockModule('./feishu.logger.js', () => ({
    createFeishuLogger: () => ({ info: mockLoggerInfo, warn: jest.fn(), error: jest.fn() }),
}));

const {
    buildProjectAiWeeklyInteractiveReply,
    runProjectAiWeeklyCron,
} = await import('./feishu.project-weekly-ai.push.service.js');

describe('feishu.project-weekly-ai.push.service', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockLoggerInfo.mockClear();
        mockPrismaFindUnique.mockResolvedValue({ name: 'P1' });
        mockGenerateDraft.mockResolvedValue({
            ok: true,
            source: 'fallback',
            markdown: '**AI 总结**\nhello',
            meta: { saturdayYmd: '2026-04-04', fridayYmd: '2026-04-10' },
        });
    });

    describe('buildProjectAiWeeklyInteractiveReply', () => {
        it('returns interactive card when draft ok', async () => {
            const r = await buildProjectAiWeeklyInteractiveReply(7, new Date());
            expect(r.ok).toBe(true);
            expect(r.sendCard?.type).toBe('interactive');
            expect(r.sendCard?.content?.elements?.[0]?.text?.content).toContain('hello');
        });

        it('returns error when draft fails', async () => {
            mockGenerateDraft.mockResolvedValueOnce({ ok: false, error: 'x' });
            const r = await buildProjectAiWeeklyInteractiveReply(7, new Date());
            expect(r.ok).toBe(false);
        });
    });

    describe('runProjectAiWeeklyCron', () => {
        it('skips when automation off', async () => {
            mockIsProjectAutomationEnabled.mockResolvedValue(false);
            await runProjectAiWeeklyCron();
            expect(mockFindActive).not.toHaveBeenCalled();
        });

        it('skips when AI weekly disabled', async () => {
            mockIsProjectAutomationEnabled.mockResolvedValue(true);
            mockIsProjectAiWeeklyEnabled.mockResolvedValue(false);
            await runProjectAiWeeklyCron();
            expect(mockFindActive).not.toHaveBeenCalled();
        });

        it('pushes once per binding when not yet pushed', async () => {
            mockIsProjectAutomationEnabled.mockResolvedValue(true);
            mockIsProjectAiWeeklyEnabled.mockResolvedValue(true);
            mockIsWorkday.mockResolvedValue(true);
            mockFindActive.mockResolvedValue([{ project_id: 1, feishu_group_id: 'oc_g1' }]);
            mockHasBeenPushed.mockResolvedValue(false);

            await runProjectAiWeeklyCron();

            expect(mockSend).toHaveBeenCalledTimes(1);
            expect(mockMarkPushed).toHaveBeenCalled();
            expect(mockLoggerInfo).toHaveBeenCalledWith(
                '[WEEKLY_AI_CRON] pushed',
                expect.objectContaining({
                    projectId: 1,
                    slotKey: 'weekly-2026-04-10',
                    source: 'fallback',
                    pushKind: 'project_ai_weekly',
                })
            );
        });
    });
});
